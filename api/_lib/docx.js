import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const MAX_DOCX_BYTES = 50 * 1024 * 1024;
const MAX_XML_BYTES = 25 * 1024 * 1024;
const MAX_EDIT_CONTEXT = 18000;

function wordElements(node, name) {
  return Array.from(node.getElementsByTagName(`w:${name}`));
}

function paragraphText(paragraph) {
  return wordElements(paragraph, 't').map(node => node.textContent || '').join('');
}

export async function inspectDocx(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (!bytes.length || bytes.length > MAX_DOCX_BYTES) throw new Error('The DOCX file must be between 1 byte and 50 MB.');
  let zip;
  try { zip = await JSZip.loadAsync(bytes); }
  catch { throw new Error('This file is not a valid DOCX archive.'); }
  const entries = Object.values(zip.files).filter(entry => !entry.dir);
  if (entries.length > 3000) throw new Error('This DOCX contains too many package parts to process safely.');
  let declaredTotal = 0;
  for (const entry of entries) {
    const size = Number(entry._data?.uncompressedSize || 0);
    declaredTotal += size;
    if (size > MAX_DOCX_BYTES || declaredTotal > 100 * 1024 * 1024) {
      throw new Error('This DOCX expands beyond the safe processing limit.');
    }
  }
  const documentPart = zip.file('word/document.xml');
  if (!documentPart) throw new Error('The DOCX document body was not found.');
  const xml = await documentPart.async('string');
  if (Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) throw new Error('The DOCX document body is unusually large.');
  const parseErrors = [];
  const document = new DOMParser({ errorHandler: { warning: message => parseErrors.push(message), error: message => parseErrors.push(message), fatalError: message => parseErrors.push(message) } }).parseFromString(xml, 'application/xml');
  if (parseErrors.length || !document.documentElement) throw new Error('The DOCX document XML is malformed.');
  const paragraphs = wordElements(document, 'p').map((element, index) => {
    const style = wordElements(element, 'pStyle')[0]?.getAttribute('w:val') || '';
    return { id: `paragraph_${index + 1}`, text: paragraphText(element), style };
  });
  if (!paragraphs.length) throw new Error('No editable paragraphs were found in this DOCX.');
  const textLength = paragraphs.reduce((total, item) => total + item.text.length, 0);
  if (textLength > MAX_EDIT_CONTEXT) {
    throw new Error(`This document has ${textLength.toLocaleString()} characters. Editing is currently limited to ${MAX_EDIT_CONTEXT.toLocaleString()} characters per document so the whole file can be processed without truncation.`);
  }
  return { zip, document, paragraphs };
}

export async function applyDocxEdits(input, edits) {
  const { zip, document, paragraphs } = await inspectDocx(input);
  if (!Array.isArray(edits) || edits.length > paragraphs.length) throw new Error('The model returned an invalid edit list.');
  const targets = new Map(paragraphs.map((item, index) => [item.id, wordElements(document, 'p')[index]]));
  const used = new Set();
  for (const edit of edits) {
    if (!edit || Object.keys(edit).some(key => !['target_id', 'action', 'content'].includes(key)) ||
        typeof edit.target_id !== 'string' || !targets.has(edit.target_id) || used.has(edit.target_id) ||
        !['replace_text', 'fill_empty'].includes(edit.action) || typeof edit.content !== 'string' ||
        !edit.content.trim() || edit.content.length > 12000) {
      throw new Error('The model returned an unsupported or invalid document edit.');
    }
    used.add(edit.target_id);
    const paragraph = targets.get(edit.target_id);
    const original = paragraphs[Number(edit.target_id.slice('paragraph_'.length)) - 1]?.text || '';
    if (edit.action === 'fill_empty' && original.trim()) throw new Error('The model tried to fill a paragraph that is not empty.');

    const runs = wordElements(paragraph, 'r');
    let firstText = null;
    for (const run of runs) {
      const nodes = wordElements(run, 't');
      if (!firstText && nodes.length) firstText = nodes[0];
      for (const node of nodes) if (node !== firstText) node.textContent = '';
    }
    if (!firstText) {
      const run = document.createElementNS(WORD_NS, 'w:r');
      firstText = document.createElementNS(WORD_NS, 'w:t');
      run.appendChild(firstText);
      paragraph.appendChild(run);
    }
    firstText.textContent = edit.content;
    if (/^\s|\s$/.test(edit.content)) firstText.setAttribute('xml:space', 'preserve');
    else firstText.removeAttribute('xml:space');
  }
  const xml = new XMLSerializer().serializeToString(document);
  zip.file('word/document.xml', xml);
  const output = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  if (output.length > MAX_DOCX_BYTES) throw new Error('The completed DOCX is larger than the 50 MB storage limit.');
  return { bytes: output, paragraphs, editCount: edits.length };
}
