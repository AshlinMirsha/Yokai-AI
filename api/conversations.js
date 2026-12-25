import { authenticatedUser, restRequest } from './_lib/supabase.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed.' });
  try {
    const auth = await authenticatedUser(req);
    if (auth.error) return res.status(auth.status).json({ error: auth.error });
    const conversations = await restRequest(auth, 'conversations?select=id,title,document_id,created_at,chat_messages(id,role,content,provider,model,created_at)&order=created_at.desc&limit=30');
    return res.status(200).json({ conversations: conversations || [] });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message || 'Could not load conversations.' });
  }
}
