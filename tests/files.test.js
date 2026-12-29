// v.0.5.0 2026-12-29 | npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { cleanTranscript, readFile, readWord } from '../public/files.js';

test('Teams and Zoom transcripts become one line per speaker', () => {
  assert.equal(cleanTranscript('WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Anna Lee>Hello all.</v>\n\n00:00:03.000 --> 00:00:05.000\n<v Anna Lee>The offer?</v>\n\n00:00:05.000 --> 00:00:06.000\n<v Tom>Friday.</v>'), 'Anna Lee: Hello all. The offer?\nTom: Friday.');
  assert.equal(cleanTranscript('WEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.000\r\nAnna Lee: Hello.\r\n\r\n2\r\n00:00:04.000 --> 00:00:05.000\r\nTom: Hi.'), 'Anna Lee: Hello.\nTom: Hi.');
});
function zip(name, text) {
  const data = deflateRawSync(Buffer.from(text)), n = Buffer.from(name), l = Buffer.alloc(30), c = Buffer.alloc(46), e = Buffer.alloc(22);
  l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(8, 8); l.writeUInt32LE(data.length, 18); l.writeUInt16LE(n.length, 26);
  c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10); c.writeUInt32LE(data.length, 20); c.writeUInt16LE(n.length, 28);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 10); e.writeUInt32LE(30 + n.length + data.length, 16);
  const b = Buffer.concat([l, n, data, c, n, e]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}
test('the text of a Word file', async () => {
  assert.equal(await readWord(zip('word/document.xml', '<w:p><w:r><w:t>Anna &amp; Tom</w:t></w:r></w:p><w:p><w:r><w:t>Friday</w:t></w:r></w:p>')), 'Anna & Tom\nFriday');
  await assert.rejects(readWord(new ArrayBuffer(40)), /could not be read/); await assert.rejects(readWord(zip('other.xml', 'x')), /could not be read/);
});
test('other files are refused in clear words', async () => { await assert.rejects(readFile(new File(['x'], 'a.xlsx')), /kind of file/); await assert.rejects(readFile(new File(['x'], 'a.pdf')), /could not be read/); });
