import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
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

test('document edit stores the instruction and completion, modifies exact text, and returns a generated DOCX', async () => {
  const previousFetch = globalThis.fetch;
  const keys = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'GEMINI_API_KEY', 'GEMINI_MODEL'];
  const previousEnv = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const sourceZip = new JSZip();
  sourceZip.file('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Student Name: Abi</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>nisha T R</w:t></w:r></w:p><w:p><w:r><w:t>Keep this paragraph unchanged.</w:t></w:r></w:p></w:body></w:document>');
  sourceZip.file('word/media/image1.png', Buffer.from([4, 3, 2, 1]));
  const sourceBytes = await sourceZip.generateAsync({ type: 'nodebuffer' });
  const savedMessages = [];
  let uploadedBytes;
  process.env.SUPABASE_URL = 'http://supabase.test';
  process.env.SUPABASE_ANON_KEY = 'anon-test-key';
  process.env.GEMINI_API_KEY = 'gemini-test-key';
  process.env.GEMINI_MODEL = 'gemini-test-model';

  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.pathname === '/auth/v1/user') return new Response(JSON.stringify({ id: 'user-1', email: 'user@example.test' }), { status: 200 });
    if (url.pathname === '/rest/v1/rpc/consume_chat_rate_limit') return new Response('true', { status: 200 });
    if (url.pathname.startsWith('/rest/v1/documents') && (!init.method || init.method === 'GET')) {
      return new Response(JSON.stringify([{ id: 'doc-1', filename: 'Practicum1.docx', storage_path: 'user-1/source.docx' }]), { status: 200 });
    }
    if (url.pathname.startsWith('/rest/v1/conversations') && init.method === 'POST') {
      return new Response(JSON.stringify([{ id: 'conversation-1', title: 'Replace student name' }]), { status: 201 });
    }
    if (url.pathname.startsWith('/rest/v1/chat_messages') && init.method === 'POST') {
      savedMessages.push(JSON.parse(init.body));
      return new Response('', { status: 201 });
    }
    if (url.pathname.includes('/storage/v1/object/authenticated/documents/')) return new Response(sourceBytes, { status: 200 });
    if (url.hostname === 'generativelanguage.googleapis.com') {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        status: 'ready', message: 'Replace the student name.', edits: [
          { target_id: 'paragraph_1', action: 'replace_exact', target_text: 'Abinisha T R', content: 'Ashlin Mirsha R K' },
        ],
      }) }] } }] }), { status: 200 });
    }
    if (url.pathname.startsWith('/storage/v1/object/documents/') && init.method === 'POST') {
      uploadedBytes = Buffer.from(init.body);
      return new Response('{}', { status: 200 });
    }
    if (url.pathname.startsWith('/rest/v1/documents') && init.method === 'POST') {
      const row = JSON.parse(init.body);
      return new Response(JSON.stringify([{ id: 'generated-1', ...row, created_at: '2026-12-29T00:00:00Z' }]), { status: 201 });
    }
    throw new Error(`Unexpected fetch in test: ${init.method || 'GET'} ${url}`);
  };

  try {
    const res = response();
    await editDocument({
      method: 'POST', headers: { authorization: 'Bearer valid-test-token' },
      body: { documentId: 'doc-1', instruction: 'Instead of Abinisha T R, put Ashlin Mirsha R K and give me the full document in DOCX.', provider: 'gemini' },
    }, res);
    assert.equal(res.statusCode, 200, res.body?.error || JSON.stringify(res.body));
    assert.equal(res.body.conversationId, 'conversation-1');
    assert.equal(res.body.document.filename, 'Practicum1_completed.docx');
    assert.equal(res.body.editCount, 1);
    assert.match(res.body.previewText, /Student Name: Ashlin Mirsha R K/);
    assert.equal(savedMessages.map(message => message.role).join(','), 'user,assistant');
    assert.match(savedMessages[1].content, /Practicum1_completed\.docx/);
    const output = await JSZip.loadAsync(uploadedBytes);
    const xml = await output.file('word/document.xml').async('string');
    assert.match(xml, /Student Name: Ashlin Mirsha R K/);
    assert.match(xml, /Keep this paragraph unchanged\./);
    assert.deepEqual(await output.file('word/media/image1.png').async('nodebuffer'), Buffer.from([4, 3, 2, 1]));
  } finally {
    globalThis.fetch = previousFetch;
    for (const key of keys) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
  }
});
