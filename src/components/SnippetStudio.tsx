import React, { useMemo, useState } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  Share2,
  Send,
  Save,
  AlignLeft,
  AlignCenter,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import {
  SNIPPET_COPYRIGHT_MAX_CHARS,
  SNIPPET_DIMENSIONS,
  SNIPPET_TEMPLATES,
  type PublicProfile,
  type SnippetData,
  type SnippetDesignConfig,
  type SnippetDimensionId,
  type SnippetFontFamily,
  type SnippetStudioSeed,
  type SnippetTemplateId,
} from '../types/community';
import { createOrPublishPost } from '../services/communityService';
import { SnippetCard } from './SnippetCard';
import {
  buildFormattedSnippetText,
  downloadBlobAsFile,
  renderSnippetToPngBlob,
} from '../utils/snippetCanvas';

interface SnippetStudioProps {
  open: boolean;
  onClose: () => void;
  seed: SnippetStudioSeed;
  creatorProfile: PublicProfile | null;
  onPublished?: (postId: string, status: 'draft' | 'published') => void;
}

const BG_SWATCHES = [
  { label: 'Ivory', value: '#FAF6F1', text: '#1E1B18', accent: '#DC624C' },
  { label: 'Parchment', value: '#F3EBDC', text: '#2B231B', accent: '#9C6B3B' },
  { label: 'Sand', value: '#EFE4D4', text: '#3B2F26', accent: '#B85A3F' },
  { label: 'Gallery', value: '#FFFFFF', text: '#181614', accent: '#DC624C' },
  { label: 'Sage', value: '#EAF0EC', text: '#213127', accent: '#3F7252' },
  { label: 'Dusk', value: '#E9ECF2', text: '#1E2738', accent: '#446496' },
  { label: 'Charcoal', value: '#1B1815', text: '#F5EFE7', accent: '#F07F68' },
  { label: 'Midnight', value: '#171C24', text: '#F0F3F8', accent: '#E88A6E' },
];

