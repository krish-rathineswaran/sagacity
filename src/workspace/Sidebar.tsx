import { FolderPlus, LayoutDashboard, LogOut, Plus, Settings, X } from 'lucide-react';
import type { Project, User } from '../types';
import { Brand } from '../components/Brand';
import { initials, stageLabel } from '../lib/utils';

interface SidebarProps {
  user: User;
  projects: Project[];
  activeProjectId: string | null;
  activeNav?: 'dashboard' | 'new' | 'settings' | null;
  open: boolean;
  onClose: () => void;
  onHome: () => void;
  onNewProject: () => void;
  onSelectProject: (id: string) => void;
  onSettings: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  user,
  projects,
  activeProjectId,
  activeNav = null,
  open,
  onClose,
  onHome,
  onNewProject,
  onSelectProject,
  onSettings,
  onSignOut,
}: SidebarProps) {
  return (
    <>
      {open && <button type="button" className="sidebar-scrim" aria-label="Close project menu" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Navigation, projects, and account">
        <div className="sidebar-top">
          <Brand onClick={onHome} />
          <button type="button" className="icon-button sidebar-close" onClick={onClose} aria-label="Close menu">
            <X size={18} />
          </button>
        </div>

        <nav className="sa-side-nav" aria-label="Main">
          <button
            type="button"
            className={`sa-side-link ${activeNav === 'dashboard' && !activeProjectId ? 'active' : ''}`}
            onClick={onHome}
            aria-current={activeNav === 'dashboard' && !activeProjectId ? 'page' : undefined}
          >
            <LayoutDashboard size={16} aria-hidden="true" /> Dashboard
          </button>
          <button
            type="button"
            className={`sa-side-link ${activeNav === 'new' ? 'active' : ''}`}
            onClick={onNewProject}
            aria-current={activeNav === 'new' ? 'page' : undefined}
          >
            <FolderPlus size={16} aria-hidden="true" /> New project
          </button>
          <button
            type="button"
            className={`sa-side-link ${activeNav === 'settings' ? 'active' : ''}`}
            onClick={onSettings}
            aria-current={activeNav === 'settings' ? 'page' : undefined}
          >
            <Settings size={16} aria-hidden="true" /> Settings
          </button>
        </nav>

        <button type="button" className="btn btn-primary new-project-btn" onClick={onNewProject}>
          <Plus size={17} /> New project
        </button>

        <div className="sidebar-section-head">
          <span>Research projects</span>
          <span className="count-badge">{projects.length}</span>
        </div>

        <div className="sidebar-projects">
          {projects.length === 0 && <p className="sidebar-empty">Your research projects will appear here.</p>}
          {projects.map((project) => {
            const active = project.id === activeProjectId;
            return (
              <button
                key={project.id}
                type="button"
                className={`project-item ${active ? 'active' : ''}`}
                onClick={() => onSelectProject(project.id)}
                aria-current={active ? 'page' : undefined}
                title={project.title}
              >
                <span className="project-item-top">
                  <span className="project-item-title">{project.title}</span>
                  {project.synthesisStale && <span className="stale-dot" title="Synthesis needs a rebuild" />}
                </span>
                <span className="project-item-meta">
                  {project.includedCount ?? 0} included, {stageLabel(project.stage)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar" aria-hidden="true">
              {initials(user.name)}
            </span>
            <div className="sidebar-user-text">
              <strong>{user.name}</strong>
              <span>{user.email}</span>
            </div>
            <button type="button" className="icon-button" onClick={onSignOut} aria-label="Sign out" title="Sign out">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
