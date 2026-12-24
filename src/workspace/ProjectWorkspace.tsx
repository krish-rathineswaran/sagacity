import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Clock,
  Compass,
  FileSearch,
  FileText,
  Inbox,
  LayoutDashboard,
  LoaderCircle,
  Network,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { ApiError, adaptiveApi, projectApi } from '../lib/api';
import type {
  BusyState,
  CitationStyle,
  LibraryFilter,
  Paper,
  ProjectBundle,
  SearchFilters,
  Stage,
  VerificationStatus,
} from '../types';
import { cleanActivityText, countWords, relativeTime, stageLabel, truncate } from '../lib/utils';
import { useToast } from '../components/Toast';
import { Modal } from '../components/Modal';
import { BriefModal } from './BriefModal';
import { BriefPanel } from './BriefPanel';
import { LibraryPanel } from './LibraryPanel';
import { PaperPanel } from './PaperPanel';
import { RecommendationInbox } from './RecommendationInbox';
import { SynthesisPanel } from './SynthesisPanel';
import { AgentPanel } from './AgentPanel';
import { ReviewPanel } from './ReviewPanel';
import { VisualizationPanel } from './VisualizationPanel';
import { ProjectSignals } from './ResearchCharts';

export type ProjectSection = 'overview' | 'discover' | 'inbox' | 'papers' | 'paper' | 'synthesis' | 'graph' | 'review';

interface ProjectWorkspaceProps {
  bundle: ProjectBundle;
  section: ProjectSection;
  paperId: string | null;
  onBundleChange: (bundle: ProjectBundle) => void;
  onDeleted: () => void;
  navigate: (to: string, replace?: boolean) => void;
}

const IDLE: BusyState = { type: null, label: '', detail: '' };

const NAV: { key: Exclude<ProjectSection, 'paper'>; label: string; icon: LucideIcon }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'discover', label: 'Discovery', icon: Compass },
  { key: 'inbox', label: 'Inbox', icon: Inbox },
  { key: 'papers', label: 'Saved papers', icon: Bookmark },
  { key: 'synthesis', label: 'Synthesis', icon: Sparkles },
  { key: 'graph', label: 'Knowledge graph', icon: Network },
  { key: 'review', label: 'Literature review', icon: PenLine },
];

const SECTION_PATH: Record<ProjectSection, string> = {
  overview: '',
  discover: '/discover',
  inbox: '/inbox',
  papers: '/papers',
  paper: '/papers',
  synthesis: '/synthesis',
  graph: '/graph',
  review: '/review',
};

const SECTION_STAGE: Record<ProjectSection, Stage> = {
  overview: 'discover',
  discover: 'discover',
  inbox: 'discover',
  papers: 'discover',
  paper: 'analyze',
  synthesis: 'synthesize',
  graph: 'synthesize',
  review: 'review',
};

const SECTION_INTRO: Record<Exclude<ProjectSection, 'paper'>, { title: string; copy: string }> = {
  overview: {
    title: 'Project overview',
    copy: 'The question, scope, evidence base, and agent memory for this project.',
  },
  discover: {
    title: 'Find real sources',
    copy: 'Search four academic indexes. Duplicate records are removed.',
  },
  inbox: {
    title: 'Review ranked recommendations',
    copy: 'Ranked by relevance and learned preferences. Save, reject, rate, or correct a paper.',
  },
  papers: {
    title: 'Your source library',
    copy: 'Included sources count toward synthesis. Rejected papers stay as candidates.',
  },
  synthesis: {
    title: 'Compare evidence across sources',
    copy: 'Themes, methods, conflicts, and gaps. Each claim cites a real source.',
  },
  graph: {
    title: 'Map the evidence',
    copy: 'See how sources support, extend, or challenge each other.',
  },
  review: {
    title: 'Outline, draft, and cite',
    copy: 'Build an outline, edit the draft, and add references.',
  },
};

