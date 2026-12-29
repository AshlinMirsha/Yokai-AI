import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import JSZip from 'jszip';

const status = spawnSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' });
if (status.status !== 0) throw new Error('Local Supabase is not running. Start it with `supabase start`.');
const jsonStart = status.stdout.indexOf('{');
if (jsonStart < 0) throw new Error('Could not read local Supabase status.');
const local = JSON.parse(status.stdout.slice(jsonStart));
const base = local.API_URL;
const apiKey = local.ANON_KEY;
const password = 'Local-Integration-123!';
const serviceKey = local.SERVICE_ROLE_KEY;
const integrationUsers = [];

async function createUser() {
  const email = `yokai-${randomUUID()}@example.test`;
  const response = await fetch(`${base}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: apiKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, 'local Supabase signup succeeds');
  const data = await response.json();
  if (data.user?.id) integrationUsers.push(data.user.id);
  assert.ok(data.user?.id && data.access_token, 'signup returns user and access token');
  return { id: data.user.id, token: data.access_token };
}

async function request(path, user, method = 'GET', body, extraHeaders = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${user?.token || apiKey}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try { data = await response.json(); } catch {}
  return { response, data };
}

function handlerResponse() {
  return {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) { this.statusCode = code; return this; },
    setHeader() {},
    write(chunk) { this.headersSent = true; this.body = (this.body || '') + chunk; return true; },
    end() { this.ended = true; return this; },
    json(body) { this.body = body; return this; },
  };
}

try {
const userA = await createUser();
const userB = await createUser();
const foreignEditUser = await createUser();
const concurrentUser = await createUser();

for (const table of ['documents', 'conversations', 'chat_messages', 'saved_prompts', 'document_templates']) {
  const { response } = await request(`/rest/v1/${table}?select=id&limit=0`, userA);
  assert.equal(response.status, 200, `${table} table is reachable`);
}
console.log('PASS: local Auth and all workspace tables');

const sourceZip = new JSZip();
sourceZip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Integration report</w:t></w:r></w:p><w:p><w:r><w:t>Original body text.</w:t></w:r></w:p><w:p/></w:body></w:document>`);
sourceZip.file('word/media/image1.png', Buffer.from([1, 2, 3, 4]));
sourceZip.file('word/header1.xml', '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>');
const sourceDocx = await sourceZip.generateAsync({ type: 'nodebuffer' });
const storagePath = `${userA.id}/${randomUUID()}.docx`;
const upload = await fetch(`${base}/storage/v1/object/documents/${storagePath}`, {
  method: 'POST',
  headers: {
    apikey: apiKey,
    Authorization: `Bearer ${userA.token}`,
    'content-type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'x-upsert': 'false',
  },
  body: sourceDocx,
});
assert.ok(upload.ok, 'document bucket accepts an owner upload');
const foreignDownload = await fetch(`${base}/storage/v1/object/documents/${storagePath}`, {
  headers: { apikey: apiKey, Authorization: `Bearer ${userB.token}` },
});
assert.ok(!foreignDownload.ok, 'another user cannot download the private object');

const docBody = {
  user_id: userA.id,
  filename: 'local-test.docx',
  storage_path: storagePath,
  extracted_text: 'LOCAL_DOC_CONTEXT_MARKER: text from owner A document',
  byte_size: 128,
};
const createdDocument = await request('/rest/v1/documents?select=id,filename', userA, 'POST', docBody, { Prefer: 'return=representation' });
assert.equal(createdDocument.response.status, 201, 'document metadata insert succeeds for owner');
const documentId = createdDocument.data[0].id;
const foreignRows = await request(`/rest/v1/documents?id=eq.${documentId}&select=id`, userB);
assert.equal(foreignRows.response.status, 200);
assert.deepEqual(foreignRows.data, [], 'another user cannot read document metadata');
const forgedDocument = await request('/rest/v1/documents', userB, 'POST', { ...docBody, filename: 'forged.docx' });
assert.ok(!forgedDocument.response.ok, 'another user cannot insert a document under owner A');
console.log('PASS: document upload, metadata ownership, and private storage RLS');

process.env.SUPABASE_URL = base;
process.env.SUPABASE_ANON_KEY = apiKey;
process.env.GEMINI_API_KEY = 'local-test-only';
process.env.GEMINI_MODEL = 'local-test-model';
const { default: chat } = await import('../api/chat.js');
const { default: conversations } = await import('../api/conversations.js');
const originalFetch = globalThis.fetch;
let observedProviderBody = null;
let conversationIdForCleanup = null;
let generatedDocumentCleanup = null;
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
    observedProviderBody = JSON.parse(init.body);
    const prompt = observedProviderBody.contents?.map(item => item.parts?.map(part => part.text).join('')).join('\n') || '';
    if (prompt.includes('Return only valid JSON with exactly these keys')) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        status: 'ready', message: 'The document was updated.', edits: [
        { target_id: 'paragraph_2', action: 'replace_text', content: 'Completed body text.' },
        { target_id: 'paragraph_3', action: 'fill_empty', content: 'Added conclusion.' },
      ] }) }] } }] }), { status: 200 });
    }
    return new Response(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Local integration response from provider stub.' }] } }] })}\n\n`, { status: 200 });
  }
  return originalFetch(url, init);
};
try {
  const chatResponse = handlerResponse();
  await chat({
    method: 'POST',
    headers: { authorization: `Bearer ${userA.token}` },
    body: { message: 'Summarize this file', documentId, provider: 'gemini', stream: true },
  }, chatResponse);
  assert.equal(chatResponse.statusCode, 200, 'authenticated API chat succeeds');
  assert.equal(chatResponse.ended, true, 'stream finishes cleanly');
  const events = chatResponse.body.split('\n\n').filter(Boolean).map(block => {
    const event = block.match(/^event: (.+)$/m)?.[1];
    const data = JSON.parse(block.match(/^data: (.+)$/m)?.[1] || '{}');
    return { event, data };
  });
  conversationIdForCleanup = events.find(item => item.event === 'conversation')?.data.conversationId;
  assert.equal(events.find(item => item.event === 'done')?.data.provider, 'gemini');
  assert.match(events.find(item => item.event === 'delta')?.data.text || '', /Local integration response/);
  assert.ok(JSON.stringify(observedProviderBody).includes('LOCAL_DOC_CONTEXT_MARKER'), 'chat sends extracted document context to selected provider');

  const listResponse = handlerResponse();
  await conversations({ method: 'GET', headers: { authorization: `Bearer ${userA.token}` } }, listResponse);
  assert.equal(listResponse.statusCode, 200, 'conversation history endpoint succeeds');
  const savedConversation = listResponse.body.conversations.find(item => item.id === conversationIdForCleanup);
  assert.ok(savedConversation, 'created conversation is retrievable');
  assert.equal(savedConversation.document_id, documentId);
  assert.deepEqual(savedConversation.chat_messages.map(message => message.role).sort(), ['assistant', 'user']);
  const foreignConversation = await request(`/rest/v1/conversations?id=eq.${savedConversation.id}&select=id`, userB);
  assert.deepEqual(foreignConversation.data, [], 'another user cannot read conversation');

  await request(`/rest/v1/documents?id=eq.${documentId}`, userA, 'PATCH', { extracted_text: 'x'.repeat(30001) });
  const longContextResponse = handlerResponse();
  await chat({ method: 'POST', headers: { authorization: `Bearer ${userA.token}` }, body: {
    message: 'Summarize this document', documentId, provider: 'gemini',
  } }, longContextResponse);
  assert.equal(longContextResponse.statusCode, 413, 'oversized chat context is rejected rather than truncated');

  const { default: editDocument } = await import('../api/document-edit.js');
  const foreignEditResponse = handlerResponse();
  await editDocument({
    method: 'POST', headers: { authorization: `Bearer ${foreignEditUser.token}` },
    body: { documentId, instruction: 'Complete this file.', provider: 'gemini' },
  }, foreignEditResponse);
  assert.equal(foreignEditResponse.statusCode, 404, 'another user cannot ask the edit API to read an owner document');
  const editResponse = handlerResponse();
  await editDocument({
    method: 'POST', headers: { authorization: `Bearer ${userA.token}` },
    body: { documentId, instruction: 'Complete the whole document without inventing facts.', provider: 'gemini' },
  }, editResponse);
  assert.equal(editResponse.statusCode, 200, `document edit succeeds (${JSON.stringify(editResponse.body)})`);
  assert.equal(editResponse.body.editCount, 2);
  assert.equal(editResponse.body.provider, 'gemini');
  const generated = editResponse.body.document;
  generatedDocumentCleanup = generated.id;
  const generatedRow = await request(`/rest/v1/documents?id=eq.${generated.id}&select=id,generated_from,generated_provider,generated_model,storage_path`, userA);
  assert.equal(generatedRow.data[0].generated_from, documentId, 'generated document links to original');
  assert.equal(generatedRow.data[0].generated_provider, 'gemini');
  const foreignGenerated = await request(`/rest/v1/documents?id=eq.${generated.id}&select=id`, userB);
  assert.deepEqual(foreignGenerated.data, [], 'another user cannot read generated document metadata');
  const generatedPath = generatedRow.data[0].storage_path;
  const generatedDownload = await fetch(`${base}/storage/v1/object/authenticated/documents/${generatedPath}`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${userA.token}` },
  });
  assert.equal(generatedDownload.status, 200, 'owner can download the generated private DOCX');
  const foreignGeneratedDownload = await fetch(`${base}/storage/v1/object/authenticated/documents/${generatedPath}`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${userB.token}` },
  });
  assert.ok(!foreignGeneratedDownload.ok, 'another user cannot download generated private DOCX');
  const generatedZip = await JSZip.loadAsync(Buffer.from(await generatedDownload.arrayBuffer()));
  const generatedXml = await generatedZip.file('word/document.xml').async('string');
  assert.match(generatedXml, /Completed body text\./);
  assert.match(generatedXml, /Added conclusion\./);
  assert.deepEqual(await generatedZip.file('word/media/image1.png').async('nodebuffer'), Buffer.from([1, 2, 3, 4]));
  assert.equal(await generatedZip.file('word/header1.xml').async('string'), await sourceZip.file('word/header1.xml').async('string'));
  const originalDownload = await fetch(`${base}/storage/v1/object/authenticated/documents/${storagePath}`, {
    headers: { apikey: apiKey, Authorization: `Bearer ${userA.token}` },
  });
  assert.deepEqual(Buffer.from(await originalDownload.arrayBuffer()), sourceDocx, 'original upload remains unchanged');
  console.log('PASS: authenticated chat and document editing, isolated persistence, private download, and original-file preservation');
} finally {
  globalThis.fetch = originalFetch;
}

