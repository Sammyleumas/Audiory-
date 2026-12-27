import AdmZip from 'adm-zip';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export type SupportedFormat = 'pdf' | 'docx' | 'epub' | 'txt';

export type ReadingBlockType =
  | 'heading'
  | 'paragraph'
  | 'list'
  | 'table'
  | 'blockquote'
  | 'page-marker';

export interface ReadingBlock {
  id: string;
  type: ReadingBlockType;
  level?: 1 | 2 | 3 | 4;
  text: string;
  items?: string[];
  ordered?: boolean;
  rows?: string[][];
  pageNumber?: number;
}

export interface ExtractedChapter {
  index: number;
  title: string;
  contentText: string;
  blocks: ReadingBlock[];
  wordCount: number;
  estimatedDurationSec: number;
  pageStart?: number;
  pageEnd?: number;
}

export interface ExtractedCoverImage {
  ext: 'png' | 'jpg' | 'webp';
  buffer: Buffer;
}

export interface DocumentExtractionResult {
  fileType: SupportedFormat;
  rawTitle: string;
  rawAuthor: string;
  rawDescription: string;
  fullText: string;
  chapters: ExtractedChapter[];
  hasChapters: boolean;
  totalWordCount: number;
  totalPages?: number;
  estimatedDurationSec: number;
  isScannedLikely: boolean;
  warning: string;
  embeddedCover?: ExtractedCoverImage;
}

const WORDS_PER_MINUTE = 148;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function estimateDurationSeconds(wordCount: number): number {
  return Math.max(1, Math.round((wordCount / WORDS_PER_MINUTE) * 60));
}

export function normalizeText(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/-\n([a-z])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function decodeEntities(raw: string): string {
  return raw
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&hellip;/gi, '…')
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&rdquo;|&ldquo;/gi, '"')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    })
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCodePoint(n) : '';
    });
}

function stripHtml(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article|\/tr|\/blockquote)\s*\/?>/gi, '\n\n')
      .replace(/<[^>]+>/g, ' '),
  );
}

function stripInlineTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Parses clean HTML (from EPUB XHTML or DOCX mammoth conversion) into structured
 * reading blocks (headings, paragraphs, lists, tables, blockquotes) with stable IDs.
 */
function parseHtmlToBlocks(html: string): ReadingBlock[] {
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const blocks: ReadingBlock[] = [];
  const blockRegex =
    /<(h[1-4]|p|ul|ol|table|blockquote)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;

  let match: RegExpExecArray | null;
  let lastMatched = false;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    lastMatched = true;
    const tag = match[1].toLowerCase();
    const inner = match[2];

    if (tag.startsWith('h')) {
      const level = Number(tag[1]) as 1 | 2 | 3 | 4;
      const text = stripInlineTags(inner);
      if (text) {
        blocks.push({ id: `b_${blocks.length}`, type: 'heading', level, text });
      }
    } else if (tag === 'p') {
      const text = stripInlineTags(inner);
      if (text) {
        blocks.push({ id: `b_${blocks.length}`, type: 'paragraph', text });
      }
    } else if (tag === 'blockquote') {
      const text = normalizeText(stripHtml(inner)).replace(/\n+/g, ' ').trim();
      if (text) {
        blocks.push({ id: `b_${blocks.length}`, type: 'blockquote', text });
      }
    } else if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      const liRegex = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const text = stripInlineTags(liMatch[1]);
        if (text) items.push(text);
      }
      if (items.length > 0) {
        blocks.push({
          id: `b_${blocks.length}`,
          type: 'list',
          ordered: tag === 'ol',
          items,
          text: items.join('\n'),
        });
      }
    } else if (tag === 'table') {
      const rows: string[][] = [];
      const trRegex = /<tr(?:\s[^>]*)?>([\s\S]*?)<\/tr>/gi;
      let trMatch: RegExpExecArray | null;
      while ((trMatch = trRegex.exec(inner)) !== null) {
        const cells: string[] = [];
        const cellRegex = /<(?:td|th)(?:\s[^>]*)?>([\s\S]*?)<\/(?:td|th)>/gi;
        let cellMatch: RegExpExecArray | null;
        while ((cellMatch = cellRegex.exec(trMatch[1])) !== null) {
          cells.push(stripInlineTags(cellMatch[1]));
        }
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) {
        blocks.push({
          id: `b_${blocks.length}`,
          type: 'table',
          rows: rows.slice(0, 60),
          text: rows.map((r) => r.join(' | ')).join('\n'),
        });
      }
    }
  }

  if (!lastMatched) {
    return parsePlainTextToBlocks(normalizeText(stripHtml(cleaned)));
  }

  return blocks;
}

