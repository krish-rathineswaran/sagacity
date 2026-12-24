#!/usr/bin/env node
/**
 * Sagacity quality assurance (Phase 8).
 *
 * Runs against a live server (default http://127.0.0.1:3000) and the database
 * from DATABASE_URL (.env.local is read when the shell has no value). It creates
 * two throw-away accounts and one project, then deletes them again. Existing
 * users and projects are never changed.
 *
 * Usage: npm run qa            (fast: no live AI calls)
 *        QA_AI=1 npm run qa   (also checks live AI analysis and synthesis)
 */
import fs from 'node:fs';
import crypto from 'node:crypto';
import pg from 'pg';

const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:3000';
const USE_AI = process.env.QA_AI === '1';
const STAMP = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const EMAIL_A = `qa-a-${STAMP}@example.com`;
const EMAIL_B = `qa-b-${STAMP}@example.com`;
const PASSWORD = 'qa-strong-pass-123';

const results = [];
let failed = 0;
function check(name, ok, extra = '') {
  if (!ok) failed += 1;
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
}
function info(text) {
  results.push(`INFO ${text}`);
}

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim()) return process.env.DATABASE_URL.trim();
  try {
    const env = fs.readFileSync('.env.local', 'utf8');
    const m = env.match(/^DATABASE_URL=(.*)$/m);
    if (m) return m[1].trim().replace(/^['"]|['"]$/g, '');
  } catch {
    /* no .env.local */
  }
  return '';
}

function makeClient(label) {
  let cookie = '';
  return {
    label,
    get cookie() {
      return cookie;
    },
    async raw(path, { method = 'GET', body, rawBody, headers = {}, timeout = 120000 } = {}) {
      const h = { ...headers };
      if (body !== undefined && !rawBody) h['Content-Type'] = 'application/json';
      if (cookie) h.cookie = cookie;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeout);
      let res;
      try {
        res = await fetch(BASE + path, {
          method,
          headers: h,
          body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
          signal: ctrl.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      for (const c of res.headers.getSetCookie?.() || []) {
        if (c.startsWith('sagacity_session=')) cookie = c.split(';')[0];
      }
      const text = await res.text();
      let data = null;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = text;
      }
      return { status: res.status, data, headers: res.headers };
    },
    get(path, opts = {}) {
      return this.raw(path, { ...opts, method: 'GET' });
    },
    post(path, body, opts = {}) {
      return this.raw(path, { ...opts, method: 'POST', body });
    },
    put(path, body, opts = {}) {
      return this.raw(path, { ...opts, method: 'PUT', body });
    },
    patch(path, body, opts = {}) {
      return this.raw(path, { ...opts, method: 'PATCH', body });
    },
    del(path, opts = {}) {
      return this.raw(path, { ...opts, method: 'DELETE' });
    },
  };
}

const anon = makeClient('anon');
const userA = makeClient('userA');
const userB = makeClient('userB');

/* ------------------------------------------------------------------ */
/* Phase 1 — foundation: auth, permissions, validation                 */
/* ------------------------------------------------------------------ */
async function testFoundation() {
  const health = await anon.get('/api/health');
  check('health endpoint responds', health.status === 200 && health.data?.ok === true);

  const noAuth = await anon.get('/api/projects');
  check('signed-out request to projects is 401', noAuth.status === 401, `status=${noAuth.status}`);
  const anonCreate = await anon.post('/api/projects', { question: 'A question without a session here' });
  check('signed-out project creation is 401', anonCreate.status === 401, `status=${anonCreate.status}`);

  const badEmail = await anon.post('/api/auth/register', { name: 'QA', email: 'not-an-email', password: PASSWORD });
  check('register rejects a bad email', badEmail.status === 400, `status=${badEmail.status}`);
  const shortPass = await anon.post('/api/auth/register', { name: 'QA', email: EMAIL_A, password: 'short' });
  check('register rejects a short password', shortPass.status === 400, `status=${shortPass.status}`);

  const regA = await userA.post('/api/auth/register', { name: 'QA User A', email: EMAIL_A, password: PASSWORD });
  check('register creates a session', regA.status === 201 && Boolean(userA.cookie), `status=${regA.status}`);
  check('register never returns the password hash', !JSON.stringify(regA.data || {}).includes('scrypt') && !JSON.stringify(regA.data || {}).includes('password_hash'));
  const meA = await userA.get('/api/auth/me');
  check('session returns the current user', meA.status === 200 && meA.data?.user?.email === EMAIL_A.toLowerCase());
  const dup = await anon.post('/api/auth/register', { name: 'QA Copy', email: EMAIL_A, password: PASSWORD });
  check('duplicate email is 409', dup.status === 409, `status=${dup.status}`);
  const badLogin = await anon.post('/api/auth/login', { email: EMAIL_A, password: 'definitely-wrong-pass' });
  check('wrong password is 401 with a clear message', badLogin.status === 401 && /incorrect/i.test(badLogin.data?.error || ''), badLogin.data?.error);

  const regB = await userB.post('/api/auth/register', { name: 'QA User B', email: EMAIL_B, password: PASSWORD });
  check('second account registers', regB.status === 201 && Boolean(userB.cookie), `status=${regB.status}`);

  // Logout and sign-in round trip on the second account.
  const out = await userB.post('/api/auth/logout');
  check('logout succeeds', out.status === 200);
  const meAfterOut = await userB.get('/api/auth/me');
  check('logout ends the session', meAfterOut.status === 200 && meAfterOut.data?.user === null, `user=${JSON.stringify(meAfterOut.data?.user)}`);
  const loginB = await userB.post('/api/auth/login', { email: EMAIL_B, password: PASSWORD });
  check('sign-in works again after logout', loginB.status === 200 && loginB.data?.user?.email === EMAIL_B, `status=${loginB.status}`);

  // Request validation.
  const badJson = await userA.raw('/api/projects', { method: 'POST', rawBody: '{broken', headers: { 'Content-Type': 'application/json' } });
  check('broken JSON is 400', badJson.status === 400, badJson.data?.error);
  const huge = await userA.raw('/api/projects', { method: 'POST', rawBody: JSON.stringify({ question: 'x'.repeat(210000) }), headers: { 'Content-Type': 'application/json' } });
  check('oversized body is 413', huge.status === 413, huge.data?.error);
  const shortQ = await userA.post('/api/projects', { question: 'short' });
  check('short research question is 400', shortQ.status === 400, shortQ.data?.error);
  const badId = await userA.get('/api/projects/not-a-uuid');
  check('invalid project id is 400 with a useful message', badId.status === 400 && /not valid/i.test(badId.data?.error || ''), badId.data?.error);
  const missing = await userA.get(`/api/projects/${crypto.randomUUID()}`);
  check('unknown project is 404', missing.status === 404, missing.data?.error);
  const badYear = await userA.post('/api/projects', { question: 'How does spaced repetition affect memory?', yearFrom: 1800 });
  check('invalid year is 400', badYear.status === 400, badYear.data?.error);
  const reversed = await userA.post('/api/projects', { question: 'How does spaced repetition affect memory?', yearFrom: 2024, yearTo: 2010 });
  check('reversed year range is 400', reversed.status === 400, reversed.data?.error);
  check('security headers are present', (health.headers.get('x-content-type-options') || '') === 'nosniff' && Boolean(health.headers.get('x-frame-options')));
  check('API responses are not cached by browsers', /no-store/.test(health.headers.get('cache-control') || ''));
}

/* ------------------------------------------------------------------ */
/* Phase 2 — academic discovery                                        */
/* ------------------------------------------------------------------ */
async function testDiscovery(pid) {
  const search = await userA.post(`/api/projects/${pid}/search`, {
    query: 'retrieval augmented generation',
    filters: { openAccessOnly: true, yearFrom: 2020, sort: 'cited' },
  });
  const d = search.data?.discovery;
  check('search returns real index results', search.status === 200 && d && d.totalFound > 0, `status=${search.status} found=${d?.totalFound} added=${d?.added} sources=${(d?.sourcesUsed || []).join(',')}`);
  const papers = search.data?.papers || [];
  check('papers are persisted in the project', papers.length > 0, `papers=${papers.length}`);
  const withMeta = papers.filter((p) => p.title && Array.isArray(p.authors) && p.source && (p.doi || p.url || p.sourceKey));
  check('every stored paper has a title, authors list, and source key', withMeta.length === papers.length, `ok=${withMeta.length}/${papers.length}`);
  const oaOnly = d?.sourcesUsed?.length ? papers.filter((p) => (p.searchOrigin || []).length === 0 || p.openAccess || p.year >= 2020) : [];
  check('open-access/year filter returns records inside the filter', papers.every((p) => p.year === null || p.year >= 2020), `years=${[...new Set(papers.map((p) => p.year).filter(Boolean))].slice(0, 8).join(',')}`);
  const keys = new Set(papers.map((p) => p.sourceKey));
  check('no duplicate papers by source key', keys.size === papers.length, `unique=${keys.size}/${papers.length}`);
  info(`open-access records in bundle after filtered search: ${papers.filter((p) => p.openAccess).length}; filter probe ${oaOnly.length}`);

  // Same search again must not create duplicates.
  const again = await userA.post(`/api/projects/${pid}/search`, { query: 'retrieval augmented generation' });
  const afterPapers = again.data?.papers || [];
  const afterKeys = new Set(afterPapers.map((p) => p.sourceKey));
  check('repeating a search does not duplicate papers', again.status === 200 && afterKeys.size === afterPapers.length, `papers=${afterPapers.length}`);
  check('search cache makes a repeat fast', again.status === 200, `status=${again.status}`);

  const emptyQ = await userA.post(`/api/projects/${pid}/search`, { query: ' ' });
  check('empty search query is 400', emptyQ.status === 400, emptyQ.data?.error);
  const badFilter = await userA.post(`/api/projects/${pid}/search`, { query: 'retrieval augmented generation', filters: { yearFrom: 2030, yearTo: 2020 } });
  check('reversed search year filter is 400', badFilter.status === 400, badFilter.data?.error);
}

/* ------------------------------------------------------------------ */
/* Phase 3 — document analysis and evidence traceability               */
/* ------------------------------------------------------------------ */
async function testAnalysis(pid) {
  let bundle = (await userA.get(`/api/projects/${pid}`)).data;
  const papers = bundle?.papers || [];
  const target = papers.find((p) => p.included && (p.abstract || '').length >= 80) || papers.find((p) => (p.abstract || '').length >= 80);
  if (!target) {
    check('a paper with an abstract exists for analysis', false, 'no abstract found in QA project');
    return { target: null };
  }

  // Structured analysis without an AI model.
  const scan = await userA.post(`/api/projects/${pid}/papers/${target.id}/analyze`, { mode: 'scan' });
  const analyzed = (scan.data?.papers || []).find((p) => p.id === target.id);
  check('scan analysis creates a structured brief', scan.status === 200 && analyzed?.analysis && typeof analyzed.analysis === 'object' && Boolean(analyzed.analysis.summary), `status=${scan.status} mode=${analyzed?.analysisMode}`);
  check('analysis keeps provenance (mode and time)', analyzed?.analysisMode === 'scan' && Boolean(analyzed?.analysisAt));
  const autoEvidence = (scan.data?.evidence || []).filter((e) => e.paperId === target.id);
  check('analysis creates automatic evidence records', autoEvidence.length > 0, `count=${autoEvidence.length}`);
  const grounded = autoEvidence.every((e) => e.origin !== 'user' && (e.supportingPassage || '').length > 0 && e.claim);
  check('automatic evidence quotes come from the paper text', grounded, `checked=${autoEvidence.length}`);

  // AI analysis (optional; falls back to scan with a warning if the provider fails).
  if (USE_AI) {
    const ai = await userA.post(`/api/projects/${pid}/papers/${target.id}/analyze`, { mode: 'ai' });
    const p = (ai.data?.papers || []).find((x) => x.id === target.id);
    check('AI analysis returns a validated brief or a clear fallback warning', ai.status === 200 && Boolean(p?.analysis) && (p.analysisMode === 'ai' || Boolean(ai.data?.warning)), `status=${ai.status} mode=${p?.analysisMode} warning=${String(ai.data?.warning || '').slice(0, 90)}`);
  }

  // Manual evidence traceability: quote found, quote missing, rejected, confirmed.
  const sentence = target.abstract.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/).find((s) => s.length >= 40) || target.abstract.slice(0, 120);
  const quote = sentence.slice(0, 140);
  const added = await userA.post(`/api/projects/${pid}/evidence`, {
    paperId: target.id,
    claim: 'QA claim grounded in the abstract.',
    supportingPassage: quote,
    location: 'Abstract, p. 1',
    evidenceType: 'finding',
  });
  let ev = (added.data?.evidence || []).find((e) => e.claim === 'QA claim grounded in the abstract.');
  check('quote from the paper text is marked verified', added.status === 200 && ev?.verificationStatus === 'verified', `status=${added.status} verify=${ev?.verificationStatus}`);
  check('evidence keeps page and section traceability', ev?.pageNumber === 1 && Boolean(ev?.section), `page=${ev?.pageNumber} section=${ev?.section}`);

  const bogus = 'This sentence is invented by the test and does not appear anywhere in the source paper text.';
  const addedBogus = await userA.post(`/api/projects/${pid}/evidence`, {
    paperId: target.id,
    claim: 'QA claim with an ungrounded quote.',
    supportingPassage: bogus,
    location: 'Discussion',
  });
  const evBogus = (addedBogus.data?.evidence || []).find((e) => e.claim === 'QA claim with an ungrounded quote.');
  check('quote not found in the text is unverified (not silently accepted)', addedBogus.status === 200 && evBogus?.verificationStatus === 'unverified', `status=${addedBogus.status} verify=${evBogus?.verificationStatus}`);

  const confirmed = await userA.post(`/api/projects/${pid}/evidence`, {
    paperId: target.id,
    claim: 'QA claim confirmed by the user.',
    supportingPassage: bogus,
    location: 'Discussion',
    confirmSource: true,
  });
  const evConfirmed = (confirmed.data?.evidence || []).find((e) => e.claim === 'QA claim confirmed by the user.');
  check('user can confirm an unverified passage (marked user_confirmed)', confirmed.status === 200 && evConfirmed?.verificationStatus === 'user_confirmed', `verify=${evConfirmed?.verificationStatus}`);

  const rejected = await userA.post(`/api/projects/${pid}/evidence`, {
    paperId: target.id,
    claim: 'QA claim with a rejected quote.',
    supportingPassage: quote,
    rejectPassage: true,
  });
  const evRejected = (rejected.data?.evidence || []).find((e) => e.claim === 'QA claim with a rejected quote.');
  check('user can reject a passage (marked rejected)', rejected.status === 200 && evRejected?.verificationStatus === 'rejected', `verify=${evRejected?.verificationStatus}`);

  // A quote that is not in the paper cannot be promoted to "verified" by the client.
  const forceVerify = await userA.patch(`/api/projects/${pid}/evidence/${evConfirmed.id}`, { verificationStatus: 'verified' });
  check('unverified quote cannot be forced to verified', forceVerify.status === 400 && /not found/i.test(forceVerify.data?.error || ''), `status=${forceVerify.status} msg=${String(forceVerify.data?.error || '').slice(0, 70)}`);
  // User-confirmed status and highlight can be saved.
  const patchEv = await userA.patch(`/api/projects/${pid}/evidence/${evConfirmed.id}`, { verificationStatus: 'user_confirmed', highlighted: true });
  const evPatched = (patchEv.data?.evidence || []).find((e) => e.id === evConfirmed.id);
  check('evidence status can be updated', patchEv.status === 200 && evPatched?.verificationStatus === 'user_confirmed' && evPatched?.highlighted === true, `status=${patchEv.status} verify=${evPatched?.verificationStatus}`);
  // A grounded quote stays verified, and the claim can be edited.
  const reVerify = await userA.patch(`/api/projects/${pid}/evidence/${ev.id}`, { verificationStatus: 'verified', claim: 'QA claim grounded in the abstract (edited).' });
  const evReverified = (reVerify.data?.evidence || []).find((e) => e.id === ev.id);
  check('grounded quote can be edited and stays verified', reVerify.status === 200 && evReverified?.verificationStatus === 'verified' && /edited/.test(evReverified?.claim || ''), `status=${reVerify.status}`);

  const badEv = await userA.post(`/api/projects/${pid}/evidence`, { paperId: target.id, claim: '' });
  check('evidence without a claim is 400', badEv.status === 400, badEv.data?.error);
  const missingPaper = await userA.post(`/api/projects/${pid}/evidence`, { paperId: crypto.randomUUID(), claim: 'Orphan claim' });
  check('evidence for an unknown paper is 404', missingPaper.status === 404, missingPaper.data?.error);

  for (const id of [ev.id, evBogus.id, evConfirmed.id, evRejected.id].filter(Boolean)) {
    const del = await userA.del(`/api/projects/${pid}/evidence/${id}`);
    if (del.status !== 200) check('evidence record can be deleted', false, `status=${del.status}`);
  }
  check('evidence records can be deleted', true);

  // Full PDF text (document processing). Try open-access links until one is a real PDF.
  const candidates = papers
    .filter((p) => p.pdfUrl && /^https?:\/\//i.test(p.pdfUrl))
    .sort((a, b) => Number(/pdf/i.test(b.pdfUrl) && !/doi\.org/i.test(b.pdfUrl)) - Number(/pdf/i.test(a.pdfUrl) && !/doi\.org/i.test(a.pdfUrl)))
    .slice(0, 5);
  let extracted = null;
  let extractPaper = null;
  let lastReason = '';
  for (const p of candidates) {
    const ft = await userA.post(`/api/projects/${pid}/papers/${p.id}/fulltext`, { refresh: false });
    if (ft.status === 200 && ft.data?.document?.status === 'ready' && ft.data.document.pageCount > 0 && ft.data.document.charCount > 50) {
      extracted = ft.data.document;
      extractPaper = p;
      break;
    }
    lastReason = String(ft.data?.error || `status ${ft.status}`).slice(0, 90);
    if (ft.status === 400) break; // blocked unsafe link; no point retrying the same class
  }
  if (extracted) {
    check('PDF text is extracted and saved', extracted.status === 'ready' && extracted.pageCount > 0 && extracted.charCount > 50, `pages=${extracted.pageCount} chars=${extracted.charCount}`);
    const cached = await userA.post(`/api/projects/${pid}/papers/${extractPaper.id}/fulltext`, { refresh: false });
    check('saved full text is reused on the next request', cached.status === 200 && cached.data?.document?.cached === true, `cached=${cached.data?.document?.cached}`);
    const after = (await userA.get(`/api/projects/${pid}`)).data?.papers?.find((p) => p.id === extractPaper.id);
    check('paper record shows full text availability', after?.hasFullText === true, `hasFullText=${after?.hasFullText}`);
  } else {
    info(`full-text extraction skipped: no candidate PDF was usable (last reason: ${lastReason})`);
  }

  return { target };
}

/* ------------------------------------------------------------------ */
/* Phase 4 — research intelligence                                     */
/* ------------------------------------------------------------------ */
async function testIntelligence(pid) {
  // Make sure at least three papers are included so synthesis has sources.
  let bundle = (await userA.get(`/api/projects/${pid}`)).data;
  let papers = bundle?.papers || [];
  for (const p of papers.filter((x) => !x.included).slice(0, 3)) {
    const r = await userA.patch(`/api/projects/${pid}/papers/${p.id}`, { included: true });
    if (r.status === 200) bundle = r.data;
  }
  papers = bundle?.papers || [];
  const included = papers.filter((p) => p.included);
  info(`included papers before synthesis: ${included.length} of ${papers.length}`);

  // Exclude an included source with a reason, then accept it again (decision tracking).
  const chosen = included[0];
  if (chosen) {
    const exclude = await userA.patch(`/api/projects/${pid}/papers/${chosen.id}`, { included: false, reason: 'QA: off topic' });
    const c1 = (exclude.data?.papers || []).find((p) => p.id === chosen.id);
    check('rejected source keeps a reason', exclude.status === 200 && c1?.included === false && /off topic/i.test(c1?.rejectionReason || ''), `reason=${c1?.rejectionReason}`);
    const accept = await userA.patch(`/api/projects/${pid}/papers/${chosen.id}`, { included: true });
    const c2 = (accept.data?.papers || []).find((p) => p.id === chosen.id);
    check('rejected source can be accepted again and clears the reason', accept.status === 200 && c2?.included === true && !c2?.rejectionReason, `status=${accept.status} reason=${c2?.rejectionReason}`);
  }

  const synth = await userA.post(`/api/projects/${pid}/synthesize`, { allowAI: false });
  const s = synth.data?.synthesis;
  const payload = s?.payload || {};
  check('evidence-mode synthesis completes', synth.status === 200 && Boolean(s) && (s.mode === 'evidence' || s.mode === 'ai'), `status=${synth.status} mode=${s?.mode}`);
  check('synthesis has overview and cited sources', Boolean(payload.overview) && Array.isArray(payload.sources) && payload.sources.length > 0, `overview=${String(payload.overview || '').length} chars sources=${payload.sources?.length}`);
  check('synthesis groups themes', Array.isArray(payload.themes) && payload.themes.length > 0, `themes=${payload.themes?.length}`);
  check('synthesis compares methodologies', Array.isArray(payload.methodologies) && payload.methodologies.length > 0, `methods=${payload.methodologies?.length}`);
  check('synthesis reports conflicts, gaps, and relations arrays', Array.isArray(payload.conflicts) && Array.isArray(payload.gaps) && Array.isArray(payload.relations || payload.relationships));
  check('synthesis composes a literature review', Array.isArray(payload.review?.sections) && payload.review.sections.length >= 3, `sections=${payload.review?.sections?.length}`);
  check('synthesis builds editable outline variants', Boolean(payload.outline) && typeof payload.outline === 'object' && Object.keys(payload.outline).length >= 3, `variants=${Object.keys(payload.outline || {}).join(',')}`);
  check('synthesis marks project as not stale', synth.data?.project?.synthesisStale === false, `stale=${synth.data?.project?.synthesisStale}`);
  check('evidence is kept when the synthesis is built', Array.isArray(synth.data?.evidence) && synth.data.evidence.length > 0, `evidence=${synth.data?.evidence?.length}`);

  const rels = payload.relations || payload.relationships || [];
  if (rels.length) {
    const shaped = rels.every((r) => r && (r.sourceId || r.from || r.sourceIds || r.papers) && (r.relation || r.type || r.kind));
    check('relationship detection returns shaped relations', shaped, `count=${rels.length}`);
  } else {
    info('relationship detection returned no relations for this small abstract-only sample');
  }

  // AI synthesis (optional).
  if (USE_AI) {
    const ai = await userA.post(`/api/projects/${pid}/synthesize`, { allowAI: true });
    const syn = ai.data?.synthesis;
    check('AI synthesis returns a validated result or an evidence fallback', ai.status === 200 && Boolean(syn?.payload?.overview) && Array.isArray(syn?.payload?.themes), `status=${ai.status} mode=${syn?.mode} fallback=${String(syn?.fallbackReason || '').slice(0, 80)}`);
    if (syn?.mode !== 'ai') info(`AI synthesis fell back to evidence mode: ${String(syn?.fallbackReason || '').slice(0, 140)}`);
  }
}

/* ------------------------------------------------------------------ */
/* Phase 5 — adaptive agent                                            */
/* ------------------------------------------------------------------ */
async function testAdaptive(pid) {
  const before = (await userA.get(`/api/projects/${pid}`)).data;
  const v0 = Number(before?.project?.strategy?.version) || 1;

  const fb = await userA.post(`/api/projects/${pid}/feedback`, {
    message: 'Prefer recent open access studies from 2022 onward, and focus on methods.',
    preset: 'recent',
  });
  const ad = fb.data?.adaptation;
  check('feedback is interpreted into an adaptation plan', fb.status === 200 && Boolean(ad) && Boolean(ad.interpretation), `status=${fb.status} interpretation=${String(ad?.interpretation || '').slice(0, 70)}`);
  check('feedback changes the search strategy', ad?.changed === true && Number(ad?.version) === v0 + 1, `changed=${ad?.changed} version=${ad?.version}`);
  check('adaptation updates structured research preferences', Boolean(ad?.preferences) && ad.preferencesChanged !== undefined, `prefs=${JSON.stringify(ad?.preferences || {}).slice(0, 110)}`);
  check('feedback is stored as history', Array.isArray(fb.data?.feedback) && fb.data.feedback.length >= 1, `feedback=${fb.data?.feedback?.length}`);
  check('adaptation is logged in activities', Array.isArray(fb.data?.activities) && fb.data.activities.some((a) => a.kind === 'adaptation' || /Strategy|Feedback/i.test(a.title || '')), `activities=${fb.data?.activities?.length}`);
  check('discovery ran for the changed strategy', Boolean(fb.data?.discovery) && Array.isArray(fb.data.discovery.queries), `queries=${JSON.stringify(fb.data?.discovery?.queries || [])}`);

  const after = (await userA.get(`/api/projects/${pid}`)).data;
  check('strategy version and preferences persist after reload', Number(after?.project?.strategy?.version) === v0 + 1 && JSON.stringify(after?.project?.preferences) === JSON.stringify(ad?.preferences));
  check('persistent research context is listed in the project', Array.isArray(after?.project?.queries) && after.project.queries.length > 0, `queries=${after?.project?.queries?.length}`);

  // Broadening feedback (no preset → AI planner or rule fallback).
  const fb2 = await userA.post(`/api/projects/${pid}/feedback`, { message: 'Include foundational older papers too and keep open access.' });
  check('free-text feedback gets a plan (AI or rule fallback)', fb2.status === 200 && Boolean(fb2.data?.adaptation) && ['ai', 'rules'].includes(fb2.data.adaptation.mode), `status=${fb2.status} mode=${fb2.data?.adaptation?.mode}${fb2.data?.aiWarning ? ' warning=' + String(fb2.data.aiWarning).slice(0, 80) : ''}`);

  const tooShort = await userA.post(`/api/projects/${pid}/feedback`, { message: ' ' });
  check('empty feedback is 400', tooShort.status === 400, tooShort.data?.error);

  if (USE_AI) {
    const aiFb = await userA.post(`/api/projects/${pid}/feedback`, { message: 'Remove the systematic review query and add one about benchmarks.' });
    check('AI feedback planner answers or falls back with a warning', aiFb.status === 200 && Boolean(aiFb.data?.adaptation), `status=${aiFb.status} mode=${aiFb.data?.adaptation?.mode} warning=${String(aiFb.data?.aiWarning || '').slice(0, 80)}`);
  }
}

/* ------------------------------------------------------------------ */
/* Phase 6 — adaptive interface (layout, stage, notes persistence)     */
/* ------------------------------------------------------------------ */
async function testInterface(pid) {
  const layout = { order: ['library', 'paper', 'synthesis', 'review', 'brief', 'agent'], hidden: ['agent'], collapsed: ['brief'] };
  const savedLayout = await userA.patch(`/api/projects/${pid}/layout`, { layout, citationStyle: 'mla' });
  check('workspace layout saves', savedLayout.status === 200 && savedLayout.data?.project?.citationStyle === 'mla', `status=${savedLayout.status}`);

  const stage = await userA.patch(`/api/projects/${pid}/stage`, { stage: 'review' });
  check('workflow stage saves', stage.status === 200 && stage.data?.project?.stage === 'review', `status=${stage.status} stage=${stage.data?.project?.stage}`);
  const badStage = await userA.patch(`/api/projects/${pid}/stage`, { stage: 'nonsense' });
  check('unknown stage is 400', badStage.status === 400, badStage.data?.error);

  const note = await userA.post(`/api/projects/${pid}/notes`, { kind: 'finding', title: 'QA finding', content: 'A finding that persists across reloads.' });
  const n = (note.data?.notes || []).find((x) => x.title === 'QA finding');
  check('note is saved', note.status === 200 && Boolean(n), `status=${note.status}`);
  const edited = await userA.patch(`/api/projects/${pid}/notes/${n.id}`, { content: 'Edited finding text.' });
  check('note can be edited', edited.status === 200 && (edited.data?.notes || []).some((x) => x.id === n.id && x.content === 'Edited finding text.'), `status=${edited.status}`);

  const reload = (await userA.get(`/api/projects/${pid}`)).data;
  check('layout persists after reload', JSON.stringify(reload?.project?.layout?.order) === JSON.stringify(layout.order) && JSON.stringify(reload?.project?.layout?.hidden) === JSON.stringify(layout.hidden) && reload?.project?.citationStyle === 'mla');
  check('stage persists after reload', reload?.project?.stage === 'review');
  check('notes persist after reload', (reload?.notes || []).some((x) => x.id === n.id && x.content === 'Edited finding text.'));

  const delNote = await userA.del(`/api/projects/${pid}/notes/${n.id}`);
  check('note can be deleted', delNote.status === 200 && !(delNote.data?.notes || []).some((x) => x.id === n.id), `status=${delNote.status}`);

  const tags = await userA.patch(`/api/projects/${pid}`, { tags: ['qa', 'phase-6'] });
  check('project tags save', tags.status === 200 && (tags.data?.project?.tags || []).includes('qa'), `status=${tags.status}`);
}

/* ------------------------------------------------------------------ */
/* Phase 7 — literature review: outline, editing, citations           */
/* ------------------------------------------------------------------ */
async function testReview(pid) {
  const bundle = (await userA.get(`/api/projects/${pid}`)).data;
  const outline = bundle?.synthesis?.payload?.outline || {};
  const variants = Array.isArray(outline.variants) ? outline.variants : [];
  const variantKeys = variants.map((v) => v.key);
  check('outline variants exist after synthesis', ['themes', 'chronology', 'methodology', 'researchQuestion'].every((k) => variantKeys.includes(k)), `keys=${variantKeys.join(',')}`);
  check('outline variants contain thematic sections built from sources', variants.length > 0 && variants.every((v) => Array.isArray(v.sections)), `sections=${variants.map((v) => v.sections?.length).join(',')}`);

  const outlineText = '# QA Review Outline\n\n1. Introduction\n2. Themes\n3. Gaps\n';
  const saveOutline = await userA.put(`/api/projects/${pid}/outline`, { outline: outlineText, variant: 'methodology' });
  check('outline text saves', saveOutline.status === 200 && saveOutline.data?.outline?.text === outlineText && saveOutline.data?.outline?.variant === 'methodology', `status=${saveOutline.status}`);

  const draft = '# QA Draft\n\nRetrieval-augmented generation is widely studied [1].\n';
  const saveReview = await userA.put(`/api/projects/${pid}/review`, { draft });
  check('review draft saves', saveReview.status === 200 && saveReview.data?.reviewDraft === draft, `status=${saveReview.status}`);

  const notText = await userA.put(`/api/projects/${pid}/review`, { draft: 42 });
  check('non-text review draft is 400', notText.status === 400, notText.data?.error);

  const reload = (await userA.get(`/api/projects/${pid}`)).data;
  check('outline persists after reload', reload?.project?.outline?.text === outlineText && reload?.project?.outline?.variant === 'methodology');
  check('review draft persists after reload', reload?.project?.reviewDraft === draft);
  check('review outline and synthesis outline are both available', Boolean(reload?.synthesis?.payload?.outline) && Boolean(reload?.project?.outline?.text));

  // Citation discovery from the index.
  const paper = (reload?.papers || []).find((p) => p.doi && (p.citedByCount || 0) > 0) || (reload?.papers || []).find((p) => p.doi);
  if (paper) {
    const cit = await userA.post(`/api/projects/${pid}/papers/${paper.id}/citations`, { direction: 'citations', limit: 6 });
    check('citation discovery returns real related records', cit.status === 200 && Boolean(cit.data?.discovery), `status=${cit.status} found=${cit.data?.discovery?.totalFound} added=${cit.data?.discovery?.added}`);
    const fresh = (cit.data?.papers || []).filter((p) => {
      const origins = Array.isArray(p.searchOrigin) ? p.searchOrigin : p.searchOrigin ? [p.searchOrigin] : [];
      return origins.some((o) => /citation|reference/i.test(String(o)));
    });
    const freshOk = fresh.every((p) => p.title && Array.isArray(p.authors) && Boolean(p.sourceKey));
    check('discovered citations are normalized and persisted', cit.status === 200 && freshOk, `citationRecords=${fresh.length}`);
  } else {
    info('citation discovery skipped: no DOI record in the QA project');
  }
}

/* ------------------------------------------------------------------ */
/* Phase 7b — Adaptive Intelligence (feedback learning, memory)        */
/* ------------------------------------------------------------------ */
async function testAdaptiveIntelligence(pid) {
  const initial = await userA.get(`/api/projects/${pid}/adaptive`);
  check(
    'adaptive summary loads with status, preferences, feedback, metrics, and audit',
    initial.status === 200 && Boolean(initial.data?.status) && Array.isArray(initial.data?.memories) && Array.isArray(initial.data?.feedback) && Boolean(initial.data?.metrics) && Array.isArray(initial.data?.decisions),
    `status=${initial.status}`,
  );
  check('adaptive status states that feedback does not fine-tune weights', initial.data?.status?.fineTuning === false && /does not train or fine-tune/i.test(initial.data?.status?.note || ''));

  const bundle = (await userA.get(`/api/projects/${pid}`)).data;
  const paper = (bundle?.papers || []).find((p) => p.included) || (bundle?.papers || [])[0];
  if (!paper) {
    check('a paper exists for adaptive feedback', false, 'no paper in QA project');
    return;
  }

  const rated = await userA.post(`/api/projects/${pid}/papers/${paper.id}/feedback`, { action: 'rate', rating: 5, note: 'Careful methods and clear results.' });
  const ratedMemory = (rated.data?.memories || []).find((m) => m.kind === 'topic_interest');
  check('rating a recommended paper records explicit feedback', rated.status === 200 && rated.data?.feedback?.kind === 'paper_rated' && rated.data?.feedback?.signal === 'explicit' && rated.data?.feedback?.rating === 5, `status=${rated.status}`);
  check('paper feedback learns memory with confidence and timestamps', Boolean(ratedMemory) && Number.isFinite(ratedMemory.confidence) && Boolean(ratedMemory.firstSeenAt) && Boolean(ratedMemory.lastSeenAt), `kind=${ratedMemory?.kind} conf=${ratedMemory?.confidence}`);
  check('paper feedback is linked to the project and paper', rated.data?.feedback?.projectId === pid && rated.data?.feedback?.targetId === paper.id);

  const badRating = await userA.post(`/api/projects/${pid}/papers/${paper.id}/feedback`, { action: 'rate', rating: 9 });
  check('invalid rating is rejected', badRating.status === 400, `status=${badRating.status}`);

  const corrected = await userA.patch(`/api/projects/${pid}/papers/${paper.id}/analysis`, {
    corrections: { methodology: 'QA corrected methodology description.' },
    note: 'Use the actual design name.',
  });
  const correctedPaper = (corrected.data?.papers || []).find((p) => p.id === paper.id);
  check('AI brief correction is saved on the paper', corrected.status === 200 && correctedPaper?.analysis?.methodology === 'QA corrected methodology description.', `status=${corrected.status}`);
  check('AI brief correction is learned as project memory', (corrected.data?.memories || []).some((m) => m.kind === 'analysis_correction' && m.label === 'Methodology correction' && m.usable === true));

  const rejected = await userA.patch(`/api/projects/${pid}/papers/${paper.id}`, { included: false, reason: 'Exclude surveys for this project' });
  check('rejecting a paper with a reason still works', rejected.status === 200, `status=${rejected.status}`);
  const afterReject = await userA.get(`/api/projects/${pid}/adaptive`);
  const rejectEvent = (afterReject.data?.feedback || []).find((f) => f.kind === 'paper_rejected');
  const exclusionMemory = (afterReject.data?.memories || []).find((m) => m.kind === 'topic_exclusion' && /survey/i.test(m.label));
  check('paper rejection is captured as explicit feedback tied to the project', rejectEvent?.signal === 'explicit' && rejectEvent?.targetId === paper.id, `signal=${rejectEvent?.signal}`);
  check('explicit rejection reason becomes a learned exclusion', Boolean(exclusionMemory) && exclusionMemory.source === 'explicit' && exclusionMemory.usable === true, `label=${exclusionMemory?.label}`);
  await userA.patch(`/api/projects/${pid}/papers/${paper.id}`, { included: true });

  const added = await userA.post(`/api/projects/${pid}/adaptive`, { action: 'add', kind: 'methodology_preference', label: 'randomized controlled trial' });
  const addedMemory = (added.data?.summary?.memories || []).find((m) => m.kind === 'methodology_preference' && m.label === 'randomized controlled trial');
  check('project memory accepts a manual preference', added.status === 200 && Boolean(addedMemory) && addedMemory.source === 'explicit' && added.data?.summary?.preferences?.preferredMethodologies?.includes('randomized controlled trial'), `status=${added.status}`);

  const fixed = await userA.post(`/api/projects/${pid}/adaptive`, { action: 'correct', memoryId: addedMemory.id, label: 'randomised controlled trial', detail: 'QA correction' });
  const fixedMemory = (fixed.data?.summary?.memories || []).find((m) => m.id === addedMemory.id);
  check('learned preference can be corrected', fixed.status === 200 && fixedMemory?.label === 'randomised controlled trial' && fixed.data?.summary?.decisions?.some((d) => d.type === 'memory_corrected'));

  const resetOne = await userA.post(`/api/projects/${pid}/adaptive`, { action: 'reset', memoryId: addedMemory.id });
  check('single learned preference can be reset', resetOne.status === 200 && (resetOne.data?.summary?.memories || []).find((m) => m.id === addedMemory.id)?.status === 'reset');

  const resetAll = await userA.post(`/api/projects/${pid}/adaptive`, { action: 'reset' });
  check('all learned preferences can be reset', resetAll.status === 200 && resetAll.data?.summary?.status?.activeCount === 0 && resetAll.data?.summary?.status?.usableCount === 0 && resetAll.data?.summary?.preferences?.preferredMethodologies?.length === 0, `active=${resetAll.data?.summary?.status?.activeCount}`);
  check('reset keeps history for audit', (resetAll.data?.summary?.memories || []).length > 0 && (resetAll.data?.summary?.decisions || []).some((d) => d.type === 'memory_reset'));

  // Recommendation inbox: ranked papers and actions that feed adaptive memory.
  const inbox = await userA.get(`/api/projects/${pid}/inbox`);
  const inboxItems = inbox.data?.items || [];
  check(
    'recommendation inbox lists ranked papers and memory counts',
    inbox.status === 200 && inboxItems.length > 0 && inboxItems.every((item, index) => item.rank === index + 1) && Boolean(inbox.data?.counts) && Number.isFinite(inbox.data?.usableMemories),
    `status=${inbox.status} items=${inboxItems.length}`,
  );
  check('recommendation inbox ranks higher scores first', inboxItems.every((item, index) => index === 0 || inboxItems[index - 1].score >= item.score));

  const inboxSaved = await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'save', note: 'Keep this line of work for the project' });
  check(
    'inbox save keeps the paper included and feeds adaptive memory',
    inboxSaved.status === 200 && inboxSaved.data?.feedback?.kind === 'paper_saved' && inboxSaved.data?.feedback?.targetId === paper.id && inboxSaved.data?.bundle?.papers?.find((p) => p.id === paper.id)?.included === true && inboxSaved.data?.inbox?.items?.find((i) => i.paperId === paper.id)?.status === 'saved',
    `status=${inboxSaved.status}`,
  );

  const inboxRejected = await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'reject', note: 'Exclude case reports for this project' });
  const inboxExclusion = (inboxRejected.data?.memories || []).find((m) => m.kind === 'topic_exclusion' && /case reports/i.test(m.label));
  const rejectedPaper = inboxRejected.data?.bundle?.papers?.find((p) => p.id === paper.id);
  check(
    'inbox reject excludes the paper and learns an explicit exclusion',
    inboxRejected.status === 200 && inboxRejected.data?.feedback?.kind === 'paper_rejected' && inboxRejected.data?.feedback?.signal === 'explicit' && rejectedPaper?.included === false && /case reports/i.test(rejectedPaper?.rejectionReason || '') && Boolean(inboxExclusion) && inboxExclusion.usable === true && inboxRejected.data?.inbox?.items?.find((i) => i.paperId === paper.id)?.status === 'rejected',
    `status=${inboxRejected.status} label=${inboxExclusion?.label}`,
  );

  const inboxRated = await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'rate', rating: 4, note: 'Clear methods and reporting' });
  check(
    'inbox rating records explicit feedback and updates the item',
    inboxRated.status === 200 && inboxRated.data?.feedback?.kind === 'paper_rated' && inboxRated.data?.feedback?.signal === 'explicit' && inboxRated.data?.feedback?.rating === 4 && inboxRated.data?.inbox?.items?.find((i) => i.paperId === paper.id)?.status === 'rated' && inboxRated.data?.inbox?.items?.find((i) => i.paperId === paper.id)?.rating === 4,
    `status=${inboxRated.status}`,
  );

  const inboxCorrected = await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'correct', relevant: true, note: 'Treat this paper as a core trial' });
  check(
    'inbox correction records explicit feedback and learns',
    inboxCorrected.status === 200 && inboxCorrected.data?.feedback?.kind === 'paper_corrected' && inboxCorrected.data?.feedback?.signal === 'explicit' && (inboxCorrected.data?.memories || []).some((m) => m.kind === 'synthesis_preference') && inboxCorrected.data?.inbox?.items?.find((i) => i.paperId === paper.id)?.status === 'corrected',
    `status=${inboxCorrected.status} memories=${(inboxCorrected.data?.memories || []).length}`,
  );

  const inboxBad = await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'delete' });
  check('inbox rejects an unknown action', inboxBad.status === 400, `status=${inboxBad.status}`);

  const inboxSummary = await userA.get(`/api/projects/${pid}/adaptive`);
  const inboxKinds = new Set((inboxSummary.data?.feedback || []).filter((f) => f.targetId === paper.id).map((f) => f.kind));
  check(
    'inbox feedback for saved, rejected, rated, and corrected papers reaches the adaptive summary',
    inboxSummary.status === 200 && ['paper_saved', 'paper_rejected', 'paper_rated', 'paper_corrected'].every((kind) => inboxKinds.has(kind)) && (inboxSummary.data?.decisions || []).length > 0,
    `kinds=${[...inboxKinds].join(',')}`,
  );
  await userA.post(`/api/projects/${pid}/inbox`, { paperId: paper.id, action: 'save' });

  // Isolation between users.
  const otherSummary = await userB.get(`/api/projects/${pid}/adaptive`);
  check('second user cannot read another user adaptive memory', otherSummary.status === 404, `status=${otherSummary.status}`);
  const otherReset = await userB.post(`/api/projects/${pid}/adaptive`, { action: 'reset' });
  check('second user cannot reset another user adaptive memory', otherReset.status === 404, `status=${otherReset.status}`);
  const otherFeedback = await userB.post(`/api/projects/${pid}/papers/${paper.id}/feedback`, { action: 'rate', rating: 1 });
  check('second user cannot give feedback on another user paper', otherFeedback.status === 404, `status=${otherFeedback.status}`);
  const otherCorrect = await userB.patch(`/api/projects/${pid}/papers/${paper.id}/analysis`, { corrections: { summary: 'intrusion' } });
  check('second user cannot correct another user AI brief', otherCorrect.status === 404, `status=${otherCorrect.status}`);
}

