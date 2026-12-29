import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { extractDocxText } from './docx.js';

function archive(filename, text, claimedSize = Buffer.byteLength(text)) {
  const name = Buffer.from(filename);
  const source = Buffer.from(text);
  const compressed = deflateRawSync(source);
  const local = Buffer.alloc(30 + name.length + compressed.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(claimedSize, 22);
  local.writeUInt16LE(name.length, 26);
  name.copy(local, 30);
  compressed.copy(local, 30 + name.length);

  const central = Buffer.alloc(46 + name.length);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(compressed.length, 20);
  central.writeUInt32LE(claimedSize, 24);
  central.writeUInt16LE(name.length, 28);
  name.copy(central, 46);

  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(local.length, 16);
  return new File([local, central, end], 'test.docx');
}

class TestParser {
  parseFromString(xml) {
    const decode = value => value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    return {
      querySelector: () => null,
      getElementsByTagName: name => name !== 'w:p' ? [] : [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(([, content]) => ({
        getElementsByTagName: child => child !== 'w:t' ? [] : [...content.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(([, value]) => ({ textContent: decode(value) })),
      })),
    };
  }
}

test('extracts document text from a compressed DOCX word/document.xml entry', async () => {
  const previousParser = globalThis.DOMParser;
  const previousWindow = globalThis.window;
  globalThis.DOMParser = TestParser;
  globalThis.window = globalThis;
  try {
    const file = archive('word/document.xml', '<w:document><w:body><w:p><w:r><w:t>First &amp; second</w:t></w:r></w:p><w:p><w:r><w:t>Next paragraph</w:t></w:r></w:p></w:body></w:document>');
    assert.equal(await extractDocxText(file), 'First & second\nNext paragraph');
  } finally {
    if (previousParser === undefined) delete globalThis.DOMParser; else globalThis.DOMParser = previousParser;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});

test('rejects oversized DOCX text parts before decompression', async () => {
  const file = archive('word/document.xml', '<w:document />', 26 * 1024 * 1024);
  await assert.rejects(extractDocxText(file), /unusually large/);
});

test('rejects extracted text above the storage limit instead of silently truncating it', async () => {
  const previousParser = globalThis.DOMParser;
  const previousWindow = globalThis.window;
  globalThis.DOMParser = TestParser;
  globalThis.window = globalThis;
  try {
    const text = 'x'.repeat(1_000_001);
    const file = archive('word/document.xml', `<w:document><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:document>`);
    await assert.rejects(extractDocxText(file), /Split it into smaller documents/);
  } finally {
    if (previousParser === undefined) delete globalThis.DOMParser; else globalThis.DOMParser = previousParser;
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  }
});
