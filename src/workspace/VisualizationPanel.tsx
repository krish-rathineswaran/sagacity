'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Edge,
  type Node,
  type NodeProps,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import '../styles/viz.css';
import { ChartColumn, Info, Network } from 'lucide-react';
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
import type { Synthesis, SynthesisPayload } from '../types';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/* ------------------------------------------------------------------ */
/* Types + theme                                                       */
/* ------------------------------------------------------------------ */

type EvidenceKind = 'source' | 'theme' | 'method' | 'conflict' | 'gap';
type HandleSide = 'left' | 'right';

type EvidenceNodeData = {
  kind: EvidenceKind;
  label: string;
  fullLabel: string;
  badge: string;
  meta?: string;
  paperId?: string;
  side?: HandleSide;
  [key: string]: unknown;
};

type EvidenceFlowNode = Node<EvidenceNodeData, 'evidence'>;

interface KindStyle {
  label: string;
  color: string;
  dot: string;
  border: string;
  background: string;
  badgeBackground: string;
  edge: string;
}

/* One distinct hue per kind so nodes, legend dots, edges, and pie slices read apart. */
const KIND_STYLES: Record<EvidenceKind, KindStyle> = {
  source: {
    label: 'Source',
    color: '#e4f2d0',
    dot: '#b7dc8e',
    border: 'rgba(183, 220, 142, 0.42)',
    background: 'rgba(15, 20, 13, 0.94)',
    badgeBackground: 'rgba(183, 220, 142, 0.16)',
    edge: 'rgba(183, 220, 142, 0.8)',
  },
  theme: {
    label: 'Theme',
    color: '#e6d9fd',
    dot: '#b9a2ea',
    border: 'rgba(185, 162, 234, 0.42)',
    background: 'rgba(16, 13, 23, 0.94)',
    badgeBackground: 'rgba(185, 162, 234, 0.18)',
    edge: 'rgba(185, 162, 234, 0.78)',
  },
  method: {
    label: 'Method',
    color: '#cbeafd',
    dot: '#6fc0f0',
    border: 'rgba(111, 192, 240, 0.42)',
    background: 'rgba(11, 17, 23, 0.94)',
    badgeBackground: 'rgba(111, 192, 240, 0.16)',
    edge: 'rgba(111, 192, 240, 0.78)',
  },
  conflict: {
    label: 'Conflict',
    color: '#ffd0c9',
    dot: '#f28b82',
    border: 'rgba(242, 139, 130, 0.42)',
    background: 'rgba(22, 13, 15, 0.94)',
    badgeBackground: 'rgba(242, 139, 130, 0.16)',
    edge: 'rgba(242, 139, 130, 0.8)',
  },
  gap: {
    label: 'Gap',
    color: '#fbe6b0',
    dot: '#edc15f',
    border: 'rgba(237, 193, 95, 0.42)',
    background: 'rgba(21, 17, 11, 0.94)',
    badgeBackground: 'rgba(237, 193, 95, 0.16)',
    edge: 'rgba(237, 193, 95, 0.78)',
  },
};

const KIND_ORDER: EvidenceKind[] = ['source', 'theme', 'method', 'conflict', 'gap'];

const TOOLTIP_STYLE: CSSProperties = {
  backgroundColor: 'rgba(16, 13, 23, 0.96)',
  border: '1px solid rgba(203, 194, 235, 0.12)',
  borderRadius: 8,
  color: '#f5f3ec',
  fontSize: 11,
  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
  padding: '8px 12px',
};

const TOOLTIP_LABEL_STYLE: CSSProperties = {
  color: 'rgba(255, 255, 255, 0.55)',
  marginBottom: 2,
};

/* ------------------------------------------------------------------ */
/* Graph layout                                                        */
/* ------------------------------------------------------------------ */

const NODE_H = 46;
const ITEM_GAP = 8;
const GROUP_GAP = 16;
const DIM_W = 172;
const SOURCE_W = 194;
const COL_GAP = 44;

