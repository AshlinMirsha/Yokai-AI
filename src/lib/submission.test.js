import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clearSubmittedDraft, restorePromptAfterFailure, shouldSubmitOnEnter } from './submission.js';

test('Enter submits while Shift+Enter and IME composition do not', () => {
  assert.equal(shouldSubmitOnEnter({ key: 'Enter' }), true);
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', shiftKey: true }), false);
  assert.equal(shouldSubmitOnEnter({ key: 'Enter', isComposing: true }), false);
  assert.equal(shouldSubmitOnEnter({ key: 'Escape' }), false);
});

test('failed submission restores the sent text without duplicating it or dropping a newer draft', () => {
  assert.equal(restorePromptAfterFailure('', '  update name  '), 'update name');
  assert.equal(restorePromptAfterFailure('update name', 'update name'), 'update name');
  assert.equal(restorePromptAfterFailure('another draft', 'update name'), 'update name\n\nanother draft');
});

test('submission clears only the text that was sent and keeps a newer draft', () => {
  assert.equal(clearSubmittedDraft('send this', 'send this'), '');
  assert.equal(clearSubmittedDraft('new draft', 'send this'), 'new draft');
});
