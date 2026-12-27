import type {
  ActionTableRow,
  AudiobookQuestionAnswer,
  FeatureRiskRecord,
  JurisdictionModule,
  LegalDocumentDefinition,
  LegalSourceRef,
  ReportSection,
  ThirdPartyProviderAudit,
} from '../types/legalCompliance';

export const AUDIT_DATE = '2026-12-27';

export const LEGAL_DISCLAIMER =
  'This governance tool provides structured legal-risk analysis and internal product compliance guidance only. It does not constitute formal legal advice, does not create a lawyer-client relationship, and does not guarantee compliance in Nigeria or any other jurisdiction. High-risk and critical items must be reviewed by a qualified legal practitioner before commercial launch.';

export const LEGAL_SOURCES: LegalSourceRef[] = [
  {
    id: 'ng-copyright-2022',
    lawName: 'Nigerian Copyright Act 2022',
    provision: 'Sections 9, 20, 36, 44–54 (Reproduction, Adaptation, Fair Dealing, Notice & Takedown)',
    issuingBody: 'National Assembly / Nigerian Copyright Commission (NCC)',
    jurisdiction: 'NG',
    sourceUrl: 'https://copyright.gov.ng/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force (assented March 2023)',
    confidence: 'confirmed_law',
    summary:
      'Governs reproduction, adaptation (including audio/narration conversion), public communication, fair dealing exceptions, and online service provider notice-and-takedown safe harbors.',
  },
  {
    id: 'ng-ndpa-2023',
    lawName: 'Nigeria Data Protection Act 2023 (NDPA)',
    provision: 'Sections 24–38, 41–43 (Lawful Basis, Rights, Data Protection Officer, Cross-Border Transfers)',
    issuingBody: 'Nigeria Data Protection Commission (NDPC)',
    jurisdiction: 'NG',
    sourceUrl: 'https://ndpc.gov.ng/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force (June 2023)',
    confidence: 'confirmed_law',
    summary:
      'Establishes lawful basis requirements, consent standards, data subject rights, breach notification (72 hours), DPO designation for major importance controllers, and cross-border transfer rules.',
  },
  {
    id: 'ng-fccpa-2018',
    lawName: 'Federal Competition and Consumer Protection Act 2018 (FCCPA)',
    provision: 'Sections 104–131 (Unfair Contract Terms, Disclosure, Subscriptions & Refunds)',
    issuingBody: 'Federal Competition and Consumer Protection Commission (FCCPC)',
    jurisdiction: 'NG',
    sourceUrl: 'https://fccpc.gov.ng/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force',
    confidence: 'confirmed_law',
    summary:
      'Requires transparent pricing, clear auto-renewal and free-trial disclosures, fair cancellation mechanisms, and avoidance of misleading product claims.',
  },
  {
    id: 'ng-cybercrimes-2024',
    lawName: 'Cybercrimes (Prohibition, Prevention, etc.) (Amendment) Act 2024',
    provision: 'Sections 6, 24, 38 (System Integrity, Unlawful Content, Retention & Breach Reporting)',
    issuingBody: 'National Assembly / Office of the National Security Adviser',
    jurisdiction: 'NG',
    sourceUrl: 'https://cert.gov.ng/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force (2024 amendment)',
    confidence: 'confirmed_law',
    summary:
      'Covers cybersecurity governance, incident reporting to ngCERT, service provider cooperation, and liability risks around unlawful user-generated content.',
  },
  {
    id: 'us-dmca-512',
    lawName: 'U.S. Digital Millennium Copyright Act (DMCA)',
    provision: '17 U.S.C. § 512(c) (Online Service Provider Safe Harbor)',
    issuingBody: 'U.S. Copyright Office',
    jurisdiction: 'US',
    sourceUrl: 'https://www.copyright.gov/dmca/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force',
    confidence: 'confirmed_law',
    summary:
      'Provides safe harbor from monetary copyright damages for user-hosted content when a designated agent is registered and prompt notice-and-takedown and repeat-infringer policies are enforced.',
  },
  {
    id: 'eu-gdpr',
    lawName: 'EU General Data Protection Regulation (GDPR)',
    provision: 'Articles 5–7, 12–22, 33–34, 44–49',
    issuingBody: 'European Union / EDPB',
    jurisdiction: 'EU',
    sourceUrl: 'https://gdpr-info.eu/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force',
    confidence: 'confirmed_law',
    summary:
      'Applies when offering services to EU residents; requires clear lawful bases, granular rights handling, DPA coverage with subprocessors, and valid transfer mechanisms.',
  },
  {
    id: 'eu-ai-act',
    lawName: 'EU Artificial Intelligence Act (Regulation 2024/1689)',
    provision: 'Article 50 (Transparency Obligations for AI-Generated Audio & Content)',
    issuingBody: 'European Union',
    jurisdiction: 'EU',
    sourceUrl: 'https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai',
    dateVerified: AUDIT_DATE,
    statusInForce: 'Phased implementation (2025–2026)',
    confidence: 'confirmed_law',
    summary:
      'Requires clear disclosure when audio narration, summaries, or synthetic media are AI-generated rather than human-created.',
  },
  {
    id: 'uk-dpa-cdpa',
    lawName: 'UK Data Protection Act 2018 & CDPA 1988',
    provision: 'UK GDPR; CDPA Sections 16–30',
    issuingBody: 'UK ICO / UK IPO',
    jurisdiction: 'GB',
    sourceUrl: 'https://ico.org.uk/',
    dateVerified: AUDIT_DATE,
    statusInForce: 'In force',
    confidence: 'confirmed_law',
    summary:
      'Sets UK standards for personal data processing, private study exceptions, copyright infringement, and online platform transparency.',
  },
];

