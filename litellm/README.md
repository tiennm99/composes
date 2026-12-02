# litellm

[LiteLLM](https://docs.litellm.ai) proxy: one OpenAI-compatible endpoint in
front of many LLM providers, with virtual keys, spend tracking and an admin UI
at `/ui`.

Three containers: `litellm`, `db` (PostgreSQL) for keys, teams, budgets and spend
logs, and `cache` (Redis) for the response cache.

## Setup

1. Set `LITELLM_MASTER_KEY`, `LITELLM_SALT_KEY`, `UI_PASSWORD` and
   `POSTGRES_PASSWORD`.
2. Map the domain to port `4000` and deploy. Prisma migrations run on start.
3. Open `/ui`, log in with `UI_USERNAME` / `UI_PASSWORD`, and add models, as
   described under Config.

Health check: `GET /health/liveliness`, also the compose healthcheck.

## Config

`config.yaml` holds the proxy settings this stack needs (the Redis cache and
router state, database write batching) and no models, so the proxy starts
empty. The `Dockerfile` copies it to `/app/config.yaml`. It is built into the
image rather than bind-mounted because Coolify does not place repository
files beside the compose file it runs: a `./config.yaml` bind mount finds
nothing there, and Docker mounts an empty directory in its place.

Models and your own settings come in one of these ways:

- **Edit in place:** change `config.yaml` in your copy of the repository;
  the image rebuilds with it on the next deploy.
- **Admin UI:** models added at `/ui` are kept in PostgreSQL
  (`STORE_MODEL_IN_DB`) and survive redeploys.
- **Content:** put a whole config in `LITELLM_CONFIG`; compose writes it to
  `/etc/litellm/config.yaml`. Set `LITELLM_CONFIG_PATH` to that path to load
  it.
- **Mounted file:** mount your own file, as a volume or a Coolify file
  mount, and set `LITELLM_CONFIG_PATH` to its path in the container.

A config given by content or path replaces `config.yaml` whole, so copy the
cache and router settings into it. Provider keys stay out of the file: name
them as `os.environ/<NAME>` and set the variable, uncommenting its line in
`compose.yml`. An unset key disables only the models that reference it.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `LITELLM_MASTER_KEY` | — | Admin API key; must start with `sk-` |
| `LITELLM_SALT_KEY` | — | Encrypts provider credentials stored in the database; never change it once set |
| `UI_USERNAME` / `UI_PASSWORD` | `admin` / — | Admin UI login |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `litellm` / — / `litellm` | Database credentials, read by both containers |
| `STORE_MODEL_IN_DB` | `True` | Keep UI-added models in PostgreSQL |
| `LITELLM_MODE` | `PRODUCTION` | Skips loading a `.env` inside the container |
| `LITELLM_LOG` | `ERROR` | Log level |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY`, `GEMINI_API_KEY` | optional | Provider keys the config references |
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
(`disable_error_logs`), so failing models do not grow it. No metrics
callbacks are set; add Prometheus or Langfuse only with something that
collects them.

`REDIS_HOST` and `REDIS_PORT` are fixed in `compose.yml`, as properties of this
layout. Redis runs without a password, so `config.yaml` passes none; it is
reachable only on the stack's own network.

LiteLLM starts and passes its health check with no models and every
provider key unset.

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
