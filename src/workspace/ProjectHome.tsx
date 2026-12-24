import { useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CalendarDays,
  ChevronRight,
  Clock,
  FileText,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type { Project, User } from '../types';
import { STAGES } from '../types';
import { formatDate, greetingForNow, initials, relativeTime, stageLabel } from '../lib/utils';

interface ProjectHomeProps {
  user: User;
  projects: Project[];
  loading: boolean;
  onAsk: (question: string) => void;
  onOpenProject: (id: string) => void;
  onNewProject: () => void;
}

const EXAMPLES = [
  'Does retrieval-augmented generation reduce hallucinations in large language models?',
  'How do urban green spaces affect mental health?',
  'What does the evidence say about microplastics in agricultural soil?',
];

const STAGE_ORDER: Record<string, number> = { discover: 1, analyze: 2, synthesize: 3, review: 4 };

export function ProjectHome({ user, projects, loading, onAsk, onOpenProject, onNewProject }: ProjectHomeProps) {
  const [question, setQuestion] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const firstName = user.name.split(/\s+/)[0] || 'Researcher';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAsk(question);
  };

  const useExample = (example: string) => {
    setQuestion(example);
    inputRef.current?.focus();
  };

  return (
    <div className="home-page">
      <div className="home-inner">
        <header className="home-head">
          <div>
            <h1>
              {greetingForNow()}, {firstName}.
            </h1>
            <p className="home-date">
              <CalendarDays size={14} aria-hidden="true" />{' '}
              <time dateTime={new Date().toISOString().slice(0, 10)}>{formatDate(new Date().toISOString())}</time>
            </p>
            <p>Pick up a project or ask a new question. Sagacity searches real academic indexes for you.</p>
          </div>
          <div className="home-user-chip" aria-hidden="true">
            <span className="avatar">{initials(user.name)}</span>
          </div>
        </header>

        <div className="home-grid">
          <div className="home-main">
            <section className="home-ask-card" aria-labelledby="ask-title">
              <h2 id="ask-title">What do you want to understand?</h2>
              <form className="ask-form" onSubmit={submit}>
                <textarea
                  ref={inputRef}
                  className="ask-input"
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="e.g. Does retrieval-augmented generation reduce hallucinations in large language models?"
                  rows={2}
                  maxLength={500}
                  aria-label="Research question"
                />
                <button type="submit" className="btn btn-primary btn-lg ask-submit">
                  Continue to scope <ArrowRight size={18} />
                </button>
              </form>
              <div className="ask-chips">
                <span className="ask-chips-label">Try a question:</span>
                {EXAMPLES.map((example) => (
                  <button key={example} type="button" className="example-chip" onClick={() => useExample(example)}>
                    {example.length > 52 ? `${example.slice(0, 52)}…` : example}
                  </button>
                ))}
              </div>
              <p className="ask-note">
                <ShieldCheck size={14} /> Next you will set the scope. Then Sagacity searches academic indexes for real records
                only.
              </p>
            </section>

            <section className="home-projects" aria-labelledby="continue-title">
              <div className="home-section-head">
                <div>
                  <h2 id="continue-title">Continue research</h2>
                </div>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onNewProject}>
                  <Plus size={15} /> New project
                </button>
              </div>

              {loading && (
                <div className="project-cards" aria-label="Loading projects">
                  {[0, 1].map((n) => (
                    <div key={n} className="project-card project-card-skeleton">
                      <span className="skeleton skeleton-pill" />
                      <span className="skeleton skeleton-title" />
                      <span className="skeleton skeleton-line" />
                      <span className="skeleton skeleton-line short" />
                    </div>
                  ))}
                </div>
              )}

              {!loading && projects.length === 0 && (
                <div className="home-empty">
                  <div className="home-empty-icon">
                    <FileText size={22} />
                  </div>
                  <h3>No projects yet</h3>
                  <p>Ask your first question above. A good first project has a clear question and one or two key concepts.</p>
                </div>
              )}

              {!loading && projects.length > 0 && (
                <div className="project-cards">
                  {projects.map((project) => {
                    const filled = STAGE_ORDER[project.stage] || 1;
                    return (
                      <button
                        key={project.id}
                        type="button"
                        className="project-card"
                        onClick={() => onOpenProject(project.id)}
                        aria-label={`Open project: ${project.title}`}
                      >
                        <div className="project-card-top">
                          <div className="project-card-tags">
                            <span className={`stage-pill stage-${project.stage}`}>{stageLabel(project.stage)}</span>
                            {project.lastSynthesisMode && (
                              <span className={`mode-pill mode-${project.lastSynthesisMode}`}>
                                {project.lastSynthesisMode === 'ai' ? 'AI-grounded' : 'Evidence map'}
                              </span>
                            )}
                            {project.synthesisStale && <span className="mode-pill mode-stale">Needs rebuild</span>}
                          </div>
                          <ChevronRight size={17} className="project-card-arrow" aria-hidden="true" />
                        </div>
                        <h3>{project.title}</h3>
                        <p className="project-card-question">{project.question}</p>
                        <div className="project-card-foot">
                          <span>
                            <FileText size={14} /> {project.includedCount ?? 0} included
                            {project.candidateCount ? `, ${project.candidateCount} candidates` : ''}
                          </span>

                        </div>
                        {(project.paperCount ?? 0) > 0 && (
                          <div className="sa-project-meter" aria-hidden="true">
                            {(project.includedCount ?? 0) > 0 && (
                              <span
                                style={{
                                  width: `${((project.includedCount ?? 0) / Math.max(1, project.paperCount ?? 0)) * 100}%`,
                                  background: 'var(--accent)',
                                }}
                              />
                            )}
                            {(project.candidateCount ?? 0) > 0 && (
                              <span
                                style={{
                                  width: `${((project.candidateCount ?? 0) / Math.max(1, project.paperCount ?? 0)) * 100}%`,
                                  background: 'var(--moss)',
                                }}
                              />
                            )}
                          </div>
                        )}
                        <div className="stage-track" aria-hidden="true">
                          {STAGES.map((stage, index) => (
                            <span key={stage.key} className={index < filled ? 'filled' : ''} />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          <aside className="home-rail" aria-label="Workspace details">
            <div className="home-rail-card method-card">
              <h3 className="method-title">How Sagacity works</h3>
              <ol className="method-list">
                <li>
                  <span className="method-num">1</span>
                  <div>
                    <strong>Discover real sources</strong>
                    <p>Academic indexes return records with DOIs, abstracts, and links. No generated papers.</p>
                  </div>
                </li>
                <li>
                  <span className="method-num">2</span>
                  <div>
                    <strong>Compare and check claims</strong>
                    <p>AI synthesis is validated before display. Unsupported citations are removed automatically.</p>
                  </div>
                </li>
                <li>
                  <span className="method-num">3</span>
                  <div>
                    <strong>Adapt with your feedback</strong>
                    <p>Your steering changes queries and filters, adds evidence, and rebuilds the report.</p>
                  </div>
                </li>
              </ol>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
