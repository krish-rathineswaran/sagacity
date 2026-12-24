import crypto from 'node:crypto';
import { truncate } from './evidence.js';

/* ------------------------------------------------------------------ */
/* Structured research preferences                                     */
/* ------------------------------------------------------------------ */

export interface ResearchPreferences {
  preferredMethodologies: string[];
  excludedTopics: string[];
  publicationPreference: 'any' | 'peer-reviewed' | 'preprints-ok';
  preferredVenues: string[];
  notes: string[];
  updatedAt?: string;
}

function cleanList(value: unknown, maxItems = 12, maxLen = 80): string[] {
  const arr = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [];
  const out: string[] = [];
  for (const raw of arr) {
    const clean = truncate(String(raw ?? '').replace(/^[\s"'“”]+|[\s"'“”]+$/g, ''), maxLen);
    if (!clean || clean.length < 2) continue;
    if (out.some((x) => x.toLowerCase() === clean.toLowerCase())) continue;
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizePreferences(value: unknown): ResearchPreferences {
  const raw = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const pub = raw.publicationPreference === 'peer-reviewed' || raw.publicationPreference === 'preprints-ok' ? raw.publicationPreference : 'any';
  return {
    preferredMethodologies: cleanList(raw.preferredMethodologies),
    excludedTopics: cleanList(raw.excludedTopics),
    publicationPreference: pub,
    preferredVenues: cleanList(raw.preferredVenues),
    notes: cleanList(raw.notes, 20, 200),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };
}

export function mergePreferences(current: unknown, patch: unknown, now: string): ResearchPreferences {
  const base = normalizePreferences(current);
  const add = normalizePreferences(patch);
  const merge = (a: string[], b: string[]) => {
    const out = [...a];
    for (const item of b) if (!out.some((x) => x.toLowerCase() === item.toLowerCase())) out.push(item);
    return out.slice(-16);
  };
  const merged: ResearchPreferences = {
    preferredMethodologies: merge(base.preferredMethodologies, add.preferredMethodologies),
    excludedTopics: merge(base.excludedTopics, add.excludedTopics),
    publicationPreference: add.publicationPreference !== 'any' ? add.publicationPreference : base.publicationPreference,
    preferredVenues: merge(base.preferredVenues, add.preferredVenues),
    notes: merge(base.notes, add.notes),
    updatedAt: now,
  };
  return merged;
}

const METHOD_TERMS =
  /(randomi[sz]ed(?: controlled)? trials?|qualitative(?: studies| research| methods?)?|quantitative(?: studies| research| methods?)?|experimental(?: studies| designs?)?|surveys?|case stud(?:y|ies)|interviews?|meta-analys[ie]s|systematic reviews?|longitudinal(?: studies)?|benchmarks?|simulations?|mixed[- ]methods?|ethnograph\w*|field experiments?|natural experiments?|observational studies?)/gi;

/** Turn free-text feedback into structured preferences (rule-based, transparent). */
export function derivePreferencesFromMessage(message: string, planPreferences?: unknown): Partial<ResearchPreferences> {
  const text = String(message || '');
  const lower = text.toLowerCase();
  const out: Partial<ResearchPreferences> = {};

  const plan = normalizePreferences(planPreferences);
  if (plan.preferredMethodologies.length) out.preferredMethodologies = plan.preferredMethodologies;
  if (plan.excludedTopics.length) out.excludedTopics = plan.excludedTopics;
  if (plan.publicationPreference !== 'any') out.publicationPreference = plan.publicationPreference;

  if (/\bpeer[- ]reviewed\b|\bscholarly journals?\b|\bjournal articles? only\b/.test(lower) && !/\b(include|allow)\b.*\bpreprints?\b/.test(lower)) {
    out.publicationPreference = 'peer-reviewed';
  }
  if (/\bpreprints? (are )?(ok|okay|fine|allowed|welcome)\b|\binclude preprints?\b/.test(lower)) {
    out.publicationPreference = 'preprints-ok';
  } else if (/\b(no|exclude|avoid|without) preprints?\b/.test(lower)) {
    out.publicationPreference = 'peer-reviewed';
  }

  if (/\b(prefer|prefers|preferred|focus on|prioriti[sz]e|use|want|more)\b/.test(lower)) {
    const methods = [...text.matchAll(METHOD_TERMS)].map((m) => m[1].toLowerCase().replace(/\s+/g, ' ').replace(/^randomised/, 'randomized'));
    if (methods.length) out.preferredMethodologies = cleanList([...(out.preferredMethodologies || []), ...methods]);
    const interviewTrial = /\b(trials?|rcts?|interviews?|surveys?|benchmarks?|experiments?)\b/.test(lower) && !methods.length;
    if (interviewTrial && /\bprefer\b|\bprioriti[sz]e\b|\bonly\b/.test(lower)) {
      const extra = [...text.matchAll(/\b(rcts?|randomi[sz]ed(?: controlled)? trials?|interviews?|surveys?|benchmarks?|experiments?)\b/gi)].map((m) =>
        m[1].toLowerCase().replace(/^rcts?$/, 'randomized controlled trial'),
      );
      out.preferredMethodologies = cleanList([...(out.preferredMethodologies || []), ...extra]);
    }
  }

  // "exclude <topic>", "avoid <topic>", "without <topic>", "not about <topic>"
  const excludeMatches = [...text.matchAll(/\b(?:exclude|excluding|avoid|without|skip|no papers? (?:on|about)|not about|do not include|don'?t include|drop)\s+([^.,;]{2,60})/gi)];
  if (excludeMatches.length) {
    const topics = excludeMatches
      .map((m) => m[1].replace(/\b(papers?|studies|sources|topics?|anything)\b/gi, ' ').replace(/\s+/g, ' ').trim())
      .map((t) => truncate(t, 60))
      .filter((t) => t.length >= 3 && !/^(preprints?|open access|older|recent)$/i.test(t));
    if (topics.length) out.excludedTopics = cleanList([...(out.excludedTopics || []), ...topics]);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Evidence verification + normalization                               */
/* ------------------------------------------------------------------ */

export function normalizeForMatch(text: unknown): string {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Check whether a supporting passage really occurs in the paper's abstract/full text. */
export function passageVerified(passage: unknown, corpus: unknown): boolean {
  const p = normalizeForMatch(passage);
  const c = normalizeForMatch(corpus);
  if (!c || p.length < 20) return false;
  if (c.includes(p)) return true;
  const words = p.split(' ').slice(0, 14).join(' ');
  return words.length >= 20 && c.includes(words);
}

export function pageFromLocation(location: unknown): number | null {
  const text = String(location || '');
  const match = text.match(/\b(?:p\.?|pp\.?|page)\s*(\d{1,4})\b/i);
  if (match) {
    const page = Number(match[1]);
    return Number.isInteger(page) && page > 0 ? page : null;
  }
  return null;
}

export function sectionFromLocation(location: unknown): string {
  const text = String(location || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return truncate(text.replace(/\b(?:p\.?|pp\.?|page)\s*\d{1,4}\b/gi, '').replace(/^[,;:\-\s]+|[,;:\-\s]+$/g, ''), 80) || text;
}

export function confidenceFor(status: string, origin: string): number {
  if (status === 'verified' && origin === 'ai') return 0.86;
  if (status === 'verified') return 0.62;
  if (origin === 'user') return 0.9;
  return 0.45;
}

export const EVIDENCE_TYPES = ['finding', 'methodology', 'dataset', 'sample', 'limitation', 'hypothesis', 'research_question', 'conclusion', 'future_research', 'contribution'] as const;

const FIELD_TO_TYPE: Record<string, string> = {
  researchQuestion: 'research_question',
  hypothesis: 'hypothesis',
  methodology: 'methodology',
  methods: 'methodology',
  dataset: 'dataset',
  sampleSize: 'sample',
  dataAndMeasures: 'dataset',
  findings: 'finding',
  mainFindings: 'finding',
  limitations: 'limitation',
  conclusion: 'conclusion',
  futureDirections: 'future_research',
  contribution: 'contribution',
  contributions: 'contribution',
};

export function evidenceTypeFor(field: unknown): string {
  return FIELD_TO_TYPE[String(field || '')] || 'finding';
}

export interface EvidenceInput {
  claim: string;
  supportingPassage: string;
  pageNumber: number | null;
  section: string;
  evidenceType: string;
  extractionConfidence: number;
  verificationStatus: string;
  origin: string;
}

/** Deterministic evidence from an abstract scan: verbatim sentences, marked verified. */
export function buildEvidenceFromScan(paper: { abstract?: string }, scan: any): EvidenceInput[] {
  const groups: [string, string[]][] = [
    ['methodology', Array.isArray(scan?.methods) ? scan.methods : []],
    ['dataset', Array.isArray(scan?.dataAndMeasures) ? scan.dataAndMeasures : []],
    ['finding', Array.isArray(scan?.findings) ? scan.findings : []],
    ['limitation', Array.isArray(scan?.limitations) ? scan.limitations : []],
  ];
  const out: EvidenceInput[] = [];
  for (const [type, items] of groups) {
    for (const sentence of items) {
      const passage = truncate(String(sentence || ''), 500);
      if (!passage) continue;
      out.push({
        claim: passage,
        supportingPassage: passage,
        pageNumber: null,
        section: 'Abstract',
        evidenceType: type,
        extractionConfidence: 0.55,
        verificationStatus: passageVerified(passage, paper.abstract || '') ? 'verified' : 'unverified',
        origin: 'scan',
      });
    }
    if (out.length >= 12) break;
  }
  return out.slice(0, 12);
}

/** Evidence from an AI paper brief: interpretation kept apart from the quoted passage. */
export function buildEvidenceFromAI(paper: { abstract?: string }, analysis: any, corpus: string): EvidenceInput[] {
  const source = [paper.abstract || '', corpus || ''].join('\n');
  const claims = Array.isArray(analysis?.claims) ? analysis.claims : [];
  const out: EvidenceInput[] = [];
  for (const raw of claims) {
    const claim = truncate(String(raw?.claim || ''), 600);
    if (!claim) continue;
    const passage = truncate(String(raw?.supportingPassage || ''), 600);
    const location = String(raw?.sourceLocation || raw?.location || '').trim();
    const verified = passage.length >= 20 && passageVerified(passage, source);
    const status = verified ? 'verified' : 'unverified';
    const type = evidenceTypeFor(raw?.field);
    out.push({
      claim,
      supportingPassage: passage,
      pageNumber: pageFromLocation(location),
      section: sectionFromLocation(location),
      evidenceType: type,
      extractionConfidence: confidenceFor(status, 'ai'),
      verificationStatus: status,
      origin: 'ai',
    });
    if (out.length >= 18) break;
  }
  return out;
}

export function mapEvidence(row: any): any {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    paperId: row.paper_id,
    claim: row.claim,
    supportingPassage: row.supporting_passage || '',
    pageNumber: row.page_number === null || row.page_number === undefined ? null : Number(row.page_number),
    section: row.section || '',
    evidenceType: row.evidence_type || 'finding',
    extractionConfidence: Number(row.extraction_confidence) || 0,
    verificationStatus: row.verification_status || 'unverified',
    origin: row.origin || 'ai',
    highlighted: Boolean(row.highlighted),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || ''),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || ''),
  };
}

export function mapNote(row: any): any {
  if (!row) return null;
  let sourceIds: string[] = [];
  try {
    const parsed = typeof row.source_ids === 'string' ? JSON.parse(row.source_ids) : row.source_ids;
    sourceIds = Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    sourceIds = [];
  }
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind || 'note',
    title: row.title || '',
    content: row.content || '',
    sourceIds,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || ''),
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at || ''),
  };
}

export function mapSearchHistory(row: any): any {
  return {
    id: row.id,
    projectId: row.project_id,
    query: row.query || '',
    kind: row.kind || 'discovery',
    filters: row.filters || {},
    resultCount: Number(row.result_count) || 0,
    addedCount: Number(row.added_count) || 0,
    sourcesUsed: Array.isArray(row.sources_used) ? row.sources_used : [],
    errors: Array.isArray(row.errors) ? row.errors : [],
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at || ''),
  };
}

type SqlExecutor = { query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }> };

/** Replace the stored evidence for one paper, keeping user-verified records that were not auto-extracted. */
export async function replaceAutoEvidence(
  tx: SqlExecutor,
  projectId: string,
  userId: string,
  paperId: string,
  rows: EvidenceInput[],
  now: string,
): Promise<void> {
  await tx.query("delete from public.evidence where paper_id = $1 and origin in ('ai', 'scan')", [paperId]);
  for (const row of rows) {
    await tx.query(
      `insert into public.evidence
        (id, project_id, paper_id, user_id, claim, supporting_passage, page_number, section, evidence_type, extraction_confidence, verification_status, origin, highlighted, created_at, updated_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,false,$13,$13)`,
      [
        crypto.randomUUID(),
        projectId,
        paperId,
        userId,
        row.claim,
        row.supportingPassage,
        row.pageNumber,
        row.section,
        row.evidenceType,
        row.extractionConfidence,
        row.verificationStatus,
        row.origin,
        now,
      ],
    );
  }
}

/* ------------------------------------------------------------------ */
/* Literature review outline                                           */
/* ------------------------------------------------------------------ */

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

function shortTitle(title: string, max = 80): string {
  return truncate(title, max);
}

/**
 * Build editable review outlines in four organizations. Every statement keeps
 * its [S#] citation. Gaps are labelled as potential gaps, never as facts.
 */
export function buildOutlineVariants(project: any, payload: any, papers: any[] = []): OutlineData {
  const sources: any[] = Array.isArray(payload?.sources) ? payload.sources : [];
  const refOf = new Map<string, string>(sources.map((s) => [s.paperId, s.ref]));
  const themes: any[] = Array.isArray(payload?.themes) ? payload.themes : [];
  const methodologies: any[] = Array.isArray(payload?.methodologies) ? payload.methodologies : [];
  const conflicts: any[] = Array.isArray(payload?.conflicts) ? payload.conflicts : [];
  const gaps: any[] = Array.isArray(payload?.gaps) ? payload.gaps : [];

  /* By theme */
  const byTheme: OutlineSection[] = [];
  for (const theme of themes) {
    const refs = (theme.sourceIds || []).filter((r: string) => sources.some((s) => s.ref === r));
    if (!refs.length) continue;
    byTheme.push({
      heading: theme.title || 'Theme',
      refs,
      paragraphs: [`${theme.summary || ''}`.replace(/\s+/g, ' ').trim()],
    });
  }
  if (!byTheme.length) {
    byTheme.push({
      heading: 'Evidence base (no themes yet)',
      refs: sources.map((s) => s.ref),
      paragraphs: ['No themes were generated yet. Rebuild the synthesis to group the evidence by theme.'],
    });
  }

  /* By chronology */
  const sorted = [...sources].sort((a, b) => (a.year || 9999) - (b.year || 9999));
  const byChronology: OutlineSection[] = [];
  const buckets: { heading: string; items: any[] }[] = [];
  for (const source of sorted) {
    const year = Number.isInteger(source.year) ? source.year : null;
    const key = year ? `${Math.floor(year / 5) * 5}–${Math.floor(year / 5) * 5 + 4}` : 'Year not listed';
    const existing = buckets.find((b) => b.heading === key);
    if (existing) existing.items.push(source);
    else buckets.push({ heading: key, items: [source] });
  }
  for (const bucket of buckets) {
    byChronology.push({
      heading: bucket.heading,
      refs: bucket.items.map((s) => s.ref),
      paragraphs: bucket.items.map((s) => `${shortTitle(s.title)} (${s.year || 'n.d.'}) [${s.ref}]`),
    });
  }
  if (!byChronology.length) byChronology.push({ heading: 'Chronology', refs: [], paragraphs: ['No dated sources yet.'] });

  /* By methodology */
  const byMethodology: OutlineSection[] = [];
  const methodByRef = new Map<string, { approach: string; limitations: string }[]>();
  for (const method of methodologies) {
    for (const ref of method.sourceIds || []) {
      const list = methodByRef.get(ref) || [];
      list.push({ approach: method.approach || method.limitations || '', limitations: method.limitations || '' });
      methodByRef.set(ref, list);
    }
  }
  for (const source of sources) {
    const detail = methodByRef.get(source.ref)?.[0];
    if (!detail) continue;
    const heading = sourceMethodHeading(methodologies, source.ref) || `Study design: ${shortTitle(source.title, 50)}`;
    byMethodology.push({
      heading,
      refs: [source.ref],
      paragraphs: [`${detail.approach}`.trim()],
    });
  }
  // Collapse sections that share a heading.
  const mergedMethods: OutlineSection[] = [];
  for (const section of byMethodology) {
    const found = mergedMethods.find((s) => s.heading === section.heading);
    if (found) {
      found.refs.push(...section.refs.filter((r) => !found.refs.includes(r)));
      found.paragraphs.push(...section.paragraphs);
    } else {
      mergedMethods.push(section);
    }
  }
  if (!mergedMethods.length) {
    mergedMethods.push({ heading: 'Methodology', refs: [], paragraphs: ['No methodology comparison is available yet.'] });
  }

  /* By research question */
  const analysisByPaper = new Map<string, any>();
  for (const paper of papers) if (paper?.id && paper?.analysis) analysisByPaper.set(paper.id, paper.analysis);
  const byResearchQuestion: OutlineSection[] = sources.map((source) => {
    const analysis = analysisByPaper.get(source.paperId);
    const rq = analysis?.researchQuestion && !/^not (stated|described|reported)/i.test(String(analysis.researchQuestion)) ? String(analysis.researchQuestion) : '';
    return {
      heading: rq ? `RQ: ${truncate(rq, 110)}` : `Research question not stated — ${shortTitle(source.title, 70)}`,
      refs: [source.ref],
      paragraphs: [
        rq
          ? `${shortTitle(source.title)} (${source.year || 'n.d.'}) asks: ${truncate(rq, 220)} [${source.ref}]`
          : `${shortTitle(source.title)} (${source.year || 'n.d.'}): research question not stated in the available abstract. Build an AI brief to extract it. [${source.ref}]`,
      ],
    };
  });
  if (!byResearchQuestion.length) byResearchQuestion.push({ heading: 'Research questions', refs: [], paragraphs: ['No included sources yet.'] });

  /* Conflicts as a short note section for the theme outline */
  const conflictSummary = conflicts.slice(0, 3);
  if (conflictSummary.length) {
    byTheme.push({
      heading: 'Where findings diverge',
      refs: [...new Set(conflictSummary.flatMap((c) => (c.positions || []).flatMap((p: any) => p.sourceIds || [])))],
      paragraphs: conflictSummary.map((c) => `${c.topic}: ${String(c.summary || '').replace(/\s+/g, ' ').trim()}`),
      note: 'Divergence here is a reading lead. Check scope, methods, datasets, and time periods before calling findings contradictory.',
    });
  }

  const gapItems = gaps.slice(0, 6).map((g) => ({
    text: String(g.gap || 'Potential gap'),
    refs: Array.isArray(g.sourceIds) ? g.sourceIds : [],
    caution: `Potential gap, not an established fact. ${String(g.rationale || '').replace(/\s+/g, ' ').trim()}`,
  }));

  return {
    generatedAt: new Date().toISOString(),
    caution:
      'Outlines are drafting aids built from the included sources. Gaps are potential gaps only. Verify each claim in the full text before you present it as established.',
    variants: [
      { key: 'themes', label: 'By themes', sections: byTheme },
      { key: 'chronology', label: 'By chronology', sections: byChronology },
      { key: 'methodology', label: 'By methodology', sections: mergedMethods },
      { key: 'researchQuestion', label: 'By research questions', sections: byResearchQuestion },
    ],
    gaps: gapItems,
  };
}

function sourceMethodHeading(methodologies: any[], ref: string): string | null {
  const found = methodologies.find((m) => (m.sourceIds || []).includes(ref));
  if (!found) return null;
  const text = `${found.method || found.approach || ''}`.toLowerCase();
  if (!text || /not (reported|stated|described)|no abstract/.test(text)) return null;
  if (/randomi[sz]ed|trial/.test(text)) return 'Randomized trials and experiments';
  if (/survey|questionnaire|interview|qualitative|case stud/.test(text)) return 'Surveys, interviews, and qualitative studies';
  if (/meta-analys|systematic review|literature review|review/.test(text)) return 'Reviews and meta-analyses';
  if (/benchmark|dataset|experiment|simulation|evaluation/.test(text)) return 'Benchmark and experimental evaluations';
  if (/regression|statistical|observational|cohort|longitudinal/.test(text)) return 'Observational and statistical studies';
  return 'Other empirical approaches';
}

/** Render an outline variant as editable Markdown for the review panel. */
export function outlineVariantToMarkdown(project: any, outline: OutlineData, key: string): string {
  const variant = outline.variants.find((v) => v.key === key) || outline.variants[0];
  if (!variant) return '';
  const lines: string[] = [];
  lines.push(`# ${project?.title || 'Literature review'}`);
  lines.push('', `> Research question: ${project?.question || ''}`, '');
  lines.push(`> Outline organized ${variant.label.replace(/^By /, 'by ')}. ${outline.caution}`, '');
  for (const section of variant.sections) {
    lines.push(`## ${section.heading}`, '');
    for (const paragraph of section.paragraphs) {
      if (String(paragraph || '').trim()) lines.push(`${paragraph} ${section.refs.length ? section.refs.slice(0, 4).map((r) => `[${r}]`).join('') : ''}`.trim(), '');
    }
  }
  if (outline.gaps.length) {
    lines.push('## Potential research gaps (not established)', '');
    for (const gap of outline.gaps) {
      lines.push(`- **${gap.text}** — Potential gap, not an established fact. ${gap.caution.replace(/^Potential gap, not an established fact\.\s*/, '')} ${gap.refs.map((r) => `[${r}]`).join('')}`.trim(), '');
    }
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}
