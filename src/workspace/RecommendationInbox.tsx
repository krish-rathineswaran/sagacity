import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Inbox,
  LoaderCircle,
  Pencil,
  RefreshCw,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  X,
} from 'lucide-react';
import { ApiError, inboxApi } from '../lib/api';
import type { ProjectBundle, RecommendationInbox as RecommendationInboxData, RecommendationInboxItem, RecommendationInboxStatus } from '../types';
import { formatAuthors, truncate } from '../lib/utils';
import { useToast } from '../components/Toast';

interface RecommendationInboxProps {
  projectId: string;
  onBundleChange: (bundle: ProjectBundle) => void;
  onOpenPaper: (paperId: string) => void;
  onGoDiscover: () => void;
}

const STATUS_LABELS: Record<RecommendationInboxStatus, string> = {
  new: 'New',
  saved: 'Saved',
  rejected: 'Rejected',
  rated: 'Rated',
  corrected: 'Corrected',
};

const FILTERS: { key: 'all' | RecommendationInboxStatus; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New' },
  { key: 'saved', label: 'Saved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'rated', label: 'Rated' },
  { key: 'corrected', label: 'Corrected' },
];

function scoreText(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function InboxItemCard({
  item,
  note,
  onNoteChange,
  busyKey,
  correctOpen,
  onToggleCorrect,
  onOpenPaper,
  onAct,
}: {
  item: RecommendationInboxItem;
  note: string;
  onNoteChange: (value: string) => void;
  busyKey: string;
  correctOpen: boolean;
  onToggleCorrect: () => void;
  onOpenPaper: (paperId: string) => void;
  onAct: (action: 'save' | 'reject' | 'rate' | 'correct', extra?: { rating?: number; relevant?: boolean }) => void;
}) {
  const busy = busyKey.startsWith(`${item.paperId}:`);
  const keyFor = (action: string) => busyKey === `${item.paperId}:${action}`;
  return (
    <li className={`sa-inbox-item status-${item.status}`}>
      <div className="sa-inbox-item-top">
        <span className="sa-inbox-rank" title="Recommendation rank for this project">
          #{item.rank}
        </span>
        <div className="sa-inbox-main">
          <div className="sa-inbox-badges">
            <span className={`sa-inbox-status is-${item.status}`}>{STATUS_LABELS[item.status]}</span>
            <span className={`sa-inbox-state ${item.included ? 'is-in' : 'is-out'}`}>{item.included ? 'Included' : 'Candidate'}</span>
            {item.rating !== null && <span className="sa-inbox-status is-rated">Rated {item.rating}/5</span>}
            {item.excludedByMemory && (
              <span className="sa-inbox-flag">
                <TriangleAlert size={11} /> Matches an excluded topic
              </span>
            )}
          </div>
          <button type="button" className="sa-inbox-title" onClick={() => onOpenPaper(item.paperId)} aria-label={`Open paper: ${item.title}`}>
            {item.title}
          </button>
          <p className="sa-inbox-meta">
            {formatAuthors(item.authors, 2)}, {item.year || 'n.d.'}
            {item.venue ? `, ${item.venue}` : ''}
          </p>
          <p className="sa-inbox-score">
            Score {scoreText(item.score)}, Relevance {Math.round(item.relevance)}
            {item.adaptiveScore > 0 ? `, Preference boost +${scoreText(item.adaptiveScore)}` : ''}
          </p>
          {item.topics.length > 0 && (
            <div className="sa-inbox-topics">
              {item.topics.slice(0, 5).map((topic) => (
                <span key={topic} className="sa-inbox-topic">
                  {topic}
                </span>
              ))}
            </div>
          )}
          {item.abstract && <p className="sa-inbox-abstract">{truncate(item.abstract, 220)}</p>}
          {item.status === 'rejected' && item.rejectionReason && (
            <p className="sa-inbox-note-line">Rejection reason: {truncate(item.rejectionReason, 160)}</p>
          )}
          {item.note && item.status !== 'rejected' && <p className="sa-inbox-note-line">Last note: {truncate(item.note, 160)}</p>}

          <div className="sa-inbox-controls">
            <input
              type="text"
              className="sa-inbox-note"
              value={note}
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="Optional note or reason (for example: exclude surveys)"
              maxLength={300}
              aria-label={`Note for ${item.title}`}
              disabled={busy}
            />
            <div className="sa-inbox-actions">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAct('save')} disabled={busy}>
                {keyFor('save') ? <LoaderCircle size={13} className="spin" /> : <ThumbsUp size={13} />} Save
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAct('reject')} disabled={busy}>
                {keyFor('reject') ? <LoaderCircle size={13} className="spin" /> : <ThumbsDown size={13} />} Reject
              </button>
              <span className="sa-inbox-rate" role="group" aria-label={`Rate ${item.title}`}>
                <span className="sa-inbox-rate-label">Rate</span>
                {[1, 2, 3, 4, 5].map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={`sa-inbox-rate-btn ${item.rating === value ? 'active' : ''}`}
                    onClick={() => onAct('rate', { rating: value })}
                    disabled={busy}
                    aria-label={`Rate ${value} of 5`}
                    aria-pressed={item.rating === value}
                  >
                    {value}
                  </button>
                ))}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={onToggleCorrect}
                disabled={busy || !item.topics.length}
                aria-expanded={correctOpen}
                title="Correct how this paper is treated in the project"
              >
                <Pencil size={13} /> Correct
              </button>
            </div>
            {correctOpen && (
              <div className="sa-inbox-correct">
                <span>Mark this recommendation:</span>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAct('correct', { relevant: true })} disabled={busy}>
                  {keyFor('correct') ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Relevant
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onAct('correct', { relevant: false })} disabled={busy}>
                  <X size={13} /> Not relevant
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => onAct('correct')}
                  disabled={busy || !note.trim()}
                  title={note.trim() ? 'Save the note as a correction' : 'Write a note first'}
                >
                  Save note as correction
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

