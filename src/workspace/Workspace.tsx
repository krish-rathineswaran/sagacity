import { useCallback, useEffect, useState } from 'react';
import { LoaderCircle, Menu, Plus } from 'lucide-react';
import { projectApi, ApiError } from '../lib/api';
import type { Project, ProjectBundle, User } from '../types';
import { Brand } from '../components/Brand';
import { useToast } from '../components/Toast';
import { Sidebar } from './Sidebar';
import { Dashboard } from './Dashboard';
import { NewProjectPage } from './NewProjectPage';
import { SettingsPage } from './SettingsPage';
import { ProjectWorkspace, type ProjectSection } from './ProjectWorkspace';

interface WorkspaceProps {
  user: User;
  path: string;
  navigate: (to: string, replace?: boolean) => void;
  onSignOut: () => void;
}

function summaryFromBundle(bundle: ProjectBundle): Project {
  const { project, papers } = bundle;
  const included = papers.filter((paper) => paper.included).length;
  return {
    ...project,
    paperCount: papers.length,
    includedCount: included,
    candidateCount: papers.length - included,
    lastSynthesisMode: bundle.synthesis?.mode || null,
    lastSynthesisAt: bundle.synthesis?.createdAt || null,
  };
}

function WorkspaceLoading() {
  return (
    <div className="workspace-loading" role="status">
      <LoaderCircle size={22} className="spin" />
      <div>
        <strong>Opening your project…</strong>
        <span>Loading the brief, sources, synthesis, and agent memory.</span>
      </div>
    </div>
  );
}

const SECTIONS: ProjectSection[] = ['overview', 'discover', 'inbox', 'papers', 'synthesis', 'graph', 'review'];

function parseSection(rest: string[]): { section: ProjectSection; paperId: string | null } {
  const [first, second] = rest;
  if (first === 'papers') {
    if (second) return { section: 'paper', paperId: decodeURIComponent(second) };
    return { section: 'papers', paperId: null };
  }
  if (first && (SECTIONS as string[]).includes(first)) return { section: first as ProjectSection, paperId: null };
  return { section: 'overview', paperId: null };
}

export function Workspace({ user, path, navigate, onSignOut }: WorkspaceProps) {
  const { notify } = useToast();
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [bundle, setBundle] = useState<ProjectBundle | null>(null);
  const [bundleLoading, setBundleLoading] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const pathname = path.split('?')[0];
  const projectMatch = pathname.match(/^\/app\/p\/([^/]+)(?:\/(.*))?$/);
  const projectId = projectMatch ? decodeURIComponent(projectMatch[1]) : null;
  const { section, paperId } = projectMatch ? parseSection((projectMatch[2] || '').split('/').filter(Boolean)) : { section: 'overview' as ProjectSection, paperId: null };
  const isNew = pathname === '/app/new';
  const isSettings = pathname === '/app/settings';
  const activeNav = isNew ? 'new' : isSettings ? 'settings' : projectId ? null : 'dashboard';

  const loadProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const result = await projectApi.list();
      setProjects(result.projects);
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) notify(err.message, 'error');
    } finally {
      setProjectsLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    if (!projectId) {
      setBundle(null);
      setBundleLoading(false);
      return;
    }
    let cancelled = false;
    setBundleLoading(true);
    projectApi
      .get(projectId)
      .then((result) => {
        if (cancelled) return;
        setBundle(result);
        const summary = summaryFromBundle(result);
        setProjects((current) => [summary, ...current.filter((p) => p.id !== summary.id)]);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) return;
        notify(err instanceof ApiError ? err.message : 'Could not open that project.', 'error');
        navigate('/app', true);
      })
      .finally(() => {
        if (!cancelled) setBundleLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, navigate, notify]);

  const handleBundleChange = useCallback((updated: ProjectBundle) => {
    const summary = summaryFromBundle(updated);
    setBundle((current) => (current && current.project.id === updated.project.id ? updated : current));
    setProjects((current) => [summary, ...current.filter((p) => p.id !== summary.id)]);
  }, []);

  const handleNewProject = () => {
    setSidebarOpen(false);
    navigate('/app/new');
  };

  const handleAsk = (question: string) => {
    const clean = question.trim();
    if (clean.length < 8) {
      notify('Write a research question with at least 8 characters first.', 'error');
      return;
    }
    navigate(`/app/new?q=${encodeURIComponent(clean)}`);
  };

  const handleCreated = (created: ProjectBundle) => {
    const summary = summaryFromBundle(created);
    setProjects((current) => [summary, ...current.filter((p) => p.id !== summary.id)]);
    setBundle(created);
    navigate(`/app/p/${created.project.id}`);
  };

  const handleSelectProject = (id: string) => {
    setSidebarOpen(false);
    navigate(`/app/p/${id}`);
  };

  const handleHome = () => {
    setSidebarOpen(false);
    navigate('/app');
  };

  const handleOpenSettings = () => {
    setSidebarOpen(false);
    navigate('/app/settings');
  };

  const handleDeleted = (id: string) => {
    setProjects((current) => current.filter((p) => p.id !== id));
    setBundle(null);
    navigate('/app');
    notify('Project deleted.', 'info');
  };

  const activeBundle = projectId && bundle?.project.id === projectId ? bundle : null;

  return (
    <div className="app-shell">
      <Sidebar
        user={user}
        projects={projects}
        activeProjectId={projectId}
        activeNav={activeNav}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onHome={handleHome}
        onNewProject={handleNewProject}
        onSelectProject={handleSelectProject}
        onSettings={handleOpenSettings}
        onSignOut={onSignOut}
      />

      <div className="app-main">
        <header className="mobile-topbar">
          <button type="button" className="icon-button" onClick={() => setSidebarOpen(true)} aria-label="Open navigation menu">
            <Menu size={20} />
          </button>
          <button type="button" className="mobile-brand" onClick={handleHome} aria-label="Sagacity dashboard">
            <Brand compact />
            <span>Sagacity</span>
          </button>
          <button type="button" className="icon-button" onClick={handleNewProject} aria-label="New project">
            <Plus size={20} />
          </button>
        </header>

        {projectId ? (
          activeBundle ? (
            <ProjectWorkspace
              key={activeBundle.project.id}
              bundle={activeBundle}
              section={section}
              paperId={paperId}
              onBundleChange={handleBundleChange}
              onDeleted={() => handleDeleted(activeBundle.project.id)}
              navigate={navigate}
            />
          ) : (
            <WorkspaceLoading />
          )
        ) : isNew ? (
          <NewProjectPage onCreated={handleCreated} onBack={handleHome} />
        ) : isSettings ? (
          <SettingsPage user={user} onBack={handleHome} onSignOut={onSignOut} />
        ) : (
          <Dashboard
            user={user}
            projects={projects}
            loading={projectsLoading || bundleLoading}
            onAsk={handleAsk}
            onOpenProject={handleSelectProject}
            onNewProject={handleNewProject}
          />
        )}
      </div>
    </div>
  );
}
