export type CitationStyle = 'apa' | 'mla' | 'chicago' | 'ieee';

export interface CitationSource {
  authors?: string[] | null;
  year?: number | null;
  title?: string;
  venue?: string;
  doi?: string;
  url?: string;
  source?: string;
}

export const CITATION_STYLES: { key: CitationStyle; label: string; short: string }[] = [
  { key: 'apa', label: 'APA 7', short: 'APA' },
  { key: 'mla', label: 'MLA 9', short: 'MLA' },
  { key: 'chicago', label: 'Chicago', short: 'Chicago' },
  { key: 'ieee', label: 'IEEE', short: 'IEEE' },
];

export function isCitationStyle(value: unknown): value is CitationStyle {
  return value === 'apa' || value === 'mla' || value === 'chicago' || value === 'ieee';
}

interface ParsedName {
  first: string[];
  last: string;
}

/** Split an author name from an index record into given-name parts and family name. */
function parseName(raw: string): ParsedName {
  const clean = String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return { first: [], last: '' };
  if (clean.includes(',')) {
    const [family, ...rest] = clean.split(',');
    return { first: rest.join(',').trim().split(/\s+/).filter(Boolean), last: family.trim() };
  }
  const parts = clean.split(' ');
  const last = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  return { first: parts.slice(0, -1), last };
}

function initial(part: string): string {
  const clean = part.replace(/[^A-Za-zÀ-ÿ-]/g, '');
  if (!clean) return '';
  const pieces = clean.split('-').filter(Boolean);
  return `${pieces.map((p) => `${p[0].toUpperCase()}.`).join('-')}`;
}

function apaAuthor(name: string): string {
  const { first, last } = parseName(name);
  if (!last) return '';
  if (!first.length) return last;
  return `${last}, ${first.map(initial).join(' ')}`;
}

function mlaAuthor(name: string): string {
  const { first, last } = parseName(name);
  if (!last) return '';
  return first.length ? `${last}, ${first.join(' ')}` : last;
}

function ieeeAuthor(name: string): string {
  const { first, last } = parseName(name);
  if (!last) return '';
  return first.length ? `${first.map(initial).join(' ')} ${last}` : last;
}

function joinList(items: string[], conjunction: string, oxford = true): string {
  const list = items.filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}${conjunction === '&' ? ',' : ''} ${conjunction} ${list[1]}`;
  return `${list.slice(0, -1).join(', ')},${oxford ? ',' : ''} ${conjunction} ${list.slice(-1)[0]}`;
}

function stripEnd(text: string): string {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function ensurePeriod(text: string): string {
  const clean = stripEnd(text);
  if (!clean) return '';
  return /[.!?]$/.test(clean) ? clean : `${clean}.`;
}

function doiLink(source: CitationSource): string {
  return source.doi ? `https://doi.org/${String(source.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}` : '';
}

function linkFor(source: CitationSource): string {
  return doiLink(source) || stripEnd(source.url || '');
}

function authorsOf(source: CitationSource): string[] {
  return (Array.isArray(source.authors) ? source.authors : []).map((a) => String(a || '').trim()).filter(Boolean);
}

