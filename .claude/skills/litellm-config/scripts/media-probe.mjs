#!/usr/bin/env node
/**
 * Try image, speech or music generation on OpenRouter or Gemini models and
 * save whatever comes back, to see which media models answer for free.
 *
 * Usage:
 *   node media-probe.mjs <provider/model> [...] [--out <dir>] [--env <file>]
 *
 * provider is openrouter/ or gemini/. The kind of output asked for follows the
 * model id: "tts" asks for speech, "lyria" for music, anything else for an
 * image. Keys come from litellm/.env, read by this script itself; only model
 * names, statuses and saved file paths are printed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../../..');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const envFile = opt('--env') ?? resolve(repo, 'litellm/.env');
const outDir = resolve(opt('--out') ?? join(tmpdir(), 'media-probe'));
const models = args;
if (!models.length) {
  console.error('Usage: node media-probe.mjs <provider/model> [...] [--out <dir>] [--env <file>]');
  process.exit(2);
}

const env = {};
for (const line of readFileSync(envFile, 'utf8').split('\n')) {
  const m = line.match(/^(OPENROUTER_API_KEY|GEMINI_API_KEY)=(.*)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
}
const redact = (s) => Object.values(env).reduce((a, v) => (v ? a.split(v).join('[k]') : a), String(s));

/** @param {string} id */
function kindOf(id) {
  if (/tts/.test(id)) return 'speech';
  if (/lyria/.test(id)) return 'music';
  return 'image';
}

const PROMPTS = {
  image: 'Generate an image: a small red paper boat on a calm blue lake at sunrise, flat illustration.',
  speech: 'Say cheerfully: Hello from the free tier test.',
  music: 'Compose a 10-second calm lo-fi piano loop.',
};

/** Saves base64 data with an extension from its MIME type. */
function save(name, mime, b64) {
  if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
  const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav' }[mime] ?? (mime?.split('/')[1]?.split(';')[0] || 'bin');
  const file = join(outDir, `${name.replace(/[^a-z0-9.-]+/gi, '_')}.${ext}`);
  writeFileSync(file, Buffer.from(b64, 'base64'));
  return file;
}

/** Wraps raw 16-bit PCM in a WAV header so it plays. */
function pcmToWav(b64, rate = 24000) {
  const pcm = Buffer.from(b64, 'base64');
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]).toString('base64');
}

async function gemini(id) {
  const kind = kindOf(id);
  const generationConfig = kind === 'image' ? { responseModalities: ['IMAGE', 'TEXT'] }
    : kind === 'speech' ? { responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } } }
      : {};
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${id}:generateContent`, {
    method: 'POST',
    headers: { 'x-goog-api-key': env.GEMINI_API_KEY ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: PROMPTS[kind] }] }], generationConfig }),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = j.error ?? {};
    const quotas = (e.details ?? []).flatMap((d) => d.violations ?? []).map((v) => v.quotaId ?? '');
    const limit = (e.message ?? '').match(/limit: (\d+)/)?.[1];
    if (r.status === 429 && quotas.some((q) => q.includes('FreeTier')) && limit === '0') return [402, 'no free tier'];
    return [r.status, `${e.status ?? ''} ${String(e.message ?? '').slice(0, 120)}`];
  }
  const parts = j.candidates?.[0]?.content?.parts ?? [];
  const media = parts.find((p) => p.inlineData);
  if (!media) return [200, `no media in reply (${parts.map((p) => Object.keys(p)).flat().join(',') || 'empty'})`];
  let { mimeType, data } = media.inlineData;
  if (/^audio\/(L16|pcm)/i.test(mimeType)) {
    data = pcmToWav(data, Number(mimeType.match(/rate=(\d+)/)?.[1] ?? 24000));
    mimeType = 'audio/wav';
  }
  return [200, `saved ${save(`gemini-${id}`, mimeType, data)}`];
}

async function openrouter(id) {
  const kind = kindOf(id);
  const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.OPENROUTER_API_KEY ?? ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: id, modalities: kind === 'image' ? ['image', 'text'] : ['audio', 'text'],
      messages: [{ role: 'user', content: PROMPTS[kind] }] }),
    signal: AbortSignal.timeout(180_000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) return [j.error?.code ?? r.status, String(j.error?.message ?? '').slice(0, 140)];
  const msg = j.choices?.[0]?.message ?? {};
  const img = msg.images?.[0]?.image_url?.url;
  if (img?.startsWith('data:')) {
    const [, mime, b64] = img.match(/^data:([^;]+);base64,(.*)$/) ?? [];
    return [200, `saved ${save(`openrouter-${id}`, mime, b64)}`];
  }
  const audio = msg.audio?.data;
  if (audio) return [200, `saved ${save(`openrouter-${id}`, `audio/${msg.audio.format ?? 'mp3'}`, audio)}`];
  return [200, `no media in reply (message keys: ${Object.keys(msg).join(',')}; cost ${j.usage?.cost ?? '?'})`];
}

for (const model of models) {
  let result;
  try {
    if (model.startsWith('gemini/')) result = await gemini(model.slice(7));
    else if (model.startsWith('openrouter/')) result = await openrouter(model.slice(11));
    else result = ['ERR', 'prefix the model with openrouter/ or gemini/'];
  } catch (e) {
    result = ['ERR', e.name];
  }
  console.log(`${model} (${kindOf(model)}) | ${result[0]} | ${redact(result[1])}`);
}
