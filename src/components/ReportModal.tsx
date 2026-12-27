import React, { useState } from 'react';
import { X, Flag, CheckCircle2 } from 'lucide-react';
import {
  REPORT_CATEGORIES,
  type CommunityReport,
  type PublicProfile,
  type ReportCategory,
} from '../types/community';
import { submitCommunityReport } from '../services/communityService';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  reporter: PublicProfile | null;
  targetType: CommunityReport['targetType'];
  targetId: string;
  targetLabel: string;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  onClose,
  reporter,
  targetType,
  targetId,
  targetLabel,
}) => {
  const [category, setCategory] = useState<ReportCategory>('copyright');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reporter) {
      setError('Please sign in and verify your email to submit a report.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await submitCommunityReport({
        reporter,
        targetType,
        targetId,
        targetLabel,
        category,
        details,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setDone(false);
    setDetails('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-black/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={resetAndClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#1E1B18] rounded-t-3xl sm:rounded-3xl p-6 space-y-5 shadow-2xl border border-[#E7DFD5] dark:border-[#2E2823]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Flag className="w-4 h-4 text-[#DC624C]" />
            <h3 className="font-display text-xl font-semibold">Report {targetType}</h3>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label="Close report dialog"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[#F3ECE3] dark:hover:bg-[#2A241F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {done ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2 className="w-10 h-10 text-[#2F7A4A] mx-auto" />
            <p className="text-sm font-semibold">Report received</p>
            <p className="text-xs text-[#6F675E] dark:text-[#A89F95] max-w-xs mx-auto leading-relaxed">
              Thank you for helping keep Audiory thoughtful and respectful. An administrator will review this report shortly.
            </p>
            <button
              type="button"
              onClick={resetAndClose}
              className="mt-2 px-5 py-2.5 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {REPORT_CATEGORIES.map((cat) => (
                <label
                  key={cat.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-colors ${
                    category === cat.id
                      ? 'border-[#DC624C] bg-[#FDF2EF] dark:bg-[#2F211E]'
                      : 'border-[#E7DFD5] dark:border-[#312B25] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C]'
                  }`}
                >
                  <input
                    type="radio"
                    name="report-category"
                    checked={category === cat.id}
                    onChange={() => setCategory(cat.id)}
                    className="mt-0.5 accent-[#DC624C]"
                  />
                  <div>
                    <p className="text-xs font-semibold">{cat.label}</p>
                    <p className="text-[11px] text-[#6F675E] dark:text-[#A89F95]">{cat.description}</p>
                  </div>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#6F675E] dark:text-[#A89F95] mb-1.5">
                Additional context (optional)
              </label>
              <textarea
                rows={3}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                maxLength={1500}
                placeholder="Describe what happened or include copyright reference details…"
                className="w-full rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3 text-xs outline-none resize-none"
              />
            </div>

            {error && (
              <p className="text-xs text-[#B43726] bg-[#FBE9E5] dark:bg-[#3A221E] px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={resetAndClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-[#6F675E] hover:bg-[#F3ECE3] dark:hover:bg-[#2A241F] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-[#DC624C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Submitting...' : 'Submit report'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
