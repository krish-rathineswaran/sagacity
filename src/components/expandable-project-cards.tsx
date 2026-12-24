'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, FileText, Maximize2, X } from 'lucide-react';
import type { Project } from '../types';
import { stageLabel } from '../lib/utils';
import { useOutsideClick } from '@/hooks/use-outside-click';

interface ProjectExpandableCardsProps {
  projects: Project[];
  onOpenProject: (id: string) => void;
}

/**
 * Project grid with expandable cards. A click expands the card into a panel
 * with the project summary and an "Open project" action. Escape, a backdrop
 * click, or the close button collapses it again.
 */
export function ProjectExpandableCards({ projects, onOpenProject }: ProjectExpandableCardsProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const active = activeId ? projects.find((project) => project.id === activeId) || null : null;

  const close = useCallback(() => setActiveId(null), []);
  useOutsideClick(panelRef, close);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveId(null);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active]);

  useEffect(() => {
    if (activeId && !projects.some((project) => project.id === activeId)) setActiveId(null);
  }, [activeId, projects]);

  const openProject = (id: string) => {
    setActiveId(null);
    onOpenProject(id);
  };

  const countsFor = (project: Project) => {
    const included = project.includedCount ?? 0;
    const candidates = project.candidateCount ?? Math.max(0, (project.paperCount ?? 0) - included);
    return { included, candidates, total: included + candidates };
  };

  const gridClass = `sa-project-grid${projects.length === 1 ? ' sa-project-grid-single' : projects.length === 2 ? ' sa-project-grid-pair' : ''}`;

  return (
    <>
      <ul className={gridClass}>
        {projects.map((project) => {
          const { included, candidates, total } = countsFor(project);
          return (
            <motion.li key={project.id} layoutId={`xcard-${project.id}-${uid}`} className="min-w-0">
              <button
                type="button"
                className="sa-project-card h-full"
                onClick={() => setActiveId(project.id)}
                aria-haspopup="dialog"
                aria-expanded={activeId === project.id}
                aria-label={`Show project details: ${project.title}`}
              >
                <span className="sa-project-card-top">
                  <span className={`stage-pill stage-${project.stage}`}>{stageLabel(project.stage)}</span>
                  {project.archived && <span className="mode-pill">Archived</span>}
                  {project.synthesisStale && <span className="mode-pill mode-stale">Needs rebuild</span>}
                  <span className="sa-project-card-arrow" aria-hidden="true">
                    <Maximize2 size={14} />
                  </span>
                </span>
                <h3 className="sa-serif">{project.title}</h3>
                <p className="sa-project-question">{project.question}</p>
                {project.keywords.length > 0 && (
                  <span className="sa-tag-row">
                    {project.keywords.slice(0, 4).map((keyword) => (
                      <span key={keyword} className="sa-tag">
                        {keyword}
                      </span>
                    ))}
                  </span>
                )}
                {total > 0 && (
                  <span className="sa-project-meter" aria-hidden="true">
                    {included > 0 && (
                      <span style={{ width: `${(included / Math.max(1, total)) * 100}%`, background: 'var(--accent)' }} />
                    )}
                    {candidates > 0 && (
                      <span style={{ width: `${(candidates / Math.max(1, total)) * 100}%`, background: 'var(--n-6)' }} />
                    )}
                  </span>
                )}
                <span className="sa-project-card-foot">
                  <span>
                    <FileText size={14} /> {included} included
                    {candidates ? `, ${candidates} candidates` : ''}
                  </span>
                </span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
        {active && (
          <>
            <motion.div
              key="xcard-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[110] bg-black/70 backdrop-blur-sm"
              onClick={close}
              aria-hidden="true"
            />
            <div key="xcard-layer" className="pointer-events-none fixed inset-0 z-[120] grid place-items-center p-4">
              <motion.div
                layoutId={`xcard-${active.id}-${uid}`}
                ref={panelRef}
                role="dialog"
                aria-modal="true"
                aria-label={`Project details: ${active.title}`}
                className="dialog-surface pointer-events-auto relative flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-solid"
              >
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close project details"
                  className="absolute right-4 top-4 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-solid border-[var(--border-soft)] bg-transparent text-[var(--text-2)] hover:bg-white/[0.05] hover:text-[var(--text)]"
                >
                  <X size={16} />
                </button>

                {(() => {
                  const { included, candidates, total } = countsFor(active);
                  return (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      transition={{ delay: 0.12 }}
                      className="flex flex-col gap-4 overflow-y-auto p-5 sm:p-6"
                    >
                      <div className="flex flex-wrap items-center gap-2 pr-12">
                        <span className={`stage-pill stage-${active.stage}`}>{stageLabel(active.stage)}</span>
                        {active.archived && <span className="mode-pill">Archived</span>}
                        {active.synthesisStale && <span className="mode-pill mode-stale">Needs rebuild</span>}
                      </div>

                      <div>
                        <h3 className="m-0 text-lg font-semibold leading-snug text-[var(--text)]">{active.title}</h3>
                        <p className="mt-2 text-sm leading-relaxed text-[var(--text-2)]">{active.question}</p>
                      </div>

                      <div className="grid grid-cols-3 gap-2">
                        <div className="rounded-lg border border-solid border-[var(--border-faint)] bg-transparent px-4 py-2">
                          <span className="block text-[11px] font-semibold text-[var(--muted)]">Included</span>
                          <strong className="mt-1 block text-xl font-semibold leading-none text-[var(--text)]">{included}</strong>
                        </div>
                        <div className="rounded-lg border border-solid border-[var(--border-faint)] bg-transparent px-4 py-2">
                          <span className="block text-[11px] font-semibold text-[var(--muted)]">Candidates</span>
                          <strong className="mt-1 block text-xl font-semibold leading-none text-[var(--text)]">{candidates}</strong>
                        </div>
                        <div className="rounded-lg border border-solid border-[var(--border-faint)] bg-transparent px-4 py-2">
                          <span className="block text-[11px] font-semibold text-[var(--muted)]">Source limit</span>
                          <strong className="mt-1 block text-xl font-semibold leading-none text-[var(--text)]">{active.maxSources}</strong>
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 flex items-center justify-between text-[11px] text-[var(--muted)]">
                          <span>Sources in this project</span>
                          <span>
                            {included} of {total} included
                          </span>
                        </div>
                        <div className="sa-project-meter" aria-hidden="true">
                          {included > 0 && (
                            <span style={{ width: `${(included / Math.max(1, total)) * 100}%`, background: 'var(--accent)' }} />
                          )}
                          {candidates > 0 && (
                            <span style={{ width: `${(candidates / Math.max(1, total)) * 100}%`, background: 'var(--moss)' }} />
                          )}
                        </div>
                      </div>

                      {active.keywords.length > 0 && (
                        <div className="sa-tag-row">
                          {active.keywords.slice(0, 8).map((keyword) => (
                            <span key={keyword} className="sa-tag">
                              {keyword}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-2">
                        <button type="button" className="btn btn-primary" onClick={() => openProject(active.id)}>
                          <ArrowRight size={16} /> Open project
                        </button>
                        <button type="button" className="btn btn-secondary" onClick={close}>
                          Close
                        </button>
                      </div>
                    </motion.div>
                  );
                })()}
              </motion.div>
            </div>
          </>
        )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
