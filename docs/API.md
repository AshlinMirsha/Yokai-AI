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

Only providers with both a server credential and model ID are listed.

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

`message` is limited to 12,000 characters. When `documentId` is supplied, the API reads extracted text through the authenticated user’s Supabase session and passes up to 30,000 characters as context. The conversation keeps its selected document ID so later turns and reopened conversations retain their document context. It persists the user message and successful provider response in `conversations` and `chat_messages`.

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

Providers are tried in selected-first order. Per-provider calls time out after 25 seconds. HTTP 429 and other errors are recorded, then the next configured provider is tried. If all fail, the API returns `502` and error details; it never returns sample content.

## `GET /api/conversations`

Requires a valid Supabase access token and returns up to 30 conversations and their messages visible to that user through RLS.

## Supabase requirements

Apply `supabase/migrations/20261224000100_yokai_workspace.sql` before using uploads, chats, or the rate limit. It creates the `documents` bucket and tables, ownership policies, indexes, and the rate-limit RPC. Supabase Auth configuration and allowed redirect URLs remain managed in the Supabase project dashboard.
