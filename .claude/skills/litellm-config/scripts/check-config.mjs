#!/usr/bin/env node
/**
 * Validate litellm/config.yaml against the free-and-stable model policy.
 *
 * Usage:
 *   node check-config.mjs [--config <path>] [--list-free] [--live] [--probe <model,...>] [--env <file>]
 *
 * Static checks always run (no keys needed): providers, OpenRouter pricing and
 * stability from its public model list, Gemini families, model_name groups,
 * aliases, fallbacks, and env references against compose.yml.
 * --live calls every deployment once with the stack's keys.
 * --probe calls the given models instead (openrouter/<id> or gemini/<id>),
 *   to try a model before adding it.
 * --env picks the key file; the default is litellm/.env, read by this script
 *   itself so the command line names no .env file.
 * --list-free prints OpenRouter's free, stable models as candidates.
 * Prints model names and statuses only, never a key.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../../..');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const configPath = opt('--config') ?? resolve(repo, 'litellm/config.yaml');
const composePath = resolve(dirname(configPath), 'compose.yml');
const envFile = opt('--env') ?? resolve(repo, 'litellm/.env');
const probes = (opt('--probe') ?? '').split(',').filter(Boolean);
const KEY_FOR = { 'openrouter/': 'OPENROUTER_API_KEY', 'gemini/': 'GEMINI_API_KEY' };

/** Version tokens that mark a model as not stable. */
const UNSTABLE = new Set([
  'preview', 'beta', 'alpha', 'exp', 'experimental', 'rc', 'latest',
  'nightly', 'snapshot', 'dev', 'test', 'canary', 'early',
]);
const GEMINI_ALLOWED = [/^gemini-embedding-/, /-tts$/];

/**
 * The kind of model an id names: embedding, speech (text-to-speech) or chat.
 * @param {string} model
 */
function kindOf(model) {
  if (/embedding/.test(model)) return 'embedding';
  if (/-tts$/.test(model)) return 'speech';
  return 'chat';
}
const PROVIDERS = ['openrouter/', 'gemini/'];

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);

/**
 * Returns the unstable tokens found in a model id or display name.
 * @param {string} text
 * @returns {string[]}
 */
function unstableTokens(text) {
  return [...new Set(text.toLowerCase().split(/[-/:._\s()]+/)
    .filter((t) => UNSTABLE.has(t) || /^rc\d+$/.test(t)))];
}

/**
 * True when every OpenRouter price field is zero.
 * @param {Record<string, string>} pricing
 */
function zeroPriced(pricing = {}) {
  return Object.values(pricing).every((v) => Number(v) === 0);
}

const cfg = parse(readFileSync(configPath, 'utf8'));
const list = cfg.model_list ?? [];
const router = cfg.router_settings ?? {};

// OpenRouter's public model list carries pricing and names.
const orRes = await fetch('https://openrouter.ai/api/v1/models', { headers: { 'User-Agent': 'curl/8.0' } });
const orModels = new Map((await orRes.json()).data.map((m) => [m.id, m]));

if (args.includes('--list-free')) {
  console.log('OpenRouter free, stable models (tools = supports tool calls):');
  for (const m of orModels.values()) {
    if (!zeroPriced(m.pricing) || unstableTokens(`${m.id} ${m.name}`).length) continue;
    if (!m.id.endsWith(':free') && m.id !== 'openrouter/free') continue;
    const tools = (m.supported_parameters ?? []).includes('tools') ? 'tools' : '';
    console.log(`  ${m.id.padEnd(55)} ctx=${m.context_length} ${tools}`);
  }
}

/** @type {Map<string, {kinds: Set<string>, models: string[], dims: Set<unknown>}>} */
const groups = new Map();
const envRefs = new Set();