export const SnippetStudio: React.FC<SnippetStudioProps> = ({
  open,
  onClose,
  seed,
  creatorProfile,
  onPublished,
}) => {
  const existing = seed.existingPost?.snippetData;
  const originalExcerptLength = useMemo(
    () => (seed.excerpt || existing?.excerpt || '').trim().length,
    [seed.excerpt, existing?.excerpt],
  );

  const [excerpt, setExcerpt] = useState(
    (existing?.excerpt || seed.excerpt || '').trim().slice(0, SNIPPET_COPYRIGHT_MAX_CHARS),
  );
  const [heading, setHeading] = useState(existing?.heading || '');
  const [reflection, setReflection] = useState(existing?.reflection || '');
  const [bookTitle, setBookTitle] = useState(existing?.bookTitle || seed.bookTitle || '');
  const [bookAuthor, setBookAuthor] = useState(existing?.bookAuthor || seed.bookAuthor || '');
  const [chapterTitle, setChapterTitle] = useState(existing?.chapterTitle || seed.chapterTitle || '');
  const [tagsRaw, setTagsRaw] = useState((seed.existingPost?.tags || []).join(', '));

  const [template, setTemplate] = useState<SnippetTemplateId>(
    existing?.template || 'minimal-editorial',
  );
  const [dimension, setDimension] = useState<SnippetDimensionId>(
    existing?.dimension || '1080x1080',
  );
  const [design, setDesign] = useState<SnippetDesignConfig>(
    existing?.design || SNIPPET_TEMPLATES[0].design,
  );

  const [activePanel, setActivePanel] = useState<'content' | 'style' | 'size'>('style');
  const [busy, setBusy] = useState<'export' | 'share' | 'draft' | 'publish' | null>(null);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  const snippetData: SnippetData = {
    excerpt: excerpt.slice(0, SNIPPET_COPYRIGHT_MAX_CHARS),
    originalExcerptLength,
    heading,
    reflection,
    bookTitle,
    bookAuthor,
    chapterTitle,
    pageHint: seed.pageHint || existing?.pageHint || '',
    template,
    dimension,
    design,
  };

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  };

  const applyTemplate = (presetId: SnippetTemplateId) => {
    const found = SNIPPET_TEMPLATES.find((t) => t.id === presetId);
    if (!found) return;
    setTemplate(presetId);
    setDesign({ ...found.design });
  };

  const updateDesign = (patch: Partial<SnippetDesignConfig>) => {
    setDesign((prev) => ({ ...prev, ...patch }));
  };

  const handleExportPng = async () => {
    if (!excerpt.trim()) {
      setError('Add a short passage or quote before exporting.');
      return;
    }
    setBusy('export');
    setError('');
    try {
      const blob = await renderSnippetToPngBlob(snippetData);
      const slug = (bookTitle || 'audiory-snippet')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40);
      downloadBlobAsFile(blob, `${slug}-${dimension}.png`);
      showNotice(`Exported ${SNIPPET_DIMENSIONS[dimension].width}×${SNIPPET_DIMENSIONS[dimension].height} PNG.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export PNG image.');
    } finally {
      setBusy(null);
    }
  };

  const handleNativeShare = async () => {
    if (!excerpt.trim()) {
      setError('Add a short passage before sharing.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.share) {
      setError('Native share is unavailable in this browser. Download the PNG or copy text instead.');
      return;
    }
    setBusy('share');
    setError('');
    try {
      const blob = await renderSnippetToPngBlob(snippetData);
      const file = new File([blob], 'audiory-snippet.png', { type: 'image/png' });
      const text = buildFormattedSnippetText(snippetData);
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: heading || bookTitle || 'Book Snippet', text, files: [file] });
      } else {
        await navigator.share({ title: heading || bookTitle || 'Book Snippet', text });
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setError('Share could not be completed. Try downloading the PNG.');
      }
    } finally {
      setBusy(null);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildFormattedSnippetText(snippetData));
      setCopied(true);
      showNotice('Formatted snippet text copied.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Unable to copy text to clipboard.');
    }
  };

  const handleSaveOrPublish = async (status: 'draft' | 'published') => {
    if (!creatorProfile) {
      setError('Please sign in and verify your email address before saving or publishing.');
      return;
    }
    if (!excerpt.trim()) {
      setError('Please include the excerpt text for your snippet.');
      return;
    }
    setBusy(status === 'draft' ? 'draft' : 'publish');
    setError('');
    try {
      const tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      const postId = await createOrPublishPost({
        author: creatorProfile,
        existingPostId: seed.existingPost?.id,
        type: 'snippet',
        status,
        title: heading.trim() || (bookTitle.trim() ? `From ${bookTitle.trim()}` : 'Book Snippet'),
        content: reflection.trim(),
        excerpt: reflection.trim() || excerpt.trim(),
        snippetData,
        bookAttribution: bookTitle.trim()
          ? {
              title: bookTitle.trim(),
              author: bookAuthor.trim(),
              chapterTitle: chapterTitle.trim() || undefined,
              pageHint: seed.pageHint || existing?.pageHint || undefined,
            }
          : undefined,
        tags,
        allowComments: true,
      });
      showNotice(status === 'published' ? 'Published to Audiory Community.' : 'Saved as draft.');
      onPublished?.(postId, status);
      if (status === 'published') {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save snippet.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/55 backdrop-blur-sm flex items-center justify-center p-0 sm:p-4 lg:p-6"
      onClick={onClose}
    >
      <div
        className="w-full h-full sm:h-[92vh] sm:max-w-6xl bg-[#FAF6F1] dark:bg-[#141210] sm:rounded-[28px] overflow-hidden flex flex-col shadow-2xl border border-[#E7DFD5] dark:border-[#2C2621]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-[#E7DFD5] dark:border-[#28231E] bg-white/80 dark:bg-[#1A1714]/90 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-[#DC624C] text-white flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold leading-tight truncate">
                Snippet Studio
              </h2>
              <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] truncate hidden sm:block">
                Design a quote card · Export high-DPI PNG · Publish to Community
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSaveOrPublish('draft')}
              disabled={busy !== null}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F3ECE3] dark:bg-[#26211C] text-xs font-semibold hover:opacity-90 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              {busy === 'draft' ? 'Saving...' : 'Save draft'}
            </button>
            <button
              type="button"
              onClick={() => handleSaveOrPublish('published')}
              disabled={busy !== null}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {busy === 'publish' ? 'Publishing...' : 'Publish'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Snippet Studio"
              className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#EFE8DE] dark:hover:bg-[#26211C] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
          {/* Live Preview Stage */}
          <div className="lg:flex-1 bg-[#EFE8DE]/75 dark:bg-[#0F0D0B] p-4 sm:p-8 flex flex-col items-center justify-center gap-4 overflow-y-auto shrink-0 lg:shrink border-b lg:border-b-0 lg:border-r border-[#E7DFD5] dark:border-[#28231E]">
            <div
              className={`w-full transition-all duration-300 ${
                dimension === '1080x1920'
                  ? 'max-w-[270px] sm:max-w-[300px]'
                  : dimension === '1080x1350'
                  ? 'max-w-[340px] sm:max-w-[380px]'
                  : dimension === '1200x630'
                  ? 'max-w-[540px]'
                  : 'max-w-[380px] sm:max-w-[440px]'
              }`}
            >
              <SnippetCard snippet={snippetData} mode="preview" />
            </div>

            {/* Export Actions Bar */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleExportPng}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#1E1B18] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                {busy === 'export'
                  ? 'Rendering PNG...'
                  : `Download PNG (${SNIPPET_DIMENSIONS[dimension].ratioLabel})`}
              </button>
              <button
                type="button"
                onClick={handleNativeShare}
                disabled={busy !== null}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 text-[#DC624C]" />
                Share
              </button>
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#312B25] text-xs font-semibold cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#2F7A4A]" /> : <Copy className="w-3.5 h-3.5 text-[#DC624C]" />}
                {copied ? 'Copied' : 'Copy text'}
              </button>
            </div>

            {toast && (
              <p className="text-xs font-medium text-[#2F7A4A] dark:text-[#86C99E] bg-[#EEF5F0] dark:bg-[#1D2D23] px-3.5 py-1.5 rounded-xl">
                {toast}
              </p>
            )}
            {error && (
              <p className="text-xs font-medium text-[#B43726] dark:text-[#F7A394] bg-[#FBE9E5] dark:bg-[#3A221E] px-3.5 py-1.5 rounded-xl text-center max-w-md">
                {error}
              </p>
            )}
          </div>

          {/* Right Inspector Controls */}
          <div className="lg:w-[390px] xl:w-[420px] flex flex-col bg-white dark:bg-[#1A1714] min-h-0 flex-1 lg:flex-none">
            {/* Control Tabs */}
            <div className="grid grid-cols-3 border-b border-[#E7DFD5] dark:border-[#28231E] shrink-0">
              {(
                [
                  { id: 'style', label: 'Templates' },
                  { id: 'content', label: 'Text & Notes' },
                  { id: 'size', label: 'Size & Export' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePanel(tab.id)}
                  className={`py-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
                    activePanel === tab.id
                      ? 'border-[#DC624C] text-[#DC624C]'
                      : 'border-transparent text-[#6F675E] dark:text-[#A89F95]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {activePanel === 'style' && (
                <>
                  {/* 8 Visual Templates */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8E857B]">
                      Editorial Templates (8)
                    </p>
                    <div className="grid grid-cols-2 gap-2.5">
                      {SNIPPET_TEMPLATES.map((tpl) => {
                        const active = template === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => applyTemplate(tpl.id)}
                            className={`text-left p-2.5 rounded-2xl border transition-all cursor-pointer ${
                              active
                                ? 'border-[#DC624C] ring-2 ring-[#DC624C]/20'
                                : 'border-[#E7DFD5] dark:border-[#2E2823] hover:border-[#C9BEB2]'
                            }`}
                          >
                            <div
                              style={{
                                background: tpl.design.bgGradientEnd
                                  ? `linear-gradient(135deg, ${tpl.design.bgColor}, ${tpl.design.bgGradientEnd})`
                                  : tpl.design.bgColor,
                                color: tpl.design.textColor,
                              }}
                              className="h-11 rounded-xl mb-2 flex items-center justify-center px-2 border border-black/5"
                            >
                              <span
                                className={`text-xs truncate ${
                                  tpl.design.fontFamily === 'fraunces'
                                    ? 'font-display italic'
                                    : tpl.design.fontFamily === 'georgia'
                                    ? 'font-serif'
                                    : 'font-sans font-semibold'
                                }`}
                              >
                                “Aa Bb”
                              </span>
                            </div>
                            <p className="text-xs font-semibold truncate">{tpl.name}</p>
                            <p className="text-[10px] text-[#6F675E] dark:text-[#A89F95] truncate">
                              {tpl.tagline}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Background Swatches + Custom Color */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8E857B]">
                        Palette
                      </p>
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-[#6F675E] cursor-pointer">
                        Custom bg
                        <input
                          type="color"
                          value={design.bgColor}
                          onChange={(e) => updateDesign({ bgColor: e.target.value, bgGradientEnd: undefined })}
                          className="w-5 h-5 rounded border-0 cursor-pointer bg-transparent"
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {BG_SWATCHES.map((sw) => (
                        <button
                          key={sw.value}
                          type="button"
                          title={sw.label}
                          onClick={() =>
                            updateDesign({
                              bgColor: sw.value,
                              bgGradientEnd: undefined,
                              textColor: sw.text,
                              accentColor: sw.accent,
                            })
                          }
                          style={{ backgroundColor: sw.value }}
                          className={`w-8 h-8 rounded-full border cursor-pointer transition-transform hover:scale-105 ${
                            design.bgColor === sw.value && !design.bgGradientEnd
                              ? 'border-[#DC624C] ring-2 ring-[#DC624C]/30'
                              : 'border-black/15'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Typography & Alignment */}
                  <div className="space-y-3">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8E857B]">
                      Typography & Layout
                    </p>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(
                        [
                          { id: 'fraunces', label: 'Fraunces' },
                          { id: 'georgia', label: 'Serif' },
                          { id: 'jakarta', label: 'Sans' },
                          { id: 'mono', label: 'Mono' },
                        ] as Array<{ id: SnippetFontFamily; label: string }>
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => updateDesign({ fontFamily: f.id })}
                          className={`py-2 rounded-xl text-xs font-medium cursor-pointer border ${
                            design.fontFamily === f.id
                              ? 'bg-[#FDF2EF] dark:bg-[#2F211E] border-[#DC624C] text-[#DC624C]'
                              : 'bg-[#FAF6F1] dark:bg-[#26211C] border-transparent text-[#6F675E] dark:text-[#A89F95]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[#6F675E] dark:text-[#A89F95]">
                        <span>Quote scale</span>
                        <span className="font-mono">{Math.round(design.fontSizeScale * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={1.3}
                        step={0.05}
                        value={design.fontSizeScale}
                        onChange={(e) => updateDesign({ fontSizeScale: Number(e.target.value) })}
                        className="w-full accent-[#DC624C]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div className="flex rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] p-1">
                        <button
                          type="button"
                          onClick={() => updateDesign({ textAlign: 'left' })}
                          className={`flex-1 py-1.5 rounded-lg inline-flex items-center justify-center gap-1 text-xs cursor-pointer ${
                            design.textAlign === 'left' ? 'bg-white dark:bg-[#1A1714] shadow-sm text-[#DC624C]' : ''
                          }`}
                        >
                          <AlignLeft className="w-3.5 h-3.5" /> Left
                        </button>
                        <button
                          type="button"
                          onClick={() => updateDesign({ textAlign: 'center' })}
                          className={`flex-1 py-1.5 rounded-lg inline-flex items-center justify-center gap-1 text-xs cursor-pointer ${
                            design.textAlign === 'center' ? 'bg-white dark:bg-[#1A1714] shadow-sm text-[#DC624C]' : ''
                          }`}
                        >
                          <AlignCenter className="w-3.5 h-3.5" /> Center
                        </button>
                      </div>

                      <div className="flex rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] p-1 text-[11px] font-medium">
                        {(['top', 'center', 'bottom'] as const).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            onClick={() => updateDesign({ verticalAlign: pos })}
                            className={`flex-1 py-1.5 rounded-lg capitalize cursor-pointer ${
                              design.verticalAlign === pos ? 'bg-white dark:bg-[#1A1714] shadow-sm text-[#DC624C]' : ''
                            }`}
                          >
                            {pos}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Decorative Toggles */}
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8E857B]">
                      Details
                    </p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {(
                        [
                          { key: 'showDecorativeQuote', label: 'Quote mark' },
                          { key: 'showBorder', label: 'Frame border' },
                          { key: 'showAttribution', label: 'Attribution' },
                          { key: 'showWatermark', label: 'Audiory mark' },
                        ] as const
                      ).map((opt) => (
                        <label
                          key={opt.key}
                          className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] cursor-pointer"
                        >
                          <span>{opt.label}</span>
                          <input
                            type="checkbox"
                            checked={Boolean(design[opt.key])}
                            onChange={(e) => updateDesign({ [opt.key]: e.target.checked })}
                            className="accent-[#DC624C]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {activePanel === 'content' && (
                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold">Passage / Quote</label>
                      <span
                        className={`text-[11px] font-mono tabular-nums ${
                          excerpt.length >= SNIPPET_COPYRIGHT_MAX_CHARS ? 'text-[#B43726]' : 'text-[#8E857B]'
                        }`}
                      >
                        {excerpt.length}/{SNIPPET_COPYRIGHT_MAX_CHARS}
                      </span>
                    </div>
                    <textarea
                      rows={5}
                      value={excerpt}
                      maxLength={SNIPPET_COPYRIGHT_MAX_CHARS}
                      onChange={(e) => setExcerpt(e.target.value)}
                      placeholder="Paste or refine the passage you want to share..."
                      className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-xs leading-relaxed outline-none resize-none"
                    />
                    {originalExcerptLength > SNIPPET_COPYRIGHT_MAX_CHARS && (
                      <p className="text-[11px] text-[#B85A3F] mt-1">
                        Excerpt trimmed to {SNIPPET_COPYRIGHT_MAX_CHARS} characters for copyright-safe public sharing.
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">Card heading (optional)</label>
                    <input
                      value={heading}
                      maxLength={120}
                      onChange={(e) => setHeading(e.target.value)}
                      placeholder="e.g., On Quiet Discipline"
                      className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
                    />
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6F675E] dark:text-[#A89F95]">
                      <BookOpen className="w-3.5 h-3.5 text-[#DC624C]" />
                      Book Attribution (kept separate from edits)
                    </div>
                    <input
                      value={bookTitle}
                      maxLength={180}
                      onChange={(e) => setBookTitle(e.target.value)}
                      placeholder="Book title"
                      className="w-full rounded-lg bg-white dark:bg-[#1A1714] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={bookAuthor}
                        maxLength={120}
                        onChange={(e) => setBookAuthor(e.target.value)}
                        placeholder="Author name"
                        className="rounded-lg bg-white dark:bg-[#1A1714] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
                      />
                      <input
                        value={chapterTitle}
                        maxLength={160}
                        onChange={(e) => setChapterTitle(e.target.value)}
                        placeholder="Chapter (optional)"
                        className="rounded-lg bg-white dark:bg-[#1A1714] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Personal reflection for the feed (optional)
                    </label>
                    <textarea
                      rows={3}
                      value={reflection}
                      maxLength={1200}
                      onChange={(e) => setReflection(e.target.value)}
                      placeholder="Why did this line stay with you?"
                      className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-xs leading-relaxed outline-none resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1.5">
                      Topics / tags (comma separated)
                    </label>
                    <input
                      value={tagsRaw}
                      onChange={(e) => setTagsRaw(e.target.value)}
                      placeholder="Literature, Essays, Reflection"
                      className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3 py-2 text-xs outline-none"
                    />
                  </div>
                </div>
              )}

              {activePanel === 'size' && (
                <div className="space-y-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#8E857B]">
                    Export Dimensions
                  </p>
                  <div className="space-y-2">
                    {(Object.keys(SNIPPET_DIMENSIONS) as SnippetDimensionId[]).map((dimId) => {
                      const info = SNIPPET_DIMENSIONS[dimId];
                      const active = dimension === dimId;
                      return (
                        <button
                          key={dimId}
                          type="button"
                          onClick={() => setDimension(dimId)}
                          className={`w-full p-3.5 rounded-2xl border flex items-center justify-between text-left cursor-pointer transition-colors ${
                            active
                              ? 'border-[#DC624C] bg-[#FDF2EF] dark:bg-[#2F211E]'
                              : 'border-[#E7DFD5] dark:border-[#2E2823] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C]'
                          }`}
                        >
                          <div>
                            <p className="text-xs font-semibold">{info.label}</p>
                            <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] font-mono">
                              {info.width} × {info.height} px
                            </p>
                          </div>
                          <span className="text-xs font-mono font-semibold text-[#DC624C]">
                            {info.ratioLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] leading-relaxed pt-2">
                    Only this selected quote card and any reflection you write are published. Your private book file, reading progress, and other notes always remain strictly private.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
