# Implementation map

The previous Python examples referred to backend modules that were never checked into this repository. The live source is now the reference:

- `api/_lib/providers.js` — provider configuration, model requests, timeouts, availability checks, fallback, and error normalization.
- `api/_lib/supabase.js` — bearer-token verification, scoped PostgREST access, and rate-limit RPC calls.
- `api/chat.js` — authenticated document-grounded chat and persistence.
- `api/models.js` — configured model listing and real availability probes.
- `src/lib/docx.js` — browser extraction of text from a DOCX archive.
- `supabase/migrations/20261224000100_yokai_workspace.sql` — workspace schema, Storage bucket, RLS policies, and rate limiter.

Run `npm test` for provider unit tests and `npm run build` for the production frontend bundle. Unit tests stub provider HTTP calls; use the authenticated provider check in the app to verify a configured provider with a real request.