export const FEATURE_RISK_REGISTER: FeatureRiskRecord[] = [
  {
    id: 'risk-upload-copyright',
    featureName: 'User Book & Document Uploads (PDF, EPUB, DOCX)',
    codeReference: 'src/services/libraryService.ts, src/services/readingContentService.ts',
    category: 'copyright_ip',
    implementationStatus: 'implemented',
    jurisdictions: ['NG', 'GB', 'US', 'EU'],
    riskLevel: 'critical',
    defaultDecision: 'KEEP_WITH_SAFEGUARDS',
    defaultComplianceStatus: 'action_required',
    defaultLawyerReviewRequired: true,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Founder / Legal Counsel',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['Nigerian Copyright Act 2022', 'U.S. DMCA § 512', 'UK CDPA 1988'],
    sourceIds: ['ng-copyright-2022', 'us-dmca-512', 'uk-dpa-cdpa'],
    confidence: 'confirmed_law',
    howProblemOccurs:
      'Users may upload pirated commercial ebooks, textbooks, or unlicensed manuscripts and ask Audiory to store, extract, summarize, or convert them into audio.',
    potentialComplainant: 'Book publishers, authors, collecting societies, literary estates',
    possibleConsequences:
      'Takedown demands, civil copyright infringement claims, statutory damages, account or app-store suspension.',
    recommendedSolution:
      'Maintain strict private single-user isolation for uploads, require affirmative rights warranties at upload, prohibit public sharing of uploaded source files, and operate a formal notice-and-takedown workflow.',
    requiredTechnicalChanges: [
      'Enforce owner-only Firestore rules on private books and extracted reading content',
      'Display clear copyright warranty checkbox before first upload',
      'Prevent direct public URLs to raw uploaded files',
    ],
    requiredPolicyOrAgreement: 'Terms of Service (User Content Warranty) + Copyright / Takedown Policy',
    checklist: [
      { id: 'u1', label: 'Owner-scoped Firestore rules verified for books and chapters' },
      { id: 'u2', label: 'Upload rights warranty shown before file processing' },
      { id: 'u3', label: 'Takedown contact email published and monitored' },
    ],
  },
  {
    id: 'risk-ai-audiobook',
    featureName: 'AI Audiobook Generation & Synthetic Narration',
    codeReference: 'src/services/api.ts, server.ts',
    category: 'copyright_ip',
    implementationStatus: 'implemented',
    jurisdictions: ['NG', 'GB', 'US', 'EU'],
    riskLevel: 'high',
    defaultDecision: 'KEEP_WITH_SAFEGUARDS',
    defaultComplianceStatus: 'risk_identified',
    defaultLawyerReviewRequired: true,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Founder / Legal Counsel',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['Nigerian Copyright Act 2022', 'EU AI Act Art. 50'],
    sourceIds: ['ng-copyright-2022', 'eu-ai-act'],
    confidence: 'legal_interpretation',
    howProblemOccurs:
      'Converting a copyrighted work into a reusable audio file may constitute reproduction and adaptation beyond personal format shifting if shared or commercially distributed.',
    potentialComplainant: 'Authors, audiobook publishers, voice actors (if impersonation occurs)',
    possibleConsequences: 'Injunctions, licensing demands, or regulatory transparency notices.',
    recommendedSolution:
      'Restrict generated audio strictly to the uploading user’s private account, prevent public redistribution/export of commercial works, label narration clearly as AI-generated, and use licensed synthetic voices only.',
    requiredTechnicalChanges: [
      'Keep generated audio blobs scoped to the owning user',
      'Label playback controls as AI narration',
      'Block voice cloning of third parties without documented consent',
    ],
    requiredPolicyOrAgreement: 'AI Disclosure Notice + Terms of Service (Private Personal Use Scope)',
    checklist: [
      { id: 'a1', label: 'Generated audio limited to private owner account' },
      { id: 'a2', label: 'Clear AI-generated narration labeling in player UI' },
      { id: 'a3', label: 'Voice provider commercial licensing verified' },
    ],
  },
  {
    id: 'risk-ai-third-party-processing',
    featureName: 'Third-Party AI Processing (Gemini API & OCR)',
    codeReference: 'server.ts, src/services/api.ts',
    category: 'data_protection',
    implementationStatus: 'implemented',
    jurisdictions: ['NG', 'EU', 'GB', 'US'],
    riskLevel: 'high',
    defaultDecision: 'KEEP_WITH_SAFEGUARDS',
    defaultComplianceStatus: 'action_required',
    defaultLawyerReviewRequired: true,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Engineering / Founder',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['NDPA 2023', 'GDPR', 'UK DPA 2018'],
    sourceIds: ['ng-ndpa-2023', 'eu-gdpr'],
    confidence: 'confirmed_law',
    howProblemOccurs:
      'Book text, highlights, notes, and user prompts sent to external AI APIs may contain personal data or confidential documents transferred across borders.',
    potentialComplainant: 'Users, NDPC, EEA/UK supervisory authorities',
    possibleConsequences: 'Regulatory inquiry, fines for unlawful cross-border transfer, breach of confidentiality.',
    recommendedSolution:
      'Use paid/enterprise AI tiers with no-training guarantees, document subprocessors in the Privacy Policy, execute DPAs, and minimize personal identifiers sent in prompts.',
    requiredTechnicalChanges: [
      'Keep all AI API keys strictly server-side behind authenticated routes',
      'Strip unnecessary user identifiers from AI prompts',
      'Avoid logging full book contents or private prompts in server logs',
    ],
    requiredPolicyOrAgreement: 'Privacy Policy (Subprocessors & Cross-Border Transfers) + Vendor DPAs',
    checklist: [
      { id: 't1', label: 'Confirm paid API tier terms (no training on user content)' },
      { id: 't2', label: 'List Google Cloud / Gemini / Firebase in Privacy Policy' },
      { id: 't3', label: 'Minimize PII in server-side AI requests' },
    ],
  },
  {
    id: 'risk-community-ugc',
    featureName: 'Public Community, Posts, Comments & Snippets',
    codeReference: 'src/pages/CommunityPage.tsx, src/pages/PostDetailPage.tsx, src/services/communityService.ts',
    category: 'community_moderation',
    implementationStatus: 'implemented',
    jurisdictions: ['NG', 'GB', 'US', 'EU'],
    riskLevel: 'high',
    defaultDecision: 'KEEP_WITH_SAFEGUARDS',
    defaultComplianceStatus: 'risk_identified',
    defaultLawyerReviewRequired: true,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Trust & Safety / Founder',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['Nigerian Copyright Act 2022', 'Cybercrimes Act 2024', 'DMCA § 512'],
    sourceIds: ['ng-copyright-2022', 'ng-cybercrimes-2024', 'us-dmca-512'],
    confidence: 'confirmed_law',
    howProblemOccurs:
      'Users may post verbatim long excerpts of copyrighted books via Snippet Studio, defamatory comments, spam, harassment, or unlawful content inside the public Community.',
    potentialComplainant: 'Authors, publishers, individuals targeted by harassment/defamation, regulators',
    possibleConsequences: 'Loss of safe harbor, defamation claims, community abuse, app-store delisting.',
    recommendedSolution:
      'Enforce verified-email posting, snippet length caps, public reporting tools, admin moderation queues, repeat-infringer suspension, and strict separation between private library content and public posts.',
    requiredTechnicalChanges: [
      'Require verified authenticated account for all community write actions',
      'Keep public reads limited to published posts and active comments',
      'Maintain report/moderation workflow inside Admin dashboard',
    ],
    requiredPolicyOrAgreement: 'Community Guidelines + Acceptable Use Policy + Repeat Infringer Policy',
    checklist: [
      { id: 'c1', label: 'Verified-account gate enforced in Firestore rules for writes' },
      { id: 'c2', label: 'Report modal active on posts, comments, profiles, publications' },
      { id: 'c3', label: 'Documented moderation SLA and takedown workflow' },
    ],
  },
  {
    id: 'risk-subscriptions-billing',
    featureName: 'Subscriptions, Free Trials & Payment Disclosures',
    codeReference: 'src/pages/SubscriptionPage.tsx',
    category: 'consumer_billing',
    implementationStatus: 'partial',
    jurisdictions: ['NG', 'GB', 'US', 'EU'],
    riskLevel: 'medium',
    defaultDecision: 'MODIFY',
    defaultComplianceStatus: 'risk_identified',
    defaultLawyerReviewRequired: false,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Founder / Product',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['FCCPA 2018', 'UK Consumer Rights', 'EU Consumer Rights Directive'],
    sourceIds: ['ng-fccpa-2018'],
    confidence: 'confirmed_law',
    howProblemOccurs:
      'Unclear auto-renewal terms, ambiguous trial-to-paid conversion dates, or hard-to-find cancellation flows trigger chargebacks and consumer protection complaints.',
    potentialComplainant: 'Subscribers, payment processors, FCCPC',
    possibleConsequences: 'Forced refunds, chargeback penalties, regulatory sanctions.',
    recommendedSolution:
      'Keep Community completely free and clearly separate paid personal reading/audio plans; disclose price, currency, billing cycle, trial end date, and easy cancellation before checkout.',
    requiredTechnicalChanges: [
      'Display total price, currency, and renewal cadence before payment',
      'Provide self-service cancellation instructions and receipt history',
    ],
    requiredPolicyOrAgreement: 'Billing, Free Trial & Refund Policy',
    checklist: [
      { id: 'b1', label: 'Pre-checkout disclosure includes trial duration and renewal price' },
      { id: 'b2', label: 'Self-service cancellation flow verified' },
      { id: 'b3', label: 'Clear separation between free Community and paid features' },
    ],
  },
  {
    id: 'risk-auth-data-rights',
    featureName: 'Accounts, Authentication, Reading History & Account Deletion',
    codeReference: 'src/contexts/AuthContext.tsx, src/services/firebase.ts',
    category: 'data_protection',
    implementationStatus: 'implemented',
    jurisdictions: ['NG', 'GB', 'US', 'EU'],
    riskLevel: 'medium',
    defaultDecision: 'KEEP_WITH_SAFEGUARDS',
    defaultComplianceStatus: 'safeguards_implemented',
    defaultLawyerReviewRequired: false,
    defaultLawyerReviewStatus: 'pending',
    defaultOwner: 'Engineering / Founder',
    defaultReviewDate: AUDIT_DATE,
    applicableLaws: ['NDPA 2023', 'GDPR'],
    sourceIds: ['ng-ndpa-2023', 'eu-gdpr'],
    confidence: 'confirmed_law',
    howProblemOccurs:
      'Users requesting export or deletion of their account, uploaded documents, highlights, and reading logs require timely fulfillment.',
    potentialComplainant: 'Users, NDPC, data protection authorities',
    possibleConsequences: 'Compliance orders, administrative fines, reputational damage.',
    recommendedSolution:
      'Provide clear privacy notices, Firebase authorized-domain restrictions, account deletion handling, and a documented 72-hour incident response process.',
    requiredTechnicalChanges: [
      'Restrict Firebase authorized domains strictly to production and preview origins',
      'Ensure account deletion removes private library documents and progress',
    ],
    requiredPolicyOrAgreement: 'Privacy Policy + Data Retention & Deletion Schedule',
    checklist: [
      { id: 'd1', label: 'Firebase authorized domains configured in console' },
      { id: 'd2', label: 'Privacy Policy covers reading progress and highlights' },
      { id: 'd3', label: 'Incident response plan covers 72-hour NDPC reporting' },
    ],
  },
];

