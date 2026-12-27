import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from './firebase';
import { writeAdminAuditLog } from './libraryService';
import {
  FEATURE_RISK_REGISTER,
  JURISDICTION_MODULES,
  REQUIRED_LEGAL_DOCUMENTS,
} from '../data/legalAuditData';
import type {
  JurisdictionCode,
  JurisdictionModule,
  JurisdictionOverride,
  LegalDocumentOverride,
  LegalIssueOverride,
  MergedLegalDocument,
  MergedLegalIssue,
  ProposalAssessmentResult,
  SavedProposalAssessment,
} from '../types/legalCompliance';

export interface LegalGovernanceBundle {
  issues: MergedLegalIssue[];
  documents: MergedLegalDocument[];
  jurisdictions: Array<JurisdictionModule & { active: boolean; notes: string; reviewDate: string }>;
  assessments: SavedProposalAssessment[];
}

export async function loadLegalGovernanceBundle(): Promise<LegalGovernanceBundle> {
  const [issueSnap, docSnap, jurSnap, assessSnap] = await Promise.all([
    getDocs(collection(db, 'legalIssues')).catch(() => null),
    getDocs(collection(db, 'legalDocuments')).catch(() => null),
    getDocs(collection(db, 'legalJurisdictions')).catch(() => null),
    getDocs(
      query(collection(db, 'legalAssessments'), orderBy('createdAt', 'desc'), limit(30)),
    ).catch(() => null),
  ]);

  const issueOverrides = new Map<string, LegalIssueOverride>();
  issueSnap?.forEach((d) => {
    const data = d.data() as Partial<LegalIssueOverride>;
    issueOverrides.set(d.id, {
      issueId: d.id,
      complianceStatus: data.complianceStatus || 'risk_identified',
      decision: data.decision || 'KEEP_WITH_SAFEGUARDS',
      lawyerReviewRequired: Boolean(data.lawyerReviewRequired),
      lawyerReviewStatus: data.lawyerReviewStatus || 'pending',
      assignedOwner: data.assignedOwner || '',
      reviewDate: data.reviewDate || '',
      checklistDoneIds: Array.isArray(data.checklistDoneIds) ? data.checklistDoneIds : [],
      resolutionNotes: data.resolutionNotes || '',
      updatedBy: data.updatedBy || '',
    });
  });

  const docOverrides = new Map<string, LegalDocumentOverride>();
  docSnap?.forEach((d) => {
    const data = d.data() as Partial<LegalDocumentOverride>;
    docOverrides.set(d.id, {
      docId: d.id,
      status: data.status || 'missing',
      draftUrl: data.draftUrl || '',
      owner: data.owner || '',
      lastReviewedDate: data.lastReviewedDate || '',
      notes: data.notes || '',
      updatedBy: data.updatedBy || '',
    });
  });

  const jurOverrides = new Map<string, JurisdictionOverride>();
  jurSnap?.forEach((d) => {
    const data = d.data() as Partial<JurisdictionOverride>;
    jurOverrides.set(d.id, {
      code: d.id as JurisdictionCode,
      active: Boolean(data.active),
      notes: data.notes || '',
      reviewDate: data.reviewDate || '',
      updatedBy: data.updatedBy || '',
    });
  });

  const issues: MergedLegalIssue[] = FEATURE_RISK_REGISTER.map((base) => {
    const ov = issueOverrides.get(base.id);
    return {
      ...base,
      complianceStatus: ov?.complianceStatus ?? base.defaultComplianceStatus,
      decision: ov?.decision ?? base.defaultDecision,
      lawyerReviewRequired: ov?.lawyerReviewRequired ?? base.defaultLawyerReviewRequired,
      lawyerReviewStatus: ov?.lawyerReviewStatus ?? base.defaultLawyerReviewStatus,
      assignedOwner: ov?.assignedOwner ?? base.defaultOwner,
      reviewDate: ov?.reviewDate ?? base.defaultReviewDate,
      checklistDoneIds: ov?.checklistDoneIds ?? [],
      resolutionNotes: ov?.resolutionNotes ?? '',
      updatedBy: ov?.updatedBy,
    };
  });

  const documents: MergedLegalDocument[] = REQUIRED_LEGAL_DOCUMENTS.map((base) => {
    const ov = docOverrides.get(base.id);
    return {
      ...base,
      status: ov?.status ?? base.defaultStatus,
      draftUrl: ov?.draftUrl ?? '',
      owner: ov?.owner ?? 'Founder / Legal Counsel',
      lastReviewedDate: ov?.lastReviewedDate ?? '',
      notes: ov?.notes ?? '',
    };
  });

  const jurisdictions = JURISDICTION_MODULES.map((base) => {
    const ov = jurOverrides.get(base.code);
    return {
      ...base,
      active: ov !== undefined ? ov.active : base.defaultActive,
      notes: ov?.notes ?? '',
      reviewDate: ov?.reviewDate ?? '',
    };
  });

  const assessments: SavedProposalAssessment[] = [];
  assessSnap?.forEach((d) => {
    const data = d.data() as Record<string, unknown>;
    const ts = data.createdAt as { toMillis?: () => number } | undefined;
    assessments.push({
      id: d.id,
      proposalText: String(data.proposalText || ''),
      targetJurisdiction: (data.targetJurisdiction as JurisdictionCode | 'GLOBAL') || 'NG',
      riskLevel: (data.riskLevel as ProposalAssessmentResult['riskLevel']) || 'unknown',
      decision: (data.decision as ProposalAssessmentResult['decision']) || 'PAUSE',
      summary: String(data.summary || ''),
      affectedLaws: Array.isArray(data.affectedLaws) ? data.affectedLaws.map(String) : [],
      copyrightAnalysis: String(data.copyrightAnalysis || ''),
      privacyAnalysis: String(data.privacyAnalysis || ''),
      consumerAndPlatformRisks: String(data.consumerAndPlatformRisks || ''),
      potentialComplainant: String(data.potentialComplainant || ''),
      requiredPermissionsOrLicenses: Array.isArray(data.requiredPermissionsOrLicenses)
        ? data.requiredPermissionsOrLicenses.map(String)
        : [],
      saferAlternatives: Array.isArray(data.saferAlternatives)
        ? data.saferAlternatives.map(String)
        : [],
      restrictions: Array.isArray(data.restrictions) ? data.restrictions.map(String) : [],
      implementationChecklist: Array.isArray(data.implementationChecklist)
        ? data.implementationChecklist.map(String)
        : [],
      lawyerReviewRequired: Boolean(data.lawyerReviewRequired),
      disclaimer: String(data.disclaimer || ''),
      createdBy: String(data.createdBy || ''),
      createdAtMs: ts?.toMillis?.() || Date.now(),
    });
  });

  return { issues, documents, jurisdictions, assessments };
}

