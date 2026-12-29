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
- [x] Add structured paragraph editing that modifies a copy of the uploaded DOCX and persists a separate downloadable version.
- [x] Add a generated-document migration and apply it on a fresh local reset. (Existing-schema upgrade/data-preservation test remains pending.)
- [x] Add structured-edit target validation, malformed-package checks, and tests that untouched media/header package parts remain byte-identical.
- [x] Verify provider streaming with real requests where configured. (Per-provider results below.)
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

Live streaming probes:

| Provider | Result |
| --- | --- |
| Gemini | Succeeded |
| Groq | Succeeded |
| OpenRouter | HTTP 429 |
| NVIDIA NIM | Timeout (HTTP 504) |
| Hugging Face | HTTP 402 |

Live document flow: a disposable local Supabase user uploaded a minimal DOCX, real Gemini returned a validated paragraph edit, the generated file downloaded under that user, and the original remained byte-for-byte unchanged. A separate generated DOCX package was opened by LibreOffice and converted to PDF. Complex representative formatting fixtures have not yet been tested.

## Database and production boundary

Local Supabase reset, schema lint, integration tests, unit tests, migration-upgrade preservation check, real Gemini document edit, and production build passed in the current checkout.

The Vercel `yokaiai` project configuration identifies the production Supabase URL as project ref `tapbtfhesytpcbebpksx`, matching `.env`. Read-only PostgREST checks returned HTTP 404 for each expected workspace table and HTTP 400 for the `documents` bucket lookup. Supabase CLI migration-history lookup against that exact ref was rejected with HTTP 403 because the CLI account lacks the required project privileges; the migration dry run therefore remains blocked. The earlier CLI-linked project reference was different. Do not run `supabase db push` until project access is granted, migration history/schema are reviewed, and the user explicitly approves the final plan.

The Vercel project has production environment entries for provider variables and Supabase URL/public key; secret values were not decrypted. Its current production deployment is on the previous committed source. Current implementation files are local uncommitted changes; no remote migration, commit, push, preview deployment, or production deployment was initiated in this pass.

## Architecture assessment and gaps

The current code is a useful authenticated document Q&A workspace with a narrow DOCX paragraph-edit path. It is not yet the autonomous document completion platform described in the product brief. The current UI remains the existing cozy dashboard; it has no document preview/completion review workspace or sandbox terminal.

| Area | Current state | Gap to the target |
| --- | --- | --- |
| Frontend | React 19/Vite SPA with auth, document upload, chat, provider selection, saved conversations, and generated DOCX download | No structured field review, document preview/diff, execution history, terminal UI, or explicit completion workflow |
| API/orchestration | Vercel Node functions; chat uses provider fallback and streaming response handling; document edit requests structured paragraph edits | No planner/context state machine, SSE event protocol, capability-aware model selection, tool approval lifecycle, cancellation, or durable jobs |
| Document intelligence | Browser text extraction plus model-directed paragraph replacements | No requirement/field inventory, location/type/required-context/confidence/validation records, clarification queue, or deterministic factual resolver |
| DOCX integrity | ZIP/XML package editing retains other package parts; generated copy is stored separately | Edits replace paragraph text and may collapse run-level formatting; no complete before/after diff or broad fixtures for tables, fields, headers/footers, numbering, and relationships |
| Sandbox | No sandbox service or container lifecycle code found | No real terminal, runtime manager, isolation boundary, quotas, network policy, execution records, or AI tool interface. Never run user commands in the Vercel function or host process |
| Persistence | Supabase Auth, private Storage, RLS-protected workspace records, chat, and generated-document metadata | No field/completion/change records, sandbox records, audit event coverage for the target workflow, or retention controls |
| Deployment | Vercel functions and SPA rewrite | No separate Python document worker or Rust sandbox service; function limits are not a substitute for a persistent isolated execution runtime |
| Verification | Unit and local Supabase integration coverage; selected live provider and DOCX probes recorded above | No authorized browser E2E, screenshot comparison, hostile sandbox suite, or end-to-end field clarification-to-download evidence |

### Recommended implementation roadmap

1. **Close current DOCX slice.** Keep the generated-copy API and migration, then add representative fixtures covering complex tables, headers/footers, numbering, hyperlinks, images, and multiple runs. Produce an explicit change list and validate the output package before persisting it. Confirm behavior on both clean install and upgrade from the existing schema.
2. **Build document requirement inventory.** Move parsing behind a document service boundary; extract paragraphs, tables, headers/footers, and stable locations. Persist each detected requirement with type, description, requested facts, available evidence, missing facts, proposed answer, confidence, and validation state. Require user input where personal or consequential facts are absent.
3. **Add review and completion workflow.** Build the workspace around original preview, requirement list, clarification prompts, proposed answers, and before/after changes. Apply only reviewed or policy-authorized edits to a copy; validate unresolved markers and preserve the original.
4. **Establish sandbox service boundary before terminal UI.** Add a Rust/Tokio service that talks only to a configured rootless container runtime, with per-project workspaces, resource and time limits, no secret mounts, restricted networking, process cleanup, and structured logs. Evaluate a stronger isolation layer (such as gVisor or microVMs) for hostile workloads. If the host/runtime cannot provide the required isolation, disable execution rather than falling back to host commands.
5. **Add controlled AI tools and model capabilities.** Define typed document and sandbox tools with user/session authorization, approval policy, deadlines, cancellation, and structured results. Track provider capabilities from configuration/probes, then route only requests to models that meet the needed capability; never infer unverified capability from provider identity.
6. **Integrate real-time and operational controls.** Add SSE for AI events and WebSockets for terminal output, with session ownership, heartbeats, reconnect/cancel semantics, audit logs, and resource monitoring. Add database migrations and RLS policies for document fields/changes and sandbox sessions/executions.
7. **Release gates.** Complete authorized browser E2E for upload → identify → clarify → complete → validate → download; test Python/Node/Rust/Bash in isolated sessions and prove filesystem, network, resource, timeout, cleanup, and concurrency controls. Capture responsive screenshots and validate deployment configuration only after local evidence is complete.

### Scope and sequencing

Do not introduce a broad Rust/Python multi-service rewrite as the first change. The immediate codebase can support the document field inventory and completion review in its current React/API/Supabase shape. Sandbox execution requires a separately deployable runtime and a verified isolation host; the current Vercel deployment cannot supply that security boundary by itself. Keep credentials server-side and do not let AI tools select arbitrary host paths, container options, or network access.
