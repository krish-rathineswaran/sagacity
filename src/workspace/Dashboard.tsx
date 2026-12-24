import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Bookmark,
  CalendarDays,
  Compass,
  FileText,
  Network,
  PenLine,
  Plus,
  Sparkles,
} from 'lucide-react';
import type { Project, User } from '../types';
import { formatDate, greetingForNow, truncate } from '../lib/utils';
import { WorkspaceSignals } from './ResearchCharts';
import { ProjectExpandableCards } from '../components/expandable-project-cards';

interface DashboardProps {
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

const WORKFLOW = [
  { icon: Compass, title: 'Discover', copy: 'Search academic indexes for real records.' },
  { icon: Bookmark, title: 'Saved papers', copy: 'Accept or reject sources, and read each one closely.' },
  { icon: Sparkles, title: 'Synthesis', copy: 'Compare methods, themes, relations, and gaps.' },
  { icon: Network, title: 'Knowledge graph', copy: 'See how sources support or challenge each other.' },
  { icon: PenLine, title: 'Literature review', copy: 'Write an outline and draft with traceable citations.' },
];

export function Dashboard({ user, projects, loading, onAsk, onOpenProject, onNewProject }: DashboardProps) {
  const [question, setQuestion] = useState('');
  const firstName = user.name.split(/\s+/)[0] || 'Researcher';

  const activeProjects = projects.filter((project) => !project.archived);
  const includedTotal = projects.reduce((sum, project) => sum + (project.includedCount ?? 0), 0);
  const sourceTotal = projects.reduce((sum, project) => sum + (project.paperCount ?? 0), 0);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onAsk(question);
  };

  return (
    <div className="sa-page">
      <header className="sa-page-head">
        <div>
          <h1 className="sa-display">
            {greetingForNow()}, {firstName}.
          </h1>
          <p className="sa-date">
            <CalendarDays size={14} aria-hidden="true" />{' '}
            <time dateTime={new Date().toISOString().slice(0, 10)}>{formatDate(new Date().toISOString())}</time>
          </p>
        </div>
        <div className="sa-page-head-actions">
          <button type="button" className="btn btn-primary" onClick={onNewProject}>
            <Plus size={17} /> New project
          </button>
        </div>
      </header>

      <section className="sa-stat-row sa-stat-row-3" aria-label="Workspace summary">
        <div className="sa-stat sa-stat-feature">
          <span className="sa-stat-label">Active projects</span>
          <strong>{loading ? '—' : activeProjects.length}</strong>
        </div>
        <div className="sa-stat">
          <span className="sa-stat-label">Included sources</span>
          <strong>{loading ? '—' : includedTotal}</strong>
        </div>
        <div className="sa-stat">
          <span className="sa-stat-label">Saved records</span>
          <strong>{loading ? '—' : sourceTotal}</strong>
        </div>
      </section>

      {!loading && <WorkspaceSignals projects={activeProjects} />}

      <div className="sa-dash-grid">
        <section className="sa-card sa-ask-card" aria-labelledby="dash-ask-title">
          <h2 id="dash-ask-title" className="sa-serif">
            What do you want to understand?
          </h2>
          <form className="sa-ask-form" onSubmit={submit}>
            <textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="e.g. Does retrieval-augmented generation reduce hallucinations in large language models?"
              rows={3}
              maxLength={500}
              aria-label="Research question"
            />
            <button type="submit" className="btn btn-primary">
              Continue to scope <ArrowRight size={17} />
            </button>
          </form>
          <div className="sa-example-row">
            <span>Examples:</span>
            {EXAMPLES.map((example) => (
              <button key={example} type="button" className="sa-example-chip" onClick={() => setQuestion(example)}>
                {truncate(example, 46)}
              </button>
            ))}
          </div>
        </section>

        <section className="sa-card sa-workflow-card" aria-labelledby="dash-workflow-title">
          <h2 id="dash-workflow-title" className="sa-serif">
            From question to review draft
          </h2>
          <ol className="sa-workflow-list">
            {WORKFLOW.map((step, index) => {
              const Icon = step.icon;
              return (
                <li key={step.title}>
                  <span className="sa-workflow-num">{index + 1}</span>
                  <Icon size={16} aria-hidden="true" />
                  <div>
                    <strong>{step.title}</strong>
                    <span>{step.copy}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>

      <section className="sa-projects" aria-labelledby="dash-projects-title">
        <div className="sa-section-head">
          <div>
            <h2 id="dash-projects-title" className="sa-serif">
              Your research projects
            </h2>
          </div>
          {!loading && projects.length > 0 && (
            <span className="sa-count-note">
              Select a project to see its details.
            </span>
          )}
        </div>

        {loading && (
          <div className="sa-project-grid" aria-label="Loading projects">
            {[0, 1, 2].map((n) => (
              <div key={n} className="sa-project-card sa-skeleton-card">
                <span className="skeleton skeleton-pill" />
                <span className="skeleton skeleton-title" />
                <span className="skeleton skeleton-line" />
                <span className="skeleton skeleton-line short" />
              </div>
            ))}
          </div>
        )}

        {!loading && projects.length === 0 && (
          <div className="sa-empty sa-card">
            <div className="sa-empty-icon">
              <FileText size={22} />
            </div>
            <h3 className="sa-serif">No projects yet</h3>
            <p>Start with a clear question and one or two key concepts.</p>
            <button type="button" className="btn btn-primary" onClick={onNewProject}>
              <Plus size={16} /> Create project
            </button>
          </div>
        )}

        {!loading && projects.length > 0 && (
          <ProjectExpandableCards projects={projects} onOpenProject={onOpenProject} />
        )}
      </section>
    </div>
  );
}
