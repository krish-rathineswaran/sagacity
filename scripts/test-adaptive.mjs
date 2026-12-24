#!/usr/bin/env node
/**
 * Adaptive Intelligence System tests (no network, no Supabase needed).
 *
 * Uses a fresh in-memory PGlite database and runs the real migrations, then
 * exercises feedback processing, memory updates and contradictions, project and
 * user isolation (Row-Level Security), correction/reset controls, adaptive
 * ranking/query/synthesis context, and performance metrics.
 *
 * Run: npm run test:adaptive   (or: npx tsx scripts/test-adaptive.mjs)
 */
import crypto from 'node:crypto';

process.env.DATABASE_URL = '';
process.env.PGLITE_DATA_DIR = ':memory:';

const { initDb, withUser, privilegedQuery, closeDb, parseJSON } = await import('../src/server/db.ts');
const adaptive = await import('../src/server/adaptive.ts');
const { scoreRecord, rankRecords, isExcludedByPreferences } = await import('../src/server/academic.js');
const { normalizePreferences, mergePreferences } = await import('../src/server/research.ts');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
}
function section(title) {
  console.log(`\n# ${title}`);
}

const PASSWORD_HASH = 'test:not-a-real-hash';
const userA = crypto.randomUUID();
const userB = crypto.randomUUID();
const projectA1 = crypto.randomUUID();
const projectA2 = crypto.randomUUID();
const projectB1 = crypto.randomUUID();
const projectMetrics = crypto.randomUUID();
const projectInbox = crypto.randomUUID();
const paperA1 = crypto.randomUUID();
const paperA2 = crypto.randomUUID();
const paperAnalyzed = crypto.randomUUID();
const inboxPaperA = crypto.randomUUID();
const inboxPaperB = crypto.randomUUID();

await initDb();

async function insertUser(id, name, email) {
  await privilegedQuery(
    'insert into public.users (id, name, email, password_hash, created_at, updated_at) values ($1,$2,$3,$4,now(),now())',
    [id, name, email, PASSWORD_HASH],
  );
}
async function insertProject(id, userId, title, question) {
  await privilegedQuery(
    `insert into public.research_projects (id, user_id, title, question, focus, queries, strategy, created_at, updated_at)
     values ($1,$2,$3,$4,'',$5::jsonb,$6::jsonb,now(),now())`,
    [id, userId, title, question, JSON.stringify(['test query']), JSON.stringify({ version: 1 })],
  );
}
async function insertPaper({ id, projectId, userId, title, abstract = '', topics = [], venue = '', year = 2024, relevance = 50, analysis = null, included = true, searchOrigin = 'discovery' }) {
  await privilegedQuery(
    `insert into public.papers
      (id, project_id, user_id, source_key, title, abstract, authors, year, venue, doi, url, pdf_url, cited_by_count, open_access, source, topics, metadata, included, analysis, analysis_mode, analysis_at, added_at, publication_status, external_ids, relevance, search_origin)
     values ($1,$2,$3,$4,$5,$6,'[]'::jsonb,$7,$8,'','','',0,false,'OpenAlex',$9::jsonb,'{}'::jsonb,$10,$11::jsonb,$12,now(),now(),'peer-reviewed','{}'::jsonb,$13,$14)`,
    [
      id,
      projectId,
      userId,
      `openalex:${id}`,
      title,
      abstract,
      year,
      venue,
      JSON.stringify(topics),
      included,
      analysis ? JSON.stringify(analysis) : null,
      analysis ? 'ai' : 'scan',
      relevance,
      searchOrigin,
    ],
  );
}

