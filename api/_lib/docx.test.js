import { test } from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { applyDocxEdits, inspectDocx } from './docx.js';

async function fixture() {
  const zip = new JSZip();
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>Report title</w:t></w:r></w:p><w:p><w:r><w:t>Original paragraph.</w:t></w:r></w:p><w:p><w:pPr><w:spacing w:after="120"/></w:pPr></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Cell content</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:t>Student Name: Abi</w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>nisha T R; Adviser: Abinisha T R</w:t></w:r></w:p></w:body></w:document>`);
  zip.file('word/media/image1.png', Buffer.from([0, 1, 2, 255]));
  zip.file('word/header1.xml', '<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Old Header</w:t></w:r></w:p></w:hdr>');
  zip.file('word/footer1.xml', '<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Old Footer</w:t></w:r></w:p></w:ftr>');
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('inspects paragraphs in document order, including tables and empty paragraphs', async () => {
  const docx = await fixture();
  const result = await inspectDocx(docx);
  assert.deepEqual(result.paragraphs.map(item => [item.id, item.text]), [
    ['paragraph_1', 'Report title'], ['paragraph_2', 'Original paragraph.'], ['paragraph_3', ''], ['paragraph_4', 'Cell content'],
    ['paragraph_5', 'Student Name: Abinisha T R; Adviser: Abinisha T R'], ['header1_paragraph_1', 'Old Header'], ['footer1_paragraph_1', 'Old Footer'],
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
  assert.equal(await updated.file('word/footer1.xml').async('string'), await original.file('word/footer1.xml').async('string'));
});

test('replaces exact text split across runs and edits header/footer paragraphs without changing unrelated package parts', async () => {
  const source = await fixture();
  const { bytes, editCount } = await applyDocxEdits(source, [
    { target_id: 'paragraph_5', action: 'replace_exact', target_text: 'Abinisha T R', content: 'Ashlin Mirsha R K' },
    { target_id: 'header1_paragraph_1', action: 'replace_exact', target_text: 'Old Header', content: 'New Header' },
    { target_id: 'footer1_paragraph_1', action: 'replace_exact', target_text: 'Old Footer', content: 'New Footer' },
  ]);
  const updated = await JSZip.loadAsync(bytes);
  const bodyXml = await updated.file('word/document.xml').async('string');
  const finalDocx = await inspectDocx(bytes);
  assert.equal(finalDocx.paragraphs.find(item => item.id === 'paragraph_5').text, 'Student Name: Ashlin Mirsha R K; Adviser: Ashlin Mirsha R K');
  assert.doesNotMatch(bodyXml, /Abinisha T R/);
  assert.match(bodyXml, /<w:i\s*\/?\s*>/);
  assert.match(await updated.file('word/header1.xml').async('string'), /New Header/);
  assert.match(await updated.file('word/footer1.xml').async('string'), /New Footer/);
  assert.deepEqual(await updated.file('word/media/image1.png').async('nodebuffer'), Buffer.from([0, 1, 2, 255]));
  assert.equal(editCount, 4);
});

test('rejects invalid targets, duplicate edits, and filling nonempty paragraphs', async () => {
  const source = await fixture();
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_99', action: 'replace_text', content: 'x' }]), /unsupported or invalid/);
  await assert.rejects(applyDocxEdits(source, [
    { target_id: 'paragraph_2', action: 'replace_text', content: 'x' },
    { target_id: 'paragraph_2', action: 'replace_text', content: 'y' },
  ]), /unsupported or invalid/);
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_2', action: 'fill_empty', content: 'x' }]), /not empty/);
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_2', action: 'replace_exact', target_text: 'missing', content: 'x' }]), /target was not found/);
  await assert.rejects(applyDocxEdits(source, [{ target_id: 'paragraph_5', action: 'replace_text', content: 'Rewrite the whole name row.' }]), /mixed run formatting/);
});

test('rejects malformed and non-DOCX archives', async () => {
  await assert.rejects(inspectDocx(Buffer.from('not a zip')), /valid DOCX archive/);
  const zip = new JSZip();
  zip.file('word/document.xml', '<not-a-word-document/>');
  await assert.rejects(inspectDocx(await zip.generateAsync({ type: 'nodebuffer' })), /paragraphs/);
});