for (const entry of list) {
  const name = entry.model_name;
  const p = entry.litellm_params ?? {};
  const model = String(p.model ?? '');
  for (const v of Object.values(p)) {
    if (typeof v === 'string' && v.startsWith('os.environ/')) envRefs.add(v.slice('os.environ/'.length));
  }
  const kind = kindOf(model);
  if (kind === 'speech' && entry.model_info?.mode !== 'audio_speech') {
    err(`${name}: text-to-speech model needs model_info.mode: audio_speech`);
  }
  const g = groups.get(name) ?? { kinds: new Set(), models: [], dims: new Set() };
  if (g.models.includes(model)) err(`${name}: deployment ${model} is listed twice`);
  g.kinds.add(kind);
  g.models.push(model);
  if (kind === 'embedding') g.dims.add(p.dimensions);
  groups.set(name, g);

  const provider = PROVIDERS.find((x) => model.startsWith(x));
  if (!provider) {
    err(`${name}: ${model} is not from an allowed provider (${PROVIDERS.join(', ')})`);
    continue;
  }
  const id = model.slice(provider.length);
  if (provider === 'openrouter/') {
    const m = orModels.get(id);
    if (!m) {
      err(`${name}: OpenRouter has no model ${id}`);
      continue;
    }
    if (!zeroPriced(m.pricing)) err(`${name}: ${id} is not free on OpenRouter`);
    if (!id.endsWith(':free') && id !== 'openrouter/free') err(`${name}: ${id} lacks the :free suffix`);
    const bad = unstableTokens(`${id} ${m.name}`);
    if (bad.length) err(`${name}: ${id} is not stable (${bad.join(', ')})`);
    if (m.expiration_date) warn(`${name}: ${id} expires on ${m.expiration_date}`);
  } else {
    if (!GEMINI_ALLOWED.some((re) => re.test(id))) err(`${name}: ${id} is not an embedding or text-to-speech model`);
    const bad = unstableTokens(id);
    if (bad.length) err(`${name}: ${id} is not stable (${bad.join(', ')})`);
  }
}

for (const [name, g] of groups) {
  if (g.kinds.size > 1) err(`${name}: mixes ${[...g.kinds].join(' and ')} deployments`);
  if (g.dims.size > 1) err(`${name}: embedding deployments disagree on dimensions`);
}

const aliases = router.model_group_alias ?? {};
for (const [alias, target] of Object.entries(aliases)) {
  const t = typeof target === 'string' ? target : target?.model;
  if (groups.has(alias)) err(`alias ${alias} shadows a model_name`);
  if (!groups.has(t)) err(`alias ${alias} points at missing model_name ${t}`);
}

for (const key of ['fallbacks', 'context_window_fallbacks', 'content_policy_fallbacks']) {
  for (const rule of router[key] ?? cfg.litellm_settings?.[key] ?? []) {
    for (const [from, tos] of Object.entries(rule)) {
      if (!groups.has(from) && !(from in aliases)) err(`${key}: source ${from} is not a model_name`);
      const alias = aliases[from];
      const source = groups.get(typeof alias === 'object' ? alias?.model : alias ?? from);
      for (const to of tos) {
        if (!groups.has(to)) err(`${key}: ${from} falls back to missing model_name ${to}`);
        else if (to === from) err(`${key}: ${from} falls back to itself`);
        else if (source && [...groups.get(to).kinds].join() !== [...source.kinds].join()) {
          err(`${key}: ${from} and ${to} are different kinds`);
        }
      }
    }
  }
}

if (!('auto' in aliases)) err('no auto alias in model_group_alias: clients need one default model');
else if (!(router.fallbacks ?? []).some((rule) => 'auto' in rule)) err('auto has no fallbacks keyed on the alias');

const compose = readFileSync(composePath, 'utf8');
const providerRefs = [...envRefs].filter((k) => /_API_KEY$|_TOKEN$|_ACCOUNT_ID$/.test(k));
for (const k of providerRefs) {
  if (!new RegExp(`^\\s*-\\s*${k}=`, 'm').test(compose)) err(`${k} is used in config.yaml but not set in compose.yml`);
}
for (const m of compose.matchAll(/^\s*-\s*([A-Z0-9_]+_API_KEY)=/gm)) {
  if (!envRefs.has(m[1])) warn(`${m[1]} is set in compose.yml but no model uses it`);
}

console.log(`${list.length} deployments in ${groups.size} model_name groups`);
for (const [name, g] of groups) console.log(`  ${name}: ${g.models.join(', ')}`);

if (probes.length) {
  const entries = probes.map((model) => {
    const provider = PROVIDERS.find((x) => model.startsWith(x));
    if (!provider) throw new Error(`--probe ${model}: prefix it with ${PROVIDERS.join(' or ')}`);
    envRefs.add(KEY_FOR[provider]);
    return { model_name: 'probe', litellm_params: { model, api_key: `os.environ/${KEY_FOR[provider]}` } };
  });
  await live(entries);
} else if (args.includes('--live')) {
  await live(list);
}

