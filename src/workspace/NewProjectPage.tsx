import { useState, type FormEvent } from 'react';
import { ArrowLeft, Check, LoaderCircle, Search, ShieldCheck } from 'lucide-react';
import { projectApi, ApiError } from '../lib/api';
import type { ProjectBundle } from '../types';
import { useToast } from '../components/Toast';

interface NewProjectPageProps {
  onCreated: (bundle: ProjectBundle) => void;
  onBack: () => void;
}

const CURRENT_YEAR = new Date().getFullYear();

function initialQuestion(): string {
  try {
    return new URLSearchParams(window.location.search).get('q') || '';
  } catch {
    return '';
  }
}

export function NewProjectPage({ onCreated, onBack }: NewProjectPageProps) {
  const { notify } = useToast();
  const [question, setQuestion] = useState(initialQuestion);
  const [title, setTitle] = useState('');
  const [focus, setFocus] = useState('');
  const [objectives, setObjectives] = useState('');
  const [keywords, setKeywords] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [maxSources, setMaxSources] = useState(8);
  const [openAccessOnly, setOpenAccessOnly] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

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

    const keywordList = keywords
      .split(',')
      .map((word) => word.trim())
      .filter(Boolean)
      .slice(0, 12);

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
      // Save optional objectives and keywords to the research brief.
      let finalBundle = result;
      if (objectives.trim() || keywordList.length > 0) {
        try {
          finalBundle = await projectApi.updateBrief(result.project.id, {
            question: result.project.question,
            title: result.project.title,
            focus: result.project.focus,
            yearFrom: result.project.yearFrom,
            yearTo: result.project.yearTo,
            openAccessOnly: result.project.openAccessOnly,
            maxSources: result.project.maxSources,
            objectives: objectives.trim(),
            keywords: keywordList,
          });
        } catch {
          /* the project exists; the brief can be edited later */
        }
      }
      const discovery = result.discovery;
      if (!discovery || (discovery.added === 0 && discovery.errors?.length)) {
        notify(
          `Project created, but discovery hit a problem: ${discovery?.errors?.[0] || 'no records came back'}. Use Search in Discovery to retry.`,
          'warning',
        );
      } else if (discovery.added > 0) {
        notify(`Project created. ${discovery.added} real source${discovery.added === 1 ? '' : 's'} added (${discovery.includedAdded} included).`, 'success');
      } else {
        notify('Project created. No new records matched this scope yet; widen the scope or edit the question.', 'info');
      }
      onCreated(finalBundle);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the project. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sa-page">
      <header className="sa-page-head">
        <div>
          <h1 className="sa-display">Set your research question and scope.</h1>
          <p className="sa-lede">Sagacity will search academic indexes for real records.</p>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onBack} disabled={busy}>
          <ArrowLeft size={16} /> Back to dashboard
        </button>
      </header>

      <div className="sa-form-layout">
        <form className="sa-card form-stack" onSubmit={submit} noValidate>
          <label className="field">
            <span>Research question</span>
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="e.g. Does retrieval-augmented generation reduce hallucinations in large language models?"
              rows={3}
              maxLength={500}
            />
            <small>Ask one clear question. You can refine it later and the agent will adapt.</small>
          </label>

          <div className="form-grid-2">
            <label className="field">
              <span>
                Project title <em>optional</em>
              </span>
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Built from your question if blank"
                maxLength={140}
              />
            </label>
            <label className="field">
              <span>
                Focus <em>optional</em>
              </span>
              <input
                type="text"
                value={focus}
                onChange={(event) => setFocus(event.target.value)}
                placeholder="e.g. empirical studies, healthcare"
                maxLength={180}
              />
            </label>
          </div>

          <div className="form-grid-2">
            <label className="field">
              <span>
                Objectives <em>optional</em>
              </span>
              <textarea
                value={objectives}
                onChange={(event) => setObjectives(event.target.value)}
                placeholder="What should this review answer or decide?"
                rows={3}
                maxLength={600}
              />
            </label>
            <label className="field">
              <span>
                Keywords <em>optional</em>
              </span>
              <textarea
                value={keywords}
                onChange={(event) => setKeywords(event.target.value)}
                placeholder="hallucination, retrieval-augmented generation, evaluation"
                rows={3}
                maxLength={300}
              />
              <small>Separate keywords with commas.</small>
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
          </fieldset>

          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="sa-form-actions">
            <button type="button" className="btn btn-secondary" onClick={onBack} disabled={busy}>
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
            <ShieldCheck size={14} /> Runs 3 live queries. Sagacity includes the first records up to your source limit; the
            rest stay as candidates.
          </p>
        </form>

        <aside className="sa-card sa-side-card">
          <h2 className="sa-side-title">What happens next</h2>
          <ol className="sa-side-steps">
            <li>
              <span className="sa-side-num">
                <Search size={14} />
              </span>
              <div>
                <strong>Discovery starts</strong>
                <p>Up to 8 real records per query come from academic indexes. Nothing is generated.</p>
              </div>
            </li>
            <li>
              <span className="sa-side-num">
                <Check size={14} />
              </span>
              <div>
                <strong>You stay in control</strong>
                <p>Accept or reject sources, read one up close, and add evidence with page-level checks.</p>
              </div>
            </li>
            <li>
              <span className="sa-side-num">
                <ShieldCheck size={14} />
              </span>
              <div>
                <strong>Checked synthesis</strong>
                <p>Every claim is validated against your included sources before it is shown.</p>
              </div>
            </li>
          </ol>
        </aside>
      </div>
    </div>
  );
}
