# hermes

[Hermes Agent](https://github.com/NousResearch/hermes-agent): an autonomous AI
agent with persistent memory, scheduling and chat-platform gateways, from Nous
Research's official image, with its built-in web dashboard.

Laid out after upstream's
[Docker guide](https://github.com/NousResearch/hermes-agent/blob/main/website/docs/user-guide/docker.md):
one container, one data volume at `/opt/data`, `gateway run` as the command,
and `HERMES_DASHBOARD=1` so the image's s6 supervisor also runs the dashboard
on port `9119`.

## Setup

1. Set `HERMES_DASHBOARD_PUBLIC_URL`, `HERMES_DASHBOARD_PASSWORD`,
   `HERMES_DASHBOARD_SECRET`, `LITELLM_BASE_URL` and `LITELLM_API_KEY`.
2. Map the domain to port `9119` and deploy.
3. Copy the model endpoint into the profile and point the model at it, as
   described under Model endpoint.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `HERMES_DASHBOARD_PUBLIC_URL` | — | Full public URL, e.g. `https://hermes.example.com` |
| `HERMES_DASHBOARD_USERNAME` / `HERMES_DASHBOARD_PASSWORD` | `hermes` / — | Dashboard login |
| `HERMES_DASHBOARD_SECRET` | — | Signs dashboard sessions |
| `LITELLM_BASE_URL` | — | Base URL of the OpenAI-compatible model proxy, ending in `/v1` |
| `LITELLM_API_KEY` | — | API key for that proxy |

The dashboard refuses to start on a non-loopback bind without an auth
provider, so the password is required. The username/password provider is the
one that needs no outside identity service; upstream describes it as meant
for trusted networks and recommends OAuth (Nous Portal) or self-hosted OIDC
for a public domain.

`HERMES_DASHBOARD_PUBLIC_URL` adds the domain to the dashboard's Host and
WebSocket Origin guard, which rejects requests for any other host.
`HERMES_DASHBOARD_SECRET` keeps sessions valid across restarts; without it
each restart signs with a new random key. It must decode to at least 16
bytes (base64, hex, or raw text), or the password provider does not load and
the dashboard refuses to start; `openssl rand -hex 32` is long enough.

Hermes loads `/opt/data/.env` over the process environment, so a key set in
both takes the file's value.

## Chat platforms

Telegram and the other gateway platforms are configured in the dashboard
under Messaging, which writes `TELEGRAM_BOT_TOKEN`, `TELEGRAM_ALLOWED_USERS`,
`TELEGRAM_GROUP_ALLOWED_CHATS` and their equivalents to `/opt/data/.env` and
restarts the gateway. They are not passed from Coolify, so that file is the
one place they are set.

The Coolify environment cannot be the source for them. The gateway runs with
`multiplex_profiles` on by default, and in that mode its allow-lists read
only the profile's `.env`, never the container environment: with
`TELEGRAM_ALLOWED_USERS` set only in Coolify, the bot connects but blocks
every user. Turning multiplexing off (`GATEWAY_MULTIPLEX_PROFILES=false`)
would make the environment count again, but the file still wins for any key
it holds, and the dashboard's Messaging setup writes those keys there, so a
Coolify value would be silently overridden the first time the dashboard is
used.

To edit a value by hand, change it in `/opt/data/.env` from a shell in the
container, as the `hermes` user, then run
`/opt/hermes/.venv/bin/hermes gateway restart`.

In groups the bot answers only when tagged: `telegram.require_mention` is
`true` in `/opt/data/config.yaml`, set with
`/opt/hermes/.venv/bin/hermes config set telegram.require_mention true`
followed by a gateway restart. A group message then needs an `@botusername`
mention, a `/command@botusername`, or a reply to one of the bot's messages;
DMs are not gated. Upstream defaults it to `false`, answering every group
message the bot can see. It lives in the volume for the same reason as the
allow-lists: the gateway reads it from the profile, not the container
environment.

The bot still reads the untagged group messages as context:
`telegram.observe_unmentioned_group_messages` is `true`, set the same way.
Hermes stores each skipped message, labelled with its sender, in one session
shared by the chat or topic, and hands those messages to the model as a
context-only block when it is next addressed. This needs Telegram privacy mode
off for the bot (`can_read_all_group_messages` in `getMe`), and it covers only
the chats in `TELEGRAM_GROUP_ALLOWED_CHATS`. In those chats, everyone shares
one conversation with the bot, overriding `group_sessions_per_user`; every
message lands in `state.db`, and each reply carries the observed backlog to the
model provider.

## Busy input

A message that arrives while the agent is still working waits for the current
turn to finish and then runs as the next turn: `display.busy_input_mode` is
`queue` in `/opt/data/config.yaml`, set with
`/opt/hermes/.venv/bin/hermes config set display.busy_input_mode queue`
followed by a gateway restart. Upstream defaults it to `interrupt`, where the
new message cancels the running turn. `steer` would instead inject the message
into the running turn. `/busy <mode>` in chat changes it too.

## Model endpoint

Every model call goes to one OpenAI-compatible proxy; no other provider is
configured, so do not add one from the dashboard's Keys or Config pages. The
models are the proxy's aliases, so a model change in the proxy needs no change
here.

The gateway runs with `multiplex_profiles` on, and in that mode provider keys
and `${VAR}` references resolve only from the profile's `/opt/data/.env`,
never from the container environment. `LITELLM_BASE_URL` and `LITELLM_API_KEY`
are therefore passed from the environment and then copied into that file,
where they sit together, from a shell in the container as the `hermes` user.
They are not named `OPENAI_*`: Hermes reads `OPENAI_API_KEY` as the key of
its built-in OpenAI API provider and would list that provider in `hermes model`.

```sh
/opt/hermes/.venv/bin/hermes config set LITELLM_BASE_URL "$LITELLM_BASE_URL"
/opt/hermes/.venv/bin/hermes config set LITELLM_API_KEY "$LITELLM_API_KEY"
```

The file's copy wins, so rotating either value means updating both the
environment and the file, then running
`/opt/hermes/.venv/bin/hermes gateway restart`.

`/opt/data/config.yaml` points at that pair:

| Setting | Value | Used for |
| --- | --- | --- |
| `model.provider` / `model.default` | `custom` / `auto` | Chat, and the auxiliary tasks (titles, compression) that follow it |
| `model.base_url` / `model.key_env` | `${LITELLM_BASE_URL}` / `LITELLM_API_KEY` | The proxy and its key |
| `model.context_length` | `200000` | The smallest window among the models behind `auto` |
| `auxiliary.vision.base_url` / `auxiliary.vision.key_env` / `auxiliary.vision.model` | `${LITELLM_BASE_URL}` / `LITELLM_API_KEY` / `vision` | Image input |

`fallback_providers` is empty, since the proxy has its own fallbacks, and
`auth.adopt_external_logins` is `false`, so Hermes does not pick up an outside
CLI login as a provider. Image generation is off (`image_gen` toolset
disabled), since the proxy has no image model. Text to speech stays on the
default Edge voice: the proxy's speech model returns only PCM or WAV, while
Hermes asks for MP3 or Opus. Speech to text stays on the local
faster-whisper model.

## Scheduled jobs

Cron deliveries carry only the job's own output: `cron.wrap_response` is
`false` in `/opt/data/config.yaml`, set with
`/opt/hermes/.venv/bin/hermes config set cron.wrap_response false`. Upstream
defaults it to `true`, which wraps every delivery in a
`Cronjob Response: <name>` header with the job ID and a "To stop or manage
this job" footer. It applies to every job; with it off, a job is managed by
asking the bot by name.

## Storage

| Volume | Mount | Holds |
| --- | --- | --- |
| `hermes-data` | `/opt/data` | `HERMES_HOME`: config, `.env`, sessions, memory, skills, logs, and the agent's working files |

`/opt/data` is the image's own home for all mutable state: it is the `hermes`
user's home directory, the image declares it a volume, and the dashboard's
start script uses it directly. The agent's file tools may only write under
it. The `hermes` user keeps the image's default uid, `10000`, and the image fixes
the volume's ownership for that user at start.

## Resources

The 4 GB memory and 2 CPU limits are upstream's own compose example.

## Image

`nousresearch/hermes-agent:latest` moves only on stable releases, roughly
weekly; upstream publishes no major tag. The agent's code lives in the image,
not a volume, so a new release takes effect on the next pull and recreate.
