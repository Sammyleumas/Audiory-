import AdmZip from 'adm-zip';
import mammoth from 'mammoth';
import { PDFParse } from 'pdf-parse';

export type SupportedFormat = 'pdf' | 'docx' | 'epub' | 'txt';

export interface ExtractedChapter {
  index: number;
  title: string;
  contentText: string;
  wordCount: number;
  estimatedDurationSec: number;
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
  estimatedDurationSec: number;
  isScannedLikely: boolean;
  warning: string;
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

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article)\s*\/?>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number(code);
      return Number.isFinite(n) ? String.fromCharCode(n) : '';
    });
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
      const wc = countWords(text);
      return {
        index: idx,
        title: sec.title.slice(0, 180) || `Chapter ${idx + 1}`,
        contentText: text.slice(0, 175000),
        wordCount: wc,
        estimatedDurationSec: estimateDurationSeconds(wc),
      };
    });
    return { chapters, hasChapters: true };
  }

  // Fallback: single continuous audiobook section (do NOT fabricate fake chapter boundaries)
  const cleanFull = normalizeText(fullText).slice(0, 175000);
  const wc = countWords(cleanFull);
  return {
    chapters: [
      {
        index: 0,
        title: 'Full Audiobook',
        contentText: cleanFull,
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

export async function extractDocument(
  buffer: Buffer,
  filename: string,
  format: SupportedFormat,
): Promise<DocumentExtractionResult> {
  let rawTitle = cleanFilenameTitle(filename);
  let rawAuthor = '';
  let rawDescription = '';
  let fullText = '';
  let epubChapters: ExtractedChapter[] = [];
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
      fullText = normalizeText(textResult?.text || '');
      const wc = countWords(fullText);
      const numPages = typeof textResult?.total === 'number' ? textResult.total : 1;

      if (wc < 15 && numPages >= 1) {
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
    fullText = normalizeText(rawRes.value || stripHtml(htmlRes.value || ''));

    // Try extracting DOCX headings to build accurate chapters
    const headingSplits = htmlRes.value
      ? htmlRes.value.split(/<h[12][^>]*>/i).slice(1)
      : [];
    if (headingSplits.length >= 2) {
      const extracted: ExtractedChapter[] = [];
      headingSplits.slice(0, 60).forEach((chunk) => {
        const endHeading = chunk.search(/<\/h[12]>/i);
        if (endHeading === -1) return;
        const title = normalizeText(stripHtml(chunk.slice(0, endHeading))).slice(0, 180);
        const body = normalizeText(stripHtml(chunk.slice(endHeading + 5)));
        const wc = countWords(body);
        if (title && wc >= 25) {
          extracted.push({
            index: extracted.length,
            title,
            contentText: body.slice(0, 175000),
            wordCount: wc,
            estimatedDurationSec: estimateDurationSeconds(wc),
          });
        }
      });
      if (extracted.length >= 2) {
        epubChapters = extracted;
      }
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
      const headingMatch = xhtml.match(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/i);
      const titleTagMatch = xhtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const bodyText = normalizeText(stripHtml(xhtml));
      const wc = countWords(bodyText);
      if (wc < 30) continue;

      const detectedTitle = normalizeText(
        stripHtml(headingMatch?.[1] || titleTagMatch?.[1] || ''),
      ).slice(0, 180);

      collectedTexts.push(bodyText);
      if (epubChapters.length < 60) {
        epubChapters.push({
          index: epubChapters.length,
          title: detectedTitle || `Chapter ${epubChapters.length + 1}`,
          contentText: bodyText.slice(0, 175000),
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

  if (epubChapters.length >= 2) {
    chapters = epubChapters;
    hasChapters = true;
  } else {
    const split = splitIntoChaptersByHeadings(fullText);
    chapters = split.chapters;
    hasChapters = split.hasChapters;
  }

  const totalWordCount = chapters.reduce((acc, ch) => acc + ch.wordCount, 0);
  const estimatedDurationSec = chapters.reduce((acc, ch) => acc + ch.estimatedDurationSec, 0);

  if (!hasChapters && !warning && totalWordCount > 0) {
    warning =
      'Automatic chapter headings were not detected. Your book is ready to be narrated as one continuous audiobook.';
  }

  return {
    fileType: format,
    rawTitle: rawTitle || 'Untitled Book',
    rawAuthor: rawAuthor || 'Unknown Author',
    rawDescription,
    fullText,
    chapters,
    hasChapters,
    totalWordCount,
    estimatedDurationSec,
    isScannedLikely,
    warning,
  };
}
