# Yokai AI implementation audit

Audit date: 2026-12-25

## Existing architecture

- Frontend: React 19 and Vite, in `src/`.
- Backend: Vercel-compatible Node functions in `api/`; Vite mounts the same functions locally.
- Authentication: Supabase Auth client in the browser; API routes validate bearer tokens with Supabase Auth.
- Data and files: Supabase PostgREST and private Storage, scoped with RLS and the caller's token.
- AI: server-side Gemini, Groq, OpenRouter, NVIDIA NIM, and Hugging Face adapters; no API credential is intentionally sent to the browser.
- Database: `supabase/migrations/20261224000100_yokai_workspace.sql` creates workspace tables, storage policy, and an atomic per-user rate limit.
- Documents: browser-side DOCX extraction reads `word/document.xml` and stores extracted text plus the original file. It does not modify or export DOCX files.
- Deployment: Vercel Node API routes and SPA rewrite in `vercel.json`.

## Execution trace

`Dashboard.ask` → `/api/chat` → Supabase bearer-token validation → rate-limit RPC → user-scoped document/conversation reads → selected provider followed by configured fallbacks → streamed answer → user-scoped message persistence → frontend rendering.

Document upload currently validates extension/size in the browser, extracts text, uploads to the private bucket, then inserts owner-scoped metadata. Server-side file validation and editing/export are not present.

## Visual baseline

- Landing route and auth/workspace route states are defined in `src/main.jsx` and `src/Auth.jsx`.
- A desktop/tablet/mobile screenshot baseline could not be captured: installed Firefox is a Snap build that fails to start in this environment. No browser automation package or accessible browser binary is installed. This remains a release gate.
- No intentional visual changes are planned. Any functional control must use existing component styling.

## Checklist

- [x] Audit framework, API routes, auth, database, storage, provider integration, document extraction, deployment, and tests.
- [x] Validate existing migration on isolated local Supabase; run database lint and owner/cross-user integration checks.
- [x] Run real minimal provider inference checks and record provider-specific results without printing credentials.
- [ ] Add structured document editing that modifies a copy of the uploaded DOCX and persists a separate downloadable version.
- [ ] Add a generated-document migration and verify it against fresh local reset and existing migration upgrade behavior.
- [ ] Add structured-edit, malicious-input, package-validity, and formatting-preservation tests.
- [ ] Verify all providers' streaming behavior with real requests; so far only minimal non-streaming inference has been verified.
- [ ] Capture and compare baseline/post-change screenshots at desktop, tablet, and mobile sizes.
- [ ] Run browser end-to-end journey with an authorized test account and a representative DOCX fixture.
- [ ] Reconcile the configured Supabase URL with the CLI-linked project before any remote dry run or migration.
- [ ] Verify Vercel environment and preview deployment; production promotion requires explicit approval.

## Current verified provider probes

These are point-in-time minimal live inference checks, not exhaustive capability tests:

| Provider | Result |
| --- | --- |
| Gemini | Succeeded |
| Groq | Succeeded |
| OpenRouter | HTTP 429 |
| NVIDIA NIM | Request/network failure |
| Hugging Face | HTTP 402 |

## Database and production boundary

Local Supabase reset, schema lint, integration tests, unit tests, and production build passed in the current checkout. The configured remote project ref and CLI-linked ref did not match during prior inspection. No remote migration, database reset, commit, push, or deployment is part of this audit.
