import { configuredProviders, probeProvider } from './_lib/providers.js';
import { authenticatedUser } from './_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ providers: configuredProviders().map(({ id, label, model }) => ({ id, label, model })) });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed.' });

  try {
    const auth = await authenticatedUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const id = req.body?.provider;
    if (!configuredProviders().some(provider => provider.id === id)) {
      return res.status(400).json({ error: 'Choose a configured provider.' });
    }
    const result = await probeProvider(id);
    return res.status(200).json(result);
  } catch (error) {
    return res.status(502).json({ error: error.message || 'Provider check failed.' });
  }
}
