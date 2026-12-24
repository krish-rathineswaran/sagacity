import { useEffect, useState, type FormEvent } from 'react';
import { LoaderCircle, Search, ShieldCheck } from 'lucide-react';
import { projectApi, ApiError } from '../lib/api';
import type { ProjectBundle } from '../types';
import { Modal } from '../components/Modal';
import { useToast } from '../components/Toast';

interface NewProjectModalProps {
  open: boolean;
  initialQuestion: string;
  onClose: () => void;
  onCreated: (bundle: ProjectBundle) => void;
}

const CURRENT_YEAR = new Date().getFullYear();

export function NewProjectModal({ open, initialQuestion, onClose, onCreated }: NewProjectModalProps) {
  const { notify } = useToast();
  const [question, setQuestion] = useState('');
  const [title, setTitle] = useState('');
  const [focus, setFocus] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [maxSources, setMaxSources] = useState(8);
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuestion(initialQuestion || '');
    setTitle('');
    setFocus('');
    setYearFrom('');
    setYearTo('');
    setMaxSources(8);
    setOpenAccessOnly(false);
    setError('');
    setBusy(false);
  }, [open, initialQuestion]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    const cleanQuestion = question.trim().replace(/\s+/g, ' ');
    if (cleanQuestion.length < 8) {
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

    setBusy(true);
    try {
      const result = await projectApi.create({
        question: cleanQuestion,
        title: title.trim() || undefined,
        focus: focus.trim(),
        yearFrom: from,
        yearTo: to,
        openAccessOnly,
        maxSources,
      });
      const discovery = result.discovery;
      if (!discovery || (discovery.added === 0 && discovery.errors?.length)) {
        notify(
          `Project created, but discovery hit a problem: ${discovery?.errors?.[0] || 'no records came back'}. Use Search in the library to retry.`,
          'warning',
        );
      } else if (discovery.added > 0) {
        notify(`Project created. ${discovery.added} real source${discovery.added === 1 ? '' : 's'} added (${discovery.includedAdded} included).`, 'success');
      } else {
        notify('Project created. No new records matched this scope yet; try widening the scope or editing the query.', 'info');
      }
      onCreated(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the project. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a research project"
      subtitle="Set the question and scope. Sagacity will search academic indexes for real records."
      size="md"
      busy={busy}
    >
      <form className="form-stack" onSubmit={submit} noValidate>
        <label className="field">
          <span>Research question</span>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="e.g. Does retrieval-augmented generation reduce hallucinations in large language models?"
            rows={3}
            maxLength={500}
            data-autofocus
          />
          <small>Ask one clear question. You can refine it later and the agent will adapt.</small>
        </label>

        <div className="form-grid-2">
          <label className="field">
            <span>Project title <em>optional</em></span>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Built from your question if blank"
              maxLength={140}
            />
          </label>
          <label className="field">
            <span>Focus <em>optional</em></span>
            <input
              type="text"
              value={focus}
              onChange={(event) => setFocus(event.target.value)}
              placeholder="e.g. empirical studies, healthcare"
              maxLength={180}
            />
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
            <input
              type="checkbox"
              checked={openAccessOnly}
              onChange={(event) => setOpenAccessOnly(event.target.checked)}
            />
            <span>
              <strong>Open access only</strong>
              <small>Keep records that the indexes mark as freely available.</small>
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
                <LoaderCircle size={17} className="spin" /> Searching real indexes…
              </>
            ) : (
              <>
                <Search size={17} /> Create project and search
              </>
            )}
          </button>
        </div>
        <p className="form-note">
          <ShieldCheck size={14} /> Runs 3 live queries. Sagacity includes the first records up to your source limit; the rest
          stay as candidates.
        </p>
      </form>
    </Modal>
  );
}
