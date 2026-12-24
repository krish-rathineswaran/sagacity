import { CalendarDays, Lock, SlidersHorizontal, Target, Unlock } from 'lucide-react';
import type { Project } from '../types';
import { cleanActivityText, truncate } from '../lib/utils';
import { CollapseButton } from './PanelChrome';

interface BriefPanelProps {
  project: Project;
  includedCount: number;
  candidateCount: number;
  onEdit: () => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

export function BriefPanel({ project, includedCount, candidateCount, onEdit, collapsed = false, onToggleCollapse }: BriefPanelProps) {
  const last = project.strategy?.lastAdaptation;
  const showDiff = last && last.mode !== 'initial' && last.mode !== 'seed';
  const added = showDiff ? (last.addedQueries || []).filter((q) => project.queries.some((x) => x.toLowerCase() === q.toLowerCase())) : [];
  const removed = showDiff ? last.removedQueries || [] : [];
  const yearFrom = project.yearFrom ?? null;
  const yearTo = project.yearTo ?? null;
  const yearText = yearFrom && yearTo ? `${yearFrom}–${yearTo}` : yearFrom ? `${yearFrom}–now` : yearTo ? `Up to ${yearTo}` : 'Any year';

  return (
    <>
      <header className="panel-head brief-head">
        <div>
          <h2>Plan &amp; scope</h2>
        </div>
        <div className="paper-head-actions">
          <button type="button" className="icon-button" onClick={onEdit} aria-label="Edit research brief" title="Edit research brief">
            <SlidersHorizontal size={16} />
          </button>
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="research brief" />}
        </div>
      </header>

      <div className="panel-scroll brief-scroll">
        <div className="brief-question">
          <span className="mini-label">Question</span>
          <p>{project.question}</p>
          {project.focus && (
            <span className="focus-chip" title={project.focus}>
              Focus: {truncate(project.focus, 64)}
            </span>
          )}
        </div>

        {(project.objectives || project.keywords.length > 0 || project.tags.length > 0) && (
          <div className="brief-block">
            <div className="brief-block-head">
              <span>Objectives &amp; keywords</span>
              <button type="button" className="text-button" onClick={onEdit}>
                Edit
              </button>
            </div>
            {project.objectives && (
              <p className="brief-objectives">
                <Target size={13} aria-hidden="true" /> {truncate(project.objectives, 260)}
              </p>
            )}
            {(project.keywords.length > 0 || project.tags.length > 0) && (
              <div className="topic-chips">
                {project.keywords.map((keyword) => (
                  <span key={`k-${keyword}`} className="topic-chip">
                    {keyword}
                  </span>
                ))}
                {project.tags.map((tag) => (
                  <span key={`t-${tag}`} className="topic-chip context-tag">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="brief-stats" aria-label="Source counts">
          <div>
            <strong>{includedCount}</strong>
            <span>included</span>
          </div>
          <div>
            <strong>{candidateCount}</strong>
            <span>candidates</span>
          </div>
          <div>
            <strong>{project.maxSources}</strong>
            <span>limit</span>
          </div>
        </div>

        <div className="brief-block">
          <div className="brief-block-head">
            <span>Scope</span>
            <button type="button" className="text-button" onClick={onEdit}>
              Edit
            </button>
          </div>
          <div className="scope-chips">
            <span className="scope-chip">
              <CalendarDays size={13} /> {yearText}
            </span>
            <span className={`scope-chip ${project.openAccessOnly ? 'moss' : ''}`}>
              {project.openAccessOnly ? <Unlock size={13} /> : <Lock size={13} />}
              {project.openAccessOnly ? 'Open access only' : 'Any access'}
            </span>
          </div>
        </div>

        <div className="brief-block">
          <div className="brief-block-head">
            <span>Active queries</span>
            <span className="tiny-count">{project.queries.length}</span>
          </div>
          <ol className="query-list">
            {project.queries.map((query, index) => (
              <li key={`${query}-${index}`}>
                <span className="query-num">{index + 1}</span>
                <p>{query}</p>
              </li>
            ))}
          </ol>
        </div>

        {last && (
          <div className="brief-block adaptation-block">
            <div className="brief-block-head">
              <span>Latest adaptation</span>
            </div>
            <p className="adaptation-text">{cleanActivityText(last.interpretation)}</p>
            {added.length > 0 && (
              <div className="diff-group">
                <span className="diff-tag diff-added">+ added</span>
                <ul>
                  {added.slice(0, 3).map((query) => (
                    <li key={query}>{truncate(query, 96)}</li>
                  ))}
                </ul>
              </div>
            )}
            {removed.length > 0 && (
              <div className="diff-group">
                <span className="diff-tag diff-removed">− removed</span>
                <ul>
                  {removed.slice(0, 2).map((query) => (
                    <li key={query}>{truncate(query, 96)}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="brief-cta">
          <button type="button" className="btn btn-secondary btn-sm btn-block" onClick={onEdit}>
            <SlidersHorizontal size={14} /> Edit brief &amp; scope
          </button>
          <p className="panel-footnote">Changes update the plan and start a new search.</p>
        </div>
      </div>
    </>
  );
}
