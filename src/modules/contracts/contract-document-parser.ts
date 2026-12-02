import { inflateRawSync } from 'node:zlib';

const MAX_EXTRACTED_CHARS = 24_000;

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)));
}

/**
 * Extracts readable text from a .docx ZIP buffer by locating `word/document.xml`
 * via the ZIP Central Directory (or Local File Headers) without external ZIP deps.
 */
export function extractTextFromDocxBuffer(buffer: Buffer): string {
  // Scan End of Central Directory / Local File Headers (`PK\x03\x04` = 0x04034b50)
  let offset = 0;
  while (offset + 30 <= buffer.length) {
    if (buffer.readUInt32LE(offset) !== 0x04034b50) {
      offset += 1;
      continue;
    }

    const compressionMethod = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLen = buffer.readUInt16LE(offset + 26);
    const extraLen = buffer.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const dataStart = nameStart + fileNameLen + extraLen;
    if (dataStart > buffer.length) break;

    const entryName = buffer.subarray(nameStart, nameStart + fileNameLen).toString('utf8');
    if (entryName === 'word/document.xml') {
      // Handle data descriptor (compressedSize === 0 when flag bit 3 is set)
      let payloadEnd = dataStart + compressedSize;
      if (compressedSize === 0) {
        const nextHeader = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x03, 0x04]), dataStart);
        const centralDir = buffer.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]), dataStart);
        const candidates = [nextHeader, centralDir].filter((idx) => idx > dataStart);
        payloadEnd = candidates.length > 0 ? Math.min(...candidates) : buffer.length;
      }
      const compressed = buffer.subarray(dataStart, Math.min(payloadEnd, buffer.length));
      const xmlBuf =
        compressionMethod === 0
          ? compressed
          : compressionMethod === 8
            ? inflateRawSync(compressed)
            : Buffer.alloc(0);
      const xml = xmlBuf.toString('utf8');
      const withBreaks = xml
        .replace(/<\/w:p>/g, '\n')
        .replace(/<w:br[^>]*\/>/g, '\n')
        .replace(/<w:tab[^>]*\/>/g, ' ');
      const stripped = decodeXmlEntities(withBreaks.replace(/<[^>]+>/g, ''));
      return stripped
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n')
        .slice(0, MAX_EXTRACTED_CHARS);
    }

    offset = compressedSize > 0 ? dataStart + compressedSize : dataStart;
  }

  return '';
}

/**
 * Extracts text snippets from an uncompressed/printable PDF stream fallback.
 */
export function extractTextFromPdfBuffer(buffer: Buffer): string {
  const raw = buffer.toString('latin1');
  const chunks: string[] = [];
  const textRuns = raw.match(/\(([^()]{3,300})\)/g) ?? [];
  for (const run of textRuns) {
    const inner = run
      .slice(1, -1)
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\');
    // Keep only meaningful readable sequences
    if (/[a-zA-Z0-9\u00C0-\u1EF9]{2,}/.test(inner)) {
      chunks.push(inner.trim());
    }
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_EXTRACTED_CHARS);
}

export function extractPlainTextFromUploadedDocument(fileName: string, buffer: Buffer): string {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx')) {
    return extractTextFromDocxBuffer(buffer);
  }
  if (lower.endsWith('.pdf')) {
    return extractTextFromPdfBuffer(buffer);
  }
  // .txt, .md, .csv, .html
  return buffer
    .toString('utf8')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}
