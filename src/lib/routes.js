export const AUTH_RETURN_TO_KEY = 'yokai.auth.returnTo';

const protectedPaths = new Map([
  ['/dashboard', 'dashboard'], ['/workspace', 'dashboard'], ['/documents', 'documents'],
  ['/sandbox', 'sandbox'], ['/settings', 'settings'],
]);

export function readRoute({ pathname = '/', hash = '' } = {}) {
  const path = pathname.replace(/\/$/, '') || '/';
  if (protectedPaths.has(path)) return { view: 'app', page: protectedPaths.get(path), protectedPath: path };
  if (hash.startsWith('#app')) return { view: 'app', page: hash.split('/')[1] || 'dashboard' };
  if (hash.startsWith('#auth')) return { view: 'auth', mode: new URLSearchParams(hash.split('?')[1] || '').get('mode') || 'signin' };
  return { view: 'landing' };
}

export function takeAuthDestination(storage) {
  const destination = storage.getItem(AUTH_RETURN_TO_KEY) || 'dashboard';
  storage.removeItem(AUTH_RETURN_TO_KEY);
  return destination;
}