interface DraftNode {
  id: string;
  kind: Exclude<EvidenceKind, 'source'>;
  label: string;
  fullLabel: string;
  badge: string;
  meta?: string;
  refs: string[];
  column: 'left' | 'right';
  gapBefore: boolean;
}

interface DraftSource {
  id: string;
  ref: string;
  label: string;
  fullLabel: string;
  meta: string;
  paperId: string;
}

function clip(value: string, max: number): string {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

function referenceMeta(count: number): string | undefined {
  if (count <= 0) return undefined;
  return `${count} ref${count === 1 ? '' : 's'}`;
}

function handleStyle(color: string): CSSProperties {
  return {
    width: 6,
    height: 6,
    minWidth: 6,
    minHeight: 6,
    border: '2px solid #050507',
    background: color,
    opacity: 0.9,
  };
}

function columnHeight(drafts: DraftNode[]): number {
  return drafts.reduce((sum, draft, index) => {
    if (index > 0) sum += draft.gapBefore ? GROUP_GAP : ITEM_GAP;
    return sum + NODE_H;
  }, 0);
}

function sourceListHeight(count: number): number {
  if (count <= 0) return 0;
  return count * NODE_H + (count - 1) * ITEM_GAP;
}

function buildEvidenceGraph(payload: SynthesisPayload | undefined): { nodes: EvidenceFlowNode[]; edges: Edge[] } {
  if (!payload) return { nodes: [], edges: [] };

  const sources = payload.sources || [];
  const themes = payload.themes || [];
  const methods = payload.methodologies || [];
  const conflicts = payload.conflicts || [];
  const gaps = payload.gaps || [];
  const validRefs = new Set(sources.map((source) => source.ref));

  const cleanRefs = (refs: string[] | undefined): string[] =>
    Array.from(new Set((refs || []).filter((ref) => validRefs.has(ref))));

  const leftDrafts: DraftNode[] = [
    ...themes.map((theme, index) => {
      const refs = cleanRefs(theme.sourceIds);
      return {
        id: `theme-${index}`,
        kind: 'theme' as const,
        label: clip(theme.title, 26),
        fullLabel: theme.title,
        badge: `Theme ${index + 1}`,
        meta: referenceMeta(refs.length),
        refs,
        column: 'left' as const,
        gapBefore: false,
      };
    }),
    ...methods.map((method, index) => {
      const refs = cleanRefs(method.sourceIds);
      return {
        id: `method-${index}`,
        kind: 'method' as const,
        label: clip(method.name, 26),
        fullLabel: method.name,
        badge: `Method ${index + 1}`,
        meta: referenceMeta(refs.length),
        refs,
        column: 'left' as const,
        gapBefore: index === 0 && themes.length > 0,
      };
    }),
  ];

  const rightDrafts: DraftNode[] = [
    ...conflicts.map((conflict, index) => {
      const refs = cleanRefs(conflict.positions.flatMap((position) => position.sourceIds || []));
      return {
        id: `conflict-${index}`,
        kind: 'conflict' as const,
        label: clip(conflict.topic, 26),
        fullLabel: conflict.topic,
        badge: `Conflict ${index + 1}`,
        meta: referenceMeta(refs.length),
        refs,
        column: 'right' as const,
        gapBefore: false,
      };
    }),
    ...gaps.map((gap, index) => {
      const refs = cleanRefs(gap.sourceIds);
      return {
        id: `gap-${index}`,
        kind: 'gap' as const,
        label: clip(gap.gap, 26),
        fullLabel: gap.gap,
        badge: `Gap ${index + 1}`,
        meta: referenceMeta(refs.length),
        refs,
        column: 'right' as const,
        gapBefore: index === 0 && conflicts.length > 0,
      };
    }),
  ];

  const sourceDrafts: DraftSource[] = sources.map((source) => ({
    id: `source-${source.ref}`,
    ref: source.ref,
    label: clip(source.title, 28),
    fullLabel: source.title,
    meta: source.year != null ? String(source.year) : 'n.d.',
    paperId: source.paperId,
  }));

  const totalH = Math.max(
    columnHeight(leftDrafts) || NODE_H,
    columnHeight(rightDrafts) || NODE_H,
    sourceListHeight(sourceDrafts.length) || NODE_H,
  );

  const xLeft = 0;
  const xSource = DIM_W + COL_GAP;
  const xRight = xSource + SOURCE_W + COL_GAP;

  const nodes: EvidenceFlowNode[] = [];
  const edges: Edge[] = [];

  const placeDimensionColumn = (drafts: DraftNode[], x: number, side: HandleSide) => {
    let y = Math.max(0, (totalH - columnHeight(drafts)) / 2);
    drafts.forEach((draft, index) => {
      if (index > 0) y += draft.gapBefore ? GROUP_GAP : ITEM_GAP;
      const style = KIND_STYLES[draft.kind];
      nodes.push({
        id: draft.id,
        type: 'evidence',
        position: { x, y },
        data: {
          kind: draft.kind,
          label: draft.label,
          fullLabel: draft.fullLabel,
          badge: draft.badge,
          meta: draft.meta,
          side,
        },
        draggable: false,
        connectable: false,
        selectable: true,
        style: { width: DIM_W, height: NODE_H },
      });
      y += NODE_H;

      for (const ref of draft.refs) {
        edges.push({
          id: `edge-${draft.id}-${ref}`,
          source: draft.id,
          target: `source-${ref}`,
          sourceHandle: 'out',
          targetHandle: draft.column === 'left' ? 'in-left' : 'in-right',
          type: 'default',
          style: { stroke: style.edge, strokeWidth: 1.4, strokeOpacity: 0.9 },
          markerEnd: { type: MarkerType.ArrowClosed, color: style.edge, width: 12, height: 12 },
        });
      }
    });
  };

  placeDimensionColumn(leftDrafts, xLeft, 'right');
  placeDimensionColumn(rightDrafts, xRight, 'left');

  let sourceY = Math.max(0, (totalH - sourceListHeight(sourceDrafts.length)) / 2);
  sourceDrafts.forEach((source) => {
    const style = KIND_STYLES.source;
    nodes.push({
      id: source.id,
      type: 'evidence',
      position: { x: xSource, y: sourceY },
      data: {
        kind: 'source',
        label: source.label,
        fullLabel: `${source.ref}, ${source.fullLabel}${source.meta ? ` (${source.meta})` : ''}`,
        badge: `[${source.ref}]`,
        meta: source.meta,
        paperId: source.paperId,
      },
      draggable: false,
      connectable: false,
      selectable: true,
      style: { width: SOURCE_W, height: NODE_H, borderColor: style.border },
    });
    sourceY += NODE_H + ITEM_GAP;
  });

  return { nodes, edges };
}

/* ------------------------------------------------------------------ */
/* Chart data                                                          */
/* ------------------------------------------------------------------ */

interface YearDatum {
  year: string;
  sources: number;
}

interface LinkDatum {
  source: string;
  references: number;
}

function buildYearData(payload: SynthesisPayload | undefined): YearDatum[] {
  if (!payload) return [];
  const counts = new Map<string, number>();
  for (const source of payload.sources || []) {
    const key = source.year != null ? String(source.year) : 'n.d.';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      if (a === 'n.d.') return 1;
      if (b === 'n.d.') return -1;
      return Number(a) - Number(b);
    })
    .map(([year, sources]) => ({ year, sources }));
}

