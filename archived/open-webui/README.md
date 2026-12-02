# open-webui

[Open WebUI](https://docs.openwebui.com): a chat UI with users, chat history,
documents and RAG. Here it talks to one OpenAI-compatible proxy for chat,
vision and text-to-speech, and to no other model provider.

One container, serving on port `8080`. It stores everything in SQLite and a
local vector database under `/app/backend/data`.

## Setup

1. Set `WEBUI_SECRET_KEY`, `OPENAI_API_BASE_URL` and `OPENAI_API_KEY`.
2. Map the domain to port `8080` and deploy.
3. Open the domain. The first account to sign up becomes the admin.

Health check: `GET /`, also the compose healthcheck.

## Environment

Set per deployment:

| Variable | Default | Purpose |
| --- | --- | --- |
| `WEBUI_SECRET_KEY` | — | Signs login tokens and encrypts stored secrets |
| `OPENAI_API_BASE_URL` | — | The proxy's OpenAI-compatible base URL, ending in `/v1` |
| `OPENAI_API_KEY` | — | This instance's own key for the proxy |
| `BYPASS_MODEL_ACCESS_CONTROL` | `true` | Every user sees every model |

Fixed in `compose.yml`, in this order:

| Group | Variables | Value |
| --- | --- | --- |
| Connection | `OPENAI_API_BASE_URLS`, `OPENAI_API_KEYS` | The proxy URL and key above |
| | `OPENAI_API_CONFIGS` | The model picker lists only `auto` and `vision` |
| | `ENABLE_OLLAMA_API` | `false` |
| Default models | `DEFAULT_MODELS`, `TASK_MODEL_EXTERNAL` | `auto`, for new chats and for titles, tags and follow-ups |
| Text-to-speech | `AUDIO_TTS_ENGINE`, `AUDIO_TTS_MODEL`, `AUDIO_TTS_VOICE` | `openai`, `tts`, `Kore` |
| | `AUDIO_TTS_OPENAI_API_BASE_URL`, `AUDIO_TTS_OPENAI_API_KEY` | The proxy URL and key above |

`WEBUI_SECRET_KEY` is required. Without it, `start.sh` generates a key into
`/app/backend/.webui_secret_key`, outside the data volume, so every
recreated container gets a new key: everyone is logged out, and anything
encrypted with the old key can no longer be read.

The model names are aliases the proxy resolves: `auto` for chat, `vision` for
image input, `tts` for speech. Changing the models behind them needs no change
here. The proxy also lists its concrete models and other aliases, so
`OPENAI_API_CONFIGS` limits the picker to the two chat aliases; a new chat
alias has to be added there.

The text-to-speech settings are set separately because Open WebUI does not
reuse the chat connection's URL and key for speech. The proxy's `tts` model
takes named voices such as `Kore`, not OpenAI's `alloy`, and returns WAV audio,
which browsers play even though Open WebUI caches it under an `.mp3` name.

Speech-to-text and document embeddings stay on Open WebUI's built-in local
models, which run inside the container and call no provider.

Open WebUI copies these settings into its database and reads them from there.
On start it writes a setting from the environment only when the database has
no row for it, so a value edited in the admin UI wins over the environment
until that row is deleted. `ENABLE_PERSISTENT_CONFIG` stays on: turning it
off would also discard every other setting made in the admin UI. To make the
environment take over again, delete the matching rows from the `config` table
and restart.

`BYPASS_MODEL_ACCESS_CONTROL` is on because this is a single-person instance:
models do not need to be shared with users one by one.

## Storage

| Volume | Mount | Holds |
| --- | --- | --- |
| `open-webui-data` | `/app/backend/data` | `webui.db`, uploads, the vector database, and model cache |

## Image

`ghcr.io/open-webui/open-webui:latest` is the latest release. Upstream
publishes no major tag; `main` is built from every commit on the development
branch, so `latest` is the stable moving tag.
