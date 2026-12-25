export function supabaseConfig() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error('Supabase is not configured on the server. Add SUPABASE_URL and SUPABASE_ANON_KEY.');
  return { url: url.replace(/\/$/, ''), anonKey };
}

export async function authenticatedUser(req) {
  const authorization = req.headers?.authorization || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return { error: 'Sign in to continue.', status: 401 };
  const { url, anonKey } = supabaseConfig();
  const response = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return { error: 'Your session is invalid or expired. Sign in again.', status: 401 };
  return { user: await response.json(), token, url, anonKey };
}

export async function restRequest(auth, path, options = {}) {
  const response = await fetch(`${auth.url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: auth.anonKey,
      Authorization: `Bearer ${auth.token}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    signal: options.signal || AbortSignal.timeout(10000),
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!response.ok) {
    const detail = data?.message || data?.details || data?.hint || 'Supabase request failed.';
    const error = new Error(String(detail).slice(0, 300));
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function enforceRateLimit(auth) {
  let rows;
  try {
    rows = await restRequest(auth, 'rpc/consume_chat_rate_limit', {
      method: 'POST',
      body: JSON.stringify({ p_user_id: auth.user.id, p_limit: 12, p_window_seconds: 60 }),
    });
  } catch (cause) {
    if (cause.status === 404 || cause.status >= 500) {
      const error = new Error('Rate limit check failed. Apply the Supabase migrations and retry.');
      error.status = 503;
      throw error;
    }
    throw cause;
  }
  if (rows !== true) {
    const error = new Error(rows === false ? 'Chat rate limit reached. Wait a minute and try again.' : 'Rate limit check failed. Apply the Supabase migrations and retry.');
    error.status = rows === false ? 429 : 503;
    throw error;
  }
}