/**
 * Parses normalized plain text into clean reading blocks (headings, paragraphs,
 * lists, blockquotes, and PDF page markers).
 */
export function parsePlainTextToBlocks(text: string): ReadingBlock[] {
  const normalized = normalizeText(text);
  if (!normalized) return [];

  const blocks: ReadingBlock[] = [];
  const rawChunks = normalized.split(/\n{2,}/);
  const headingLineRegex =
    /^(?:(?:chapter|part|book|section)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)(?:\s*[:.\-–—]\s*[^\n]{1,100})?|(?:preface|introduction|prologue|foreword|conclusion|epilogue|afterword|acknowledgments|acknowledgements))$/i;

  for (const chunk of rawChunks) {
    const trimmed = chunk.trim();
    if (!trimmed) continue;

    // Explicit page marker written during PDF extraction
    const pageMatch = trimmed.match(/^\[Page\s+(\d+)\]$/i);
    if (pageMatch) {
      blocks.push({
        id: `b_${blocks.length}`,
        type: 'page-marker',
        pageNumber: Number(pageMatch[1]),
        text: `Page ${pageMatch[1]}`,
      });
      continue;
    }

    const lines = trimmed.split('\n').map((l) => l.trim()).filter(Boolean);

    // Pipe table detection
    if (lines.length >= 2 && lines.every((l) => l.includes('|'))) {
      const rows = lines
        .filter((l) => !/^\|?[\s:-]+\|[\s|:-]*$/.test(l))
        .map((l) =>
          l
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim()),
        )
        .filter((row) => row.some(Boolean));
      if (rows.length >= 2) {
        blocks.push({
          id: `b_${blocks.length}`,
          type: 'table',
          rows: rows.slice(0, 60),
          text: rows.map((r) => r.join(' | ')).join('\n'),
        });
        continue;
      }
    }

    // Bullet / numbered list detection
    if (lines.length >= 2 && lines.every((l) => /^([-•*]|\d+[.)])\s+/.test(l))) {
      const ordered = /^\d+[.)]\s+/.test(lines[0]);
      const items = lines.map((l) => l.replace(/^([-•*]|\d+[.)])\s+/, '').trim()).filter(Boolean);
      if (items.length > 0) {
        blocks.push({
          id: `b_${blocks.length}`,
          type: 'list',
          ordered,
          items,
          text: items.join('\n'),
        });
        continue;
      }
    }

    // Markdown-style heading or chapter heading line
    if (lines.length === 1 && (headingLineRegex.test(lines[0]) || /^#{1,3}\s+/.test(lines[0]))) {
      const level: 1 | 2 | 3 = lines[0].startsWith('### ')
        ? 3
        : lines[0].startsWith('## ')
        ? 2
        : 2;
      const cleanHeading = lines[0].replace(/^#{1,3}\s+/, '').trim();
      blocks.push({
        id: `b_${blocks.length}`,
        type: 'heading',
        level,
        text: cleanHeading,
      });
      continue;
    }

    // Blockquote detection
    if (lines.every((l) => l.startsWith('>'))) {
      const q = lines.map((l) => l.replace(/^>\s*/, '')).join(' ').trim();
      if (q) {
        blocks.push({ id: `b_${blocks.length}`, type: 'blockquote', text: q });
        continue;
      }
    }

    const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (joined) {
      blocks.push({ id: `b_${blocks.length}`, type: 'paragraph', text: joined });
    }
  }

  return blocks;
}