export async function saveLegalIssueOverride(params: {
  actorUid: string;
  actorEmail: string;
  override: Omit<LegalIssueOverride, 'updatedBy'>;
}): Promise<void> {
  const { override } = params;
  await setDoc(doc(db, 'legalIssues', override.issueId), {
    issueId: override.issueId,
    complianceStatus: override.complianceStatus,
    decision: override.decision,
    lawyerReviewRequired: override.lawyerReviewRequired,
    lawyerReviewStatus: override.lawyerReviewStatus,
    assignedOwner: override.assignedOwner.slice(0, 120),
    reviewDate: override.reviewDate.slice(0, 40),
    checklistDoneIds: override.checklistDoneIds.slice(0, 40),
    resolutionNotes: override.resolutionNotes.slice(0, 2000),
    updatedBy: params.actorEmail.slice(0, 160),
    updatedAt: serverTimestamp(),
  });
  await writeAdminAuditLog({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'legal_issue_updated',
    targetType: 'legal-issue',
    targetId: override.issueId,
    detail: `Updated legal issue ${override.issueId} -> ${override.complianceStatus} (${override.decision})`,
  });
}

export async function saveLegalDocumentOverride(params: {
  actorUid: string;
  actorEmail: string;
  override: Omit<LegalDocumentOverride, 'updatedBy'>;
}): Promise<void> {
  const { override } = params;
  await setDoc(doc(db, 'legalDocuments', override.docId), {
    docId: override.docId,
    status: override.status,
    draftUrl: override.draftUrl.slice(0, 500),
    owner: override.owner.slice(0, 120),
    lastReviewedDate: override.lastReviewedDate.slice(0, 40),
    notes: override.notes.slice(0, 1500),
    updatedBy: params.actorEmail.slice(0, 160),
    updatedAt: serverTimestamp(),
  });
  await writeAdminAuditLog({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'legal_document_updated',
    targetType: 'legal-doc',
    targetId: override.docId,
    detail: `Updated document ${override.docId} status -> ${override.status}`,
  });
}