export const REQUIRED_LEGAL_DOCUMENTS: LegalDocumentDefinition[] = [
  {
    id: 'doc-tos',
    title: 'Terms of Service',
    category: 'core',
    applicability: 'Required before public commercial launch',
    defaultStatus: 'draft',
    lawyerReviewRequired: true,
    requiredContents: [
      'Eligibility and account security obligations',
      'Private personal use license for uploaded books and generated audio',
      'User rights warranty and prohibition on pirated uploads',
      'Limitation of liability, governing law (Nigeria), and dispute resolution',
    ],
    audiorySpecificNote:
      'Explicitly distinguish private library storage from public Community publishing.',
  },
  {
    id: 'doc-privacy',
    title: 'Privacy Policy',
    category: 'privacy_data',
    applicability: 'Mandatory under NDPA 2023, GDPR, and UK DPA',
    defaultStatus: 'draft',
    lawyerReviewRequired: true,
    requiredContents: [
      'Categories of data collected (account, library metadata, reading progress, public posts)',
      'Lawful bases for processing and cross-border transfers',
      'Third-party subprocessors (Firebase/Google Cloud, AI APIs, payment provider)',
      'Data subject rights and contact details',
    ],
    audiorySpecificNote:
      'State clearly whether uploaded books or notes are ever used to train AI models.',
  },
  {
    id: 'doc-copyright',
    title: 'Copyright & Notice-and-Takedown Policy',
    category: 'copyright_ip',
    applicability: 'Essential for user uploads, snippets, and Community',
    defaultStatus: 'missing',
    lawyerReviewRequired: true,
    requiredContents: [
      'Designated copyright agent / takedown email',
      'Required elements of an infringement notice',
      'Counter-notice procedure and repeat-infringer termination policy',
    ],
    audiorySpecificNote: 'Include guidance on reasonable quotation limits in Snippet Studio.',
  },
  {
    id: 'doc-community',
    title: 'Community Guidelines & Acceptable Use Policy',
    category: 'community',
    applicability: 'Required for free public Audiory Community',
    defaultStatus: 'draft',
    lawyerReviewRequired: false,
    requiredContents: [
      'Prohibited content (copyright infringement, harassment, defamation, spam)',
      'Attribution standards for book excerpts and quotes',
      'Moderation enforcement and appeal process',
    ],
    audiorySpecificNote: 'Reiterate that browsing Audiory Community is free and open to everyone.',
  },
  {
    id: 'doc-billing',
    title: 'Subscription, Free Trial & Refund Policy',
    category: 'commercial',
    applicability: 'Required before accepting paid subscriptions',
    defaultStatus: 'missing',
    lawyerReviewRequired: false,
    requiredContents: [
      'Free tier vs. paid tier scope',
      'Free trial duration and auto-renewal notice',
      'Cancellation and refund eligibility rules',
    ],
    audiorySpecificNote: 'Clarify that Community access does not require a paid subscription.',
  },
  {
    id: 'doc-incident',
    title: 'Data Breach & Incident Response Plan',
    category: 'internal',
    applicability: 'Internal compliance readiness (NDPA 2023)',
    defaultStatus: 'missing',
    lawyerReviewRequired: true,
    requiredContents: [
      'Triage roles and containment checklist',
      '72-hour regulatory notification workflow (NDPC / relevant regulators)',
      'Affected user notification template',
    ],
    audiorySpecificNote: 'Cover compromised Firebase credentials and accidental data exposure.',
  },
];

