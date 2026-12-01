---
name: litellm-config
description: Add, remove, review or test models in litellm/config.yaml under this repo's free-and-stable policy — OpenRouter free models and the Gemini embedding model only — with a bundled script that checks pricing, stability, Gemini free-tier access, model_name groups, aliases and fallbacks, and calls deployments or candidate models with the stack's keys from litellm/.env without a .env approval prompt. Use when changing the LiteLLM model list, routing aliases or fallbacks, testing whether a model works or is free, or when a model starts failing or charging. Not for debugging the LiteLLM container itself (debug-service).
---

# LiteLLM model config

Keep `litellm/config.yaml` to models that cost nothing and are stable, and
prove each one answers before the change ships.

## Policy

- **Providers:** OpenRouter and the Gemini API only. Any other provider prefix
  fails the check.
- **OpenRouter, free:** a model is free when every price field in
  `https://openrouter.ai/api/v1/models` is `0` (the same filter as
  `openrouter.ai/models?max_price=0`). Those ids end in `:free`; the one
  exception is `openrouter/free`, OpenRouter's router over its free models.
  OpenRouter uses no `-free` suffix; that form belongs to other routers.
- **Gemini, free:** the embedding model (`gemini-embedding-*`) and the
  text-to-speech models (`*-tts`) only. Gemma and the free Gemini chat models
  kept answering 503 "high demand" on the free tier, and the image, music and
  most Gemini 4 models have no free tier. A TTS entry needs
  `model_info: mode: audio_speech`. Adding another Gemini family means
  widening `GEMINI_ALLOWED` in the script, after a probe shows it answering.
- **Stable:** no version tag in the id or display name: `preview`, `beta`,
  `alpha`, `exp`/`experimental`, `rc`, `latest` (a hot-swapped alias),
  `nightly`, `snapshot`, `dev`, `test`, `canary`, `early`. Google's model docs
  name four version kinds, stable, preview, latest and experimental; only
  stable is used.
- **Groups:** entries that share a `model_name` are load-balanced, so they
  must be the same model on different providers: never mix chat and
  embedding, never list one deployment twice, and keep embedding
  `dimensions` equal, since clients store vectors of one size.
- **Routing:** each kind has one default alias in `model_group_alias`: `auto`
  for chat, `vision` for image input, `embedding` and `tts`. `auto` points at
  the flagship (the strongest free model with reliable tool calls that
  answers a short prompt within `request_timeout`, 60 s), with `fallbacks`
  keyed on `auto` and `openrouter-free` last; `vision` falls back to other
  image-reading models, `tts` to the other TTS model. Time a flagship
  candidate three times with the `litellm-api` workspace skill's `chat`; a
  model that needs longer than the timeout is dropped. Key the
  rule on the alias: LiteLLM ignores a rule keyed on the target group for
  requests that name the alias (tested on 1.110.4 and 1.111.1). To change the
  flagship, change the alias line; clients keep asking for `auto`. An alias
  must not reuse a `model_name`. Every fallback source and target must exist,
  targets as a `model_name` of the same kind.

## Free-tier check for Gemini

The Gemini API has no field saying whether a model or key is on the free
tier. The check is a real call with the deployment's key:

- `200` — the model is reachable on that key's tier.
- `429` whose quota ids end in `-FreeTier` with `limit: 0` — the key is on the
  free tier and this model has none. The script reports it as `402` and an
  error.
- `429` with a non-zero limit, or `503` "high demand" — transient; the script
  retries twice, then warns.

This proves free access only while the key's project stays on the free tier:
a project with billing on answers `200` for paid models too. Confirm the tier
by probing a model with no free tier, such as `gemini/gemini-4-carbon`; a
`402` confirms it.

## Keys

The script reads the stack's keys from `litellm/.env` by itself, only the
ones the models need, and never prints them. Leave the path off the command
line so no `.env` approval prompt fires; `--env <file>` points at another
file. This is the one sanctioned way to read `litellm/.env`: never `cat`,
`grep` or print it.

## Steps

Run every command from the repo root. The script is
`.claude/skills/litellm-config/scripts/check-config.mjs`, shortened to
`check-config.mjs` below.

1. Install its one dependency once:
   `npm ci --prefix .claude/skills/litellm-config/scripts`.
2. List candidates: `node check-config.mjs --list-free` prints OpenRouter's
   free, stable models and whether each supports tool calls. Prefer models
   with tool support.
3. Try a model before adding it:
   `node check-config.mjs --probe openrouter/<id>:free,gemini/<id>` calls each
   one with a tool-call prompt (or an embedding) and reports `200`, `402` (no
   free tier) or the upstream error.
   For media models, `node .claude/skills/litellm-config/scripts/media-probe.mjs <provider/model> ...`
   asks for an image, speech (`tts` in the id) or music (`lyria`) and saves
   what comes back to the system temp folder, under `media-probe/`.
4. Edit `litellm/config.yaml`. Name a group after the model, without provider
   or `:free` (`gemma-4-31b-it`), so the same model on another provider joins
   it. When a group is removed, drop it from `fallbacks` too, and keep
   `compose.yml`, `.env.example` and `litellm/README.md` in step with the keys
   and models.
5. Static check: `node check-config.mjs` must print `OK`.
6. Live check: `node check-config.mjs --live` calls every deployment. Fix every
   `ERROR`; a `WARN` for a 429, 503 or timeout is upstream load.
7. Router check: `uvx --with pyyaml --from 'litellm==<deployed version>' python .claude/skills/litellm-config/scripts/router-probe.py`
   loads the config into LiteLLM's own Router and calls `auto`, `embedding`
   and `tts` the way the proxy does, fallbacks included. It is Python because
   only LiteLLM's SDK can show how LiteLLM routes.
8. Pushing `litellm/` rebuilds and restarts the Coolify app: say so and wait
   for a yes. After it deploys, check `/model/info` and one call through the
   proxy.

## Boundaries

- Removing a `model_name` breaks clients that call it by that name. Name the
  removed groups when reporting.
