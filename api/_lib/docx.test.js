import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { applyDocxEdits, inspectDocx } from './docx.js';

async function fixture() {
  const zip = new JSZip();
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Report title</w:t></w:r></w:p><w:p><w:r><w:t>Original paragraph.</w:t></w:r></w:p><w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell content</w:t></w:r></w:p></w:tc></w:tr></w:tbl></w:body></w:document>`);
  zip.file('word/media/image1.png', Buffer.from([0, 1, 2, 255]));
  zip.file('word/header1.xml', '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"/>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('inspects paragraphs in document order, including tables and empty paragraphs', async () => {
  const docx = await fixture();
  const result = await inspectDocx(docx);
  assert.deepEqual(result.paragraphs.map(item => [item.id, item.text]), [
    ['paragraph_1', 'Report title'], ['paragraph_2', 'Original paragraph.'], ['paragraph_3', ''], ['paragraph_4', 'Cell content'],
  ]);
  assert.equal(result.paragraphs[0].style, 'Heading1');
});

test('edits selected paragraphs while preserving unrelated package parts and run styling', async () => {
  const source = await fixture();
  const { bytes } = await applyDocxEdits(source, [
    { target_id: 'paragraph_2', action: 'replace_text', content: 'Completed paragraph.' },
    { target_id: 'paragraph_3', action: 'fill_empty', content: 'New content with space ' },
  ]);
  const original = await JSZip.loadAsync(source);
  const updated = await JSZip.loadAsync(bytes);
  const xml = await updated.file('word/document.xml').async('string');
  assert.match(xml, /Completed paragraph\./);
  assert.match(xml, /New content with space/);
  assert.match(xml, /<w:b\s*\/>/);
  assert.deepEqual(await updated.file('word/media/image1.png').async('nodebuffer'), await original.file('word/media/image1.png').async('nodebuffer'));
  assert.equal(await updated.file('word/header1.xml').async('string'), await original.file('word/header1.xml').async('string'));
});

test('rejects invalid targets, duplicate edits, and filling nonempty paragraphs', async () => {
  const source = await fixture();
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_99', action: 'replace_text', content: 'x' }]), /unsupported or invalid/);
  await assert.rejects(applyDocxEdits(source, [
    { target_id: 'paragraph_2', action: 'replace_text', content: 'x' },
    { target_id: 'paragraph_2', action: 'replace_text', content: 'y' },
  ]), /unsupported or invalid/);
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_2', action: 'fill_empty', content: 'x' }]), /not empty/);
});

test('rejects malformed and non-DOCX archives', async () => {
  await assert.rejects(inspectDocx(Buffer.from('not a zip')), /valid DOCX archive/);
  const zip = new JSZip();
  zip.file('word/document.xml', '<not-a-word-document/>');
  await assert.rejects(inspectDocx(await zip.generateAsync({ type: 'nodebuffer' })), /paragraphs/);
});