export const JURISDICTION_MODULES: JurisdictionModule[] = [
  {
    code: 'NG',
    name: 'Nigeria',
    regionLabel: 'Primary Operating Market',
    defaultActive: true,
    primaryLaws: ['Nigerian Copyright Act 2022', 'NDPA 2023', 'FCCPA 2018', 'Cybercrimes Act 2024'],
    regulator: 'NDPC, NCC, FCCPC',
    activationTrigger: 'Active by default (primary launch market)',
    areas: [
      { area: 'Data Protection', status: 'Active', summary: 'NDPA 2023 lawful basis, DPO assessment, and cross-border safeguards.' },
      { area: 'Copyright', status: 'Active', summary: 'Strict private upload isolation and NCC-aligned notice & takedown.' },
      { area: 'Consumer Billing', status: 'Pending Review', summary: 'Clear NGN pricing, trial end date, and cancellation disclosures.' },
    ],
  },
  {
    code: 'GB',
    name: 'United Kingdom',
    regionLabel: 'Expansion Market',
    defaultActive: false,
    primaryLaws: ['UK GDPR & DPA 2018', 'CDPA 1988', 'Online Safety Act 2023'],
    regulator: 'ICO, UK IPO, Ofcom',
    activationTrigger: 'Activate when targeting UK subscribers or marketing in the UK',
    areas: [
      { area: 'Data Protection', status: 'Planned', summary: 'UK GDPR privacy notice and international data transfer addendum.' },
      { area: 'Online Safety', status: 'Planned', summary: 'Risk assessment for public Community user-to-user interactions.' },
    ],
  },
  {
    code: 'US',
    name: 'United States',
    regionLabel: 'Expansion Market',
    defaultActive: false,
    primaryLaws: ['DMCA § 512', 'CCPA/CPRA (California)', 'FTC Act § 5'],
    regulator: 'U.S. Copyright Office, FTC, State AGs',
    activationTrigger: 'Activate when serving U.S. users commercially',
    areas: [
      { area: 'Safe Harbor', status: 'Planned', summary: 'Register DMCA designated agent with the U.S. Copyright Office.' },
      { area: 'Consumer Protection', status: 'Planned', summary: 'Honest AI claims and transparent subscription cancellation.' },
    ],
  },
  {
    code: 'EU',
    name: 'European Union',
    regionLabel: 'Expansion Market',
    defaultActive: false,
    primaryLaws: ['GDPR', 'EU AI Act (2024/1689)', 'Digital Services Act (DSA)'],
    regulator: 'National DPAs, EU AI Office',
    activationTrigger: 'Activate before offering services to EEA residents',
    areas: [
      { area: 'AI Transparency', status: 'Planned', summary: 'Clear disclosure for AI-generated audio narration and summaries.' },
      { area: 'Data Transfers', status: 'Planned', summary: 'Standard Contractual Clauses (SCCs) for non-EEA processing.' },
    ],
  },
  {
    code: 'GH',
    name: 'Ghana',
    regionLabel: 'Regional Expansion',
    defaultActive: false,
    primaryLaws: ['Data Protection Act 2012 (Act 843)', 'Copyright Act 2005'],
    regulator: 'Ghana DPC',
    activationTrigger: 'Activate before launching local marketing in Ghana',
    areas: [
      { area: 'Registration', status: 'Planned', summary: 'Evaluate data controller registration requirements with DPC Ghana.' },
    ],
  },
  {
    code: 'ZA',
    name: 'South Africa',
    regionLabel: 'Regional Expansion',
    defaultActive: false,
    primaryLaws: ['POPIA', 'Copyright Act 1978', 'Consumer Protection Act'],
    regulator: 'Information Regulator (South Africa)',
    activationTrigger: 'Activate before targeting South African subscribers',
    areas: [
      { area: 'Privacy', status: 'Planned', summary: 'POPIA Information Officer designation and consent records.' },
    ],
  },
];