export async function saveJurisdictionOverride(params: {
  actorUid: string;
  actorEmail: string;
  code: JurisdictionCode;
  active: boolean;
  notes: string;
  reviewDate: string;
}): Promise<void> {
  await setDoc(doc(db, 'legalJurisdictions', params.code), {
    code: params.code,
    active: params.active,
    notes: params.notes.slice(0, 1200),
    reviewDate: params.reviewDate.slice(0, 40),
    updatedBy: params.actorEmail.slice(0, 160),
    updatedAt: serverTimestamp(),
  });
  await writeAdminAuditLog({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'legal_jurisdiction_updated',
    targetType: 'legal-jurisdiction',
    targetId: params.code,
    detail: `${params.active ? 'Activated' : 'Deactivated'} jurisdiction module ${params.code}`,
  });
}

export async function saveProposalAssessment(params: {
  actorUid: string;
  actorEmail: string;
  result: ProposalAssessmentResult;
}): Promise<SavedProposalAssessment> {
  const r = params.result;
  const payload = {
    proposalText: r.proposalText.slice(0, 2000),
    targetJurisdiction: r.targetJurisdiction,
    riskLevel: r.riskLevel,
    decision: r.decision,
    summary: r.summary.slice(0, 2000),
    affectedLaws: r.affectedLaws.slice(0, 20).map((s) => s.slice(0, 220)),
    copyrightAnalysis: r.copyrightAnalysis.slice(0, 2000),
    privacyAnalysis: r.privacyAnalysis.slice(0, 2000),
    consumerAndPlatformRisks: r.consumerAndPlatformRisks.slice(0, 2000),
    potentialComplainant: r.potentialComplainant.slice(0, 600),
    requiredPermissionsOrLicenses: r.requiredPermissionsOrLicenses.slice(0, 20).map((s) => s.slice(0, 220)),
    saferAlternatives: r.saferAlternatives.slice(0, 20).map((s) => s.slice(0, 240)),
    restrictions: r.restrictions.slice(0, 20).map((s) => s.slice(0, 240)),
    implementationChecklist: r.implementationChecklist.slice(0, 25).map((s) => s.slice(0, 240)),
    lawyerReviewRequired: Boolean(r.lawyerReviewRequired),
    disclaimer: r.disclaimer.slice(0, 600),
    createdBy: params.actorEmail.slice(0, 160),
    createdAt: serverTimestamp(),
  };

  const ref = await addDoc(collection(db, 'legalAssessments'), payload);
  await writeAdminAuditLog({
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    action: 'legal_proposal_assessed',
    targetType: 'legal-assessment',
    targetId: ref.id,
    detail: `Assessed proposed feature (${r.targetJurisdiction}) -> ${r.riskLevel} / ${r.decision}`,
  });

  return {
    ...r,
    id: ref.id,
    createdBy: params.actorEmail,
    createdAtMs: Date.now(),
  };
}
