import { useState, type FormEvent } from 'react';
import {
  BookOpen,
  Check,
  Database,
  FileSearch,
  Filter,
  LoaderCircle,
  Maximize2,
  Plus,
  Quote,
  Search,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import type { LibraryFilter, Paper, SearchFilters } from '../types';
import { formatAuthors, truncate } from '../lib/utils';
import { ExpandableCards } from '../components/expandable-cards';
import { CollapseButton } from './PanelChrome';
import { LibraryVisualSummary } from './ResearchCharts';

interface LibraryPanelProps {
  papers: Paper[];
  filter: LibraryFilter;
  onFilterChange: (filter: LibraryFilter) => void;
  selectedPaperId: string | null;
  onSelectPaper: (paperId: string) => void;
  onToggleIncluded: (paper: Paper, included: boolean) => void;
  onRemovePaper: (paper: Paper) => void;
  searchInput: string;
  onSearchInputChange: (value: string) => void;
  onSearch: (query: string, filters?: SearchFilters) => void;
  filters: SearchFilters;
  onFiltersChange: (filters: SearchFilters) => void;
  busy: boolean;
  maxSources: number;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}

function statusBadge(paper: Paper): { label: string; className: string } {
  if (paper.publicationStatus === 'peer-reviewed') return { label: 'Peer-reviewed', className: 'pub-badge pub-peer' };
  if (paper.publicationStatus === 'preprint') return { label: 'Preprint', className: 'pub-badge pub-preprint' };
  return { label: 'Status unknown', className: 'pub-badge pub-unknown' };
}

function hasActiveFilters(filters: SearchFilters): boolean {
  return Boolean(
    filters.author || filters.subject || filters.publicationStatus || (filters.sort && filters.sort !== 'relevance') || filters.yearFrom || filters.yearTo,
  );
}

export function LibraryPanel({
  papers,
  filter,
  onFilterChange,
  onSelectPaper,
  onToggleIncluded,
  onRemovePaper,
  searchInput,
  onSearchInputChange,
  onSearch,
  filters,
  onFiltersChange,
  busy,
  maxSources,
  collapsed = false,
  onToggleCollapse,
}: LibraryPanelProps) {
  const [showFilters, setShowFilters] = useState(false);
  const included = papers.filter((paper) => paper.included);
  const candidates = papers.filter((paper) => !paper.included);
  const visible = filter === 'included' ? included : filter === 'candidates' ? candidates : papers;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!busy) onSearch(searchInput, filters);
  };

  const clearFilters = () => onFiltersChange({ sort: 'relevance' });

  return (
    <>
      <header className="panel-head library-head">
        <div>
          <h2>
            Real papers <span className="head-count">{papers.length}</span>
          </h2>
        </div>
        <div className="paper-head-actions">
          <div className="panel-head-meta" title="Included sources count toward the synthesis.">
            <Database size={13} /> {included.length}/{maxSources} included
          </div>
          {onToggleCollapse && <CollapseButton collapsed={collapsed} onToggle={onToggleCollapse} label="source library" />}
        </div>
      </header>

      <form className="library-search" onSubmit={submit}>
        <Search size={15} aria-hidden="true" />
        <input
          type="search"
          value={searchInput}
          onChange={(event) => onSearchInputChange(event.target.value)}
          placeholder="Search academic indexes…"
          aria-label="Search academic indexes"
          disabled={busy}
          maxLength={200}
        />
        <button
          type="button"
          className={`btn btn-secondary btn-sm library-filter-toggle ${showFilters ? 'active' : ''} ${hasActiveFilters(filters) ? 'has-filters' : ''}`}
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          title="Author, subject, date, publication type, and sort options"
        >
          <Filter size={14} /> Filters
        </button>
        <button type="submit" className="btn btn-secondary btn-sm" disabled={busy || searchInput.trim().length < 2}>
          {busy ? <LoaderCircle size={14} className="spin" /> : 'Search'}
        </button>
      </form>

      {showFilters && (
        <div className="library-filters" aria-label="Search filters">
          <label className="field field-compact">
            <span>Author</span>
            <input
              type="text"
              value={filters.author || ''}
              onChange={(event) => onFiltersChange({ ...filters, author: event.target.value })}
              placeholder="e.g. Geoffrey Hinton"
              maxLength={80}
              disabled={busy}
            />
          </label>
          <label className="field field-compact">
            <span>Subject</span>
            <input
              type="text"
              value={filters.subject || ''}
              onChange={(event) => onFiltersChange({ ...filters, subject: event.target.value })}
              placeholder="e.g. machine learning"
              maxLength={80}
              disabled={busy}
            />
          </label>
          <label className="field field-compact">
            <span>Publication type</span>
            <select
              value={filters.publicationStatus || 'any'}
              onChange={(event) => onFiltersChange({ ...filters, publicationStatus: event.target.value as SearchFilters['publicationStatus'] })}
              disabled={busy}
            >
              <option value="any">Any (preprints and peer-reviewed)</option>
              <option value="peer-reviewed">Peer-reviewed only</option>
              <option value="preprint">Preprints only</option>
            </select>
          </label>
          <label className="field field-compact">
            <span>Sort by</span>
            <select
              value={filters.sort || 'relevance'}
              onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as SearchFilters['sort'] })}
              disabled={busy}
            >
              <option value="relevance">Relevance</option>
              <option value="newest">Newest first</option>
              <option value="cited">Most cited</option>
            </select>
          </label>
          <div className="filter-year-pair">
            <label className="field field-compact">
              <span>From year</span>
              <input
                type="number"
                inputMode="numeric"
                value={filters.yearFrom ?? ''}
                onChange={(event) => onFiltersChange({ ...filters, yearFrom: event.target.value ? Number(event.target.value) : null })}
                placeholder="Any"
                min={1900}
                max={new Date().getFullYear() + 1}
                disabled={busy}
              />
            </label>
            <label className="field field-compact">
              <span>To year</span>
              <input
                type="number"
                inputMode="numeric"
                value={filters.yearTo ?? ''}
                onChange={(event) => onFiltersChange({ ...filters, yearTo: event.target.value ? Number(event.target.value) : null })}
                placeholder="Any"
                min={1900}
                max={new Date().getFullYear() + 1}
                disabled={busy}
              />
            </label>
          </div>
          <div className="filter-actions">
            <button type="button" className="text-button" onClick={clearFilters} disabled={busy}>
              Clear filters
            </button>
            <span className="filter-hint">Filters apply when you press Search.</span>
          </div>
        </div>
      )}

      <LibraryVisualSummary papers={papers} includedCount={included.length} maxSources={maxSources} />

      <div className="library-tabs" role="tablist" aria-label="Filter source library">
        <button type="button" role="tab" aria-selected={filter === 'all'} className={filter === 'all' ? 'active' : ''} onClick={() => onFilterChange('all')}>
          All <span>{papers.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={filter === 'included'} className={filter === 'included' ? 'active' : ''} onClick={() => onFilterChange('included')}>
          Included <span>{included.length}</span>
        </button>
        <button type="button" role="tab" aria-selected={filter === 'candidates'} className={filter === 'candidates' ? 'active' : ''} onClick={() => onFilterChange('candidates')}>
          Candidates <span>{candidates.length}</span>
        </button>
      </div>

      <div className="panel-scroll library-list">
        {visible.length === 0 && (
          <div className="library-empty">
            <div className="empty-icon">
              <FileSearch size={22} />
            </div>
            {papers.length === 0 ? (
              <>
                <h3>No sources yet</h3>
                <p>Search academic indexes above. Only real records are added.</p>
              </>
            ) : filter === 'included' ? (
              <>
                <h3>No sources are included</h3>
                <p>Use the + button on a candidate to include it.</p>
              </>
            ) : (
              <>
                <h3>No candidates right now</h3>
                <p>Every record is included. Search for more sources, or exclude one.</p>
              </>
            )}
          </div>
        )}

        {visible.length > 0 && (
          <ExpandableCards
            gridClassName="xpc-grid xpc-grid-papers"
            dialogMaxWidth="max-w-[680px]"
            items={visible.map((paper) => {
              const status = statusBadge(paper);
              const badges = (
                <>
                  <span className={status.className} title="Publication type from the index record">
                    {paper.publicationStatus === 'peer-reviewed' && <ShieldCheck size={11} />}
                    {status.label}
                  </span>
                  {paper.openAccess && (
                    <span className="oa-badge">
                      <Unlock size={11} /> Open access
                    </span>
                  )}
                  <span className={`state-badge ${paper.included ? 'state-included' : 'state-candidate'}`}>
                    {paper.included ? 'Included' : 'Candidate'}
                  </span>
                </>
              );
              return {
                id: paper.id,
                label: `Paper details: ${paper.title}`,
                card: (
                  <>
                    <span className="xpc-card-top">{badges}</span>
                    <h4 className="xpc-title xpc-title-strong">{paper.title}</h4>
                    <p className="xpc-preview">
                      {formatAuthors(paper.authors, 2)}, {paper.year || 'n.d.'}
                      {paper.venue ? `, ${paper.venue}` : ''}
                    </p>
                    <span className="xpc-foot">
                      <span>
                        <Quote size={12} aria-hidden="true" /> {Number(paper.citedByCount || 0).toLocaleString()} citations
                      </span>
                      <span className="xpc-open-hint">
                        Expand <Maximize2 size={11} aria-hidden="true" />
                      </span>
                    </span>
                  </>
                ),
                expanded: (close: () => void) => (
                  <>
                    <span className="xpc-card-top">{badges}</span>
                    <h3 className="xpc-dialog-title">{paper.title}</h3>
                    <p className="xpc-dialog-meta">
                      {formatAuthors(paper.authors, 6)}, {paper.year || 'n.d.'}
                      {paper.venue ? `, ${paper.venue}` : ''}
                    </p>
                    <p className="xpc-dialog-copy">
                      {paper.abstract
                        ? paper.abstract
                        : 'No abstract is available in the open indexes. Open the source record to read the paper.'}
                    </p>
                    <dl className="xpc-facts xpc-facts-inline">
                      <div>
                        <dt>Citations</dt>
                        <dd>{Number(paper.citedByCount || 0).toLocaleString()}</dd>
                      </div>
                      {typeof paper.relevance === 'number' && paper.relevance > 0 && (
                        <div>
                          <dt>Relevance</dt>
                          <dd>{Math.round(paper.relevance)}</dd>
                        </div>
                      )}
                      {paper.doi && (
                        <div>
                          <dt>DOI</dt>
                          <dd>{paper.doi}</dd>
                        </div>
                      )}
                    </dl>
                    {!paper.included && paper.rejectionReason && (
                      <p className="xpc-dialog-note">
                        <strong>Rejected:</strong> {paper.rejectionReason}
                      </p>
                    )}
                    <div className="xpc-dialog-actions">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => {
                          close();
                          onSelectPaper(paper.id);
                        }}
                      >
                        <BookOpen size={14} /> Open paper
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => {
                          close();
                          onToggleIncluded(paper, !paper.included);
                        }}
                        disabled={busy}
                      >
                        {paper.included ? <X size={13} /> : <Plus size={13} />}
                        {paper.included ? 'Exclude' : 'Include'}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => {
                          close();
                          onRemovePaper(paper);
                        }}
                        disabled={busy}
                      >
                        <X size={13} /> Remove
                      </button>
                    </div>
                  </>
                ),
              };
            })}
          />
        )}
      </div>

    </>
  );
}
