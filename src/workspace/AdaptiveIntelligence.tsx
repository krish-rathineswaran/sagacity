import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { BrainCircuit, Check, CheckCircle2, ChevronDown, History, LoaderCircle, Pencil, Plus, RotateCcw, TriangleAlert, X } from 'lucide-react';
import { ApiError, adaptiveApi, projectApi } from '../lib/api';
import type { AdaptiveAdaptation, AdaptiveMemory, AdaptiveSummary, Project } from '../types';
import { useToast } from '../components/Toast';

const KIND_LABELS: Record<string, string> = {
  methodology_preference: 'Preferred method',
  topic_exclusion: 'Excluded topic',
  topic_interest: 'Topic of interest',
  venue_preference: 'Preferred venue',
  publication_preference: 'Publication preference',
  analysis_correction: 'AI brief correction',
  synthesis_preference: 'Synthesis instruction',
  question_focus: 'Research question',
  rejection_pattern: 'Rejection reason',
  scope_preference: 'Scope preference',
  search_adjustment: 'Search adjustment',
  ranking_adjustment: 'Ranking adjustment',
};

const MANUAL_KINDS: { value: string; label: string }[] = [
  { value: 'methodology_preference', label: 'Preferred method' },
  { value: 'topic_exclusion', label: 'Excluded topic' },
  { value: 'topic_interest', label: 'Topic of interest' },
  { value: 'venue_preference', label: 'Preferred venue' },
  { value: 'synthesis_preference', label: 'Synthesis instruction' },
];

const FEEDBACK_LABELS: Record<string, string> = {
  paper_saved: 'Paper accepted',
  paper_rejected: 'Paper rejected',
  paper_rated: 'Paper rated',
  paper_corrected: 'Paper feedback corrected',
  analysis_correction: 'AI brief corrected',
  question_changed: 'Research question changed',
  preference_changed: 'Research preference changed',
  preference_corrected: 'Learned preference corrected',
  preference_reset: 'Learned preferences reset',
  agent_feedback: 'Research feedback',
};

const ADAPTATION_STATUS: Record<string, string> = {
  proposed: 'Proposed',
  applied: 'Applied',
  rejected: 'Rejected',
  failed: 'Failed',
  superseded: 'Superseded',
};

function kindLabel(kind: string): string {
  return KIND_LABELS[kind] || kind.replace(/_/g, ' ');
}

function feedbackLabel(kind: string): string {
  return FEEDBACK_LABELS[kind] || kind.replace(/_/g, ' ');
}

