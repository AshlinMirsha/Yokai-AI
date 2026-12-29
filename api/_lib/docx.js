import JSZip from 'jszip';
import { DOMParser, XMLSerializer } from '@xmldom/xmldom';

const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const MAX_DOCX_BYTES = 50 * 1024 * 1024;
const MAX_XML_BYTES = 25 * 1024 * 1024;
const MAX_EDIT_CONTEXT = 18000;

function wordElements(node, name) {
  return Array.from(node.getElementsByTagName(`w:${name}`));
}

function paragraphText(paragraph) {
  return wordElements(paragraph, 't').map(node => node.textContent || '').join('');
}

function parseWordXml(xml, path) {
  const errors = [];
  const document = new DOMParser({ errorHandler: {
    warning: message => errors.push(message),
    error: message => errors.push(message),
    fatalError: message => errors.push(message),
  } }).parseFromString(xml, 'application/xml');
  if (errors.length || !document.documentElement) throw new Error(`The DOCX XML part ${path} is malformed.`);
  return document;
}

function partOrder(path) {
  if (path === 'word/document.xml') return [0, 0];
  const match = path.match(/^word\/(header|footer)(\d+)\.xml$/);
  return match ? [match[1] === 'header' ? 1 : 2, Number(match[2])] : [9, 0];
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
  if (!zip.file('word/document.xml')) throw new Error('The DOCX document body was not found.');
  const paths = entries.map(entry => entry.name)
    .filter(path => /^word\/(?:document|header\d+|footer\d+)\.xml$/.test(path))
    .sort((a, b) => {
      const orderA = partOrder(a); const orderB = partOrder(b);
      return orderA[0] - orderB[0] || orderA[1] - orderB[1];
    });
  const parts = [];
  const paragraphs = [];
  let totalTextLength = 0;
  for (const path of paths) {
    const xml = await zip.file(path).async('string');
    if (Buffer.byteLength(xml, 'utf8') > MAX_XML_BYTES) throw new Error(`The DOCX part ${path} is unusually large.`);
    const document = parseWordXml(xml, path);
    const prefix = path === 'word/document.xml' ? '' : `${path.match(/header|footer/)[0]}${path.match(/\d+/)[0]}_`;
    const partParagraphs = wordElements(document, 'p').map((element, index) => {
      const style = wordElements(element, 'pStyle')[0]?.getAttribute('w:val') || '';
      const runStyles = wordElements(element, 'r').filter(run => wordElements(run, 't').some(node => (node.textContent || '').length))
        .map(run => {
          const properties = wordElements(run, 'rPr')[0];
          return properties ? new XMLSerializer().serializeToString(properties) : '';
        });
      return {
        id: `${prefix}paragraph_${index + 1}`, text: paragraphText(element), style, part: path,
        mixedRunFormatting: new Set(runStyles).size > 1,
      };
    });
    totalTextLength += partParagraphs.reduce((total, item) => total + item.text.length, 0);
    paragraphs.push(...partParagraphs);
    parts.push({ path, document, paragraphs: partParagraphs });
  }
  if (!paragraphs.length) throw new Error('No editable paragraphs were found in this DOCX.');
  if (totalTextLength > MAX_EDIT_CONTEXT) {
    throw new Error(`This document has ${totalTextLength.toLocaleString()} characters. Editing is currently limited to ${MAX_EDIT_CONTEXT.toLocaleString()} characters per document so the whole file can be processed without truncation.`);
  }
  return { zip, document: parts.find(part => part.path === 'word/document.xml')?.document, parts, paragraphs };
}

function setPreservedWhitespace(node, text) {
  if (/^\s|\s$/.test(text)) node.setAttributeNS(XML_NS, 'xml:space', 'preserve');
  else node.removeAttributeNS(XML_NS, 'space');
}

