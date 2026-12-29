function readUint16(view, offset) { return view.getUint16(offset, true); }
function readUint32(view, offset) { return view.getUint32(offset, true); }

async function documentXml(file) {
  const bytes = await file.arrayBuffer();
  const view = new DataView(bytes);
  const lowerBound = Math.max(0, view.byteLength - 65558);
  let eocd = -1;
  for (let offset = view.byteLength - 22; offset >= lowerBound; offset -= 1) {
    if (readUint32(view, offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('This file is not a valid DOCX archive.');

  const entryCount = readUint16(view, eocd + 10);
  let cursor = readUint32(view, eocd + 16);
  const decoder = new TextDecoder();
  for (let index = 0; index < entryCount; index += 1) {
    if (readUint32(view, cursor) !== 0x02014b50) throw new Error('The DOCX archive is damaged.');
    const method = readUint16(view, cursor + 10);
    const compressedSize = readUint32(view, cursor + 20);
    const uncompressedSize = readUint32(view, cursor + 24);
    const nameLength = readUint16(view, cursor + 28);
    const extraLength = readUint16(view, cursor + 30);
    const commentLength = readUint16(view, cursor + 32);
    const localOffset = readUint32(view, cursor + 42);
    const name = decoder.decode(new Uint8Array(bytes, cursor + 46, nameLength));
    if (name === 'word/document.xml') {
      if (uncompressedSize > 25 * 1024 * 1024) throw new Error('The DOCX text part is unusually large and was stopped for safety.');
      const localNameLength = readUint16(view, localOffset + 26);
      const localExtraLength = readUint16(view, localOffset + 28);
      const start = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = new Uint8Array(bytes, start, compressedSize);
      if (method === 0) return decoder.decode(compressed);
      if (method !== 8 || !('DecompressionStream' in window)) {
        throw new Error('This browser cannot extract compressed DOCX files. Try an updated Chrome, Edge, or Firefox browser.');
      }
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      const reader = stream.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 25 * 1024 * 1024) {
          await reader.cancel();
          throw new Error('The DOCX text part is unusually large and was stopped for safety.');
        }
        chunks.push(value);
      }
      const extracted = new Uint8Array(total);
      let offset = 0;
      for (const chunk of chunks) { extracted.set(chunk, offset); offset += chunk.byteLength; }
      return decoder.decode(extracted);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error('The DOCX document body was not found.');
}

export async function extractDocxText(file) {
  const xml = await documentXml(file);
  const parsed = new DOMParser().parseFromString(xml, 'application/xml');
  if (parsed.querySelector('parsererror')) throw new Error('The DOCX document content could not be read.');
  const paragraphs = [...parsed.getElementsByTagName('w:p')].map(paragraph =>
    [...paragraph.getElementsByTagName('w:t')].map(node => node.textContent || '').join(''),
  ).filter(text => text.trim());
  const text = paragraphs.join('\n').trim();
  if (!text) throw new Error('No readable text was found in this document.');
  if (text.length > 1000000) throw new Error('This document contains more than 1,000,000 characters of text. Split it into smaller documents so no content is silently omitted.');
  return text;
}