export const THIRD_PARTY_PROVIDERS_AUDIT: ThirdPartyProviderAudit[] = [
  {
    id: 'prov-firebase',
    provider: 'Google Firebase (Auth & Firestore)',
    purpose: 'User authentication, private book metadata, reading progress, and public Community records',
    dataSent: 'Account email, UID, display name, book metadata, highlights, public posts/comments',
    location: 'Google Cloud (multi-region / configured Firestore location)',
    keyLegalRisk: 'medium',
    tierDifferenceNote: 'Review regional data residency and backup retention in Firebase Console.',
    requiredAction: 'Maintain strict owner-scoped Firestore rules and authorized-domain allowlist.',
    sourceUrl: 'https://firebase.google.com/terms/data-processing-terms',
  },
  {
    id: 'prov-gemini',
    provider: 'Google Gemini API (@google/genai)',
    purpose: 'AI book understanding, summaries, explanations, OCR support, and legal assessment assistant',
    dataSent: 'User-submitted book excerpts, chapter text, and prompts routed through server API',
    location: 'Google Cloud API infrastructure',
    keyLegalRisk: 'high',
    tierDifferenceNote:
      'Paid API tiers generally do not use customer prompts to train foundation models, unlike certain free consumer tiers.',
    requiredAction: 'Verify billing tier terms, keep API keys server-side, and disclose AI processing in Privacy Policy.',
    sourceUrl: 'https://ai.google.dev/gemini-api/terms',
  },
  {
    id: 'prov-hosting',
    provider: 'Cloud Run / Web Hosting',
    purpose: 'Hosts Express backend API and Vite SPA frontend',
    dataSent: 'HTTP requests, session tokens, API payloads',
    location: 'Configured Cloud region',
    keyLegalRisk: 'low',
    tierDifferenceNote: 'Ensure HTTPS enforcement and avoid logging sensitive book text in request logs.',
    requiredAction: 'Maintain security headers, rate limits, and minimal operational logging.',
    sourceUrl: 'https://cloud.google.com/terms',
  },
];

