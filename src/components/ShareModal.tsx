import React, { useState } from 'react';
import { X, Link2, Check, Download, Share2, Copy, ExternalLink } from 'lucide-react';
import { buildShareUrlForPost, type CommunityPost } from '../types/community';
import {
  buildFormattedSnippetText,
  downloadBlobAsFile,
  renderSnippetToPngBlob,
} from '../utils/snippetCanvas';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  shareUrl: string;
  post?: CommunityPost;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  open,
  onClose,
  title,
  text,
  shareUrl,
  post,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  if (!open) return null;

  const effectiveUrl = shareUrl || (post ? buildShareUrlForPost(post.id) : window.location.href);
  const shareText = text || (post?.snippetData ? buildFormattedSnippetText(post.snippetData) : title);
  const encodedUrl = encodeURIComponent(effectiveUrl);
  const encodedText = encodeURIComponent(`${shareText}\n\n${effectiveUrl}`);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopiedLink(true);
      setStatusMsg('Share link copied to clipboard.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setStatusMsg('Could not access clipboard. Select and copy the link manually.');
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedText(true);
      setStatusMsg('Text copied to clipboard.');
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      setStatusMsg('Could not copy text automatically.');
    }
  };

  const handleDownloadPng = async () => {
    if (!post?.snippetData) return;
    setExporting(true);
    setStatusMsg('');
    try {
      const blob = await renderSnippetToPngBlob(post.snippetData);
      const safeName = (post.snippetData.bookTitle || 'audiory-snippet')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 40);
      downloadBlobAsFile(blob, `${safeName}-${post.snippetData.dimension}.png`);
      setStatusMsg('PNG snippet downloaded — ready to post on Instagram or WhatsApp Status.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to export PNG right now.');
    } finally {
      setExporting(false);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || !navigator.share) {
      setStatusMsg('Device share menu is unavailable in this browser. Use copy or social links below.');
      return;
    }
    try {
      if (post?.snippetData) {
        const blob = await renderSnippetToPngBlob(post.snippetData);
        const file = new File([blob], 'audiory-snippet.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({ title, text: shareText, files: [file] });
          return;
        }
      }
      await navigator.share({ title, text: shareText, url: effectiveUrl });
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        setStatusMsg('Share could not be completed. Try copying the link instead.');
      }
    }
  };

  const socialLinks = [
    {
      name: 'WhatsApp',
      href: `https://wa.me/?text=${encodedText}`,
      bg: 'bg-[#EEF6F0] dark:bg-[#1D2B22] text-[#246B3F] dark:text-[#7FD19C]',
    },
    {
      name: 'X (Twitter)',
      href: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText.slice(0, 220))}&url=${encodedUrl}`,
      bg: 'bg-[#F2EFEA] dark:bg-[#292420] text-[#1E1B18] dark:text-[#F5F0EA]',
    },
    {
      name: 'LinkedIn',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
      bg: 'bg-[#EDF3F9] dark:bg-[#1E2733] text-[#1D5A96] dark:text-[#84BAEE]',
    },
    {
      name: 'Facebook',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      bg: 'bg-[#EEF2F9] dark:bg-[#1E2532] text-[#2C4E94] dark:text-[#8DAEF0]',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#1E1B18] rounded-t-3xl sm:rounded-3xl p-6 space-y-5 shadow-2xl border border-[#E7DFD5] dark:border-[#2E2823]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-semibold">Share</h3>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-0.5 truncate max-w-[290px]">
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F3ECE3] dark:hover:bg-[#2A241F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Link copy box */}
        <div className="flex items-center gap-2 p-2 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]">
          <input
            readOnly
            value={effectiveUrl}
            aria-label="Shareable URL"
            className="flex-1 bg-transparent text-xs px-2 outline-none text-[#1E1B18] dark:text-[#F5F0EA] truncate"
          />
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3 py-1.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
            {copiedLink ? 'Copied' : 'Copy link'}
          </button>
        </div>

        {/* Primary Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={handleNativeShare}
            className="py-2.5 px-3 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] hover:bg-[#EFE7DC] dark:hover:bg-[#312A24] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5 text-[#DC624C]" />
            Device share
          </button>
          <button
            type="button"
            onClick={handleCopyText}
            className="py-2.5 px-3 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] hover:bg-[#EFE7DC] dark:hover:bg-[#312A24] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copiedText ? <Check className="w-3.5 h-3.5 text-[#2F7A4A]" /> : <Copy className="w-3.5 h-3.5 text-[#DC624C]" />}
            {copiedText ? 'Copied' : 'Copy text'}
          </button>
        </div>

        {post?.snippetData && (
          <button
            type="button"
            onClick={handleDownloadPng}
            disabled={exporting}
            className="w-full py-3 rounded-2xl bg-[#1E1B18] dark:bg-[#F5F0EA] text-white dark:text-[#1E1B18] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Rendering high-resolution PNG...' : `Download PNG (${post.snippetData.dimension.replace('x', '×')})`}
          </button>
        )}

        {/* Social Platform Links */}
        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-[#8E857B]">
            Share directly to
          </p>
          <div className="grid grid-cols-2 gap-2">
            {socialLinks.map((item) => (
              <a
                key={item.name}
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-between ${item.bg} hover:opacity-90 transition-opacity`}
              >
                <span>{item.name}</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-60" />
              </a>
            ))}
          </div>
          {post?.snippetData && (
            <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95] pt-1 leading-relaxed">
              For Instagram Feed or Stories, download the PNG above and upload it directly from your gallery.
            </p>
          )}
        </div>

        {statusMsg && (
          <p className="text-xs text-[#2F7A4A] dark:text-[#86C99E] bg-[#EEF5F0] dark:bg-[#1E2E24] rounded-xl px-3.5 py-2">
            {statusMsg}
          </p>
        )}
      </div>
    </div>
  );
};
