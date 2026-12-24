import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowUpRight,
  BadgeCheck,
  Check,
  ClipboardCopy,
  Database,
  FileDown,
  FileSearch,
  FileText,
  FlaskConical,
  Highlighter,
  Lightbulb,
  Link2,
  ListChecks,
  Minus,
  Pencil,
  Plus,
  Quote,
  RefreshCw,
  ScanText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  TriangleAlert,
  Unlock,
  LoaderCircle,
  X,
} from 'lucide-react';
import type { CitationStyle, EvidenceRecord, EvidenceType, Paper, PaperAnalysis, VerificationStatus } from '../types';
import { copyToClipboard, formatAuthors, listify, paperCitation, truncate } from '../lib/utils';
import { CITATION_STYLES, CITATION_STYLE_NOTE } from '../lib/citations';
import { CollapseButton } from './PanelChrome';

interface PaperPanelProps {
  paper: Paper;
  evidence: EvidenceRecord[];
  citationStyle: CitationStyle;
  onCitationStyleChange: (style: CitationStyle) => void;
  onAnalyze: (paper: Paper, mode: 'ai' | 'scan') => void;
  onExtractText: (paper: Paper, refresh?: boolean) => void;
  onToggleIncluded: (paper: Paper, included: boolean) => void;
  onPaperFeedback: (
    paper: Paper,
    input: { action: 'rate' | 'correct' | 'save' | 'reject'; rating?: number | 'up' | 'down'; note?: string; relevant?: boolean },
  ) => Promise<boolean>;
  onCorrectAnalysis: (paper: Paper, corrections: Record<string, string>, note: string) => Promise<boolean>;
  onRemove: (paper: Paper) => void;
  onDiscoverCitations: (paper: Paper, direction: 'citations' | 'references') => void;
  onAddEvidence: (paper: Paper, input: { claim: string; supportingPassage: string; location: string; evidenceType: string }) => Promise<boolean>;
  onUpdateEvidence: (evidenceId: string, input: { verificationStatus?: VerificationStatus; highlighted?: boolean }) => void;
  onRemoveEvidence: (evidenceId: string) => void;
  busy: boolean;
  extracting?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

function isNotStated(text: string): boolean {
  return /^not (stated|described|reported)|^no abstract available/i.test(String(text || '').trim());
}

const EVIDENCE_TYPE_LABELS: Record<string, string> = {
  finding: 'Finding',
  methodology: 'Methodology',
  dataset: 'Dataset',
  sample: 'Sample size',
  limitation: 'Limitation',
  hypothesis: 'Hypothesis',
  research_question: 'Research question',
  conclusion: 'Conclusion',
  future_research: 'Future research',
  contribution: 'Contribution',
};

const TYPE_OPTIONS: { value: EvidenceType; label: string }[] = [
  { value: 'finding', label: 'Finding' },
  { value: 'methodology', label: 'Methodology' },
  { value: 'dataset', label: 'Dataset' },
  { value: 'sample', label: 'Sample size' },
  { value: 'limitation', label: 'Limitation' },
  { value: 'hypothesis', label: 'Hypothesis' },
  { value: 'research_question', label: 'Research question' },
  { value: 'conclusion', label: 'Conclusion' },
  { value: 'future_research', label: 'Future research' },
  { value: 'contribution', label: 'Contribution' },
];

function verificationLabel(status: string): string {
  if (status === 'verified') return 'Passage verified in text';
  if (status === 'user_confirmed') return 'Confirmed by you';
  if (status === 'rejected') return 'Rejected';
  return 'Unverified';
}

function ScanView({ analysis, onAnalyze, busy, hasAbstract }: { analysis: PaperAnalysis | null; onAnalyze: () => void; busy: boolean; hasAbstract: boolean }) {
  if (!analysis) {
    return (
      <div className="ai-empty">
        <span className="ai-empty-icon">
          <ScanText size={22} />
        </span>
        <h4>Scan the abstract for method and finding signals</h4>
        <p>This scan quotes sentences from the abstract. It adds no facts.</p>
        <button type="button" className="btn btn-secondary" onClick={onAnalyze} disabled={busy}>
          <ScanText size={15} /> Scan abstract
        </button>
      </div>
    );
  }

  const groups = [
    { key: 'methods', label: 'Method signals', icon: FlaskConical, items: listify(analysis.methods) },
    { key: 'data', label: 'Data & measures', icon: Database, items: listify(analysis.dataAndMeasures) },
    { key: 'findings', label: 'Reported findings', icon: ListChecks, items: listify(analysis.findings) },
    { key: 'limitations', label: 'Stated limitations', icon: TriangleAlert, items: listify(analysis.limitations) },
  ];

  return (
    <div className="scan-view">
      <div className="analysis-banner">
        <span className="mode-badge mode-scan">
          <ScanText size={13} /> Evidence scan
        </span>
        <span>Verbatim sentences from the available abstract.</span>
      </div>

      {analysis.incompleteReason && <div className="incomplete-note"><ShieldAlert size={14} /> {analysis.incompleteReason}</div>}

      <div className="analysis-card">
        <h4>
          <Quote size={14} /> Abstract summary
        </h4>
        <p>{analysis.summary}</p>
      </div>

      {hasAbstract ? (
        <div className="cue-grid">
          {groups.map((group) => {
            const Icon = group.icon;
            return (
              <div key={group.key} className={`cue-card ${group.items.length ? '' : 'cue-empty'}`}>
                <h5>
                  <Icon size={14} /> {group.label}
                </h5>
                {group.items.length ? (
                  group.items.map((item, index) => (
                    <blockquote key={index} className="signal-quote">
                      “{item}”
                    </blockquote>
                  ))
                ) : (
                  <p className="cue-none">No direct signal found in the abstract.</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="no-abstract compact">
          <FileText size={16} />
          <p>This record has no abstract, so there are no abstract signals to quote.</p>
        </div>
      )}

      {analysis.keywords && analysis.keywords.length > 0 && (
        <div className="keyword-row">
          <span className="mini-label">Index topic labels</span>
          <div className="topic-chips">
            {analysis.keywords.map((keyword) => (
              <span key={keyword} className="topic-chip">
                {keyword}
              </span>
            ))}
          </div>
        </div>
      )}

      {analysis.note && <p className="analysis-note">{analysis.note}</p>}
    </div>
  );
}

function AnalysisField({ label, icon: Icon, value }: { label: string; icon: typeof Target; value: string | string[] | undefined }) {
  const items = listify(value);
  if (!items.length) return null;
  return (
    <div className="ai-field">
      <h5>
        <Icon size={14} /> {label}
      </h5>
      {items.map((item, index) => (
        <p key={index} className={isNotStated(item) ? 'ai-muted' : ''}>
          {item}
        </p>
      ))}
    </div>
  );
}

function ListEvidence({ label, icon: Icon, items, tone = '' }: { label: string; icon: typeof Target; items: string[] | undefined; tone?: string }) {
  const list = (items || []).filter(Boolean);
  if (!list.length) return null;
  return (
    <div className="ai-field">
      <h5>
        <Icon size={14} /> {label}
      </h5>
      <ul className={`ai-list ${tone}`}>
        {list.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function AiView({ analysis, hasFullText }: { analysis: PaperAnalysis; hasFullText?: boolean }) {
  const keywords = analysis.keywords || [];
  const claims = analysis.claims || [];
  const basisLabel = analysis.basis === 'full-text' ? 'Full text + abstract' : analysis.basis === 'abstract' ? 'Abstract only' : 'Metadata only';
  return (
    <div className="ai-view">
      <div className="analysis-banner">
        <span className="mode-badge mode-ai">
          <Sparkles size={13} /> AI brief
        </span>
        <span>Basis: {basisLabel}.</span>
      </div>

      {analysis.incomplete && (
        <div className="incomplete-note" role="status">
          <ShieldAlert size={15} aria-hidden="true" />
          <div>
            <strong>Incomplete analysis.</strong> {analysis.incompleteReason || 'The full text was not available. This brief uses the abstract only.'}
            {!hasFullText && ' Extract the full text to fill in methods, sample size, and limitations.'}
          </div>
        </div>
      )}

      <div className="analysis-card ai-summary">
        <h4>
          <Sparkles size={14} /> Summary
        </h4>
        <p>{analysis.summary}</p>
      </div>

      <div className="ai-grid">
        <AnalysisField label="Research question" icon={Target} value={analysis.researchQuestion} />
        <AnalysisField label="Hypothesis" icon={Lightbulb} value={analysis.hypothesis} />
        <AnalysisField label="Methodology" icon={FlaskConical} value={analysis.methodology} />
        <AnalysisField label="Dataset" icon={Database} value={analysis.dataset} />
        <AnalysisField label="Sample size" icon={ListChecks} value={analysis.sampleSize} />
      </div>

      <ListEvidence label="Main findings" icon={ListChecks} items={analysis.mainFindings?.length ? analysis.mainFindings : analysis.findings} tone="tone-moss" />
      <ListEvidence label="Limitations" icon={TriangleAlert} items={analysis.limitations} tone="tone-amber" />
      <AnalysisField label="Conclusion" icon={BadgeCheck} value={analysis.conclusion} />
      <ListEvidence label="Future research directions" icon={Target} items={analysis.futureDirections} tone="tone-purple" />
      <ListEvidence label="Contributions" icon={Check} items={analysis.contributions} tone="tone-purple" />

      {claims.length > 0 && (
        <div className="claims-block">
          <h5>
            <Quote size={14} /> Claims and source locations
          </h5>
          <ul className="claim-list">
            {claims.map((claim, index) => (
              <li key={index} className="claim-item">
                <div className="claim-top">
                  <span className="claim-type">{EVIDENCE_TYPE_LABELS[claim.field] || claim.field}</span>
                  {claim.sourceLocation && <span className="claim-location">{claim.sourceLocation}</span>}
                </div>
                <p className="claim-text">{claim.claim}</p>
                {claim.supportingPassage && <blockquote className="claim-passage">“{claim.supportingPassage}”</blockquote>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {keywords.length > 0 && (
        <div className="keyword-row">
          <span className="mini-label">Keywords</span>
          <div className="topic-chips">
            {keywords.map((keyword) => (
              <span key={keyword} className="topic-chip">
                {keyword}
              </span>
            ))}
          </div>
        </div>
      )}

      {analysis.note && <p className="analysis-note">{analysis.note}</p>}
    </div>
  );
}

function EvidenceTab({
  paper,
  evidence,
  busy,
  onAddEvidence,
  onUpdateEvidence,
  onRemoveEvidence,
}: {
  paper: Paper;
  evidence: EvidenceRecord[];
  busy: boolean;
  onAddEvidence: PaperPanelProps['onAddEvidence'];
  onUpdateEvidence: PaperPanelProps['onUpdateEvidence'];
  onRemoveEvidence: PaperPanelProps['onRemoveEvidence'];
}) {
  const [claim, setClaim] = useState('');
  const [passage, setPassage] = useState('');
  const [location, setLocation] = useState('Abstract');
  const [type, setType] = useState<EvidenceType>('finding');
  const [saving, setSaving] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || saving || claim.trim().length < 3) return;
    setSaving(true);
    const ok = await onAddEvidence(paper, {
      claim: claim.trim(),
      supportingPassage: passage.trim(),
      location: location.trim(),
      evidenceType: type,
    });
    setSaving(false);
    if (ok) {
      setClaim('');
      setPassage('');
      setLocation('Abstract');
    }
  };

  return (
    <div className="evidence-tab">
      <div className="analysis-banner">
        <span className="mode-badge mode-scan">
          <ShieldCheck size={13} /> Evidence records
        </span>
        <span>Source text stays separate from AI interpretation. Verification checks the quote against the abstract or saved full text.</span>
      </div>

      {evidence.length === 0 ? (
        <div className="ai-empty">
          <span className="ai-empty-icon">
            <ShieldCheck size={22} />
          </span>
          <h4>No evidence records for this paper yet</h4>
          <p>Run an AI brief or abstract scan to extract evidence. You can also add your own record below.</p>
        </div>
      ) : (
        <ul className="evidence-list">
          {evidence.map((record) => (
            <li key={record.id} className={`evidence-item ${record.highlighted ? 'highlighted' : ''}`}>
              <div className="evidence-top">
                <span className="claim-type">{EVIDENCE_TYPE_LABELS[record.evidenceType] || record.evidenceType}</span>
                <span className={`verify-badge verify-${record.verificationStatus}`}>{verificationLabel(record.verificationStatus)}</span>
                <span className={`origin-badge origin-${record.origin}`}>
                  {record.origin === 'user' ? 'Added by you' : record.origin === 'scan' ? 'Abstract scan' : 'AI interpretation'}
                </span>
                {record.pageNumber ? <span className="claim-location">p. {record.pageNumber}</span> : record.section ? <span className="claim-location">{record.section}</span> : null}
                <span className="evidence-confidence" title="Extraction confidence (estimated)">
                  {Math.round((record.extractionConfidence || 0) * 100)}% confidence
                </span>
              </div>
              <div className="evidence-split">
                <div className="evidence-part">
                  <span className="mini-label">{record.origin === 'ai' ? 'AI interpretation (claim)' : 'Claim'}</span>
                  <p className="claim-text">{record.claim}</p>
                </div>
                <div className="evidence-part evidence-source">
                  <span className="mini-label">Source text (supporting passage)</span>
                  {record.supportingPassage ? (
                    <blockquote className="claim-passage">“{record.supportingPassage}”</blockquote>
                  ) : (
                    <p className="ai-muted">No supporting passage was supplied.</p>
                  )}
                </div>
              </div>
              <div className="evidence-actions">
                {record.verificationStatus !== 'verified' && record.verificationStatus !== 'rejected' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdateEvidence(record.id, { verificationStatus: 'verified' })} disabled={busy}>
                    <ShieldCheck size={13} /> Verify passage
                  </button>
                )}
                {record.verificationStatus !== 'user_confirmed' && record.verificationStatus !== 'rejected' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdateEvidence(record.id, { verificationStatus: 'user_confirmed' })} disabled={busy}>
                    <BadgeCheck size={13} /> Confirm source
                  </button>
                )}
                {record.verificationStatus !== 'rejected' && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onUpdateEvidence(record.id, { verificationStatus: 'rejected' })} disabled={busy}>
                    <X size={13} /> Reject
                  </button>
                )}
                <button
                  type="button"
                  className={`btn btn-secondary btn-sm ${record.highlighted ? 'btn-active' : ''}`}
                  onClick={() => onUpdateEvidence(record.id, { highlighted: !record.highlighted })}
                  disabled={busy}
                  aria-pressed={record.highlighted}
                >
                  <Highlighter size={13} /> {record.highlighted ? 'Highlighted' : 'Highlight'}
                </button>
                <button type="button" className="btn btn-ghost btn-sm danger-ghost" onClick={() => onRemoveEvidence(record.id)} disabled={busy}>
                  <Trash2 size={13} /> Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="evidence-form" onSubmit={submit}>
        <h5>
          <Plus size={14} /> Add evidence manually
        </h5>
        <div className="form-grid-2">
          <label className="field field-compact">
            <span>Evidence type</span>
            <select value={type} onChange={(event) => setType(event.target.value as EvidenceType)}>
              {TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field field-compact">
            <span>Location</span>
            <input type="text" value={location} onChange={(event) => setLocation(event.target.value)} placeholder="Abstract, p. 4, Methods" maxLength={120} />
          </label>
        </div>
        <label className="field field-compact">
          <span>Claim (your interpretation or extracted claim)</span>
          <textarea value={claim} onChange={(event) => setClaim(event.target.value)} rows={2} maxLength={600} placeholder="What does this paper show?" />
        </label>
        <label className="field field-compact">
          <span>Supporting passage (exact words from the paper)</span>
          <textarea value={passage} onChange={(event) => setPassage(event.target.value)} rows={2} maxLength={600} placeholder="Paste the exact sentence from the abstract or full text." />
        </label>
        <div className="evidence-form-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || saving || claim.trim().length < 3}>
            {saving ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />} Save evidence
          </button>
          <span className="filter-hint">The passage is checked against the saved text. A match marks the record as verified.</span>
        </div>
      </form>
    </div>
  );
}

const CORRECTION_FIELDS: { value: string; label: string }[] = [
  { value: 'summary', label: 'Summary' },
  { value: 'researchQuestion', label: 'Research question' },
  { value: 'methodology', label: 'Methodology' },
  { value: 'dataset', label: 'Dataset' },
  { value: 'sampleSize', label: 'Sample size' },
  { value: 'conclusion', label: 'Conclusion' },
  { value: 'mainFindings', label: 'Main findings (one per line)' },
  { value: 'limitations', label: 'Limitations (one per line)' },
];

function currentFieldValue(analysis: PaperAnalysis, field: string): string {
  const value = (analysis as unknown as Record<string, unknown>)[field];
  if (Array.isArray(value)) return value.map(String).join('\n');
  return typeof value === 'string' ? value : '';
}

/** Explicit feedback for adaptive learning: rating, paper correction, and AI brief correction. */
function PaperFeedbackBox({
  paper,
  busy,
  onPaperFeedback,
  onCorrectAnalysis,
}: {
  paper: Paper;
  busy: boolean;
  onPaperFeedback: PaperPanelProps['onPaperFeedback'];
  onCorrectAnalysis: PaperPanelProps['onCorrectAnalysis'];
}) {
  const [note, setNote] = useState('');
  const [sending, setSending] = useState('');
  const [showCorrection, setShowCorrection] = useState(false);
  const [field, setField] = useState('methodology');
  const [corrected, setCorrected] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const analysis = paper.analysis;
  const isAi = analysis?.mode === 'ai';

  const openCorrection = () => {
    const next = !showCorrection;
    setShowCorrection(next);
    if (next && analysis) {
      const first = CORRECTION_FIELDS.some((item) => item.value === field) ? field : 'methodology';
      setField(first);
      setCorrected(currentFieldValue(analysis, first));
    }
  };

  const rate = async (rating: 'up' | 'down') => {
    if (busy || sending) return;
    setSending(rating);
    const ok = await onPaperFeedback(paper, { action: 'rate', rating, note: note.trim() });
    setSending('');
    if (ok) setNote('');
  };

  const saveCorrection = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || sending || !corrected.trim()) return;
    setSending('analysis');
    const ok = await onCorrectAnalysis(paper, { [field]: corrected.trim() }, correctionNote.trim());
    setSending('');
    if (ok) {
      setCorrectionNote('');
      setShowCorrection(false);
    }
  };

  return (
    <div className="paper-citation-box paper-feedback-box">
      <div className="subhead">
        <span>Adaptive feedback</span>
        <span className="subhead-note">Learns for this project only.</span>
      </div>
      <div className="citation-controls paper-feedback-rating">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => rate('up')} disabled={busy || Boolean(sending)}>
          {sending === 'up' ? <LoaderCircle size={14} className="spin" /> : <ThumbsUp size={14} />} Relevant
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => rate('down')} disabled={busy || Boolean(sending)}>
          {sending === 'down' ? <LoaderCircle size={14} className="spin" /> : <ThumbsDown size={14} />} Not relevant
        </button>
        <input
          type="text"
          className="paper-feedback-note"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder="Optional note (for example: exclude surveys)"
          maxLength={300}
          aria-label="Feedback note"
        />
      </div>
      <p className="citation-note">
        Ratings and notes update learned preferences in this project. They change search, ranking, and synthesis context.
      </p>
      {isAi && analysis && (
        <div className="paper-feedback-correct">
          <button type="button" className="btn btn-ghost btn-sm" onClick={openCorrection} disabled={busy} aria-expanded={showCorrection}>
            <Pencil size={14} /> {showCorrection ? 'Close AI brief correction' : 'Correct the AI brief'}
          </button>
          {showCorrection && (
            <form className="paper-feedback-form" onSubmit={saveCorrection}>
              <label className="field field-compact">
                <span>Field to correct</span>
                <select
                  value={field}
                  onChange={(event) => {
                    const next = event.target.value;
                    setField(next);
                    setCorrected(currentFieldValue(analysis, next));
                  }}
                >
                  {CORRECTION_FIELDS.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field field-compact">
                <span>Corrected value</span>
                <textarea value={corrected} onChange={(event) => setCorrected(event.target.value)} rows={field === 'summary' ? 3 : 2} maxLength={900} />
              </label>
              <label className="field field-compact">
                <span>Note for future briefs (optional)</span>
                <input type="text" value={correctionNote} onChange={(event) => setCorrectionNote(event.target.value)} maxLength={300} placeholder="Why was this wrong?" />
              </label>
              <div className="citation-controls">
                <button type="submit" className="btn btn-primary btn-sm" disabled={busy || Boolean(sending) || !corrected.trim()}>
                  {sending === 'analysis' ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Save correction
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function PaperPanelEmpty() {
  return (
    <>
      <header className="panel-head paper-head">
        <div>
          <h2>Paper details</h2>
        </div>
      </header>
      <div className="paper-empty">
        <div className="empty-icon">
          <FileSearch size={24} />
        </div>
        <h3>Select a source to analyze</h3>
        <p>Pick a paper from the library. You can read its abstract, scan for method and finding signals, or build an AI brief.</p>
      </div>
    </>
  );
}

export function PaperPanel({
  paper,
  evidence,
  citationStyle,
  onCitationStyleChange,
  onAnalyze,
  onExtractText,
  onToggleIncluded,
  onPaperFeedback,
  onCorrectAnalysis,
  onRemove,
  onDiscoverCitations,
  onAddEvidence,
  onUpdateEvidence,
  onRemoveEvidence,
  busy,
  extracting = false,
  collapsed = false,
  onToggleCollapse,
}: PaperPanelProps) {
  const analysis = paper.analysis;
  const [tab, setTab] = useState<'scan' | 'ai' | 'evidence'>(analysis?.mode === 'ai' ? 'ai' : 'scan');
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');

  useEffect(() => {
    setTab(paper.analysis?.mode === 'ai' ? 'ai' : 'scan');
    setCopied('idle');
  }, [paper.id, paper.analysis?.mode, paper.analysis?.generatedAt]);

  const hasAbstract = paper.abstract.trim().length >= 30;
  const isAi = paper.analysisMode === 'ai' && analysis?.mode === 'ai';
  const paperEvidence = evidence.filter((record) => record.paperId === paper.id);
  const openEvidence = paperEvidence.filter((record) => record.verificationStatus !== 'rejected').length;
  const ext = paper.externalIds || {};
  const canDiscoverCitations = Boolean(paper.doi || ext.openalexId || ext.semanticScholar || ext.arxivId);

  const copyCitation = async () => {
    const ok = await copyToClipboard(paperCitation(paper, citationStyle));
    setCopied(ok ? 'done' : 'failed');
    if (ok) window.setTimeout(() => setCopied('idle'), 2200);
  };

  return (
    <>
      <header className="panel-head paper-head">
        <div>
          <h2>Paper details</h2>
        </div>
        <div className="paper-head-actions">
          {paper.url && (
            <a className="btn btn-secondary btn-sm" href={paper.url} target="_blank" rel="noreferrer">
              Source <ArrowUpRight size={14} />
            </a>
          )}
          {paper.pdfUrl && (
            <a className="btn btn-secondary btn-sm" href={paper.pdfUrl} target="_blank" rel="noreferrer">
              PDF <ArrowUpRight size={14} />
            </a>
          )}
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="paper reader" />}
        </div>
      </header>

      <div className="panel-scroll paper-scroll">
        <div className="paper-identity">
          <div className="paper-card-tags">
            <span className={`pub-badge ${paper.publicationStatus === 'peer-reviewed' ? 'pub-peer' : paper.publicationStatus === 'preprint' ? 'pub-preprint' : 'pub-unknown'}`}>
              {paper.publicationStatus === 'peer-reviewed' ? <ShieldCheck size={11} /> : null}
              {paper.publicationStatus === 'peer-reviewed' ? 'Peer-reviewed' : paper.publicationStatus === 'preprint' ? 'Preprint' : 'Status unknown'}
            </span>
            <span className={`state-badge ${paper.included ? 'state-included' : 'state-candidate'}`}>
              {paper.included ? 'Included in synthesis' : 'Candidate'}
            </span>
            {paper.openAccess && (
              <span className="oa-badge">
                <Unlock size={11} /> Open access
              </span>
            )}
          </div>
          <h2 className="paper-title">{paper.title}</h2>
          <p className="paper-detail-authors">{formatAuthors(paper.authors, 8)}</p>
          <div className="paper-detail-meta">
            <span>{paper.year || 'Year not listed'}</span>
            {paper.venue && <span>{paper.venue}</span>}
            <span>
              <Quote size={12} /> {Number(paper.citedByCount || 0).toLocaleString()} citations
            </span>
          </div>
          {paper.doi && (
            <a className="doi-link" href={`https://doi.org/${paper.doi}`} target="_blank" rel="noreferrer">
              doi:{paper.doi} <ArrowUpRight size={12} />
            </a>
          )}
          {paper.topics.length > 0 && (
            <div className="topic-chips paper-topics">
              {paper.topics.map((topic) => (
                <span key={topic} className="topic-chip">
                  {topic}
                </span>
              ))}
            </div>
          )}
          {!paper.included && paper.rejectionReason && <p className="paper-reject-reason">Rejected: {paper.rejectionReason}</p>}
        </div>

        <div className="paper-abstract">
          <div className="subhead">
            <span>Abstract</span>
            <span className="subhead-note">From the index record</span>
          </div>
          {paper.abstract.trim() ? (
            <blockquote className="abstract-text">{truncate(paper.abstract, 1600)}</blockquote>
          ) : (
            <div className="no-abstract">
              <FileText size={16} />
              <p>No abstract is available in the open indexes for this record. Open the source link to read the paper.</p>
            </div>
          )}
        </div>

        {(paper.pdfUrl || paper.hasFullText) && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-solid border-white/10 bg-white/[0.03] px-4 py-3.5">
            <div className="flex min-w-0 items-start gap-3">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-sm bg-white/[0.06] text-[var(--text-2)]">
                <FileDown size={16} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-[13px] font-semibold text-[var(--text)]">Full text</strong>
                  {paper.hasFullText ? (
                    <span className="rounded-sm border border-solid border-white/10 bg-white/[0.04] px-2 py-1 text-[10px] font-medium text-[var(--text-2)]">
                      Saved{paper.fullTextPages ? ` (${paper.fullTextPages} pages)` : ''}
                    </span>
                  ) : (
                    <span className="rounded-sm border border-solid border-white/10 bg-transparent px-2 py-1 text-[10px] font-medium text-white/50">
                      Not extracted
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[var(--text-2)]">
                  {paper.hasFullText
                    ? 'This paper’s text was saved from the PDF. AI briefs use page labels to show where a claim comes from.'
                    : 'Download the open PDF and save its text for AI briefs and evidence.'}
                </p>
              </div>
            </div>
            {paper.pdfUrl && (
              <button
                type="button"
                className="btn btn-secondary btn-sm shrink-0"
                onClick={() => onExtractText(paper, Boolean(paper.hasFullText))}
                disabled={busy || extracting}
              >
                {extracting ? <LoaderCircle size={14} className="spin" /> : paper.hasFullText ? <RefreshCw size={14} /> : <FileDown size={14} />}
                {extracting ? 'Extracting…' : paper.hasFullText ? 'Extract again' : 'Extract full text'}
              </button>
            )}
          </div>
        )}

        <div className="paper-analysis">
          <div className="paper-tabs" role="tablist" aria-label="Paper analysis">
            <button type="button" role="tab" aria-selected={tab === 'scan'} className={`paper-tab ${tab === 'scan' ? 'active' : ''}`} onClick={() => setTab('scan')}>
              <ScanText size={14} /> Evidence scan
            </button>
            <button type="button" role="tab" aria-selected={tab === 'ai'} className={`paper-tab ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>
              <Sparkles size={14} /> AI brief {isAi && <span className="tab-dot" aria-label="AI brief ready" />}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'evidence'} className={`paper-tab ${tab === 'evidence' ? 'active' : ''}`} onClick={() => setTab('evidence')}>
              <ShieldCheck size={14} /> Evidence <span className="tab-count">{openEvidence}</span>
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm paper-analyze-btn"
              onClick={() => onAnalyze(paper, 'ai')}
              disabled={busy || !(hasAbstract || paper.hasFullText)}
              title={
                hasAbstract || paper.hasFullText
                  ? paper.hasFullText
                    ? 'Build a brief from this paper’s abstract, metadata, and saved full text.'
                    : 'Build a brief from this paper’s abstract and metadata (analysis marked incomplete). Extract the full text first to add more evidence.'
                  : 'No abstract or full text is available for AI analysis.'
              }
            >
              {busy ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />}
              {isAi ? 'Refresh AI brief' : 'Build AI brief'}
            </button>
          </div>

          {tab === 'scan' && <ScanView analysis={analysis} onAnalyze={() => onAnalyze(paper, 'scan')} busy={busy} hasAbstract={hasAbstract} />}

          {tab === 'ai' &&
            (isAi && analysis ? (
              <AiView analysis={analysis} hasFullText={Boolean(paper.hasFullText)} />
            ) : (
              <div className="ai-empty">
                <span className="ai-empty-icon">
                  <Sparkles size={22} />
                </span>
                <h4>Get a structured brief from this source</h4>
                <p>
                  The AI reads this paper’s title, metadata, and abstract{paper.hasFullText ? ', plus the saved full text' : ''}. It returns research
                  question, hypothesis, methodology, dataset, sample size, findings, limitations, conclusion, and future directions. Claims keep their source
                  location. Missing details are marked “not stated” instead of guessed.
                </p>
                <button type="button" className="btn btn-primary" onClick={() => onAnalyze(paper, 'ai')} disabled={busy || !(hasAbstract || paper.hasFullText)}>
                  {busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}
                  {hasAbstract || paper.hasFullText ? 'Build AI brief' : 'No text to analyze'}
                </button>
                <small>
                  {hasAbstract || paper.hasFullText
                    ? paper.hasFullText
                      ? 'Full text is available.'
                      : 'Without full text, the brief is marked incomplete.'
                    : 'Open the source link to read the full paper.'}
                </small>
              </div>
            ))}

          {tab === 'evidence' && (
            <EvidenceTab
              paper={paper}
              evidence={paperEvidence}
              busy={busy}
              onAddEvidence={onAddEvidence}
              onUpdateEvidence={onUpdateEvidence}
              onRemoveEvidence={onRemoveEvidence}
            />
          )}
        </div>

        <PaperFeedbackBox paper={paper} busy={busy} onPaperFeedback={onPaperFeedback} onCorrectAnalysis={onCorrectAnalysis} />

        <div className="paper-citation-box">
          <div className="subhead">
            <span>Cite this source</span>
            <span className="subhead-note">From the index record</span>
          </div>
          <div className="citation-controls">
            <label className="field field-compact">
              <span className="sr-only">Citation style</span>
              <select value={citationStyle} onChange={(event) => onCitationStyleChange(event.target.value as CitationStyle)} aria-label="Citation style">
                {CITATION_STYLES.map((style) => (
                  <option key={style.key} value={style.key}>
                    {style.label}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-secondary btn-sm" onClick={copyCitation} disabled={busy}>
              {copied === 'done' ? <Check size={14} /> : <ClipboardCopy size={14} />}
              {copied === 'done' ? 'Citation copied' : copied === 'failed' ? 'Copy failed' : 'Copy citation'}
            </button>
          </div>
          <p className="citation-preview">{paperCitation(paper, citationStyle)}</p>
          <p className="citation-note">{CITATION_STYLE_NOTE}</p>
        </div>

        <div className="paper-citation-box">
          <div className="subhead">
            <span>Citation discovery</span>
            <span className="subhead-note">Linked records</span>
          </div>
          <div className="citation-controls">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDiscoverCitations(paper, 'citations')} disabled={busy || !canDiscoverCitations}>
              <Link2 size={14} /> Find citing papers
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDiscoverCitations(paper, 'references')} disabled={busy || !canDiscoverCitations}>
              <Link2 size={14} /> Find references
            </button>
          </div>
          <p className="citation-note">
            Adds real records that cite this paper, or that this paper cites, to the library. New records are deduplicated before they are added.
          </p>
        </div>

        <div className="paper-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onToggleIncluded(paper, !paper.included)} disabled={busy}>
            {paper.included ? <Minus size={14} /> : <Plus size={14} />}
            {paper.included ? 'Move to candidates' : 'Include in synthesis'}
          </button>
          <button type="button" className="btn btn-ghost btn-sm danger-ghost" onClick={() => onRemove(paper)} disabled={busy}>
            <Trash2 size={14} /> Remove
          </button>
        </div>
      </div>
    </>
  );
}
