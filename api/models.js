import { randomUUID } from 'node:crypto';
import { configuredProviders, modelRegistry, probeProvider, providerFailureMessage } from './_lib/providers.js';
import { authenticatedUser } from './_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ providers: configuredProviders().map(({ id, label, model }) => ({ id, label, model })), registry: modelRegistry() });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  try {
    const auth = await authenticatedUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const id = req.body?.provider;
    if (!configuredProviders().some(provider => provider.id === id)) {
      return res.status(400).json({ error: 'Choose a configured provider.' });
    }
    const requestId = typeof req.headers?.['x-vercel-id'] === 'string' ? req.headers['x-vercel-id'].slice(0, 100) : randomUUID();
    res.setHeader?.('X-Request-ID', requestId);
    const result = await probeProvider(id, { requestId });
    return res.status(200).json(result);
  } catch (error) {
    const provider = configuredProviders().find(item => item.id === req.body?.provider);
    const providerError = { ...error, providerLabel: provider?.label };
    const status = error.name === 'AbortError' || error.status === 408 || error.status === 504 ? 504 : error.status === 429 ? 429 : 502;
    return res.status(status).json({ error: providerFailureMessage(providerError) });
  }
}