function apaAuthors(names: string[]): string {
  const list = names.map(apaAuthor).filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]}, & ${list[1]}`;
  if (list.length <= 20) return `${list.slice(0, -1).join(', ')}, & ${list[list.length - 1]}`;
  return `${list.slice(0, 19).join(', ')}, ... ${list[list.length - 1]}`;
}

function apa(source: CitationSource): string {
  const authors = authorsOf(source);
  const year = source.year ? `(${source.year}).` : '(n.d.).';
  const title = ensurePeriod(source.title || 'Untitled record');
  const venue = source.venue && !/^arxiv$/i.test(source.venue.trim()) ? ensurePeriod(source.venue) : '';
  const venueFallback = !venue && source.source ? ensurePeriod(source.source) : '';
  const link = linkFor(source);
  const authorPart = authors.length ? `${apaAuthors(authors)} ` : '';
  return `${authorPart}${year} ${title}${venue || venueFallback ? ` ${venue || venueFallback}` : ''}${link ? ` ${link}` : ''}`
    .replace(/\s+/g, ' ')
    .trim();
}

function mla(source: CitationSource): string {
  const authors = authorsOf(source);
  const year = source.year ? String(source.year) : 'n.d.';
  const title = ensurePeriod(`“${stripEnd(source.title || 'Untitled record')}”`);
  const venue = source.venue && !/^arxiv$/i.test(source.venue.trim()) ? `${stripEnd(source.venue)},` : source.source ? `${stripEnd(source.source)},` : '';
  const link = linkFor(source);
  let authorPart = '';
  if (authors.length === 1) authorPart = `${ensurePeriod(mlaAuthor(authors[0]))} `;
  else if (authors.length === 2) authorPart = `${mlaAuthor(authors[0])}, and ${stripEnd(authors[1])}. `;
  else if (authors.length > 2) authorPart = `${mlaAuthor(authors[0])}, et al. `;
  return `${authorPart}${title} ${venue ? `${venue} ` : ''}${year}.${link ? ` ${link}` : ''}`.replace(/\s+/g, ' ').trim();
}

function chicago(source: CitationSource): string {
  const authors = authorsOf(source);
  const year = source.year ? String(source.year) : 'n.d.';
  const title = ensurePeriod(`“${stripEnd(source.title || 'Untitled record')}”`);
  const venue = source.venue && !/^arxiv$/i.test(source.venue.trim()) ? ensurePeriod(source.venue) : source.source ? ensurePeriod(source.source) : '';
  const link = linkFor(source);
  let authorPart = '';
  if (authors.length === 1) authorPart = `${ensurePeriod(mlaAuthor(authors[0]))} `;
  else if (authors.length === 2) authorPart = `${mlaAuthor(authors[0])}, and ${stripEnd(authors[1])}. `;
  else if (authors.length > 2) authorPart = `${mlaAuthor(authors[0])}, et al. `;
  return `${authorPart}${year}. ${title}${venue ? ` ${venue}` : ''}${link ? ` ${link}` : ''}`.replace(/\s+/g, ' ').trim();
}

function ieee(source: CitationSource, index?: number): string {
  const authors = authorsOf(source).map(ieeeAuthor).filter(Boolean);
  const authorPart = authors.length ? `${joinList(authors, 'and')}, ` : '';
  const title = `“${stripEnd(source.title || 'Untitled record')},”`;
  const venue = source.venue && !/^arxiv$/i.test(source.venue.trim()) ? `${stripEnd(source.venue)}, ` : source.source ? `${stripEnd(source.source)}, ` : '';
  const year = source.year ? `${source.year}` : 'n.d.';
  const doi = source.doi ? `, doi: ${String(source.doi).replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}.` : '.';
  const url = !source.doi && source.url ? ` [Online]. Available: ${source.url}` : '';
  const prefix = typeof index === 'number' ? `[${index + 1}] ` : '';
  return `${prefix}${authorPart}${title} ${venue}${year}${doi}${url}`.replace(/\s+/g, ' ').replace(/,\s*\./g, '.').trim();
}

export const CITATION_STYLE_NOTE =
  'Citations use only the bibliographic metadata saved from the academic index (authors, year, title, venue, DOI, link). Missing fields are not invented.';

/** Format one source in the chosen style. Only verified index metadata is used. */
export function formatCitation(source: CitationSource, style: CitationStyle = 'apa', index?: number): string {
  if (style === 'mla') return mla(source);
  if (style === 'chicago') return chicago(source);
  if (style === 'ieee') return ieee(source, index);
  return apa(source);
}

/** Reference list for the draft: bullets for APA/MLA/Chicago, numbered entries for IEEE. */
export function formatReferenceList(sources: CitationSource[], style: CitationStyle = 'apa', refs?: string[]): string {
  return sources
    .map((source, index) => {
      const ref = refs?.[index] ? `[${refs[index]}] ` : '';
      const formatted = formatCitation(source, style, style === 'ieee' ? index : undefined);
      return style === 'ieee' ? `- ${ref}${formatted}` : `- ${ref}${formatted}`;
    })
    .join('\n');
}

export function citationStyleLabel(style: CitationStyle): string {
  return CITATION_STYLES.find((s) => s.key === style)?.label || 'APA 7';
}
