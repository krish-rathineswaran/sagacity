import {
  ArrowRight,
  BookOpenCheck,
  Info,
  Maximize2,
  PenLine,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sparkles,
  Split,
  Waypoints,
} from 'lucide-react';
import type { Project, Stance, Synthesis } from '../types';
import { cleanActivityText, stanceLabel, truncate } from '../lib/utils';
import { CitationText, CiteRefs } from '../components/CitationText';
import { ExpandableCards } from '../components/expandable-cards';
import { VisualizationPanel } from './VisualizationPanel';
import { CollapseButton } from './PanelChrome';

const RELATION_LABELS: Record<string, string> = {
  supports: 'Supports',
  contradicts: 'Contradicts',
  extends: 'Extends',
  replicates: 'Replicates',
  challenges: 'Challenges',
  related: 'Related',
};

interface SynthesisPanelProps {
  project: Project;
  synthesis: Synthesis | null;
  includedCount: number;
  busy: boolean;
  onRebuild: () => void;
  onOpenPaper: (paperId: string) => void;
  onGoReview: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

function stanceKey(stance: Stance | string): string {
  if (stance === 'supports' || stance === 'challenges' || stance === 'qualifies') return stance;
  return 'mixed';
}

function ExpandHint() {
  return (
    <span className="xpc-open-hint">
      Expand <Maximize2 size={11} aria-hidden="true" />
    </span>
  );
}

export function SynthesisPanel({ project, synthesis, includedCount, busy, onRebuild, onOpenPaper, onGoReview, collapsed = false, onToggleCollapse }: SynthesisPanelProps) {
  if (!synthesis) {
    return (
      <>
        <header className="panel-head synthesis-head">
          <div>
            <h2>What the evidence says</h2>
          </div>
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="synthesis" />}
        </header>
        <div className="panel-scroll synthesis-scroll">
          <div className="synth-empty">
            <div className="synth-empty-orb" aria-hidden="true">
              <Sparkles size={26} />
            </div>
            <h3>Turn included sources into a cited synthesis</h3>
            <p>Compare up to {project.maxSources} included sources. Each claim links to a real source.</p>
            <button type="button" className="btn btn-primary btn-lg" onClick={onRebuild} disabled={busy || includedCount === 0}>
              {busy ? <RefreshCw size={17} className="spin" /> : <Sparkles size={17} />}
              {busy ? 'Building synthesis…' : includedCount === 0 ? 'Include a source first' : 'Build synthesis'}
            </button>
            {includedCount === 0 && <p className="synth-empty-note">Include a source in Discovery first.</p>}
          </div>
        </div>
      </>
    );
  }

  const payload = synthesis.payload;
  const sources = payload.sources || [];
  const stats = payload.stats;
  const yearText =
    stats.yearMin && stats.yearMax
      ? stats.yearMin === stats.yearMax
        ? `${stats.yearMin}`
        : `${stats.yearMin}–${stats.yearMax}`
      : 'years vary';
  const isAi = synthesis.mode === 'ai';
  const relations = payload.relations || [];
  const themeItems = payload.themes.map((theme, index) => ({
    id: `theme-${index}`,
    label: `Theme: ${theme.title}`,
    card: (
      <>
        <span className="xpc-kicker">Theme {String(index + 1).padStart(2, '0')}</span>
        <h4 className="xpc-title">{theme.title}</h4>
        <p className="xpc-preview">{truncate(theme.summary, 120)}</p>
        <span className="xpc-foot">
          <span>{theme.sourceIds.join(', ')}</span>
          <ExpandHint />
        </span>
      </>
    ),
    expanded: (
      <>
        <span className="xpc-kicker">Theme {String(index + 1).padStart(2, '0')}</span>
        <h3 className="xpc-dialog-title">{theme.title}</h3>
        <p className="xpc-dialog-copy">
          <CitationText text={theme.summary} sources={sources} onCite={onOpenPaper} />
        </p>
        <CiteRefs refs={theme.sourceIds} sources={sources} onCite={onOpenPaper} />
      </>
    ),
  }));

  const cell = (value: string | undefined) =>
    value && value !== 'Not stated' ? <CitationText text={value} sources={sources} onCite={onOpenPaper} /> : <span className="cell-none">Not stated</span>;