export const AUDIOBOOK_10_QUESTION_AUDIT: AudiobookQuestionAnswer[] = [
  {
    number: 1,
    question: 'Can Audiory allow users to upload personal books and read them privately?',
    assessment:
      'Generally lower risk when access is strictly isolated to the uploading account and accompanied by user copyright warranties, though unauthorized commercial uploads still carry exposure.',
    confidence: 'legal_interpretation',
    recommendation: 'Enforce strict owner-only rules and require rights confirmation before upload.',
  },
  {
    number: 2,
    question: 'Does converting a copyrighted book into an AI audiobook create extra risk?',
    assessment:
      'Yes. Audio conversion implicates reproduction and adaptation rights beyond passive file storage, especially if audio files are distributed or monetized beyond personal access.',
    confidence: 'confirmed_law',
    recommendation: 'Keep generated audio strictly private to the uploading user and prohibit sharing.',
  },
  {
    number: 3,
    question: 'Can Audiory share or publish user-uploaded books publicly in Community?',
    assessment:
      'No. Publicly hosting full uploaded copyrighted works creates severe direct and secondary infringement liability.',
    confidence: 'confirmed_law',
    recommendation: 'Keep private libraries strictly decoupled from public Community posts.',
  },
  {
    number: 4,
    question: 'Are short book quotes in Snippet Studio permitted?',
    assessment:
      'Brief attributed quotes for commentary, criticism, or review often fall within fair dealing / fair use, though long verbatim excerpts or whole chapters do not.',
    confidence: 'legal_interpretation',
    recommendation: 'Keep character caps, encourage attribution, and support takedown requests.',
  },
  {
    number: 5,
    question: 'Must Audiory disclose that audiobook voices are AI-generated?',
    assessment:
      'Strongly recommended everywhere and mandatory under emerging rules such as EU AI Act Article 50.',
    confidence: 'confirmed_law',
    recommendation: 'Display a clear AI narration label in the audio player and landing page.',
  },
  {
    number: 6,
    question: 'Can Audiory clone a real narrator or author voice without permission?',
    assessment:
      'No. Unauthorized voice cloning creates right-of-publicity, impersonation, fraud, and unfair competition risks.',
    confidence: 'confirmed_law',
    recommendation: 'Only use properly licensed synthetic voices.',
  },
  {
    number: 7,
    question: 'What if a user uploads a pirated textbook and deletes their account later?',
    assessment:
      'Private copies should be removed promptly on account deletion or valid takedown notice; keep minimal audit metadata for repeat-infringer enforcement.',
    confidence: 'best_practice',
    recommendation: 'Document takedown and retention timelines in the Privacy & Takedown policies.',
  },
  {
    number: 8,
    question: 'Can Audiory use uploaded books to train its own AI models?',
    assessment:
      'Do not train models on user-uploaded books without explicit, separate legal authorization and copyright clearance.',
    confidence: 'confirmed_law',
    recommendation: 'State clearly in the Privacy Policy that user uploads are not used for model training.',
  },
  {
    number: 9,
    question: 'Does charging for AI audiobook generation change the legal profile?',
    assessment:
      'Yes. Monetizing processing of copyrighted works raises commercial-benefit scrutiny compared to strictly free private tools.',
    confidence: 'legal_interpretation',
    recommendation: 'Frame paid plans as personal productivity/narration software tools, never as access to book content, and obtain Nigerian IP counsel review.',
  },
  {
    number: 10,
    question: 'When is a formal license from publishers required?',
    assessment:
      'A direct license is required before offering any pre-loaded catalog, curated public library, book summary marketplace, or shareable audiobook store of copyrighted titles.',
    confidence: 'confirmed_law',
    recommendation: 'Restrict catalog features to public-domain works or licensed publisher partnerships.',
  },
];