function buildLinkData(payload: SynthesisPayload | undefined): LinkDatum[] {
  if (!payload) return [];
  const counts = new Map<string, number>();
  const addRefs = (refs: string[] | undefined) => {
    for (const ref of new Set(refs || [])) counts.set(ref, (counts.get(ref) || 0) + 1);
  };
  for (const theme of payload.themes || []) addRefs(theme.sourceIds);
  for (const method of payload.methodologies || []) addRefs(method.sourceIds);
  for (const conflict of payload.conflicts || []) {
    for (const position of conflict.positions || []) addRefs(position.sourceIds);
  }
  for (const gap of payload.gaps || []) addRefs(gap.sourceIds);

  return (payload.sources || [])
    .map((source) => ({ source: source.ref, references: counts.get(source.ref) || 0 }))
    .sort((a, b) => b.references - a.references || a.source.localeCompare(b.source, undefined, { numeric: true }));
}

/* ------------------------------------------------------------------ */
/* Custom React Flow node                                              */
/* ------------------------------------------------------------------ */

function EvidenceNode({ data, selected }: NodeProps) {
  const node = data as EvidenceNodeData;
  const style = KIND_STYLES[node.kind];
  const isSource = node.kind === 'source';

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col justify-center gap-1 rounded-sm border border-solid px-2 py-1 text-left transition-[border-color,background] duration-200',
        isSource && 'cursor-pointer hover:border-[var(--accent)]',
      )}
      style={{
        background: style.background,
        borderColor: selected ? style.color : style.border,
        boxShadow: selected
          ? `0 0 0 2px ${style.edge}`
          : undefined,
      }}
      title={node.fullLabel}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="inline-flex items-center rounded-sm px-1 py-0.5 text-[10px] font-semibold leading-none"
          style={{ background: style.badgeBackground, color: style.color }}
        >
          {node.badge}
        </span>
        {node.meta ? (
          <span className="truncate text-[10px] font-medium text-white/45">{node.meta}</span>
        ) : null}
      </div>
      <span className="truncate text-[11px] font-medium leading-[1.25] text-white/85">{node.label}</span>

      {isSource ? (
        <>
          <Handle type="target" id="in-left" position={Position.Left} isConnectable={false} style={handleStyle(style.dot)} />
          <Handle type="target" id="in-right" position={Position.Right} isConnectable={false} style={handleStyle(style.dot)} />
        </>
      ) : (
        <Handle
          type="source"
          id="out"
          position={node.side === 'left' ? Position.Left : Position.Right}
          isConnectable={false}
          style={handleStyle(style.dot)}
        />
      )}
    </div>
  );
}

