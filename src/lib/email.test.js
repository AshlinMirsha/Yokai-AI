import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidEmail, normalizeEmail } from './email.js';

test('accepts common and institutional email domains including multi-label TLDs', () => {
  for (const email of [
    'ashlinmirsha@karunya.edu.in',
    'user@gmail.com',
    'user@university.ac.in',
    'user@example.org',
    'user@example.net',
    'user@example.io',
    'user@sub.domain.co.uk',
  ]) assert.equal(isValidEmail(email), true, email);
});

test('trims outer whitespace and rejects malformed addresses', () => {
  assert.equal(normalizeEmail('  ashlinmirsha@karunya.edu.in  '), 'ashlinmirsha@karunya.edu.in');
  assert.equal(isValidEmail('  ashlinmirsha@karunya.edu.in  '), true);
  for (const email of ['', 'user', '@example.com', 'user@', 'user@.com', 'user@example..com', 'user@@example.com', 'user name@example.com', 'user@-example.com']) {
    assert.equal(isValidEmail(email), false, email);
  }
});
