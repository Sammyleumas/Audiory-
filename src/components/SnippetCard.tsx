import React from 'react';
import {
  SNIPPET_DIMENSIONS,
  type SnippetData,
  type SnippetFontFamily,
} from '../types/community';

interface SnippetCardProps {
  snippet: SnippetData;
  /** Preview mode honors the full chosen export aspect ratio. Feed mode keeps cards balanced on mobile & desktop. */
  mode?: 'preview' | 'feed';
  className?: string;
}

function fontClass(family: SnippetFontFamily): string {
  switch (family) {
    case 'fraunces':
      return 'font-display';
    case 'georgia':
      return 'font-serif';
    case 'mono':
      return 'font-mono';
    case 'jakarta':
    default:
      return 'font-sans';
  }
}

export const SnippetCard: React.FC<SnippetCardProps> = ({
  snippet,
  mode = 'feed',
  className = '',
}) => {
  const { design, template } = snippet;
  const dim = SNIPPET_DIMENSIONS[snippet.dimension] || SNIPPET_DIMENSIONS['1080x1080'];
  const isItalic = template === 'minimal-editorial' || template === 'classic-literature';
  const isCentered = design.textAlign === 'center';
  const quoteText = snippet.excerpt?.trim() || 'Your highlighted passage will appear here.';

  const lengthClass =
    quoteText.length > 360
      ? 'text-[13px] sm:text-[15px] leading-relaxed'
      : quoteText.length > 220
      ? 'text-[15px] sm:text-[17px] leading-relaxed'
      : quoteText.length > 120
      ? 'text-[17px] sm:text-[20px] leading-snug'
      : 'text-[20px] sm:text-[24px] leading-snug';

  const scaledStyle: React.CSSProperties = {
    background: design.bgGradientEnd
      ? `linear-gradient(135deg, ${design.bgColor} 0%, ${design.bgGradientEnd} 100%)`
      : design.bgColor,
    color: design.textColor,
  };

  const verticalJustify =
    design.verticalAlign === 'top'
      ? 'justify-start'
      : design.verticalAlign === 'bottom'
      ? 'justify-end'
      : 'justify-center';

  const aspectClass =
    mode === 'preview'
      ? dim.aspectClass
      : snippet.dimension === '1200x630'
      ? 'aspect-[1200/630]'
      : snippet.dimension === '1080x1350'
      ? 'aspect-[4/5] max-h-[460px]'
      : 'min-h-[250px] sm:min-h-[290px]';

  return (
    <div
      style={scaledStyle}
      className={`relative w-full overflow-hidden rounded-2xl shadow-[0_14px_38px_-18px_rgba(30,27,24,0.22)] flex flex-col p-6 sm:p-9 ${aspectClass} ${className}`}
    >
      {/* Optional Border Frame */}
      {design.showBorder && (
        <div
          aria-hidden="true"
          style={{
            borderColor: design.accentColor,
            opacity: template === 'classic-literature' ? 0.42 : 0.24,
          }}
          className={`pointer-events-none absolute inset-3 sm:inset-4 border ${
            template === 'magazine-style' ? 'border-2' : 'border'
          }`}
        >
          {template === 'classic-literature' && (
            <div
              style={{ borderColor: design.accentColor }}
              className="w-full h-full border scale-[0.985] opacity-75"
            />
          )}
        </div>
      )}

      {/* Modern Typography left accent bar */}
      {template === 'modern-typography' && (
        <div
          aria-hidden="true"
          style={{ backgroundColor: design.accentColor }}
          className="absolute left-4 sm:left-5 top-6 bottom-6 w-1 rounded-full"
        />
      )}

      {/* Magazine masthead */}
      {template === 'magazine-style' && (
        <div className="relative z-10 mb-4 pb-2 border-t-2 border-current/80 pt-2">
          <p
            style={{ color: design.accentColor }}
            className="text-[10px] font-sans font-bold uppercase tracking-[0.18em]"
          >
            {snippet.heading?.trim() || 'From the Reading Room'}
          </p>
        </div>
      )}

      {/* Main Content */}
      <div
        className={`relative z-10 flex-1 flex flex-col ${verticalJustify} ${
          isCentered ? 'items-center text-center' : 'items-start text-left'
        } ${template === 'modern-typography' ? 'pl-3 sm:pl-4' : ''}`}
      >
        {design.showDecorativeQuote && (
          <span
            aria-hidden="true"
            style={{ color: design.accentColor }}
            className="font-display text-5xl sm:text-6xl leading-[0.6] mb-3 opacity-80 select-none"
          >
            “
          </span>
        )}

        {snippet.heading?.trim() && template !== 'magazine-style' && (
          <p
            style={{ color: design.accentColor }}
            className="font-sans text-[11px] font-bold uppercase tracking-[0.16em] mb-2.5"
          >
            {snippet.heading.trim()}
          </p>
        )}

        <blockquote
          style={{
            fontSize: `${Math.round((design.fontSizeScale || 1) * 100)}%`,
          }}
          className={`${fontClass(design.fontFamily)} ${isItalic ? 'italic' : ''} ${
            template === 'modern-typography' ? 'font-semibold tracking-tight' : 'font-normal'
          } ${lengthClass} whitespace-pre-wrap break-words max-w-[42ch]`}
        >
          {quoteText}
        </blockquote>

        {design.showAttribution && (snippet.bookTitle?.trim() || snippet.bookAuthor?.trim()) && (
          <div className={`mt-5 space-y-1.5 ${isCentered ? 'flex flex-col items-center' : ''}`}>
            <span
              aria-hidden="true"
              style={{ backgroundColor: design.accentColor }}
              className="block w-8 h-[2px] rounded-full mb-2"
            />
            {snippet.bookTitle?.trim() && (
              <p className="font-sans text-xs sm:text-sm font-bold tracking-tight opacity-90">
                {snippet.bookTitle.trim()}
              </p>
            )}
            {(snippet.bookAuthor?.trim() || snippet.chapterTitle?.trim()) && (
              <p className="font-sans text-[11px] sm:text-xs opacity-65">
                {[snippet.bookAuthor?.trim(), snippet.chapterTitle?.trim()].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Watermark */}
      {design.showWatermark && (
        <div className="relative z-10 pt-4 text-center">
          <span className="font-display text-xs font-semibold opacity-40 tracking-wide">
            Audiory
          </span>
        </div>
      )}
    </div>
  );
};