export function ProjectWorkspace({ bundle, section, paperId, onBundleChange, onDeleted, navigate }: ProjectWorkspaceProps) {
  const { notify } = useToast();
  const { project, papers, synthesis, activities, feedback } = bundle;

  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>(section === 'papers' ? 'included' : 'all');
  const [searchInput, setSearchInput] = useState('');
  const [busy, setBusy] = useState<BusyState>(IDLE);
  const [briefOpen, setBriefOpen] = useState(false);
  const [draft, setDraft] = useState(project.reviewDraft || '');
  const [draftStatus, setDraftStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [filters, setFilters] = useState<SearchFilters>({ sort: 'relevance' });
  const [rejecting, setRejecting] = useState<Paper | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectBusy, setRejectBusy] = useState(false);

  const lastSavedDraftRef = useRef(project.reviewDraft || '');
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const isBusy = busy.type !== null;
  const includedPapers = papers.filter((paper) => paper.included);
  const selectedPaper = paperId ? papers.find((paper) => paper.id === paperId) || null : null;
  const citationStyle: CitationStyle = project.citationStyle || 'apa';
  const basePath = `/app/p/${project.id}`;

  useEffect(() => {
    setLibraryFilter(section === 'papers' ? 'included' : 'all');
  }, [section]);

  // Debounced autosave for the review draft.
  useEffect(() => {
    const snapshot = draft;
    if (snapshot === lastSavedDraftRef.current) return;
    setDraftStatus('saving');
    const timer = window.setTimeout(async () => {
      try {
        await projectApi.saveReview(project.id, snapshot);
        lastSavedDraftRef.current = snapshot;
        setDraftStatus('saved');
      } catch (err) {
        setDraftStatus('error');
        notify(err instanceof ApiError ? `Draft not saved: ${err.message}` : 'Draft not saved. Check your connection.', 'error');
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [draft, project.id, notify]);

  // Flush an unsaved draft when the user leaves the project.
  useEffect(() => {
    return () => {
      if (draftRef.current !== lastSavedDraftRef.current) {
        projectApi.saveReview(project.id, draftRef.current).catch(() => undefined);
      }
    };
  }, [project.id]);

  const syncStage = async (nextStage: Stage) => {
    if (nextStage === project.stage) return;
    try {
      const result = await projectApi.setStage(project.id, nextStage);
      onBundleChange({ ...bundle, project: result.project });
    } catch {
      /* page navigation still works when the stage update fails */
    }
  };

  const go = (next: Exclude<ProjectSection, 'paper'>) => {
    navigate(`${basePath}${SECTION_PATH[next]}`);
    void syncStage(SECTION_STAGE[next]);
  };

  const openPaper = (id: string) => {
    navigate(`${basePath}/papers/${encodeURIComponent(id)}`);
    void syncStage('analyze');
  };

  const runSynthesis = async (baseBundle: ProjectBundle = bundle, announce = true): Promise<ProjectBundle | null> => {
    if (!baseBundle.papers.some((paper) => paper.included)) {
      if (announce) notify('Include at least one source before you synthesize.', 'error');
      return null;
    }
    setBusy({
      type: 'synthesis',
      label: 'Synthesizing the evidence…',
      detail: 'Reading abstracts, comparing methods, and checking every citation against real sources.',
    });
    try {
      const result = await projectApi.synthesize(baseBundle.project.id, true);
      onBundleChange(result);
      if (announce) {
        if (result.synthesis.mode === 'ai') {
          notify(`AI synthesis rebuilt from ${result.synthesis.sourceCount} source${result.synthesis.sourceCount === 1 ? '' : 's'}.`, 'success');
        } else {
          notify(
            result.synthesis.fallbackReason
              ? `Evidence map rebuilt. AI note: ${result.synthesis.fallbackReason}`
              : 'Evidence map rebuilt from real abstracts and metadata.',
            result.synthesis.fallbackReason ? 'warning' : 'info',
          );
        }
      }
      return result;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not build the synthesis. Try again.', 'error');
      return null;
    } finally {
      setBusy(IDLE);
    }
  };

  const toggleIncluded = async (paper: Paper, included: boolean, reason = '') => {
    if (isBusy) return;
    try {
      const result = await projectApi.setIncluded(project.id, paper.id, included, reason);
      onBundleChange(result);
      notify(
        included
          ? `Accepted “${truncate(paper.title, 52)}”. The synthesis is marked for rebuild.`
          : reason
            ? `Rejected “${truncate(paper.title, 52)}” with a reason. The agent remembers it.`
            : `Rejected “${truncate(paper.title, 52)}”. You can add a reason later.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update this source.', 'error');
    }
  };

  const submitPaperFeedback = async (
    paper: Paper,
    input: { action: 'rate' | 'correct' | 'save' | 'reject'; rating?: number | 'up' | 'down'; note?: string; relevant?: boolean },
  ): Promise<boolean> => {
    try {
      const result = await adaptiveApi.paperFeedback(project.id, paper.id, input);
      const updated = result.memories.length;
      notify(
        updated
          ? `Feedback saved. ${updated} learned preference signal${updated === 1 ? '' : 's'} updated for this project.`
          : 'Feedback saved for this project.',
        'success',
      );
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save feedback.', 'error');
      return false;
    }
  };

  const correctPaperAnalysis = async (paper: Paper, corrections: Record<string, string>, note: string): Promise<boolean> => {
    try {
      const result = await adaptiveApi.correctAnalysis(project.id, paper.id, corrections, note);
      onBundleChange(result);
      notify('AI brief corrected. The project memory will guide later briefs.', 'success');
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save the correction.', 'error');
      return false;
    }
  };

  /** Excluding a paper asks for an optional rejection reason so the agent can learn from it. */
  const requestExclude = (paper: Paper) => {
    if (isBusy) return;
    setRejecting(paper);
    setRejectReason(paper.rejectionReason || '');
  };

  const confirmReject = async () => {
    if (!rejecting || rejectBusy) return;
    setRejectBusy(true);
    await toggleIncluded(rejecting, false, rejectReason.trim());
    setRejectBusy(false);
    setRejecting(null);
  };

  const discoverCitations = async (paper: Paper, direction: 'citations' | 'references') => {
    if (isBusy) return;
    setBusy({
      type: 'search',
      label: direction === 'citations' ? 'Finding papers that cite this source…' : 'Finding papers this source cites…',
      detail: 'Linked records are fetched and deduplicated before they are added.',
    });
    try {
      const result = await projectApi.discoverCitations(project.id, paper.id, direction);
      onBundleChange(result);
      const discovery = result.discovery;
      if (discovery && discovery.added > 0) {
        notify(
          `${discovery.added} linked source${discovery.added === 1 ? '' : 's'} added (${discovery.includedAdded} included, ${discovery.candidatesAdded} candidate${discovery.candidatesAdded === 1 ? '' : 's'}).`,
          'success',
        );
      } else if (discovery?.errors?.length) {
        notify(discovery.errors[0], 'error');
      } else {
        notify('No new linked records were found for this source.', 'info');
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Citation discovery failed. Try again.', 'error');
    } finally {
      setBusy(IDLE);
    }
  };

  const addEvidence = async (
    paper: Paper,
    input: { claim: string; supportingPassage: string; location: string; evidenceType: string },
  ): Promise<boolean> => {
    if (isBusy) return false;
    try {
      const result = await projectApi.addEvidence(project.id, { paperId: paper.id, ...input });
      onBundleChange(result);
      const saved = (result.evidence || []).find((item) => item.claim === input.claim && item.paperId === paper.id);
      if (saved && saved.verificationStatus === 'verified') notify('Evidence saved. The passage matches the saved text and is verified.', 'success');
      else notify('Evidence saved as unverified. The quote was not found in the saved abstract or full text.', 'warning');
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save the evidence.', 'error');
      return false;
    }
  };

  const updateEvidence = async (evidenceId: string, input: { verificationStatus?: VerificationStatus; highlighted?: boolean }) => {
    if (isBusy) return;
    try {
      const result = await projectApi.updateEvidence(project.id, evidenceId, input);
      onBundleChange(result);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update the evidence record.', 'error');
    }
  };

  const removeEvidence = async (evidenceId: string) => {
    if (isBusy) return;
    try {
      const result = await projectApi.removeEvidence(project.id, evidenceId);
      onBundleChange(result);
      notify('Evidence record deleted.', 'info');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete the evidence record.', 'error');
    }
  };

  const addNote = async (input: { kind: 'note' | 'finding' | 'theme'; title?: string; content: string }): Promise<boolean> => {
    if (isBusy) return false;
    try {
      const result = await projectApi.addNote(project.id, input);
      onBundleChange(result);
      notify(
        input.kind === 'finding' ? 'Finding saved to the project.' : input.kind === 'theme' ? 'Theme saved to the project.' : 'Note saved to the project.',
        'success',
      );
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not save the note.', 'error');
      return false;
    }
  };

  const removeNote = async (noteId: string) => {
    if (isBusy) return;
    try {
      const result = await projectApi.removeNote(project.id, noteId);
      onBundleChange(result);
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete the note.', 'error');
    }
  };

  const changeCitationStyle = async (style: CitationStyle) => {
    if (style === citationStyle) return;
    try {
      const result = await projectApi.saveLayout(project.id, project.layout || {}, style);
      onBundleChange({ ...bundle, project: result.project });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Citation style was not saved. Check your connection.', 'error');
    }
  };

  const handleOutlineSaved = (updated: ProjectBundle['project']) => {
    onBundleChange({ ...bundle, project: updated });
  };

  const removePaper = async (paper: Paper) => {
    if (isBusy) return;
    const ok = window.confirm(`Remove this source from the project?\n\n${paper.title}`);
    if (!ok) return;
    try {
      const result = await projectApi.removePaper(project.id, paper.id);
      onBundleChange(result);
      if (section === 'paper' && paperId === paper.id) navigate(`${basePath}/papers`);
      notify('Source removed from the project.', 'info');
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not remove this source.', 'error');
    }
  };

  const analyzePaper = async (paper: Paper, mode: 'ai' | 'scan') => {
    if (isBusy) return;
    setBusy({
      type: 'analysis',
      label: mode === 'ai' ? 'Building an AI paper brief…' : 'Scanning the abstract…',
      detail: paper.hasFullText
        ? 'This paper’s title, metadata, abstract, and saved full text are used. No outside facts are added.'
        : 'This paper’s title, metadata, and abstract are used. Extract the full text first to add more evidence.',
    });
    try {
      const result = await projectApi.analyze(project.id, paper.id, mode);
      onBundleChange(result);
      if (result.warning) notify(result.warning, 'warning');
      else if (mode === 'ai') {
        notify(
          paper.hasFullText
            ? 'AI paper brief created from the abstract, metadata, and saved full text.'
            : 'AI paper brief created from the abstract and metadata.',
          'success',
        );
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not analyze this paper.', 'error');
    } finally {
      setBusy(IDLE);
    }
  };

  const extractPaperText = async (paper: Paper, refresh = false) => {
    if (isBusy) return;
    setBusy({
      type: 'fulltext',
      label: 'Extracting full text…',
      detail: 'The open PDF is read, its text is saved to research memory, and it becomes available to AI briefs and synthesis.',
    });
    try {
      const result = await projectApi.extractFullText(project.id, paper.id, refresh);
      const refreshed = await projectApi.get(project.id);
      onBundleChange(refreshed);
      const doc = result.document;
      const pages = doc.pageCount ? `${doc.extractedPages || doc.pageCount} of ${doc.pageCount} pages` : 'the PDF';
      notify(
        doc.cached ? 'Full text loaded from research memory.' : `Full text extracted from ${pages} and saved to research memory.`,
        'success',
      );
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not extract the full text. Try again.', 'error');
    } finally {
      setBusy(IDLE);
    }
  };

  const runManualSearch = async (query: string, activeFilters: SearchFilters = filters) => {
    const clean = query.trim().replace(/\s+/g, ' ');
    if (clean.length < 2) {
      notify('Enter at least 2 characters to search.', 'error');
      return;
    }
    if (isBusy) return;
    setBusy({
      type: 'search',
      label: 'Searching academic indexes…',
      detail: `Academic indexes are looking for real records that match “${truncate(clean, 60)}”.`,
    });
    try {
      const result = await projectApi.search(project.id, clean, activeFilters);
      onBundleChange(result);
      const discovery = result.discovery;
      if (discovery && discovery.added > 0) {
        setSearchInput('');
        setLibraryFilter('all');
        notify(
          `${discovery.added} new source${discovery.added === 1 ? '' : 's'} added (${discovery.includedAdded} included, ${discovery.candidatesAdded} candidate${discovery.candidatesAdded === 1 ? '' : 's'}).`,
          'success',
        );
      } else if (discovery?.errors?.length) {
        notify(discovery.errors[0], 'error');
      } else {
        notify('No new records matched that query. Try different terms or widen the scope in Edit brief.', 'info');
      }
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'The search failed. Try again.', 'error');
    } finally {
      setBusy(IDLE);
    }
  };

  const runFeedback = async (message: string, preset?: string): Promise<boolean> => {
    if (isBusy) return false;
    const clean = message.trim();
    if (clean.length < 2) {
      notify('Tell the agent what to change.', 'error');
      return false;
    }
    setBusy({
      type: 'feedback',
      label: 'Adapting your research plan…',
      detail: preset
        ? 'Applying your steering choice, searching the indexes, and marking the synthesis for rebuild.'
        : 'The AI planner is reading your feedback, revising queries, scope, and focus, then searching the indexes.',
    });
    try {
      const feedbackResult = await projectApi.feedback(project.id, clean, preset);
      onBundleChange(feedbackResult);
      if (feedbackResult.aiWarning) {
        notify('The AI planner was unavailable, so rule-based adaptation was used instead.', 'warning');
      }
      const adaptation = feedbackResult.adaptation;
      if (!adaptation?.changed) {
        notify('Feedback reviewed. The research plan did not need to change.', 'info');
        return true;
      }
      const added = feedbackResult.discovery?.added || 0;
      const includedNow = feedbackResult.papers.filter((paper) => paper.included).length;
      if (includedNow > 0) {
        setBusy({
          type: 'synthesis',
          label: 'Rebuilding the synthesis with new evidence…',
          detail: 'Re-reading the evidence base and checking every citation against real sources.',
        });
        try {
          const synthResult = await projectApi.synthesize(project.id, true);
          onBundleChange(synthResult);
          if (synthResult.synthesis.mode === 'ai') {
            notify(`Added ${added} new source${added === 1 ? '' : 's'}. Synthesis rebuilt.`, 'success');
          } else {
            notify('AI was not used, so the evidence map was rebuilt from abstracts.', 'warning');
          }
        } catch (err) {
          notify(
            `The plan changed, but the synthesis rebuild failed: ${err instanceof ApiError ? err.message : 'unknown error'}`,
            'error',
          );
        }
      } else {
        notify('Plan updated. Include a source to rebuild the synthesis.', 'success');
      }
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not send feedback to the agent.', 'error');
      return false;
    } finally {
      setBusy(IDLE);
    }
  };

  const handleBriefUpdated = async (result: ProjectBundle & { changed: boolean }, message: string) => {
    onBundleChange(result);
    setBriefOpen(false);
    notify(message, result.changed ? 'success' : 'info');
    if (result.changed && result.synthesis && result.papers.some((paper) => paper.included)) {
      const rebuilt = await runSynthesis(result, false);
      if (rebuilt?.synthesis) {
        const mode = rebuilt.synthesis.mode;
        notify(
          mode === 'ai' ? 'Brief changed. The agent searched again and rebuilt the AI synthesis.' : 'Brief changed. The agent searched again and rebuilt the evidence map.',
          mode === 'ai' ? 'success' : 'info',
        );
      }
    }
  };

  const handleDeleteProject = async () => {
    if (isBusy) return;
    const ok = window.confirm(`Delete “${project.title}”?\n\nThis removes its sources, syntheses, feedback, and draft. This cannot be undone.`);
    if (!ok) return;
    try {
      await projectApi.remove(project.id);
      onDeleted();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete the project.', 'error');
    }
  };

  const activeNav: Exclude<ProjectSection, 'paper'> = section === 'paper' ? 'papers' : section;
  const intro = SECTION_INTRO[activeNav];
  const evidenceCount = (bundle.evidence || []).length;
  const notes = bundle.notes || [];
  const relations = synthesis?.payload.relations || [];
  const themes = synthesis?.payload.themes || [];
  const draftWords = countWords(draft || project.reviewDraft || '');

  const renderLibrary = () => (
    <section className="panel page-panel panel-library" aria-label="Source library">
      <LibraryPanel
        papers={papers}
        filter={libraryFilter}
        onFilterChange={setLibraryFilter}
        selectedPaperId={paperId}
        onSelectPaper={openPaper}
        onToggleIncluded={(paper, included) => (included ? toggleIncluded(paper, true) : requestExclude(paper))}
        onRemovePaper={removePaper}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        onSearch={(query, activeFilters) => runManualSearch(query, activeFilters || filters)}
        filters={filters}
        onFiltersChange={setFilters}
        busy={isBusy}
        maxSources={project.maxSources}
      />
    </section>
  );

  const renderInbox = () => (
    <section className="panel page-panel panel-inbox" aria-label="Recommendation inbox">
      <RecommendationInbox
        projectId={project.id}
        onBundleChange={onBundleChange}
        onOpenPaper={openPaper}
        onGoDiscover={() => go('discover')}
      />
    </section>
  );

  const renderPaper = () => {
    if (!selectedPaper) {
      return (
        <div className="sa-card sa-empty">
          <div className="sa-empty-icon">
            <FileSearch size={22} />
          </div>
          <h3 className="sa-serif">Paper not found</h3>
          <p>This paper is not in the project library. It may have been removed.</p>
          <button type="button" className="btn btn-primary" onClick={() => go('papers')}>
            <Bookmark size={16} /> Back to saved papers
          </button>
        </div>
      );
    }
    return (
      <section className="panel page-panel panel-paper" aria-label="Paper reader">
        <PaperPanel
          paper={selectedPaper}
          evidence={bundle.evidence || []}
          citationStyle={citationStyle}
          onCitationStyleChange={changeCitationStyle}
          onAnalyze={analyzePaper}
          onExtractText={extractPaperText}
          extracting={busy.type === 'fulltext'}
          onToggleIncluded={(paper, included) => (included ? toggleIncluded(paper, true) : requestExclude(paper))}
          onPaperFeedback={submitPaperFeedback}
          onCorrectAnalysis={correctPaperAnalysis}
          onRemove={removePaper}
          onDiscoverCitations={discoverCitations}
          onAddEvidence={addEvidence}
          onUpdateEvidence={updateEvidence}
          onRemoveEvidence={removeEvidence}
          busy={isBusy}
        />
      </section>
    );
  };

  const renderSynthesis = () => (
    <section className="panel page-panel panel-synthesis" aria-label="Research synthesis">
      <SynthesisPanel
        project={project}
        synthesis={synthesis}
        includedCount={includedPapers.length}
        busy={isBusy}
        onRebuild={() => runSynthesis(bundle, true)}
        onOpenPaper={openPaper}
        onGoReview={() => go('review')}
      />
    </section>
  );

  const renderReview = () => (
    <section className="panel page-panel panel-review" aria-label="Literature review editor">
      <ReviewPanel
        project={project}
        synthesis={synthesis}
        draft={draft}
        onDraftChange={setDraft}
        draftStatus={draftStatus}
        citationStyle={citationStyle}
        onCitationStyleChange={changeCitationStyle}
        onOutlineSaved={handleOutlineSaved}
        busy={isBusy}
        onGoSynthesize={() => go('synthesis')}
        onOpenPaper={openPaper}
      />
    </section>
  );

  const renderGraph = () => (
    <div className="sa-stack">
      {synthesis ? (
        <div className="sa-graph-wrap">
          <VisualizationPanel synthesis={synthesis} onOpenPaper={openPaper} />
        </div>
      ) : (
        <div className="sa-card sa-empty">
          <div className="sa-empty-icon">
            <Network size={22} />
          </div>
          <h3 className="sa-serif">No knowledge graph yet</h3>
          <p>Build a synthesis first. The graph uses the themes, methods, relations, and gaps from the included sources.</p>
          <button type="button" className="btn btn-primary" onClick={() => void runSynthesis(bundle, true)} disabled={isBusy || includedPapers.length === 0}>
            {isBusy ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />} Build synthesis
          </button>
        </div>
      )}
      {synthesis && relations.length > 0 && (
        <section className="sa-card">
          <h2 className="sa-serif">How the sources connect</h2>
          <ul className="sa-relation-list">
            {relations.map((relation, index) => (
              <li key={`${relation.from}-${relation.to}-${index}`}>
                <span className={`sa-relation-pill rel-${relation.relation}`}>{relation.relation}</span>
                <div>
                  <p>
                    <button
                      type="button"
                      className="sa-inline-link"
                      onClick={() => {
                        const source = synthesis.payload.sources.find((s) => s.ref === relation.from);
                        if (source) openPaper(source.paperId);
                      }}
                    >
                      {relation.from}
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      className="sa-inline-link"
                      onClick={() => {
                        const source = synthesis.payload.sources.find((s) => s.ref === relation.to);
                        if (source) openPaper(source.paperId);
                      }}
                    >
                      {relation.to}
                    </button>
                  </p>
                  <span>{relation.explanation}</span>
                  {relation.scopeNote && <small>Scope note: {relation.scopeNote}</small>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  const renderOverview = () => (
    <div className="sa-project-overview">
      <ProjectSignals bundle={bundle} />

      <div className="sa-overview-grid">
        <div className="sa-stack">
          <section className="panel panel-brief sa-overview-brief" aria-label="Research brief">
            <BriefPanel
              project={project}
              includedCount={includedPapers.length}
              candidateCount={papers.length - includedPapers.length}
              onEdit={() => setBriefOpen(true)}
            />
          </section>

          <section className="sa-card" aria-labelledby="overview-activity-title">
            <h2 id="overview-activity-title" className="sa-serif">
              Recent project activity
            </h2>
            {activities.length === 0 ? (
              <p className="sa-card-copy">Activity appears here as discovery, analysis, and synthesis run.</p>
            ) : (
              <ul className="sa-activity-list">
                {activities.slice(0, 4).map((activity) => (
                  <li key={activity.id}>
                    <span className="sa-activity-dot" aria-hidden="true" />
                    <div>
                      <strong>{cleanActivityText(activity.title)}</strong>
                      {activity.detail && <span>{truncate(cleanActivityText(activity.detail), 90)}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel panel-agent sa-overview-agent" aria-label="Research agent and context">
            <AgentPanel
              project={project}
              activities={activities}
              feedback={feedback}
              busy={busy}
              onFeedback={runFeedback}
              notes={notes}
              evidence={bundle.evidence || []}
              papers={papers}
              searchHistory={bundle.searchHistory || []}
              onAddNote={addNote}
              onRemoveNote={removeNote}
            />
          </section>
        </div>

        <aside className="sa-stack">
          <section className="sa-card" aria-labelledby="overview-steps-title">
            <h2 id="overview-steps-title" className="sa-serif">
              Go to a step
            </h2>
            <div className="sa-step-links">
              <button type="button" className="sa-step-link" onClick={() => go('discover')}>
                <Compass size={17} aria-hidden="true" />
                <div>
                  <strong>Discovery</strong>
                  <span>Search and add real records</span>
                </div>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="sa-step-link" onClick={() => go('papers')}>
                <Bookmark size={17} aria-hidden="true" />
                <div>
                  <strong>Saved papers</strong>
                  <span>{includedPapers.length} included, {papers.length} saved</span>
                </div>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="sa-step-link" onClick={() => go('synthesis')}>
                <Sparkles size={17} aria-hidden="true" />
                <div>
                  <strong>Research synthesis</strong>
                  <span>{synthesis ? `${themes.length} themes, ${synthesis.payload.methodologies.length} methods` : 'Not built yet'}</span>
                </div>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="sa-step-link" onClick={() => go('graph')}>
                <Network size={17} aria-hidden="true" />
                <div>
                  <strong>Knowledge graph</strong>
                  <span>{synthesis ? `${relations.length} source relations` : 'Needs a synthesis'}</span>
                </div>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <button type="button" className="sa-step-link" onClick={() => go('review')}>
                <PenLine size={17} aria-hidden="true" />
                <div>
                  <strong>Literature review</strong>
                  <span>{draftWords > 0 ? `${draftWords} words in draft` : 'Outline and draft'}</span>
                </div>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            </div>
          </section>

          <section className="sa-card" aria-labelledby="overview-synthesis-title">
            <h2 id="overview-synthesis-title" className="sa-serif">
              {synthesis ? (synthesis.mode === 'ai' ? 'AI-grounded synthesis' : 'Evidence map') : 'No synthesis yet'}
            </h2>
            {synthesis ? (
              <>
                <p className="sa-card-copy">
                  From {synthesis.sourceCount} source{synthesis.sourceCount === 1 ? '' : 's'}.
                  {synthesis.fallbackReason ? ` AI note: ${truncate(cleanActivityText(synthesis.fallbackReason), 120)}` : ''}
                </p>
                <dl className="sa-mini-stats">
                  <div>
                    <dt>Themes</dt>
                    <dd>{themes.length}</dd>
                  </div>
                  <div>
                    <dt>Methods</dt>
                    <dd>{synthesis.payload.methodologies.length}</dd>
                  </div>
                  <div>
                    <dt>Conflicts</dt>
                    <dd>{synthesis.payload.conflicts.length}</dd>
                  </div>
                  <div>
                    <dt>Gaps</dt>
                    <dd>{synthesis.payload.gaps.length}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <p className="sa-card-copy">Include at least one source, then build a synthesis to compare methods, themes, and gaps.</p>
            )}
            {project.synthesisStale && synthesis && (
              <div className="inline-warning">
                <TriangleAlert size={15} /> Sources or brief changed. Rebuild the synthesis to refresh the evidence map.
              </div>
            )}
            <div className="sa-button-row">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void runSynthesis(bundle, true)}
                disabled={isBusy || includedPapers.length === 0}
              >
                {isBusy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}
                {synthesis ? 'Rebuild synthesis' : 'Build synthesis'}
              </button>
              {synthesis && (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => go('synthesis')}>
                  Open synthesis <ArrowRight size={14} />
                </button>
              )}
            </div>
          </section>

          {notes.length > 0 && (
            <section className="sa-card">
              <h2 className="sa-serif">{notes[0].title || notes[0].kind}</h2>
              <p className="sa-card-copy">{truncate(notes[0].content, 220)}</p>
            </section>
          )}

          {evidenceCount > 0 && (
            <section className="sa-card">
              <h2 className="sa-serif">Evidence snapshot</h2>
              <div className="sa-evidence-summary">
                <span>{bundle.evidence!.filter((item) => item.verificationStatus === 'verified' || item.verificationStatus === 'user_confirmed').length} confirmed</span>
                <span>{bundle.evidence!.filter((item) => item.verificationStatus === 'unverified').length} unverified</span>
                <span>{bundle.evidence!.filter((item) => item.highlighted).length} highlighted</span>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go('papers')}>
                <FileText size={15} /> Open a paper to review evidence
              </button>
            </section>
          )}
        </aside>
      </div>
    </div>
  );

  return (
    <div className="project-shell sa-project-shell">
      <div className="workspace-topbar sa-project-topbar">
        <div className="topbar-row">
          <div className="project-heading">
            <span className="crumb">
              <button type="button" className="sa-crumb-link" onClick={() => navigate('/app')}>
                Dashboard
              </button>
              <span aria-hidden="true">/</span>
              {project.title}
            </span>
            <h1 title={project.title}>{project.title}</h1>
            <p title={project.question}>{project.question}</p>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setBriefOpen(true)} disabled={isBusy}>
              <SlidersHorizontal size={15} /> Edit brief
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-icon danger-ghost"
              onClick={handleDeleteProject}
              disabled={isBusy}
              aria-label="Delete project"
              title="Delete project"
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        <nav className="sa-project-nav" aria-label="Project pages">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = item.key === activeNav;
            const count = item.key === 'papers' ? papers.length : item.key === 'discover' ? papers.length : item.key === 'review' && draftWords > 0 ? draftWords : null;
            return (
              <button
                key={item.key}
                type="button"
                className={`sa-project-tab ${active ? 'active' : ''}`}
                onClick={() => go(item.key)}
                aria-current={active ? 'page' : undefined}
                disabled={isBusy && active}
              >
                <Icon size={15} aria-hidden="true" />
                <span>{item.label}</span>
                {count !== null && <em>{count}</em>}
              </button>
            );
          })}
        </nav>
      </div>

      {busy.type && (
        <div className="agent-busy" role="status" aria-live="polite">
          <LoaderCircle size={18} className="spin" aria-hidden="true" />
          <div>
            <strong>{busy.label}</strong>
            <span>{busy.detail}</span>
          </div>
        </div>
      )}

      <div className={`sa-project-body sa-section-${activeNav}`}>
        {activeNav !== 'overview' && (
          <header className="sa-section-head sa-section-intro">
            <div>
              <h2 className="sa-serif">{intro.title}</h2>
              <p className="sa-card-copy">{intro.copy}</p>
            </div>
            <span className={`stage-pill stage-${project.stage}`}>Stage: {stageLabel(project.stage)}</span>
          </header>
        )}

        {section === 'overview' && renderOverview()}
        {section === 'discover' && renderLibrary()}
        {section === 'inbox' && renderInbox()}
        {section === 'papers' && renderLibrary()}
        {section === 'paper' && (
          <>
            <button type="button" className="sa-back-link" onClick={() => go('papers')}>
              <ArrowLeft size={15} /> Back to saved papers
            </button>
            {renderPaper()}
          </>
        )}
        {section === 'synthesis' && renderSynthesis()}
        {section === 'graph' && renderGraph()}
        {section === 'review' && renderReview()}
      </div>

      <BriefModal
        open={briefOpen}
        project={project}
        includedCount={includedPapers.length}
        onClose={() => setBriefOpen(false)}
        onUpdated={handleBriefUpdated}
      />

      {/* Rejection reason: the agent stores it in project context. */}
      <Modal
        open={Boolean(rejecting)}
        onClose={() => (rejectBusy ? undefined : setRejecting(null))}
        title="Reject this source"
        subtitle="The paper moves to candidates. The reason (optional) is saved in the agent’s project context and used to refine later searches and ranking."
        size="sm"
        busy={rejectBusy}
      >
        {rejecting && (
          <div className="form-stack">
            <p className="reject-paper-title">{rejecting.title}</p>
            <label className="field">
              <span>
                Rejection reason <em>optional</em>
              </span>
              <textarea
                value={rejectReason}
                onChange={(event) => setRejectReason(event.target.value)}
                rows={3}
                maxLength={240}
                placeholder="e.g. wrong population, not peer-reviewed, outside the date range, no empirical data"
                data-autofocus
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setRejecting(null)} disabled={rejectBusy}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmReject} disabled={rejectBusy}>
                {rejectBusy ? <LoaderCircle size={16} className="spin" /> : <Trash2 size={16} />} Reject source
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
