import { useState, type FormEvent } from 'react';
import {
  BookmarkCheck,
  BrainCircuit,
  CircleDot,
  FileSearch,
  Highlighter,
  History,
  Info,
  LibraryBig,
  Lightbulb,
  LoaderCircle,
  NotebookPen,
  Plus,
  RefreshCw,
  Route,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { Activity, BusyState, EvidenceRecord, Feedback, Paper, Project, ProjectNote, SearchHistoryEntry } from '../types';
import { FEEDBACK_CHIPS } from '../types';
import { cleanActivityText, formatDate, relativeTime, truncate } from '../lib/utils';
import { CollapseButton } from './PanelChrome';

interface AgentPanelProps {
  project: Project;
  activities: Activity[];
  feedback: Feedback[];
  busy: BusyState;
  onFeedback: (message: string, preset?: string) => Promise<boolean>;
  notes: ProjectNote[];
  evidence: EvidenceRecord[];
  papers: Paper[];
  searchHistory: SearchHistoryEntry[];
  onAddNote: (input: { kind: 'note' | 'finding' | 'theme'; title?: string; content: string }) => Promise<boolean>;
  onRemoveNote: (noteId: string) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  project: Sparkles,
  strategy: Route,
  discovery: Search,
  adaptation: RefreshCw,
  library: LibraryBig,
  synthesis: Sparkles,
  analysis: FileSearch,
  brief: SlidersHorizontal,
};

const PREF_LABELS: Record<string, string> = {
  any: 'Any publication type',
  'peer-reviewed': 'Peer-reviewed preferred',
  'preprints-ok': 'Preprints accepted',
};

const NOTE_KINDS: { kind: 'note' | 'finding' | 'theme'; label: string }[] = [
  { kind: 'note', label: 'Note' },
  { kind: 'finding', label: 'Finding' },
  { kind: 'theme', label: 'Theme' },
];

function ContextView({
  project,
  feedback,
  notes,
  evidence,
  papers,
  searchHistory,
  onAddNote,
  onRemoveNote,
  busy,
}: {
  project: Project;
  feedback: Feedback[];
  notes: ProjectNote[];
  evidence: EvidenceRecord[];
  papers: Paper[];
  searchHistory: SearchHistoryEntry[];
  onAddNote: AgentPanelProps['onAddNote'];
  onRemoveNote: AgentPanelProps['onRemoveNote'];
  busy: BusyState;
}) {
  const working = busy.type !== null;
  const prefs = project.preferences;
  const accepted = papers.filter((p) => p.included);
  const rejected = papers.filter((p) => !p.included);
  const highlighted = evidence.filter((e) => e.highlighted);
  const paperTitle = (id: string) => papers.find((p) => p.id === id)?.title || 'Unknown paper';

  const [kind, setKind] = useState<'note' | 'finding' | 'theme'>('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const submitNote = async (event: FormEvent) => {
    event.preventDefault();
    if (working || saving || (!title.trim() && !content.trim())) return;
    setSaving(true);
    const ok = await onAddNote({ kind, title: title.trim(), content: content.trim() });
    setSaving(false);
    if (ok) {
      setTitle('');
      setContent('');
    }
  };

  const hasPrefs =
    prefs.preferredMethodologies.length > 0 ||
    prefs.excludedTopics.length > 0 ||
    (prefs.publicationPreference && prefs.publicationPreference !== 'any') ||
    prefs.preferredVenues.length > 0 ||
    prefs.notes.length > 0;

  return (
    <div className="context-view">
      <div className="context-banner">
        <BrainCircuit size={15} aria-hidden="true" />
        <p>
          <strong>Project memory only.</strong> Your feedback and notes stay with this project.
        </p>
      </div>

      <div className="ctx-stats" aria-label="Project memory summary">
        <div>
          <strong>{accepted.length}</strong>
          <span>accepted</span>
        </div>
        <div>
          <strong>{rejected.length}</strong>
          <span>rejected</span>
        </div>
        <div>
          <strong>{evidence.length}</strong>
          <span>evidence</span>
        </div>
        <div>
          <strong>{searchHistory.length}</strong>
          <span>searches</span>
        </div>
      </div>
      <div className="ctx-split" aria-hidden="true">
        {accepted.length > 0 && (
          <span className="is-in" style={{ width: `${(accepted.length / Math.max(1, accepted.length + rejected.length)) * 100}%` }} />
        )}
        {rejected.length > 0 && (
          <span className="is-out" style={{ width: `${(rejected.length / Math.max(1, accepted.length + rejected.length)) * 100}%` }} />
        )}
      </div>

      <section className="context-section">
        <h4>
          <SlidersHorizontal size={14} /> Research focus
        </h4>
        <p className="context-question">{project.question}</p>
        {project.objectives ? (
          <p className="context-text">{project.objectives}</p>
        ) : (
          <p className="context-empty">No objectives yet. Add them with Edit brief.</p>
        )}
        {project.keywords.length > 0 && (
          <div className="topic-chips">
            {project.keywords.map((keyword) => (
              <span key={keyword} className="topic-chip">
                {keyword}
              </span>
            ))}
          </div>
        )}
        {project.tags.length > 0 && (
          <div className="topic-chips">
            {project.tags.map((tag) => (
              <span key={tag} className="topic-chip context-tag">
                <Tag size={10} /> {tag}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="context-section">
        <h4>
          <SlidersHorizontal size={14} /> Structured preferences
        </h4>
        {hasPrefs ? (
          <dl className="pref-list">
            {prefs.preferredMethodologies.length > 0 && (
              <>
                <dt>Preferred methodologies</dt>
                <dd>{prefs.preferredMethodologies.join(', ')}</dd>
              </>
            )}
            {prefs.excludedTopics.length > 0 && (
              <>
                <dt>Excluded topics</dt>
                <dd>{prefs.excludedTopics.join(', ')}</dd>
              </>
            )}
            {prefs.publicationPreference && prefs.publicationPreference !== 'any' && (
              <>
                <dt>Publication preference</dt>
                <dd>{PREF_LABELS[prefs.publicationPreference] || prefs.publicationPreference}</dd>
              </>
            )}
            {prefs.preferredVenues.length > 0 && (
              <>
                <dt>Preferred venues</dt>
                <dd>{prefs.preferredVenues.join(', ')}</dd>
              </>
            )}
            {prefs.notes.length > 0 && (
              <>
                <dt>Other preferences</dt>
                <dd>{prefs.notes.join('; ')}</dd>
              </>
            )}
          </dl>
        ) : (
          <p className="context-empty">No structured preferences yet. Send feedback below, for example “prefer peer-reviewed empirical studies” or “exclude animal studies”.</p>
        )}
      </section>

      <section className="context-section">
        <h4>
          <History size={14} /> Strategy history
          <span className="tiny-count">{feedback.length}</span>
        </h4>
        {feedback.length === 0 ? (
          <p className="context-empty">No strategy changes yet.</p>
        ) : (
          <ol className="strategy-history">
            {feedback.slice(0, 8).map((entry) => (
              <li key={entry.id}>
                <p className="strategy-message">“{truncate(cleanActivityText(entry.message), 160)}”</p>
                {entry.interpretation && <p className="strategy-interpret">{truncate(cleanActivityText(entry.interpretation), 220)}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="context-section">
        <h4>
          <Search size={14} /> Search history
          <span className="tiny-count">{searchHistory.length}</span>
        </h4>
        {searchHistory.length === 0 ? (
          <p className="context-empty">No searches recorded yet.</p>
        ) : (
          <ul className="history-list">
            {searchHistory.slice(0, 10).map((entry) => (
              <li key={entry.id}>
                <div className="history-top">
                  <span className="history-query">{truncate(entry.query, 70)}</span>
                </div>
                <span className="history-meta">
                  {entry.kind}, {entry.resultCount} found, {entry.addedCount} new
                  {entry.errors?.length ? ` (${entry.errors.length} source errors)` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="context-section">
        <h4>
          <LibraryBig size={14} /> Accepted and rejected papers
        </h4>
        <div className="decision-columns">
          <div>
            <span className="mini-label">
              <BookmarkCheck size={12} /> Accepted ({accepted.length})
            </span>
            <ul className="decision-list">
              {accepted.slice(0, 6).map((paper) => (
                <li key={paper.id}>{truncate(paper.title, 70)}</li>
              ))}
              {accepted.length === 0 && <li className="context-empty">None yet.</li>}
            </ul>
          </div>
          <div>
            <span className="mini-label">
              <XCircle size={12} /> Rejected ({rejected.length})
            </span>
            <ul className="decision-list">
              {rejected.slice(0, 6).map((paper) => (
                <li key={paper.id}>
                  {truncate(paper.title, 70)}
                  {paper.rejectionReason ? <em> Reason: {truncate(paper.rejectionReason, 60)}</em> : <em> No reason recorded</em>}
                </li>
              ))}
              {rejected.length === 0 && <li className="context-empty">None yet.</li>}
            </ul>
          </div>
        </div>
      </section>

      {highlighted.length > 0 && (
        <section className="context-section">
          <h4>
            <Highlighter size={14} /> Highlighted evidence
            <span className="tiny-count">{highlighted.length}</span>
          </h4>
          <ul className="highlight-list">
            {highlighted.slice(0, 8).map((record) => (
              <li key={record.id}>
                <span className="highlight-claim">{truncate(record.claim, 140)}</span>
                {record.supportingPassage && <blockquote className="claim-passage">“{truncate(record.supportingPassage, 180)}”</blockquote>}
                <span className="highlight-source">
                  {truncate(paperTitle(record.paperId), 60)}
                  {record.pageNumber ? `, p. ${record.pageNumber}` : record.section ? `, ${record.section}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="context-section">
        <h4>
          <NotebookPen size={14} /> Notebook: notes, findings, themes
          <span className="tiny-count">{notes.length}</span>
        </h4>
        <form className="note-form" onSubmit={submitNote}>
          <div className="note-kind-row" role="group" aria-label="Entry kind">
            {NOTE_KINDS.map((option) => (
              <button
                key={option.kind}
                type="button"
                className={`variant-pill ${kind === option.kind ? 'active' : ''}`}
                onClick={() => setKind(option.kind)}
                aria-pressed={kind === option.kind}
              >
                {option.kind === 'finding' ? <Lightbulb size={12} /> : option.kind === 'theme' ? <Tag size={12} /> : <NotebookPen size={12} />} {option.label}
              </button>
            ))}
          </div>
          <input
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Title (optional)"
            maxLength={140}
            aria-label="Notebook entry title"
            disabled={working}
          />
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder={kind === 'finding' ? 'Write a finding you saved from a source…' : kind === 'theme' ? 'Name a theme that runs across sources…' : 'Write a note…'}
            rows={2}
            maxLength={4000}
            aria-label="Notebook entry text"
            disabled={working}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={working || saving || (!title.trim() && !content.trim())}>
            {saving ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />} Save {kind}
          </button>
        </form>
        {notes.length > 0 && (
          <ul className="note-list">
            {notes.slice(0, 12).map((note) => (
              <li key={note.id} className={`note-item note-${note.kind}`}>
                <div className="note-top">
                  <span className="claim-type">{note.kind === 'finding' ? 'Finding' : note.kind === 'theme' ? 'Theme' : 'Note'}</span>
                  <strong>{truncate(note.title, 90)}</strong>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={() => onRemoveNote(note.id)}
                    aria-label={`Delete ${note.kind}: ${note.title}`}
                    title="Delete"
                    disabled={working}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {note.content && note.content !== note.title && <p>{truncate(note.content, 400)}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function AgentPanel({
  project,
  activities,
  feedback,
  busy,
  onFeedback,
  notes,
  evidence,
  papers,
  searchHistory,
  onAddNote,
  onRemoveNote,
  collapsed = false,
  onToggleCollapse,
}: AgentPanelProps) {
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'agent' | 'context'>('agent');
  const working = busy.type !== null;
  const last = project.strategy?.lastAdaptation;
  const added = last?.addedQueries?.filter((q) => project.queries.some((x) => x.toLowerCase() === q.toLowerCase())) || [];
  const removed = last?.removedQueries || [];

  const submitText = async (event: FormEvent) => {
    event.preventDefault();
    if (working || message.trim().length < 2) return;
    const ok = await onFeedback(message.trim());
    if (ok) setMessage('');
  };

  const clickChip = async (preset: string, text: string) => {
    if (working) return;
    const ok = await onFeedback(text, preset);
    if (ok) setMessage('');
  };

  return (
    <>
      <header className="panel-head agent-head">
        <div>
          <h2>
            <span className="live-dot" aria-hidden="true" /> Agent activity
          </h2>
        </div>
        <div className="paper-head-actions">
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="adaptive agent" />}
        </div>
      </header>

      <div className="agent-tabs" role="tablist" aria-label="Agent views">
        <button type="button" role="tab" aria-selected={tab === 'agent'} className={tab === 'agent' ? 'active' : ''} onClick={() => setTab('agent')}>
          Activity
        </button>
        <button type="button" role="tab" aria-selected={tab === 'context'} className={tab === 'context' ? 'active' : ''} onClick={() => setTab('context')}>
          <BrainCircuit size={13} /> Project context
        </button>
      </div>

      {tab === 'context' ? (
        <>
          <div className="panel-scroll agent-scroll">
            <ContextView
              project={project}
              feedback={feedback}
              notes={notes}
              evidence={evidence}
              papers={papers}
              searchHistory={searchHistory}
              onAddNote={onAddNote}
              onRemoveNote={onRemoveNote}
              busy={busy}
            />
          </div>
        </>
      ) : (
        <>
          <div className="panel-scroll agent-scroll">
            {last && (
              <div className="agent-last">
                <div className="agent-last-head">
                  <span className="mini-label">Latest plan change</span>
                </div>
                <p className="agent-last-title">{cleanActivityText(last.interpretation)}</p>
                {last.rationale && <p className="agent-last-reason">{cleanActivityText(last.rationale)}</p>}
                {(added.length > 0 || removed.length > 0) && last.mode !== 'initial' && last.mode !== 'seed' && (
                  <div className="agent-diffs">
                    {added.slice(0, 2).map((query) => (
                      <span key={query} className="agent-diff agent-diff-added" title={query}>
                        + {truncate(query, 42)}
                      </span>
                    ))}
                    {removed.slice(0, 1).map((query) => (
                      <span key={query} className="agent-diff agent-diff-removed" title={query}>
                        − {truncate(query, 42)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="agent-timeline-head">
              <span>Activity</span>
            </div>

            {activities.length === 0 ? (
              <p className="agent-empty">No activity yet. Run a search or build a synthesis to see the agent work.</p>
            ) : (
              <ol className="timeline">
                {activities.slice(0, 8).map((activity) => {
                  const Icon = ACTIVITY_ICONS[activity.type] || CircleDot;
                  return (
                    <li key={activity.id} className={`timeline-item timeline-${activity.type}`}>
                      <span className="timeline-icon" aria-hidden="true">
                        <Icon size={14} />
                      </span>
                      <div className="timeline-body">
                        <div className="timeline-top">
                          <strong>{cleanActivityText(activity.title)}</strong>
                        </div>
                        {activity.detail && <p>{cleanActivityText(activity.detail)}</p>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <div className="agent-composer">
            <div className="composer-head">
              <span className="mini-label">Steer the next pass</span>
              <span className="composer-hint">Revises plan + sources</span>
            </div>
            <div className="chip-grid">
              {FEEDBACK_CHIPS.map((chip) => (
                <button
                  key={chip.preset}
                  type="button"
                  className="steer-chip"
                  onClick={() => clickChip(chip.preset, chip.message)}
                  disabled={working}
                  title={chip.hint}
                >
                  {chip.label}
                </button>
              ))}
            </div>
            <form className="feedback-form" onSubmit={submitText}>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Or tell the agent in your own words…"
                rows={2}
                maxLength={700}
                disabled={working}
                aria-label="Feedback for the adaptive agent"
              />
              <button
                type="submit"
                className="btn btn-primary btn-sm feedback-send"
                disabled={working || message.trim().length < 2}
              >
                {busy.type === 'feedback' ? (
                  <>
                    <LoaderCircle size={15} className="spin" /> Adapting…
                  </>
                ) : busy.type === 'synthesis' ? (
                  <>
                    <LoaderCircle size={15} className="spin" /> Working…
                  </>
                ) : (
                  <>
                    <Send size={15} /> Send
                  </>
                )}
              </button>
            </form>
            <p className="composer-note">
              <Info size={12} /> Feedback updates this project’s memory: queries, filters, ranking, and preferences.
            </p>
          </div>
        </>
      )}
    </>
  );
}
