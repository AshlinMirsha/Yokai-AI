import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import JSZip from 'jszip';
import { inspectDocx } from '../api/_lib/docx.js';
import editDocument from '../api/document-edit.js';

const status = spawnSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' });
if (status.status !== 0) throw new Error('Start the isolated local Supabase stack first.');
const start = status.stdout.indexOf('{');
const local = JSON.parse(status.stdout.slice(start));
for (const line of (await import('node:fs')).readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=(.*)\s*$/);
  if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^(["'])(.*)\1$/, '$2');
}
process.env.SUPABASE_URL = local.API_URL;
process.env.SUPABASE_ANON_KEY = local.ANON_KEY;
if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_MODEL) throw new Error('Set GEMINI_API_KEY and GEMINI_MODEL in the local .env first.');

const email = `yokai-live-edit-${randomUUID()}@example.test`;
const password = 'Local-Live-Edit-123!';
let userId;
let userToken;
let originalPath;
let generatedPath;
const zip = new JSZip();
zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
zip.file('word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Practicum Report</w:t></w:r></w:p><w:p><w:r><w:t>Student Name: Abinisha T R</w:t></w:r></w:p><w:p><w:r><w:t>Registration number: 12345</w:t></w:r></w:p><w:sectPr/></w:body></w:document>');
zip.file('word/media/image1.png', Buffer.from([4, 3, 2, 1]));
const originalBytes = await zip.generateAsync({ type: 'nodebuffer' });
const base = local.API_URL;

try {
  const signup = await fetch(`${base}/auth/v1/signup`, {
    method: 'POST', headers: { apikey: local.ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(signup.status, 200, 'local disposable user signup succeeds');
  const auth = await signup.json();
  userId = auth.user.id;
  userToken = auth.access_token;
  assert.ok(userId && userToken);
  originalPath = `${userId}/${randomUUID()}_live_edit_test.docx`;
  const uploaded = await fetch(`${base}/storage/v1/object/documents/${originalPath}`, {
    method: 'POST', headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'x-upsert': 'false' },
    body: originalBytes,
  });
  assert.ok(uploaded.ok, 'owner uploads the local fixture');
  const created = await fetch(`${base}/rest/v1/documents?select=id`, {
    method: 'POST', headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: JSON.stringify({ user_id: userId, filename: 'Practicum1.docx', storage_path: originalPath, extracted_text: 'Practicum Report\nStudent Name: Abinisha T R\nRegistration number: 12345', byte_size: originalBytes.length }),
  });
  assert.equal(created.status, 201, 'local document metadata saves');
  const original = (await created.json())[0];
  const response = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, setHeader() {}, json(body) { this.body = body; return this; } };
  await editDocument({ method: 'POST', headers: { authorization: `Bearer ${userToken}` }, body: {
    documentId: original.id,
    instruction: 'Instead of Abinisha T R, put Ashlin Mirsha R K and give me the full document in DOCX.',
    provider: 'gemini',
  } }, response);
  assert.equal(response.statusCode, 200, 'real Gemini document edit completes');
  assert.ok(response.body.editCount > 0, 'real inference returns at least one validated paragraph edit');
  assert.equal(response.body.provider, 'gemini');
  assert.equal(response.body.document.filename, 'Practicum1_completed.docx');
  assert.ok(response.body.conversationId, 'the document instruction is attached to a saved conversation');
  generatedPath = response.body.document.storage_path;
  const download = await fetch(`${base}/storage/v1/object/authenticated/documents/${generatedPath}`, {
    headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}` },
  });
  assert.equal(download.status, 200, 'owner downloads generated DOCX');
  const generatedBytes = Buffer.from(await download.arrayBuffer());
  const generated = await inspectDocx(generatedBytes);
  const generatedZip = await JSZip.loadAsync(generatedBytes);
  const source = await inspectDocx(originalBytes);
  assert.equal(generated.paragraphs[0].text, source.paragraphs[0].text, 'unmodified heading is preserved');
  assert.equal(generated.paragraphs[1].text, 'Student Name: Ashlin Mirsha R K', 'real model replaced the requested name');
  assert.equal(generated.paragraphs[2].text, source.paragraphs[2].text, 'unrelated registration number is unchanged');
  assert.ok(generatedZip.file('word/media/image1.png'), 'embedded image remains in the generated package');
  const saved = await fetch(`${base}/rest/v1/chat_messages?conversation_id=eq.${response.body.conversationId}&select=role,content&order=created_at.asc`, {
    headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}` },
  });
  assert.equal(saved.status, 200, 'document conversation messages are persisted');
  const savedMessages = await saved.json();
  assert.deepEqual(savedMessages.map(message => message.role), ['user', 'assistant']);
  assert.match(savedMessages[1].content, /Practicum1_completed\.docx/);
  const originalCheck = await fetch(`${base}/storage/v1/object/authenticated/documents/${originalPath}`, {
    headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}` },
  });
  assert.deepEqual(Buffer.from(await originalCheck.arrayBuffer()), originalBytes, 'original upload remains byte-for-byte unchanged');
  console.log(`PASS: live Gemini document edit; ${response.body.editCount} paragraph edit(s); generated DOCX downloaded; original unchanged.`);
} finally {
  if (userToken && generatedPath) await fetch(`${base}/storage/v1/object/documents/${generatedPath}`, { method: 'DELETE', headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}` } }).catch(() => {});
  if (userToken && originalPath) await fetch(`${base}/storage/v1/object/documents/${originalPath}`, { method: 'DELETE', headers: { apikey: local.ANON_KEY, Authorization: `Bearer ${userToken}` } }).catch(() => {});
  if (userToken && userId) {
    const serviceKey = local.SERVICE_ROLE_KEY;
    await fetch(`${base}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } }).catch(() => {});
  }
}