export function RecommendationInbox({ projectId, onBundleChange, onOpenPaper, onGoDiscover }: RecommendationInboxProps) {
  const { notify } = useToast();
  const [inbox, setInbox] = useState<RecommendationInboxData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');
  const [filter, setFilter] = useState<'all' | RecommendationInboxStatus>('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [correctId, setCorrectId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await inboxApi.get(projectId);
      setInbox(result);
    } catch (err) {
      setInbox(null);
      setError(err instanceof ApiError ? err.message : 'Could not load recommendations.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (item: RecommendationInboxItem, action: 'save' | 'reject' | 'rate' | 'correct', extra?: { rating?: number; relevant?: boolean }) => {
    if (busyKey) return;
    const note = (notes[item.paperId] || '').trim();
    setBusyKey(`${item.paperId}:${action}`);
    try {
      const result = await inboxApi.act(projectId, {
        paperId: item.paperId,
        action,
        note,
        ...(extra || {}),
      });
      setInbox(result.inbox);
      onBundleChange(result.bundle);
      setNotes((current) => ({ ...current, [item.paperId]: '' }));
      setCorrectId('');
      const learned = result.memories.length;
      const done =
        action === 'save' ? 'Saved' : action === 'reject' ? 'Rejected' : action === 'rate' ? 'Rating saved' : 'Correction saved';
      notify(
        learned > 0
          ? `${done}. ${learned} learned preference signal${learned === 1 ? '' : 's'} updated for this project.`
          : `${done}. Saved to the project feedback history.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save this feedback.', 'error');
    } finally {
      setBusyKey('');
    }
  };

  const items = inbox?.items || [];
  const counts = inbox?.counts || { new: 0, saved: 0, rejected: 0, rated: 0, corrected: 0, total: 0 };
  const visible = filter === 'all' ? items : items.filter((item) => item.status === filter);
  const learnedSummary = inbox
    ? [
        ...(inbox.preferences.excludedTopics || []).map((x) => `Excluded: ${x}`),
        ...(inbox.preferences.topicInterests || []).map((x) => `Interest: ${x}`),
        ...(inbox.preferences.preferredMethodologies || []).map((x) => `Method: ${x}`),
        ...(inbox.preferences.preferredVenues || []).map((x) => `Venue: ${x}`),
      ].slice(0, 4)
    : [];

  return (
    <>
      <header className="panel-head">
        <div>
          <h2>
            Ranked recommendations <span className="head-count">{counts.total}</span>
          </h2>
        </div>
        <div className="paper-head-actions">
          <div className="panel-head-meta" title="Learned preferences used to rank these recommendations">
            <Inbox size={13} /> {inbox?.usableMemories ?? 0} learned preferences in use
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load()} disabled={loading || Boolean(busyKey)} aria-label="Refresh recommendations">
            {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} Refresh
          </button>
        </div>
      </header>

      <div className="panel-scroll sa-inbox-scroll">
        <p className="sa-inbox-copy">
          {inbox?.note || 'Score combines relevance with learned preferences for this project. Excluded topics lower a score; they do not hide the paper.'}
        </p>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        {loading && !inbox && (
          <div className="modal-loading">
            <LoaderCircle size={18} className="spin" /> Loading recommendations…
          </div>
        )}

        {inbox && (
          <>
            <div className="sa-inbox-stats">
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">New</span>
                <strong>{counts.new}</strong>
              </div>
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">Saved</span>
                <strong>{counts.saved}</strong>
              </div>
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">Rejected</span>
                <strong>{counts.rejected}</strong>
              </div>
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">Rated</span>
                <strong>{counts.rated}</strong>
              </div>
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">Corrected</span>
                <strong>{counts.corrected}</strong>
              </div>
              <div className="sa-inbox-stat">
                <span className="sa-adaptive-stat-label">Learned preferences</span>
                <strong>{inbox.usableMemories}</strong>
              </div>
            </div>

            {counts.total > 0 && (
              <div className="sa-inbox-bar" aria-hidden="true">
                {(['new', 'saved', 'rejected', 'rated', 'corrected'] as const)
                  .filter((key) => counts[key] > 0)
                  .map((key) => (
                    <span key={key} className={`is-${key}`} style={{ width: `${(counts[key] / Math.max(1, counts.total)) * 100}%` }} />
                  ))}
              </div>
            )}

            {learnedSummary.length > 0 && (
              <div className="sa-inbox-learned">
                {learnedSummary.map((line) => (
                  <span key={line} className="sa-inbox-topic">
                    {line}
                  </span>
                ))}
              </div>
            )}

            <div className="sa-inbox-filters" role="tablist" aria-label="Filter recommendations">
              {FILTERS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={filter === tab.key}
                  className={`sa-inbox-filter ${filter === tab.key ? 'active' : ''}`}
                  onClick={() => setFilter(tab.key)}
                >
                  {tab.label} <span>{tab.key === 'all' ? counts.total : counts[tab.key]}</span>
                </button>
              ))}
            </div>

            {items.length === 0 && (
              <div className="sa-inbox-empty">
                <div className="empty-icon">
                  <Inbox size={22} />
                </div>
                <h3>No recommendations yet</h3>
                <p>Run a search in Discovery to add real papers. They appear here with a rank.</p>
                <button type="button" className="btn btn-primary btn-sm" onClick={onGoDiscover}>
                  Open discovery <ArrowRight size={14} />
                </button>
              </div>
            )}

            {items.length > 0 && visible.length === 0 && (
              <p className="sa-inbox-empty-line">No recommendations with this status. Choose another filter.</p>
            )}

            {visible.length > 0 && (
              <ul className="sa-inbox-list">
                {visible.map((item) => (
                  <InboxItemCard
                    key={item.paperId}
                    item={item}
                    note={notes[item.paperId] || ''}
                    onNoteChange={(value) => setNotes((current) => ({ ...current, [item.paperId]: value }))}
                    busyKey={busyKey}
                    correctOpen={correctId === item.paperId}
                    onToggleCorrect={() => setCorrectId((current) => (current === item.paperId ? '' : item.paperId))}
                    onOpenPaper={onOpenPaper}
                    onAct={(action, extra) => void act(item, action, extra)}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </>
  );
}
