import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getAuthErrorMessage } from './auth-errors.js';

test('maps only specific Supabase validation errors and preserves other auth messages', () => {
  assert.equal(getAuthErrorMessage({ message: 'Email rate limit exceeded' }), 'Email rate limit exceeded');
  assert.equal(getAuthErrorMessage({ message: 'Unable to validate email address: invalid format' }), 'Enter a valid email address.');
  assert.equal(getAuthErrorMessage({ message: 'User already registered' }), 'An account with this email already exists.');
  assert.equal(getAuthErrorMessage({ message: 'Invalid login credentials' }), 'Invalid email or password.');
});