function decisionLabel(type: string): string {
  return type.replace(/^memory_/, '').replace(/^adaptation_/, 'adaptation ').replace(/_/g, ' ');
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function shortTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function confidenceClass(memory: AdaptiveMemory): string {
  if (memory.status !== 'active') return 'is-off';
  return memory.usable ? 'is-on' : 'is-tentative';
}

function adaptationChips(adaptation: AdaptiveAdaptation): { group: string; text: string }[] {
  const chips: { group: string; text: string }[] = [];
  for (const update of adaptation.preferenceUpdates || []) {
    chips.push({
      group: 'Preference',
      text: `${kindLabel(update.kind)}: ${update.label}${update.scope === 'user' ? ' (general)' : ''}`,
    });
  }
  for (const item of adaptation.searchAdjustments || []) {
    chips.push({ group: 'Search', text: `${item.action} query: ${item.query}` });
  }
  for (const item of adaptation.rankingAdjustments || []) {
    chips.push({
      group: 'Ranking',
      text: `${item.criterion.replace(/_/g, ' ')}: ${item.adjustment} (${item.weight > 0 ? '+' : ''}${item.weight})`,
    });
  }
  for (const item of adaptation.researchInstructionUpdates || []) {
    chips.push({ group: 'Instruction', text: item.instruction });
  }
  return chips;
}

function skippedAdjustments(adaptation: AdaptiveAdaptation): { label: string; reason: string }[] {
  const skipped = adaptation.appliedAdjustments?.skipped;
  return Array.isArray(skipped) ? skipped : [];
}

export function AdaptiveIntelligenceSection() {
  const { notify } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [projectId, setProjectId] = useState('');
  const [summary, setSummary] = useState<AdaptiveSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [editId, setEditId] = useState('');
  const [editLabel, setEditLabel] = useState('');
  const [editDetail, setEditDetail] = useState('');
  const [newKind, setNewKind] = useState('methodology_preference');
  const [newLabel, setNewLabel] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [newScope, setNewScope] = useState<'project' | 'user'>('project');
  const [showDecisions, setShowDecisions] = useState(false);
  const [showAdaptationHistory, setShowAdaptationHistory] = useState(false);

  useEffect(() => {
    let cancelled = false;
    projectApi
      .list()
      .then((result) => {
        if (cancelled) return;
        const list = result.projects || [];
        setProjects(list);
        const first = list.find((p) => !p.archived) || list[0];
        if (first) setProjectId(first.id);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : 'Could not load your projects.');
      })
      .finally(() => {
        if (!cancelled) setProjectsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadSummary = useCallback(async (id: string) => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const result = await adaptiveApi.summary(id);
      setSummary(result);
    } catch (err) {
      setSummary(null);
      setError(err instanceof ApiError ? err.message : 'Could not load adaptive memory.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!projectId) {
      setSummary(null);
      return;
    }
    setEditId('');
    void loadSummary(projectId);
  }, [projectId, loadSummary]);

  const run = async (key: string, fn: () => Promise<AdaptiveSummary>, doneMessage: string) => {
    if (busy) return;
    setBusy(key);
    setError('');
    try {
      const next = await fn();
      setSummary(next);
      notify(doneMessage, 'success');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'The change was not saved.';
      setError(message);
      notify(message, 'error');
    } finally {
      setBusy('');
    }
  };

  const resetAll = () => {
    if (busy || !projectId) return;
    const ok = window.confirm(
      'Reset all learned preferences for this project?\n\nSagacity keeps an audit record of the reset. Future feedback can build new preferences.',
    );
    if (!ok) return;
    void run('reset-all', async () => (await adaptiveApi.update(projectId, { action: 'reset' })).summary, 'All learned preferences were reset for this project.');
  };

  const resetUserAll = () => {
    if (busy || !projectId) return;
    const ok = window.confirm(
      'Reset all general research preferences for your account?\n\nProject-specific memory is not changed. Sagacity keeps an audit record of the reset.',
    );
    if (!ok) return;
    void run(
      'reset-user-all',
      async () => (await adaptiveApi.update(projectId, { action: 'reset', scope: 'user' })).summary,
      'General research preferences were reset.',
    );
  };

  const resetOne = (memory: AdaptiveMemory) => {
    if (busy || !projectId) return;
    void run(`reset-${memory.id}`, async () => (await adaptiveApi.update(projectId, { action: 'reset', memoryId: memory.id })).summary, 'Learned preference reset.');
  };

  const activateOne = (memory: AdaptiveMemory) => {
    if (busy || !projectId) return;
    void run(`activate-${memory.id}`, async () => (await adaptiveApi.update(projectId, { action: 'activate', memoryId: memory.id })).summary, 'Learned preference restored.');
  };

  const startEdit = (memory: AdaptiveMemory) => {
    setEditId(memory.id);
    setEditLabel(memory.label);
    setEditDetail(memory.detail || '');
  };

  const saveEdit = (event: FormEvent, memoryId: string) => {
    event.preventDefault();
    if (busy || !projectId || editLabel.trim().length < 2) return;
    setEditId('');
    void run(
      `save-${memoryId}`,
      async () =>
        (await adaptiveApi.update(projectId, { action: 'correct', memoryId, label: editLabel.trim(), detail: editDetail.trim() })).summary,
      'Learned preference corrected.',
    );
  };

  const addPreference = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !projectId || newLabel.trim().length < 2) return;
    const label = newLabel.trim();
    const detail = newDetail.trim();
    const scope = newScope;
    setNewLabel('');
    setNewDetail('');
    void run(
      'add',
      async () => (await adaptiveApi.update(projectId, { action: 'add', kind: newKind, label, detail, scope })).summary,
      scope === 'user' ? 'Preference added to your general research preferences.' : 'Preference added to project memory.',
    );
  };

  const reviewAdaptation = (adaptation: AdaptiveAdaptation, accept: boolean) => {
    if (busy || !projectId) return;
    void run(
      `adapt-${adaptation.id}`,
      async () =>
        (await adaptiveApi.update(projectId, { action: accept ? 'accept_adaptation' : 'reject_adaptation', adaptationId: adaptation.id })).summary,
      accept ? 'Adaptation accepted and applied to future research.' : 'Proposed adaptation rejected.',
    );
  };

  const status = summary?.status;
  const metrics = summary?.metrics;
  const adaptations = summary?.adaptations || [];
  const proposedAdaptations = adaptations.filter((item) => item.status === 'proposed');
  const adaptationHistory = adaptations.filter((item) => item.status !== 'proposed');
  const allMemories = summary?.memories || [];
  const projectMemories = allMemories.filter((m) => m.scope !== 'user');
  const userMemories = allMemories.filter((m) => m.scope === 'user');
  const orderedProjects = useMemo(
    () => [...projectMemories.filter((m) => m.status === 'active'), ...projectMemories.filter((m) => m.status !== 'active')],
    [projectMemories],
  );
  const orderedUsers = useMemo(
    () => [...userMemories.filter((m) => m.status === 'active'), ...userMemories.filter((m) => m.status !== 'active')],
    [userMemories],
  );
  const selectedProject = projects.find((p) => p.id === projectId) || null;

  const renderMemoryItem = (memory: AdaptiveMemory) => (
    <li key={memory.id} className={`sa-adaptive-item ${confidenceClass(memory)}`}>
      <div className="sa-adaptive-item-top">
        <div className="sa-adaptive-item-title">
          <strong>{memory.label}</strong>
          <span className="sa-adaptive-kind">{kindLabel(memory.kind)}</span>
          <span className={`sa-adaptive-badge source-${memory.source}`}>{memory.source === 'explicit' ? 'Explicit' : 'Inferred'}</span>
          <span className={`sa-adaptive-badge status-${memory.status}`}>
            {memory.status === 'active' ? (memory.usable ? 'In use' : 'Tentative') : memory.status}
          </span>
        </div>
        <span className="sa-adaptive-confidence" title="Confidence score and decay from the last signal">
          Confidence {percent(memory.confidence)}, effective {percent(memory.effectiveConfidence)}, evidence ×{memory.evidenceCount}
        </span>
      </div>
      {editId === memory.id ? (
        <form className="sa-adaptive-edit" onSubmit={(event) => saveEdit(event, memory.id)}>
          <label className="field field-compact">
            <span>Preference</span>
            <input type="text" value={editLabel} onChange={(event) => setEditLabel(event.target.value)} maxLength={120} />
          </label>
          <label className="field field-compact">
            <span>Detail</span>
            <input type="text" value={editDetail} onChange={(event) => setEditDetail(event.target.value)} maxLength={300} placeholder="Optional note" />
          </label>
          <div className="sa-adaptive-actions">
            <button type="submit" className="btn btn-primary btn-sm" disabled={Boolean(busy) || editLabel.trim().length < 2}>
              {busy === `save-${memory.id}` ? <LoaderCircle size={13} className="spin" /> : <CheckCircle2 size={13} />} Save correction
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditId('')} disabled={Boolean(busy)}>
              <X size={13} /> Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {memory.detail && <p className="sa-adaptive-detail">{memory.detail}</p>}
          <div className="sa-adaptive-item-foot">
            <span>
              Updated {shortTime(memory.updatedAt)}, first seen {shortTime(memory.firstSeenAt)}
            </span>
            <div className="sa-adaptive-actions">
              {memory.status === 'reset' ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => activateOne(memory)} disabled={Boolean(busy)}>
                  <RotateCcw size={13} /> Restore
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => startEdit(memory)} disabled={Boolean(busy)}>
                    <Pencil size={13} /> Correct
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => resetOne(memory)} disabled={Boolean(busy)}>
                    <X size={13} /> Reset
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </li>
  );

  const renderAdaptation = (adaptation: AdaptiveAdaptation) => {
    const chips = adaptationChips(adaptation);
    const skipped = skippedAdjustments(adaptation);
    const badgeClass =
      adaptation.status === 'applied' || adaptation.status === 'proposed'
        ? 'status-active'
        : adaptation.status === 'rejected' || adaptation.status === 'failed'
          ? 'status-reset'
          : 'status-superseded';
    return (
      <li key={adaptation.id} className={`sa-adaptive-item ${adaptation.status === 'proposed' ? 'is-tentative' : 'is-on'}`}>
        <div className="sa-adaptive-item-top">
          <div className="sa-adaptive-item-title">
            <strong>{adaptation.feedbackInterpretation || 'Feedback adaptation'}</strong>
            <span className={`sa-adaptive-badge ${badgeClass}`}>{ADAPTATION_STATUS[adaptation.status] || adaptation.status}</span>
            <span className="sa-adaptive-badge">Confidence {percent(adaptation.confidence)}</span>
            {adaptation.appliedAdjustments?.acceptedByUser && <span className="sa-adaptive-badge source-explicit">Accepted by you</span>}
          </div>
          <span className="sa-adaptive-time">{shortTime(adaptation.createdAt)}</span>
        </div>
        {adaptation.reasoningSummary && (
          <p className="sa-adaptive-detail">
            <strong>Why: </strong>
            {adaptation.reasoningSummary}
          </p>
        )}
        {adaptation.error && <p className="sa-adaptive-detail">Error: {adaptation.error}</p>}
        {chips.length > 0 && (
          <ul className="sa-adaptive-chips">
            {chips.map((chip, index) => (
              <li key={`${chip.group}-${index}`}>
                <span className="sa-adaptive-badge">{chip.group}</span> {chip.text}
              </li>
            ))}
          </ul>
        )}
        {skipped.length > 0 && (
          <p className="sa-adaptive-detail">
            Not applied because an explicit preference wins: {skipped.map((item) => `${item.label} (${item.reason})`).join('; ')}
          </p>
        )}
        <div className="sa-adaptive-item-foot">
          <span>
            {adaptation.originalFeedback.length} feedback event{adaptation.originalFeedback.length === 1 ? '' : 's'}
            {adaptation.appliedAt ? `, applied ${shortTime(adaptation.appliedAt)}` : ''}
          </span>
          {adaptation.status === 'proposed' && (
            <div className="sa-adaptive-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => reviewAdaptation(adaptation, true)}
                disabled={Boolean(busy)}
              >
                {busy === `adapt-${adaptation.id}` ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Accept
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => reviewAdaptation(adaptation, false)}
                disabled={Boolean(busy)}
              >
                <X size={13} /> Reject
              </button>
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <section className="sa-card sa-adaptive" aria-labelledby="settings-adaptive-title">
      <div className="sa-adaptive-head">
        <div>
          <h2 id="settings-adaptive-title" className="sa-serif">
            Memory, feedback, and adaptations
          </h2>
        </div>
        <label className="field field-compact sa-adaptive-project">
          <span>Project</span>
          <select
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            disabled={projectsLoading || projects.length === 0}
            aria-label="Project for adaptive memory"
          >
            {projects.length === 0 && <option value="">No projects yet</option>}
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.title || project.question}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="sa-card-copy">
        Sagacity learns from your feedback and proposes structured adjustments. Approved adjustments guide search, ranking,
        paper briefs, and synthesis. General preferences follow your account; project memory stays with one project.
        Feedback changes stored preferences only.
      </p>

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {projectsLoading && (
        <div className="modal-loading">
          <LoaderCircle size={18} className="spin" /> Loading projects…
        </div>
      )}

      {!projectsLoading && projects.length === 0 && (
        <p className="sa-adaptive-empty">Create a research project first. Sagacity then stores learned preferences for that project.</p>
      )}

      {!projectsLoading && projectId && loading && !summary && (
        <div className="modal-loading">
          <LoaderCircle size={18} className="spin" /> Loading adaptive memory…
        </div>
      )}

      {!projectsLoading && projectId && summary && status && metrics && (
        <>
          <div className="sa-adaptive-stats">
            <div className="sa-adaptive-stat">
              <span className="sa-adaptive-stat-label">Adaptive learning</span>
              <strong>
                {status.activeCount > 0 ? (
                  <>
                    <CheckCircle2 size={15} /> Active
                  </>
                ) : (
                  'Waiting for feedback'
                )}
              </strong>
              <span>
                {status.usableCount} used in research, {status.tentativeCount} tentative, {status.supersededCount} superseded,{' '}
                {status.resetCount} reset
              </span>
            </div>
            <div className="sa-adaptive-stat">
              <span className="sa-adaptive-stat-label">Feedback events</span>
              <strong>
                <BrainCircuit size={15} /> {metrics.feedbackTotal}
              </strong>
              <span>
                {metrics.explicitCount} explicit, {metrics.inferredCount} inferred
              </span>
            </div>
            <div className="sa-adaptive-stat">
              <span className="sa-adaptive-stat-label">Research context</span>
              <strong>{status.modelContextInUse ? 'In use' : 'Not used yet'}</strong>
              <span>{status.modelContextInUse ? 'Approved preferences guide future research.' : 'Feedback adds context after enough signals.'}</span>
            </div>
          </div>

          {proposedAdaptations.length > 0 && (
            <div className="sa-adaptive-memories">
              <div className="sa-adaptive-subhead">
                <h3>Proposed adaptations ({proposedAdaptations.length})</h3>
              </div>
              <p className="sa-adaptive-note">
                These proposals have lower confidence or need your approval. Accept to apply them to future research, or reject to
                discard them. Nothing here changes research until you accept.
              </p>
              <ul className="sa-adaptive-list sa-adaptive-proposals">{proposedAdaptations.map(renderAdaptation)}</ul>
            </div>
          )}

          <div className="sa-adaptive-memories">
            <div className="sa-adaptive-subhead">
              <h3>Your general research preferences</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetUserAll}
                disabled={Boolean(busy) || !userMemories.length}
              >
                {busy === 'reset-user-all' ? <LoaderCircle size={14} className="spin" /> : <RotateCcw size={14} />} Reset general preferences
              </button>
            </div>
            {userMemories.length === 0 ? (
              <p className="sa-adaptive-empty">No general preferences yet. Add one by hand below, or accept a proposed adaptation.</p>
            ) : (
              <ul className="sa-adaptive-list">{orderedUsers.map(renderMemoryItem)}</ul>
            )}
          </div>

          <div className="sa-adaptive-memories">
            <div className="sa-adaptive-subhead">
              <h3>Learned project preferences</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetAll}
                disabled={Boolean(busy) || projectMemories.length === 0}
              >
                {busy === 'reset-all' ? <LoaderCircle size={14} className="spin" /> : <RotateCcw size={14} />} Reset project memory
              </button>
            </div>

            {projectMemories.length === 0 && (
              <p className="sa-adaptive-empty">
                No learned preferences yet for “{selectedProject?.title || 'this project'}”. Save, reject, rate, or correct a paper, or
                send feedback, to start.
              </p>
            )}

            {orderedProjects.length > 0 && <ul className="sa-adaptive-list">{orderedProjects.map(renderMemoryItem)}</ul>}

            <form className="sa-adaptive-add" onSubmit={addPreference}>
              <h4>
                <Plus size={14} /> Add a preference by hand
              </h4>
              <div className="sa-adaptive-add-grid sa-adaptive-add-grid-4">
                <label className="field field-compact">
                  <span>Applies to</span>
                  <select value={newScope} onChange={(event) => setNewScope(event.target.value === 'user' ? 'user' : 'project')}>
                    <option value="project">This project</option>
                    <option value="user">All my projects</option>
                  </select>
                </label>
                <label className="field field-compact">
                  <span>Type</span>
                  <select value={newKind} onChange={(event) => setNewKind(event.target.value)}>
                    {MANUAL_KINDS.map((kind) => (
                      <option key={kind.value} value={kind.value}>
                        {kind.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field field-compact">
                  <span>Preference</span>
                  <input type="text" value={newLabel} onChange={(event) => setNewLabel(event.target.value)} maxLength={120} placeholder="e.g. randomized controlled trial" />
                </label>
                <label className="field field-compact">
                  <span>Detail (optional)</span>
                  <input type="text" value={newDetail} onChange={(event) => setNewDetail(event.target.value)} maxLength={300} />
                </label>
              </div>
              <button type="submit" className="btn btn-secondary btn-sm" disabled={Boolean(busy) || newLabel.trim().length < 2}>
                {busy === 'add' ? <LoaderCircle size={14} className="spin" /> : <Plus size={14} />}
                {newScope === 'user' ? ' Add to general preferences' : ' Add to project memory'}
              </button>
            </form>
          </div>

          <div className="sa-adaptive-metrics">
            <h3>Recommendation outcomes</h3>
            <div className="sa-adaptive-metric-grid">
              <div>
                <span className="sa-adaptive-stat-label">Before adaptation</span>
                <strong>
                  {metrics.recommendations.before.accepted} accepted, {metrics.recommendations.before.rejected} rejected
                </strong>
                <span>
                  Acceptance rate: {metrics.recommendations.before.acceptanceRate === null ? '—' : percent(metrics.recommendations.before.acceptanceRate)}
                </span>
                <span>
                  Mean relevance: {metrics.recommendations.before.meanRelevance === null ? '—' : metrics.recommendations.before.meanRelevance} (
                  {metrics.recommendations.before.relevanceSamples} samples)
                </span>
              </div>
              <div>
                <span className="sa-adaptive-stat-label">After adaptation</span>
                <strong>
                  {metrics.recommendations.after.accepted} accepted, {metrics.recommendations.after.rejected} rejected
                </strong>
                <span>
                  Acceptance rate: {metrics.recommendations.after.acceptanceRate === null ? '—' : percent(metrics.recommendations.after.acceptanceRate)}
                </span>
                <span>
                  Mean relevance: {metrics.recommendations.after.meanRelevance === null ? '—' : metrics.recommendations.after.meanRelevance} (
                  {metrics.recommendations.after.relevanceSamples} samples)
                </span>
              </div>
            </div>
            <p className="sa-adaptive-note">{metrics.recommendations.note}</p>
          </div>

          <div className="sa-adaptive-feedback">
            <h3>Recent feedback</h3>
            {summary.feedback.length === 0 ? (
              <p className="sa-adaptive-empty">No feedback yet. Accept or reject papers, rate them, or correct an AI brief to start learning.</p>
            ) : (
              <ul className="sa-adaptive-feedback-list">
                {summary.feedback.slice(0, 12).map((event) => (
                  <li key={event.id}>
                    <div className="sa-adaptive-feedback-top">
                      <strong>{feedbackLabel(event.kind)}</strong>
                      <span className={`sa-adaptive-badge source-${event.signal}`}>{event.signal}</span>
                      {event.rating !== null && <span className="sa-adaptive-badge status-active">rated {event.rating}/5</span>}
                      <span className="sa-adaptive-time">{shortTime(event.createdAt)}</span>
                    </div>
                    {event.value?.paper?.title && <p className="sa-adaptive-detail">“{String(event.value.paper.title).slice(0, 140)}”</p>}
                    {event.note && <p className="sa-adaptive-detail">Note: {event.note}</p>}
                    {!event.note && !event.value?.paper?.title && typeof event.value?.corrected === 'string' && (
                      <p className="sa-adaptive-detail">Corrected to: {String(event.value.corrected).slice(0, 160)}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sa-adaptive-decisions">
            <button
              type="button"
              className="sa-adaptive-toggle"
              onClick={() => setShowAdaptationHistory((value) => !value)}
              aria-expanded={showAdaptationHistory}
            >
              <History size={14} /> Adaptation history ({adaptationHistory.length})
            </button>
            {showAdaptationHistory &&
              (adaptationHistory.length === 0 ? (
                <p className="sa-adaptive-empty">No applied or rejected adaptations yet.</p>
              ) : (
                <ul className="sa-adaptive-list sa-adaptive-proposals">{adaptationHistory.slice(0, 12).map(renderAdaptation)}</ul>
              ))}
          </div>

          <div className="sa-adaptive-decisions">
            <button type="button" className="sa-adaptive-toggle" onClick={() => setShowDecisions((value) => !value)} aria-expanded={showDecisions}>
              <ChevronDown size={14} className={showDecisions ? 'rotated' : ''} /> Decision history ({summary.decisions.length})
            </button>
            {showDecisions &&
              (summary.decisions.length === 0 ? (
                <p className="sa-adaptive-empty">No decisions recorded yet.</p>
              ) : (
                <ul className="sa-adaptive-decision-list">
                  {summary.decisions.slice(0, 15).map((decision) => (
                    <li key={decision.id}>
                      <span className={`sa-adaptive-badge decision-${decision.type}`}>{decisionLabel(decision.type)}</span>
                      <span className="sa-adaptive-detail">{decision.summary}</span>
                      <span className="sa-adaptive-time">{shortTime(decision.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              ))}
          </div>
        </>
      )}

      {!projectsLoading && projectId && summary && !status && !loading && !error && (
        <div className="inline-warning">
          <TriangleAlert size={15} /> Adaptive memory is not available for this project.
        </div>
      )}
    </section>
  );
}
