# Yokai AI

Yokai AI is a React document assistant. Signed-in users can privately upload DOCX files, ask questions grounded in a selected document, request paragraph text edits, and download a separate generated DOCX copy. The source upload stays unchanged. AI requests go through server-side Vercel API functions and can use Gemini, Groq, OpenRouter, NVIDIA NIM, or Hugging Face with provider fallback.

DOCX editing currently supports documents with up to 18,000 characters of paragraph text. It changes paragraph text and retains the original DOCX package parts; text in an edited paragraph uses the first existing text run’s formatting. Chat rejects document context above 30,000 characters, and upload extraction rejects text above 1,000,000 characters rather than silently truncating either limit. The FastAPI pipeline described in old architecture documents was not present in this repository.

## Local setup

1. Copy `.env.example` to `.env` and fill in the Supabase URL and publishable/anon key. Add one or more AI provider credentials and model IDs. Keep AI credentials server-only: never name them with a `VITE_` prefix.
2. For local development, start the isolated Supabase stack and apply the migration locally:

   ```bash
   supabase start
   supabase db reset
   ```

   The local Supabase API URL and anon key must be used by the app. Put these in an ignored `.env.local` file to keep the remote values in `.env` intact. For a remote project, first verify that its project ref matches `VITE_SUPABASE_URL`; apply the migration only after backing up and reviewing the target.

3. Install and run:

   ```bash
   npm ci
   npm run dev
   ```

The Vite development server serves the API functions locally at `/api/*`. The migration creates private document storage, document and conversation tables, row-level policies, and an atomic per-user chat rate limit.

## Environment variables

| Variable | Use | Where it is read |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL | Frontend; also a local server fallback |
| `VITE_SUPABASE_ANON_KEY` | Public Supabase publishable/anon key | Frontend; also a local server fallback |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | Optional server aliases for the same Supabase project | API functions |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Gemini credential and model | API functions only |
| `GROQ_API_KEY` / `GROQ_MODEL` | Groq credential and model | API functions only |
| `OPENROUTER_API_KEY` / `OPENROUTER_MODEL` | OpenRouter credential and model | API functions only |
| `NVIDIA_API_KEY` / `NVIDIA_MODEL` | NVIDIA NIM credential and model | API functions only |
| `NVIDIA_BASE_URL` | Optional NVIDIA OpenAI-compatible base URL | API functions only |
| `HF_TOKEN` / `HF_MODEL` | Hugging Face credential and model | API functions only |
| `APP_ORIGIN` | Optional OpenRouter attribution header | API functions only |

On Vercel, add the two `VITE_SUPABASE_*` variables for the frontend build, then add Supabase aliases and AI provider variables in the server environment. Redeploy after changing build-time `VITE_*` values. Do not commit `.env` or API credentials.

## API

- `GET /api/models` returns configured provider names and model identifiers. It does not expose credentials.
- `POST /api/models` authenticates the user and sends a small live request to verify that a selected provider/model returns text.
- `POST /api/chat` authenticates the Supabase session, enforces a database-backed rate limit, optionally loads a user-owned document’s extracted text, calls the selected provider with fallback, and saves the conversation and messages under RLS.
- `POST /api/document-edit` authenticates and rate-limits the request, loads the owner’s original private DOCX, requests strictly validated paragraph edits, and stores a new generated DOCX plus metadata. It never overwrites the original.
- `GET /api/conversations` returns the signed-in user’s saved conversation history.

Provider failures return errors and fallback details. The API does not fabricate an answer when all providers fail.

## Checks

```bash
npm test
npm run test:integration # requires local Supabase running
npm run test:live-document-edit # requires local Supabase and Gemini credentials in ignored .env
npm run build
```

Tests for provider fallback use mocked HTTP responses and do not prove live provider availability. The signed-in model check in the app (`POST /api/models`) makes a real request. Supabase features require the migration to have been applied to the target project.

## Deployment

The root `vercel.json` provides an SPA fallback; Vercel serves files under `api/` as Node functions. Configure Vercel environment variables and apply the Supabase migration to the verified target project before deploying. Confirm the Supabase project ref and run the local database integration checks before any remote migration. No production deployment is performed by these instructions.
