import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Minus,
  ImagePlus,
  Eye,
  Edit3,
  Save,
  Send,
  Trash2,
  BookOpen,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  COMMUNITY_TOPICS,
  isSafeHttpUrl,
  type CommunityPost,
  type PublicProfile,
  type Publication,
} from '../types/community';
import {
  createOrPublishPost,
  deleteCommunityPost,
  ensurePublicProfile,
  listActivePublications,
} from '../services/communityService';
import { uploadCommunityMedia } from '../services/api';
import { RichArticleBody } from '../components/RichArticleBody';

interface ArticleEditorPageProps {
  existingPost?: CommunityPost | null;
  initialPublicationId?: string;
  onBack: () => void;
  onPublished: (postId: string) => void;
}

export const ArticleEditorPage: React.FC<ArticleEditorPageProps> = ({
  existingPost,
  initialPublicationId,
  onBack,
  onPublished,
}) => {
  const { user, profile } = useAuth();
  const [myProfile, setMyProfile] = useState<PublicProfile | null>(null);
  const [publications, setPublications] = useState<Publication[]>([]);

  const [title, setTitle] = useState(existingPost?.title || '');
  const [subtitle, setSubtitle] = useState(existingPost?.subtitle || '');
  const [content, setContent] = useState(existingPost?.content || '');
  const [coverImageUrl, setCoverImageUrl] = useState(existingPost?.coverImageUrl || '');
  const [selectedPubId, setSelectedPubId] = useState(
    existingPost?.publicationId || initialPublicationId || '',
  );
  const [tags, setTags] = useState<string[]>(existingPost?.tags || []);
  const [allowComments, setAllowComments] = useState(existingPost?.allowComments ?? true);

  const [bookTitle, setBookTitle] = useState(existingPost?.bookAttribution?.title || '');
  const [bookAuthor, setBookAuthor] = useState(existingPost?.bookAttribution?.author || '');
  const [chapterTitle, setChapterTitle] = useState(
    existingPost?.bookAttribution?.chapterTitle || '',
  );
  const [showBookRef, setShowBookRef] = useState(Boolean(existingPost?.bookAttribution?.title));

  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadingInline, setUploadingInline] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const inlineImgInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let active = true;
    if (!user) return;
    Promise.all([
      ensurePublicProfile({
        uid: user.uid,
        displayName: profile?.displayName || user.displayName || 'Reader',
        photoUrl: user.photoURL || undefined,
      }),
      listActivePublications(60),
    ])
      .then(([prof, allPubs]) => {
        if (!active) return;
        setMyProfile(prof);
        const eligible = allPubs.filter(
          (p) => p.ownerId === user.uid || (p.contributorIds || []).includes(user.uid),
        );
        setPublications(eligible);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, profile?.displayName]);

  const insertAroundSelection = (prefix: string, suffix = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const next = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(next);
    window.setTimeout(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    }, 0);
  };

  const insertAtLineStart = (linePrefix: string) => {
    const el = textareaRef.current;
    if (!el) {
      setContent((prev) => `${prev}\n${linePrefix}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const lineStart = content.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const next = `${content.slice(0, lineStart)}${linePrefix}${content.slice(lineStart)}`;
    setContent(next);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + linePrefix.length, start + linePrefix.length);
    }, 0);
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    setError('');
    try {
      const uploaded = await uploadCommunityMedia(file);
      setCoverImageUrl(uploaded.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload cover image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleUploadInlineImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingInline(true);
    setError('');
    try {
      const uploaded = await uploadCommunityMedia(file);
      const caption = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 60);
      insertAroundSelection(`\n\n![${caption}](${uploaded.url})\n\n`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload inline image.');
    } finally {
      setUploadingInline(false);
    }
  };

  const toggleTag = (topic: string) => {
    setTags((prev) => {
      if (prev.includes(topic)) return prev.filter((t) => t !== topic);
      if (prev.length >= 6) return prev;
      return [...prev, topic];
    });
  };

  const handleSave = async (status: 'draft' | 'published') => {
    if (!user || !myProfile) {
      setError('Please sign in to save or publish articles.');
      return;
    }
    if (status === 'published' && !title.trim()) {
      setError('Please add a title before publishing your article.');
      return;
    }
    if (status === 'published' && content.trim().length < 20) {
      setError('Please write a bit more article content before publishing.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const chosenPub = publications.find((p) => p.id === selectedPubId) || null;
      const postId = await createOrPublishPost({
        author: myProfile,
        existingPostId: existingPost?.id,
        type: 'article',
        status,
        title: title.trim() || 'Untitled Draft',
        subtitle: subtitle.trim(),
        content,
        coverImageUrl: isSafeHttpUrl(coverImageUrl) ? coverImageUrl : '',
        publication: chosenPub ? { id: chosenPub.id, slug: chosenPub.slug, title: chosenPub.title } : null,
        bookAttribution:
          bookTitle.trim()
            ? {
                title: bookTitle.trim(),
                author: bookAuthor.trim(),
                ...(chapterTitle.trim() ? { chapterTitle: chapterTitle.trim() } : {}),
              }
            : undefined,
        tags,
        allowComments,
      });
      if (status === 'draft') {
        setNotice('Draft saved privately to your creator profile.');
      } else {
        onPublished(postId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save article.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existingPost) return;
    setDeleting(true);
    setError('');
    try {
      await deleteCommunityPost(existingPost);
      onBack();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete article.');
    } finally {
      setDeleting(false);
    }
  };

  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const readMinutes = Math.max(1, Math.round(wordCount / 220));

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>

        <div className="flex items-center gap-2">
          <div className="inline-flex bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={() => setMode('write')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                mode === 'write'
                  ? 'bg-[#FAF6F1] dark:bg-[#2A2520] text-[#DC624C]'
                  : 'text-[#6F675E] dark:text-[#A89F95]'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              Write
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold cursor-pointer ${
                mode === 'preview'
                  ? 'bg-[#FAF6F1] dark:bg-[#2A2520] text-[#DC624C]'
                  : 'text-[#6F675E] dark:text-[#A89F95]'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Preview
            </button>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('draft')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#2C2621] text-xs font-semibold hover:border-[#DC624C] cursor-pointer disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            Save draft
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => handleSave('published')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50 shadow-sm"
          >
            <Send className="w-3.5 h-3.5" />
            {saving
              ? 'Saving...'
              : existingPost?.status === 'published'
              ? 'Update article'
              : 'Publish'}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-sm">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#EEF5F0] dark:bg-[#1E2E24] text-[#2F7A4A] dark:text-[#86C99E] text-sm">
          {notice}
        </div>
      )}

      {/* Main Writing Canvas */}
      <article className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-10 shadow-[0_12px_36px_-18px_rgba(30,27,24,0.14)] border border-[#EFE7DC] dark:border-[#2A2520] space-y-6">
        {/* Cover Image */}
        <div>
          <input
            ref={coverInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={handleUploadCover}
          />
          {coverImageUrl && isSafeHttpUrl(coverImageUrl) ? (
            <div className="relative rounded-2xl overflow-hidden group">
              <img
                src={coverImageUrl}
                alt="Article cover"
                className="w-full max-h-80 object-cover"
              />
              <div className="absolute top-3 right-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-xl bg-black/65 text-white text-xs font-medium cursor-pointer"
                >
                  Replace
                </button>
                <button
                  type="button"
                  aria-label="Remove cover image"
                  onClick={() => setCoverImageUrl('')}
                  className="w-8 h-8 rounded-xl bg-black/65 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingCover}
              onClick={() => coverInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-[#6F675E] dark:text-[#A89F95] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] border border-dashed border-[#D8CEC2] dark:border-[#3A332D] cursor-pointer"
            >
              <ImagePlus className="w-4 h-4" />
              {uploadingCover ? 'Uploading cover...' : 'Add cover image (optional)'}
            </button>
          )}
        </div>

        {mode === 'write' ? (
          <>
            <div className="space-y-2 border-b border-[#EFE7DC] dark:border-[#2A2520] pb-5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Article title..."
                maxLength={180}
                className="w-full bg-transparent font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA] placeholder:text-[#BFB5AA] dark:placeholder:text-[#574F47] focus:outline-none"
              />
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="Add a subtitle or summary line..."
                maxLength={280}
                className="w-full bg-transparent text-lg text-[#6F675E] dark:text-[#A89F95] placeholder:text-[#BFB5AA] dark:placeholder:text-[#574F47] focus:outline-none"
              />
            </div>

            {/* Formatting Toolbar */}
            <div className="flex flex-wrap items-center gap-1 py-2 border-b border-[#EFE7DC] dark:border-[#2A2520]">
              <input
                ref={inlineImgInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleUploadInlineImage}
              />
              {[
                { label: 'Heading 2', icon: Heading2, action: () => insertAtLineStart('## ') },
                { label: 'Heading 3', icon: Heading3, action: () => insertAtLineStart('### ') },
                { label: 'Bold', icon: Bold, action: () => insertAroundSelection('**', '**', 'bold text') },
                { label: 'Italic', icon: Italic, action: () => insertAroundSelection('*', '*', 'italic text') },
                { label: 'Quote', icon: Quote, action: () => insertAtLineStart('> ') },
                { label: 'Bullet list', icon: List, action: () => insertAtLineStart('- ') },
                { label: 'Numbered list', icon: ListOrdered, action: () => insertAtLineStart('1. ') },
                { label: 'Divider', icon: Minus, action: () => insertAroundSelection('\n\n---\n\n') },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.label}
                    type="button"
                    title={tool.label}
                    aria-label={tool.label}
                    onClick={tool.action}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5A524A] dark:text-[#BFB5AA] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] hover:text-[#DC624C] cursor-pointer"
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}
              <button
                type="button"
                disabled={uploadingInline}
                onClick={() => inlineImgInputRef.current?.click()}
                className="ml-1 inline-flex items-center gap-1.5 px-3 h-9 rounded-xl text-xs font-medium text-[#5A524A] dark:text-[#BFB5AA] hover:bg-[#FAF6F1] dark:hover:bg-[#2A2520] hover:text-[#DC624C] cursor-pointer disabled:opacity-50"
              >
                <ImagePlus className="w-4 h-4" />
                {uploadingInline ? 'Uploading...' : 'Image'}
              </button>
              <span className="ml-auto text-[11px] font-mono text-[#8E857B] tabular-nums">
                {wordCount} words · ~{readMinutes} min read
              </span>
            </div>

            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write your essay, book reflection, reading guide, or review. Markdown headings, quotes, lists, bold, italic, and images are supported..."
              rows={16}
              className="w-full bg-transparent text-[16px] leading-[1.8] text-[#1E1B18] dark:text-[#F5F0EA] placeholder:text-[#BFB5AA] dark:placeholder:text-[#574F47] focus:outline-none resize-y font-sans"
            />
          </>
        ) : (
          <div className="space-y-6">
            <header className="space-y-2 border-b border-[#EFE7DC] dark:border-[#2A2520] pb-6">
              <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                {title || 'Untitled Article'}
              </h1>
              {subtitle && (
                <p className="text-lg text-[#6F675E] dark:text-[#A89F95]">{subtitle}</p>
              )}
              <p className="text-xs text-[#8E857B] font-mono pt-2">
                {myProfile?.displayName || profile?.displayName || 'Reader'} · {wordCount} words · ~{readMinutes} min read
              </p>
            </header>
            {content.trim() ? (
              <RichArticleBody content={content} />
            ) : (
              <p className="text-sm text-[#8E857B] italic">Nothing written yet.</p>
            )}
          </div>
        )}
      </article>

      {/* Publishing Settings */}
      <section className="bg-white dark:bg-[#1E1B18] rounded-[28px] p-6 sm:p-8 shadow-[0_10px_30px_-18px_rgba(30,27,24,0.12)] border border-[#EFE7DC] dark:border-[#2A2520] space-y-6">
        <h2 className="font-display text-xl font-semibold">Publishing Details</h2>

        {publications.length > 0 && (
          <div className="space-y-2">
            <label className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
              Publish inside a publication (optional)
            </label>
            <select
              value={selectedPubId}
              onChange={(e) => setSelectedPubId(e.target.value)}
              className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
            >
              <option value="">Personal profile only</option>
              {publications.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#6F675E] dark:text-[#A89F95]">
              Topics (up to 6)
            </span>
            <span className="text-[11px] font-mono text-[#8E857B]">{tags.length}/6</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {COMMUNITY_TOPICS.map((topic) => {
              const selected = tags.includes(topic);
              return (
                <button
                  key={topic}
                  type="button"
                  onClick={() => toggleTag(topic)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#DC624C] text-white'
                      : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#5A524A] dark:text-[#BFB5AA] hover:bg-[#EFE7DC]'
                  }`}
                >
                  {topic}
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Book Reference */}
        <div className="space-y-3 pt-2 border-t border-[#EFE7DC] dark:border-[#2A2520]">
          <button
            type="button"
            onClick={() => setShowBookRef((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#DC624C] cursor-pointer"
          >
            <BookOpen className="w-4 h-4" />
            {showBookRef ? 'Hide book attribution' : 'Link a book reference (optional)'}
          </button>

          {showBookRef && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                value={bookTitle}
                onChange={(e) => setBookTitle(e.target.value)}
                placeholder="Book title"
                maxLength={180}
                className="rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
              <input
                type="text"
                value={bookAuthor}
                onChange={(e) => setBookAuthor(e.target.value)}
                placeholder="Author"
                maxLength={120}
                className="rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
              <input
                type="text"
                value={chapterTitle}
                onChange={(e) => setChapterTitle(e.target.value)}
                placeholder="Chapter (optional)"
                maxLength={160}
                className="rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
            </div>
          )}
        </div>

        <label className="flex items-center justify-between gap-4 pt-2 border-t border-[#EFE7DC] dark:border-[#2A2520] cursor-pointer">
          <div>
            <p className="text-sm font-medium">Allow reader comments</p>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
              Let community readers respond and discuss this piece.
            </p>
          </div>
          <input
            type="checkbox"
            checked={allowComments}
            onChange={(e) => setAllowComments(e.target.checked)}
            className="w-4 h-4 accent-[#DC624C]"
          />
        </label>

        {existingPost && (
          <div className="pt-4 border-t border-[#EFE7DC] dark:border-[#2A2520] flex justify-end">
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-[#B43726] hover:bg-[#FBE9E5] dark:hover:bg-[#3A221E] cursor-pointer disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {deleting ? 'Deleting...' : 'Delete article'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