function blocksToPlainText(blocks: ReadingBlock[]): string {
  return blocks
    .filter((b) => b.type !== 'page-marker')
    .map((b) => {
      if (b.type === 'heading') return b.text;
      if (b.type === 'list' && b.items?.length) {
        return b.items.map((it, idx) => (b.ordered ? `${idx + 1}. ${it}` : `- ${it}`)).join('\n');
      }
      if (b.type === 'table' && b.rows?.length) {
        return b.rows.map((r) => r.join(' | ')).join('\n');
      }
      return b.text;
    })
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

function extractXmlTag(xml: string, tag: string): string {
  const regex = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9_-]+:)?${tag}>`, 'i');
  const match = xml.match(regex);
  return match ? normalizeText(stripHtml(match[1])) : '';
}

function splitIntoChaptersByHeadings(fullText: string): { chapters: ExtractedChapter[]; hasChapters: boolean } {
  const headingRegex = /^(?:(?:chapter|part|book|section)\s+(?:\d+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)(?:\s*[:.\-–—]\s*[^\n]{1,100})?|(?:preface|introduction|prologue|foreword|conclusion|epilogue|afterword|acknowledgments|acknowledgements))$/i;

  const lines = fullText.split('\n');
  const sections: { title: string; lines: string[] }[] = [];
  let currentTitle = 'Opening';
  let currentLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length > 0 && line.length <= 120 && headingRegex.test(line)) {
      if (currentLines.join('\n').trim().length >= 80) {
        sections.push({ title: currentTitle, lines: currentLines });
      }
      currentTitle = line.replace(/\s+/g, ' ');
      currentLines = [];
    } else {
      currentLines.push(rawLine);
    }
  }

  if (currentLines.join('\n').trim().length >= 20) {
    sections.push({ title: currentTitle, lines: currentLines });
  }

  // Only treat as real chapter detection when we found at least 2 meaningful sections
  if (sections.length >= 2) {
    const chapters = sections.slice(0, 60).map((sec, idx) => {
      const text = normalizeText(sec.lines.join('\n'));
      const blocks = parsePlainTextToBlocks(text);
      const wc = countWords(text);
      return {
        index: idx,
        title: sec.title.slice(0, 180) || `Chapter ${idx + 1}`,
        contentText: text.slice(0, 175000),
        blocks,
        wordCount: wc,
        estimatedDurationSec: estimateDurationSeconds(wc),
      };
    });
    return { chapters, hasChapters: true };
  }

  // Fallback: single continuous reading & listening section (do NOT fabricate fake chapter boundaries)
  const cleanFull = normalizeText(fullText).slice(0, 175000);
  const wc = countWords(cleanFull);
  return {
    chapters: [
      {
        index: 0,
        title: 'Full Book',
        contentText: cleanFull,
        blocks: parsePlainTextToBlocks(cleanFull),
        wordCount: wc,
        estimatedDurationSec: estimateDurationSeconds(wc),
      },
    ],
    hasChapters: false,
  };
}

function cleanFilenameTitle(filename: string): string {
  return filename
    .replace(/\.(pdf|docx|epub|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function detectImageBufferType(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) return 'png';
  if (
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP'
  ) return 'webp';
  return null;
}

function extractEpubTocTitles(zip: AdmZip, opfXml: string, opfDir: string): Map<string, string> {
  const tocMap = new Map<string, string>();

  // 1. Try EPUB 3 nav document (properties="nav")
  const navItemMatch = opfXml.match(/<item\s+[^>]*properties=["'][^"']*\bnav\b[^"']*["'][^>]*>/i);
  if (navItemMatch) {
    const hrefMatch = navItemMatch[0].match(/\bhref=["']([^"']+)["']/i);
    if (hrefMatch) {
      const navHref = decodeURIComponent(hrefMatch[1].split('#')[0]);
      const navEntry = zip.getEntry(opfDir + navHref) || zip.getEntry(navHref);
      if (navEntry) {
        const navXml = navEntry.getData().toString('utf8');
        const linkRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
        let m: RegExpExecArray | null;
        while ((m = linkRegex.exec(navXml)) !== null) {
          const target = decodeURIComponent(m[1].split('#')[0]).replace(/^\.\//, '');
          const label = stripInlineTags(m[2]).slice(0, 180);
          if (target && label && !tocMap.has(target)) {
            tocMap.set(target, label);
          }
        }
      }
    }
  }

  // 2. Fallback: EPUB 2 NCX table of contents
  if (tocMap.size === 0) {
    const ncxMatch = opfXml.match(/<item\s+[^>]*media-type=["']application\/x-dtbncx\+xml["'][^>]*>/i);
    if (ncxMatch) {
      const hrefMatch = ncxMatch[0].match(/\bhref=["']([^"']+)["']/i);
      if (hrefMatch) {
        const ncxHref = decodeURIComponent(hrefMatch[1].split('#')[0]);
        const ncxEntry = zip.getEntry(opfDir + ncxHref) || zip.getEntry(ncxHref);
        if (ncxEntry) {
          const ncxXml = ncxEntry.getData().toString('utf8');
          const npRegex = /<navPoint[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\s+src=["']([^"']+)["']/gi;
          let m: RegExpExecArray | null;
          while ((m = npRegex.exec(ncxXml)) !== null) {
            const label = stripInlineTags(m[1]).slice(0, 180);
            const target = decodeURIComponent(m[2].split('#')[0]).replace(/^\.\//, '');
            if (target && label && !tocMap.has(target)) {
              tocMap.set(target, label);
            }
          }
        }
      }
    }
  }

  return tocMap;
}

function extractEpubCover(zip: AdmZip, opfXml: string, opfDir: string): ExtractedCoverImage | undefined {
  let coverHref = '';

  // EPUB 3 cover-image property
  const propMatch = opfXml.match(/<item\s+[^>]*properties=["'][^"']*cover-image[^"']*["'][^>]*>/i);
  if (propMatch) {
    const hm = propMatch[0].match(/\bhref=["']([^"']+)["']/i);
    if (hm) coverHref = decodeURIComponent(hm[1]);
  }

  // EPUB 2 meta name="cover"
  if (!coverHref) {
    const metaMatch = opfXml.match(/<meta\s+[^>]*name=["']cover["'][^>]*content=["']([^"']+)["'][^>]*>/i)
      || opfXml.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']cover["'][^>]*>/i);
    if (metaMatch) {
      const coverId = metaMatch[1];
      const itemRegex = /<item\s+[^>]*>/gi;
      let im: RegExpExecArray | null;
      while ((im = itemRegex.exec(opfXml)) !== null) {
        const tag = im[0];
        if (new RegExp(`\\bid=["']${coverId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'i').test(tag)) {
          const hm = tag.match(/\bhref=["']([^"']+)["']/i);
          if (hm) coverHref = decodeURIComponent(hm[1]);
          break;
        }
      }
    }
  }

  if (!coverHref) return undefined;
  const entry = zip.getEntry(opfDir + coverHref) || zip.getEntry(coverHref);
  if (!entry) return undefined;
  const buf = entry.getData();
  if (buf.length > 5 * 1024 * 1024) return undefined;
  const ext = detectImageBufferType(buf);
  if (!ext) return undefined;
  return { ext, buffer: buf };
}

