export type RiskLevel = 'critical' | 'high' | 'medium' | 'low' | 'unknown';

export type ComplianceStatus =
  | 'not_reviewed'
  | 'research_in_progress'
  | 'risk_identified'
  | 'action_required'
  | 'awaiting_legal_advice'
  | 'safeguards_implemented'
  | 'lawyer_reviewed'
  | 'closed'
  | 'reassessment_required';

export type LegalDecision =
  | 'KEEP'
  | 'KEEP_WITH_SAFEGUARDS'
  | 'MODIFY'
  | 'RESTRICT'
  | 'LICENSE'
  | 'PAUSE'
  | 'REMOVE';

export type ImplementationStatus =
  | 'implemented'
  | 'partial'
  | 'planned'
  | 'not_implemented'
  | 'unknown';

export type ConfidenceLabel =
  | 'confirmed_law'
  | 'regulator_guidance'
  | 'legal_interpretation'
  | 'best_practice'
  | 'unverified_assumption';

export type LawyerReviewStatus = 'pending' | 'scheduled' | 'reviewed' | 'not_required';

export type LegalDocStatus = 'missing' | 'draft' | 'review' | 'approved' | 'published';

export type JurisdictionCode = 'NG' | 'GB' | 'US' | 'EU' | 'GH' | 'ZA';

export type LegalIssueCategory =
  | 'copyright_ip'
  | 'data_protection'
  | 'ai_governance'
  | 'community_moderation'
  | 'consumer_billing'
  | 'platform_intermediary'
  | 'cybersecurity_incident'
  | 'business_tax_branding';

export interface LegalSourceRef {
  id: string;
  lawName: string;
  provision: string;
  issuingBody: string;
  jurisdiction: JurisdictionCode | 'GLOBAL';
  sourceUrl: string;
  dateVerified: string;
  statusInForce: string;
  confidence: ConfidenceLabel;
  summary: string;
}

export interface LegalChecklistItem {
  id: string;
  label: string;
}

export interface FeatureRiskRecord {
  id: string;
  featureName: string;
  codeReference: string;
  category: LegalIssueCategory;
  implementationStatus: ImplementationStatus;
  jurisdictions: (JurisdictionCode | 'GLOBAL')[];
  riskLevel: RiskLevel;
  defaultDecision: LegalDecision;
  defaultComplianceStatus: ComplianceStatus;
  defaultLawyerReviewRequired: boolean;
  defaultLawyerReviewStatus: LawyerReviewStatus;
  defaultOwner: string;
  defaultReviewDate: string;
  applicableLaws: string[];
  sourceIds: string[];
  confidence: ConfidenceLabel;
  howProblemOccurs: string;
  potentialComplainant: string;
  possibleConsequences: string;
  recommendedSolution: string;
  requiredTechnicalChanges: string[];
  requiredPolicyOrAgreement: string;
  checklist: LegalChecklistItem[];
}

export interface LegalIssueOverride {
  issueId: string;
  complianceStatus: ComplianceStatus;
  decision: LegalDecision;
  lawyerReviewRequired: boolean;
  lawyerReviewStatus: LawyerReviewStatus;
  assignedOwner: string;
  reviewDate: string;
  checklistDoneIds: string[];
  resolutionNotes: string;
  updatedBy: string;
}

export interface MergedLegalIssue extends FeatureRiskRecord {
  complianceStatus: ComplianceStatus;
  decision: LegalDecision;
  lawyerReviewRequired: boolean;
  lawyerReviewStatus: LawyerReviewStatus;
  assignedOwner: string;
  reviewDate: string;
  checklistDoneIds: string[];
  resolutionNotes: string;
  updatedBy?: string;
}

export interface LegalDocumentDefinition {
  id: string;
  title: string;
  category: 'core' | 'privacy_data' | 'copyright_ip' | 'community' | 'commercial' | 'internal';
  applicability: string;
  defaultStatus: LegalDocStatus;
  lawyerReviewRequired: boolean;
  requiredContents: string[];
  audiorySpecificNote: string;
}

export interface LegalDocumentOverride {
  docId: string;
  status: LegalDocStatus;
  draftUrl: string;
  owner: string;
  lastReviewedDate: string;
  notes: string;
  updatedBy: string;
}

