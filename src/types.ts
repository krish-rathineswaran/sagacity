export type Stage = 'discover' | 'analyze' | 'synthesize' | 'review';
export type LibraryFilter = 'all' | 'included' | 'candidates';
export type CitationStyle = 'apa' | 'mla' | 'chicago' | 'ieee';
export type PanelId = 'brief' | 'library' | 'paper' | 'synthesis' | 'review' | 'agent';
export type PublicationStatus = 'peer-reviewed' | 'preprint' | 'unknown';
export type EvidenceType = 'finding' | 'methodology' | 'dataset' | 'sample' | 'limitation' | 'hypothesis' | 'research_question' | 'conclusion' | 'future_research' | 'contribution';
export type VerificationStatus = 'verified' | 'unverified' | 'rejected' | 'user_confirmed';

export interface User {
  id: string;
  name: string;
  email: string;
  hasAiKey: boolean;
  createdAt: string;
}

export interface AiStatus {
  provider: string;
  providerLabel: string;
  baseUrl: string;
  model: string;
  mode: 'free' | 'keyed' | 'api';
  hasKey: boolean;
  envKey?: boolean;
  ready: boolean;
  note: string;
}

export interface ResearchPreferences {
  preferredMethodologies: string[];
  excludedTopics: string[];
  publicationPreference: 'any' | 'peer-reviewed' | 'preprints-ok';
  preferredVenues: string[];
  notes: string[];
  updatedAt?: string;
}

export interface WorkspaceLayout {
  version?: number;
  order?: string[];
  hidden?: string[];
  collapsed?: string[];
  updatedAt?: string;
}

export interface ProjectOutline {
  text?: string;
  variant?: string;
  updatedAt?: string;
}

export interface StrategyEntry {
  interpretation: string;
  rationale?: string;
  mode?: string;
  preset?: string | null;
  addedQueries?: string[];
  removedQueries?: string[];
  preferences?: ResearchPreferences;
  preferencesChanged?: boolean;
  changedAt?: string;
}

export interface Strategy {
  version: number;
  createdAt?: string;
  lastAdaptation?: StrategyEntry;
  history?: StrategyEntry[];
}

export interface Project {
  id: string;
  userId: string;
  title: string;
  question: string;
  focus: string;
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
  maxSources: number;
  stage: Stage;
  queries: string[];
  strategy: Strategy;
  reviewDraft: string;
  synthesisStale: boolean;
  objectives: string;
  keywords: string[];
  tags: string[];
  archived: boolean;
  preferences: ResearchPreferences;
  layout: WorkspaceLayout;
  outline: ProjectOutline;
  citationStyle: CitationStyle;
  createdAt: string;
  updatedAt: string;
  paperCount?: number;
  includedCount?: number;
  candidateCount?: number;
  lastSynthesisMode?: 'ai' | 'evidence' | null;
  lastSynthesisAt?: string | null;
  lastActivityTitle?: string;
}

export interface AnalysisClaim {
  field: string;
  claim: string;
  supportingPassage?: string;
  sourceLocation?: string;
}

export interface PaperAnalysis {
  mode: 'scan' | 'ai';
  generatedAt?: string;
  hasAbstract?: boolean;
  fullTextUsed?: boolean;
  basis?: 'full-text' | 'abstract' | 'metadata';
  incomplete?: boolean;
  incompleteReason?: string;
  summary: string;
  researchQuestion?: string;
  hypothesis?: string;
  methodology?: string;
  dataset?: string;
  sampleSize?: string;
  methods?: string | string[];
  dataAndMeasures?: string | string[];
  mainFindings?: string[];
  findings?: string[];
  limitations?: string[];
  conclusion?: string;
  futureDirections?: string[];
  contributions?: string[];
  keywords?: string[];
  claims?: AnalysisClaim[];
  note?: string;
}

export interface Paper {
  id: string;
  projectId: string;
  sourceKey: string;
  title: string;
  abstract: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  url: string;
  pdfUrl: string;
  citedByCount: number;
  openAccess: boolean;
  source: string;
  topics: string[];
  included: boolean;
  analysis: PaperAnalysis | null;
  analysisMode: 'scan' | 'ai' | null;
  analysisAt: string | null;
  addedAt: string;
  hasFullText?: boolean;
  fullTextPages?: number | null;
  publicationStatus?: PublicationStatus;
  externalIds?: Record<string, string>;
  relevance?: number;
  rejectionReason?: string;
  searchOrigin?: string;
}