export const ACTION_TABLE: ActionTableRow[] = [
  {
    feature: 'User Book Uploads (PDF/EPUB/DOCX)',
    riskLevel: 'critical',
    legalIssue: 'Pirated or unlicensed commercial books uploaded by users',
    recommendedAction: 'KEEP WITH SAFEGUARDS',
    requiredChange: 'Owner-only isolation, upload warranty checkbox, and notice-and-takedown workflow',
    lawyerReview: true,
  },
  {
    feature: 'AI Audiobook Generation',
    riskLevel: 'high',
    legalIssue: 'Reproduction/adaptation exposure and synthetic voice disclosure',
    recommendedAction: 'KEEP WITH SAFEGUARDS',
    requiredChange: 'Private-only playback, no public redistribution, clear AI narration label',
    lawyerReview: true,
  },
  {
    feature: 'Third-Party AI Processing',
    riskLevel: 'high',
    legalIssue: 'Cross-border transfers and potential model training on user documents',
    recommendedAction: 'KEEP WITH SAFEGUARDS',
    requiredChange: 'Use no-training paid API tier, execute DPAs, list subprocessors in Privacy Policy',
    lawyerReview: true,
  },
  {
    feature: 'Public Community & Snippet Studio',
    riskLevel: 'high',
    legalIssue: 'Copyrighted excerpts, defamation, spam, harassment',
    recommendedAction: 'KEEP WITH SAFEGUARDS',
    requiredChange: 'Free public read access; verified-account writes, reporting modal, moderation queue',
    lawyerReview: true,
  },
  {
    feature: 'Subscriptions & Free Trials',
    riskLevel: 'medium',
    legalIssue: 'Auto-renewal disclosure and refund transparency (FCCPA 2018)',
    recommendedAction: 'MODIFY',
    requiredChange: 'Clear pre-checkout trial terms, currency, renewal cadence, easy cancellation',
    lawyerReview: false,
  },
  {
    feature: 'Auth, Progress & Deletion',
    riskLevel: 'medium',
    legalIssue: 'NDPA 2023 data subject rights and domain security',
    recommendedAction: 'KEEP WITH SAFEGUARDS',
    requiredChange: 'Maintain authorized domains, Privacy Policy, and account deletion process',
    lawyerReview: false,
  },
];

export const CONCLUDING_LISTS = {
  listA: [
    'Free public reading of Audiory Community essays, snippets, publications, and creator profiles',
    'Digital book reading experience with personal highlights, bookmarks, and notes',
    'Personal reading progress tracking inside owner-scoped accounts',
  ],
  listB: [
    'User document upload flow (add explicit rights warranty and takedown policy link)',
    'AI audiobook player (keep AI-generated narration disclosure clearly visible)',
    'Subscription checkout (ensure clear free-trial conversion and cancellation disclosures)',
  ],
  listC: [
    'Pre-loaded copyrighted commercial book catalogs or shareable generated audiobooks',
    'Voice cloning of real authors, narrators, or public figures without written consent',
    'International paid expansion (UK/US/EU) until jurisdiction-specific legal docs are finalized',
  ],
};

