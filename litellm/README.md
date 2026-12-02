# litellm

[LiteLLM](https://docs.litellm.ai) proxy: one OpenAI-compatible endpoint in
front of many LLM providers, with virtual keys, spend tracking and an admin UI
at `/ui`.

Three containers: `litellm`, `db` (PostgreSQL) for keys, teams, budgets and spend
logs, and `cache` (Redis) for the response cache.

## Setup

1. Set `LITELLM_MASTER_KEY`, `UI_PASSWORD`, `POSTGRES_PASSWORD` and the
   provider keys `OPENROUTER_API_KEY` and `GEMINI_API_KEY`.
2. Map the domain to port `4000` and deploy. Prisma migrations run on start.
3. Open `/ui` and log in with `UI_USERNAME` / `UI_PASSWORD`.

Health check: `GET /health/liveliness`, also the compose healthcheck.

## Models

`config.yaml` holds the model list, the `auto` alias and its fallbacks, and
the proxy settings. The `Dockerfile` copies it to `/app/config.yaml`, so editing it
rebuilds and redeploys the service.

It is built into the image rather than bind-mounted because Coolify does not
place repository files beside the compose file it runs: a `./config.yaml` bind
mount finds nothing there, and Docker mounts an empty directory in its place. Every provider key in it is an `os.environ/` reference,
so the file carries no secrets.

Models come from two providers only, each on its free plan, and only stable
versions are used:

- **OpenRouter:** models priced at zero in OpenRouter's model list, which are
  the ids ending in `:free`, plus `openrouter/free`. An id or name carrying a
  version tag such as `preview`, `beta`, `alpha`, `exp` or `latest` is left out.
- **Gemini API:** `gemini-embedding-001` and the text-to-speech models
  `gemini-3.8-flash-tts` and `gemini-3.8-flash-lite-tts`, all on the free tier.
  Gemma and the free Gemini chat models are left out: on the free tier they
  kept answering 503 "high demand". The image and music models, and the
  Gemini 4 models other than Hydrogen, have no free tier at all.

A model whose free access ends is dropped rather than kept as a paid entry.
Entries that share a `model_name` are load-balanced, so the same model on a
second provider can join a group to absorb rate limits.

`auto` is the one model clients ask for when they do not pick one: a
`model_group_alias` pointing at the strongest free model with reliable tool
calls that answers within the timeout, now `nemotron-3.5-super-vl`. Its
`fallbacks` rule is keyed on `auto` itself; LiteLLM does not apply a rule keyed
on the target group to requests that came in through the alias. When it fails,
`auto` falls back to `gemma-4-26b-a4b-it`, `gemma-4-31b-it` and last
`openrouter-free`, OpenRouter's router over any free model, whose answers vary
in quality. Changing the flagship means changing the alias line only; clients
keep asking for `auto`.

`request_timeout: 60` bounds each attempt, so a hanging model hands over to
its fallback before Cloudflare's 120-second proxy timeout closes the request.
A model that keeps needing longer than that for a short answer is dropped.

More aliases give each other kind of model one default name: `vision` for
image input (`nemotron-3.5-super-vl`, falling back to the two Gemma models,
which also read images), `embedding` for `gemini-embedding-001`
(`/v1/embeddings`) and `tts` for
`gemini-3.8-flash-tts` (`/v1/audio/speech`), which falls back to
`gemini-3.8-flash-lite-tts`. Gemini voices are named, such as `Kore`, and the
output is WAV. The TTS entries carry `model_info.mode: audio_speech` so the
proxy treats them as speech models.

OpenRouter counts free requests per account across all `:free` models (1,000
a day once the account has bought credits), so free OpenRouter entries share
one budget. Free models are often rate-limited upstream: `allowed_fails: 3`
and `cooldown_time: 60` take a failing deployment out of rotation for a
minute.

Models can also be added in the admin UI. `STORE_MODEL_IN_DB` keeps those in
PostgreSQL, so they survive a redeploy without touching the file.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `LITELLM_MASTER_KEY` | — | Admin API key; must start with `sk-` |
| `LITELLM_SALT_KEY` | — | Encrypts provider credentials stored in the database; never change it once set |
| `UI_USERNAME` / `UI_PASSWORD` | `admin` / — | Admin UI login |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `litellm` / — / `litellm` | Database credentials, read by both containers |
| `OPENROUTER_API_KEY` | empty | Every chat model, including `auto` |
| `GEMINI_API_KEY` | empty | `embedding` and `tts` models |
| `STORE_MODEL_IN_DB` | `True` | Keep UI-added models in PostgreSQL |
| `LITELLM_MODE` | `PRODUCTION` | Skips loading a `.env` inside the container |
| `LITELLM_LOG` | `ERROR` | Log level |
| `LITELLM_CONFIG_PATH` | `/app/config.yaml` | Config file LiteLLM loads |
| `LITELLM_CONFIG` | `model_list: []` | Config content, written to `/etc/litellm/config.yaml` |

`LITELLM_MASTER_KEY`, `LITELLM_SALT_KEY` and `UI_PASSWORD` fail fast if
unset: the master key is the only thing between the domain and every provider
key behind the proxy. Without a salt key LiteLLM encrypts stored credentials
with the master key, so rotating the master key would make them unreadable;
the salt key separates the two. When adding a salt key to a database that
already holds credentials, set it to the current master key, which keeps them
readable.

The database keeps keys, budgets and spend, not request errors
(`disable_error_logs`), so failing free models do not grow it. No metrics
callbacks are set; add Prometheus or Langfuse only with something that
collects them.

`REDIS_HOST` and `REDIS_PORT` are fixed in `compose.yml`, as properties of this
layout. Redis runs without a password, so `config.yaml` passes none; it is
reachable only on the stack's own network.

`config.yaml` names each provider key explicitly with `os.environ/`. An unset key disables only the models that reference it; LiteLLM starts and
passes its health check with every provider key unset.

## Storage

| Volume | Mount | Holds |
| --- | --- | --- |
| `db-data` | `/var/lib/postgresql/data` | The database |
| `cache-data` | `/data` | Redis append-only file |

## Images

The `Dockerfile` builds on `ghcr.io/berriai/litellm-database`, the variant
with the Prisma client for PostgreSQL built in.

It tracks `main-stable`. After the v1.107.0 supply-chain compromise
(2026-10-21) upstream moved its releases to a separate pipeline,
`BerriAI/project-releaser`, whose images carry SLSA provenance naming
`https://github.com/BerriAI/litellm` as the source and are signed with cosign
(the verify command is in each release's notes). Before a deploy that pulls a
new image, that provenance and the absence of `cook.pth` in site-packages are
the checks worth running.

`postgres:16-alpine` and `redis:7-alpine` track their major versions. Moving
PostgreSQL to a new major needs a dump and restore; the data directory does
not carry across majors.

## Resources

`litellm` is capped at 4 GB of memory. Gunicorn runs two workers and recycles
each after 1000 requests, which bounds the slow memory growth of long-lived
LiteLLM workers.
