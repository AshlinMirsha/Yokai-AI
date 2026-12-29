# Yokai AI API

All API functions run on Vercel’s Node.js runtime. Local Vite development mounts the same handlers at `/api`. Requests that read or write user data require `Authorization: Bearer <Supabase access token>`.

## `GET /api/models`

Returns configured provider names and model IDs. Provider credentials are never returned.

```json
{
  "providers": [
    { "id": "gemini", "label": "Google Gemini", "model": "gemini-model-id" },
    { "id": "groq", "label": "Groq", "model": "groq-model-id" }
  ]
}
```

Only providers with both a server credential and model ID are listed. `registry` marks models `configured_unverified` until a real probe/inference succeeds in that server instance. Context-window, output-token, streaming, and structured-output capabilities remain unknown unless separately verified; the API does not invent them.

## `POST /api/models`

Authenticates the current user and sends a small real completion request to the selected provider. This checks that the configured model currently accepts a request; provider availability can change later.

```json
{ "provider": "gemini" }
```

Success returns `{ "id", "model", "available": true }`. A provider HTTP error, missing model, or timeout returns a meaningful error.

## `POST /api/chat`

Requires a valid Supabase access token. The migration’s `consume_chat_rate_limit` RPC allows 12 requests per user per 60-second window.

```json
{
  "message": "Summarize the key idea.",
  "provider": "gemini",
  "conversationId": "optional-existing-conversation-uuid",
  "documentId": "optional-user-owned-document-uuid"
}
```

`message` is limited to 12,000 characters. When `documentId` is supplied, the API reads extracted text through the authenticated user’s Supabase session. Context above 30,000 characters is rejected with `413`, not truncated. The conversation keeps its selected document ID so later turns and reopened conversations retain their document context. It persists the user message and successful provider response in `conversations` and `chat_messages`.

Success:

```json
{
  "conversationId": "uuid",
  "answer": "Text returned by the provider.",
  "provider": "gemini",
  "model": "configured-model-id",
  "fallbacks": []
}
```

Providers are tried in selected-first order. Each provider call times out after 25 seconds. Transient network, 408, 425, 429, and 5xx failures receive at most one retry; a valid `Retry-After` value is honored when it is within the bounded three-second retry window. Longer requested delays cause fallback rather than an early retry. The actual provider/model and any fallback are reported. If all providers fail, the API returns `502` (`504` when all attempts timed out) with sanitized categories; it never returns sample content.

## `GET /api/conversations`

Requires a valid Supabase access token and returns up to 30 conversations and their messages visible to that user through RLS.

## `POST /api/document-edit`

Requires a valid Supabase access token, a user-owned `documentId`, an instruction (up to 12,000 characters), and an optional configured provider ID. The endpoint rate-limits the request, downloads the original with the caller's token, requests strict paragraph edits from the selected provider, and saves a separate generated document. The original object is never overwritten.

Editing currently supports DOCX files with up to 18,000 characters of paragraph text and returns `413` for larger documents rather than truncating them. It applies `replace_text` and `fill_empty` operations to existing paragraph targets. It cannot add or remove paragraphs/table rows or preserve different run formatting inside a paragraph that is replaced; the edited paragraph uses its first existing text run's style. Other package parts (including images, headers, and footers) are carried into the generated copy.

Success returns the generated document metadata, number of changed paragraphs, actual provider/model, and any fallback providers. The browser creates a short-lived signed download URL under Storage RLS.

## Supabase requirements

Apply all migrations before using uploads, chats, document edits, or the rate limit. The first migration creates the `documents` bucket and workspace tables/policies; the generated-documents migration adds source-version and provider metadata. Supabase Auth configuration and allowed redirect URLs remain managed in the Supabase project dashboard.
