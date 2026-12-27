import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  FileText,
  Globe2,
  Loader2,
  Printer,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ACTION_TABLE,
  AUDIOBOOK_10_QUESTION_AUDIT,
  AUDIT_DATE,
  buildFull20SectionReport,
  CONCLUDING_LISTS,
  LEGAL_DISCLAIMER,
  LEGAL_SOURCES,
  THIRD_PARTY_PROVIDERS_AUDIT,
} from '../data/legalAuditData';
import {
  loadLegalGovernanceBundle,
  saveJurisdictionOverride,
  saveLegalDocumentOverride,
  saveLegalIssueOverride,
  saveProposalAssessment,
  type LegalGovernanceBundle,
} from '../services/legalComplianceService';
import { assessProposedFeatureLegal } from '../services/api';
import {
  CATEGORY_LABEL,
  COMPLIANCE_STATUS_LABEL,
  CONFIDENCE_LABEL,
  DECISION_LABEL,
  DOC_STATUS_LABEL,
  RISK_LEVEL_LABEL,
  type ComplianceStatus,
  type JurisdictionCode,
  type LawyerReviewStatus,
  type LegalDecision,
  type LegalDocStatus,
  type LegalIssueCategory,
  type MergedLegalDocument,
  type MergedLegalIssue,
  type ProposalAssessmentResult,
  type RiskLevel,
} from '../types/legalCompliance';

interface LegalComplianceTabProps {
  actorUid: string;
  actorEmail: string;
  onAuditChanged?: () => void;
}

type LegalSubTab =
  | 'overview'
  | 'register'
  | 'audits'
  | 'documents'
  | 'jurisdictions'
  | 'proposal'
  | 'report';

const RISK_STYLE: Record<RiskLevel, string> = {
  critical: 'bg-[#FDE8E4] text-[#9F2A1A] dark:bg-[#43201B] dark:text-[#FCA99C]',
  high: 'bg-[#FDF0DF] text-[#9A5311] dark:bg-[#3B2A15] dark:text-[#F8C280]',
  medium: 'bg-[#F6F1DC] text-[#78610E] dark:bg-[#352F17] dark:text-[#EAD380]',
  low: 'bg-[#E5F2EA] text-[#22613D] dark:bg-[#193324] dark:text-[#8CD4A9]',
  unknown: 'bg-[#ECE7E0] text-[#5C544B] dark:bg-[#2C2722] dark:text-[#C5BBB0]',
};

const DOC_STATUS_STYLE: Record<LegalDocStatus, string> = {
  missing: 'bg-[#FDE8E4] text-[#9F2A1A] dark:bg-[#43201B] dark:text-[#FCA99C]',
  draft: 'bg-[#FDF0DF] text-[#9A5311] dark:bg-[#3B2A15] dark:text-[#F8C280]',
  review: 'bg-[#F6F1DC] text-[#78610E] dark:bg-[#352F17] dark:text-[#EAD380]',
  approved: 'bg-[#E5EFFA] text-[#1E4F82] dark:bg-[#182B3E] dark:text-[#8EC2F7]',
  published: 'bg-[#E5F2EA] text-[#22613D] dark:bg-[#193324] dark:text-[#8CD4A9]',
};

const SAMPLE_PROPOSAL =
  'Allow users to upload copyrighted books and publish the generated audiobook for everyone in the Audiory Community.';

