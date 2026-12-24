'use client';

import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileCheck2, LibraryBig, NotebookPen, Sparkles } from 'lucide-react';
import type { Paper, Project, ProjectBundle } from '../types';
import { STAGES } from '../types';
import { countWords, truncate } from '../lib/utils';

/* ------------------------------------------------------------------ */
/* Chart theme + data helpers                                          */
/* ------------------------------------------------------------------ */

/* Chart palette: one accent for the focal mark, neutral ramp for the rest. */
const CHART_ACCENT = '#b9a2ea';
const CHART_GREEN = '#bdd08d';
const CHART_AMBER = '#edc15f';
const CHART_CORAL = '#f28b82';
const CHART_NEUTRAL = '#4b3a6e';

const CHART_TOOLTIP = {
  backgroundColor: '#100d17',
  border: '1px solid rgba(203, 194, 235, 0.14)',
  borderRadius: 8,
  color: '#f5f3ec',
  fontSize: 11,
  boxShadow: 'none',
  padding: '8px 12px',
};

const CHART_LABEL = { color: '#c6bfd8', marginBottom: 2 };

export interface YearDatum {
  year: string;
  papers: number;
}

export function paperYearData(papers: Paper[]): YearDatum[] {
  const counts = new Map<string, number>();
  for (const paper of papers) {
    const key = paper.year != null ? String(paper.year) : 'n.d.';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      if (a === 'n.d.') return 1;
      if (b === 'n.d.') return -1;
      return Number(a) - Number(b);
    })
    .map(([year, count]) => ({ year, papers: count }));
}

function percent(value: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((value / total) * 100)));
}

/* ------------------------------------------------------------------ */
/* Project overview signals                                            */
/* ------------------------------------------------------------------ */

function KpiTile({
  icon,
  label,
  value,
  suffix,
  percentValue,
  hint,
  tone = 'purple',
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  suffix?: string;
  percentValue: number;
  hint: string;
  tone?: 'purple' | 'green';
}) {
  return (
    <div className={`rs-kpi tone-${tone}`}>
      <div className="rs-kpi-top">
        <span className="rs-kpi-icon">{icon}</span>
        <span className="rs-kpi-label">{label}</span>
      </div>
      <strong className="rs-kpi-value">
        {value}
        {suffix ? <em> {suffix}</em> : null}
      </strong>
      <span className="rs-meter" aria-hidden="true">
        <i style={{ width: `${percentValue}%` }} />
      </span>
      <span className="rs-kpi-hint">{hint}</span>
    </div>
  );
}

