import { randomUUID } from 'node:crypto';
import { configuredProviders, generateWithFallback, streamWithFallback } from './_lib/providers.js';
import { authenticatedUser, enforceRateLimit, restRequest } from './_lib/supabase.js';

const allowedProviders = new Set(['gemini', 'groq', 'openrouter', 'nvidia', 'huggingface']);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });
  const requestId = typeof req.headers?.['x-vercel-id'] === 'string' ? req.headers['x-vercel-id'].slice(0, 100) : randomUUID();
  res.setHeader?.('X-Request-ID', requestId);
  try {
    const auth = await authenticatedUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });

    const { message, conversationId, documentId, provider, stream } = req.body || {};
    if (typeof message !== 'string' || !message.trim() || message.length > 12000) {
      return res.status(400).json({ error: 'Enter a message under 12,000 characters.' });
    }
    if (provider && (!allowedProviders.has(provider) || !configuredProviders().some(item => item.id === provider))) {
      return res.status(400).json({ error: 'Choose a configured AI provider.' });
    }
    await enforceRateLimit(auth);

    let documentText = '';
    if (documentId) {
      if (typeof documentId !== 'string' || documentId.length > 80) return res.status(400).json({ error: 'Invalid document selection.' });
      const docs = await restRequest(auth, `documents?id=eq.${encodeURIComponent(documentId)}&select=filename,extracted_text&limit=1`);
      if (!docs?.length) return res.status(404).json({ error: 'Document was not found in your account.' });
      documentText = String(docs[0].extracted_text || '');
      if (documentText.length > 30000) {
        return res.status(413).json({ error: 'This document exceeds the current 30,000-character chat context limit. Split it into smaller documents and retry.' });
      }
    }

    let conversation;
    if (conversationId) {
      if (typeof conversationId !== 'string' || conversationId.length > 80) return res.status(400).json({ error: 'Invalid conversation.' });
      const found = await restRequest(auth, `conversations?id=eq.${encodeURIComponent(conversationId)}&select=id,document_id&limit=1`);
      if (!found?.length) return res.status(404).json({ error: 'Conversation was not found in your account.' });
      conversation = found[0];
      if (documentId && conversation.document_id !== documentId) {
        await restRequest(auth, `conversations?id=eq.${encodeURIComponent(conversation.id)}`, {
          method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ document_id: documentId }),
        });
        conversation.document_id = documentId;
      }
    } else {
      const title = message.trim().replace(/\s+/g, ' ').slice(0, 80);
      const created = await restRequest(auth, 'conversations?select=id,title,created_at', {
        method: 'POST',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ user_id: auth.user.id, title, document_id: documentId || null }),
      });
      conversation = created?.[0];
      if (!conversation) throw new Error('Could not create a saved conversation.');
    }

    const prior = await restRequest(auth, `chat_messages?conversation_id=eq.${encodeURIComponent(conversation.id)}&select=role,content&order=created_at.asc&limit=30`);
    const messages = (prior || []).slice(-12).map(row => ({ role: row.role, content: String(row.content).slice(0, 8000) }));
    if (documentText) {
      messages.push({
        role: 'user',
        content: `Use this uploaded document excerpt as the primary source for the following conversation. Say when an answer is not supported by the excerpt.\n\nDocument: ${documentText}`,
      });
    }
    messages.push({ role: 'user', content: message.trim() });

    await restRequest(auth, 'chat_messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ conversation_id: conversation.id, user_id: auth.user.id, role: 'user', content: message.trim() }),
    });
    let result;
    if (stream === true) {
      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      send('conversation', { conversationId: conversation.id });
      result = await streamWithFallback(messages, provider, delta => send('delta', { text: delta }), { requestId });
      await restRequest(auth, 'chat_messages', {
        method: 'POST',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ conversation_id: conversation.id, user_id: auth.user.id, role: 'assistant', content: result.text, provider: result.provider, model: result.model }),
      });
      send('done', { provider: result.provider, model: result.model, fallbacks: result.fallbacks });
      return res.end();
    }
    result = await generateWithFallback(messages, provider, { requestId });
    await restRequest(auth, 'chat_messages', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ conversation_id: conversation.id, user_id: auth.user.id, role: 'assistant', content: result.text, provider: result.provider, model: result.model }),
    });

    return res.status(200).json({ conversationId: conversation.id, answer: result.text, provider: result.provider, model: result.model, fallbacks: result.fallbacks });
  } catch (error) {
    if (res.headersSent && typeof res.write === 'function') {
      res.write(`event: error\ndata: ${JSON.stringify({ error: error.message || 'Request failed.', providers: error.providers || undefined })}\n\n`);
      return res.end();
    }
    const status = error.status || (error.providers?.length && error.providers.every(item => item.category === 'timeout') ? 504 : error.providers ? 502 : 500);
    return res.status(status).json({ error: error.message || 'Request failed.', providers: error.providers || undefined });
  }
}