export const LegalComplianceTab: React.FC<LegalComplianceTabProps> = ({
  actorUid,
  actorEmail,
  onAuditChanged,
}) => {
  const [subTab, setSubTab] = useState<LegalSubTab>('overview');
  const [bundle, setBundle] = useState<LegalGovernanceBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Register filters & active issue modal
  const [searchQuery, setSearchQuery] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | LegalIssueCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ComplianceStatus>('all');
  const [jurisdictionFilter, setJurisdictionFilter] = useState<'all' | JurisdictionCode | 'GLOBAL'>('all');
  const [selectedIssue, setSelectedIssue] = useState<MergedLegalIssue | null>(null);

  // Edit drafts for modal
  const [editStatus, setEditStatus] = useState<ComplianceStatus>('risk_identified');
  const [editDecision, setEditDecision] = useState<LegalDecision>('KEEP_WITH_SAFEGUARDS');
  const [editLawyerReq, setEditLawyerReq] = useState(true);
  const [editLawyerStatus, setEditLawyerStatus] = useState<LawyerReviewStatus>('pending');
  const [editOwner, setEditOwner] = useState('');
  const [editReviewDate, setEditReviewDate] = useState('');
  const [editChecklist, setEditChecklist] = useState<string[]>([]);
  const [editNotes, setEditNotes] = useState('');

  // Documents filter & inline edit
  const [docCategoryFilter, setDocCategoryFilter] = useState<'all' | MergedLegalDocument['category']>('all');
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docStatusDraft, setDocStatusDraft] = useState<LegalDocStatus>('missing');
  const [docUrlDraft, setDocUrlDraft] = useState('');
  const [docOwnerDraft, setDocOwnerDraft] = useState('');
  const [docNotesDraft, setDocNotesDraft] = useState('');

  // Proposal Check
  const [proposalText, setProposalText] = useState('');
  const [proposalJurisdiction, setProposalJurisdiction] = useState<JurisdictionCode | 'GLOBAL'>('NG');
  const [proposalLoading, setProposalLoading] = useState(false);
  const [proposalResult, setProposalResult] = useState<ProposalAssessmentResult | null>(null);

  // Report copy
  const [copiedReport, setCopiedReport] = useState(false);
  const [expandedJurisdiction, setExpandedJurisdiction] = useState<JurisdictionCode | null>('NG');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await loadLegalGovernanceBundle();
      setBundle(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load legal compliance data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openIssueModal = (issue: MergedLegalIssue) => {
    setSelectedIssue(issue);
    setEditStatus(issue.complianceStatus);
    setEditDecision(issue.decision);
    setEditLawyerReq(issue.lawyerReviewRequired);
    setEditLawyerStatus(issue.lawyerReviewStatus);
    setEditOwner(issue.assignedOwner);
    setEditReviewDate(issue.reviewDate);
    setEditChecklist([...issue.checklistDoneIds]);
    setEditNotes(issue.resolutionNotes);
  };

  const handleSaveIssue = async () => {
    if (!selectedIssue) return;
    setBusyKey(selectedIssue.id);
    setError('');
    setNotice('');
    try {
      await saveLegalIssueOverride({
        actorUid,
        actorEmail,
        override: {
          issueId: selectedIssue.id,
          complianceStatus: editStatus,
          decision: editDecision,
          lawyerReviewRequired: editLawyerReq,
          lawyerReviewStatus: editLawyerStatus,
          assignedOwner: editOwner,
          reviewDate: editReviewDate,
          checklistDoneIds: editChecklist,
          resolutionNotes: editNotes,
        },
      });
      await loadData();
      onAuditChanged?.();
      setSelectedIssue(null);
      setNotice(`Saved governance update for "${selectedIssue.featureName}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save issue update.');
    } finally {
      setBusyKey(null);
    }
  };

  const beginEditDoc = (docItem: MergedLegalDocument) => {
    setEditingDocId(docItem.id);
    setDocStatusDraft(docItem.status);
    setDocUrlDraft(docItem.draftUrl);
    setDocOwnerDraft(docItem.owner);
    setDocNotesDraft(docItem.notes);
  };

  const handleSaveDoc = async (docItem: MergedLegalDocument) => {
    setBusyKey(docItem.id);
    setError('');
    setNotice('');
    try {
      await saveLegalDocumentOverride({
        actorUid,
        actorEmail,
        override: {
          docId: docItem.id,
          status: docStatusDraft,
          draftUrl: docUrlDraft,
          owner: docOwnerDraft,
          lastReviewedDate: new Date().toISOString().slice(0, 10),
          notes: docNotesDraft,
        },
      });
      await loadData();
      onAuditChanged?.();
      setEditingDocId(null);
      setNotice(`Updated status for "${docItem.title}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update document status.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleJurisdiction = async (
    code: JurisdictionCode,
    currentActive: boolean,
    notes: string,
    reviewDate: string,
  ) => {
    if (code === 'NG' && currentActive) {
      setError('Nigeria is Audiory’s primary operating market and stays active.');
      return;
    }
    setBusyKey(`jur-${code}`);
    setError('');
    setNotice('');
    try {
      await saveJurisdictionOverride({
        actorUid,
        actorEmail,
        code,
        active: !currentActive,
        notes,
        reviewDate: reviewDate || new Date().toISOString().slice(0, 10),
      });
      await loadData();
      onAuditChanged?.();
      setNotice(`${!currentActive ? 'Activated' : 'Deactivated'} ${code} expansion checklist.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update jurisdiction toggle.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleAssessProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (proposalText.trim().length < 10) {
      setError('Please enter at least 10 characters describing the proposed change.');
      return;
    }
    setProposalLoading(true);
    setError('');
    setNotice('');
    setProposalResult(null);
    try {
      const result = (await assessProposedFeatureLegal({
        proposal: proposalText.trim(),
        jurisdiction: proposalJurisdiction,
      })) as ProposalAssessmentResult;
      setProposalResult(result);
      await saveProposalAssessment({ actorUid, actorEmail, result });
      await loadData();
      onAuditChanged?.();
      setNotice('Proposal assessed and logged to compliance assessment history.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assess proposed feature.');
    } finally {
      setProposalLoading(false);
    }
  };

  const reportSections = useMemo(() => buildFull20SectionReport(), []);

  const handleCopyReportMarkdown = async () => {
    const lines: string[] = [
      '# AUDIORY — LEGAL RISK, REGULATORY COMPLIANCE & PRODUCT SAFETY ASSESSMENT',
      `Audit Date: ${AUDIT_DATE} | Initial Market: Nigeria`,
      '',
      `> ${LEGAL_DISCLAIMER}`,
      '',
    ];
    for (const sec of reportSections) {
      lines.push(`## ${sec.number}. ${sec.title}`);
      for (const p of sec.body) lines.push(p, '');
      if (sec.bullets?.length) {
        for (const b of sec.bullets) lines.push(`- ${b}`);
        lines.push('');
      }
      if (sec.number === 17) {
        lines.push('| Feature | Risk Level | Legal Issue | Recommended Action | Required Change | Lawyer Review |');
        lines.push('| --- | --- | --- | --- | --- | --- |');
        for (const row of ACTION_TABLE) {
          lines.push(
            `| ${row.feature} | ${RISK_LEVEL_LABEL[row.riskLevel]} | ${row.legalIssue} | ${row.recommendedAction} | ${row.requiredChange} | ${row.lawyerReview ? 'Yes' : 'No'} |`,
          );
        }
        lines.push('');
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      setError('Could not copy report to clipboard.');
    }
  };

  const kpis = useMemo(() => {
    const issues = bundle?.issues || [];
    const docs = bundle?.documents || [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const soonIso = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
    return {
      total: issues.length,
      critical: issues.filter((i) => i.riskLevel === 'critical').length,
      high: issues.filter((i) => i.riskLevel === 'high').length,
      medium: issues.filter((i) => i.riskLevel === 'medium').length,
      low: issues.filter((i) => i.riskLevel === 'low').length,
      awaitingLawyer: issues.filter(
        (i) => i.lawyerReviewRequired && i.lawyerReviewStatus !== 'reviewed',
      ).length,
      unresolved: issues.filter(
        (i) => i.complianceStatus !== 'closed' && i.complianceStatus !== 'lawyer_reviewed',
      ).length,
      missingDocs: docs.filter((d) => d.status === 'missing').length,
      upcomingReviews: issues.filter(
        (i) => i.reviewDate && i.reviewDate >= todayIso && i.reviewDate <= soonIso,
      ).length,
    };
  }, [bundle]);

  const filteredIssues = useMemo(() => {
    const list = bundle?.issues || [];
    const q = searchQuery.trim().toLowerCase();
    return list.filter((item) => {
      if (riskFilter !== 'all' && item.riskLevel !== riskFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.complianceStatus !== statusFilter) return false;
      if (jurisdictionFilter !== 'all' && !item.jurisdictions.includes(jurisdictionFilter)) return false;
      if (!q) return true;
      return (
        item.featureName.toLowerCase().includes(q) ||
        item.codeReference.toLowerCase().includes(q) ||
        item.howProblemOccurs.toLowerCase().includes(q) ||
        item.applicableLaws.some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [bundle, searchQuery, riskFilter, categoryFilter, statusFilter, jurisdictionFilter]);

  const filteredDocs = useMemo(() => {
    const list = bundle?.documents || [];
    if (docCategoryFilter === 'all') return list;
    return list.filter((d) => d.category === docCategoryFilter);
  }, [bundle, docCategoryFilter]);

  if (loading && !bundle) {
    return (
      <div className="bg-white dark:bg-[#1E1B18] rounded-3xl p-10 text-center space-y-3">
        <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#DC624C]" />
        <p className="text-sm text-[#6F675E] dark:text-[#A89F95]">
          Loading Legal &amp; Compliance Advisor...
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Persistent Disclaimer Banner */}
      <div className="p-4 rounded-2xl bg-[#FDF5EC] dark:bg-[#2C2119] border border-[#EED7BE] dark:border-[#4B3626] flex items-start gap-3">
        <Scale className="w-5 h-5 text-[#B45E21] dark:text-[#F4B27D] shrink-0 mt-0.5" />
        <div className="space-y-0.5 text-xs leading-relaxed text-[#5F3C1E] dark:text-[#E9D1BC]">
          <p className="font-semibold">
            Internal Product Governance Tool — Not Legal Advice (Verified {AUDIT_DATE})
          </p>
          <p>{LEGAL_DISCLAIMER}</p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(
          [
            { id: 'overview', label: 'Overview', icon: ShieldAlert },
            { id: 'register', label: `Risk Register (${kpis.total})`, icon: AlertTriangle },
            { id: 'audits', label: 'Audiobook & Community', icon: BookOpen },
            { id: 'documents', label: `Documents (${bundle?.documents.length ?? 18})`, icon: FileCheck2 },
            { id: 'jurisdictions', label: 'Jurisdictions (6)', icon: Globe2 },
            { id: 'proposal', label: 'Proposal Check', icon: Sparkles },
            { id: 'report', label: 'Full Report (20)', icon: FileText },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubTab(item.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                active
                  ? 'bg-[#1E1B18] text-white dark:bg-[#F5F0EA] dark:text-[#1E1B18]'
                  : 'bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] hover:text-[#1E1B18] dark:hover:text-[#F5F0EA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FBE9E5] dark:bg-[#3A221E] text-[#9A3323] dark:text-[#F7A394] text-xs font-medium">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#E5F2EA] dark:bg-[#193324] text-[#22613D] dark:text-[#8CD4A9] text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* ---------------- OVERVIEW ---------------- */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Total Risks Tracked', value: kpis.total, tone: 'text-[#1E1B18] dark:text-[#F5F0EA]' },
              { label: 'Critical Exposure', value: kpis.critical, tone: 'text-[#9F2A1A] dark:text-[#FCA99C]' },
              { label: 'High Exposure', value: kpis.high, tone: 'text-[#9A5311] dark:text-[#F8C280]' },
              { label: 'Medium / Low', value: `${kpis.medium} / ${kpis.low}`, tone: 'text-[#5C544B] dark:text-[#C5BBB0]' },
              { label: 'Awaiting Lawyer Review', value: kpis.awaitingLawyer, tone: 'text-[#DC624C]' },
              { label: 'Unresolved Items', value: kpis.unresolved, tone: 'text-[#1E1B18] dark:text-[#F5F0EA]' },
              { label: 'Missing Legal Docs', value: `${kpis.missingDocs} / ${bundle?.documents.length ?? 18}`, tone: 'text-[#9F2A1A] dark:text-[#FCA99C]' },
              { label: 'Reviews Due (30 days)', value: kpis.upcomingReviews, tone: 'text-[#9A5311] dark:text-[#F8C280]' },
            ].map((card) => (
              <div
                key={card.label}
                className="bg-white dark:bg-[#1E1B18] rounded-2xl p-4 shadow-[0_6px_20px_-14px_rgba(30,27,24,0.12)]"
              >
                <p className="text-[11px] font-medium text-[#6F675E] dark:text-[#A89F95]">
                  {card.label}
                </p>
                <p className={`font-display text-2xl font-semibold mt-1 tabular-nums ${card.tone}`}>
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold">Critical &amp; Immediate Priorities</h2>
              <button
                onClick={() => {
                  setRiskFilter('critical');
                  setSubTab('register');
                }}
                className="text-xs font-semibold text-[#DC624C] hover:underline cursor-pointer"
              >
                Open in Risk Register
              </button>
            </div>
            <div className="space-y-2.5">
              {(bundle?.issues || [])
                .filter((i) => i.riskLevel === 'critical' || i.riskLevel === 'high')
                .slice(0, 6)
                .map((issue) => (
                  <button
                    key={issue.id}
                    onClick={() => openIssueModal(issue)}
                    className="w-full text-left p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] hover:bg-[#F3ECE3] dark:hover:bg-[#302922] transition-colors flex flex-wrap items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${RISK_STYLE[issue.riskLevel]}`}>
                          {RISK_LEVEL_LABEL[issue.riskLevel]}
                        </span>
                        <span className="text-[11px] font-mono text-[#6F675E] dark:text-[#A89F95]">
                          {DECISION_LABEL[issue.decision]}
                        </span>
                      </div>
                      <p className="text-sm font-semibold">{issue.featureName}</p>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95] line-clamp-2">
                        {issue.recommendedSolution}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-[#8E857B] shrink-0">
                      Review: {issue.reviewDate || 'TBD'}
                    </span>
                  </button>
                ))}
            </div>
          </section>

          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold">
              Verified Legal &amp; Regulatory Sources ({LEGAL_SOURCES.length})
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {LEGAL_SOURCES.map((src) => (
                <div
                  key={src.id}
                  className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold">{src.lawName}</p>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] shrink-0">
                      {CONFIDENCE_LABEL[src.confidence]}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#DC624C] font-medium">{src.provision}</p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] leading-relaxed">
                    {src.summary}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                    <span className="font-mono text-[#8E857B]">
                      {src.jurisdiction} · Verified {src.dateVerified}
                    </span>
                    <a
                      href={src.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[#DC624C] font-semibold hover:underline"
                    >
                      Source <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ---------------- RISK REGISTER ---------------- */}
      {subTab === 'register' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold">Feature-by-Feature Legal Risk Register</h2>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                Click any item to review statutes, update compliance status, track lawyer sign-off, and check off safeguards.
              </p>
            </div>
            <span className="text-xs font-mono text-[#8E857B]">
              Showing {filteredIssues.length} of {bundle?.issues.length ?? 0}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-3.5 h-3.5 text-[#8E857B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search feature, file path, or law..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs focus:outline-none focus:border-[#DC624C]"
              />
            </div>
            <select
              value={riskFilter}
              onChange={(e) => setRiskFilter(e.target.value as 'all' | RiskLevel)}
              className="px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
            >
              <option value="all">All risks</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | LegalIssueCategory)}
              className="px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
            >
              <option value="all">All categories</option>
              {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ComplianceStatus)}
              className="px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
            >
              <option value="all">All statuses</option>
              {Object.entries(COMPLIANCE_STATUS_LABEL).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', 'NG', 'GLOBAL', 'GB', 'US', 'EU'] as const).map((code) => (
              <button
                key={code}
                onClick={() => setJurisdictionFilter(code)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  jurisdictionFilter === code
                    ? 'bg-[#DC624C] text-white'
                    : 'bg-[#FAF6F1] dark:bg-[#26211C] text-[#6F675E] dark:text-[#A89F95]'
                }`}
              >
                {code === 'all' ? 'All jurisdictions' : code}
              </button>
            ))}
          </div>

          <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
            {filteredIssues.map((issue) => {
              const doneCount = issue.checklistDoneIds.length;
              const totalCount = issue.checklist.length;
              return (
                <div
                  key={issue.id}
                  onClick={() => openIssueModal(issue)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') openIssueModal(issue);
                  }}
                  className="py-4 px-2 rounded-xl hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${RISK_STYLE[issue.riskLevel]}`}>
                        {RISK_LEVEL_LABEL[issue.riskLevel]}
                      </span>
                      <span className="text-[11px] font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">
                        {DECISION_LABEL[issue.decision]}
                      </span>
                      <span className="text-[11px] text-[#8E857B]">
                        {CATEGORY_LABEL[issue.category]}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-[#6F675E] dark:text-[#A89F95]">
                      {COMPLIANCE_STATUS_LABEL[issue.complianceStatus]}
                    </span>
                  </div>
                  <p className="text-sm font-semibold">{issue.featureName}</p>
                  <p className="text-xs text-[#6F675E] dark:text-[#A89F95] line-clamp-2">
                    {issue.howProblemOccurs}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[#8E857B]">
                    <span>Code: {issue.codeReference}</span>
                    <span>Checklist: {doneCount}/{totalCount}</span>
                    <span>
                      Lawyer: {issue.lawyerReviewRequired ? issue.lawyerReviewStatus : 'Not required'}
                    </span>
                    <span>Owner: {issue.assignedOwner}</span>
                  </div>
                </div>
              );
            })}
            {filteredIssues.length === 0 && (
              <p className="py-8 text-center text-xs text-[#8E857B]">
                No risk records match the current filters.
              </p>
            )}
          </div>
        </section>
      )}

      {/* ---------------- AUDIOBOOK, COMMUNITY & AI AUDITS ---------------- */}
      {subTab === 'audits' && (
        <div className="space-y-5">
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
            <div>
              <h2 className="font-display text-xl font-semibold">
                Special Audit: Book Upload &amp; AI Audiobook System (10 Questions)
              </h2>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                Practical assessment grounded in Nigerian Copyright Act 2022 (ss. 20, 26, 54–55) and Audiory’s actual extraction/TTS code.
              </p>
            </div>
            <div className="space-y-3">
              {AUDIOBOOK_10_QUESTION_AUDIT.map((q) => (
                <div key={q.number} className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {q.number}. {q.question}
                    </p>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-lg bg-white dark:bg-[#1E1B18] text-[#6F675E] dark:text-[#A89F95] shrink-0">
                      {CONFIDENCE_LABEL[q.confidence]}
                    </span>
                  </div>
                  <p className="text-xs text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">
                    {q.assessment}
                  </p>
                  <p className="text-xs font-medium text-[#9A3323] dark:text-[#F7A394]">
                    Recommendation: {q.recommendation}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold">
              Special Audit: AI Providers &amp; Third-Party Services
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-[#EFE7DC] dark:border-[#2A2520] text-[#6F675E] dark:text-[#A89F95]">
                    <th className="py-2.5 pr-4 font-semibold">Provider</th>
                    <th className="py-2.5 pr-4 font-semibold">Risk</th>
                    <th className="py-2.5 pr-4 font-semibold">Data Sent &amp; Tier Rules</th>
                    <th className="py-2.5 font-semibold">Required Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                  {THIRD_PARTY_PROVIDERS_AUDIT.map((prov) => (
                    <tr key={prov.id} className="align-top">
                      <td className="py-3 pr-4 min-w-[180px]">
                        <p className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">{prov.provider}</p>
                        <p className="text-[11px] text-[#8E857B] mt-0.5">{prov.location}</p>
                        <a
                          href={prov.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] text-[#DC624C] hover:underline mt-1"
                        >
                          Terms <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </td>
                      <td className="py-3 pr-4">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${RISK_STYLE[prov.keyLegalRisk]}`}>
                          {RISK_LEVEL_LABEL[prov.keyLegalRisk]}
                        </span>
                      </td>
                      <td className="py-3 pr-4 max-w-md space-y-1">
                        <p className="text-[#1E1B18] dark:text-[#F5F0EA]">{prov.dataSent}</p>
                        <p className="text-[#6F675E] dark:text-[#A89F95] leading-relaxed">{prov.tierDifferenceNote}</p>
                      </td>
                      <td className="py-3 max-w-xs text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">
                        {prov.requiredAction}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ---------------- 18 LEGAL DOCUMENTS CHECKLIST ---------------- */}
      {subTab === 'documents' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-semibold">Required Legal Documents Checklist (18)</h2>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                Every document requires review by a qualified Nigerian lawyer before publication.
              </p>
            </div>
            <select
              value={docCategoryFilter}
              onChange={(e) => setDocCategoryFilter(e.target.value as 'all' | MergedLegalDocument['category'])}
              className="px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
            >
              <option value="all">All categories</option>
              <option value="core">Core</option>
              <option value="privacy_data">Privacy &amp; Data</option>
              <option value="copyright_ip">Copyright &amp; IP</option>
              <option value="community">Community</option>
              <option value="commercial">Commercial / Billing</option>
              <option value="internal">Internal Governance</option>
            </select>
          </div>

          <div className="space-y-3">
            {filteredDocs.map((docItem) => {
              const isEditing = editingDocId === docItem.id;
              return (
                <div
                  key={docItem.id}
                  className="p-4 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold">{docItem.title}</h3>
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${DOC_STATUS_STYLE[docItem.status]}`}>
                          {DOC_STATUS_LABEL[docItem.status]}
                        </span>
                      </div>
                      <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                        {docItem.applicability} · Owner: {docItem.owner}
                        {docItem.lastReviewedDate ? ` · Updated ${docItem.lastReviewedDate}` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => (isEditing ? setEditingDocId(null) : beginEditDoc(docItem))}
                      className="text-xs font-semibold text-[#DC624C] hover:underline cursor-pointer"
                    >
                      {isEditing ? 'Cancel' : 'Update status'}
                    </button>
                  </div>

                  <p className="text-xs text-[#8C5B2D] dark:text-[#F0C08B] font-medium">
                    Audiory note: {docItem.audiorySpecificNote}
                  </p>

                  <ul className="grid grid-cols-1 md:grid-cols-2 gap-1 text-xs text-[#4A433C] dark:text-[#D5CCC2] list-disc pl-4">
                    {docItem.requiredContents.map((clause, i) => (
                      <li key={i}>{clause}</li>
                    ))}
                  </ul>

                  {isEditing && (
                    <div className="pt-3 border-t border-[#E7DFD5] dark:border-[#342E28] grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        value={docStatusDraft}
                        onChange={(e) => setDocStatusDraft(e.target.value as LegalDocStatus)}
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
                      >
                        {Object.entries(DOC_STATUS_LABEL).map(([k, v]) => (
                          <option key={k} value={k}>{v}</option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={docOwnerDraft}
                        onChange={(e) => setDocOwnerDraft(e.target.value)}
                        placeholder="Owner / lawyer name"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
                      />
                      <input
                        type="url"
                        value={docUrlDraft}
                        onChange={(e) => setDocUrlDraft(e.target.value)}
                        placeholder="Draft or published URL (optional)"
                        className="px-3 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
                      />
                      <textarea
                        rows={2}
                        value={docNotesDraft}
                        onChange={(e) => setDocNotesDraft(e.target.value)}
                        placeholder="Review notes or pending lawyer questions..."
                        className="sm:col-span-2 px-3 py-2 rounded-xl bg-white dark:bg-[#1E1B18] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
                      />
                      <button
                        onClick={() => handleSaveDoc(docItem)}
                        disabled={busyKey === docItem.id}
                        className="px-4 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {busyKey === docItem.id ? 'Saving...' : 'Save document status'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* ---------------- JURISDICTIONS MATRIX ---------------- */}
      {subTab === 'jurisdictions' && (
        <section className="space-y-3">
          {(bundle?.jurisdictions || []).map((jur) => {
            const expanded = expandedJurisdiction === jur.code;
            return (
              <div key={jur.code} className="bg-white dark:bg-[#1E1B18] rounded-3xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    onClick={() => setExpandedJurisdiction(expanded ? null : jur.code)}
                    className="text-left flex-1 min-w-[200px] cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs px-2 py-0.5 rounded-lg bg-[#FAF6F1] dark:bg-[#26211C] font-semibold">
                        {jur.code}
                      </span>
                      <h3 className="font-display text-lg font-semibold">{jur.name}</h3>
                      <span
                        className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-lg ${
                          jur.active
                            ? 'bg-[#E5F2EA] text-[#22613D] dark:bg-[#193324] dark:text-[#8CD4A9]'
                            : 'bg-[#ECE7E0] text-[#5C544B] dark:bg-[#2C2722] dark:text-[#C5BBB0]'
                        }`}
                      >
                        {jur.active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1">
                      Regulators: {jur.regulator} · Trigger: {jur.activationTrigger}
                    </p>
                  </button>
                  <button
                    onClick={() =>
                      handleToggleJurisdiction(jur.code, jur.active, jur.notes, jur.reviewDate)
                    }
                    disabled={busyKey === `jur-${jur.code}` || jur.code === 'NG'}
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#E7DFD5] dark:border-[#342E28] hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer disabled:opacity-50"
                  >
                    {jur.code === 'NG'
                      ? 'Primary Market'
                      : jur.active
                      ? 'Deactivate'
                      : 'Activate Module'}
                  </button>
                </div>

                {expanded && (
                  <div className="pt-3 border-t border-[#EFE7DC] dark:border-[#2A2520] space-y-3">
                    <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                      Key laws: <span className="text-[#1E1B18] dark:text-[#F5F0EA]">{jur.primaryLaws.join(' · ')}</span>
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {jur.areas.map((a) => (
                        <div key={a.area} className="p-3 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs space-y-0.5">
                          <p className="font-semibold text-[#1E1B18] dark:text-[#F5F0EA]">{a.area}</p>
                          <p className="text-[#6F675E] dark:text-[#A89F95] leading-relaxed">{a.summary}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* ---------------- AUTOMATED PROPOSAL CHECK ---------------- */}
      {subTab === 'proposal' && (
        <div className="space-y-5">
          <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-semibold">
                  Automated Product Change Warning
                </h2>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                  Describe any proposed Audiory feature or monetization change before building it. Screened live via Gemini on the server.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setProposalText(SAMPLE_PROPOSAL)}
                className="text-xs font-semibold text-[#DC624C] hover:underline cursor-pointer"
              >
                Load sample risky proposal
              </button>
            </div>

            <form onSubmit={handleAssessProposal} className="space-y-3">
              <textarea
                rows={3}
                value={proposalText}
                onChange={(e) => setProposalText(e.target.value)}
                maxLength={2000}
                placeholder="e.g., Allow users to share generated AI audiobooks publicly in the Community feed..."
                className="w-full rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] p-3.5 text-sm focus:outline-none focus:border-[#DC624C]"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="text-xs font-medium text-[#6F675E] dark:text-[#A89F95]">
                    Jurisdiction:
                  </label>
                  <select
                    value={proposalJurisdiction}
                    onChange={(e) =>
                      setProposalJurisdiction(e.target.value as JurisdictionCode | 'GLOBAL')
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] text-xs"
                  >
                    <option value="NG">Nigeria (NG)</option>
                    <option value="GLOBAL">Global</option>
                    <option value="GB">United Kingdom (GB)</option>
                    <option value="US">United States (US)</option>
                    <option value="EU">European Union (EU)</option>
                    <option value="GH">Ghana (GH)</option>
                    <option value="ZA">South Africa (ZA)</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={proposalLoading}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {proposalLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Assessing...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" /> Run legal-risk check
                    </>
                  )}
                </button>
              </div>
            </form>

            {proposalResult && (
              <div className="p-5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28] space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold uppercase ${RISK_STYLE[proposalResult.riskLevel]}`}>
                    {RISK_LEVEL_LABEL[proposalResult.riskLevel]} Risk
                  </span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#1E1B18] text-white dark:bg-[#F5F0EA] dark:text-[#1E1B18] text-[11px] font-semibold">
                    {DECISION_LABEL[proposalResult.decision]}
                  </span>
                  {proposalResult.lawyerReviewRequired && (
                    <span className="text-[11px] font-semibold text-[#9F2A1A] dark:text-[#FCA99C]">
                      Lawyer Review Required
                    </span>
                  )}
                </div>
                <p className="text-sm font-medium leading-relaxed">{proposalResult.summary}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <p className="font-semibold mb-1">Copyright / IP Analysis</p>
                    <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{proposalResult.copyrightAnalysis}</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Privacy &amp; Data Protection</p>
                    <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{proposalResult.privacyAnalysis}</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Consumer &amp; Platform Risks</p>
                    <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{proposalResult.consumerAndPlatformRisks}</p>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Potential Complainants</p>
                    <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{proposalResult.potentialComplainant}</p>
                  </div>
                </div>
                {proposalResult.affectedLaws.length > 0 && (
                  <p className="text-xs">
                    <span className="font-semibold">Affected laws: </span>
                    {proposalResult.affectedLaws.join(' · ')}
                  </p>
                )}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="font-semibold mb-1">Required Permissions / Licenses</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#4A433C] dark:text-[#D5CCC2]">
                      {proposalResult.requiredPermissionsOrLicenses.map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Safer Alternatives</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#4A433C] dark:text-[#D5CCC2]">
                      {proposalResult.saferAlternatives.map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  </div>
                  <div>
                    <p className="font-semibold mb-1">Restrictions &amp; Checklist</p>
                    <ul className="list-disc pl-4 space-y-0.5 text-[#4A433C] dark:text-[#D5CCC2]">
                      {proposalResult.implementationChecklist.map((x, i) => <li key={i}>{x}</li>)}
                    </ul>
                  </div>
                </div>
                <p className="text-[11px] italic text-[#8E857B]">{proposalResult.disclaimer}</p>
              </div>
            )}
          </section>

          {(bundle?.assessments.length || 0) > 0 && (
            <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-3">
              <h3 className="font-display text-lg font-semibold">Saved Proposal Assessments</h3>
              <div className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                {bundle!.assessments.map((a) => (
                  <div key={a.id} className="py-3 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${RISK_STYLE[a.riskLevel]}`}>
                          {RISK_LEVEL_LABEL[a.riskLevel]}
                        </span>
                        <span className="font-semibold">{DECISION_LABEL[a.decision]}</span>
                        <span className="font-mono text-[#8E857B]">{a.targetJurisdiction}</span>
                      </div>
                      <span className="font-mono text-[#8E857B]">
                        {new Date(a.createdAtMs).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="font-medium text-[#1E1B18] dark:text-[#F5F0EA]">{a.proposalText}</p>
                    <p className="text-[#6F675E] dark:text-[#A89F95]">{a.summary}</p>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* ---------------- FULL 20-SECTION REPORT ---------------- */}
      {subTab === 'report' && (
        <section className="bg-white dark:bg-[#1E1B18] rounded-3xl p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFE7DC] dark:border-[#2A2520] pb-4">
            <div>
              <h2 className="font-display text-2xl font-semibold">
                AUDIORY — LEGAL RISK, REGULATORY COMPLIANCE &amp; PRODUCT SAFETY ASSESSMENT
              </h2>
              <p className="text-xs text-[#6F675E] dark:text-[#A89F95] mt-1">
                Audit Date: {AUDIT_DATE} · Primary Market: Nigeria · 20 Structured Sections
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handleCopyReportMarkdown}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs font-semibold cursor-pointer"
              >
                {copiedReport ? <Check className="w-3.5 h-3.5 text-[#22613D]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedReport ? 'Copied' : 'Copy Markdown'}
              </button>
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E1B18] text-white dark:bg-[#F5F0EA] dark:text-[#1E1B18] text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print / PDF
              </button>
            </div>
          </div>

          <div className="space-y-6">
            {reportSections.map((sec) => (
              <div key={sec.number} className="space-y-2">
                <h3 className="font-display text-lg font-semibold">
                  {sec.number}. {sec.title}
                </h3>
                {sec.body.map((para, i) => (
                  <p key={i} className="text-xs sm:text-sm text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">
                    {para}
                  </p>
                ))}
                {sec.bullets && (
                  <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-[#4A433C] dark:text-[#D5CCC2]">
                    {sec.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}
                {sec.number === 17 && (
                  <div className="overflow-x-auto pt-2">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#E7DFD5] dark:border-[#342E28] text-[#6F675E] dark:text-[#A89F95]">
                          <th className="py-2 pr-3 font-semibold">Feature</th>
                          <th className="py-2 pr-3 font-semibold">Risk</th>
                          <th className="py-2 pr-3 font-semibold">Legal Issue</th>
                          <th className="py-2 pr-3 font-semibold">Action</th>
                          <th className="py-2 pr-3 font-semibold">Required Change</th>
                          <th className="py-2 font-semibold">Lawyer?</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EFE7DC] dark:divide-[#2A2520]">
                        {ACTION_TABLE.map((row, idx) => (
                          <tr key={idx} className="align-top">
                            <td className="py-2.5 pr-3 font-medium">{row.feature}</td>
                            <td className="py-2.5 pr-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${RISK_STYLE[row.riskLevel]}`}>
                                {RISK_LEVEL_LABEL[row.riskLevel]}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">{row.legalIssue}</td>
                            <td className="py-2.5 pr-3 font-mono text-[11px]">{row.recommendedAction}</td>
                            <td className="py-2.5 pr-3">{row.requiredChange}</td>
                            <td className="py-2.5 font-semibold">{row.lawyerReview ? 'Yes' : 'No'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 border-t border-[#EFE7DC] dark:border-[#2A2520]">
            <div className="p-4 rounded-2xl bg-[#E5F2EA]/60 dark:bg-[#193324]/60 text-xs space-y-1">
              <p className="font-semibold text-[#22613D] dark:text-[#8CD4A9]">List A — Proceed ({CONCLUDING_LISTS.listA.length})</p>
              <p className="text-[#4A433C] dark:text-[#D5CCC2]">Proceed with ordinary safeguards and disclosures.</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#FDF0DF]/70 dark:bg-[#3B2A15]/70 text-xs space-y-1">
              <p className="font-semibold text-[#9A5311] dark:text-[#F8C280]">List B — Modify ({CONCLUDING_LISTS.listB.length})</p>
              <p className="text-[#4A433C] dark:text-[#D5CCC2]">Modify or restrict before broad public launch.</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#FDE8E4]/70 dark:bg-[#43201B]/70 text-xs space-y-1">
              <p className="font-semibold text-[#9F2A1A] dark:text-[#FCA99C]">List C — Hold ({CONCLUDING_LISTS.listC.length})</p>
              <p className="text-[#4A433C] dark:text-[#D5CCC2]">Hold until legal advice, license, or readiness.</p>
            </div>
          </div>
        </section>
      )}

      {/* ---------------- ISSUE DETAIL MODAL ---------------- */}
      {selectedIssue && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E1B18] rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold uppercase ${RISK_STYLE[selectedIssue.riskLevel]}`}>
                    {RISK_LEVEL_LABEL[selectedIssue.riskLevel]}
                  </span>
                  <span className="text-[11px] font-mono text-[#8E857B]">
                    {selectedIssue.codeReference}
                  </span>
                </div>
                <h3 className="font-display text-xl font-semibold">{selectedIssue.featureName}</h3>
                <p className="text-xs text-[#6F675E] dark:text-[#A89F95]">
                  {CATEGORY_LABEL[selectedIssue.category]} · Status: {selectedIssue.implementationStatus} · Confidence: {CONFIDENCE_LABEL[selectedIssue.confidence]}
                </p>
              </div>
              <button
                onClick={() => setSelectedIssue(null)}
                aria-label="Close issue detail"
                className="p-2 rounded-full hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-1">
                <p className="font-semibold">How the problem could occur</p>
                <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{selectedIssue.howProblemOccurs}</p>
              </div>
              <div className="p-3.5 rounded-2xl bg-[#FAF6F1] dark:bg-[#26211C] space-y-1">
                <p className="font-semibold">Potential complainant &amp; consequences</p>
                <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">
                  <strong>Complainant:</strong> {selectedIssue.potentialComplainant}
                </p>
                <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">
                  <strong>Consequences:</strong> {selectedIssue.possibleConsequences}
                </p>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <p className="font-semibold">Recommended Solution</p>
              <p className="text-[#4A433C] dark:text-[#D5CCC2] leading-relaxed">{selectedIssue.recommendedSolution}</p>
              <p className="text-[#6F675E] dark:text-[#A89F95]">
                <strong>Applicable Laws:</strong> {selectedIssue.applicableLaws.join(' · ')}
              </p>
              <p className="text-[#6F675E] dark:text-[#A89F95]">
                <strong>Policy / Agreement Needed:</strong> {selectedIssue.requiredPolicyOrAgreement}
              </p>
            </div>

            {/* Interactive Checklist */}
            <div className="space-y-2">
              <p className="text-xs font-semibold">Implementation Checklist</p>
              <div className="space-y-1.5">
                {selectedIssue.checklist.map((chk) => {
                  const checked = editChecklist.includes(chk.id);
                  return (
                    <label
                      key={chk.id}
                      className="flex items-start gap-2.5 p-2.5 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setEditChecklist((prev) =>
                            checked ? prev.filter((id) => id !== chk.id) : [...prev, chk.id],
                          )
                        }
                        className="mt-0.5 accent-[#DC624C]"
                      />
                      <span className={checked ? 'line-through text-[#8E857B]' : ''}>
                        {chk.label}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Workflow Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#EFE7DC] dark:border-[#2A2520] text-xs">
              <label className="space-y-1">
                <span className="font-semibold">Compliance Status</span>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as ComplianceStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                >
                  {Object.entries(COMPLIANCE_STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Product Decision</span>
                <select
                  value={editDecision}
                  onChange={(e) => setEditDecision(e.target.value as LegalDecision)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                >
                  {Object.entries(DECISION_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Assigned Owner</span>
                <input
                  type="text"
                  value={editOwner}
                  onChange={(e) => setEditOwner(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Next Review Date</span>
                <input
                  type="date"
                  value={editReviewDate}
                  onChange={(e) => setEditReviewDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold">Lawyer Review Status</span>
                <select
                  value={editLawyerStatus}
                  onChange={(e) => setEditLawyerStatus(e.target.value as LawyerReviewStatus)}
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                >
                  <option value="pending">Pending lawyer review</option>
                  <option value="scheduled">Scheduled with counsel</option>
                  <option value="reviewed">Reviewed by lawyer</option>
                  <option value="not_required">Not required</option>
                </select>
              </label>
              <label className="flex items-center gap-2 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editLawyerReq}
                  onChange={(e) => setEditLawyerReq(e.target.checked)}
                  className="accent-[#DC624C]"
                />
                <span className="font-semibold">Requires qualified lawyer review</span>
              </label>
              <label className="sm:col-span-2 space-y-1">
                <span className="font-semibold">Resolution / Counsel Notes</span>
                <textarea
                  rows={3}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Record decisions, counsel references, or implemented mitigations..."
                  className="w-full px-3 py-2 rounded-xl bg-[#FAF6F1] dark:bg-[#26211C] border border-[#E7DFD5] dark:border-[#342E28]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setSelectedIssue(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold hover:bg-[#FAF6F1] dark:hover:bg-[#26211C] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveIssue}
                disabled={busyKey === selectedIssue.id}
                className="px-5 py-2 rounded-xl bg-[#DC624C] hover:bg-[#C8503B] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {busyKey === selectedIssue.id ? 'Saving...' : 'Save legal review'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