export function ProjectSignals({ bundle }: { bundle: ProjectBundle }) {
  const { project, papers, synthesis } = bundle;
  const evidence = bundle.evidence || [];
  const notes = bundle.notes || [];

  const yearData = useMemo(() => paperYearData(papers), [papers]);

  const included = papers.filter((paper) => paper.included);
  const analysed = papers.filter((paper) => paper.analysis).length;
  const confirmed = evidence.filter(
    (item) => item.verificationStatus === 'verified' || item.verificationStatus === 'user_confirmed',
  ).length;
  const unverified = evidence.filter((item) => item.verificationStatus === 'unverified').length;
  const rejected = evidence.filter((item) => item.verificationStatus === 'rejected').length;
  const draftWords = countWords(project.reviewDraft || '');
  const pubData = [
    { name: 'Peer-reviewed', count: papers.filter((paper) => paper.publicationStatus === 'peer-reviewed').length, color: CHART_ACCENT },
    { name: 'Preprints', count: papers.filter((paper) => paper.publicationStatus === 'preprint').length, color: CHART_GREEN },
    {
      name: 'Unknown',
      count: papers.filter((paper) => paper.publicationStatus !== 'peer-reviewed' && paper.publicationStatus !== 'preprint').length,
      color: CHART_NEUTRAL,
    },
  ].filter((item) => item.count > 0);

  const checkData = [
    { name: 'Confirmed', value: confirmed, color: CHART_GREEN },
    { name: 'Unverified', value: unverified, color: CHART_AMBER },
    { name: 'Rejected', value: rejected, color: CHART_CORAL },
  ].filter((item) => item.value > 0);

  const coverageBase = synthesis
    ? [
        { label: 'Themes', value: synthesis.payload.themes.length },
        { label: 'Methods', value: synthesis.payload.methodologies.length },
        { label: 'Relations', value: synthesis.payload.relations?.length || 0 },
        { label: 'Conflicts', value: synthesis.payload.conflicts.length },
        { label: 'Gaps', value: synthesis.payload.gaps.length },
      ]
    : [];
  const maxCoverage = Math.max(1, ...coverageBase.map((item) => item.value));
  const coverage = coverageBase.map((item, index) => ({
    ...item,
    color: item.value === 0 ? CHART_NEUTRAL : index % 2 === 0 ? CHART_ACCENT : CHART_GREEN,
  }));

  return (
    <section className="rs-signals" aria-label="Project signals">
      <div className="rs-kpis">
        <KpiTile
          icon={<LibraryBig size={15} />}
          label="Included sources"
          value={included.length}
          suffix={`/ ${project.maxSources}`}
          percentValue={percent(included.length, project.maxSources)}
          hint={`${papers.length - included.length} candidates`}
          tone="purple"
        />
        <KpiTile
          icon={<Sparkles size={15} />}
          label="Papers analysed"
          value={analysed}
          suffix={`/ ${papers.length}`}
          percentValue={percent(analysed, papers.length)}
          hint={papers.length - analysed > 0 ? `${papers.length - analysed} still to read` : 'All papers read'}
          tone="green"
        />
        <KpiTile
          icon={<FileCheck2 size={15} />}
          label="Verified evidence"
          value={confirmed}
          suffix={`/ ${evidence.length}`}
          percentValue={percent(confirmed, evidence.length)}
          hint={evidence.length === 0 ? 'No evidence saved yet' : `${unverified} unverified`}
          tone="purple"
        />
        <KpiTile
          icon={<NotebookPen size={15} />}
          label="Review draft"
          value={draftWords.toLocaleString()}
          suffix="words"
          percentValue={percent(draftWords, 1200)}
          hint={notes.length > 0 ? `${notes.length} notes and findings` : 'No notes yet'}
          tone="green"
        />
      </div>

      <div className="rs-chart-grid">
        <article className="rs-chart-card">
          <div className="rs-chart-head">
            <div>
              <h3>Papers by type</h3>
              <span>{papers.length} records in this project</span>
            </div>
          </div>
          {pubData.length > 0 ? (
            <div className="rs-chart" role="img" aria-label="Bar chart of project papers by publication type.">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pubData} layout="vertical" margin={{ top: 4, right: 18, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" horizontal={false} />
                  <XAxis type="number" hide allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={112}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'rgba(255,255,255,0.65)', fontSize: 10 }}
                  />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={CHART_TOOLTIP} labelStyle={CHART_LABEL} />
                  <Bar dataKey="count" name="Records" radius={[0, 4, 4, 0]} maxBarSize={18}>
                    {pubData.map((item) => (
                      <Cell key={item.name} fill={item.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="rs-chart-empty">Add sources to see the publication type mix.</p>
          )}
        </article>

        <article className="rs-chart-card">
          <div className="rs-chart-head">
            <div>
              <h3>Papers by year</h3>
              <span>{included.length} included sources</span>
            </div>
          </div>
          {yearData.length > 0 ? (
            <div className="rs-chart" role="img" aria-label="Bar chart of project papers by publication year.">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={yearData} margin={{ top: 10, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                  <XAxis
                    dataKey="year"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'rgba(255,255,255,0.55)', fontSize: 10 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
                    width={34}
                  />
                  <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} contentStyle={CHART_TOOLTIP} labelStyle={CHART_LABEL} />
                  <Bar dataKey="papers" name="Papers" radius={[4, 4, 0, 0]} maxBarSize={32}>
                    {yearData.map((item, index) => (
                      <Cell key={item.year} fill={index % 2 === 0 ? CHART_ACCENT : CHART_GREEN} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="rs-chart-empty">Papers will appear here after a search.</p>
          )}
        </article>

        <article className="rs-chart-card rs-chart-card-wide">
          <div className="rs-chart-head">
            <div>
              <h3>{evidence.length > 0 ? 'Evidence checks' : 'Synthesis coverage'}</h3>
              <span>
                {evidence.length > 0
                  ? `${evidence.length} evidence records`
                  : synthesis
                    ? `From ${synthesis.sourceCount} sources`
                    : 'No synthesis yet'}
              </span>
            </div>
          </div>

          {evidence.length > 0 ? (
            <div className="rs-donut-row">
              <div className="rs-donut" role="img" aria-label="Donut chart of evidence verification status.">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={checkData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={42}
                      outerRadius={62}
                      paddingAngle={3}
                      stroke="none"
                    >
                      {checkData.map((item) => (
                        <Cell key={item.name} fill={item.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={CHART_TOOLTIP} labelStyle={CHART_LABEL} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="rs-legend">
                <li>
                  <i style={{ background: CHART_GREEN }} /> Confirmed <strong>{confirmed}</strong>
                </li>
                <li>
                  <i style={{ background: CHART_AMBER }} /> Unverified <strong>{unverified}</strong>
                </li>
                <li>
                  <i style={{ background: CHART_CORAL }} /> Rejected <strong>{rejected}</strong>
                </li>
              </ul>
            </div>
          ) : coverage.length > 0 ? (
            <div className="rs-bars" role="img" aria-label="Synthesis coverage across themes, methods, relations, conflicts, and gaps.">
              {coverage.map((item) => (
                <div key={item.label} className="rs-bar-row">
                  <span>{item.label}</span>
                  <span className="rs-meter">
                    <i style={{ width: `${percent(item.value, maxCoverage)}%`, background: item.color }} />
                  </span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          ) : (
            <p className="rs-chart-empty">Include a source, then build a synthesis to see themes, methods, conflicts, and gaps.</p>
          )}
        </article>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Library panel summary                                               */
/* ------------------------------------------------------------------ */

export function LibraryVisualSummary({
  papers,
  includedCount,
  maxSources,
}: {
  papers: Paper[];
  includedCount: number;
  maxSources: number;
}) {
  const yearData = useMemo(() => paperYearData(papers).slice(-8), [papers]);
  const total = Math.max(1, papers.length);

  if (papers.length === 0) return null;

  const candidates = papers.length - includedCount;
  const peer = papers.filter((paper) => paper.publicationStatus === 'peer-reviewed').length;
  const preprint = papers.filter((paper) => paper.publicationStatus === 'preprint').length;
  const unknown = papers.length - peer - preprint;
  const maxYear = Math.max(1, ...yearData.map((item) => item.papers));
  const slotPercent = Math.min(100, Math.round((includedCount / Math.max(1, maxSources)) * 100));

  const pubSegments = [
    { label: 'Peer-reviewed', value: peer, color: CHART_ACCENT },
    { label: 'Preprints', value: preprint, color: CHART_GREEN },
    { label: 'Unknown', value: unknown, color: CHART_NEUTRAL },
  ].filter((item) => item.value > 0);

  return (
    <div className="lib-viz" aria-label="Library overview">
      <div className="lib-viz-tile lib-viz-wide">
        <div className="lib-viz-head">
          <span>Included</span>
          <strong>
            {includedCount} / {maxSources}
          </strong>
        </div>
        <span className="rs-meter" aria-hidden="true">
          <i style={{ width: `${slotPercent}%` }} />
        </span>
        <div className="lib-viz-legend">
          <span>
            <i style={{ background: CHART_ACCENT }} /> Included {includedCount}
          </span>
          <span>
            <i style={{ background: CHART_GREEN }} /> Candidates {candidates}
          </span>
        </div>
      </div>

      <div className="lib-viz-tile">
        <div className="lib-viz-head">
          <span>Publication type</span>
          <strong>{papers.length}</strong>
        </div>
        <div className="lib-seg-bar" aria-hidden="true">
          {pubSegments.map((item) => (
            <span key={item.label} style={{ width: `${(item.value / total) * 100}%`, background: item.color }} />
          ))}
        </div>
        <div className="lib-viz-legend">
          {pubSegments.map((item) => (
            <span key={item.label}>
              <i style={{ background: item.color }} /> {item.label} {item.value}
            </span>
          ))}
        </div>
      </div>

      <div className="lib-viz-tile">
        <div className="lib-viz-head">
          <span>Papers by year</span>
          <strong>{yearData.reduce((sum, item) => sum + item.papers, 0)}</strong>
        </div>
        <div className="lib-years" aria-hidden="true">
          {yearData.map((item) => (
            <span key={item.year} className="lib-year-col" title={`${item.year}: ${item.papers}`}>
              <i style={{ height: `${Math.max(12, Math.round((item.papers / maxYear) * 100))}%` }} />
            </span>
          ))}
        </div>
        <div className="lib-years-axis">
          <span>{yearData[0]?.year}</span>
          <span>{yearData[yearData.length - 1]?.year}</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Dashboard signals                                                   */
/* ------------------------------------------------------------------ */

export function WorkspaceSignals({ projects }: { projects: Project[] }) {
  const active = projects.filter((project) => !project.archived);
  if (active.length === 0) return null;

  const listed = active.slice(0, 6);
  const stageCounts = STAGES.map((stage, index) => ({
    key: stage.key,
    label: stage.label,
    count: active.filter((project) => project.stage === stage.key).length,
    tone: index % 2 === 0 ? CHART_ACCENT : CHART_GREEN,
  }));
  const maxStage = Math.max(1, ...stageCounts.map((item) => item.count));
  const stageColor = (item: (typeof stageCounts)[number]) => (item.count > 0 ? item.tone : CHART_NEUTRAL);

  return (
    <section className="sa-card rs-workspace" aria-label="Workspace overview">
      <div className="sa-section-head rs-workspace-head">
        <div>
          <h2 className="sa-serif">Projects by stage</h2>
        </div>
        <span className="sa-count-note">{active.length} active</span>
      </div>

      <div className="rs-stage-row">
        {stageCounts.map((item) => (
          <div key={item.key} className="rs-stage-item">
            <div className="rs-stage-top">
              <span>
                <i style={{ background: stageColor(item) }} /> {item.label}
              </span>
              <strong>{item.count}</strong>
            </div>
            <span className="rs-meter" aria-hidden="true">
              <i style={{ width: `${percent(item.count, maxStage)}%`, background: stageColor(item) }} />
            </span>
          </div>
        ))}
      </div>

      <div className="rs-ws-projects">
        {listed.map((project) => {
          const included = project.includedCount ?? 0;
          const candidates = project.candidateCount ?? Math.max(0, (project.paperCount ?? 0) - included);
          const totalSources = Math.max(1, included + candidates);
          return (
            <div key={project.id} className="rs-ws-project">
              <div className="rs-ws-project-top">
                <span>{truncate(project.title, 44)}</span>
                <strong>
                  {included} / {included + candidates}
                </strong>
              </div>
              <div className="lib-seg-bar" aria-hidden="true">
                {included > 0 && <span style={{ width: `${(included / totalSources) * 100}%`, background: CHART_ACCENT }} />}
                {candidates > 0 && <span style={{ width: `${(candidates / totalSources) * 100}%`, background: CHART_GREEN }} />}
              </div>
            </div>
          );
        })}
      </div>

      <div className="lib-viz-legend rs-ws-legend">
        <span>
          <i style={{ background: CHART_ACCENT }} /> Included
        </span>
        <span>
          <i style={{ background: CHART_GREEN }} /> Candidates
        </span>
      </div>
    </section>
  );
}