const noToken = handlerResponse();
await chat({ method: 'POST', headers: {}, body: { message: 'must not run' } }, noToken);
assert.equal(noToken.statusCode, 401, 'API rejects missing authentication');

for (let index = 0; index < 12; index += 1) {
  const { response, data } = await request('/rest/v1/rpc/consume_chat_rate_limit', userB, 'POST', {
    p_user_id: userB.id, p_limit: 12, p_window_seconds: 60,
  });
  assert.equal(response.status, 200);
  assert.equal(data, true, `rate-limit request ${index + 1} is allowed`);
}
const thirteenth = await request('/rest/v1/rpc/consume_chat_rate_limit', userB, 'POST', {
  p_user_id: userB.id, p_limit: 12, p_window_seconds: 60,
});
assert.equal(thirteenth.data, false, 'thirteenth request is rejected');
const anotherUserRate = await request('/rest/v1/rpc/consume_chat_rate_limit', userB, 'POST', {
  p_user_id: userA.id, p_limit: 12, p_window_seconds: 60,
});
assert.ok(!anotherUserRate.response.ok, 'user cannot manipulate another user rate bucket');

const concurrentResults = await Promise.all(Array.from({ length: 20 }, () => request(
  '/rest/v1/rpc/consume_chat_rate_limit', concurrentUser, 'POST', {
    p_user_id: concurrentUser.id, p_limit: 12, p_window_seconds: 60,
  },
)));
assert.equal(concurrentResults.filter(item => item.data === true).length, 12, 'atomic concurrent rate limit allows exactly 12 of 20');
assert.equal(concurrentResults.filter(item => item.data === false).length, 8);
console.log('PASS: auth enforcement, rate-limit boundary, cross-user protection, and concurrent atomicity');

