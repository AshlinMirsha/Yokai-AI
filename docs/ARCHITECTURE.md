# Current architecture

## Runtime boundaries

- `src/` is the React/Vite browser application. It owns the visual UI and uses the Supabase publishable/anon key only for Auth, Storage uploads, and RLS-protected document queries.
- `api/` contains Node-compatible Vercel serverless handlers. Provider credentials are read from server environment variables and are never sent to the browser.
- Vite mounts the same API handlers locally through a development middleware plugin.
- `supabase/migrations/` defines the workspace schema, private storage bucket, row-level security, and an atomic chat rate-limit RPC.

## AI request flow

1. The browser signs in with Supabase Auth and sends the access token to `/api/chat`.
2. The function validates the token through Supabase Auth and applies the per-user rate-limit RPC.
3. If a document is selected, the function reads its extracted text using the same user token, so document RLS still applies.
4. The function tries the selected configured provider first, then the remaining configured providers. Gemini uses its generate-content API; Groq, OpenRouter, NVIDIA NIM, and Hugging Face use their OpenAI-compatible chat endpoints.
5. Calls time out after 25 seconds. Provider errors, including HTTP 429, move to the next provider and are returned as fallback details if another provider succeeds. If every provider fails, the request fails without fabricated text.
6. The user message and successful assistant response are stored under the authenticated user’s RLS permissions.

`GET /api/models` lists only model IDs that have both a credential and a model environment variable. `POST /api/models` performs a small real completion request to check availability at that moment.

## Data and access control

`documents` stores filename, private storage path, byte size, and extracted document text. Storage paths begin with the user UUID. `conversations` stores an optional owned document association, and `chat_messages` persists chat history. `saved_prompts` and `document_templates` hold per-user reusable instructions. RLS policies scope all records and Storage objects to `auth.uid()`; conversation document references and chat message policies also verify ownership. The rate limiter uses an atomic SQL upsert and only permits the authenticated user to check their own bucket.

The browser extracts text from the DOCX `word/document.xml` part. File bytes are uploaded directly to the private Supabase bucket, avoiding Vercel request body limits. The extracted text is capped at one million characters in the database and at 30,000 characters per AI request.

## Current limitations

- The repository contains no DOCX mutation/export pipeline. Uploaded documents can be queried, but Yokai does not edit a DOCX while preserving layout or produce a filled DOCX download.
- Background document jobs are not backed by worker code. The app answers document questions directly and does not show simulated job records.
- Supabase project configuration, Auth providers, redirect URLs, and applying migrations are project-owner operations. Source changes alone do not modify the live Supabase project or Vercel deployment.
