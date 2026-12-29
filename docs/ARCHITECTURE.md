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
5. Calls time out after 25 seconds. One bounded retry is allowed for transient network/408/425/429/5xx failures, respecting short `Retry-After` values. Provider errors move to the next provider and are returned as sanitized fallback details if another provider succeeds. If every provider fails, the request fails without fabricated text.
6. The user message and successful assistant response are stored under the authenticated user’s RLS permissions.

## DOCX completion flow

1. `/api/document-edit` validates the bearer token, document ownership, instruction size, and rate limit.
2. The function downloads the original object using the user's token and checks DOCX ZIP/package bounds.
3. Paragraphs in `word/document.xml` receive stable request-local target IDs. The selected model returns JSON edits only.
4. The API validates target IDs, operations, duplicate targets, and content length before applying text updates to a copy of the package.
5. The copy is uploaded to a new private storage path and recorded as a document version linked to its source.
6. The browser requests a short-lived signed download URL. The original file is not overwritten.

`GET /api/models` lists only model IDs that have both a credential and a model environment variable. Its registry marks untested models as configured/unverified and leaves unverified capabilities unknown. `POST /api/models` performs a small real completion request to check availability at that moment. Request logs include provider/model, status/category, elapsed time, retry count, fallback state, and a request ID without storing prompt or document text.

## Data and access control

`documents` stores filename, private storage path, byte size, and extracted document text. Storage paths begin with the user UUID. `conversations` stores an optional owned document association, and `chat_messages` persists chat history. `saved_prompts` and `document_templates` hold per-user reusable instructions. RLS policies scope all records and Storage objects to `auth.uid()`; conversation document references and chat message policies also verify ownership. The rate limiter uses an atomic SQL upsert and only permits the authenticated user to check their own bucket.

The browser extracts text from the DOCX `word/document.xml` part. File bytes are uploaded directly to the private Supabase bucket, avoiding Vercel request body limits. Upload extraction rejects text above one million characters; chat rejects selected document context above 30,000 characters; DOCX completion rejects documents above 18,000 characters. These bounds return errors instead of silently dropping document text.

## Current limitations

- DOCX edits cover paragraph text in `word/document.xml`. They do not add/delete rows, change images, alter headers/footers, or reconstruct multi-run formatting within edited paragraphs. Existing package parts and untouched XML are retained by the ZIP editor.
- Large documents over the current 18,000-character editing context limit are rejected with an explicit error; section-wise/background processing is not implemented.
- Background document jobs are not backed by worker code. The app answers document questions directly and does not show simulated job records.
- Supabase project configuration, Auth providers, redirect URLs, and applying migrations are project-owner operations. Source changes alone do not modify the live Supabase project or Vercel deployment.