export function buildFull20SectionReport(): ReportSection[] {
  return [
    {
      number: 1,
      title: 'Executive Summary & Scope',
      body: [
        'Audiory combines a private digital book reading and AI audiobook platform with a free, open public publishing Community. This governance report maps key legal and regulatory risks starting in Nigeria with pathways for future international expansion.',
        LEGAL_DISCLAIMER,
      ],
    },
    {
      number: 2,
      title: 'Product Architecture Reviewed',
      body: [
        'Frontend React/Vite SPA backed by Firebase Authentication, Cloud Firestore, and an Express server proxying AI requests via @google/genai.',
        'Private user libraries (uploaded books, extracted chapters, highlights, reading progress) remain strictly isolated from the free public Community experience.',
      ],
    },
    {
      number: 3,
      title: 'Primary Legal Frameworks (Nigeria)',
      body: [
        'Primary laws reviewed include the Nigerian Copyright Act 2022, Nigeria Data Protection Act 2023 (NDPA), Federal Competition and Consumer Protection Act 2018 (FCCPA), and Cybercrimes (Amendment) Act 2024.',
      ],
    },
    {
      number: 4,
      title: 'Copyright & User-Uploaded Books',
      body: [
        'Allowing users to upload PDF, EPUB, and DOCX files creates critical exposure if pirated works are uploaded. Strict private account isolation, upload warranties, and rapid notice-and-takedown are essential.',
      ],
    },
    {
      number: 5,
      title: 'OCR & Document Extraction',
      body: [
        'Extracted chapter representations must remain private to the uploading user and should never be indexed into public Community feeds without explicit user action and rights confirmation.',
      ],
    },
    {
      number: 6,
      title: 'AI Audiobook Generation & Adaptation Rights',
      body: [
        'Converting written books into audio touches reproduction and adaptation rights. Keep generated audio strictly private, non-exportable for redistribution, and clearly labeled as AI-generated.',
      ],
    },
    {
      number: 7,
      title: 'Voice Rights & Synthetic Narration Disclosures',
      body: [
        'Use only commercially licensed synthetic voices. Prohibit impersonation or unauthorized cloning of real authors, narrators, or public figures.',
      ],
    },
    {
      number: 8,
      title: 'AI Summaries, Explanations & Accuracy',
      body: [
        'AI-generated summaries and legal or educational explanations can contain errors. Include clear disclaimers that AI outputs should not be relied upon as authoritative or professional advice.',
      ],
    },
    {
      number: 9,
      title: 'Data Protection & Privacy (NDPA 2023)',
      body: [
        'Document lawful bases, data minimization, retention schedules, user deletion/export rights, and evaluate whether DPO registration applies as user volume grows.',
      ],
    },
    {
      number: 10,
      title: 'Third-Party Processors & Cross-Border Transfers',
      body: [
        'Firebase/Google Cloud and Gemini API process data outside local borders. Verify no-training commercial API tiers, execute DPAs, and disclose subprocessors clearly.',
      ],
    },
    {
      number: 11,
      title: 'Public Community & Free Browsing Model',
      body: [
        'Browsing Audiory Community is free and open without requiring a subscription or creator profile. Write actions (posting, commenting, liking, following, reporting) require a verified signed-in account.',
      ],
    },
    {
      number: 12,
      title: 'Snippet Studio & Quotation Limits',
      body: [
        'Encourage concise attributed quotes for commentary and discussion. Do not permit users to publish entire chapters or raw book files inside public snippet cards.',
      ],
    },
    {
      number: 13,
      title: 'Moderation, Reports & Repeat Infringers',
      body: [
        'Maintain active reporting workflows across posts, comments, profiles, and publications, backed by admin review and repeat-infringer suspension procedures.',
      ],
    },
    {
      number: 14,
      title: 'Subscriptions, Free Trials & Consumer Protection',
      body: [
        'Ensure FCCPA-compliant transparency on pricing, currency, trial duration, renewal timing, and straightforward cancellation. Keep Community clearly marked as free.',
      ],
    },
    {
      number: 15,
      title: 'Cybersecurity & Incident Response',
      body: [
        'Enforce Firebase authorized domain allowlists, server-side secret storage, minimal logging of private content, and a 72-hour breach reporting workflow.',
      ],
    },
    {
      number: 16,
      title: 'Required Legal Policies & Contracts',
      body: [
        'Publish Terms of Service, Privacy Policy, Copyright/Takedown Policy, Community Guidelines, and Billing/Refund Policy before broad commercial launch.',
      ],
    },
    {
      number: 17,
      title: 'International Expansion Readiness',
      body: [
        'Before actively marketing in the UK, US, EU, Ghana, or South Africa, review UK GDPR/Online Safety Act, DMCA agent registration, EU GDPR/AI Act, and local data registration rules.',
      ],
    },
    {
      number: 18,
      title: 'Corporate, Tax & Brand Considerations',
      body: [
        'Confirm business incorporation, VAT/tax obligations on digital subscriptions, and trademark availability for the Audiory name and brand assets.',
      ],
    },
    {
      number: 19,
      title: 'Issues Requiring Qualified Legal Counsel',
      body: [
        'Prioritize attorney review for: (1) commercial AI audiobook generation over user-uploaded copyrighted works, (2) Terms of Service and takedown safe harbor language, and (3) cross-border DPA coverage.',
      ],
    },
    {
      number: 20,
      title: 'Phased Action Roadmap',
      body: [
        'Phase 1 (Immediate): Enforce owner-only private library isolation, free public Community read access, verified-user writes, and publish core legal policies.',
        'Phase 2 (Pre-Scale): Complete legal counsel sign-off on copyright/AI terms, finalize billing disclosures, and run a security/rules review.',
        'Phase 3 (Expansion): Activate jurisdiction modules and DMCA/EU compliance workflows before targeted regional launches.',
      ],
    },
  ];
}
