import React from 'react';
import type { AppView } from '../types/audiory';

const Bone: React.FC<{ className?: string }> = ({ className = '' }) => (
  <div aria-hidden="true" className={`audiory-shimmer rounded-2xl ${className}`} />
);

export const HomeGridSkeleton: React.FC = () => (
  <div className="space-y-9" aria-busy="true" aria-label="Loading home library">
    <div className="space-y-4">
      <Bone className="h-7 w-48 rounded-xl" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[1, 2].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-[#1E1B18] rounded-3xl p-4 sm:p-5 flex items-center gap-4 shadow-[0_8px_28px_-16px_rgba(30,27,24,0.1)]"
          >
            <Bone className="w-20 h-24 sm:w-24 sm:h-28 shrink-0" />
            <div className="flex-1 space-y-2.5 min-w-0">
              <Bone className="h-3 w-24 rounded-full" />
              <Bone className="h-5 w-3/4 rounded-lg" />
              <Bone className="h-3.5 w-1/2 rounded-lg" />
              <Bone className="h-1.5 w-full rounded-full mt-2" />
              <Bone className="h-8 w-24 rounded-full mt-1" />
            </div>
          </div>
        ))}
      </div>
    </div>

    <div className="space-y-4">
      <Bone className="h-7 w-32 rounded-xl" />
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-5">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="bg-white dark:bg-[#1E1B18] rounded-3xl p-3 space-y-3 shadow-[0_8px_24px_-16px_rgba(30,27,24,0.1)]"
          >
            <Bone className="w-full aspect-[3/4]" />
            <Bone className="h-4 w-4/5 rounded-lg" />
            <Bone className="h-3 w-3/5 rounded-lg" />
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const LibraryRowsSkeleton: React.FC = () => (
  <div className="divide-y divide-[#E7DFD5]/80 dark:divide-[#26211C]" aria-busy="true" aria-label="Loading books">
    {[1, 2, 3, 4].map((i) => (
      <div key={i} className="py-4 sm:py-5 flex items-center gap-4">
        <Bone className="w-20 h-24 sm:w-[88px] sm:h-[104px] shrink-0" />
        <div className="flex-1 space-y-2.5 min-w-0">
          <Bone className="h-5 w-3/5 max-w-xs rounded-lg" />
          <Bone className="h-3.5 w-2/5 max-w-[180px] rounded-lg" />
          <Bone className="h-3 w-28 rounded-full" />
          <Bone className="h-1.5 w-40 rounded-full" />
        </div>
        <Bone className="w-9 h-9 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);

export const ChapterListSkeleton: React.FC = () => (
  <div
    className="bg-white dark:bg-[#1E1B18] rounded-3xl divide-y divide-[#EFE7DC] dark:divide-[#2A2520] overflow-hidden shadow-[0_8px_24px_-16px_rgba(30,27,24,0.1)]"
    aria-busy="true"
    aria-label="Loading chapters"
  >
    {[1, 2, 3, 4].map((i) => (
      <div key={i} className="px-5 py-4 flex items-center gap-3.5">
        <Bone className="w-6 h-4 rounded shrink-0" />
        <div className="flex-1 space-y-2">
          <Bone className="h-4 w-2/3 max-w-xs rounded-lg" />
          <Bone className="h-3 w-36 rounded-lg" />
        </div>
        <Bone className="w-9 h-9 rounded-full shrink-0" />
      </div>
    ))}
  </div>
);

export const PageSkeleton: React.FC<{ view: AppView }> = ({ view }) => {
  if (view === 'home') {
    return (
      <div className="space-y-8" aria-busy="true" aria-label="Opening home page">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2">
            <Bone className="h-3.5 w-24 rounded-full" />
            <Bone className="h-9 w-64 rounded-xl" />
          </div>
          <Bone className="h-11 w-40 rounded-2xl" />
        </div>
        <Bone className="h-14 w-full rounded-3xl" />
        <HomeGridSkeleton />
      </div>
    );
  }

  if (view === 'library') {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Opening library">
        <div className="flex items-end justify-between gap-4">
          <div className="space-y-2">
            <Bone className="h-9 w-40 rounded-xl" />
            <Bone className="h-4 w-48 rounded-lg" />
          </div>
          <Bone className="h-10 w-28 rounded-2xl" />
        </div>
        <div className="flex items-center gap-5 border-b border-[#E7DFD5] dark:border-[#2A2520] pb-3">
          <Bone className="h-5 w-32 rounded-lg" />
          <Bone className="h-5 w-20 rounded-lg" />
          <Bone className="h-5 w-24 rounded-lg" />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Bone className="h-10 flex-1 min-w-[200px] rounded-full" />
          <Bone className="h-10 w-28 rounded-full" />
          <Bone className="h-10 w-28 rounded-full" />
        </div>
        <LibraryRowsSkeleton />
      </div>
    );
  }

  if (view === 'book-detail') {
    return (
      <div className="max-w-3xl mx-auto space-y-8 pb-8" aria-busy="true" aria-label="Opening book details">
        <div className="flex items-center justify-between">
          <Bone className="w-11 h-11 rounded-full" />
          <div className="flex gap-2.5">
            <Bone className="w-11 h-11 rounded-full" />
            <Bone className="w-11 h-11 rounded-full" />
          </div>
        </div>
        <div className="bg-white dark:bg-[#1E1B18] rounded-[32px] p-6 sm:p-10 space-y-6 shadow-[0_14px_40px_-20px_rgba(30,27,24,0.12)]">
          <div className="flex flex-col items-center space-y-4">
            <Bone className="w-44 h-60 sm:w-52 sm:h-72 rounded-[24px]" />
            <Bone className="h-8 w-3/4 max-w-sm rounded-xl" />
            <Bone className="h-4 w-40 rounded-lg" />
            <Bone className="h-9 w-72 rounded-full" />
          </div>
          <div className="space-y-2.5 max-w-xl mx-auto">
            <Bone className="h-4 w-full rounded-lg" />
            <Bone className="h-4 w-5/6 rounded-lg" />
            <Bone className="h-4 w-2/3 rounded-lg" />
          </div>
          <div className="max-w-xl mx-auto">
            <Bone className="h-14 w-full rounded-2xl" />
          </div>
        </div>
        <ChapterListSkeleton />
      </div>
    );
  }

  if (view === 'player') {
    return (
      <div className="max-w-xl mx-auto py-6 space-y-7 flex flex-col items-center" aria-busy="true" aria-label="Opening player">
        <div className="w-full flex justify-between items-center">
          <Bone className="w-10 h-10 rounded-full" />
          <Bone className="h-4 w-28 rounded-full" />
          <Bone className="w-10 h-10 rounded-full" />
        </div>
        <Bone className="w-64 h-80 sm:w-72 sm:h-96 rounded-[28px]" />
        <div className="w-full flex flex-col items-center space-y-2.5">
          <Bone className="h-7 w-3/4 rounded-xl" />
          <Bone className="h-4 w-1/2 rounded-lg" />
        </div>
        <div className="w-full space-y-3">
          <Bone className="h-2 w-full rounded-full" />
          <div className="flex justify-center items-center gap-6 pt-2">
            <Bone className="w-12 h-12 rounded-full" />
            <Bone className="w-16 h-16 rounded-full" />
            <Bone className="w-12 h-12 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'create') {
    return (
      <div className="max-w-2xl mx-auto space-y-6" aria-busy="true" aria-label="Opening uploader">
        <div className="space-y-2">
          <Bone className="h-9 w-56 rounded-xl" />
          <Bone className="h-4 w-72 rounded-lg" />
        </div>
        <div className="bg-white dark:bg-[#1E1B18] rounded-[32px] p-8 space-y-5 shadow-[0_10px_30px_-18px_rgba(30,27,24,0.12)]">
          <Bone className="h-48 w-full rounded-3xl" />
          <div className="grid grid-cols-2 gap-4">
            <Bone className="h-11 rounded-xl" />
            <Bone className="h-11 rounded-xl" />
          </div>
          <Bone className="h-12 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (view === 'reader') {
    return (
      <div
        className="fixed inset-0 bg-[#FBF8F3] dark:bg-[#171513] flex flex-col items-center px-6 py-20"
        aria-busy="true"
        aria-label="Opening book reader"
      >
        <div className="w-full max-w-[68ch] space-y-6">
          <Bone className="h-3.5 w-32 rounded-full" />
          <Bone className="h-9 w-2/3 rounded-xl" />
          <div className="space-y-3.5 pt-4">
            {Array.from({ length: 9 }).map((_, idx) => (
              <Bone
                key={idx}
                className={`h-4 rounded-lg ${idx % 3 === 2 ? 'w-3/4' : 'w-full'}`}
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (view === 'community') {
    return (
      <div className="max-w-5xl mx-auto space-y-6" aria-busy="true" aria-label="Opening community">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Bone className="h-9 w-48 rounded-xl" />
            <Bone className="h-4 w-72 rounded-lg" />
          </div>
          <div className="flex gap-2">
            <Bone className="h-10 w-28 rounded-xl" />
            <Bone className="h-10 w-28 rounded-xl" />
          </div>
        </div>
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <Bone key={i} className="h-9 w-24 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 space-y-4">
                <div className="flex items-center gap-3">
                  <Bone className="w-10 h-10 rounded-full shrink-0" />
                  <div className="space-y-1.5 flex-1">
                    <Bone className="h-4 w-40 rounded-lg" />
                    <Bone className="h-3 w-24 rounded-lg" />
                  </div>
                </div>
                <Bone className="h-5 w-3/4 rounded-lg" />
                <Bone className="h-24 w-full rounded-2xl" />
              </div>
            ))}
          </div>
          <div className="space-y-4">
            <Bone className="h-48 w-full rounded-[28px]" />
            <Bone className="h-48 w-full rounded-[28px]" />
          </div>
        </div>
      </div>
    );
  }

  if (view === 'creator-profile' || view === 'publication') {
    return (
      <div className="max-w-4xl mx-auto space-y-6" aria-busy="true" aria-label="Opening page">
        <div className="bg-white dark:bg-[#1E1B18] rounded-[28px] overflow-hidden">
          <Bone className="h-40 w-full rounded-none" />
          <div className="p-6 space-y-3">
            <Bone className="w-20 h-20 rounded-full -mt-14" />
            <Bone className="h-7 w-48 rounded-lg" />
            <Bone className="h-4 w-32 rounded-lg" />
            <Bone className="h-4 w-3/4 rounded-lg" />
          </div>
        </div>
        <Bone className="h-44 w-full rounded-[28px]" />
      </div>
    );
  }

  if (view === 'post-detail' || view === 'article-editor') {
    return (
      <div className="max-w-3xl mx-auto space-y-6" aria-busy="true" aria-label="Opening article">
        <Bone className="h-9 w-3/4 rounded-xl" />
        <Bone className="h-5 w-1/2 rounded-lg" />
        <Bone className="h-64 w-full rounded-[28px]" />
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Bone key={i} className="h-4 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  // Profile, Subscription, Generate, Admin, Notifications
  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-8" aria-busy="true" aria-label="Opening page">
      <div className="space-y-2">
        <Bone className="h-9 w-48 rounded-xl" />
        <Bone className="h-4 w-72 rounded-lg" />
      </div>
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 space-y-4 shadow-[0_10px_30px_-18px_rgba(30,27,24,0.12)]"
        >
          <div className="flex items-center gap-4">
            <Bone className="w-12 h-12 rounded-2xl shrink-0" />
            <div className="flex-1 space-y-2">
              <Bone className="h-5 w-44 rounded-lg" />
              <Bone className="h-3.5 w-2/3 rounded-lg" />
            </div>
          </div>
          <Bone className="h-11 w-full rounded-xl" />
          <Bone className="h-11 w-4/5 rounded-xl" />
        </div>
      ))}
    </div>
  );
};