for (const w of warnings) console.log(`WARN  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
console.log(errors.length ? `FAIL: ${errors.length} error(s)` : 'OK');
process.exit(errors.length ? 1 : 0);

/**
 * Calls every deployment once with a tool-call prompt (or an embedding).
 * Retries 503 and rate-limit 429s; a Gemini 429 on a FreeTier quota with
 * limit 0 means the model has no free tier.
 */
async function live(list) {
  const env = {};
  for (const line of readFileSync(envFile, 'utf8').split('\n')) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && envRefs.has(m[1])) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  const redact = (s) => Object.values(env).reduce((a, v) => (v ? a.split(v).join('[k]') : a), s);
  const tool = { name: 'get_time', description: 'Get the time in a city',
    parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] } };
  const prompt = 'What time is it in Hanoi? Use the tool.';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** @returns {Promise<[number, string]>} */
  async function once(entry) {
    const p = entry.litellm_params;
    const key = env[String(p.api_key).replace('os.environ/', '')] ?? '';
    const model = String(p.model);
    if (model.startsWith('openrouter/')) {
      const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: model.slice(11), max_tokens: 400,
          messages: [{ role: 'user', content: prompt }], tools: [{ type: 'function', function: tool }] }),
        signal: AbortSignal.timeout(90_000),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok && !j.error) return [200, j.choices?.[0]?.message?.tool_calls ? `tool_call via ${j.model}` : `text via ${j.model}`];
      return [j.error?.code ?? r.status, String(j.error?.message ?? '').slice(0, 140)];
    }
    const id = model.slice(7);
    const base = `https://generativelanguage.googleapis.com/v1beta/models/${id}`;
    const embed = /embedding/.test(id);
    const speech = kindOf(id) === 'speech';
    const body = embed
      ? { content: { parts: [{ text: 'hi' }] }, ...(p.dimensions ? { outputDimensionality: p.dimensions } : {}) }
      : speech
        ? { contents: [{ role: 'user', parts: [{ text: 'Say: hello.' }] }],
          generationConfig: { responseModalities: ['AUDIO'] } }
        : { contents: [{ role: 'user', parts: [{ text: prompt }] }], tools: [{ functionDeclarations: [tool] }] };
    const r = await fetch(`${base}:${embed ? 'embedContent' : 'generateContent'}`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90_000),
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      if (embed) return [200, `dim ${j.embedding?.values?.length}`];
      const parts = j.candidates?.[0]?.content?.parts ?? [];
      if (speech) {
        const audio = parts.find((x) => x.inlineData)?.inlineData;
        return audio ? [200, `audio ${audio.mimeType}, ${Math.round((audio.data.length * 3) / 4 / 1024)} KiB`] : [200, 'no audio'];
      }
      return [200, parts.some((x) => x.functionCall) ? 'tool_call' : 'text'];
    }
    const e = j.error ?? {};
    const quotas = (e.details ?? []).flatMap((d) => d.violations ?? []).map((v) => v.quotaId ?? '');
    const limit = (e.message ?? '').match(/limit: (\d+)/)?.[1];
    if (r.status === 429 && quotas.some((q) => q.includes('FreeTier')) && limit === '0') {
      return [402, 'no free tier for this model (FreeTier quota limit 0)'];
    }
    const quotaNote = quotas.length ? ` quotas=${quotas.join(',')} limit=${limit ?? '?'}` : '';
    return [r.status, `${e.status ?? ''} ${String(e.message ?? '').slice(0, 100)}${quotaNote}`];
  }

  /** Calls one deployment, retrying transient failures twice. */
  async function withRetry(entry) {
    let code;
    let msg;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        [code, msg] = await once(entry);
      } catch (e) {
        [code, msg] = ['ERR', e.name];
      }
      if (![429, 503, 'ERR'].includes(code) || attempt === 3) break;
      await sleep(15_000 * attempt);
    }
    return [code, msg];
  }

  console.log('Live calls:');
  const results = await Promise.all(list.map(withRetry));
  for (const [i, entry] of list.entries()) {
    const [code, msg] = results[i];
    console.log(`  ${entry.model_name} <- ${entry.litellm_params.model} | ${code} | ${redact(String(msg))}`);
    if (code === 402) err(`${entry.model_name}: ${entry.litellm_params.model} has no free tier`);
    else if (code === 404) err(`${entry.model_name}: ${entry.litellm_params.model} not found`);
    else if (code === 401 || code === 403) err(`${entry.model_name}: key rejected (${code})`);
    else if (code !== 200) warn(`${entry.model_name}: ${entry.litellm_params.model} failed live (${code}), may be transient`);
  }
}