export interface MergedLegalDocument extends LegalDocumentDefinition {
  status: LegalDocStatus;
  draftUrl: string;
  owner: string;
  lastReviewedDate: string;
  notes: string;
}

export interface JurisdictionAreaRequirement {
  area: string;
  status: string;
  summary: string;
}

export interface JurisdictionModule {
  code: JurisdictionCode;
  name: string;
  regionLabel: string;
  defaultActive: boolean;
  primaryLaws: string[];
  regulator: string;
  activationTrigger: string;
  areas: JurisdictionAreaRequirement[];
}

export interface JurisdictionOverride {
  code: JurisdictionCode;
  active: boolean;
  notes: string;
  reviewDate: string;
  updatedBy: string;
}

export interface ThirdPartyProviderAudit {
  id: string;
  provider: string;
  purpose: string;
  dataSent: string;
  location: string;
  keyLegalRisk: RiskLevel;
  tierDifferenceNote: string;
  requiredAction: string;
  sourceUrl: string;
}

export interface AudiobookQuestionAnswer {
  number: number;
  question: string;
  assessment: string;
  confidence: ConfidenceLabel;
  recommendation: string;
}

export interface ProposalAssessmentResult {
  proposalText: string;
  targetJurisdiction: JurisdictionCode | 'GLOBAL';
  riskLevel: RiskLevel;
  decision: LegalDecision;
  summary: string;
  affectedLaws: string[];
  copyrightAnalysis: string;
  privacyAnalysis: string;
  consumerAndPlatformRisks: string;
  potentialComplainant: string;
  requiredPermissionsOrLicenses: string[];
  saferAlternatives: string[];
  restrictions: string[];
  implementationChecklist: string[];
  lawyerReviewRequired: boolean;
  disclaimer: string;
}

export interface SavedProposalAssessment extends ProposalAssessmentResult {
  id: string;
  createdBy: string;
  createdAtMs: number;
}

export interface ActionTableRow {
  feature: string;
  riskLevel: RiskLevel;
  legalIssue: string;
  recommendedAction: string;
  requiredChange: string;
  lawyerReview: boolean;
}

export interface ReportSection {
  number: number;
  title: string;
  body: string[];
  bullets?: string[];
}

export const RISK_LEVEL_LABEL: Record<RiskLevel, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  unknown: 'Unknown',
};

export const COMPLIANCE_STATUS_LABEL: Record<ComplianceStatus, string> = {
  not_reviewed: 'Not reviewed',
  research_in_progress: 'Research in progress',
  risk_identified: 'Risk identified',
  action_required: 'Action required',
  awaiting_legal_advice: 'Awaiting legal advice',
  safeguards_implemented: 'Safeguards implemented',
  lawyer_reviewed: 'Lawyer reviewed',
  closed: 'Closed',
  reassessment_required: 'Reassessment required',
};

export const DECISION_LABEL: Record<LegalDecision, string> = {
  KEEP: 'KEEP',
  KEEP_WITH_SAFEGUARDS: 'KEEP WITH SAFEGUARDS',
  MODIFY: 'MODIFY',
  RESTRICT: 'RESTRICT',
  LICENSE: 'LICENSE',
  PAUSE: 'PAUSE',
  REMOVE: 'REMOVE',
};

export const CONFIDENCE_LABEL: Record<ConfidenceLabel, string> = {
  confirmed_law: 'Confirmed Law',
  regulator_guidance: 'Regulator Guidance',
  legal_interpretation: 'Legal Interpretation',
  best_practice: 'Best Practice',
  unverified_assumption: 'Unverified Assumption',
};

export const DOC_STATUS_LABEL: Record<LegalDocStatus, string> = {
  missing: 'Missing',
  draft: 'Draft',
  review: 'Under Review',
  approved: 'Approved',
  published: 'Published',
};

export const CATEGORY_LABEL: Record<LegalIssueCategory, string> = {
  copyright_ip: 'Copyright & IP',
  data_protection: 'Data Protection',
  ai_governance: 'AI Governance',
  community_moderation: 'Community & Moderation',
  consumer_billing: 'Consumer & Billing',
  platform_intermediary: 'Intermediary Rules',
  cybersecurity_incident: 'Cyber & Incident Response',
  business_tax_branding: 'Corporate, Tax & Brand',
};
