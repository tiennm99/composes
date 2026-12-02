# openclaw

[OpenClaw](https://docs.openclaw.ai): a personal AI agent gateway with a web
Control UI, chat-channel bots and browser automation. Runs the project's
official image, in its `-browser` variant with Chromium built in.

Laid out after upstream's [Docker guide](https://docs.openclaw.ai/install/docker)
and its `docker-compose.yml`: one gateway container with the same command,
path variables, three volumes, healthcheck, `init`, dropped capabilities and
`host.docker.internal` mapping, serving the gateway and Control UI on port
`18789`. Upstream's `openclaw-cli` companion service is left out; the CLI runs
inside the gateway container with `docker exec`.

## Setup

1. Set `OPENCLAW_GATEWAY_TOKEN` and `OPENCLAW_PUBLIC_ORIGIN`.
2. Map the domain to port `18789` and deploy.
3. Open the domain and connect with the gateway token. Each new browser is
   then approved once from inside the container:
   `node openclaw.mjs devices approve`.
4. Add a model provider, as described under Config.

Health check: `docker-healthcheck.js` from the image, which calls `/healthz`,
on upstream's compose timings.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENCLAW_GATEWAY_TOKEN` | — | Control UI login and API/WebSocket key |
| `OPENCLAW_PUBLIC_ORIGIN` | — | Public origin, e.g. `https://openclaw.example.com` |
| `OPENCLAW_TRUSTED_PROXIES` | `172.16.0.0/12` | Range the reverse proxy connects from |
| `OPENCLAW_CONFIG_PATH` | `/home/node/.openclaw/openclaw.json` | Config file to load |
| `OPENCLAW_CONFIG_READONLY` | optional | `1` for a config file managed outside OpenClaw |
| `TZ` | `UTC` | Timezone for logs and schedules |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `OPENROUTER_API_KEY` | optional | Model provider keys |
| `TELEGRAM_BOT_TOKEN`, `DISCORD_BOT_TOKEN`, `SLACK_*` | optional | Chat channels |

`OPENCLAW_GATEWAY_TOKEN` is required: the gateway binds to all interfaces, and
the token is what keeps the Control UI and API closed. Provider and channel
tokens are read from the environment when their lines are uncommented.

`NODE_COMPILE_CACHE` and `OPENCLAW_NO_RESPAWN=1` are the values `doctor`
recommends on ARM and small Linux hosts: a compile cache that speeds up
repeated CLI runs, and gateway restarts that stay inside the process instead
of handing off to a supervisor, since Docker's restart policy already
supervises the container.

`OPENCLAW_TRUSTED_PROXIES` must cover the address Coolify's Traefik connects
from. Traefik joins each app's network with an address from the Docker
address pool. Docker's default pool hands out `172.17.0.0/16` to
`172.31.0.0/16`, covered by the default `172.16.0.0/12`, and then
`192.168.0.0/16` once those run out; a host with many networks or its own
`default-address-pools` needs that range here instead. `docker inspect` on
the app's network shows the address Traefik has. The gateway
answers every proxied request from an untrusted address with 403
`proxy_attribution_required`.

## Config

The rest of OpenClaw's settings live in `openclaw.json` on the state volume
and are edited in the Control UI or with `node openclaw.mjs config set`.

Upstream's guide finishes setup with one-off commands run before the gateway
first starts: `onboard`, then `config set` for `gateway.mode` and
`gateway.bind`. Coolify has no step that runs a command against an app's
volume before it starts, so the `Dockerfile` does the equivalent: it copies
`openclaw.json` into the image's state directory, and Docker seeds an empty
named volume from it on first start. The file holds those two settings, the
port, and the two reverse-proxy settings from upstream's gateway reference,
`publicOrigin` and `trustedProxies`, as `${VAR}` references that OpenClaw
resolves from the environment at load. The image's start-up `doctor --fix`
keeps the references when it rewrites the file. Without `gateway.mode` a
fresh volume crash-loops.

The seed applies only to a fresh volume. Editing `openclaw.json` in the
repository later changes nothing for an existing deployment; change the live
config instead.

The seed holds no model provider, so every choice there is the deployer's.
Providers, models and tools are set in one of these ways:

- **Edit in place:** the Control UI, or `node openclaw.mjs config set`
  inside the container. Changes stay on the state volume.
- **Environment:** uncomment a provider key such as `OPENAI_API_KEY`; its
  plugin picks it up.
- **Your own file:** mount it into the container and point
  `OPENCLAW_CONFIG_PATH` at it. Add `OPENCLAW_CONFIG_READONLY=1` when the
  file is managed outside OpenClaw (uncomment its line); the Control UI then
  cannot save changes.

OpenClaw reads no config content from an environment variable, so a file is
the only way to supply a whole config.

Tools follow the configured providers: a plugin that can generate images
makes `image_generate` available as soon as its provider has a key.

## Storage

| Volume | Mount | Holds |
| --- | --- | --- |
| `openclaw-state` | `/home/node/.openclaw` | `openclaw.json`, sessions, credentials, agent state |
| `openclaw-workspace` | `/home/node/.openclaw/workspace` | Files the agent works on |
| `openclaw-secrets` | `/home/node/.config/openclaw` | Auth-profile secrets |

The three mounts are upstream's own. `/home/node` as a whole is not mounted:
the bundled Chromium lives in `/home/node/.cache`, and a volume there would
freeze it at the first image's version. The image runs as the non-root `node`
user.

## Image

`ghcr.io/openclaw/openclaw:latest-browser` is the latest stable release with
Playwright Chromium built in, published by the project's release automation.
Upstream publishes no major tag.
