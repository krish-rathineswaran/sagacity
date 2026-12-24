import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Save } from 'lucide-react';
import { ApiError, projectApi } from '../lib/api';
import type { Project, ProjectBundle } from '../types';
import { Modal } from '../components/Modal';

interface BriefModalProps {
  open: boolean;
  project: Project;
  includedCount: number;
  onClose: () => void;
  onUpdated: (bundle: ProjectBundle & { changed: boolean }, message: string) => void;
}

const CURRENT_YEAR = new Date().getFullYear();

export function BriefModal({ open, project, includedCount, onClose, onUpdated }: BriefModalProps) {
  const [title, setTitle] = useState(project.title);
  const [question, setQuestion] = useState(project.question);
  const [focus, setFocus] = useState(project.focus || '');
  const [yearFrom, setYearFrom] = useState(project.yearFrom ? String(project.yearFrom) : '');
  const [yearTo, setYearTo] = useState(project.yearTo ? String(project.yearTo) : '');
  const [maxSources, setMaxSources] = useState(project.maxSources);
  const [openAccessOnly, setOpenAccessOnly] = useState(project.openAccessOnly);
  const [objectives, setObjectives] = useState(project.objectives || '');
  const [keywords, setKeywords] = useState((project.keywords || []).join(', '));
  const [tags, setTags] = useState((project.tags || []).join(', '));
  const [archived, setArchived] = useState(Boolean(project.archived));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(project.title);
    setQuestion(project.question);
    setFocus(project.focus || '');
    setYearFrom(project.yearFrom ? String(project.yearFrom) : '');
    setYearTo(project.yearTo ? String(project.yearTo) : '');
    setMaxSources(project.maxSources);
    setOpenAccessOnly(project.openAccessOnly);
    setObjectives(project.objectives || '');
    setKeywords((project.keywords || []).join(', '));
    setTags((project.tags || []).join(', '));
    setArchived(Boolean(project.archived));
    setError('');
    setBusy(false);
  }, [open, project]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (title.trim().length < 2) {
      setError('Enter a project title.');
      return;
    }
    if (question.trim().length < 8) {
      setError('Write a research question with at least 8 characters.');
      return;
    }
    const from = yearFrom.trim() ? Number(yearFrom) : null;
    const to = yearTo.trim() ? Number(yearTo) : null;
    if (from !== null && (!Number.isInteger(from) || from < 1900 || from > CURRENT_YEAR + 1)) {
      setError(`Enter a start year between 1900 and ${CURRENT_YEAR + 1}, or leave it blank.`);
      return;
    }
    if (to !== null && (!Number.isInteger(to) || to < 1900 || to > CURRENT_YEAR + 1)) {
      setError(`Enter an end year between 1900 and ${CURRENT_YEAR + 1}, or leave it blank.`);
      return;
    }
    if (from !== null && to !== null && from > to) {
      setError('The start year must not be after the end year.');
      return;
    }
    if (maxSources < includedCount) {
      setError(`${includedCount} sources are already included. Exclude sources before lowering the limit to ${maxSources}.`);
      return;
    }

    setBusy(true);
    try {
      const parsedKeywords = keywords
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
      const parsedTags = tags
        .split(',')
        .map((value) => value.replace(/^#/, '').trim())
        .filter(Boolean);
      const result = await projectApi.updateBrief(project.id, {
        title: title.trim(),
        question: question.trim().replace(/\s+/g, ' '),
        focus: focus.trim(),
        yearFrom: from,
        yearTo: to,
        openAccessOnly,
        maxSources,
        objectives: objectives.trim(),
        keywords: parsedKeywords,
        tags: parsedTags,
      });
      let merged = result;
      if (archived !== Boolean(project.archived)) {
        merged = { ...result, ...(await projectApi.updateProject(project.id, { archived, tags: parsedTags })) };
      }
      const message = result.changed
        ? 'Brief updated. The agent revised its strategy and ran a new discovery pass.'
        : 'Brief saved. The research plan did not need to change.';
      onUpdated(merged, message);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update the brief. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit research brief"
      subtitle="Changing the question, focus, or scope makes the agent revise its plan and search again."
      size="md"
      busy={busy}
    >
      <form className="form-stack" onSubmit={submit} noValidate>
        <label className="field">
          <span>Project title</span>
          <input type="text" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} data-autofocus />
        </label>
        <label className="field">
          <span>Research question</span>
          <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={3} maxLength={500} />
          <small>If this changes, the agent rebuilds its queries from the new question.</small>
        </label>
        <label className="field">
          <span>Focus <em>optional</em></span>
          <input
            type="text"
            value={focus}
            onChange={(event) => setFocus(event.target.value)}
            placeholder="e.g. empirical studies, healthcare settings"
            maxLength={180}
          />
        </label>

        <label className="field">
          <span>Objectives <em>optional</em></span>
          <textarea
            value={objectives}
            onChange={(event) => setObjectives(event.target.value)}
            rows={3}
            maxLength={1200}
            placeholder="What should this review achieve? e.g. compare methods, find gaps, support a proposal."
          />
        </label>
        <div className="scope-row">
          <label className="field">
            <span>Keywords <em>optional, comma-separated</em></span>
            <input type="text" value={keywords} onChange={(event) => setKeywords(event.target.value)} placeholder="e.g. retrieval augmented generation, evaluation" maxLength={400} />
          </label>
          <label className="field">
            <span>Tags <em>optional, comma-separated</em></span>
            <input type="text" value={tags} onChange={(event) => setTags(event.target.value)} placeholder="e.g. thesis, health" maxLength={400} />
          </label>
        </div>

        <fieldset className="fieldset">
          <legend>Scope</legend>
          <div className="scope-row">
            <label className="field">
              <span>From year</span>
              <input
                type="number"
                inputMode="numeric"
                value={yearFrom}
                onChange={(event) => setYearFrom(event.target.value)}
                placeholder="Any"
                min={1900}
                max={CURRENT_YEAR + 1}
              />
            </label>
            <label className="field">
              <span>To year</span>
              <input
                type="number"
                inputMode="numeric"
                value={yearTo}
                onChange={(event) => setYearTo(event.target.value)}
                placeholder={String(CURRENT_YEAR)}
                min={1900}
                max={CURRENT_YEAR + 1}
              />
            </label>
            <label className="field">
              <span>Source limit</span>
              <select value={maxSources} onChange={(event) => setMaxSources(Number(event.target.value))}>
                <option value={5}>5 sources</option>
                <option value={8}>8 sources</option>
                <option value={10}>10 sources</option>
              </select>
            </label>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={openAccessOnly} onChange={(event) => setOpenAccessOnly(event.target.checked)} />
            <span>
              <strong>Open access only</strong>
              <small>Keep records that the indexes mark as freely available.</small>
            </span>
          </label>
          <label className="check-row">
            <input type="checkbox" checked={archived} onChange={(event) => setArchived(event.target.checked)} />
            <span>
              <strong>Archive this project</strong>
              <small>Archived projects leave the active sidebar list. Their data stays saved.</small>
            </span>
          </label>
        </fieldset>

        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle size={17} className="spin" /> Updating plan…
              </>
            ) : (
              <>
                <Save size={17} /> Update brief
              </>
            )}
          </button>
        </div>
        <p className="form-note">Current plan: {project.queries?.length || 0} active queries.</p>
      </form>
    </Modal>
  );
}
