# litellm

[LiteLLM](https://docs.litellm.ai) proxy: one OpenAI-compatible endpoint in
front of many LLM providers, with virtual keys, spend tracking and an admin UI
at `/ui`.

Three containers: `litellm`, `db` (PostgreSQL) for keys, teams, budgets and spend
logs, and `cache` (Redis) for the response cache.

## Setup

1. Set `LITELLM_MASTER_KEY`, `UI_PASSWORD`, `POSTGRES_PASSWORD` and the
   provider keys `OPENROUTER_API_KEY`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`,
   `TOKENROUTER_API_KEY`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
2. Map the domain to port `4000` and deploy. Prisma migrations run on start.
3. Open `/ui` and log in with `UI_USERNAME` / `UI_PASSWORD`.

Health check: `GET /health/liveliness`, also the compose healthcheck.

## Models

`config.yaml` holds the model list, the `model_group_alias` routing and the
proxy settings. The `Dockerfile` copies it to `/app/config.yaml`, so editing it
rebuilds and redeploys the service.

It is built into the image rather than bind-mounted because Coolify does not
place repository files beside the compose file it runs: a `./config.yaml` bind
mount finds nothing there, and Docker mounts an empty directory in its place. Every provider key in it is an `os.environ/` reference,
so the file carries no secrets.

Every model in the list is free to call. A provider whose free model is
retired or starts charging is dropped rather than kept as a paid entry.
Entries that share a `model_name` (`nemotron-3-ultra` on OpenRouter and NVIDIA
NIM, `gemma-4-31b-it` on OpenRouter and Gemini) form one group, so a rate limit
on one provider is absorbed by the other.

`model_group_alias` has one entry, `default`, pointing at `openrouter-free`,
OpenRouter's router over its free models. Clients that do not care which model
answers ask for `default`. OpenRouter counts free requests per account across
all `:free` models (1,000 a day once the account has bought credits), so free
OpenRouter entries share one budget.

Free models are often rate-limited upstream. `allowed_fails: 3` and
`cooldown_time: 60` take a failing deployment out of rotation for a minute,
and `fallbacks` retries `openrouter-free` on `nemotron-3-ultra`,
`deepseek-v4.1-flash` and `gemini-3.5-flash-lite`, all free and on other
providers.

`gemini-3.8-flash` is commented out: on the free tier it answered every call
with 503 "high demand". The other commented-out entries (OrcaRouter, Kilo,
Z.ai) are free models whose provider is optional; enable one by uncommenting it together with its key in
`compose.yml`.

Models can also be added in the admin UI. `STORE_MODEL_IN_DB` keeps those in
PostgreSQL, so they survive a redeploy without touching the file.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `LITELLM_MASTER_KEY` | — | Admin API key; must start with `sk-` |
| `UI_USERNAME` / `UI_PASSWORD` | `admin` / — | Admin UI login |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `litellm` / — / `litellm` | Database credentials, read by both containers |
| `OPENROUTER_API_KEY` | empty | OpenRouter models, including `openrouter-free`, the alias target |
| `GEMINI_API_KEY` | empty | Gemini chat models and `gemini-embedding-001` |
| `NVIDIA_API_KEY` | empty | NVIDIA NIM models (`kimi-k3.1-pro`, one `nemotron-3-ultra` deployment) |
| `TOKENROUTER_API_KEY` | empty | `deepseek-v4.1-flash` |
| `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` | empty | Workers AI models (`glm-4.7-flash`, `qwen3.8-27b`) |
| `STORE_MODEL_IN_DB` | `True` | Keep UI-added models in PostgreSQL |
| `LITELLM_MODE` | `PRODUCTION` | Skips loading a `.env` inside the container |
| `LITELLM_LOG` | `ERROR` | Log level |
| `ORCAROUTER_API_KEY`, `KILO_API_KEY`, `ZAI_API_KEY` | optional | Keys for the commented-out free models in `config.yaml` |

`LITELLM_MASTER_KEY` and `UI_PASSWORD` fail fast if unset: the master key is
the only thing between the domain and every provider key behind the proxy.

`REDIS_HOST` and `REDIS_PORT` are fixed in `compose.yml`, as properties of this
layout. Redis runs without a password; it is reachable only on the stack's
own network.

Provider keys use the vendor's own variable names (`NVIDIA_API_KEY`,
`CLOUDFLARE_API_TOKEN`) rather than LiteLLM's defaults (`NVIDIA_NIM_API_KEY`,
`CLOUDFLARE_API_KEY`); `config.yaml` names each one explicitly with
`os.environ/`. An unset key disables only the models that reference it; LiteLLM starts and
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
