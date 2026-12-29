import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTH_RETURN_TO_KEY, readRoute, takeAuthDestination } from './routes.js';

test('landing and auth entry routes resolve without exposing the app', () => {
  assert.deepEqual(readRoute({ pathname: '/', hash: '' }), { view: 'landing' });
  assert.deepEqual(readRoute({ pathname: '/', hash: '#auth?mode=signin' }), { view: 'auth', mode: 'signin' });
  assert.deepEqual(readRoute({ pathname: '/', hash: '#auth?mode=signup' }), { view: 'auth', mode: 'signup' });
});

test('protected direct paths and hash routes preserve their requested page', () => {
  for (const [pathname, page] of [['/dashboard', 'dashboard'], ['/workspace', 'dashboard'], ['/documents', 'documents'], ['/sandbox', 'sandbox'], ['/settings', 'settings']]) {
    assert.deepEqual(readRoute({ pathname, hash: '' }), { view: 'app', page, protectedPath: pathname });
  }
  assert.deepEqual(readRoute({ pathname: '/', hash: '#app/documents' }), { view: 'app', page: 'documents' });
});

test('successful auth consumes the saved destination once and defaults to dashboard', () => {
  const values = new Map([[AUTH_RETURN_TO_KEY, 'documents']]);
  const storage = { getItem: key => values.get(key) || null, removeItem: key => values.delete(key) };
  assert.equal(takeAuthDestination(storage), 'documents');
  assert.equal(values.has(AUTH_RETURN_TO_KEY), false);
  assert.equal(takeAuthDestination(storage), 'dashboard');
});