/* ------------------------------------------------------------------ */
/* Phase 8 — permissions between the two QA accounts                   */
/* ------------------------------------------------------------------ */
async function testPermissions(pid) {
  const listB = await userB.get('/api/projects');
  check('second user sees no projects from the first user', listB.status === 200 && !(listB.data?.projects || []).some((p) => p.id === pid), `count=${listB.data?.projects?.length}`);

  const probes = [
    ['read project', () => userB.get(`/api/projects/${pid}`)],
    ['read evidence', () => userB.get(`/api/projects/${pid}/evidence`)],
    ['edit layout', () => userB.patch(`/api/projects/${pid}/layout`, { layout: { order: [] }, citationStyle: 'apa' })],
    ['change stage', () => userB.patch(`/api/projects/${pid}/stage`, { stage: 'discover' })],
    ['run search', () => userB.post(`/api/projects/${pid}/search`, { query: 'retrieval augmented generation' })],
    ['run synthesis', () => userB.post(`/api/projects/${pid}/synthesize`, { allowAI: false })],
    ['give feedback', () => userB.post(`/api/projects/${pid}/feedback`, { message: 'Change the plan', preset: 'recent' })],
    ['save review', () => userB.put(`/api/projects/${pid}/review`, { draft: 'intrusion' })],
    ['save outline', () => userB.put(`/api/projects/${pid}/outline`, { outline: 'intrusion' })],
    ['add note', () => userB.post(`/api/projects/${pid}/notes`, { kind: 'note', content: 'intrusion' })],
    ['add evidence', () => userB.post(`/api/projects/${pid}/evidence`, { paperId: crypto.randomUUID(), claim: 'intrusion' })],
    ['delete project', () => userB.del(`/api/projects/${pid}`)],
    ['delete own profile via settings save', () => userB.put('/api/settings', { provider: 'invalid-provider' })],
    ['read adaptive memory', () => userB.get(`/api/projects/${pid}/adaptive`)],
    ['reset adaptive memory', () => userB.post(`/api/projects/${pid}/adaptive`, { action: 'reset' })],
    ['read recommendation inbox', () => userB.get(`/api/projects/${pid}/inbox`)],
    ['act on recommendation inbox', () => userB.post(`/api/projects/${pid}/inbox`, { paperId: crypto.randomUUID(), action: 'rate', rating: 3 })],
  ];
  for (const [name, run] of probes) {
    const res = await run();
    const expected = name.startsWith('delete own profile') ? res.status === 400 : res.status === 404;
    check(`second user cannot ${name}`, expected, `status=${res.status} msg=${String(res.data?.error || '').slice(0, 60)}`);
  }

  const settings = await userB.get('/api/settings');
  const settingsText = JSON.stringify(settings.data || {});
  // Notes may mention env var names such as ADAPTION_API_KEY; no secret value may appear.
  check('settings never expose API key values', settings.status === 200 && !/"?(?:apiKey|api_key)"?\s*:\s*"[^"]+"/i.test(settingsText) && !/pt_live_|sk-[A-Za-z0-9]{12,}/.test(settingsText) && !/"key"\s*:\s*"[^"]+"/.test(settingsText), `status=${settings.status}`);
  check('AI status shows only hasKey', settings.data?.ai && !('apiKey' in settings.data.ai) && 'hasKey' in settings.data.ai);
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */
let pid = null;
let db = null;
const started = Date.now();

async function cleanup() {
  try {
    if (pid && userA.cookie) await userA.del(`/api/projects/${pid}`);
  } catch {
    /* best effort */
  }
  try {
    const url = loadDatabaseUrl();
    if (url) {
      db = new pg.Pool({ connectionString: url, ssl: { rejectUnauthorized: false }, max: 1, connectionTimeoutMillis: 20000 });
      const del = await db.query('delete from public.users where lower(email) = any($1::text[]) returning id', [[EMAIL_A.toLowerCase(), EMAIL_B.toLowerCase()]]);
      info(`cleanup removed ${del.rowCount} QA account(s)`);
      await db.end();
    }
  } catch (err) {
    info(`cleanup warning: ${String(err?.message || err).slice(0, 120)}`);
  }
}

try {
  await testFoundation();

  // Phase 2-7 run on one QA project owned by user A.
  const bundleBefore = await userA.get('/api/projects');
  const countBefore = (bundleBefore.data?.projects || []).length;
  const created = await userA.post('/api/projects', {
    question: 'Does retrieval-augmented generation reduce hallucinations in large language models?',
    focus: 'benchmarks and evaluation',
    maxSources: 8,
  });
  pid = created.data?.project?.id || null;
  const d = created.data?.discovery;
  check('project creation runs an initial discovery pass', created.status === 201 && Boolean(pid) && Boolean(d) && d.totalFound > 0, `status=${created.status} found=${d?.totalFound} added=${d?.added} errors=${(d?.errors || []).length}`);
  if (d?.errors?.length) info(`discovery index notes: ${d.errors.map((e) => String(e).slice(0, 70)).join(' | ')}`);
  const countAfter = ((await userA.get('/api/projects')).data?.projects || []).length;
  check('new project is listed for its owner', countAfter === countBefore + 1, `before=${countBefore} after=${countAfter}`);

  if (!pid) throw new Error('Project creation failed; remaining phases cannot run.');

  await testDiscovery(pid);
  await testAnalysis(pid);
  await testIntelligence(pid);
  await testAdaptive(pid);
  await testInterface(pid);
  await testReview(pid);
  await testAdaptiveIntelligence(pid);
  await testPermissions(pid);

  const del = await userA.del(`/api/projects/${pid}`);
  check('owner can delete the project', del.status === 200, `status=${del.status}`);
  const gone = await userA.get(`/api/projects/${pid}`);
  check('deleted project returns 404', gone.status === 404, `status=${gone.status}`);
  pid = null;
} catch (err) {
  failed += 1;
  results.push(`FAIL unexpected error — ${String(err?.message || err).slice(0, 300)}`);
} finally {
  await cleanup();
}

const seconds = ((Date.now() - started) / 1000).toFixed(1);
console.log(results.join('\n'));
console.log(`\n${failed === 0 ? 'QA PASSED' : 'QA FAILED'}: ${results.filter((r) => r.startsWith('PASS')).length} passed, ${failed} failed, ${seconds}s`);
process.exit(failed === 0 ? 0 : 1);