  const methodItems = payload.methodologies.map((method, index) => {
    const authorLimits = (method.authorLimitations || []).filter(Boolean);
    const reviewer = (method.reviewerConcerns || []).filter(Boolean);
    const strengths = method.strengths && method.strengths !== 'Not stated' ? method.strengths : '';
    return {
      id: `method-${index}`,
      label: `Study: ${method.name}`,
      card: (
        <>
          <span className="xpc-kicker">Study {String(index + 1).padStart(2, '0')}</span>
          <h4 className="xpc-title">{truncate(method.name, 84)}</h4>
          <p className="xpc-preview">{truncate(method.method || method.approach || 'Method not stated', 110)}</p>
          <span className="xpc-foot">
            <span>{method.sourceIds.join(', ')}</span>
            <ExpandHint />
          </span>
        </>
      ),
      expanded: (
        <>
          <span className="xpc-kicker">Study {String(index + 1).padStart(2, '0')}</span>
          <h3 className="xpc-dialog-title">{method.name}</h3>
          <CiteRefs refs={method.sourceIds} sources={sources} onCite={onOpenPaper} />
          <dl className="xpc-facts">
            <div>
              <dt>Method</dt>
              <dd>{cell(method.method || method.approach)}</dd>
            </div>
            <div>
              <dt>Dataset</dt>
              <dd>{cell(method.dataset)}</dd>
            </div>
            <div>
              <dt>Sample</dt>
              <dd>{cell(method.sampleSize)}</dd>
            </div>
            <div>
              <dt>Variables</dt>
              <dd>{cell(method.variables)}</dd>
            </div>
            {strengths && (
              <div>
                <dt>Strengths</dt>
                <dd>{cell(strengths)}</dd>
              </div>
            )}
            <div>
              <dt>Author limits</dt>
              <dd>
                {authorLimits.length ? (
                  <ul>
                    {authorLimits.map((item, i) => (
                      <li key={i}>
                        <CitationText text={item} sources={sources} onCite={onOpenPaper} />
                      </li>
                    ))}
                  </ul>
                ) : method.limitations && method.limitations !== 'Not stated' ? (
                  <CitationText text={method.limitations} sources={sources} onCite={onOpenPaper} />
                ) : (
                  <span className="cell-none">Not stated</span>
                )}
              </dd>
            </div>
            <div>
              <dt>Reviewer concerns</dt>
              <dd>
                {reviewer.length ? (
                  <ul>
                    {reviewer.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="cell-none">None noted</span>
                )}
              </dd>
            </div>
          </dl>
          <p className="xpc-dialog-note">Reviewer concerns are not author-acknowledged. Read the full text before you rely on this comparison.</p>
        </>
      ),
    };
  });

  const relationItems = relations.map((relation, index) => {
    const label = RELATION_LABELS[relation.relation] || relation.relation;
    return {
      id: `relation-${index}`,
      label: `Link: ${relation.from} and ${relation.to}`,
      card: (
        <>
          <span className="xpc-kicker">
            <Waypoints size={12} aria-hidden="true" /> Link
          </span>
          <h4 className="xpc-title">
            {relation.from} <ArrowRight size={14} aria-hidden="true" className="inline align-[-2px]" /> {relation.to}
          </h4>
          <p className="xpc-preview">{truncate(relation.explanation, 110)}</p>
          <span className="xpc-foot">
            <span className={`relation-badge relation-badge-${relation.relation}`}>{label}</span>
            <ExpandHint />
          </span>
        </>
      ),
      expanded: (
        <>
          <span className="xpc-kicker">Link</span>
          <div className="relation-head">
            <span className={`relation-badge relation-badge-${relation.relation}`}>{label}</span>
            <span className="relation-pair">
              <CiteRefs refs={[relation.from]} sources={sources} onCite={onOpenPaper} />
              <span className="relation-arrow" aria-hidden="true">
                <ArrowRight size={14} />
              </span>
              <CiteRefs refs={[relation.to]} sources={sources} onCite={onOpenPaper} />
            </span>
          </div>
          <p className="xpc-dialog-copy">
            <CitationText text={relation.explanation} sources={sources} onCite={onOpenPaper} />
          </p>
          {relation.scopeNote && (
            <p className="xpc-dialog-note">
              <strong>Scope check:</strong> {relation.scopeNote}
            </p>
          )}
          {relation.evidence && relation.evidence.length > 0 && (
            <ul className="relation-evidence">
              {relation.evidence.map((item, i) => (
                <li key={i}>
                  <CiteRefs refs={[item.ref]} sources={sources} onCite={onOpenPaper} />
                  <blockquote className="claim-passage">“{truncate(item.passage, 240)}”</blockquote>
                </li>
              ))}
            </ul>
          )}
        </>
      ),
    };
  });

  const conflictItems = payload.conflicts.map((conflict, index) => ({
    id: `conflict-${index}`,
    label: `Conflict: ${conflict.topic}`,
    card: (
      <>
        <span className="xpc-kicker">
          <Split size={12} aria-hidden="true" /> Conflict
        </span>
        <h4 className="xpc-title">{conflict.topic}</h4>
        {conflict.summary && <p className="xpc-preview">{truncate(conflict.summary, 110)}</p>}
        <span className="xpc-foot">
          <span>
            {conflict.positions.length} position{conflict.positions.length === 1 ? '' : 's'}
          </span>
          <ExpandHint />
        </span>
      </>
    ),
    expanded: (
      <>
        <span className="xpc-kicker">
          <Split size={12} aria-hidden="true" /> Conflict
        </span>
        <h3 className="xpc-dialog-title">{conflict.topic}</h3>
        {conflict.summary && (
          <p className="xpc-dialog-copy">
            <CitationText text={conflict.summary} sources={sources} onCite={onOpenPaper} />
          </p>
        )}
        <div className="conflict-positions">
          {conflict.positions.map((position, pIndex) => (
            <div key={pIndex} className={`position position-${stanceKey(position.stance)}`}>
              <div className="position-head">
                <span className={`stance-badge stance-${stanceKey(position.stance)}`}>{stanceLabel(position.stance)}</span>
                <CiteRefs refs={position.sourceIds} sources={sources} onCite={onOpenPaper} />
              </div>
              <p>
                <CitationText text={position.claim} sources={sources} onCite={onOpenPaper} />
              </p>
            </div>
          ))}
        </div>
      </>
    ),
  }));

  const gapItems = payload.gaps.map((gap, index) => ({
    id: `gap-${index}`,
    label: `Gap: ${gap.gap}`,
    card: (
      <>
        <span className="xpc-kicker">Gap {String(index + 1).padStart(2, '0')}</span>
        <h4 className="xpc-title">{gap.gap}</h4>
        <p className="xpc-preview">{truncate(gap.rationale, 110)}</p>
        <span className="xpc-foot">
          <span>{gap.sourceIds.join(', ')}</span>
          <ExpandHint />
        </span>
      </>
    ),
    expanded: (
      <>
        <span className="xpc-kicker">Gap {String(index + 1).padStart(2, '0')}</span>
        <h3 className="xpc-dialog-title">{gap.gap}</h3>
        <p className="xpc-dialog-copy">
          <CitationText text={gap.rationale} sources={sources} onCite={onOpenPaper} />
        </p>
        <CiteRefs refs={gap.sourceIds} sources={sources} onCite={onOpenPaper} />
      </>
    ),
  }));

  return (
    <>
      <header className="panel-head synthesis-head">
        <div>
          <h2>What the evidence says</h2>
        </div>
        <div className="synthesis-head-actions">
          <span className={`mode-pill ${isAi ? 'mode-ai' : 'mode-evidence'}`}>
            {isAi ? <Sparkles size={13} /> : <BookOpenCheck size={13} />}
            {isAi ? 'AI synthesis' : 'Evidence map'}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onRebuild} disabled={busy || includedCount === 0}>
            <RefreshCw size={14} className={busy ? 'spin' : ''} /> {busy ? 'Rebuilding…' : 'Rebuild'}
          </button>
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="synthesis" />}
        </div>
      </header>