const nodeTypes: NodeTypes = { evidence: EvidenceNode };

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return reduced;
}

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export interface VisualizationPanelProps {
  synthesis: Synthesis | null;
  onOpenPaper?: (paperId: string) => void;
}

export function VisualizationPanel({ synthesis, onOpenPaper }: VisualizationPanelProps) {
  const reducedMotion = usePrefersReducedMotion();
  const payload = synthesis?.payload;
  const { nodes, edges } = useMemo(() => buildEvidenceGraph(payload), [payload]);
  const yearData = useMemo(() => buildYearData(payload), [payload]);
  const linkData = useMemo(() => buildLinkData(payload), [payload]);
  const mixData = useMemo(() => {
    if (!payload) return [];
    return [
      { name: 'Sources', value: (payload.sources || []).length, color: KIND_STYLES.source.dot },
      { name: 'Themes', value: (payload.themes || []).length, color: KIND_STYLES.theme.dot },
      { name: 'Methods', value: (payload.methodologies || []).length, color: KIND_STYLES.method.dot },
      { name: 'Conflicts', value: (payload.conflicts || []).length, color: KIND_STYLES.conflict.dot },
      { name: 'Gaps', value: (payload.gaps || []).length, color: KIND_STYLES.gap.dot },
    ].filter((item) => item.value > 0);
  }, [payload]);
  const handleNodeClick = useCallback(
    (_event: ReactMouseEvent, node: Node) => {
      const nodeData = node.data as EvidenceNodeData;
      if (nodeData.kind === 'source' && nodeData.paperId && onOpenPaper) {
        onOpenPaper(nodeData.paperId);
      }
    },
    [onOpenPaper],
  );

  if (!payload || !payload.sources || payload.sources.length === 0) return null;

  const sources = payload.sources;
  const themes = payload.themes || [];
  const methods = payload.methodologies || [];
  const conflicts = payload.conflicts || [];
  const gaps = payload.gaps || [];
  const linkCount = edges.length;

  return (
    <Card className="viz-flow shrink-0 overflow-hidden border-solid border-white/10 shadow-none">
      <CardHeader className="gap-2.5 p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2.5">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-[var(--muted)]">
              <Network size={13} aria-hidden="true" /> Evidence map
            </div>
            <CardTitle className="text-[15px] font-semibold leading-snug tracking-[-0.01em] text-white">
              How the evidence connects
            </CardTitle>
            <CardDescription className="mt-1 max-w-[54ch] text-xs leading-relaxed text-white/50">
              Select a source node to open its paper.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="moss" className="px-2.5 py-1 text-[10px]">
              {sources.length} sources
            </Badge>
            <Badge variant="secondary" className="px-2.5 py-1 text-[10px]">
              {themes.length} themes
            </Badge>
            <Badge variant="secondary" className="rounded-sm px-2 py-1 text-[10px]">
              {methods.length} methods
            </Badge>
            <Badge variant="outline" className="px-2.5 py-1 text-[10px]">
              {conflicts.length} conflict{conflicts.length === 1 ? '' : 's'}
            </Badge>
            <Badge variant="secondary" className="px-2.5 py-1 text-[10px]">
              {gaps.length} gaps
            </Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 pt-0 sm:p-5 sm:pt-0">
        <Tabs defaultValue="graph">
          <TabsList className="h-9">
            <TabsTrigger value="graph" className="gap-1.5">
              <Network size={13} aria-hidden="true" /> Evidence graph
            </TabsTrigger>
            <TabsTrigger value="charts" className="gap-1.5">
              <ChartColumn size={13} aria-hidden="true" /> Charts
            </TabsTrigger>
          </TabsList>

          <TabsContent value="graph" className="mt-3">
            <div
              className="relative h-[400px] w-full min-w-0 overflow-hidden rounded-sm border border-solid border-white/10 bg-[var(--n-0)]"
              role="group"
              aria-label={`Evidence graph linking ${themes.length} themes, ${methods.length} methods, ${conflicts.length} conflicts, and ${gaps.length} gaps to ${sources.length} sources`}
            >
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                onNodeClick={handleNodeClick}
                fitView
                fitViewOptions={{ padding: 0.14, maxZoom: 1, duration: reducedMotion ? 0 : 250 }}
                minZoom={0.45}
                maxZoom={1.5}
                nodesDraggable={false}
                nodesConnectable={false}
                edgesFocusable={false}
                zoomOnScroll={false}
                panOnScroll={false}
                panOnDrag
                preventScrolling={false}
                proOptions={{ hideAttribution: true }}
                aria-label="Evidence graph. Select a source node to open its paper."
              >
                <Background color="rgba(255,255,255,0.12)" gap={18} size={1.2} />
                <Controls showInteractive={false} position="bottom-right" />
              </ReactFlow>
              <div className="pointer-events-none absolute left-3 top-3 rounded-sm border border-solid border-white/10 bg-[var(--n-2)] px-2 py-1 text-[10px] font-medium text-white/50">
                {nodes.length} nodes, {linkCount} links
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[10px] text-white/45">
              {KIND_ORDER.map((kind) => (
                <span key={kind} className="inline-flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full"
                    style={{ background: KIND_STYLES[kind].dot }}
                    aria-hidden="true"
                  />
                  {KIND_STYLES[kind].label}
                </span>
              ))}
              <span className="ml-auto inline-flex items-center gap-1.5 text-white/35">
                <Info size={11} aria-hidden="true" /> Drag to pan. Use the controls to zoom.
              </span>
            </div>
          </TabsContent>

          <TabsContent value="charts" className="mt-3">
            <div className="grid gap-3">
              <Card className="border-solid border-white/10 bg-white/[0.025] shadow-none">
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 pb-1">
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-semibold text-white/90">Sources by year</CardTitle>
                    <CardDescription className="mt-0.5 text-[11px] text-white/45">
                      Publication years across the included evidence.
                    </CardDescription>
                  </div>
                  <Badge variant="moss" className="shrink-0 px-2.5 py-0.5 text-[10px]">
                    {sources.length} sources
                  </Badge>
                </CardHeader>
                <CardContent className="p-4 pt-1">
                  <div
                    className="h-48 w-full min-w-0"
                    role="img"
                    aria-label="Bar chart of included sources by publication year."
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={yearData} margin={{ top: 12, right: 6, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                        <XAxis
                          dataKey="year"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'rgba(255,255,255,0.5)', fontSize: 10 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
                          width={32}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                        />
                        <Bar
                          dataKey="sources"
                          name="Sources"
                          fill="#b9a2ea"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={34}
                          isAnimationActive={!reducedMotion}
                          animationDuration={500}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-solid border-white/10 bg-white/[0.025] shadow-none">
                <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 pb-1">
                  <div className="min-w-0">
                    <CardTitle className="text-sm font-semibold text-white/90">Evidence links by source</CardTitle>
                    <CardDescription className="mt-0.5 text-[11px] text-white/45">
                      How many themes, methods, conflicts, and gaps cite each source.
                    </CardDescription>
                  </div>
                  <Badge variant="secondary" className="shrink-0 rounded-sm px-2 py-1 text-[10px]">
                    {linkCount} links
                  </Badge>
                </CardHeader>
                <CardContent className="p-4 pt-1">
                  <div
                    className="h-56 w-full min-w-0"
                    role="img"
                    aria-label="Bar chart of evidence links for each source."
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={linkData} margin={{ top: 12, right: 6, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
                        <XAxis
                          dataKey="source"
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'rgba(255,255,255,0.6)', fontSize: 10, fontWeight: 600 }}
                        />
                        <YAxis
                          allowDecimals={false}
                          tickLine={false}
                          axisLine={false}
                          tick={{ fill: 'rgba(255,255,255,0.4)', fontSize: 10 }}
                          width={32}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                          contentStyle={TOOLTIP_STYLE}
                          labelStyle={TOOLTIP_LABEL_STYLE}
                        />
                        <Bar
                          dataKey="references"
                          name="Evidence links"
                          fill="#8b7fa8"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={34}
                          isAnimationActive={!reducedMotion}
                          animationDuration={500}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </CardContent>
              </Card>

              <div className="grid gap-3">
                <Card className="border-solid border-white/10 bg-white/[0.025] shadow-none">
                  <CardHeader className="flex-row items-start justify-between gap-3 space-y-0 p-4 pb-1">
                    <div className="min-w-0">
                      <CardTitle className="text-sm font-semibold text-white/90">Evidence mix</CardTitle>
                      <CardDescription className="mt-0.5 text-[11px] text-white/45">
                        Sources and analytic parts in this synthesis.
                      </CardDescription>
                    </div>
                  </CardHeader>
                  <CardContent className="flex items-center gap-4 p-4 pt-1">
                    <div className="h-36 w-36 shrink-0" role="img" aria-label="Donut chart of sources, themes, methods, conflicts, and gaps.">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={mixData} dataKey="value" nameKey="name" innerRadius={34} outerRadius={54} paddingAngle={3} stroke="none">
                            {mixData.map((item) => (
                              <Cell key={item.name} fill={item.color} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={TOOLTIP_LABEL_STYLE} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="flex min-w-0 flex-col gap-1.5 text-[11px] text-white/60">
                      {mixData.map((item) => (
                        <li key={item.name} className="flex items-center gap-2">
                          <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: item.color }} aria-hidden="true" />
                          {item.name} <strong className="ml-auto pl-2 font-semibold text-white/90">{item.value}</strong>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>

              </div>
            </div>

            <p className="mt-3 flex items-start gap-1.5 text-[10px] leading-relaxed text-white/35">
              <Info size={11} className="mt-0.5 shrink-0" aria-hidden="true" />
              Evidence links count how often each source is cited by this synthesis. They are not citation counts from the
              literature.
            </p>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
