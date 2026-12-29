// v.0.2.0 2026-12-29 | Reads a text, transcript or Word file on your own device. The file itself is never uploaded.
const MAX = 10 * 1024 * 1024;

/** Zoom and Teams transcripts: without the times, and one line per speaker. */
export function cleanTranscript(text) {
  const out = []; let who = '';
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    let l = raw.trim();
    if (!l || /^WEBVTT/.test(l) || /^NOTE\b/.test(l) || /-->/.test(l) || /^\d+$/.test(l) || /^[0-9a-f-]{20,}(\/\S*)?$/i.test(l)) continue;
    const m = /^<v ([^>]+)>(.*)$/.exec(l) || /^([^:<>]{2,40}): (.*)$/.exec(l);
    l = (m ? m[2] : l).replace(/<[^>]+>/g, '').trim();
    if (!l) continue;
    if (m && m[1] !== who) { who = m[1]; out.push(`${who}: ${l}`); } else if (out.length) out[out.length - 1] += ` ${l}`; else out.push(l);
  }
  return out.join('\n');
}

/** A Word file is a zip with the text inside. This takes only the text. */
export async function readWord(buffer) {
  const v = new DataView(buffer), u = new Uint8Array(buffer), bad = () => new Error('This Word file could not be read. Open it, copy the text and paste it here.');
  let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw bad();
  let at = v.getUint32(e + 16, true);
  for (let n = v.getUint16(e + 10, true); n > 0 && at + 46 <= u.length && v.getUint32(at, true) === 0x02014b50; n--) {
    const len = v.getUint16(at + 28, true), name = new TextDecoder().decode(u.subarray(at + 46, at + 46 + len));
    if (name === 'word/document.xml') {
      const how = v.getUint16(at + 10, true), size = v.getUint32(at + 20, true), head = v.getUint32(at + 42, true), from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true), part = u.subarray(from, from + size);
      const xml = how === 0 ? new TextDecoder().decode(part) : await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      return xml.replace(/<w:tab\/>/g, ' ').replace(/<w:br[^>]*>|<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim();
    }
    at += 46 + len + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw bad();
}

export async function readFile(file) {
  if (file.size > MAX) throw new Error('This file is too large. Copy the part you need and paste it here.');
  if (/\.docx$/i.test(file.name)) { const t = await readWord(await file.arrayBuffer()); if (!t) throw new Error('There is no text in this file.'); return t; }
  if (!/\.(txt|vtt|srt|md|csv)$/i.test(file.name)) throw new Error('This kind of file does not work here. Use a text, transcript or Word file, or paste the text.');
  const t = await file.text();
  return (/\.(vtt|srt)$/i.test(file.name) ? cleanTranscript(t) : t).trim();
}