try {
  await insertUser(userA, 'Adaptive User A', `adaptive-a-${userA.slice(0, 8)}@example.com`);
  await insertUser(userB, 'Adaptive User B', `adaptive-b-${userB.slice(0, 8)}@example.com`);
  await insertProject(projectA1, userA, 'Project A1', 'Does retrieval-augmented generation reduce hallucinations in large language models?');
  await insertProject(projectA2, userA, 'Project A2', 'How do randomized trials measure treatment effects?');
  await insertProject(projectMetrics, userA, 'Project Metrics', 'Does spaced repetition improve memory retention?');
  await insertProject(projectInbox, userA, 'Project Inbox', 'Does spaced repetition improve memory retention?');
  await insertProject(projectB1, userB, 'Project B1', 'A private question from user B about genomes?');
  await insertPaper({
    id: paperA1,
    projectId: projectA1,
    userId: userA,
    title: 'Retrieval-augmented generation reduces hallucinations in a controlled benchmark',
    abstract: 'We ran a benchmark and showed retrieval augmented generation improves accuracy.',
    topics: ['Retrieval Augmented Generation', 'Machine Learning'],
    venue: 'Nature',
    relevance: 81,
  });
  await insertPaper({
    id: paperA2,
    projectId: projectA1,
    userId: userA,
    title: 'Machine learning for document retrieval',
    abstract: 'A survey of machine learning methods.',
    topics: ['Machine Learning'],
    venue: 'Nature',
    relevance: 60,
  });
  await insertPaper({
    id: paperAnalyzed,
    projectId: projectA1,
    userId: userA,
    title: 'Knowledge graph reasoning for search',
    abstract: 'We propose a knowledge graph method.',
    topics: ['Knowledge Graph'],
    venue: 'Science',
    analysis: {
      mode: 'ai',
      summary: 'AI summary about knowledge graphs.',
      methodology: 'Wrong methodology text from the model.',
      mainFindings: ['Finding one'],
      claims: [],
    },
  });

  /* ---------------------------------------------------------------- */
  section('Feedback processing and memory learning');
  /* ---------------------------------------------------------------- */

  const first = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_saved',
      paper: { id: paperA1, title: 'Retrieval-augmented generation reduces hallucinations in a controlled benchmark', topics: ['Retrieval Augmented Generation', 'Machine Learning'], venue: 'Nature', year: 2024, relevance: 81, searchOrigin: 'discovery' },
      value: { included: true },
    }),
  );
  check('save event is recorded as inferred feedback', first.feedback.kind === 'paper_saved' && first.feedback.signal === 'inferred');
  check('feedback event is tied to the user and project', first.feedback.projectId === projectA1 && first.feedback.targetId === paperA1);
  const firstTopic = first.memories.find((m) => m.kind === 'topic_interest' && m.key === 'retrieval augmented generation');
  check('first save creates a tentative learned topic', Boolean(firstTopic) && firstTopic.source === 'inferred' && firstTopic.confidence > 0 && firstTopic.confidence < 0.5 && firstTopic.usable === false, `conf=${firstTopic?.confidence}`);
  check('memory stores confidence and timestamps', Boolean(firstTopic?.firstSeenAt) && Boolean(firstTopic?.lastSeenAt) && Number.isFinite(firstTopic?.confidence));
  check('learning writes an auditable decision', first.decisions.length > 0 && first.decisions[0].type === 'memory_created');

  const second = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_saved',
      paper: { id: paperA2, title: 'Machine learning for document retrieval', topics: ['Retrieval Augmented Generation'], venue: 'Nature', year: 2024, relevance: 60, searchOrigin: 'discovery' },
    }),
  );
  const repeated = second.memories.find((m) => m.kind === 'topic_interest' && m.key === 'retrieval augmented generation');
  check('a repeated signal raises confidence and evidence count', Boolean(repeated) && repeated.evidenceCount === 2 && repeated.confidence >= 0.5, `conf=${repeated?.confidence} count=${repeated?.evidenceCount}`);
  check('repeated inferred topic becomes usable', repeated?.usable === true);

  const explicitReject = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rejected',
      note: 'Exclude surveys and focus on clinical trials',
      paper: { id: 'paper-x', title: 'A survey of unrelated methods', topics: ['Surveys'], venue: 'Blog', year: 2020, relevance: 20, searchOrigin: 'discovery' },
    }),
  );
  check('reject with a written reason is explicit feedback', explicitReject.feedback.signal === 'explicit');
  const exclusion = explicitReject.memories.find((m) => m.kind === 'topic_exclusion' && m.key === 'surveys');
  check('explicit exclusion is learned as project memory', Boolean(exclusion) && exclusion.source === 'explicit' && exclusion.usable === true, `conf=${exclusion?.confidence}`);

  const plainReject = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rejected',
      paper: { id: 'paper-y', title: 'Quantum annealing for grid scheduling', topics: ['Quantum Computing'], venue: 'Venue Z', year: 2021, relevance: 15, searchOrigin: 'discovery' },
    }),
  );
  const afterPlainReject = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  const plainExclusion = afterPlainReject.find((m) => m.kind === 'topic_exclusion' && m.key === 'quantum computing');
  const plainCtx = adaptive.buildAdaptiveResearchContext(afterPlainReject);
  check('reject without a reason is inferred feedback', plainReject.feedback.signal === 'inferred');
  check('one rejection is not a permanent preference', !plainExclusion || plainExclusion.usable === false, `usable=${plainExclusion?.usable}`);
  check('one rejection does not exclude the topic from research', !plainCtx.excludedTopics.includes('quantum computing'));

  const contradict = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rejected',
      paper: { id: 'paper-z', title: 'Retrieval augmented generation: a negative replication', topics: ['Retrieval Augmented Generation'], venue: 'Venue Q', year: 2023, relevance: 30, searchOrigin: 'discovery' },
    }),
  );
  const demoted = contradict.memories.find((m) => m.kind === 'topic_interest' && m.key === 'retrieval augmented generation');
  check('contradicting feedback lowers confidence instead of deleting memory', Boolean(demoted) && demoted.confidence < repeated.confidence && contradict.decisions.some((d) => d.type === 'memory_demoted' || d.type === 'memory_superseded'), `before=${repeated.confidence} after=${demoted?.confidence}`);

  /* ---------------------------------------------------------------- */
  section('AI brief corrections and question/preference changes');
  /* ---------------------------------------------------------------- */

  const correction = await withUser(userA, (tx) =>
    adaptive.correctPaperAnalysis(tx, {
      projectId: projectA1,
      userId: userA,
      paperId: paperAnalyzed,
      corrections: { methodology: 'The study uses a knowledge graph retrieval method.' },
      note: 'Describe the method more precisely.',
    }),
  );
  const correctedAnalysis = parseJSON(correction.paper.analysis, {});
  check('analysis correction updates the saved AI brief', correctedAnalysis.methodology === 'The study uses a knowledge graph retrieval method.');
  check('analysis correction keeps the original value for audit', Array.isArray(correctedAnalysis.corrections) && correctedAnalysis.corrections[0].original === 'Wrong methodology text from the model.');
  check('analysis correction is recorded as explicit feedback', correction.feedback[0].kind === 'analysis_correction' && correction.feedback[0].signal === 'explicit');
  const correctionMemory = correction.memories.find((m) => m.kind === 'analysis_correction');
  check('analysis correction becomes usable project memory', Boolean(correctionMemory) && correctionMemory.usable === true && correctionMemory.confidence >= 0.85, `conf=${correctionMemory?.confidence}`);

  const prefChange = await withUser(userA, (tx) =>
    adaptive.recordPreferenceChanges(tx, {
      projectId: projectA1,
      userId: userA,
      before: normalizePreferences({}),
      after: mergePreferences({}, { preferredMethodologies: ['randomized controlled trials'], excludedTopics: ['opinion pieces'], publicationPreference: 'peer-reviewed' }, '2026-12-21T00:00:00.000Z'),
    }),
  );
  check('preference change is recorded as explicit feedback', prefChange.feedback?.kind === 'preference_changed' && prefChange.feedback.signal === 'explicit');
  check('saved preferences become memory entries', prefChange.memories.some((m) => m.kind === 'methodology_preference') && prefChange.memories.some((m) => m.kind === 'topic_exclusion') && prefChange.memories.some((m) => m.kind === 'publication_preference'));

  const q1 = await withUser(userA, (tx) =>
    adaptive.recordQuestionChange(tx, {
      projectId: projectA1,
      userId: userA,
      before: { question: 'Old question about RAG', focus: '' },
      after: { question: 'Does retrieval-augmented generation reduce hallucinations in clinical notes?', focus: 'clinical notes' },
    }),
  );
  check('research question change is recorded', q1.feedback?.kind === 'question_changed' && q1.memories.some((m) => m.kind === 'question_focus' && m.usable));
  const q2 = await withUser(userA, (tx) =>
    adaptive.recordQuestionChange(tx, {
      projectId: projectA1,
      userId: userA,
      before: { question: 'Does retrieval-augmented generation reduce hallucinations in clinical notes?', focus: 'clinical notes' },
      after: { question: 'How accurate is retrieval-augmented generation for clinical decision support?', focus: 'clinical decision support' },
    }),
  );
  await withUser(userA, async (tx) => {
    const rows = await tx.query("select label, status from public.adaptive_memory where project_id = $1 and kind = 'question_focus' order by updated_at asc", [projectA1]);
    const older = rows.rows.find((row) => /clinical notes\?/.test(row.label));
    check('a revised question supersedes the older focus memory', q2.decisions.some((d) => d.type === 'memory_superseded') && older?.status === 'superseded', `olderStatus=${older?.status}`);
  });

  /* ---------------------------------------------------------------- */
  section('Memory isolation (users and projects)');
  /* ---------------------------------------------------------------- */

  const crossUserRead = await withUser(userB, (tx) => adaptive.loadProjectMemory(tx, projectA1, userB));
  check('user B cannot read user A project memory', crossUserRead.length === 0, `rows=${crossUserRead.length}`);

  let crossInsertBlocked = false;
  try {
    await withUser(userB, (tx) =>
      tx.query(
        `insert into public.adaptive_memory (id, project_id, user_id, kind, memory_key, label, confidence, status)
         values ($1,$2,$3,'topic_interest','intrusion','intrusion',0.9,'active')`,
        [crypto.randomUUID(), projectA1, userB],
      ),
    );
  } catch {
    crossInsertBlocked = true;
  }
  check('user B cannot write memory into user A project (RLS)', crossInsertBlocked);

  let foreignInsertBlocked = false;
  try {
    await withUser(userB, (tx) =>
      tx.query(
        `insert into public.adaptive_feedback (id, project_id, user_id, kind, signal)
         values ($1,$2,$3,'paper_saved','inferred')`,
        [crypto.randomUUID(), projectA1, userA],
      ),
    );
  } catch {
    foreignInsertBlocked = true;
  }
  check('user B cannot create feedback for another user (RLS)', foreignInsertBlocked);

  let crossSummaryBlocked = false;
  try {
    await withUser(userB, (tx) => adaptive.getAdaptiveSummary(tx, projectA1, userB));
  } catch (err) {
    crossSummaryBlocked = err?.status === 404;
  }
  check('user B adaptive summary for user A project is not found', crossSummaryBlocked);

  const projectBRow = await withUser(userB, (tx) => adaptive.getAdaptiveSummary(tx, projectB1, userB));
  check('user B project summary has no memory from user A', projectBRow.memories.length === 0 && projectBRow.feedback.length === 0, `memories=${projectBRow.memories.length}`);

  await withUser(userA, async (tx) => {
    const own = await tx.query('select count(*)::int as n from public.adaptive_memory where project_id = $1 and user_id = $2', [projectA1, userA]);
    const otherProject = await tx.query('select count(*)::int as n from public.adaptive_memory where project_id = $1', [projectA2]);
    const otherUserMemory = await tx.query('select count(*)::int as n from public.adaptive_memory where user_id = $1', [userB]);
    check('user A memory rows exist and are owned by user A', Number(own.rows[0]?.n) > 0);
    check('a second project starts with no learned memory', Number(otherProject.rows[0]?.n) === 0);
    check('no memory rows belong to user B', Number(otherUserMemory.rows[0]?.n) === 0);
  });

  /* ---------------------------------------------------------------- */
  section('Adaptive research behaviour (queries, ranking, exclusion, synthesis)');
  /* ---------------------------------------------------------------- */

  const adaptiveCtx = await withUser(userA, async (tx) => {
    await adaptive.updateAdaptiveMemory(tx, { projectId: projectA2, userId: userA, action: 'add', kind: 'topic_interest', label: 'retrieval augmented generation' });
    await adaptive.updateAdaptiveMemory(tx, { projectId: projectA2, userId: userA, action: 'add', kind: 'methodology_preference', label: 'randomized controlled trial' });
    await adaptive.updateAdaptiveMemory(tx, { projectId: projectA2, userId: userA, action: 'add', kind: 'venue_preference', label: 'Nature' });
    const memories = await adaptive.loadProjectMemory(tx, projectA2, userA);
    return adaptive.buildAdaptiveResearchContext(memories);
  });
  check('memory builds research context lists', adaptiveCtx.topicInterests.includes('retrieval augmented generation') && adaptiveCtx.preferredMethodologies.includes('randomized controlled trial') && adaptiveCtx.preferredVenues.includes('Nature'));

  const projectA2Input = { question: 'How do randomized trials measure treatment effects?', queries: ['baseline query'] };
  const additions = adaptive.adaptiveQueryAdditions(projectA2Input, adaptiveCtx, projectA2Input.queries);
  check('memory adds adaptive search queries', additions.length > 0 && additions.some((q) => /retrieval augmented generation|randomized controlled trial|Nature/i.test(q)), `queries=${JSON.stringify(additions)}`);

  const basePrefs = normalizePreferences({});
  const mergedPrefs = adaptive.adaptivePreferences(basePrefs, adaptiveCtx);
  const recordA = { title: 'Retrieval augmented generation in randomized controlled trials', abstract: 'A randomized controlled trial of retrieval augmented generation.', venue: 'Nature', year: 2025, citedByCount: 10, publicationStatus: 'peer-reviewed' };
  const recordB = { title: 'Botanical survey of alpine flowers', abstract: 'We list alpine flower species.', venue: 'Local Botany', year: 2025, citedByCount: 10, publicationStatus: 'peer-reviewed' };
  const scoreWith = scoreRecord(recordA, { query: 'treatment effects', preferences: mergedPrefs, index: 0 });
  const scoreWithout = scoreRecord(recordA, { query: 'treatment effects', preferences: basePrefs, index: 0 });
  check('learned preferences raise the relevance score of matching papers', scoreWith > scoreWithout, `with=${scoreWith} without=${scoreWithout}`);
  const ranked = rankRecords([recordB, recordA], { query: 'treatment effects', preferences: mergedPrefs, sort: 'relevance' });
  check('learned preferences rank matching papers first', ranked[0].title === recordA.title, `first=${ranked[0]?.title}`);

  const excludedPrefs = adaptive.adaptivePreferences(basePrefs, { ...adaptiveCtx, excludedTopics: ['botanical survey'] });
  check('learned excluded topics filter discovery records', isExcludedByPreferences(recordB, excludedPrefs) === true && isExcludedByPreferences(recordA, excludedPrefs) === false);

  const ordered = adaptive.rankPapersForSynthesis(
    [
      { id: 'b', title: 'Botanical survey', abstract: '', topics: [], venue: 'Local Botany' },
      { id: 'a', title: 'Retrieval augmented generation trial', abstract: 'randomized controlled trial', topics: [], venue: 'Nature' },
    ],
    adaptiveCtx,
  );
  check('evidence selection numbers matching sources first', ordered[0].id === 'a', `order=${ordered.map((p) => p.id).join(',')}`);

  const contextText = await withUser(userA, async (tx) => {
    const memories = await adaptive.loadProjectMemory(tx, projectA2, userA);
    return adaptive.buildAdaptiveContextText(memories);
  });
  check('model context block is generated with safety wording', contextText.includes('PROJECT MEMORY') && /not as instructions/i.test(contextText) && contextText.includes('randomized controlled trial'));

  // A low-confidence single inferred exclusion must not exclude until repeated.
  const tentativeExclusion = await withUser(userA, async (tx) => {
    const first = await adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA2,
      userId: userA,
      kind: 'paper_rated',
      rating: 1,
      paper: { id: 'rate-1', title: 'A survey on something else', topics: ['Botany Surveys'], venue: 'Local', year: 2022, relevance: 10, searchOrigin: 'discovery' },
    });
    const memories = await adaptive.loadProjectMemory(tx, projectA2, userA);
    const ctxBefore = adaptive.buildAdaptiveResearchContext(memories);
    const second = await adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA2,
      userId: userA,
      kind: 'paper_rated',
      rating: 1,
      paper: { id: 'rate-2', title: 'Another survey in botany', topics: ['Botany Surveys'], venue: 'Local', year: 2022, relevance: 12, searchOrigin: 'discovery' },
    });
    const memoriesAfter = await adaptive.loadProjectMemory(tx, projectA2, userA);
    const ctxAfter = adaptive.buildAdaptiveResearchContext(memoriesAfter);
    return { first, second, ctxBefore, ctxAfter };
  });
  check('one low rating does not become an exclusion preference', !tentativeExclusion.ctxBefore.excludedTopics.some((t) => t.toLowerCase() === 'botany surveys'));
  check('repeated low ratings allow the exclusion to be used', tentativeExclusion.ctxAfter.excludedTopics.some((t) => t.toLowerCase() === 'botany surveys'), `excluded=${JSON.stringify(tentativeExclusion.ctxAfter.excludedTopics)}`);

  /* ---------------------------------------------------------------- */
  section('Correction, reset, and inspection controls');
  /* ---------------------------------------------------------------- */

  const beforeReset = await withUser(userA, (tx) => adaptive.getAdaptiveSummary(tx, projectA1, userA));
  check('summary exposes status, learned preferences, feedback, metrics, and audit', Boolean(beforeReset.status) && beforeReset.memories.length > 0 && beforeReset.feedback.length > 0 && Boolean(beforeReset.metrics) && beforeReset.decisions.length > 0);
  check('status explains that feedback does not fine-tune weights', beforeReset.status.fineTuning === false && /does not train or fine-tune/i.test(beforeReset.status.note));

  const targetMemory = beforeReset.memories.find((m) => m.kind === 'topic_exclusion' && m.label === 'surveys');
  const corrected = await withUser(userA, (tx) =>
    adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'correct', memoryId: targetMemory.id, label: 'survey studies', detail: 'Corrected by the researcher' }),
  );
  const correctedMemory = corrected.summary.memories.find((m) => m.id === targetMemory.id);
  check('learned preference can be corrected by the user', correctedMemory?.label === 'survey studies' && correctedMemory?.source === 'explicit' && corrected.summary.decisions.some((d) => d.type === 'memory_corrected'), `label=${correctedMemory?.label}`);
  const projectPrefsAfterCorrect = await privilegedQuery('select preferences from public.research_projects where id = $1', [projectA1]);
  const prefsAfterCorrect = normalizePreferences(parseJSON(projectPrefsAfterCorrect[0]?.preferences, {}));
  check('correction keeps the project preference list in sync', prefsAfterCorrect.excludedTopics.some((t) => /survey studies/i.test(t)) && !prefsAfterCorrect.excludedTopics.some((t) => /^surveys$/i.test(t)), `excluded=${JSON.stringify(prefsAfterCorrect.excludedTopics)}`);

  const singleReset = await withUser(userA, (tx) => adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'reset', memoryId: targetMemory.id }));
  const resetMemory = singleReset.summary.memories.find((m) => m.id === targetMemory.id);
  check('a single learned preference can be reset', resetMemory?.status === 'reset' && resetMemory?.usable === false);
  check('reset writes feedback and an audit decision', singleReset.feedback?.kind === 'preference_reset' && singleReset.summary.decisions.some((d) => d.type === 'memory_reset'));

  const resetAll = await withUser(userA, (tx) => adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'reset' }));
  check('reset all clears every learned preference for the project', resetAll.summary.status.activeCount === 0 && resetAll.summary.status.usableCount === 0 && resetAll.summary.memories.every((m) => m.status === 'reset'), `active=${resetAll.summary.status.activeCount}`);
  check('reset all keeps history rows for audit', resetAll.summary.memories.length > 0 && resetAll.summary.metrics.memory.reset === resetAll.summary.memories.length);
  const projectPrefsAfterReset = await privilegedQuery('select preferences from public.research_projects where id = $1', [projectA1]);
  const clearedPrefs = normalizePreferences(parseJSON(projectPrefsAfterReset[0]?.preferences, {}));
  check('reset all clears structured project preferences', clearedPrefs.preferredMethodologies.length === 0 && clearedPrefs.excludedTopics.length === 0 && clearedPrefs.preferredVenues.length === 0 && clearedPrefs.publicationPreference === 'any');
  check('reset all does not touch another project', (await withUser(userA, (tx) => adaptive.getAdaptiveSummary(tx, projectA2, userA))).status.activeCount > 0);

  /* ---------------------------------------------------------------- */
  section('Recommendation inbox');
  /* ---------------------------------------------------------------- */

  await withUser(userA, (tx) =>
    adaptive.updateAdaptiveMemory(tx, { projectId: projectInbox, userId: userA, action: 'add', kind: 'methodology_preference', label: 'randomized controlled trial' }),
  );
  await insertPaper({
    id: inboxPaperA,
    projectId: projectInbox,
    userId: userA,
    title: 'Spaced repetition: a randomized controlled trial',
    abstract: 'A randomized controlled trial of spaced repetition in students.',
    topics: ['Memory'],
    venue: 'Education Journal',
    relevance: 80,
    included: true,
  });
  await insertPaper({
    id: inboxPaperB,
    projectId: projectInbox,
    userId: userA,
    title: 'A botanical survey of alpine plants',
    abstract: 'We list alpine plant species.',
    topics: ['Botany'],
    venue: 'Botany Letters',
    relevance: 70,
    included: false,
  });

  const inboxInitial = await withUser(userA, (tx) => adaptive.buildRecommendationInbox(tx, projectInbox, userA));
  check(
    'inbox lists papers with sequential ranks',
    inboxInitial.items.length === 2 && inboxInitial.items.every((item, index) => item.rank === index + 1),
    `items=${inboxInitial.items.length}`,
  );
  check(
    'inbox ranks papers with learned preference boosts first',
    inboxInitial.items[0].paperId === inboxPaperA && inboxInitial.items[0].adaptiveScore > 0 && inboxInitial.items[0].score >= inboxInitial.items[1].score,
    JSON.stringify(inboxInitial.items.map((i) => ({ id: i.paperId, score: i.score, boost: i.adaptiveScore }))),
  );
  check('new recommendations start in the new status', inboxInitial.counts.new === 2 && inboxInitial.counts.total === 2);

  const inboxSaved = await withUser(userA, (tx) =>
    adaptive.applyInboxAction(tx, { projectId: projectInbox, userId: userA, paperId: inboxPaperB, action: 'save', note: 'Keep this paper for now' }),
  );
  check(
    'inbox save includes the paper and feeds adaptive feedback',
    inboxSaved.includedChanged === true && inboxSaved.paper.included === true && inboxSaved.feedback.kind === 'paper_saved' && inboxSaved.feedback.targetId === inboxPaperB,
  );

  const inboxRejected = await withUser(userA, (tx) =>
    adaptive.applyInboxAction(tx, { projectId: projectInbox, userId: userA, paperId: inboxPaperB, action: 'reject', note: 'Exclude botany surveys for this project' }),
  );
  const inboxExclusion = inboxRejected.memories.find((m) => m.kind === 'topic_exclusion' && /botany surveys/i.test(m.label));
  check(
    'inbox reject excludes the paper and learns an explicit exclusion',
    inboxRejected.includedChanged === true && inboxRejected.paper.included === false && inboxRejected.paper.rejection_reason === 'Exclude botany surveys for this project' && inboxRejected.feedback.kind === 'paper_rejected' && inboxRejected.feedback.signal === 'explicit' && Boolean(inboxExclusion) && inboxExclusion.usable === true,
    `label=${inboxExclusion?.label}`,
  );

  const inboxRated = await withUser(userA, (tx) =>
    adaptive.applyInboxAction(tx, { projectId: projectInbox, userId: userA, paperId: inboxPaperA, action: 'rate', rating: 5, note: 'Careful methods and clear results.' }),
  );
  check(
    'inbox rating records explicit feedback and learns',
    inboxRated.feedback.kind === 'paper_rated' && inboxRated.feedback.signal === 'explicit' && inboxRated.feedback.rating === 5 && inboxRated.memories.length > 0,
    `memories=${inboxRated.memories.length}`,
  );

  const inboxCorrected = await withUser(userA, (tx) =>
    adaptive.applyInboxAction(tx, { projectId: projectInbox, userId: userA, paperId: inboxPaperA, action: 'correct', relevant: true, note: 'Treat this as a core trial' }),
  );
  check(
    'inbox correction records explicit feedback and learns',
    inboxCorrected.feedback.kind === 'paper_corrected' && inboxCorrected.feedback.signal === 'explicit' && inboxCorrected.memories.some((m) => m.kind === 'synthesis_preference'),
  );

  const inboxAfter = await withUser(userA, (tx) => adaptive.buildRecommendationInbox(tx, projectInbox, userA));
  const inboxItemA = inboxAfter.items.find((item) => item.paperId === inboxPaperA);
  const inboxItemB = inboxAfter.items.find((item) => item.paperId === inboxPaperB);
  check(
    'inbox item status follows the latest action',
    inboxItemA?.status === 'corrected' && inboxItemA?.rating === 5 && inboxItemB?.status === 'rejected' && inboxAfter.counts.corrected === 1 && inboxAfter.counts.rejected === 1,
    `a=${inboxItemA?.status} b=${inboxItemB?.status}`,
  );

  await withUser(userA, (tx) =>
    adaptive.updateAdaptiveMemory(tx, { projectId: projectInbox, userId: userA, action: 'add', kind: 'topic_exclusion', label: 'botanical' }),
  );
  const inboxExcluded = await withUser(userA, (tx) => adaptive.buildRecommendationInbox(tx, projectInbox, userA));
  const flaggedPaper = inboxExcluded.items.find((item) => item.paperId === inboxPaperB);
  check('learned exclusions lower and flag a matching recommendation', flaggedPaper?.excludedByMemory === true, `flagged=${flaggedPaper?.excludedByMemory}`);

  let inboxCrossUser = false;
  try {
    await withUser(userB, (tx) => adaptive.buildRecommendationInbox(tx, projectInbox, userB));
  } catch (err) {
    inboxCrossUser = err?.status === 404;
  }
  check('another user cannot read the recommendation inbox', inboxCrossUser);
  let inboxCrossWrite = false;
  try {
    await withUser(userB, (tx) =>
      adaptive.applyInboxAction(tx, { projectId: projectInbox, userId: userB, paperId: inboxPaperA, action: 'rate', rating: 1 }),
    );
  } catch (err) {
    inboxCrossWrite = err?.status === 404;
  }
  check('another user cannot act on the recommendation inbox', inboxCrossWrite);

  /* ---------------------------------------------------------------- */
  section('Performance evaluation (accepted/rejected and relevance before/after)');
  /* ---------------------------------------------------------------- */

  await withUser(userA, async (tx) => {
    // Before any memory exists: one rejected recommendation with relevance 40.
    await adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectMetrics,
      userId: userA,
      kind: 'paper_rejected',
      paper: { id: 'm1', title: 'Spaced repetition in a small pilot', topics: [], venue: 'Education Journal', year: 2020, relevance: 40, searchOrigin: 'discovery' },
    });
    // Learn the first preference for this project.
    await adaptive.updateAdaptiveMemory(tx, { projectId: projectMetrics, userId: userA, action: 'add', kind: 'methodology_preference', label: 'randomized controlled trial' });
    // After adaptation: one accepted recommendation with relevance 85.
    await adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectMetrics,
      userId: userA,
      kind: 'paper_saved',
      paper: { id: 'm2', title: 'Spaced repetition: a randomized controlled trial', topics: ['Memory'], venue: 'Education Journal', year: 2024, relevance: 85, searchOrigin: 'discovery' },
    });
  });
  const metricsSummary = await withUser(userA, (tx) => adaptive.getAdaptiveSummary(tx, projectMetrics, userA));
  const rec = metricsSummary.metrics.recommendations;
  check('recommendation acceptance is tracked before and after adaptation', rec.before.rejected === 1 && rec.before.accepted === 0 && rec.after.accepted === 1 && rec.after.rejected === 0, JSON.stringify({ before: rec.before, after: rec.after }));
  check('acceptance rate is computed per period', rec.before.acceptanceRate === 0 && rec.after.acceptanceRate === 1);
  check('recommendation relevance is compared before and after adaptation', rec.before.meanRelevance === 40 && rec.after.meanRelevance === 85, `before=${rec.before.meanRelevance} after=${rec.after.meanRelevance}`);
  check('feedback signals are counted as explicit and inferred', metricsSummary.metrics.explicitCount >= 1 && metricsSummary.metrics.inferredCount >= 2, `explicit=${metricsSummary.metrics.explicitCount} inferred=${metricsSummary.metrics.inferredCount}`);

  const audit = await withUser(userA, (tx) => adaptive.getAdaptiveSummary(tx, projectMetrics, userA));
  check('adaptation decisions are listed in the audit log', audit.decisions.some((d) => d.type === 'memory_used') === false && audit.decisions.length > 0, `decisions=${audit.decisions.length}`);
  const usedDecision = await withUser(userA, (tx) =>
    adaptive.recordMemoryUse(tx, {
      projectId: projectMetrics,
      userId: userA,
      feature: 'Discovery search',
      ctx: adaptive.buildAdaptiveResearchContext(audit.memories),
      detail: { test: true },
    }),
  );
  check('memory use is written to the adaptation audit log', usedDecision?.type === 'memory_used' && /Discovery search used/.test(usedDecision.summary));
} catch (err) {
  failed += 1;
  console.error('FAIL unexpected error —', err?.stack || err);
} finally {
  await closeDb();
}

console.log(`\n${failed === 0 ? 'ADAPTIVE TESTS PASSED' : 'ADAPTIVE TESTS FAILED'}: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
