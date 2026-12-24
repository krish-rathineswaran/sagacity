import type { CitationStyle, Paper, Project, Synthesis, SynthesisSource } from '../types';
import { formatCitation } from './citations';

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ');
}

export function initials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return 'R';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function formatAuthors(authors: string[] | undefined | null, max = 3): string {
  const list = (authors || []).filter(Boolean);
  if (!list.length) return 'Authors not listed';
  if (list.length <= max) return list.join(', ');
  return `${list.slice(0, max).join(', ')}, et al.`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  const diff = Date.now() - date.getTime();
  if (Number.isNaN(diff)) return '';
  if (diff < 45_000) return 'just now';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(iso);
}

export function truncate(text: string, max: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function listify(value: string | string[] | undefined | null): string[] {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter(Boolean);
  return [value];
}

export function countWords(text: string): number {
  const trimmed = String(text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

export function stageLabel(stage: string): string {
  const map: Record<string, string> = {
    discover: 'Discover',
    analyze: 'Analyze',
    synthesize: 'Synthesize',
    review: 'Write',
  };
  return map[stage] || stage;
}

export function stanceLabel(stance: string): string {
  switch (stance) {
    case 'supports':
      return 'Positive signal';
    case 'challenges':
      return 'Null or critical signal';
    case 'qualifies':
      return 'Qualifies the claim';
    default:
      return 'Mixed signal';
  }
}

export function sourceReferenceLine(source: SynthesisSource, style: CitationStyle = 'apa'): string {
  return formatCitation(source, style);
}

export function paperCitation(paper: Paper, style: CitationStyle = 'apa'): string {
  return formatCitation(paper, style);
}

export function referenceListText(sources: SynthesisSource[], style: CitationStyle = 'apa'): string {
  return sources
    .map((s, index) => {
      const citation = formatCitation(s, style, style === 'ieee' ? index : undefined);
      return style === 'ieee' ? `- [${s.ref}] ${citation}` : `- [${s.ref}] ${citation}`;
    })
    .join('\n');
}

/** Build an editable Markdown draft from the latest synthesis. */
export function buildDraftFromSynthesis(project: Project, synthesis: Synthesis, style: CitationStyle = 'apa'): string {
  const payload = synthesis.payload;
  const sources = payload.sources || [];
  const review = payload.review;
  const title = review?.title || project.title;
  const lines: string[] = [];
  lines.push(`# ${title}`, '');
  lines.push(`> Research question: ${project.question}`);
  lines.push(
    `> Draft assembled from ${synthesis.mode === 'ai' ? 'an AI-grounded' : 'an evidence'} synthesis of ${
      sources.length
    } real sources. Verify each citation against the linked source before you cite it.`,
    '',
  );
  for (const section of review?.sections || []) {
    lines.push(`## ${section.heading}`, '');
    for (const paragraph of section.paragraphs || []) lines.push(paragraph, '');
  }
  if (sources.length) {
    lines.push('## References', '');
    lines.push(referenceListText(sources, style), '');
  }
  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()}\n`;
}

/** Ensure an exported draft has a reference list even after manual edits. */
export function withReferences(draft: string, sources: SynthesisSource[], style: CitationStyle = 'apa'): string {
  const clean = draft.trimEnd();
  if (!sources.length) return `${clean}\n`;
  if (/^##\s+References\s*$/m.test(clean)) return `${clean}\n`;
  const styleName = style === 'apa' ? 'APA 7' : style === 'mla' ? 'MLA 9' : style === 'chicago' ? 'Chicago' : 'IEEE';
  return `${clean}\n\n## References (${styleName})\n\n${referenceListText(sources, style)}\n`;
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fileSafeName(title: string): string {
  const base = String(title || 'sagacity-review')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 56);
  return `${base || 'sagacity-review'}-draft.md`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

export function greetingForNow(): string {
  return 'Hello';
}

/** Removes model names, old strategy prefixes, and dot separators from stored text. */
export function cleanActivityText(value: string | null | undefined): string {
  return String(value || '')
    .replace(/Strategy v\d+:\s*/gi, '')
    .replace(/\bModel:\s*[^.]*\.\s*/gi, '')
    .replace(/\bAI synthesis by\s+\S+\s+/gi, 'AI synthesis ')
    .replace(/\s·\s/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