const ownerStorageDelete = await fetch(`${base}/storage/v1/object/documents/${storagePath}`, {
  method: 'DELETE', headers: { apikey: apiKey, Authorization: `Bearer ${userA.token}` },
});
assert.ok(ownerStorageDelete.ok, 'document owner can delete private object');
if (generatedDocumentCleanup) {
  const generatedMeta = await request(`/rest/v1/documents?id=eq.${generatedDocumentCleanup}&select=storage_path`, userA);
  const generatedPath = generatedMeta.data[0].storage_path;
  const generatedObjectDelete = await fetch(`${base}/storage/v1/object/documents/${generatedPath}`, {
    method: 'DELETE', headers: { apikey: apiKey, Authorization: `Bearer ${userA.token}` },
  });
  assert.ok(generatedObjectDelete.ok, 'generated document owner can delete private object');
  const generatedRowDelete = await request(`/rest/v1/documents?id=eq.${generatedDocumentCleanup}`, userA, 'DELETE');
  assert.ok(generatedRowDelete.response.ok, 'generated document owner can delete metadata');
}
const deletedDocument = await request(`/rest/v1/documents?id=eq.${documentId}`, userA, 'DELETE');
assert.ok(deletedDocument.response.ok, 'document owner can delete metadata');
const detachedConversation = await request(`/rest/v1/conversations?id=eq.${conversationIdForCleanup}&select=id,document_id`, userA);
assert.equal(detachedConversation.data[0].document_id, null, 'deleting a document clears the conversation association');
const conversationDelete = await request(`/rest/v1/conversations?id=eq.${conversationIdForCleanup}`, userA, 'DELETE');
assert.ok(conversationDelete.response.ok, 'conversation owner can delete conversation');
const goneMessages = await request(`/rest/v1/chat_messages?conversation_id=eq.${conversationIdForCleanup}&select=id`, userA);
assert.deepEqual(goneMessages.data, [], 'conversation deletion cascades to messages');

console.log('PASS: owner document deletion, conversation cascade, and local test-user cleanup');
} finally {
  for (const userId of integrationUsers) {
    await fetch(`${base}/auth/v1/admin/users/${userId}`, {
      method: 'DELETE', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    });
  }
}