export interface EvidenceRecord {
  id: string;
  projectId: string;
  paperId: string;
  claim: string;
  supportingPassage: string;
  pageNumber: number | null;
  section: string;
  evidenceType: EvidenceType | string;
  extractionConfidence: number;
  verificationStatus: VerificationStatus | string;
  origin: 'ai' | 'scan' | 'user' | string;
  highlighted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectNote {
  id: string;
  projectId: string;
  kind: 'note' | 'finding' | 'theme' | 'outline' | string;
  title: string;
  content: string;
  sourceIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SearchHistoryEntry {
  id: string;
  projectId: string;
  query: string;
  kind: string;
  filters: Record<string, unknown>;
  resultCount: number;
  addedCount: number;
  sourcesUsed: string[];
  errors: string[];
  createdAt: string;
}

export interface SearchFilters {
  author?: string;
  subject?: string;
  yearFrom?: number | null;
  yearTo?: number | null;
  openAccessOnly?: boolean;
  publicationStatus?: 'any' | 'peer-reviewed' | 'preprint';
  sort?: 'relevance' | 'newest' | 'cited';
}

export interface FullTextDocument {
  paperId: string;
  pageCount: number;
  extractedPages: number;
  charCount: number;
  status: 'ready' | 'error' | string;
  extractedAt: string | null;
  preview: string;
  cached: boolean;
}

export interface SynthesisSource {
  ref: string;
  paperId: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  url: string;
  pdfUrl?: string;
  source?: string;
  openAccess?: boolean;
  topics?: string[];
}

export interface SynthesisStats {
  total: number;
  withAbstract: number;
  openAccess: number;
  citationsTotal: number;
  yearMin: number | null;
  yearMax: number | null;
  bySource: Record<string, number>;
}

export interface Theme {
  title: string;
  summary: string;
  sourceIds: string[];
}

export interface Methodology {
  name: string;
  approach: string;
  strengths: string;
  limitations: string;
  sourceIds: string[];
  verbatim?: boolean;
  method?: string;
  dataset?: string;
  sampleSize?: string;
  variables?: string;
  authorLimitations?: string[];
  reviewerConcerns?: string[];
}

export type RelationType = 'supports' | 'contradicts' | 'extends' | 'replicates' | 'challenges' | 'related';

export interface RelationItem {
  from: string;
  to: string;
  relation: RelationType | string;
  explanation: string;
  scopeNote: string;
  evidence: { ref: string; passage: string }[];
}

export interface OutlineSection {
  heading: string;
  refs: string[];
  paragraphs: string[];
  note?: string;
}

export interface OutlineVariant {
  key: 'themes' | 'chronology' | 'methodology' | 'researchQuestion';
  label: string;
  sections: OutlineSection[];
}

export interface OutlineData {
  generatedAt: string;
  caution: string;
  variants: OutlineVariant[];
  gaps: { text: string; caution: string; refs: string[] }[];
}

export type Stance = 'supports' | 'challenges' | 'qualifies' | 'mixed';

export interface ConflictPosition {
  stance: Stance | string;
  claim: string;
  sourceIds: string[];
}

export interface Conflict {
  topic: string;
  summary: string;
  positions: ConflictPosition[];
}

export interface EvidenceGap {
  gap: string;
  rationale: string;
  sourceIds: string[];
}

export interface ReviewSection {
  heading: string;
  paragraphs: string[];
}

export interface SynthesisPayload {
  engine: 'ai' | 'evidence';
  overview: string;
  generatedNote?: string;
  stats: SynthesisStats;
  sources: SynthesisSource[];
  themes: Theme[];
  methodologies: Methodology[];
  relations?: RelationItem[];
  conflicts: Conflict[];
  gaps: EvidenceGap[];
  gapsNote?: string;
  gapsCaution?: string;
  outline?: OutlineData;
  review: { title: string; sections: ReviewSection[] };
  omittedSources?: number;
  fallbackReason?: string;
}

export interface Synthesis {
  id: string;
  projectId: string;
  mode: 'ai' | 'evidence';
  model: string;
  payload: SynthesisPayload;
  sourceCount: number;
  createdAt: string;
  fallbackReason: string | null;
}

export interface Activity {
  id: string;
  projectId: string;
  type: 'project' | 'strategy' | 'discovery' | 'adaptation' | 'library' | 'synthesis' | 'analysis' | 'brief' | string;
  title: string;
  detail: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface Feedback {
  id: string;
  projectId: string;
  message: string;
  interpretation: string;
  changes: Record<string, unknown>;
  createdAt: string;
}

export interface DiscoveryResult {
  added: number;
  includedAdded: number;
  candidatesAdded: number;
  enriched?: number;
  totalFound: number;
  queries: string[];
  sourcesUsed: string[];
  errors: string[];
  addedTitles?: string[];
  noChange?: boolean;
}

export interface Adaptation {
  interpretation: string;
  rationale: string;
  mode: 'ai' | 'rules';
  preset: string | null;
  version: number;
  queriesAdded: string[];
  queriesRemoved: string[];
  queries: string[];
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
  focus: string;
  changed: boolean;
  changedAt: string;
}

export interface ProjectBundle {
  project: Project;
  papers: Paper[];
  synthesis: Synthesis | null;
  activities: Activity[];
  feedback: Feedback[];
  notes?: ProjectNote[];
  evidence?: EvidenceRecord[];
  searchHistory?: SearchHistoryEntry[];
  discovery?: DiscoveryResult | null;
  adaptation?: Adaptation;
  aiWarning?: string | null;
  warning?: string | null;
  changed?: boolean;
  paper?: Paper | null;
}

export interface PresetInfo {
  label: string;
  baseUrl: string;
  model: string;
  note: string;
  requiresKey: boolean;
}

export interface EngineSummary {
  provider: string;
  label: string;
  model: string;
  ready: boolean;
  mode?: string;
  hasKey?: boolean;
  envKey?: boolean;
  source?: string;
}

export interface SettingsResponse {
  provider: string;
  baseUrl: string;
  model: string;
  hasKey: boolean;
  usingEnv: boolean;
  ai: AiStatus;
  presets: Record<string, PresetInfo>;
  research?: EngineSummary;
  adaptive?: EngineSummary & { baseUrl?: string };
  cloudflare?: { configured: boolean; envKey: boolean; model: string; baseUrl: string };
  groq?: { configured: boolean; envKey: boolean; model: string; baseUrl: string };
  aiUsage?: { used: number; limit: number; remaining: number; resetsAt: string };
}

export interface NewProjectInput {
  question: string;
  title?: string;
  focus?: string;
  yearFrom?: number | null;
  yearTo?: number | null;
  openAccessOnly?: boolean;
  maxSources?: number;
}

export interface BriefInput {
  question: string;
  title: string;
  focus: string;
  yearFrom: number | null;
  yearTo: number | null;
  openAccessOnly: boolean;
  maxSources: number;
  objectives?: string;
  keywords?: string[];
  tags?: string[];
}

export interface BusyState {
  type: 'search' | 'synthesis' | 'feedback' | 'analysis' | 'brief' | 'fulltext' | null;
  label: string;
  detail: string;
}

/* ------------------------------------------------------------------ */
/* Adaptive Intelligence                                               */
/* ------------------------------------------------------------------ */

export type AdaptiveSignal = 'explicit' | 'inferred';

export interface AdaptiveMemory {
  id: string;
  projectId: string | null;
  scope: 'project' | 'user';
  kind: string;
  key: string;
  label: string;
  detail: string;
  value: Record<string, unknown>;
  source: AdaptiveSignal;
  confidence: number;
  effectiveConfidence: number;
  evidenceCount: number;
  status: 'active' | 'superseded' | 'reset';
  usable: boolean;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  updatedAt: string | null;
}

export interface AdaptiveFeedbackEvent {
  id: string;
  projectId: string;
  kind: string;
  signal: AdaptiveSignal;
  targetType: string;
  targetId: string;
  rating: number | null;
  note: string;
  value: Record<string, any>;
  createdAt: string | null;
}

export interface AdaptiveDecision {
  id: string;
  projectId: string;
  feedbackId: string | null;
  type: string;
  summary: string;
  detail: Record<string, unknown>;
  memoryIds: string[];
  createdAt: string | null;
}

export interface AdaptiveOutcomeBucket {
  accepted: number;
  rejected: number;
  total: number;
  acceptanceRate: number | null;
  meanRelevance: number | null;
  relevanceSamples: number;
  meanRating: number | null;
}

export interface AdaptiveMetrics {
  feedbackTotal: number;
  explicitCount: number;
  inferredCount: number;
  memory: { total: number; active: number; superseded: number; reset: number };
  firstLearnedAt: string | null;
  lastUpdatedAt: string | null;
  recommendations: {
    before: AdaptiveOutcomeBucket;
    after: AdaptiveOutcomeBucket;
    note: string;
  };
}

export interface AdaptationPreferenceUpdate {
  kind: string;
  label: string;
  detail: string;
  scope: 'project' | 'user';
  confidence: number;
}

export interface AdaptiveAdaptation {
  id: string;
  projectId: string | null;
  feedbackIds: string[];
  originalFeedback: AdaptiveFeedbackEvent[];
  feedbackInterpretation: string;
  preferenceUpdates: AdaptationPreferenceUpdate[];
  searchAdjustments: { action: string; query: string; reason: string }[];
  rankingAdjustments: { criterion: string; adjustment: string; weight: number; reason: string }[];
  researchInstructionUpdates: { instruction: string; reason: string }[];
  confidence: number;
  reasoningSummary: string;
  status: 'proposed' | 'applied' | 'rejected' | 'failed' | 'superseded';
  appliedAdjustments: { applied?: Record<string, number>; skipped?: { type: string; label: string; reason: string }[]; acceptedByUser?: boolean };
  error: string;
  createdAt: string | null;
  appliedAt: string | null;
  updatedAt: string | null;
}

export interface AdaptiveProcessResult {
  ok: boolean;
  status: 'applied' | 'proposed' | 'empty' | 'unavailable' | 'failed';
  message: string;
  adaptation?: AdaptiveAdaptation;
  appliedCount?: number;
  queuedCount?: number;
  warning?: string | null;
}

export interface AdaptiveSummary {
  status: {
    enabled: boolean;
    activeCount: number;
    usableCount: number;
    tentativeCount: number;
    supersededCount: number;
    resetCount: number;
    firstLearnedAt: string | null;
    lastUpdatedAt: string | null;
    modelContextInUse: boolean;
    fineTuning: boolean;
    note: string;
  };
  preferences: ResearchPreferences;
  memories: AdaptiveMemory[];
  adaptations: AdaptiveAdaptation[];
  adaptationEngine: { ready: boolean; pendingCount: number; note: string };
  feedback: AdaptiveFeedbackEvent[];
  decisions: AdaptiveDecision[];
  metrics: AdaptiveMetrics;
}

export type RecommendationInboxStatus = 'new' | 'saved' | 'rejected' | 'rated' | 'corrected';

export interface RecommendationInboxItem {
  paperId: string;
  rank: number;
  title: string;
  abstract: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi: string;
  url: string;
  source: string;
  topics: string[];
  included: boolean;
  searchOrigin: string;
  relevance: number;
  adaptiveScore: number;
  score: number;
  excludedByMemory: boolean;
  status: RecommendationInboxStatus;
  rating: number | null;
  note: string;
  rejectionReason: string;
  feedbackCount: number;
  lastFeedbackAt: string | null;
}

export interface RecommendationInbox {
  items: RecommendationInboxItem[];
  counts: Record<RecommendationInboxStatus | 'total', number>;
  usableMemories: number;
  preferences: {
    topicInterests: string[];
    excludedTopics: string[];
    preferredMethodologies: string[];
    preferredVenues: string[];
  };
  note: string;
}

export const STAGES: { key: Stage; label: string; blurb: string }[] = [
  { key: 'discover', label: 'Discover', blurb: 'Find and include real papers' },
  { key: 'analyze', label: 'Analyze', blurb: 'Read one source up close' },
  { key: 'synthesize', label: 'Synthesize', blurb: 'Compare methods, conflicts, and gaps' },
  { key: 'review', label: 'Write', blurb: 'Outline, draft, cite, and export the literature review' },
];

export const FEEDBACK_CHIPS: { preset: string; label: string; message: string; hint: string }[] = [
  {
    preset: 'recent',
    label: 'Newer evidence',
    message: 'Focus on the most recent evidence',
    hint: 'Move the start year to the last three years and add recent-advances queries.',
  },
  {
    preset: 'methods',
    label: 'Compare methods',
    message: 'I want more detail on how these studies were done',
    hint: 'Add methodology and methods-comparison queries and focus on method differences.',
  },
  {
    preset: 'conflicts',
    label: 'Find disagreements',
    message: 'Find conflicting findings and mixed evidence',
    hint: 'Add queries for conflicting findings and mixed evidence, and focus on disagreement.',
  },
  {
    preset: 'critical',
    label: 'Critical appraisal',
    message: 'Include more critical findings and limitations',
    hint: 'Add limitations and critical-review queries and focus on caveats.',
  },
  {
    preset: 'empirical',
    label: 'Empirical studies',
    message: 'Focus on empirical studies and experiments',
    hint: 'Add empirical-study and experiment queries and focus on primary data.',
  },
  {
    preset: 'broaden',
    label: 'Broaden scope',
    message: 'Broaden the review across other disciplines',
    hint: 'Add interdisciplinary and cross-disciplinary review queries.',
  },
  {
    preset: 'open_access',
    label: 'Open access only',
    message: 'Only include open access sources',
    hint: 'Filter discovery to open-access records and add an open-access query.',
  },
];