export async function extractDocument(
  buffer: Buffer,
  filename: string,
  format: SupportedFormat,
): Promise<DocumentExtractionResult> {
  let rawTitle = cleanFilenameTitle(filename);
  let rawAuthor = '';
  let rawDescription = '';
  let fullText = '';
  let structuredChapters: ExtractedChapter[] = [];
  let embeddedCover: ExtractedCoverImage | undefined;
  let totalPages: number | undefined;
  let isScannedLikely = false;
  let warning = '';

  if (format === 'pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const info = await parser.getInfo().catch(() => null);
      if (info && info.info) {
        if (typeof info.info.Title === 'string' && info.info.Title.trim().length > 1) {
          rawTitle = info.info.Title.trim();
        }
        if (typeof info.info.Author === 'string' && info.info.Author.trim().length > 1) {
          rawAuthor = info.info.Author.trim();
        }
        if (typeof info.info.Subject === 'string' && info.info.Subject.trim().length > 1) {
          rawDescription = info.info.Subject.trim();
        }
      }

      const textResult = await parser.getText();
      totalPages = typeof textResult?.total === 'number' ? textResult.total : 1;

      // Preserve page numbers cleanly when pdf-parse provides per-page text
      const pages = Array.isArray((textResult as { pages?: Array<{ num?: number; text?: string }> })?.pages)
        ? (textResult as { pages: Array<{ num?: number; text?: string }> }).pages
        : [];

      if (pages.length > 0) {
        fullText = normalizeText(
          pages
            .map((p, idx) => {
              const pText = normalizeText(p.text || '');
              return pText ? `[Page ${p.num || idx + 1}]\n\n${pText}` : '';
            })
            .filter(Boolean)
            .join('\n\n'),
        );
      } else {
        fullText = normalizeText(textResult?.text || '');
      }

      const wc = countWords(fullText.replace(/\[Page \d+\]/g, ''));
      if (wc < 15 && totalPages >= 1) {
        isScannedLikely = true;
        warning =
          'This PDF appears to be scanned or image-based with almost no selectable text. Please upload a text-based PDF, DOCX, or EPUB, or enable an OCR service for scanned books.';
      }
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  } else if (format === 'docx') {
    const htmlRes = await mammoth.convertToHtml({ buffer });
    const rawRes = await mammoth.extractRawText({ buffer });
    const html = htmlRes.value || '';
    fullText = normalizeText(rawRes.value || stripHtml(html));

    // Split DOCX by h1/h2 headings while preserving rich blocks (lists, tables, quotes)
    const headingSplits = html ? html.split(/(?=<h[12][^>]*>)/i) : [];
    const extracted: ExtractedChapter[] = [];

    if (headingSplits.length >= 2) {
      headingSplits.slice(0, 60).forEach((chunk) => {
        const titleMatch = chunk.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
        const bodyHtml = titleMatch ? chunk.slice(chunk.indexOf(titleMatch[0]) + titleMatch[0].length) : chunk;
        const blocks = parseHtmlToBlocks(bodyHtml);
        const bodyText = normalizeText(blocksToPlainText(blocks) || stripHtml(bodyHtml));
        const wc = countWords(bodyText);
        const title = titleMatch ? stripInlineTags(titleMatch[1]).slice(0, 180) : 'Opening';
        if (title && wc >= 25) {
          extracted.push({
            index: extracted.length,
            title,
            contentText: bodyText.slice(0, 175000),
            blocks,
            wordCount: wc,
            estimatedDurationSec: estimateDurationSeconds(wc),
          });
        }
      });
      if (extracted.length >= 2) {
        structuredChapters = extracted;
      }
    }

    // Single continuous DOCX fallback with full structured blocks (lists/tables/quotes)
    if (structuredChapters.length < 2) {
      const blocks = parseHtmlToBlocks(html);
      const plain = normalizeText(blocksToPlainText(blocks) || fullText).slice(0, 175000);
      const wc = countWords(plain);
      structuredChapters = [
        {
          index: 0,
          title: 'Full Book',
          contentText: plain,
          blocks,
          wordCount: wc,
          estimatedDurationSec: estimateDurationSeconds(wc),
        },
      ];
    }
  } else if (format === 'epub') {
    const zip = new AdmZip(buffer);
    const containerEntry = zip.getEntry('META-INF/container.xml');
    if (!containerEntry) {
      throw new Error('Invalid EPUB archive: missing META-INF/container.xml.');
    }
    const containerXml = containerEntry.getData().toString('utf8');
    const opfPathMatch = containerXml.match(/full-path=["']([^"']+)["']/i);
    if (!opfPathMatch) {
      throw new Error('Invalid EPUB archive: could not locate content package.');
    }
    const opfPath = opfPathMatch[1];
    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const opfEntry = zip.getEntry(opfPath);
    if (!opfEntry) {
      throw new Error('Invalid EPUB archive: missing OPF package file.');
    }
    const opfXml = opfEntry.getData().toString('utf8');

    const epubTitle = extractXmlTag(opfXml, 'title');
    const epubAuthor = extractXmlTag(opfXml, 'creator');
    const epubDesc = extractXmlTag(opfXml, 'description');
    if (epubTitle) rawTitle = epubTitle;
    if (epubAuthor) rawAuthor = epubAuthor;
    if (epubDesc) rawDescription = epubDesc.slice(0, 1200);

    // Extract embedded cover image if present
    embeddedCover = extractEpubCover(zip, opfXml, opfDir);

    // Parse TOC titles (EPUB 3 nav or EPUB 2 NCX)
    const tocTitles = extractEpubTocTitles(zip, opfXml, opfDir);

    // Parse manifest items (id -> href, media-type)
    const manifestMap = new Map<string, string>();
    const itemRegex = /<item\s+[^>]*>/gi;
    let itemMatch: RegExpExecArray | null;
    while ((itemMatch = itemRegex.exec(opfXml)) !== null) {
      const tag = itemMatch[0];
      const idMatch = tag.match(/\bid=["']([^"']+)["']/i);
      const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
      const typeMatch = tag.match(/\bmedia-type=["']([^"']+)["']/i);
      if (idMatch && hrefMatch && (!typeMatch || /html|xml/i.test(typeMatch[1]))) {
        manifestMap.set(idMatch[1], decodeURIComponent(hrefMatch[1]));
      }
    }

    // Parse reading order from spine
    const spineIds: string[] = [];
    const itemRefRegex = /<itemref\s+[^>]*idref=["']([^"']+)["'][^>]*>/gi;
    let refMatch: RegExpExecArray | null;
    while ((refMatch = itemRefRegex.exec(opfXml)) !== null) {
      spineIds.push(refMatch[1]);
    }

    const collectedTexts: string[] = [];
    for (const idref of spineIds) {
      const href = manifestMap.get(idref);
      if (!href) continue;
      const cleanHref = href.split('#')[0];
      const entry = zip.getEntry(opfDir + cleanHref) || zip.getEntry(cleanHref);
      if (!entry) continue;
      const xhtml = entry.getData().toString('utf8');
      const blocks = parseHtmlToBlocks(xhtml);
      const bodyText = normalizeText(blocksToPlainText(blocks) || stripHtml(xhtml));
      const wc = countWords(bodyText);
      if (wc < 30) continue;

      const tocLabel =
        tocTitles.get(cleanHref.replace(/^\.\//, '')) ||
        tocTitles.get(cleanHref.split('/').pop() || '') ||
        '';
      const headingMatch = xhtml.match(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/i);
      const titleTagMatch = xhtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const detectedTitle = (
        tocLabel ||
        normalizeText(stripHtml(headingMatch?.[1] || titleTagMatch?.[1] || ''))
      ).slice(0, 180);

      collectedTexts.push(bodyText);
      if (structuredChapters.length < 60) {
        structuredChapters.push({
          index: structuredChapters.length,
          title: detectedTitle || `Chapter ${structuredChapters.length + 1}`,
          contentText: bodyText.slice(0, 175000),
          blocks,
          wordCount: wc,
          estimatedDurationSec: estimateDurationSeconds(wc),
        });
      }
    }

    fullText = normalizeText(collectedTexts.join('\n\n'));
  } else {
    fullText = normalizeText(buffer.toString('utf8'));
  }

  let chapters: ExtractedChapter[];
  let hasChapters: boolean;

  if (structuredChapters.length >= 2) {
    chapters = structuredChapters;
    hasChapters = true;
  } else if (structuredChapters.length === 1 && (format === 'docx' || format === 'epub')) {
    chapters = structuredChapters;
    hasChapters = false;
  } else {
    const split = splitIntoChaptersByHeadings(fullText);
    chapters = split.chapters;
    hasChapters = split.hasChapters;
  }

  // Strip [Page N] markers from TTS-oriented plain text if present while keeping them in blocks
  for (const ch of chapters) {
    const pageNums = ch.blocks
      .filter((b) => b.type === 'page-marker' && b.pageNumber)
      .map((b) => b.pageNumber as number);
    if (pageNums.length > 0) {
      ch.pageStart = Math.min(...pageNums);
      ch.pageEnd = Math.max(...pageNums);
    }
    ch.contentText = ch.contentText.replace(/\n*\[Page\s+\d+\]\n*/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
    ch.wordCount = countWords(ch.contentText);
    ch.estimatedDurationSec = estimateDurationSeconds(ch.wordCount);
  }

  const totalWordCount = chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  const estimatedDurationSec = chapters.reduce((acc, ch) => acc + ch.estimatedDurationSec, 0);

  if (!hasChapters && !warning && totalWordCount > 0) {
    warning =
      'Automatic chapter headings were not detected. Your book is ready for continuous reading and continuous audiobook generation.';
  }

  return {
    fileType: format,
    rawTitle: rawTitle || 'Untitled Book',
    rawAuthor: rawAuthor || 'Unknown Author',
    rawDescription,
    fullText: fullText.replace(/\n*\[Page\s+\d+\]\n*/g, '\n\n').trim(),
    chapters,
    hasChapters,
    totalWordCount,
    totalPages,
    estimatedDurationSec,
    isScannedLikely,
    warning,
    embeddedCover,
  };
}
