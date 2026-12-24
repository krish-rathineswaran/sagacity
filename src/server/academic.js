import { HttpError } from './errors.js';

const OPENALEX_SELECT = [
  'id',
  'doi',
  'title',
  'display_name',
  'publication_year',
  'publication_date',
  'authorships',
  'primary_location',
  'best_oa_location',
  'open_access',
  'abstract_inverted_index',
  'cited_by_count',
  'type',
  'topics',
].join(',');

const CROSSREF_SELECT = [
  'DOI',
  'title',
  'author',
  'issued',
  'container-title',
  'abstract',
  'URL',
  'is-referenced-by-count',
  'subject',
  'link',
  'type',
].join(',');

const SEMANTIC_SCHOLAR_FIELDS = [
  'title',
  'abstract',
  'authors',
  'year',
  'venue',
  'externalIds',
  'openAccessPdf',
  'citationCount',
  'url',
  'fieldsOfStudy',
  'publicationTypes',
].join(',');

const SOURCE_ORDER = ['OpenAlex', 'Semantic Scholar', 'Crossref', 'arXiv'];
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

const USER_AGENT = `Sagacity/1.0 (adaptive research agent${process.env.OPENALEX_EMAIL ? `; mailto:${process.env.OPENALEX_EMAIL}` : ''})`;

function decodeEntities(text = '') {
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(parseInt(num, 10)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

export function stripMarkup(text = '') {
  return decodeEntities(
    String(text)
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' '),
  ).trim();
}

export function reconstructAbstract(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const entries = Object.entries(invertedIndex);
  if (!entries.length) return '';
  let maxPos = 0;
  for (const [, positions] of entries) {
    if (Array.isArray(positions)) {
      for (const pos of positions) if (Number.isInteger(pos) && pos > maxPos) maxPos = pos;
    }
  }
  const words = new Array(maxPos + 1).fill('');
  for (const [word, positions] of entries) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (Number.isInteger(pos) && pos >= 0 && pos <= maxPos) words[pos] = word;
    }
  }
  return words.join(' ').replace(/\s+/g, ' ').trim();
}

function safeHttpUrl(value) {
  if (typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
  } catch {
    /* ignore */
  }
  return '';
}

