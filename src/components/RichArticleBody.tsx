import React from 'react';
import { isSafeHttpUrl } from '../types/community';

interface RichArticleBodyProps {
  content: string;
  className?: string;
}

function renderInlineFormatting(text: string): React.ReactNode[] {
  // Safely tokenize **bold**, *italic*, and [label](url) without raw HTML injection
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)\s]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (linkMatch && isSafeHttpUrl(linkMatch[2])) {
        nodes.push(
          <a
            key={key++}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#DC624C] underline underline-offset-2 hover:opacity-85"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export const RichArticleBody: React.FC<RichArticleBodyProps> = ({ content, className = '' }) => {
  const rawLines = (content || '').replace(/\r/g, '').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < rawLines.length) {
    const line = rawLines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Image markdown: ![alt](url)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (imgMatch && isSafeHttpUrl(imgMatch[2])) {
      blocks.push(
        <figure key={key++} className="my-6">
          <img
            src={imgMatch[2]}
            alt={imgMatch[1] || 'Article illustration'}
            className="w-full rounded-2xl object-cover max-h-[520px] shadow-sm"
          />
          {imgMatch[1] && (
            <figcaption className="text-xs text-center text-[#8E857B] mt-2">
              {imgMatch[1]}
            </figcaption>
          )}
        </figure>,
      );
      i += 1;
      continue;
    }

    // Headings
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4 key={key++} className="font-display text-lg font-semibold mt-7 mb-2 text-[#1E1B18] dark:text-[#F5F0EA]">
          {renderInlineFormatting(trimmed.slice(4))}
        </h4>,
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3 key={key++} className="font-display text-2xl font-semibold mt-8 mb-3 text-[#1E1B18] dark:text-[#F5F0EA]">
          {renderInlineFormatting(trimmed.slice(3))}
        </h3>,
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h2 key={key++} className="font-display text-3xl font-semibold mt-8 mb-3 text-[#1E1B18] dark:text-[#F5F0EA]">
          {renderInlineFormatting(trimmed.slice(2))}
        </h2>,
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < rawLines.length && rawLines[i].trim().startsWith('> ')) {
        quoteLines.push(rawLines[i].trim().slice(2));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={key++}
          className="my-5 pl-5 border-l-2 border-[#DC624C] font-display italic text-lg text-[#453E37] dark:text-[#D5CBC0] leading-relaxed"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? 'mt-2' : ''}>
              {renderInlineFormatting(ql)}
            </p>
          ))}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < rawLines.length && /^[-*]\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul key={key++} className="list-disc pl-6 my-4 space-y-1.5 text-[16px] leading-[1.78]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < rawLines.length && /^\d+\.\s+/.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol key={key++} className="list-decimal pl-6 my-4 space-y-1.5 text-[16px] leading-[1.78]">
          {items.map((item, idx) => (
            <li key={idx}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Horizontal rule
    if (trimmed === '---' || trimmed === '***') {
      blocks.push(
        <hr key={key++} className="my-8 border-[#E7DFD5] dark:border-[#2E2823]" />,
      );
      i += 1;
      continue;
    }

    // Standard paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (
      i < rawLines.length &&
      rawLines[i].trim() !== '' &&
      !/^(#{1,3}\s|>\s|[-*]\s|\d+\.\s|!\[|---$|\*\*\*$)/.test(rawLines[i].trim())
    ) {
      paraLines.push(rawLines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={key++} className="text-[16px] sm:text-[17px] leading-[1.82] my-4 text-[#2A2520] dark:text-[#E5DDD3]">
        {renderInlineFormatting(paraLines.join(' '))}
      </p>,
    );
  }

  return <div className={`font-serif ${className}`}>{blocks}</div>;
};
