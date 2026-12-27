import React, { useRef, useState } from 'react';
import {
  UploadCloud,
  FileText,
  AlertCircle,
  CheckCircle2,
  X,
  ArrowRight,
  RotateCcw,
  Loader2,
  ImagePlus,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { uploadAndExtractDocument, uploadCoverImage } from '../services/api';
import {
  createProcessingBookRecord,
  finalizeBookExtraction,
  markBookProcessingError,
} from '../services/libraryService';
import { cacheChapterBlocks, estimateReadingTimeSec, formatReadingTimeCompact } from '../services/readingContentService';
import { BookCover } from '../components/BookCover';
import {
  COVER_PRESETS,
  formatBytes,
  formatDurationHuman,
  pickCoverForCategory,
  type BookRecord,
  type ExtractedDocumentResponse,
  type FileFormat,
} from '../types/audiory';

export type CreateBookDestination = 'detail' | 'read' | 'generate';

interface CreateBookPageProps {
  onBookCreated: (bookId: string, destination: CreateBookDestination) => Promise<void>;
  onRefreshBooks: () => Promise<BookRecord[]>;
}

const ACCEPTED_EXT = ['.pdf', '.docx', '.epub', '.txt'];
const MAX_MB = 25;

export const CreateBookPage: React.FC<CreateBookPageProps> = ({
  onBookCreated,
  onRefreshBooks,
}) => {
  const { user, profile, saveProfileUpdates } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'extracting' | 'confirm' | 'saving' | 'error'>('idle');
  const [uploadPct, setUploadPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [draftBookId, setDraftBookId] = useState<string | null>(null);
  const [extracted, setExtracted] = useState<ExtractedDocumentResponse | null>(null);

  // Editable metadata fields
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState('General');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState(COVER_PRESETS[0].url);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState('');
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [rightsChecked, setRightsChecked] = useState(Boolean(profile?.copyrightAcknowledged));

  const validateAndStart = async (file: File) => {
    setErrorMsg('');
    const lower = file.name.toLowerCase();
    const ext = ACCEPTED_EXT.find((e) => lower.endsWith(e));
    if (!ext) {
      setErrorMsg('Please upload a supported document: PDF, DOCX, EPUB, or TXT.');
      setStage('error');
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setErrorMsg(`File is ${formatBytes(file.size)}. Maximum allowed size is ${MAX_MB} MB.`);
      setStage('error');
      return;
    }
    if (!user) return;

    setSelectedFile(file);
    setStage('uploading');
    setUploadPct(0);

    const fileType = ext.slice(1) as FileFormat;
    let bookId = draftBookId;
    try {
      // 1. Immediately create processing book record so it appears in My Books
      if (!bookId) {
        bookId = await createProcessingBookRecord({
          ownerId: user.uid,
          title: file.name.replace(/\.(pdf|docx|epub|txt)$/i, '').replace(/[_-]+/g, ' ').trim() || 'New Book',
          author: 'Identifying author...',
          originalFilename: file.name,
          fileType,
          fileSizeBytes: file.size,
          coverUrl: COVER_PRESETS[0].url,
          voiceName: profile?.defaultVoice || 'Kore',
          audioMode: profile?.defaultMode || 'natural',
        });
        setDraftBookId(bookId);
        onRefreshBooks().catch(() => undefined);
      }

      // 2. Upload and extract text on server
      const controller = new AbortController();
      abortRef.current = controller;

      const result = await uploadAndExtractDocument(
        file,
        (pct) => {
          setUploadPct(pct);
          if (pct >= 100) setStage('extracting');
        },
        controller.signal,
      );

      if (result.isScannedLikely) {
        setExtracted(result);
        setErrorMsg(result.warning);
        setStage('error');
        await markBookProcessingError(bookId, result.warning);
        await onRefreshBooks();
        return;
      }

      setExtracted(result);
      setTitle(result.title || 'Untitled Book');
      setAuthor(result.author || 'Unknown Author');
      setCategory(result.category || 'General');
      setDescription(result.description || '');
      setCoverUrl(result.embeddedCoverUrl || pickCoverForCategory(result.category));
      setStage('confirm');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to process document.';
      setErrorMsg(msg);
      setStage('error');
      if (bookId && msg !== 'Upload cancelled.') {
        await markBookProcessingError(bookId, msg).catch(() => undefined);
        await onRefreshBooks().catch(() => undefined);
      }
    }
  };

  const handleCancelUpload = () => {
    abortRef.current?.abort();
    setStage('idle');
    setUploadPct(0);
    setErrorMsg('');
  };

  const handleConfirmSave = async (destination: CreateBookDestination) => {
    if (!user || !draftBookId || !extracted) return;
    if (!rightsChecked) {
      setErrorMsg('Please confirm you have the right to upload and use this document.');
      return;
    }

    setStage('saving');
    setErrorMsg('');
    try {
      await finalizeBookExtraction({
        bookId: draftBookId,
        ownerId: user.uid,
        title: title.trim() || 'Untitled Book',
        author: author.trim() || 'Unknown Author',
        category: category.trim() || 'General',
        description: description.trim(),
        coverUrl,
        ambiencePreset: extracted.suggestedAmbience || 'warm-library',
        hasChapters: extracted.hasChapters,
        originalFileId: extracted.originalFileId,
        originalFileExt: extracted.originalFileExt,
        totalPages: extracted.totalPages,
        chapters: extracted.chapters,
      });

      // Cache rich structured reading blocks locally in IndexedDB for instant rendering
      await Promise.all(
        extracted.chapters.slice(0, 60).map((ch) => {
          if (ch.blocks && ch.blocks.length > 0) {
            const chId = `ch_${String(ch.index).padStart(3, '0')}`;
            return cacheChapterBlocks(draftBookId, chId, ch.blocks);
          }
          return Promise.resolve();
        }),
      ).catch(() => undefined);

      if (!profile?.copyrightAcknowledged) {
        saveProfileUpdates({ copyrightAcknowledged: true }).catch(() => undefined);
      }

      await onBookCreated(draftBookId, destination);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save book metadata.');
      setStage('confirm');
    }
  };

  const handleCoverUpload = async (file: File) => {
    setCoverError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setCoverError('Please choose a PNG, JPEG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setCoverError('Cover image must be 5 MB or smaller.');
      return;
    }
    setUploadingCover(true);
    try {
      const res = await uploadCoverImage(file);
      setCoverUrl(res.coverUrl);
    } catch (err) {
      setCoverError(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleReset = () => {
    setSelectedFile(null);
    setExtracted(null);
    setDraftBookId(null);
    setStage('idle');
    setUploadPct(0);
    setErrorMsg('');
    setCoverError('');
  };

  return (
    <div className="max-w-3xl mx-auto space-y-8">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
          Add Book
        </h1>
        <p className="text-sm sm:text-base text-[#6F675E] dark:text-[#A89F95] mt-1.5">
          Upload a personal PDF, DOCX, EPUB, or TXT file to read digitally right away—or turn it into an audiobook whenever you choose.
        </p>
      </div>

      {/* Dropzone & Upload States */}
      {(stage === 'idle' || stage === 'uploading' || stage === 'extracting' || stage === 'error') && (
        <div className="space-y-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              const f = e.dataTransfer.files?.[0];
              if (f) validateAndStart(f);
            }}
            className={`relative bg-white dark:bg-[#1E1B18] rounded-[32px] p-8 sm:p-12 text-center border-2 border-dashed transition-all shadow-[0_10px_32px_-20px_rgba(30,27,24,0.14)] ${
              dragActive
                ? 'border-[#DC624C] bg-[#FBE9E5]/40 dark:bg-[#35221E]/40'
                : 'border-[#E0D6C9] dark:border-[#332D27]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.epub,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) validateAndStart(f);
                e.target.value = '';
              }}
              className="hidden"
            />

            {stage === 'uploading' || stage === 'extracting' ? (
              <div className="space-y-5 py-4">
                <div className="w-16 h-16 rounded-3xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mx-auto">
                  <Loader2 className="w-7 h-7 animate-spin" />
                </div>
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                    {stage === 'uploading' ? 'Uploading your book...' : 'Reading chapters & metadata...'}
                  </h2>
                  <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1">
                    {selectedFile?.name}
                  </p>
                </div>

                <div className="max-w-sm mx-auto space-y-2">
                  <div className="h-2 rounded-full bg-[#EFE7DC] dark:bg-[#2F2A24] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#DC624C] transition-all duration-200"
                      style={{ width: `${stage === 'extracting' ? 100 : uploadPct}%` }}
                    />
                  </div>
                  <p className="text-xs font-mono tabular-nums text-[#6F675E] dark:text-[#A89F95]">
                    {stage === 'extracting' ? 'Extracting text and identifying structure' : `${uploadPct}% uploaded`}
                  </p>
                </div>

                {stage === 'uploading' && (
                  <button
                    onClick={handleCancelUpload}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6F675E] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancel upload
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="w-16 h-16 rounded-3xl bg-[#FBE9E5] dark:bg-[#35221E] text-[#DC624C] dark:text-[#F07F68] flex items-center justify-center mx-auto">
                  <UploadCloud className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                    Drop your book here
                  </h2>
                  <p className="text-sm text-[#6F675E] dark:text-[#A89F95] mt-1.5">
                    Supports PDF, DOCX, EPUB, and TXT files up to {MAX_MB} MB · Read digitally or add narration
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-7 py-3.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold shadow-[0_10px_24px_-10px_rgba(220,98,76,0.5)] transition-all active:scale-[0.98] cursor-pointer"
                  >
                    Select file from device
                  </button>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-4 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {selectedFile && (
                <button
                  onClick={() => validateAndStart(selectedFile)}
                  className="inline-flex items-center gap-1 text-xs font-semibold underline shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry
                </button>
              )}
            </div>
          )}

          <p className="text-xs text-[#6F675E] dark:text-[#A89F95] text-center leading-relaxed">
            Scanned image-only PDFs require OCR and will be flagged automatically. Please upload only materials you have the rights to convert.
          </p>
        </div>
      )}

      {/* Metadata Confirmation Screen */}
      {(stage === 'confirm' || stage === 'saving') && extracted && (
        <div className="bg-white dark:bg-[#1E1B18] rounded-[32px] p-6 sm:p-8 shadow-[0_14px_40px_-20px_rgba(30,27,24,0.16)] space-y-7">
          <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#EFE7DC] dark:border-[#2C2621]">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-2xl bg-[#EBF5EE] dark:bg-[#1E3326] text-[#2F7A4A] dark:text-[#7FD19C] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                  Confirm book details
                </h2>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-0.5 tabular-nums">
                  {extracted.totalWordCount.toLocaleString()} words · {formatReadingTimeCompact(estimateReadingTimeSec(extracted.totalWordCount))} read · Est. {formatDurationHuman(extracted.estimatedDurationSec)} audio ·{' '}
                  {extracted.hasChapters ? `${extracted.chapters.length} chapters detected` : 'Continuous book'}
                  {extracted.totalPages ? ` · ${extracted.totalPages} pages` : ''}
                </p>
              </div>
            </div>
            <button
              onClick={handleReset}
              className="text-xs font-medium text-[#6F675E] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
            >
              Change file
            </button>
          </div>

          {extracted.warning && (
            <div className="p-3.5 rounded-2xl bg-[#FBF4E7] dark:bg-[#31281B] text-[#7D5822] dark:text-[#EAC384] text-xs flex items-start gap-2.5">
              <FileText className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{extracted.warning}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6">
            <div className="sm:col-span-4 space-y-3">
              <BookCover src={coverUrl} title={title || 'Book'} className="w-full aspect-[3/4]" roundedClass="rounded-2xl" />
              <div className="flex gap-2 justify-center flex-wrap">
                {COVER_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setCoverUrl(p.url)}
                    title={p.label}
                    className={`rounded-lg p-0.5 border-2 cursor-pointer transition-colors ${
                      coverUrl === p.url ? 'border-[#DC624C]' : 'border-transparent'
                    }`}
                  >
                    <BookCover src={p.url} title={p.label} className="w-9 h-12" roundedClass="rounded-md" shadow={false} />
                  </button>
                ))}
              </div>

              <input
                ref={coverInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleCoverUpload(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploadingCover}
                onClick={() => coverInputRef.current?.click()}
                className="w-full py-2 px-3 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs font-semibold text-[#1E1B18] dark:text-[#F5F0EA] inline-flex items-center justify-center gap-1.5 hover:bg-[#EFE7DC] dark:hover:bg-[#322C26] cursor-pointer disabled:opacity-60"
              >
                {uploadingCover ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...
                  </>
                ) : (
                  <>
                    <ImagePlus className="w-3.5 h-3.5 text-[#DC624C]" /> Upload cover image
                  </>
                )}
              </button>
              <p className="text-[11px] text-center text-[#8E857B]">PNG, JPEG, or WebP · Max 5 MB</p>
              {coverError && (
                <p className="text-[11px] text-center text-[#B43726] dark:text-[#F7A394]">{coverError}</p>
              )}
            </div>

            <div className="sm:col-span-8 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
                  Book title
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter book title"
                  className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
                    Author
                  </label>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    placeholder="Enter author name"
                    className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
                    Category
                  </label>
                  <input
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="e.g. Literary Fiction, Academic"
                    className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
                  Description (optional)
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-sm text-[#1E1B18] dark:text-[#F5F0EA] focus:outline-none focus:ring-2 focus:ring-[#DC624C]/25"
                />
              </div>
            </div>
          </div>

          {/* Detected Chapters Preview */}
          {extracted.chapters.length > 0 && (
            <div className="pt-4 border-t border-[#EFE7DC] dark:border-[#2C2621]">
              <h3 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#6F675E] dark:text-[#A89F95] mb-3">
                {extracted.hasChapters ? `Detected reading order (${extracted.chapters.length})` : 'Continuous audio section'}
              </h3>
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {extracted.chapters.slice(0, 15).map((ch) => (
                  <div
                    key={ch.index}
                    className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs"
                  >
                    <span className="truncate font-medium text-[#1E1B18] dark:text-[#F5F0EA]">
                      {ch.index + 1}. {ch.title}
                    </span>
                    <span className="text-[#6F675E] dark:text-[#A89F95] tabular-nums shrink-0">
                      {ch.wordCount.toLocaleString()} w
                    </span>
                  </div>
                ))}
                {extracted.chapters.length > 15 && (
                  <p className="text-xs text-[#6F675E] px-3 pt-1">
                    + {extracted.chapters.length - 15} more chapters preserved in order
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Rights confirmation */}
          <label className="flex items-start gap-3 p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] cursor-pointer">
            <input
              type="checkbox"
              checked={rightsChecked}
              onChange={(e) => setRightsChecked(e.target.checked)}
              className="mt-1 accent-[#DC624C] w-4 h-4 shrink-0"
            />
            <span className="text-xs text-[#4A443E] dark:text-[#CFC6BC] leading-relaxed">
              I confirm that I own or have permission to upload, read, and optionally convert this document in my private personal library.
            </span>
          </label>

          {errorMsg && (
            <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-3 pt-2 flex-wrap">
            <button
              onClick={() => handleConfirmSave('detail')}
              disabled={stage === 'saving'}
              className="px-5 py-3.5 rounded-2xl bg-[#F3ECE3] dark:bg-[#2A2520] text-[#1E1B18] dark:text-[#F5F0EA] text-sm font-semibold hover:opacity-90 cursor-pointer disabled:opacity-60"
            >
              Save to My Books
            </button>
            <button
              onClick={() => handleConfirmSave('generate')}
              disabled={stage === 'saving'}
              className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl border border-[#DC624C] text-[#DC624C] dark:text-[#F07F68] text-sm font-semibold hover:bg-[#FBE9E5]/50 dark:hover:bg-[#35221E]/50 cursor-pointer disabled:opacity-60"
            >
              Save & Create Audiobook
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleConfirmSave('read')}
              disabled={stage === 'saving'}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-sm font-semibold shadow-[0_10px_24px_-10px_rgba(220,98,76,0.55)] cursor-pointer disabled:opacity-60"
            >
              {stage === 'saving' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <BookOpen className="w-4 h-4" />
                  Start Reading
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
