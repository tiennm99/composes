# karakeep

[Karakeep](https://docs.karakeep.app): a self-hosted bookmark and
read-it-later app that tags and summarizes saved links with an LLM.

Three containers:

- `karakeep`: the web app and background workers, serving on port `3000`.
  It keeps its SQLite database and saved assets under `/data`.
- `browser`: headless Chrome that crawls pages and takes screenshots.
- `search`: Meilisearch, for full-text search.

## Setup

1. Set `NEXTAUTH_SECRET`, `MEILI_MASTER_KEY` and `NEXTAUTH_URL`.
2. Optionally set `OPENAI_API_KEY` for AI tagging (see below).
3. Map the domain to port `3000` and deploy.
4. Open the domain and sign up. The first account becomes the admin.
5. Set `DISABLE_SIGNUPS=true` and redeploy.

Health check: `GET /api/health`, built into the image.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| **Login sessions** | | |
| `NEXTAUTH_SECRET` | — | Signs login sessions |
| `NEXTAUTH_URL` | — | Public URL, used in auth redirects and links |
| **Search** | | |
| `MEILI_MASTER_KEY` | — | Meilisearch key, shared by `karakeep` and `search` |
| **Signups** | | |
| `DISABLE_SIGNUPS` | `false` | Blocks new accounts, including the first one |
| **AI provider** | | |
| `OPENAI_API_KEY` | empty | OpenAI key, or the key of `OPENAI_BASE_URL`; empty turns AI tagging off |
| `OPENAI_BASE_URL` | unset | OpenAI-compatible endpoint ending in `/v1`; unset means OpenAI |
| **Models and tagging output** | | |
| `INFERENCE_TEXT_MODEL` / `INFERENCE_IMAGE_MODEL` | `gpt-6-luna` / `gpt-4o-mini` | Models for text and image tagging |
| `INFERENCE_OUTPUT_SCHEMA` | `structured` | Response format requested for tagging: `structured`, `json` or `plain` |
| `INFERENCE_MAX_OUTPUT_TOKENS` | `2048` | Output token cap per inference call |
| `INFERENCE_JOB_TIMEOUT_SEC` | `30` | Time limit for one tagging job |
| **Embeddings** | | |
| `EMBEDDING_ENABLE_AUTO_INDEXING` | on with OpenAI | Embed every bookmark for semantic search and tag suggestions |
| `EMBEDDING_TEXT_MODEL` | `text-embedding-3-small` | Embedding model |
| `EMBEDDING_DIMENSIONS` | `1536` | Vector size the model returns |
| `EMBEDDING_CONTEXT_LENGTH` | `8000` | Characters of each bookmark sent for embedding |
| **Node.js** | | |
| `NODE_OPTIONS` | empty | Extra Node.js flags, such as `--max-old-space-size` |
| **Optional** | | |
| `INFERENCE_LANG` | `english` | Language of the generated tags |
| `INFERENCE_ENABLE_AUTO_SUMMARIZATION` | `false` | Summarize every saved link |
| `CRAWLER_FULL_PAGE_ARCHIVE` | `false` | Store a full offline copy of every page |
| `MAX_ASSET_SIZE_MB` | `50` | Upload size limit |

`DISABLE_SIGNUPS` starts `false` because it also blocks the first sign-up, so
the admin account has to be created before it is turned on.

The AI settings are upstream's defaults, which call OpenAI with
`OPENAI_API_KEY`. For any other OpenAI-compatible endpoint (a local model, a
proxy), uncomment `OPENAI_BASE_URL` and the model variables in `compose.yml`
and set them to that endpoint and its model names; a commented variable is
not passed to the container. Karakeep sends an empty model name as-is, so a
model variable is either unset or a real name.

`INFERENCE_OUTPUT_SCHEMA` defaults to `structured` (a JSON schema). Models
that do not support JSON schemas work with `json`: Karakeep's tag parser
accepts loose JSON. Only tagging uses it; summaries are plain text.

A reasoning model can spend the whole 2048-token cap thinking and return
nothing, and slow models can run past 30 seconds; raise both for those. A job
that keeps failing is retried and can exhaust Node's default heap, which
`NODE_OPTIONS=--max-old-space-size=<MB>` raises.

Embeddings use the same key and endpoint as inference. Upstream turns
automatic indexing on only with OpenAI itself; with `OPENAI_BASE_URL` set,
set `EMBEDDING_ENABLE_AUTO_INDEXING=true` to use it. Karakeep rejects an
empty value, so the line stays commented out when unused. While indexing is
off the vector index stays empty and every tagging job logs a failed
similar-bookmark lookup. `EMBEDDING_DIMENSIONS` must equal the model's vector
size, or every embedding is rejected; Karakeep resizes the Meilisearch index
to it at startup. After changing it, run Admin > Background jobs >
"Regenerate embeddings for all bookmarks". `EMBEDDING_CONTEXT_LENGTH` counts
characters, so keep it under the model's token limit.

## Storage

| Volume | Mount | Holds |
| --- | --- | --- |
| `karakeep-data` | `/data` | SQLite database, screenshots, archives and uploads |
| `search-data` | `/meili_data` | Meilisearch index, rebuildable from Karakeep |

Back up `karakeep-data`. The search index can be rebuilt from the admin
settings.

## Images

`ghcr.io/karakeep-app/karakeep:release` and `karakeep-chrome:release` are
upstream's stable moving tags; `latest` is built from every commit on `main`.

`getmeili/meilisearch` is pinned to the version upstream's compose file uses.
A newer Meilisearch refuses to open an index written by an older one, so a
moving tag would break search on the next pull. Bump it together with
upstream, setting `MEILI_UPGRADE_DB=true` on `search` for the first start.
