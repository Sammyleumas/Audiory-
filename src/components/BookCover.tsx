import React, { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface BookCoverProps {
  src?: string;
  title: string;
  className?: string;
  roundedClass?: string;
  shadow?: boolean;
}

export const BookCover: React.FC<BookCoverProps> = ({
  src,
  title,
  className = 'w-16 h-20',
  roundedClass = 'rounded-2xl',
  shadow = true,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} ${roundedClass} ${shadow ? 'shadow-[0_8px_24px_-12px_rgba(30,27,24,0.28)]' : ''} bg-gradient-to-br from-[#F3E5D8] via-[#EBD6C8] to-[#DFB9A6] dark:from-[#2D2620] dark:via-[#3A2F27] dark:to-[#4A3830] flex flex-col items-center justify-center p-2 text-center select-none overflow-hidden shrink-0`}
      >
        <BookOpen className="w-5 h-5 text-[#B4533C] dark:text-[#F07F68] mb-1 opacity-80" />
        <span className="font-display text-[10px] leading-tight text-[#3B2E26] dark:text-[#F5F0EA] line-clamp-2 font-medium">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${title} cover artwork`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} ${roundedClass} ${shadow ? 'shadow-[0_10px_28px_-12px_rgba(30,27,24,0.32)] dark:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.65)]' : ''} object-cover shrink-0 bg-[#EFE7DC] dark:bg-[#26211D]`}
    />
  );
};