export function dedupeKey(paper) {
  if (paper.doi) return `doi:${String(paper.doi).toLowerCase()}`;
  return `title:${String(paper.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
}

/** Normalized title key used to deduplicate records across providers. */
export function titleKey(title) {
  return String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * All keys that identify one work: provider id, DOI, other external ids, and
 * the normalized title. Used for cross-provider deduplication.
 */
export function dedupeKeys(record) {
  const keys = new Set();
  if (record?.sourceKey) keys.add(`src:${String(record.sourceKey).toLowerCase()}`);
  if (record?.doi) keys.add(`doi:${String(record.doi).toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')}`);
  const ext = record?.externalIds && typeof record.externalIds === 'object' ? record.externalIds : {};
  for (const name of ['doi', 'openalexId', 'arxivId', 'semanticScholar', 'pubmedId', 'corpusId']) {
    const value = ext[name];
    if (value) keys.add(`${name === 'openalexId' ? 'openalex' : name === 'arxivId' ? 'arxiv' : name === 'semanticScholar' ? 's2' : name}:${String(value).toLowerCase()}`);
  }
  const t = titleKey(record?.title);
  if (t.length >= 12) keys.add(`title:${t}`);
  return [...keys];
}

const PEER_REVIEWED_TYPES = new Set(['article', 'review', 'journal-article', 'proceedings-article', 'book-chapter', 'conference', 'journalarticle', 'review', 'conferencepaper']);
const PREPRINT_TYPES = new Set(['preprint', 'posted-content', 'preprintarticle', 'postedcontent']);

function statusFromTypes(type, venue = '') {
  const t = String(type || '').toLowerCase();
  if (PREPRINT_TYPES.has(t)) return 'preprint';
  if (PEER_REVIEWED_TYPES.has(t)) return 'peer-reviewed';
  if (/^arxiv$/i.test(String(venue || '').trim()) || /arxiv\.org/i.test(venue)) return 'preprint';
  return 'unknown';
}

function openAlexStatus(work, venue) {
  if (work.type === 'preprint' || work.type === 'posted-content') return 'preprint';
  const sourceType = String(work.primary_location?.source?.type || '').toLowerCase();
  if (sourceType === 'repository') return 'preprint';
  if (work.type === 'article' || work.type === 'review' || work.type === 'proceedings-article' || work.type === 'book-chapter') return 'peer-reviewed';
  return statusFromTypes(work.type, venue);
}

function crossrefStatus(type) {
  return statusFromTypes(type);
}

function semanticStatus(work, venue) {
  const types = Array.isArray(work.publicationTypes) ? work.publicationTypes.map((t) => String(t).toLowerCase()) : [];
  if (types.includes('preprint') || types.includes('postedcontent') || /^arxiv$/i.test(String(venue || '').trim())) return 'preprint';
  if (types.includes('journalarticle') || types.includes('conference') || types.includes('review') || types.includes('bookchapter')) return 'peer-reviewed';
  const ext = work.externalIds || {};
  if (ext.ArXiv && !/^arxiv$/i.test(String(venue || '').trim())) return 'unknown';
  return 'unknown';
}

/** Relevance score for a normalized record, given the query and project preferences. */
export function scoreRecord(record, { query = '', preferences = {}, index = 0 } = {}) {
  const title = titleKey(record.title);
  const abstract = titleKey(record.abstract);
  const queryWords = [...new Set(titleKey(query).split(' ').filter((w) => w.length > 2))];
  let score = 0;
  for (const word of queryWords) {
    if (title.includes(word)) score += 4;
    if (abstract.includes(word)) score += 1;
  }
  const citations = Number(record.citedByCount) || 0;
  score += Math.min(6, Math.log10(citations + 1) * 2.2);
  const year = Number(record.year);
  const currentYear = new Date().getFullYear();
  if (Number.isInteger(year) && year >= currentYear - 3) score += 1.5;
  for (const method of preferences.preferredMethodologies || []) {
    const term = titleKey(method).split(' ').slice(0, 3).join(' ');
    if (term && (title.includes(term) || abstract.includes(term))) score += 3;
  }
  // Adaptive memory: learned topic interests and venue preferences lift the score.
  for (const topic of preferences.topicInterests || []) {
    const term = titleKey(topic).split(' ').slice(0, 4).join(' ');
    if (term && (title.includes(term) || abstract.includes(term))) score += 2.5;
  }
  for (const venue of preferences.preferredVenues || []) {
    const term = titleKey(venue).split(' ').slice(0, 4).join(' ');
    const venueText = titleKey(record.venue || '');
    if (term && venueText && venueText.includes(term)) score += 2;
  }
  if (preferences.publicationPreference === 'peer-reviewed' && record.publicationStatus === 'peer-reviewed') score += 1;
  score -= index * 0.05;
  return Math.max(0, Math.min(100, Math.round(score * 4.5)));
}

export function isExcludedByPreferences(record, preferences = {}) {
  const excluded = Array.isArray(preferences.excludedTopics) ? preferences.excludedTopics : [];
  if (!excluded.length) return false;
  const haystack = titleKey(`${record.title || ''} ${record.abstract || ''}`);
  return excluded.some((topic) => {
    const words = titleKey(topic).split(' ').filter((w) => w.length > 2);
    return words.length > 0 && words.every((w) => haystack.includes(w));
  });
}

export function rankRecords(records, { query = '', preferences = {}, sort = 'relevance' } = {}) {
  const ranked = records.map((record, index) => ({ record, score: scoreRecord(record, { query, preferences, index }) }));
  if (sort === 'newest') {
    ranked.sort((a, b) => (Number(b.record.year) || 0) - (Number(a.record.year) || 0) || b.score - a.score);
  } else if (sort === 'cited') {
    ranked.sort((a, b) => (Number(b.record.citedByCount) || 0) - (Number(a.record.citedByCount) || 0) || b.score - a.score);
  } else {
    ranked.sort((a, b) => b.score - a.score);
  }
  return ranked.map(({ record, score }) => ({ ...record, relevance: score }));
}

export function buildYearFilter(yearFrom, yearTo) {
  const from = Number.isInteger(yearFrom) ? Math.max(1500, Math.min(2100, yearFrom)) : null;
  const to = Number.isInteger(yearTo) ? Math.max(1500, Math.min(2100, yearTo)) : null;
  return { from, to };
}

function inYearScope(year, yearFrom, yearTo) {
  const { from, to } = buildYearFilter(yearFrom, yearTo);
  if (from && Number.isInteger(year) && year < from) return false;
  if (to && Number.isInteger(year) && year > to) return false;
  return true;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/* Short-lived in-memory cache for index searches and citation lookups. */
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 300;
const globalForAcademicCache = globalThis;
const academicCache = globalForAcademicCache.__sagacityAcademicCache || new Map();
globalForAcademicCache.__sagacityAcademicCache = academicCache;

function cacheRead(key) {
  const hit = academicCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expires) {
    academicCache.delete(key);
    return null;
  }
  return JSON.parse(hit.value);
}

function cacheWrite(key, value) {
  if (academicCache.size >= CACHE_MAX) {
    const now = Date.now();
    for (const [k, v] of academicCache) if (now > v.expires) academicCache.delete(k);
    if (academicCache.size >= CACHE_MAX) {
      const oldest = academicCache.keys().next().value;
      if (oldest !== undefined) academicCache.delete(oldest);
    }
  }
  academicCache.set(key, { value: JSON.stringify(value), expires: Date.now() + CACHE_TTL_MS });
}

function indexLabel(url) {
  let host = '';
  try {
    host = new URL(url).hostname;
  } catch {
    /* keep empty */
  }
  if (/openalex/i.test(host)) return 'OpenAlex';
  if (/semanticscholar/i.test(host)) return 'Semantic Scholar';
  if (/crossref/i.test(host)) return 'Crossref';
  if (/arxiv/i.test(host)) return 'arXiv';
  return host || 'The academic index';
}

async function fetchWithRetry(url, options = {}, timeoutMs = 12000, attempts = 2) {
  let lastError = null;
  let lastStatus = 0;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let res;
    try {
      res = await fetch(url, {
        ...options,
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json', ...(options.headers || {}) },
        signal: AbortSignal.timeout(timeoutMs),
        cache: 'no-store',
      });
    } catch (err) {
      lastError = err;
      lastStatus = 0;
      if (attempt < attempts - 1) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      break;
    }
    if (res.ok) return res;
    lastStatus = res.status;
    const text = await res.text().catch(() => '');
    lastError = new Error(`HTTP ${res.status}${text ? `: ${text.slice(0, 180)}` : ''}`);
    if (!RETRYABLE_STATUS.has(res.status) || attempt >= attempts - 1) break;
    const retryAfter = Number(res.headers.get('retry-after'));
    const waitMs =
      res.status === 429
        ? Math.max(1200, Math.min(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1500, 5000))
        : 600 * (attempt + 1);
    await sleep(waitMs);
  }
  const label = indexLabel(url);
  if (lastStatus === 429) throw new Error(`${label} is rate-limiting requests right now. Try again in a minute.`);
  if (lastStatus >= 500) throw new Error(`${label} had a temporary error (HTTP ${lastStatus}). Try again shortly.`);
  if (!lastStatus && lastError) {
    if (lastError?.name === 'TimeoutError' || lastError?.name === 'AbortError') {
      throw new Error(`${label} took too long to answer. Try again shortly.`);
    }
    throw new Error(`Could not reach ${label}. Check the network connection and try again.`);
  }
  throw lastError || new Error(`${label} did not answer.`);
}