      <div className="panel-scroll synthesis-scroll">
        {project.synthesisStale && (
          <div className="stale-banner" role="status">
            <RefreshCw size={16} aria-hidden="true" />
            <div>
              <strong>Sources or plan changed.</strong>
              <span>Rebuild to update this synthesis.</span>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRebuild} disabled={busy}>
              Rebuild now
            </button>
          </div>
        )}

        {!isAi && synthesis.fallbackReason && (
          <div className="fallback-banner" role="status">
            <Info size={16} aria-hidden="true" />
            <div>
              <strong>Evidence map only.</strong>
              <span>This version is built from source metadata.</span>
            </div>
          </div>
        )}

        <div className="synth-overview">
          <div className="synth-overview-top">
            <span className="synth-kicker">
              <Sparkles size={14} /> Summary
            </span>
            <span className="trust-chip">
              <ShieldCheck size={13} /> {stats.total} sources, {yearText}
            </span>
          </div>
          <p className="synth-overview-text">
            <CitationText text={payload.overview} sources={sources} onCite={onOpenPaper} />
          </p>
        </div>

        <VisualizationPanel synthesis={synthesis} onOpenPaper={onOpenPaper} />

        <section id="synth-themes" className="synth-section">
          <div className="synth-section-head">
            <h3>Themes</h3>
            <span className="section-count">{payload.themes.length}</span>
          </div>
          {themeItems.length ? (
            <ExpandableCards items={themeItems} dialogMaxWidth="max-w-[620px]" />
          ) : (
            <div className="synth-muted">No themes were found. Rebuild to try again.</div>
          )}
        </section>

        <section id="synth-methods" className="synth-section">
          <div className="synth-section-head">
            <h3>Methods</h3>
            <span className="section-count">{payload.methodologies.length}</span>
          </div>
          {methodItems.length ? (
            <>
              <ExpandableCards items={methodItems} dialogMaxWidth="max-w-[680px]" />
              <p className="xpc-empty-inline">Compared from abstracts only. Open a card for the full comparison.</p>
            </>
          ) : (
            <div className="synth-muted">No method comparison was found in this synthesis.</div>
          )}
        </section>

        <section id="synth-relations" className="synth-section">
          <div className="synth-section-head">
            <h3>Relations</h3>
            <span className="section-count">{relations.length}</span>
          </div>
          <p className="relations-intro">
            <Waypoints size={14} aria-hidden="true" /> Each link cites evidence. A different conclusion alone is labelled Related.
          </p>
          {relationItems.length ? (
            <ExpandableCards items={relationItems} dialogMaxWidth="max-w-[640px]" />
          ) : (
            <div className="synth-muted">No links between sources were found. Rebuild, or add more included sources.</div>
          )}
        </section>

        <section id="synth-conflicts" className="synth-section">
          <div className="synth-section-head">
            <h3>Conflicts</h3>
            <span className="section-count">{payload.conflicts.length}</span>
          </div>
          {conflictItems.length ? (
            <ExpandableCards items={conflictItems} dialogMaxWidth="max-w-[640px]" />
          ) : (
            <div className="synth-muted with-icon">
              <Scale size={18} aria-hidden="true" />
              <div>
                <h4>No clear conflicts in these abstracts</h4>
                <p>Read the full texts before you conclude that the evidence is settled.</p>
              </div>
            </div>
          )}
        </section>

        <section id="synth-gaps" className="synth-section">
          <div className="synth-section-head">
            <h3>Gaps</h3>
            <span className="section-count">{payload.gaps.length}</span>
          </div>
          <p className="gaps-caution">
            <Info size={13} aria-hidden="true" /> Leads from the included abstracts, not proven gaps.
          </p>
          {gapItems.length ? (
            <ExpandableCards items={gapItems} dialogMaxWidth="max-w-[620px]" />
          ) : (
            <div className="synth-muted">{payload.gapsNote || 'No clear gaps were identified in these abstracts.'}</div>
          )}
        </section>

        <section id="synth-outline" className="synth-section">
          <div className="synth-section-head">
            <h3>Draft</h3>
            <span className="section-count">{payload.review?.sections?.length || 0}</span>
          </div>
          <div className="outline-cta">
            <div>
              <h4>{payload.review?.title || project.title}</h4>
              <p>{payload.review?.sections?.length || 0} sections ready to edit.</p>
            </div>
            <button type="button" className="btn btn-primary" onClick={onGoReview}>
              <PenLine size={16} /> Open draft
            </button>
          </div>
        </section>

        <p className="synth-disclaimer">
          <Info size={13} aria-hidden="true" /> {cleanActivityText(payload.generatedNote) || 'Built from the included abstracts and metadata.'}
        </p>
      </div>
    </>
  );
}
