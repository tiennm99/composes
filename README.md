# composes

My docker compose collection — one directory per service, each self-contained.
Tuned to my own setup rather than written as general-purpose templates.

Services are deployed through [Coolify](https://coolify.io), with
[Dokploy](https://dokploy.com) supported as an optional extra. The platform
owns what a standalone compose file would otherwise declare:

- **No published ports.** The platform attaches the container to its proxy
  network and maps a domain to the internal port. Publishing one would also
  expose it on the host.
- **No `container_name:`.** Compose derives it from the directory.

Every container does set `restart: unless-stopped`. Coolify would inject the
same value on its own, but Dokploy leaves an omitted policy alone, which in its
default compose mode means the container stays down after a reboot.

Services that publish ports or set `container_name:` say so in their own
README.

Domains sit behind Cloudflare's proxy (orange cloud) with SSL/TLS set to
Full (strict), so Cloudflare can block AI crawlers before they reach the
server. Keep each domain `https://` in Coolify: Traefik still issues its own
Let's Encrypt certificate, which Full (strict) requires. A wildcard record
covers most hosts; a record Coolify creates on its own is DNS-only, so switch
it to proxied in Cloudflare. Coolify's proxy configuration on each server
trusts Cloudflare's IP ranges (`forwardedHeaders.trustedIPs` on both
entrypoints), so services see the visitor's IP in `X-Forwarded-For`.

## Layout

```
<service>/
  compose.yml     # the service definition
  README.md       # what it is, its variables, how it's wired
  .env.example    # required variables, committed
  .env            # real values, gitignored
  docs/           # known issues and research, optional
```

Compose names the project after its directory, so `gitea/` comes up as
the `gitea` project with its own network and volumes.

Each service README covers only its own service. Shared conventions live here
and are not repeated or linked from a service, so editing one service never
touches another's directory — each is a separate Coolify app deploying on a
`<service>/**` watch path that ignores `<service>/docs/**`.

A service directory holds only what its deploy reads, plus its own `docs/`
for known issues, troubleshooting and research. Each Coolify app's watch paths
are `<service>/**` and `!<service>/docs/**`, so editing a service's docs, or
anything outside its directory, never redeploys it. The root `docs/` covers the
repo as a whole; agent skills live in `.claude/skills/`.

The workspace services (`orca`, `t3code`, `code-server`) ship a minimal image.
[docs/workspace-tools.md](docs/workspace-tools.md) has the commands that
install `gh`, `glab`, the Docker client, other tools and fonts into the home
volume.

## Upstream sources

`.sources/` holds checkouts of the upstream repositories behind these images,
cloned as `.sources/<owner>/<repo>` when a service needs debugging against its
real code. Only the empty directory is tracked; its contents are gitignored.
The `debug-service` skill in `.claude/skills/` walks through the process.

## Usage

In Coolify or Dokploy, point a Docker Compose resource at the service directory
and set the environment variables from its `.env.example`. To move an existing
deployment and its data onto that resource, use the `migrate-service` skill in
`.claude/skills/`.

Locally:

```sh
cd <service>
cp .env.example .env    # then fill it in
docker compose up -d
docker compose logs -f
docker compose down
```

`.env` is picked up automatically because it sits next to `compose.yml`. Never
commit it — the root `.gitignore` covers `.env`/`*.env` and re-includes
`.env.example`.

## Services

Each links to its own README for variables, ports, and storage.

| Service | What it is |
| --- | --- |
| [alloy](alloy/README.md) | Grafana Alloy shipping host and Docker telemetry to Grafana Cloud |
| [cloudflared](cloudflared/README.md) | Cloudflare Tunnel connector, for reaching a host service such as SSH without an inbound port |
| [code-server](code-server/README.md) | VS Code in the browser from the official image |
| [couchdb](couchdb/README.md) | CouchDB from the official image, set up as the Self-hosted LiveSync server for Obsidian |
| [diun](diun/README.md) | Image-update notifier, reading the Docker API through a read-only proxy |
| [gitea](gitea/README.md) | Gitea backed by PostgreSQL |
| [gitea-mirror](gitea-mirror/README.md) | gitea-mirror, mirroring GitHub repos into Gitea |
| [gitlab](gitlab/README.md) | GitLab Community Edition from the official all-in-one image |
| [goclaw](goclaw/README.md) | GoClaw multi-tenant AI agent gateway, with PostgreSQL and pgvector |
| [hermes](hermes/README.md) | Hermes Agent with its built-in web dashboard |
| [karakeep](karakeep/README.md) | Karakeep bookmark manager with AI tagging, Meilisearch and headless Chrome |
| [litellm](litellm/README.md) | LiteLLM proxy in front of many LLM providers, with PostgreSQL and Redis |
| [nextcloud](nextcloud/README.md) | Nextcloud file sync and share, with PostgreSQL, Redis and a cron container |
| [obsidian](obsidian/README.md) | Obsidian desktop in the browser, from the LinuxServer image |
| [open-webui](open-webui/README.md) | Open WebUI chat interface for OpenAI-compatible and Ollama providers |
| [openclaw](openclaw/README.md) | OpenClaw AI agent gateway, with built-in browser automation |
| [openmausbot](openmausbot/README.md) | OpenMausBot team of AI bots, reached over Tailscale |
| [orca](orca/README.md) | Orca headless server (`orca serve`) for browser, desktop and mobile clients; not production ready |
| [owncloud](owncloud/README.md) | ownCloud file sync and share, with MariaDB and Redis |
| [qbittorrent](qbittorrent/README.md) | qBittorrent with the VueTorrent web UI, from the LinuxServer image |
| [t3code](t3code/README.md) | T3 Code server for running coding agents from web, desktop and mobile apps |
| [traffmonetizer](traffmonetizer/README.md) | TraffMonetizer bandwidth-sharing client |
| [webtop](webtop/README.md) | Ubuntu XFCE desktop in the browser |
| [wg-easy](wg-easy/README.md) | WireGuard VPN server with a web UI for managing clients |

Services I no longer run are kept as history in [archived/](archived/README.md).
They are not deployed or maintained.

Licensed under Apache 2.0 — see [LICENSE](LICENSE).