function replaceOneTextRange(paragraph, start, end, replacement) {
  const nodes = wordElements(paragraph, 't');
  let offset = 0;
  let first = null;
  let last = null;
  let firstStart = 0;
  let lastEnd = 0;
  for (const node of nodes) {
    const value = node.textContent || '';
    const next = offset + value.length;
    if (!first && start < next) {
      first = node;
      firstStart = Math.max(0, start - offset);
    }
    if (first && end <= next) {
      last = node;
      lastEnd = Math.max(0, end - offset);
      break;
    }
    offset = next;
  }
  if (!first || !last) throw new Error('The exact replacement target was not found in its paragraph.');
  const firstValue = first.textContent || '';
  const lastValue = last.textContent || '';
  if (first === last) {
    const nextValue = firstValue.slice(0, firstStart) + replacement + firstValue.slice(lastEnd);
    first.textContent = nextValue;
    setPreservedWhitespace(first, nextValue);
    return;
  }
  const nextFirst = firstValue.slice(0, firstStart) + replacement;
  first.textContent = nextFirst;
  setPreservedWhitespace(first, nextFirst);
  let afterFirst = false;
  for (const node of nodes) {
    if (node === first) { afterFirst = true; continue; }
    if (node === last) break;
    if (afterFirst) {
      node.textContent = '';
      node.removeAttributeNS(XML_NS, 'space');
    }
  }
  const nextLast = lastValue.slice(lastEnd);
  last.textContent = nextLast;
  setPreservedWhitespace(last, nextLast);
}

function replaceExactText(paragraph, target, replacement) {
  if (target === replacement) throw new Error('The exact replacement target and replacement are identical.');
  const original = paragraphText(paragraph);
  const matches = [];
  let cursor = 0;
  while (true) {
    const found = original.indexOf(target, cursor);
    if (found < 0) break;
    matches.push(found);
    cursor = found + target.length;
  }
  if (!matches.length) throw new Error('The exact replacement target was not found in the selected document paragraph.');
  for (const start of matches.reverse()) replaceOneTextRange(paragraph, start, start + target.length, replacement);
  return matches.length;
}

function replaceParagraphText(document, paragraph, content) {
  const nodes = wordElements(paragraph, 't');
  let firstText = nodes[0];
  for (const node of nodes.slice(1)) {
    node.textContent = '';
    node.removeAttributeNS(XML_NS, 'space');
  }
  if (!firstText) {
    const run = document.createElementNS(WORD_NS, 'w:r');
    firstText = document.createElementNS(WORD_NS, 'w:t');
    run.appendChild(firstText);
    paragraph.appendChild(run);
  }
  firstText.textContent = content;
  setPreservedWhitespace(firstText, content);
}

export async function applyDocxEdits(input, edits) {
  const { zip, parts, paragraphs } = await inspectDocx(input);
  if (!Array.isArray(edits) || edits.length > paragraphs.length * 4) throw new Error('The model returned an invalid edit list.');
  const targets = new Map();
  for (const part of parts) {
    const elements = wordElements(part.document, 'p');
    part.paragraphs.forEach((item, index) => targets.set(item.id, { paragraph: elements[index], document: part.document, item, path: part.path }));
  }
  const used = new Set();
  const changedParts = new Set();
  let changedOperationCount = 0;
  for (const edit of edits) {
    if (!edit || Object.keys(edit).some(key => !['target_id', 'action', 'content', 'target_text'].includes(key)) ||
        typeof edit.target_id !== 'string' || !targets.has(edit.target_id) || used.has(edit.target_id) ||
        !['replace_text', 'fill_empty', 'replace_exact'].includes(edit.action) || typeof edit.content !== 'string' ||
        edit.content.length > 12000 || (edit.action !== 'replace_exact' && !edit.content.trim()) ||
        (edit.action === 'replace_exact' && (typeof edit.target_text !== 'string' || !edit.target_text || edit.target_text.length > 1000))) {
      throw new Error('The model returned an unsupported or invalid document edit.');
    }
    used.add(edit.target_id);
    const { paragraph, document, item, path } = targets.get(edit.target_id);
    changedParts.add(path);
    if (edit.action === 'fill_empty' && item.text.trim()) throw new Error('The model tried to fill a paragraph that is not empty.');
    if (edit.action === 'replace_exact') {
      changedOperationCount += replaceExactText(paragraph, edit.target_text, edit.content);
    } else {
      if (item.mixedRunFormatting) throw new Error('This paragraph uses mixed run formatting. Use exact text replacements to preserve it, or ask for a narrower change.');
      replaceParagraphText(document, paragraph, edit.content);
      changedOperationCount += 1;
    }
  }
  if (!changedOperationCount) throw new Error('The document edit plan did not change any text.');
  for (const part of parts) {
    if (changedParts.has(part.path)) zip.file(part.path, new XMLSerializer().serializeToString(part.document));
  }
  const output = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  if (output.length > MAX_DOCX_BYTES) throw new Error('The completed DOCX is larger than the 50 MB storage limit.');
  return { bytes: output, paragraphs, editCount: changedOperationCount };
}
