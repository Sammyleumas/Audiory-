import {
  SNIPPET_DIMENSIONS,
  type SnippetData,
  type SnippetFontFamily,
} from '../types/community';

function resolveCanvasFont(family: SnippetFontFamily, weight: string, sizePx: number, italic = false): string {
  const stylePrefix = italic ? 'italic ' : '';
  switch (family) {
    case 'fraunces':
      return `${stylePrefix}${weight} ${sizePx}px "Fraunces", Georgia, serif`;
    case 'georgia':
      return `${stylePrefix}${weight} ${sizePx}px Georgia, "Times New Roman", serif`;
    case 'mono':
      return `${stylePrefix}${weight} ${sizePx}px "IBM Plex Mono", ui-monospace, monospace`;
    case 'jakarta':
    default:
      return `${stylePrefix}${weight} ${sizePx}px "Plus Jakarta Sans", system-ui, sans-serif`;
  }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.replace(/\r/g, '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function buildFormattedSnippetText(snippet: SnippetData): string {
  const lines: string[] = [];
  if (snippet.heading?.trim()) {
    lines.push(snippet.heading.trim());
    lines.push('');
  }
  lines.push(`“${snippet.excerpt.trim()}”`);
  const attrParts = [snippet.bookTitle?.trim(), snippet.bookAuthor?.trim()].filter(Boolean);
  if (attrParts.length > 0) {
    lines.push(`— ${attrParts.join(', ')}`);
  }
  if (snippet.reflection?.trim()) {
    lines.push('');
    lines.push(snippet.reflection.trim());
  }
  return lines.join('\n');
}

export async function renderSnippetToPngBlob(snippet: SnippetData): Promise<Blob> {
  if (typeof document === 'undefined') {
    throw new Error('PNG rendering is only available in the browser.');
  }

  // Ensure web fonts are loaded before painting
  if ('fonts' in document) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    } catch {
      // proceed with fallback fonts
    }
  }

  const dim = SNIPPET_DIMENSIONS[snippet.dimension] || SNIPPET_DIMENSIONS['1080x1080'];
  const { width, height } = dim;
  const { design, template } = snippet;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to initialize canvas renderer.');

  // Background fill (solid or gradient)
  if (design.bgGradientEnd) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, design.bgColor);
    grad.addColorStop(1, design.bgGradientEnd);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = design.bgColor;
  }
  ctx.fillRect(0, 0, width, height);

  const isLandscape = width > height;
  const isStory = height / width > 1.5;
  const padX = Math.round(width * (isLandscape ? 0.08 : 0.1));
  const padY = Math.round(height * (isStory ? 0.11 : 0.095));

  // Optional subtle template borders
  if (design.showBorder) {
    const inset = Math.round(Math.min(width, height) * 0.042);
    ctx.save();
    ctx.strokeStyle = design.accentColor;
    ctx.globalAlpha = template === 'classic-literature' ? 0.45 : 0.25;
    ctx.lineWidth = template === 'magazine-style' ? 4 : 2;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
    if (template === 'classic-literature') {
      const inset2 = inset + 12;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.28;
      ctx.strokeRect(inset2, inset2, width - inset2 * 2, height - inset2 * 2);
    }
    ctx.restore();
  }

  // Modern typography left vertical bar
  if (template === 'modern-typography') {
    ctx.save();
    ctx.fillStyle = design.accentColor;
    ctx.fillRect(padX - 28, padY, 10, height - padY * 2);
    ctx.restore();
  }

  // Magazine masthead kicker rule
  if (template === 'magazine-style') {
    ctx.save();
    ctx.strokeStyle = design.textColor;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(padX, padY - 12);
    ctx.lineTo(width - padX, padY - 12);
    ctx.stroke();

    ctx.fillStyle = design.accentColor;
    ctx.font = resolveCanvasFont('jakarta', '700', Math.round(Math.min(width, height) * 0.022));
    ctx.textAlign = 'left';
    ctx.fillText(
      (snippet.heading?.trim() || 'FROM THE READING ROOM').toUpperCase(),
      padX,
      padY + 26,
    );
    ctx.restore();
  }

  const contentLeft = padX;
  const contentWidth = width - padX * 2;
  const baseScale = Math.min(width, height) / 1080;
  const quoteLen = snippet.excerpt.trim().length;
  const autoLenFactor = quoteLen > 360 ? 0.72 : quoteLen > 220 ? 0.84 : quoteLen > 120 ? 0.94 : 1.06;
  const fontSize = Math.round(
    Math.max(24, Math.min(68, 50 * baseScale * autoLenFactor * (design.fontSizeScale || 1))),
  );
  const lineHeight = Math.round(fontSize * 1.44);

  const isCentered = design.textAlign === 'center';
  const anchorX = isCentered ? width / 2 : contentLeft;
  ctx.textAlign = isCentered ? 'center' : 'left';
  ctx.textBaseline = 'top';

  const headingFontSize = Math.round(22 * baseScale);
  const showInlineHeading = Boolean(snippet.heading?.trim() && template !== 'magazine-style');

  ctx.font = resolveCanvasFont(
    design.fontFamily,
    template === 'modern-typography' ? '600' : '400',
    fontSize,
    template === 'minimal-editorial' || template === 'classic-literature',
  );
  const quoteLines = wrapLines(ctx, snippet.excerpt.trim() || 'Select a passage to create your snippet.', contentWidth);
  const cappedLines = quoteLines.slice(0, isStory ? 18 : isLandscape ? 7 : 12);

  const quoteMarkHeight = design.showDecorativeQuote ? Math.round(78 * baseScale) : 0;
  const headingHeight = showInlineHeading ? headingFontSize + Math.round(26 * baseScale) : 0;
  const magazineOffset = template === 'magazine-style' ? Math.round(52 * baseScale) : 0;
  const quoteBlockHeight = cappedLines.length * lineHeight;
  const hasAttr = design.showAttribution && (snippet.bookTitle?.trim() || snippet.bookAuthor?.trim());
  const attrHeight = hasAttr ? Math.round(86 * baseScale) : 0;
  const totalBlockHeight = quoteMarkHeight + headingHeight + quoteBlockHeight + attrHeight;

  const usableTop = padY + magazineOffset;
  const usableHeight = height - padY * 2 - magazineOffset - (design.showWatermark ? Math.round(44 * baseScale) : 0);

  let cursorY = usableTop;
  if (design.verticalAlign === 'center') {
    cursorY = Math.max(usableTop, usableTop + (usableHeight - totalBlockHeight) / 2);
  } else if (design.verticalAlign === 'bottom') {
    cursorY = Math.max(usableTop, usableTop + usableHeight - totalBlockHeight);
  }

  // Optional decorative opening quote mark
  if (design.showDecorativeQuote) {
    ctx.save();
    ctx.fillStyle = design.accentColor;
    ctx.globalAlpha = template === 'dark-editorial' ? 0.85 : 0.7;
    ctx.font = resolveCanvasFont('fraunces', '600', Math.round(112 * baseScale));
    ctx.fillText('“', anchorX, cursorY - Math.round(26 * baseScale));
    ctx.restore();
    cursorY += quoteMarkHeight;
  }

  // Optional custom heading
  if (showInlineHeading && snippet.heading) {
    ctx.save();
    ctx.fillStyle = design.accentColor;
    ctx.font = resolveCanvasFont('jakarta', '700', headingFontSize);
    ctx.fillText(snippet.heading.trim().toUpperCase(), anchorX, cursorY);
    ctx.restore();
    cursorY += headingHeight;
  }

  // Main quote lines
  ctx.save();
  ctx.fillStyle = design.textColor;
  ctx.font = resolveCanvasFont(
    design.fontFamily,
    template === 'modern-typography' ? '600' : '400',
    fontSize,
    template === 'minimal-editorial' || template === 'classic-literature',
  );
  for (const line of cappedLines) {
    if (line) {
      ctx.fillText(line, anchorX, cursorY);
    }
    cursorY += lineHeight;
  }
  ctx.restore();

  // Attribution divider & book/author
  if (hasAttr) {
    cursorY += Math.round(28 * baseScale);
    ctx.save();
    ctx.fillStyle = design.accentColor;
    const ruleW = Math.round(52 * baseScale);
    const ruleX = isCentered ? width / 2 - ruleW / 2 : contentLeft;
    ctx.fillRect(ruleX, cursorY, ruleW, Math.max(2, Math.round(3 * baseScale)));
    cursorY += Math.round(22 * baseScale);

    ctx.fillStyle = design.textColor;
    ctx.globalAlpha = 0.9;
    ctx.font = resolveCanvasFont('jakarta', '700', Math.round(24 * baseScale));
    const titleStr = snippet.bookTitle?.trim() || snippet.bookAuthor?.trim() || '';
    ctx.fillText(titleStr, anchorX, cursorY);
    cursorY += Math.round(32 * baseScale);

    if (snippet.bookTitle?.trim() && snippet.bookAuthor?.trim()) {
      ctx.globalAlpha = 0.65;
      ctx.font = resolveCanvasFont('jakarta', '500', Math.round(21 * baseScale));
      const suffix = snippet.chapterTitle?.trim() ? ` · ${snippet.chapterTitle.trim()}` : '';
      ctx.fillText(`${snippet.bookAuthor.trim()}${suffix}`, anchorX, cursorY);
    }
    ctx.restore();
  }

  // Subtle Audiory watermark
  if (design.showWatermark) {
    ctx.save();
    ctx.fillStyle = design.textColor;
    ctx.globalAlpha = 0.42;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.font = resolveCanvasFont('fraunces', '600', Math.round(20 * baseScale));
    ctx.fillText('Audiory', width / 2, height - Math.round(padY * 0.42));
    ctx.restore();
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate PNG image from canvas.'));
      },
      'image/png',
      1.0,
    );
  });
}

export function downloadBlobAsFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
