import { test } from 'node:test';
import assert from 'node:assert/strict';
import models from '../api/models.js';
import chat from '../api/chat.js';
import conversations from '../api/conversations.js';
import editDocument from '../api/document-edit.js';

function response() {
  return {
    statusCode: 200,
    body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

test('model listing returns configured IDs but no credentials', async () => {
  const previousKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = 'server-secret';
  process.env.GEMINI_MODEL = 'configured-model';
  try {
    const res = response();
    await models({ method: 'GET' }, res);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.providers.find(item => item.id === 'gemini'), {
      id: 'gemini', label: 'Google Gemini', model: 'configured-model',
    });
    assert.equal(JSON.stringify(res.body).includes('server-secret'), false);
  } finally {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = previousKey;
    if (previousModel === undefined) delete process.env.GEMINI_MODEL; else process.env.GEMINI_MODEL = previousModel;
  }
});

test('chat, model probes, and conversation history reject missing sessions', async () => {
  const cases = [
    [chat, { method: 'POST', headers: {}, body: { message: 'hello' } }],
    [models, { method: 'POST', headers: {}, body: { provider: 'gemini' } }],
    [conversations, { method: 'GET', headers: {} }],
    [editDocument, { method: 'POST', headers: {}, body: { documentId: 'doc', instruction: 'Complete this file.' } }],
  ];
  for (const [handler, req] of cases) {
    const res = response();
    await handler(req, res);
    assert.equal(res.statusCode, 401);
    assert.match(res.body.error, /Sign in/);
  }
});