async function fetchJson(url, options = {}, timeoutMs = 14000) {
  const res = await fetchWithRetry(url, options, timeoutMs);
  return res.json();
}

async function fetchText(url, options = {}, timeoutMs = 14000) {
  const res = await fetchWithRetry(url, { ...options, headers: { Accept: 'application/atom+xml, application/xml, text/xml', ...(options.headers || {}) } }, timeoutMs);
  return res.text();
}

export async function searchOpenAlex(query, { yearFrom = null, yearTo = null, openAccessOnly = false, limit = 8, author = '', subject = '' } = {}) {
  const url = new URL('https://api.openalex.org/works');
  const searchText = [query, subject].map((v) => String(v || '').trim()).filter(Boolean).join(' ');
  url.searchParams.set('search', searchText.slice(0, 220));
  url.searchParams.set('per-page', String(Math.max(1, Math.min(limit, 25))));
  url.searchParams.set('select', OPENALEX_SELECT);
  const { from, to } = buildYearFilter(yearFrom, yearTo);
  const filters = [];
  if (from) filters.push(`from_publication_date:${from}-01-01`);
  if (to) filters.push(`to_publication_date:${to}-12-31`);
  if (openAccessOnly) filters.push('is_oa:true');
  if (author && author.trim()) {
    const cleanAuthor = String(author).replace(/[,|:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (cleanAuthor) filters.push(`raw_author_name.search:${cleanAuthor}`);
  }
  if (filters.length) url.searchParams.set('filter', filters.join(','));
  const email = process.env.OPENALEX_EMAIL || 'research@sagacity.local';
  url.searchParams.set('mailto', email);
  if (process.env.OPENALEX_API_KEY) url.searchParams.set('api_key', process.env.OPENALEX_API_KEY);

  const data = await fetchJson(url.toString(), {}, 14000);
  const results = [];
  for (const work of Array.isArray(data.results) ? data.results : []) {
    const record = mapOpenAlexWork(work);
    if (record) results.push(record);
  }
  return { results, total: Number(data.meta?.count) || results.length, source: 'OpenAlex' };
}

/** Normalize one OpenAlex work into the common paper schema. */
export function mapOpenAlexWork(work) {
  const title = stripMarkup(work.title || work.display_name || '');
  if (!title) return null;
  const openAlexId = String(work.id || '').split('/').pop() || '';
  const doi = String(work.doi || '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase();
  const primary = work.primary_location || {};
  const bestOa = work.best_oa_location || {};
  const landing = safeHttpUrl(primary.landing_page_url) || (doi ? `https://doi.org/${doi}` : '') || safeHttpUrl(work.id);
  const pdfUrl = safeHttpUrl(bestOa.pdf_url) || safeHttpUrl(work.open_access?.oa_url);
  const authors = (Array.isArray(work.authorships) ? work.authorships : [])
    .map((a) => a?.author?.display_name)
    .filter(Boolean)
    .slice(0, 20);
  const topics = (Array.isArray(work.topics) ? work.topics : [])
    .map((t) => t?.display_name)
    .filter(Boolean)
    .slice(0, 4);
  const venue = primary?.source?.display_name || '';
  const publicationStatus = openAlexStatus(work, venue);
  return {
    sourceKey: `openalex:${openAlexId || dedupeKey({ title })}`,
    title,
    abstract: reconstructAbstract(work.abstract_inverted_index),
    authors,
    year: Number.isInteger(work.publication_year) ? work.publication_year : null,
    venue,
    doi,
    url: landing,
    pdfUrl,
    citedByCount: Number(work.cited_by_count) || 0,
    openAccess: Boolean(work.open_access?.is_oa),
    source: 'OpenAlex',
    topics,
    publicationStatus,
    externalIds: { openalexId: openAlexId, doi },
    metadata: {
      openAlexId,
      openAlexUrl: work.id || '',
      publicationDate: work.publication_date || '',
      type: work.type || '',
      oaStatus: work.open_access?.oa_status || '',
      publisher: primary?.source?.host_organization_name || '',
      publicationStatus,
    },
  };
}

export async function searchCrossref(query, { yearFrom = null, yearTo = null, openAccessOnly = false, limit = 8, author = '', subject = '' } = {}) {
  const url = new URL('https://api.crossref.org/works');
  url.searchParams.set('query.bibliographic', [query, subject].map((v) => String(v || '').trim()).filter(Boolean).join(' ').slice(0, 220));
  if (author && author.trim()) url.searchParams.set('query.author', String(author).trim().slice(0, 80));
  url.searchParams.set('rows', String(Math.max(1, Math.min(limit, 25))));
  url.searchParams.set('select', CROSSREF_SELECT);
  const { from, to } = buildYearFilter(yearFrom, yearTo);
  const filters = [];
  if (from) filters.push(`from-pub-date:${from}-01-01`);
  if (to) filters.push(`until-pub-date:${to}-12-31`);
  if (filters.length) url.searchParams.set('filter', filters.join(','));
  if (process.env.OPENALEX_EMAIL) url.searchParams.set('mailto', process.env.OPENALEX_EMAIL);

  const data = await fetchJson(url.toString(), {}, 14000);
  const results = [];
  for (const work of Array.isArray(data.message?.items) ? data.message.items : []) {
    const title = stripMarkup(Array.isArray(work.title) ? work.title[0] : work.title || '');
    if (!title) continue;
    const doi = String(work.DOI || '').toLowerCase();
    const issued = work.issued?.['date-parts']?.[0]?.[0];
    const year = Number.isInteger(issued) ? issued : null;
    const pdfLink = Array.isArray(work.link)
      ? work.link.find((l) => String(l?.['content-type']).includes('pdf') && safeHttpUrl(l?.URL))
      : null;
    if (openAccessOnly && !pdfLink) continue;
    const authors = (Array.isArray(work.author) ? work.author : [])
      .map((a) => [a?.given, a?.family].filter(Boolean).join(' ') || a?.name || '')
      .filter(Boolean)
      .slice(0, 20);
    const topics = (Array.isArray(work.subject) ? work.subject : []).filter(Boolean).slice(0, 4);
    const journal = Array.isArray(work['container-title']) ? work['container-title'][0] || '' : '';
    const publicationStatus = crossrefStatus(work.type);
    results.push({
      sourceKey: `crossref:${doi || dedupeKey({ title })}`,
      title,
      abstract: stripMarkup(work.abstract || ''),
      authors,
      year,
      venue: stripMarkup(journal),
      doi,
      url: safeHttpUrl(work.URL) || (doi ? `https://doi.org/${doi}` : ''),
      pdfUrl: safeHttpUrl(pdfLink?.URL),
      citedByCount: Number(work['is-referenced-by-count']) || 0,
      openAccess: Boolean(pdfLink),
      source: 'Crossref',
      topics: topics.map((t) => stripMarkup(t)),
      publicationStatus,
      externalIds: { doi },
      metadata: {
        type: work.type || '',
        publisher: '',
        publicationStatus,
      },
    });
  }
  return { results, total: Number(data.message?.['total-results']) || results.length, source: 'Crossref' };
}

function semanticHeaders() {
  const headers = {};
  if (process.env.SEMANTIC_SCHOLAR_API_KEY) headers['x-api-key'] = process.env.SEMANTIC_SCHOLAR_API_KEY;
  return headers;
}

/** Normalize one Semantic Scholar paper object into the common paper schema. */
export function mapSemanticWork(work) {
  const title = stripMarkup(work?.title || '');
  if (!title) return null;
  const year = Number.isInteger(work.year) ? work.year : null;
  const pdfUrl = safeHttpUrl(work.openAccessPdf?.url || '');
  const openAccess = Boolean(pdfUrl);
  const external = work.externalIds || {};
  const doi = String(external.DOI || '').toLowerCase();
  const arxivId = external.ArXiv ? String(external.ArXiv) : '';
  const authors = (Array.isArray(work.authors) ? work.authors : []).map((a) => a?.name).filter(Boolean).slice(0, 20);
  const topics = (Array.isArray(work.fieldsOfStudy) ? work.fieldsOfStudy : []).filter(Boolean).slice(0, 4);
  const paperId = String(work.paperId || doi || arxivId || dedupeKey({ title }));
  const landing = safeHttpUrl(work.url) || (doi ? `https://doi.org/${doi}` : '') || (arxivId ? `https://arxiv.org/abs/${arxivId}` : '');
  const venue = stripMarkup(work.venue || '');
  const publicationStatus = semanticStatus(work, venue);
  return {
    sourceKey: `semanticscholar:${paperId}`,
    title,
    abstract: stripMarkup(work.abstract || ''),
    authors,
    year,
    venue,
    doi,
    url: landing,
    pdfUrl,
    citedByCount: Number(work.citationCount) || 0,
    openAccess,
    source: 'Semantic Scholar',
    topics: topics.map((t) => stripMarkup(String(t))),
    publicationStatus,
    externalIds: { semanticScholar: String(work.paperId || ''), doi, arxivId, corpusId: external.CorpusId ? String(external.CorpusId) : '' },
    metadata: {
      paperId: String(work.paperId || ''),
      arxivId,
      publicationTypes: Array.isArray(work.publicationTypes) ? work.publicationTypes : [],
      publicationStatus,
    },
  };
}

export async function searchSemanticScholar(query, { yearFrom = null, yearTo = null, openAccessOnly = false, limit = 8, author = '', subject = '' } = {}) {
  const url = new URL('https://api.semanticscholar.org/graph/v1/paper/search');
  url.searchParams.set('query', [query, author, subject].map((v) => String(v || '').trim()).filter(Boolean).join(' ').slice(0, 220));
  url.searchParams.set('limit', String(Math.max(1, Math.min(limit * 2, 20))));
  url.searchParams.set('fields', SEMANTIC_SCHOLAR_FIELDS);

  const data = await fetchJson(url.toString(), { headers: semanticHeaders() }, 14000);
  const results = [];
  for (const work of Array.isArray(data.data) ? data.data : []) {
    const record = mapSemanticWork(work);
    if (!record) continue;
    if (!inYearScope(record.year, yearFrom, yearTo)) continue;
    if (openAccessOnly && !record.openAccess) continue;
    results.push(record);
  }
  return { results, total: Number(data.total) || results.length, source: 'Semantic Scholar' };
}

function arxivTag(block, tag) {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? stripMarkup(match[1]) : '';
}

function parseArxivFeed(xml) {
  const entries = [];
  const entryRegex = /<entry>([\s\S]*?)<\/entry>/gi;
  let match;
  while ((match = entryRegex.exec(xml))) {
    entries.push(match[1]);
  }
  return entries.map((block) => {
    const rawId = arxivTag(block, 'id');
    const versionedId = rawId.split('/abs/').pop() || rawId.split('/').pop() || '';
    const arxivId = versionedId.replace(/v\d+$/i, '');
    const title = arxivTag(block, 'title');
    const abstract = arxivTag(block, 'summary');
    const published = arxivTag(block, 'published');
    const updated = arxivTag(block, 'updated');
    const year = Number(String(published || updated).slice(0, 4)) || null;
    const authors = [...block.matchAll(/<author>([\s\S]*?)<\/author>/gi)]
      .map((m) => arxivTag(m[1], 'name'))
      .filter(Boolean)
      .slice(0, 20);
    const links = [...block.matchAll(/<link\b([^>]*)\/?>/gi)].map((m) => m[1]);
    let pdfUrl = '';
    let url = '';
    for (const attrs of links) {
      const href = (attrs.match(/href="([^"]+)"/i) || [])[1] || '';
      const safe = safeHttpUrl(href);
      if (!safe) continue;
      if (/title="pdf"/i.test(attrs)) pdfUrl = safe;
      else if (/rel="alternate"/i.test(attrs)) url = safe;
    }
    if (!url) url = versionedId ? `https://arxiv.org/abs/${versionedId}` : '';
    const doi = stripMarkup(arxivTag(block, 'arxiv:doi') || '').toLowerCase();
    const journalRef = arxivTag(block, 'arxiv:journal_ref');
    const topics = [...block.matchAll(/<category\b[^>]*term="([^"]+)"/gi)].map((m) => decodeEntities(m[1])).slice(0, 4);
    return {
      arxivId,
      versionedId,
      title,
      abstract,
      authors,
      year,
      doi,
      url,
      pdfUrl,
      venue: journalRef || 'arXiv',
      topics,
      published,
    };
  });
}

export async function searchArxiv(query, { yearFrom = null, yearTo = null, openAccessOnly = false, limit = 8, author = '', subject = '' } = {}) {
  void openAccessOnly; // Every arXiv record is open access.
  const words = String(query || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .slice(0, 7);
  const parts = words.length ? words.map((w) => `all:${w}`) : [`all:${String(query).slice(0, 120)}`];
  if (author && author.trim()) {
    const cleanAuthor = String(author).replace(/["\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (cleanAuthor) parts.push(`au:"${cleanAuthor}"`);
  }
  if (subject && subject.trim()) {
    const cleanSubject = String(subject).replace(/["\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (cleanSubject) parts.push(`all:"${cleanSubject}"`);
  }
  const searchQuery = parts.join(' AND ');
  const url = new URL('https://export.arxiv.org/api/query');
  url.searchParams.set('search_query', searchQuery);
  url.searchParams.set('start', '0');
  url.searchParams.set('max_results', String(Math.max(1, Math.min(limit * 2, 20))));
  url.searchParams.set('sortBy', 'relevance');
  url.searchParams.set('sortOrder', 'descending');

  const xml = await fetchText(url.toString(), {}, 14000);
  const results = [];
  for (const item of parseArxivFeed(xml)) {
    if (!item.title || !item.arxivId) continue;
    if (!inYearScope(item.year, yearFrom, yearTo)) continue;
    results.push({
      sourceKey: `arxiv:${item.arxivId}`,
      title: item.title,
      abstract: item.abstract,
      authors: item.authors,
      year: item.year,
      venue: item.venue,
      doi: item.doi,
      url: item.url,
      pdfUrl: item.pdfUrl || (item.arxivId ? `https://arxiv.org/pdf/${item.arxivId}` : ''),
      citedByCount: 0,
      openAccess: true,
      source: 'arXiv',
      topics: item.topics,
      publicationStatus: 'preprint',
      externalIds: { arxivId: item.arxivId, doi: item.doi },
      metadata: {
        arxivId: item.arxivId,
        versionedId: item.versionedId,
        published: item.published,
        primaryCategory: item.topics[0] || '',
        publicationStatus: 'preprint',
      },
    });
  }
  return { results, total: results.length, source: 'arXiv' };
}

const SEARCHERS = {
  OpenAlex: searchOpenAlex,
  'Semantic Scholar': searchSemanticScholar,
  Crossref: searchCrossref,
  arXiv: searchArxiv,
};

/**
 * Search all four open scholarly sources together. Results are merged
 * round-robin so each healthy index contributes to the returned set, then
 * deduplicated by DOI or normalized title.
 */
function matchesStatus(record, status) {
  if (!status || status === 'any') return true;
  if (status === 'peer-reviewed') return record.publicationStatus === 'peer-reviewed';
  if (status === 'preprint') return record.publicationStatus === 'preprint';
  return true;
}

export async function searchAcademic(query, opts = {}) {
  const cleanQuery = String(query || '').trim();
  if (cleanQuery.length < 2) throw new HttpError(400, 'Enter a search query with at least 2 characters.');
  const limit = Math.max(1, Math.min(opts.limit || 8, 20));
  const status = opts.publicationStatus || (opts.peerReviewedOnly ? 'peer-reviewed' : 'any');
  const sort = opts.sort === 'newest' || opts.sort === 'cited' ? opts.sort : 'relevance';
  const preferences = opts.preferences || {};
  const activeSources = SOURCE_ORDER.filter((name) => !(name === 'arXiv' && status === 'peer-reviewed'));

  const cacheKey =
    'search\u0001' +
    JSON.stringify([
      cleanQuery.toLowerCase(),
      limit,
      status,
      sort,
      String(opts.author || ''),
      String(opts.subject || ''),
      opts.yearFrom ?? null,
      opts.yearTo ?? null,
      Boolean(opts.openAccessOnly),
      preferences.publicationPreference || '',
      preferences.preferredMethodologies || [],
      preferences.excludedTopics || [],
      preferences.preferredVenues || [],
      preferences.topicInterests || [],
    ]);
  const cached = cacheRead(cacheKey);
  if (cached) return cached;

  const settledList = await Promise.allSettled(
    activeSources.map((name) => SEARCHERS[name](cleanQuery, { ...opts, limit: Math.min(limit * 2, 20) })),
  );

  const errors = [];
  const queues = [];
  activeSources.forEach((name, index) => {
    const settled = settledList[index];
    if (settled.status === 'fulfilled') {
      queues.push({ name, items: settled.value.results, index: 0 });
    } else {
      errors.push({ source: name, message: String(settled.reason?.message || settled.reason).slice(0, 240) });
    }
  });

  const merged = [];
  const seen = new Set();
  const usedSet = new Set();
  // Round-robin so every healthy index contributes, with cross-provider dedupe.
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const queue of queues) {
      while (queue.index < queue.items.length) {
        const paper = queue.items[queue.index];
        queue.index += 1;
        const keys = dedupeKeys(paper);
        if (keys.some((k) => seen.has(k))) continue;
        keys.forEach((k) => seen.add(k));
        if (!matchesStatus(paper, status)) continue;
        merged.push(paper);
        usedSet.add(queue.name);
        progressed = true;
        break;
      }
    }
  }

  if (!merged.length) {
    const reason = errors.map((e) => `${e.source}: ${e.message}`).join(' | ') || 'No matching records.';
    throw new HttpError(502, `Academic indexes did not return results. ${reason}`);
  }

  const results = rankRecords(merged, {
    query: [cleanQuery, opts.author, opts.subject].filter(Boolean).join(' '),
    preferences: { ...preferences, publicationPreference: status === 'peer-reviewed' ? 'peer-reviewed' : preferences.publicationPreference },
    sort,
  }).slice(0, limit);

  const sources = SOURCE_ORDER.filter((name) => usedSet.has(name));
  const payload = { results, sources, errors, query: cleanQuery };
  cacheWrite(cacheKey, payload);
  return payload;
}

/**
 * Citation discovery for one paper: works that cite it ('citations') or works
 * it cites ('references'). Uses Semantic Scholar and OpenAlex.
 */
export async function fetchCitations({ doi = '', arxivId = '', semanticScholarId = '', openAlexId = '', direction = 'citations', limit = 12 } = {}) {
  const dir = direction === 'references' ? 'references' : 'citations';
  const cacheKey = 'citations\u0001' + [doi, arxivId, semanticScholarId, openAlexId, dir, limit].join('|').toLowerCase();
  const cached = cacheRead(cacheKey);
  if (cached) return cached;
  const results = [];
  const sources = [];
  const errors = [];
  const seen = new Set();
  const push = (record, sourceName) => {
    if (!record) return;
    const keys = dedupeKeys(record);
    if (keys.some((k) => seen.has(k))) return;
    keys.forEach((k) => seen.add(k));
    results.push(record);
    if (!sources.includes(sourceName)) sources.push(sourceName);
  };

  // Semantic Scholar first.
  let s2Id = semanticScholarId || (doi ? `DOI:${doi}` : arxivId ? `ARXIV:${arxivId}` : '');
  if (s2Id) {
    try {
      const url = new URL(`https://api.semanticscholar.org/graph/v1/paper/${encodeURIComponent(s2Id)}/${dir}`);
      url.searchParams.set('fields', `${dir === 'citations' ? 'citingPaper' : 'citedPaper'}.${SEMANTIC_SCHOLAR_FIELDS.replace(/,/g, `,${dir === 'citations' ? 'citingPaper' : 'citedPaper'}.`)}`.slice(0, 900));
      url.searchParams.set('limit', String(Math.max(1, Math.min(limit, 30))));
      const data = await fetchJson(url.toString(), { headers: semanticHeaders() }, 14000);
      for (const row of Array.isArray(data.data) ? data.data : []) {
        const work = row?.[dir === 'citations' ? 'citingPaper' : 'citedPaper'];
        if (!work || !work.title) continue;
        push(mapSemanticWork(work), 'Semantic Scholar');
        if (results.length >= limit) break;
      }
    } catch (err) {
      errors.push({ source: 'Semantic Scholar', message: String(err?.message || err).slice(0, 200) });
    }
  }

  // OpenAlex fallback (and extra coverage).
  if (results.length < limit && (openAlexId || doi)) {
    try {
      let workId = openAlexId;
      if (!workId && doi) {
        const lookup = await fetchJson(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}?select=id,referenced_works&mailto=${encodeURIComponent(process.env.OPENALEX_EMAIL || 'research@sagacity.local')}`, {}, 12000);
        workId = String(lookup.id || '').split('/').pop() || '';
        openAlexId = openAlexId || workId;
      }
      if (workId) {
        const select = OPENALEX_SELECT;
        const mailto = encodeURIComponent(process.env.OPENALEX_EMAIL || 'research@sagacity.local');
        const key = process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : '';
        if (dir === 'citations') {
          const data = await fetchJson(`https://api.openalex.org/works?filter=cites:${encodeURIComponent(workId)}&per-page=${Math.max(1, Math.min(limit, 25))}&select=${select}&mailto=${mailto}${key}`, {}, 14000);
          for (const work of Array.isArray(data.results) ? data.results : []) push(mapOpenAlexWork(work), 'OpenAlex');
        } else {
          const refs = await fetchJson(`https://api.openalex.org/works/${encodeURIComponent(workId)}?select=referenced_works&mailto=${mailto}${key}`, {}, 12000);
          const ids = (Array.isArray(refs.referenced_works) ? refs.referenced_works : []).map((u) => String(u).split('/').pop()).filter(Boolean).slice(0, limit);
          if (ids.length) {
            const data = await fetchJson(`https://api.openalex.org/works?filter=openalex:${ids.join('|')}&per-page=${Math.max(1, Math.min(ids.length, 25))}&select=${select}&mailto=${mailto}${key}`, {}, 14000);
            for (const work of Array.isArray(data.results) ? data.results : []) push(mapOpenAlexWork(work), 'OpenAlex');
          }
        }
      }
    } catch (err) {
      errors.push({ source: 'OpenAlex', message: String(err?.message || err).slice(0, 200) });
    }
  }

  if (!results.length) {
    const reason = errors.map((e) => `${e.source}: ${e.message}`).join(' | ') || 'No linked records were found in the open indexes.';
    throw new HttpError(502, `Citation discovery found no records. ${reason}`);
  }
  const payload = { results: results.slice(0, limit), sources, errors, direction: dir };
  cacheWrite(cacheKey, payload);
  return payload;
}
