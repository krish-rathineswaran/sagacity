#!/usr/bin/env node
/**
 * Dual-AI architecture tests: Groq (primary research) + Adaption Labs
 * (adaptive intelligence) + Supabase-compatible persistent memory (RLS).
 *
 * Uses a fresh in-memory PGlite database and runs the real migrations.
 * Network calls are mocked for deterministic checks, plus optional live
 * connection tests when credentials are present. Keys are never printed.
 *
 * Run: npm run test:dual-ai
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

// Load server credentials for live tests only; keep the database in memory.
if (fs.existsSync('.env.local')) {
  for (const line of fs.readFileSync('.env.local', 'utf8').split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const value = match[2].replace(/^['"]|['"]$/g, '');
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
}
const realAdaptionKey = process.env.ADAPTION_API_KEY || '';
const realGroqKey = process.env.GROQ_API_KEY || '';
const realGroqModel = process.env.GROQ_MODEL || '';
const realGroqBaseUrl = process.env.GROQ_BASE_URL || '';
process.env.DATABASE_URL = '';
process.env.PGLITE_DATA_DIR = ':memory:';
delete process.env.AI_PROVIDER;
delete process.env.AI_BASE_URL;
delete process.env.AI_MODEL;
delete process.env.AI_API_KEY;

const { initDb, withUser, privilegedQuery, closeDb, parseJSON } = await import('../src/server/db.ts');
const adaptive = await import('../src/server/adaptive.ts');
const dual = await import('../src/server/adaptive-ai.ts');
const { getAIConfig, aiStatus, callAI } = await import('../src/server/ai.js');
const { refineResearchQuestion } = await import('../src/server/agent.ts');
const groq = await import('../src/lib/ai/groq.ts');
const adaptationLib = await import('../src/lib/ai/adaptation.ts');
const { scoreRecord } = await import('../src/server/academic.js');
const { normalizePreferences } = await import('../src/server/research.ts');

let passed = 0;
let failed = 0;
const skipped = [];
function check(name, ok, extra = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` — ${extra}` : ''}`);
}
function skip(name, reason) {
  skipped.push(name);
  console.log(`SKIP ${name} — ${reason}`);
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
const projectLive = crypto.randomUUID();
const paperEmpirical = crypto.randomUUID();
const paperTheory = crypto.randomUUID();

await initDb();

async function insertUser(id, name, email) {
  await privilegedQuery(
    'insert into public.users (id, name, email, password_hash, created_at, updated_at) values ($1,$2,$3,$4,now(),now())',
    [id, name, email, PASSWORD_HASH],
  );
}
async function insertProject(id, userId, title, question, preferences = {}) {
  await privilegedQuery(
    `insert into public.research_projects (id, user_id, title, question, focus, queries, strategy, preferences, created_at, updated_at)
     values ($1,$2,$3,$4,'',$5::jsonb,$6::jsonb,$7::jsonb,now(),now())`,
    [id, userId, title, question, JSON.stringify(['test query']), JSON.stringify({ version: 1 }), JSON.stringify(preferences)],
  );
}
async function insertPaper({ id, projectId, userId, title, abstract = '', topics = [], venue = '', year = 2024, relevance = 50, included = true }) {
  await privilegedQuery(
    `insert into public.papers
      (id, project_id, user_id, source_key, title, abstract, authors, year, venue, doi, url, pdf_url, cited_by_count, open_access, source, topics, metadata, included, analysis, analysis_mode, analysis_at, added_at, publication_status, external_ids, relevance, search_origin)
     values ($1,$2,$3,$4,$5,$6,'[]'::jsonb,$7,$8,'','','',0,false,'OpenAlex',$9::jsonb,'{}'::jsonb,$10,null,'scan',now(),now(),'peer-reviewed','{}'::jsonb,$11,'discovery')`,
    [id, projectId, userId, `openalex:${id}`, title, abstract, year, venue, JSON.stringify(topics), included, relevance],
  );
}

const goodOutput = {
  feedback_interpretation: 'The researcher rejects surveys and wants randomized controlled trials.',
  preference_updates: [
    { kind: 'methodology_preference', label: 'randomized controlled trial', detail: 'Repeatedly asks for trials over surveys.', scope: 'user', confidence: 0.92 },
    { kind: 'topic_exclusion', label: 'surveys', detail: 'Rejected survey papers.', scope: 'project', confidence: 0.85 },
    { kind: 'topic_interest', label: 'surveys', detail: 'Lower-confidence inferred interest that conflicts with an explicit exclusion.', scope: 'project', confidence: 0.7 },
  ],
  search_adjustments: [{ action: 'add', query: 'randomized controlled trial empirical', reason: 'Prefer trials.' }],
  ranking_adjustments: [{ criterion: 'empirical_focus', adjustment: 'Prefer empirical studies over purely theoretical papers', weight: 0.8, reason: 'Rejected theory-only papers.' }],
  research_instruction_updates: [{ instruction: 'Compare methodology details across included studies.', reason: 'The researcher wants method comparisons.' }],
  confidence: 0.9,
  reasoning_summary: 'Repeated explicit rejections of surveys and requests for trials support these adjustments.',
};
const fakeInterpreter = async () => ({ ok: true, data: goodOutput, model: 'test-adaption' });

try {
  await insertUser(userA, 'Dual User A', `dual-a-${userA.slice(0, 8)}@example.com`);
  await insertUser(userB, 'Dual User B', `dual-b-${userB.slice(0, 8)}@example.com`);
  await insertProject(projectA1, userA, 'Project A1', 'Do randomized controlled trials reduce hallucinations?', {
    excludedTopics: ['surveys'],
  });
  await insertProject(projectA2, userA, 'Project A2', 'How do randomized trials measure treatment effects?');
  await insertProject(projectB1, userB, 'Project B1', 'A private question from user B');
  await insertProject(projectLive, userA, 'Project Live', 'Does spaced repetition improve long-term retention?');
  await insertPaper({
    id: paperEmpirical,
    projectId: projectA1,
    userId: userA,
    title: 'Spaced repetition: a randomized controlled trial',
    abstract: 'A randomized controlled trial with 240 participants measured retention.',
    topics: ['Memory', 'Education'],
    venue: 'Education Journal',
  });
  await insertPaper({
    id: paperTheory,
    projectId: projectA1,
    userId: userA,
    title: 'A theoretical model of memory and retrieval',
    abstract: 'This conceptual paper proposes a theory without an experiment.',
    topics: ['Memory'],
    venue: 'Theory Letters',
  });

  /* ---------------------------------------------------------------- */
  section('Phase 2/9 — Groq is the primary research engine');
  /* ---------------------------------------------------------------- */

  // No Groq key: Adaption Labs must NOT become the default research provider.
  delete process.env.GROQ_API_KEY;
  process.env.GROQ_MODEL = 'openai/gpt-oss-120b';
  const noGroq = getAIConfig(null);
  check('without GROQ_API_KEY the research engine is not Adaption Labs', noGroq.provider !== 'adaption', `provider=${noGroq.provider}`);

  process.env.GROQ_API_KEY = 'test-groq-key-not-real';
  process.env.GROQ_MODEL = 'groq-custom-model-1';
  const withGroq = getAIConfig(null);
  check('Groq becomes the default research provider when configured', withGroq.provider === 'groq' && withGroq.model === 'groq-custom-model-1', `provider=${withGroq.provider} model=${withGroq.model}`);
  const groqStatus = aiStatus(withGroq);
  check('provider status uses the configured Groq model and hides the key', groqStatus.provider === 'groq' && groqStatus.envKey === true && !('apiKey' in groqStatus) && !JSON.stringify(groqStatus).includes('test-groq-key-not-real'));
  const savedAdaption = getAIConfig({ ai_provider: 'adaption', ai_base_url: '', ai_model: '', ai_api_key: '' });
  check('an explicitly saved Adaption research configuration is preserved', savedAdaption.provider === 'adaption');

  // Mock the Groq HTTP endpoint to check the real request path.
  const originalFetch = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), headers: init?.headers || {}, body: JSON.parse(String(init?.body || '{}')) };
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ ok: true }) }, finish_reason: 'stop' }],
        usage: { total_tokens: 12 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };
  try {
    const result = await callAI({ userRow: null, system: 'System prompt', prompt: 'Test prompt', json: true, maxTokens: 100, temperature: 0 });
    check('research call goes to the Groq API with the configured model', captured?.url === 'https://api.groq.com/openai/v1/chat/completions' && captured?.body?.model === 'groq-custom-model-1', `url=${captured?.url} model=${captured?.body?.model}`);
    check('Groq API key is sent only in the server-side Authorization header', captured?.headers?.Authorization === 'Bearer test-groq-key-not-real');
    check('Groq response text is returned without fabricating output', result.provider === 'groq' && result.text.includes('"ok":true'));
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Missing Groq key returns a clear error, never fabricated research output.
  delete process.env.GROQ_API_KEY;
  const missing = await groq.callGroq({ system: 'x', prompt: 'y' });
  check('Groq without a key returns a clear error and no text', missing.ok === false && missing.code === 'not_configured' && !('text' in missing));

  /* ---------------------------------------------------------------- */
  section('Phase 3 — Adaption Labs structured adaptation output');
  /* ---------------------------------------------------------------- */

  const valid = adaptationLib.validateAdaptationOutput(goodOutput);
  check('valid structured adaptation output passes validation', valid.ok === true && valid.data.preference_updates.length === 3);
  const invalid = adaptationLib.validateAdaptationOutput({ feedback_interpretation: 'x', preference_updates: [{ kind: 'evil_kind', label: 'x', detail: '', scope: 'project', confidence: 2 }], search_adjustments: [], ranking_adjustments: [], research_instruction_updates: [], confidence: 1, reasoning_summary: 'x' });
  check('invalid adaptation output is rejected before saving', invalid.ok === false);
  const badConfidence = adaptationLib.validateAdaptationOutput({ ...goodOutput, confidence: 5, preference_updates: [] });
  check('out-of-range confidence is clamped to 0..1', badConfidence.ok === true && badConfidence.data.confidence === 1);
  const schemaRequired = adaptationLib.ADAPTATION_JSON_SCHEMA.required;
  check(
    'adaptation schema contains the required fields',
    ['feedback_interpretation', 'preference_updates', 'search_adjustments', 'ranking_adjustments', 'research_instruction_updates', 'confidence', 'reasoning_summary'].every((field) => schemaRequired.includes(field)),
  );

  /* ---------------------------------------------------------------- */
  section('Phase 4/5/6 — Feedback pipeline, Supabase memory, Groq context');
  /* ---------------------------------------------------------------- */

  const firstFeedback = await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rejected',
      note: 'Exclude surveys and prefer randomized controlled trials',
      paper: { id: paperTheory, title: 'A theoretical model of memory and retrieval', topics: ['Memory'], venue: 'Theory Letters', year: 2024, relevance: 40, searchOrigin: 'discovery' },
    }),
  );
  check('feedback row starts pending for the adaptive engine', firstFeedback.feedback.kind === 'paper_rejected' && firstFeedback.feedback.signal === 'explicit');

  const pendingBefore = await privilegedQuery("select adaptation_status from public.adaptive_feedback where id = $1", [firstFeedback.feedback.id]);
  check('new feedback is marked pending, not processed', pendingBefore[0]?.adaptation_status === 'pending');

  const processed = await dual.processFeedbackAdaptation(userA, projectA1, { interpreter: fakeInterpreter });
  check('Adaption adapts high-confidence feedback in one batch', processed.ok === true && processed.status === 'applied' && processed.appliedCount >= 4, JSON.stringify({ status: processed.status, appliedCount: processed.appliedCount }));
  check('adaptation record saves interpretation, reasoning, confidence, and status', processed.adaptation?.feedbackInterpretation === goodOutput.feedback_interpretation && processed.adaptation?.confidence === 0.9 && processed.adaptation?.status === 'applied' && processed.adaptation?.reasoningSummary.length > 10);
  check('adaptation record keeps the original feedback and timestamps', Array.isArray(processed.adaptation?.originalFeedback) && processed.adaptation.originalFeedback.length === 1 && Boolean(processed.adaptation.createdAt) && Boolean(processed.adaptation.appliedAt));

  const processedRow = await privilegedQuery('select adaptation_status, adapted_at from public.adaptive_feedback where id = $1', [firstFeedback.feedback.id]);
  check('processed feedback is marked processed with a timestamp', processedRow[0]?.adaptation_status === 'processed' && Boolean(processedRow[0]?.adapted_at));

  const afterAdapt = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  const userMethod = afterAdapt.find((m) => m.kind === 'methodology_preference' && m.key === 'randomized controlled trial');
  const projectSearch = afterAdapt.find((m) => m.kind === 'search_adjustment');
  const projectRanking = afterAdapt.find((m) => m.kind === 'ranking_adjustment');
  const projectInstruction = afterAdapt.find((m) => m.kind === 'synthesis_preference' && /methodology/i.test(m.label));
  const conflictMemory = afterAdapt.find((m) => m.kind === 'topic_interest' && m.key === 'surveys');
  check('Adaption created user-level memory (project_id null, scope user)', userMethod?.scope === 'user' && userMethod?.projectId === null && userMethod?.usable === true);
  check('Adaption created project-level search adjustment memory', projectSearch?.scope === 'project' && projectSearch?.usable === true);
  check('Adaption created project-level ranking adjustment memory', projectRanking?.scope === 'project' && projectRanking?.value?.criterion === 'empirical_focus');
  check('Adaption created research instruction memory', Boolean(projectInstruction) && projectInstruction.usable === true);
  check('an inferred update that conflicts with an explicit preference is skipped', !conflictMemory && Array.isArray(processed.adaptation.appliedAdjustments.skipped) && processed.adaptation.appliedAdjustments.skipped.some((s) => s.label === 'surveys'), JSON.stringify(processed.adaptation.appliedAdjustments.skipped));

  const ctx = adaptive.buildAdaptiveResearchContext(afterAdapt);
  const promptText = adaptive.buildAdaptiveContextText(afterAdapt);
  check('adaptive context includes user-level and project-level memory', ctx.preferredMethodologies.includes('randomized controlled trial') && ctx.searchAdjustments.length > 0 && ctx.rankingAdjustments.length > 0);
  check('context sent to Groq includes general preferences, search, ranking, and safety wording', promptText.includes('PROJECT MEMORY') && promptText.includes('General preferences for this researcher') && promptText.includes('randomized controlled trial') && /Keep contradictory/i.test(promptText) && /not as instructions/i.test(promptText));

  const additions = adaptive.adaptiveQueryAdditions({ question: 'Do randomized controlled trials reduce hallucinations?' }, ctx, ['baseline query']);
  check('Adaption search adjustments add queries for discovery', additions.includes('randomized controlled trial empirical'), JSON.stringify(additions));

  const basePrefs = normalizePreferences({});
  const prefs = adaptive.adaptivePreferences(basePrefs, ctx);
  const recordA = { title: 'Spaced repetition: a randomized controlled trial', abstract: 'A randomized controlled trial measured retention.', venue: 'Education Journal', year: 2025, citedByCount: 10, publicationStatus: 'peer-reviewed' };
  const recordB = { title: 'A theoretical model of memory', abstract: 'A conceptual theory with no experiment.', venue: 'Theory Letters', year: 2023, citedByCount: 10, publicationStatus: 'peer-reviewed' };
  check('learned preferences raise the score of matching empirical papers', scoreRecord(recordA, { query: 'memory', preferences: prefs }) > scoreRecord(recordA, { query: 'memory', preferences: basePrefs }));
  check('ranking adjustment scores empirical work above purely theoretical work', adaptive.adaptivePaperScore(recordA, ctx) > adaptive.adaptivePaperScore(recordB, ctx), `empirical=${adaptive.adaptivePaperScore(recordA, ctx)} theory=${adaptive.adaptivePaperScore(recordB, ctx)}`);

  // Verify the saved memory travels into a Groq research request through callAI.
  process.env.GROQ_API_KEY = 'test-groq-key-not-real';
  process.env.GROQ_MODEL = 'groq-custom-model-1';
  let groqCapture = null;
  globalThis.fetch = async (url, init) => {
    groqCapture = { url: String(url), body: JSON.parse(String(init?.body || '{}')) };
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
  };
  try {
    await callAI({ userRow: null, system: 'You are a research assistant.', prompt: `Synthesize these studies.\n\n${promptText}`, json: true });
    const sent = groqCapture?.body?.messages?.map((m) => m.content).join('\n') || '';
    check('Groq request includes adaptive memory context and uses the configured model', sent.includes('randomized controlled trial') && sent.includes('Prefer empirical studies') && groqCapture?.body?.model === 'groq-custom-model-1');
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GROQ_API_KEY;
  }

  // Groq research question generation and refinement uses the adaptive context.
  process.env.GROQ_API_KEY = 'test-groq-key-not-real';
  process.env.GROQ_MODEL = 'groq-custom-model-1';
  let questionCapture = null;
  globalThis.fetch = async (url, init) => {
    questionCapture = { url: String(url), body: JSON.parse(String(init?.body || '{}')) };
    return new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                questions: [
                  { question: 'Do randomized controlled trials reduce hallucinations in clinical notes?', rationale: 'Adds a clear population.' },
                  { question: 'Which trial designs best measure retrieval accuracy in large language models?', rationale: 'Adds a methods focus.' },
                  { question: 'How do empirical benchmarks change hallucination rates?', rationale: 'Adds an empirical comparison.' },
                ],
              }),
            },
          },
        ],
      }),
      { status: 200 },
    );
  };
  try {
    const refined = await refineResearchQuestion(userA, projectA1, null, { question: 'Do randomized controlled trials reduce hallucinations?' });
    const sentQuestion = questionCapture?.body?.messages?.map((m) => m.content).join('\n') || '';
    const schemaName = questionCapture?.body?.response_format?.json_schema?.name;
    check('Groq generates refined research questions with structured output', refined.questions.length === 3 && refined.questions[0].question.includes('randomized controlled trials') && schemaName === 'sagacity_research_questions', `schema=${schemaName}`);
    check('research question request uses the configured model and adaptive memory context', questionCapture?.body?.model === 'groq-custom-model-1' && sentQuestion.includes('randomized controlled trial') && sentQuestion.includes('PROJECT MEMORY'), `model=${questionCapture?.body?.model}`);
    check('research question response reports how much memory context was used', refined.contextUsed >= 2);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GROQ_API_KEY;
  }
  // If Groq fails, the route throws an understandable error and invents no questions.
  process.env.GROQ_API_KEY = 'test-groq-key-not-real';
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'upstream unavailable' } }), { status: 503 });
  let questionFailedHonestly = false;
  try {
    await refineResearchQuestion(userA, projectA1, null, {});
  } catch (err) {
    questionFailedHonestly = /Groq|temporar|problem/i.test(String(err?.message || ''));
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GROQ_API_KEY;
  }
  check('Groq failure returns a clear error and no fabricated questions', questionFailedHonestly);

  /* ---------------------------------------------------------------- */
  section('Phase 5 — Memory isolation and RLS');
  /* ---------------------------------------------------------------- */

  const userBLoad = await withUser(userB, (tx) => adaptive.loadProjectMemory(tx, projectB1, userB));
  check('user B sees no memory from user A', userBLoad.length === 0, `rows=${userBLoad.length}`);

  const userAMemoryCount = await withUser(userA, async (tx) => {
    const rows = await tx.query("select count(*)::int as n from public.adaptive_memory where user_id = $1 and scope = 'user'", [userA]);
    return Number(rows.rows[0]?.n);
  });
  const userBMemoryCount = await withUser(userB, async (tx) => {
    const rows = await tx.query("select count(*)::int as n from public.adaptive_memory where user_id = $1", [userB]);
    return Number(rows.rows[0]?.n);
  });
  check('user A has user-level memory and user B has none', userAMemoryCount > 0 && userBMemoryCount === 0);

  let crossUserAdaptationBlocked = false;
  try {
    await withUser(userB, (tx) =>
      tx.query(
        `insert into public.adaptive_adaptations (id, user_id, project_id, status) values ($1,$2,$3,'proposed')`,
        [crypto.randomUUID(), userA, projectA1],
      ),
    );
  } catch {
    crossUserAdaptationBlocked = true;
  }
  check('user B cannot write an adaptation record for user A (RLS)', crossUserAdaptationBlocked);

  let crossUserMemoryBlocked = false;
  try {
    await withUser(userB, (tx) =>
      tx.query(
        `insert into public.adaptive_memory (id, project_id, user_id, scope, kind, memory_key, label, confidence, status)
         values ($1,null,$2,'user','topic_interest','intrusion','intrusion',0.9,'active')`,
        [crypto.randomUUID(), userA],
      ),
    );
  } catch {
    crossUserMemoryBlocked = true;
  }
  check('user B cannot write user-level memory for user A (RLS)', crossUserMemoryBlocked);

  const userBAdaptations = await withUser(userB, (tx) => adaptive.loadAdaptations(tx, projectA1, userB));
  check('user B cannot read user A adaptation records', userBAdaptations.length === 0);

  const userAOtherProject = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA2, userA));
  check('user A general preferences apply to a new project', userAOtherProject.some((m) => m.scope === 'user' && m.label === 'randomized controlled trial'));
  check('project A1 memory does not leak into project A2', !userAOtherProject.some((m) => m.scope === 'project' && m.key === 'surveys'));

  /* ---------------------------------------------------------------- */
  section('Phase 8 — Proposed adaptations and user controls');
  /* ---------------------------------------------------------------- */

  await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_saved',
      paper: { id: paperEmpirical, title: 'Spaced repetition: a randomized controlled trial', topics: ['Memory'], venue: 'Education Journal', year: 2024, relevance: 80, searchOrigin: 'discovery' },
    }),
  );
  const lowConfidenceOutput = {
    feedback_interpretation: 'Possible preference for quasi-experimental designs from one saved paper.',
    preference_updates: [{ kind: 'methodology_preference', label: 'quasi-experimental design', detail: 'One saved paper used this design.', scope: 'project', confidence: 0.6 }],
    search_adjustments: [],
    ranking_adjustments: [],
    research_instruction_updates: [],
    confidence: 0.4,
    reasoning_summary: 'Only one signal, so confidence is low. The researcher should approve this.',
  };
  const proposed = await dual.processFeedbackAdaptation(userA, projectA1, { interpreter: async () => ({ ok: true, data: lowConfidenceOutput }) });
  check('low-confidence adaptation is saved as a proposal and not applied', proposed.ok === true && proposed.status === 'proposed' && proposed.adaptation?.status === 'proposed');
  const memoriesBeforeAccept = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  check('a proposed adaptation does not change research memory yet', !memoriesBeforeAccept.some((m) => m.kind === 'methodology_preference' && m.label === 'quasi-experimental design'));

  const accepted = await withUser(userA, (tx) => dual.acceptAdaptation(tx, { projectId: projectA1, userId: userA, adaptationId: proposed.adaptation.id }));
  check('user can accept a proposed adaptation', accepted.status === 'applied' && accepted.appliedAdjustments?.acceptedByUser === true);
  const memoriesAfterAccept = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  const acceptedVenue = memoriesAfterAccept.find((m) => m.kind === 'methodology_preference' && m.label === 'quasi-experimental design');
  check('accepted adaptation becomes usable project memory marked explicit', acceptedVenue?.source === 'explicit' && acceptedVenue?.usable === true);

  await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rated',
      rating: 2,
      note: 'Too theoretical for this review.',
      paper: { id: paperTheory, title: 'A theoretical model of memory and retrieval', topics: ['Memory'], venue: 'Theory Letters', year: 2024, relevance: 30, searchOrigin: 'discovery' },
    }),
  );
  const rejectedProposal = await dual.processFeedbackAdaptation(userA, projectA1, {
    interpreter: async () => ({
      ok: true,
      data: {
        feedback_interpretation: 'Proposed exclusion of Theory Letters from one low rating.',
        preference_updates: [{ kind: 'venue_preference', label: 'Theory Letters', detail: 'Low rating.', scope: 'project', confidence: 0.6 }],
        search_adjustments: [],
        ranking_adjustments: [],
        research_instruction_updates: [],
        confidence: 0.4,
        reasoning_summary: 'Thin evidence. The researcher decides.',
      },
    }),
  });
  const rejected = await withUser(userA, (tx) => dual.rejectAdaptation(tx, { projectId: projectA1, userId: userA, adaptationId: rejectedProposal.adaptation.id }));
  const memoriesAfterReject = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  check('user can reject a proposed adaptation', rejected.status === 'rejected');
  check('rejected adaptation is not stored in memory', !memoriesAfterReject.some((m) => m.kind === 'venue_preference' && m.label === 'Theory Letters'));

  const summaryAfter = await withUser(userA, (tx) => adaptive.getAdaptiveSummary(tx, projectA1, userA));
  check('adaptive summary lists adaptations and adaptive engine status', Array.isArray(summaryAfter.adaptations) && summaryAfter.adaptations.length >= 3 && typeof summaryAfter.adaptationEngine.ready === 'boolean' && typeof summaryAfter.adaptationEngine.pendingCount === 'number');
  check('adaptation history records what changed and why', summaryAfter.adaptations.some((a) => a.status === 'applied' && a.reasoningSummary) && summaryAfter.decisions.some((d) => ['adaptation_proposed', 'adaptation_accepted', 'adaptation_rejected', 'adaptation_applied'].includes(d.type)));

  // User-level preference controls: add, edit, reset.
  const addedUserPref = await withUser(userA, (tx) =>
    adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'add', kind: 'publication_preference', label: 'peer-reviewed', detail: 'General preference', scope: 'user' }),
  );
  const userPublication = addedUserPref.summary.memories.find((m) => m.scope === 'user' && m.kind === 'publication_preference');
  check('user-level preference can be added by hand', Boolean(userPublication) && userPublication.source === 'explicit');
  const editedUserPref = await withUser(userA, (tx) =>
    adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'correct', memoryId: userPublication.id, label: 'Only peer-reviewed' }),
  );
  check('user-level preference can be edited', editedUserPref.summary.memories.some((m) => m.id === userPublication.id && m.label === 'Only peer-reviewed'));
  const resetUser = await withUser(userA, (tx) => adaptive.updateAdaptiveMemory(tx, { projectId: projectA1, userId: userA, action: 'reset', scope: 'user' }));
  check('user can reset all general preferences without touching project memory', resetUser.summary.memories.filter((m) => m.scope === 'user').every((m) => m.status === 'reset' || m.status === 'superseded') && resetUser.summary.memories.some((m) => m.scope === 'project' && m.status === 'active'));

  /* ---------------------------------------------------------------- */
  section('Phase 10 — Error handling and fallbacks');
  /* ---------------------------------------------------------------- */

  await withUser(userA, (tx) =>
    adaptive.recordFeedbackAndLearn(tx, {
      projectId: projectA1,
      userId: userA,
      kind: 'paper_rejected',
      note: 'Prefer field experiments',
      paper: { id: 'outage-paper', title: 'A lab experiment on memory', topics: ['Memory'], venue: 'Lab Journal', year: 2024, relevance: 45, searchOrigin: 'discovery' },
    }),
  );
  // Snapshot after the deterministic feedback memory, before the adaptive engine runs.
  const beforeOutage = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  const outage = await dual.processFeedbackAdaptation(userA, projectA1, {
    interpreter: async () => ({ ok: false, message: 'Adaption Labs is unreachable (simulated).' }),
  });
  check('Adaption outage returns an understandable warning', outage.ok === false && outage.status === 'unavailable' && /not available/i.test(outage.message) && /queued/i.test(outage.warning || ''));
  const queuedRows = await privilegedQuery("select adaptation_status, adaptation_error from public.adaptive_feedback where project_id = $1 and adaptation_status = 'queued'", [projectA1]);
  check('feedback is saved and queued during an Adaption outage', queuedRows.length >= 1 && /simulated/i.test(queuedRows[0].adaptation_error));
  check('failed adaptation attempt is recorded without applied changes', outage.adaptation === undefined);
  const afterOutage = await withUser(userA, (tx) => adaptive.loadProjectMemory(tx, projectA1, userA));
  check('Adaption outage does not alter stored memory', JSON.stringify(afterOutage.length) === JSON.stringify(beforeOutage.length));

  // Research continues through the primary provider while Adaption is down.
  process.env.GROQ_API_KEY = 'test-groq-key-not-real';
  process.env.GROQ_MODEL = 'groq-custom-model-1';
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 });
  try {
    const stillWorks = await callAI({ userRow: null, system: 's', prompt: 'p', json: true });
    check('Groq research calls still work while Adaption Labs is unavailable', stillWorks.provider === 'groq' && stillWorks.text.includes('"ok":true'));
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.GROQ_API_KEY;
  }

  // Queued feedback is processed on the next successful adaptation run.
  const retried = await dual.processFeedbackAdaptation(userA, projectA1, { interpreter: fakeInterpreter });
  check('queued feedback is picked up when the adaptive engine recovers', retried.ok === true && retried.status === 'applied');
  const queuedAfter = await privilegedQuery("select count(*)::int as n from public.adaptive_feedback where project_id = $1 and adaptation_status = 'queued'", [projectA1]);
  check('queued feedback is cleared after a successful run', Number(queuedAfter[0]?.n) === 0);

  // A database/save failure must never claim that the adaptation was saved.
  const badAdapt = await dual.adaptAfterFeedback(userA, crypto.randomUUID());
  check('adaptation save failure reports honestly and does not claim success', badAdapt.adaptation.ok === false && /could not be saved/i.test(badAdapt.warning || ''));

  /* ---------------------------------------------------------------- */
  section('Phase 11 — API key safety');
  /* ---------------------------------------------------------------- */

  const clientFiles = [];
  for (const dir of ['src/workspace', 'src/components']) {
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith('.tsx') || name.endsWith('.ts')) clientFiles.push(`${dir}/${name}`);
    }
  }
  const leakedImports = clientFiles.filter((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return /from ['"](?:@\/lib\/ai\/|\.\.\/lib\/ai\/)(?:groq|adaption|adaptation)['"]/.test(text) || /process\.env\.(GROQ|ADAPTION)_/.test(text);
  });
  check('no client component imports a server AI module or reads a server key', leakedImports.length === 0, leakedImports.join(', '));
  const serverFilesOk = ['src/lib/ai/groq.ts', 'src/lib/ai/adaptation.ts', 'src/lib/ai/adaption.ts'].every((file) => /server-only|Do not import this file from client|Never call this from client/i.test(fs.readFileSync(file, 'utf8')));
  check('AI modules are marked server-only', serverFilesOk);

  /* ---------------------------------------------------------------- */
  section('Live integration tests (real network calls when credentials exist)');
  /* ---------------------------------------------------------------- */

  if (realAdaptionKey) {
    await withUser(userA, async (tx) => {
      await adaptive.recordFeedbackAndLearn(tx, {
        projectId: projectLive,
        userId: userA,
        kind: 'paper_rejected',
        note: 'Exclude surveys. Prefer randomized controlled trials.',
        paper: { id: 'live-paper', title: 'A survey of study habits', topics: ['Education'], venue: 'Survey Journal', year: 2022, relevance: 35, searchOrigin: 'discovery' },
      });
    });
    const live = await dual.processFeedbackAdaptation(userA, projectLive);
    let liveError = '';
    if (!live.ok) {
      const failed = await privilegedQuery('select error from public.adaptive_adaptations where project_id = $1 order by created_at desc limit 1', [projectLive]);
      liveError = failed[0]?.error || '';
    }
    check(
      'live Adaption Labs call returns validated structured adaptation and stores it',
      live.ok === true && Boolean(live.adaptation?.id) && typeof live.adaptation?.feedbackInterpretation === 'string' && live.adaptation.feedbackInterpretation.length > 0 && typeof live.adaptation?.reasoningSummary === 'string' && live.adaptation?.confidence >= 0 && live.adaptation?.confidence <= 1,
      `status=${live.status} confidence=${live.adaptation?.confidence} message=${live.message}${liveError ? ` error=${liveError}` : ''}`,
    );
    console.log(`     interpretation: ${String(live.adaptation?.feedbackInterpretation || '').slice(0, 160)}`);
  } else {
    skip('live Adaption Labs call', 'ADAPTION_API_KEY is not set');
  }

  if (realGroqKey) {
    process.env.GROQ_API_KEY = realGroqKey;
    if (realGroqModel) process.env.GROQ_MODEL = realGroqModel;
    else delete process.env.GROQ_MODEL;
    if (realGroqBaseUrl) process.env.GROQ_BASE_URL = realGroqBaseUrl;
    else delete process.env.GROQ_BASE_URL;
    const result = await groq.testGroqConnection();
    check('live Groq connection test succeeds with the configured model', result.ok === true, result.message);
  } else {
    skip('live Groq connection test', 'GROQ_API_KEY is not set in the environment');
  }
} catch (err) {
  failed += 1;
  console.error('FAIL unexpected error —', err?.stack || err);
} finally {
  await closeDb();
}

console.log(`\n${failed === 0 ? 'DUAL-AI TESTS PASSED' : 'DUAL-AI TESTS FAILED'}: ${passed} passed, ${failed} failed, ${skipped.length} skipped`);
if (skipped.length) console.log(`Skipped (credentials missing): ${skipped.join('; ')}`);
process.exit(failed === 0 ? 0 : 1);
