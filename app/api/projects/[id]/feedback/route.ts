import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { HttpError, mapProject, nowISO, withUser } from '@/server/db';
import { requireAuth } from '@/server/auth';
import { discoverProject, getProjectBundle, listPapers, logActivity } from '@/server/agent';
import { callAI, parseAIJson } from '@/server/ai.js';
import {
  FEEDBACK_SYSTEM,
  buildFeedbackPrompt,
  buildQueries,
  ruleAdaptation,
  truncate,
  validateAdaptation,
} from '@/server/evidence.js';
import { FEEDBACK_JSON_SCHEMA, FEEDBACK_SCHEMA_NAME, FeedbackPlanZod, validateStructuredOutput } from '@/server/schemas';
import { remember } from '@/server/memory';
import { buildAdaptiveContextText, loadProjectMemory, recordFeedbackAndLearn, recordPreferenceChanges } from '@/server/adaptive';
import { adaptAfterFeedback } from '@/server/adaptive-ai';
import { derivePreferencesFromMessage, mergePreferences, normalizePreferences } from '@/server/research';
import { consumeAIUse, rateLimitUser, readJson, withExclusive, withRoute } from '@/server/http';
import { PRESET_KEYS, agentErrorText } from '@/server/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withRoute(async () => {
    const user = await requireAuth(req);
    rateLimitUser('feedback', user.id, 30, 10 * 60 * 1000);
    const { id } = await params;
    const body = await readJson(req);
    const message = truncate(
      String(body.message || '')
        .trim()
        .replace(/\s+/g, ' '),
      700,
    );
    if (message.length < 2) throw new HttpError(400, 'Tell the agent what to change.');
    const presetInput = String(body.preset || '');
    const preset = PRESET_KEYS.has(presetInput) ? presetInput : '';

    return withExclusive(`feedback:${user.id}:${id}`, 'agent update', async () => {
    const prep = await withUser(user.id, async (tx) => {
      const rows = await tx.query('select * from public.research_projects where id = $1', [id]);
      if (!rows.rows.length) throw new HttpError(404, 'Project not found.');
      const project = mapProject(rows.rows[0]);
      const included = await listPapers(tx, id, true);
      const memories = await loadProjectMemory(tx, id, user.id);
      return { project, included, adaptiveText: buildAdaptiveContextText(memories) };
    });
    const project = prep.project;

    // 1. Ask the AI planner (or use a quick preset / rule fallback) outside the DB transaction.
    let plan: any;
    let mode = 'rules';
    let aiWarning: string | null = null;
    if (preset) {
      plan = ruleAdaptation(message, project, preset);
    } else {
      consumeAIUse(user.id);
      try {
        const basePrompt = buildFeedbackPrompt(project, prep.included, message) as string;
        const prompt = prep.adaptiveText
          ? `${basePrompt}\n\n${prep.adaptiveText}\nUse the learned project preferences above when you build the next plan. Do not include them again unless the feedback changes them.`
          : basePrompt;
        const result: any = await callAI({
          userRow: user,
          system: FEEDBACK_SYSTEM,
          prompt,
          json: true,
          maxTokens: 1100,
          temperature: 0.2,
          schemaName: FEEDBACK_SCHEMA_NAME,
          schema: FEEDBACK_JSON_SCHEMA as any,
          task: 'feedback_planning',
        });
        const parsed = parseAIJson(result.text);
        const validated = validateStructuredOutput(parsed, FeedbackPlanZod, 'The strategy plan');
        plan = validateAdaptation(validated, project, message);
        mode = 'ai';
      } catch (err) {
        aiWarning = agentErrorText(err, 'The AI planner did not answer.');
        plan = ruleAdaptation(message, project);
        plan.rationale = `${plan.rationale} (AI planner fallback: ${aiWarning})`;
        mode = 'rules';
      }
    }

    // 2. Apply the plan to the search strategy.
    const oldQueries: string[] = Array.isArray(project.queries) ? project.queries : [];
    let queries: string[] = oldQueries.filter((q) => !plan.removeQueries.some((r: string) => r.toLowerCase() === q.toLowerCase()));
    for (const q of plan.addQueries || []) {
      if (!queries.some((x) => x.toLowerCase() === q.toLowerCase())) queries.push(q);
    }
    queries = queries.slice(0, 6);
    if (!queries.length) queries = buildQueries(project.question, plan.focus !== null ? plan.focus : project.focus).slice(0, 3);

    let yearFrom = plan.yearFrom !== null ? plan.yearFrom : project.yearFrom;
    let yearTo = plan.yearTo !== null ? plan.yearTo : project.yearTo;
    if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) {
      if (plan.yearTo !== null) yearFrom = null;
      else yearTo = null;
    }
    const openAccessOnly = plan.openAccessOnly !== null ? plan.openAccessOnly : project.openAccessOnly;
    const focus = plan.focus !== null ? String(plan.focus || '').trim() : project.focus;

    const normalizeQ = (q: string) => q.toLowerCase().trim();
    const oldSet = new Set(oldQueries.map(normalizeQ));
    const newSet = new Set(queries.map(normalizeQ));
    const queriesAdded = queries.filter((q) => !oldSet.has(normalizeQ(q)));
    const queriesRemoved = oldQueries.filter((q) => !newSet.has(normalizeQ(q)));
    const scopeChanged = yearFrom !== project.yearFrom || yearTo !== project.yearTo || openAccessOnly !== project.openAccessOnly;
    const focusChanged = focus !== project.focus;
    const now = nowISO();
    // Turn feedback into structured research preferences (contextual memory,
    // not model training).
    const prefsBefore = normalizePreferences(project.preferences);
    const nextPreferences = mergePreferences(prefsBefore, derivePreferencesFromMessage(message, plan.preferences), now);
    const stripTime = (p: any) => JSON.stringify({ ...p, updatedAt: undefined });
    const preferencesChanged = stripTime(prefsBefore) !== stripTime(nextPreferences);
    const changed = queriesAdded.length > 0 || queriesRemoved.length > 0 || scopeChanged || focusChanged || preferencesChanged;
    const version = changed ? (Number(project.strategy?.version) || 1) + 1 : Number(project.strategy?.version) || 1;
    const adaptation = {
      interpretation: plan.interpretation,
      rationale: plan.rationale,
      mode,
      preset: preset || null,
      version,
      queriesAdded,
      queriesRemoved,
      queries,
      yearFrom,
      yearTo,
      openAccessOnly,
      focus,
      changed,
      preferencesChanged,
      preferences: nextPreferences,
      changedAt: now,
    };
    const strategy = {
      ...(project.strategy || { version: 1 }),
      version,
      lastAdaptation: adaptation,
      history: changed
        ? [...(Array.isArray(project.strategy?.history) ? project.strategy.history : []), adaptation].slice(-8)
        : Array.isArray(project.strategy?.history)
          ? project.strategy.history
          : [],
    };
    const changes = {
      mode,
      preset: preset || null,
      version,
      queriesAdded,
      queriesRemoved,
      yearFrom,
      yearTo,
      openAccessOnly,
      focus,
      preferences: nextPreferences,
      preferencesChanged,
      changed,
    };
    const scopeSummary = `Years ${yearFrom ?? 'any'}–${yearTo ?? 'present'}${openAccessOnly ? ', open access only' : ''}`;

    // 3. Persist the plan, feedback row, activity, and memory under RLS.
    await withUser(user.id, async (tx) => {
      const updated = await tx.query(
        `update public.research_projects
         set queries = $1::jsonb, year_from = $2, year_to = $3, open_access_only = $4, focus = $5, strategy = $6::jsonb,
             synthesis_stale = case when $7::boolean then true else synthesis_stale end, updated_at = $8,
             preferences = $10::jsonb
         where id = $9
         returning id`,
        [
          JSON.stringify(queries),
          yearFrom,
          yearTo,
          openAccessOnly,
          focus,
          JSON.stringify(strategy),
          changed,
          now,
          id,
          JSON.stringify(nextPreferences),
        ],
      );
      if (!updated.rows.length) throw new HttpError(404, 'Project not found.');

      await tx.query(
        'insert into public.user_feedback (id, project_id, user_id, message, interpretation, changes, created_at) values ($1,$2,$3,$4,$5,$6::jsonb,$7)',
        [crypto.randomUUID(), id, user.id, message, plan.interpretation, JSON.stringify(changes), now],
      );

      await logActivity(
        tx,
        id,
        user.id,
        'adaptation',
        changed ? `Plan updated: ${plan.interpretation}` : 'Feedback reviewed: no plan change',
        `Feedback: “${truncate(message, 160)}”${queriesAdded.length ? ` Added queries: ${queriesAdded.join(', ')}` : ''}${
          queriesRemoved.length ? ` Removed queries: ${queriesRemoved.join(', ')}` : ''
        }. ${scopeSummary}${focus ? `. Focus: ${focus}` : ''}`,
        { ...changes, interpretation: plan.interpretation, rationale: plan.rationale },
      );

      await remember(
        tx,
        id,
        user.id,
        'feedback',
        `Feedback: ${truncate(message, 80)}`,
        `Interpretation: ${plan.interpretation}\nRationale: ${plan.rationale}\nChanges: ${scopeSummary}${focus ? `, focus: ${focus}` : ''}`,
        changes,
      );

      // Adaptive memory: record the feedback message itself for the adaptive
      // engine, then learn every new preference with a confidence score.
      await recordFeedbackAndLearn(tx, {
        projectId: id,
        userId: user.id,
        kind: 'agent_feedback',
        signal: 'explicit',
        targetType: 'project',
        note: message,
        value: {
          interpretation: plan.interpretation,
          changed,
          queriesAdded,
          queriesRemoved,
          preferencesChanged,
        },
      });
      await recordPreferenceChanges(tx, {
        projectId: id,
        userId: user.id,
        before: prefsBefore,
        after: nextPreferences,
      });
    });

    // Adaption Labs interprets the feedback message and any preference changes.
    const { adaptation: adaptiveResult, warning: adaptationWarning } = await adaptAfterFeedback(user.id, id);

    // 4. Run a new discovery pass when the plan changed.
    let discovery: any;
    if (changed) {
      const queue: string[] = [];
      for (const q of [...queriesAdded, ...(scopeChanged || focusChanged ? queries.slice(0, 1) : [])]) {
        if (queries.includes(q) && !queue.some((x) => x.toLowerCase() === q.toLowerCase())) queue.push(q);
      }
      if (!queue.length) queue.push(...queries.slice(0, 2));
      try {
        discovery = await discoverProject(user.id, id, { queries: queue.slice(0, 3), limitPerQuery: 6 });
      } catch (err) {
        discovery = {
          added: 0,
          includedAdded: 0,
          candidatesAdded: 0,
          totalFound: 0,
          queries: queue,
          sourcesUsed: [],
          errors: [agentErrorText(err, 'Discovery failed.')],
        };
      }
    } else {
      discovery = { added: 0, includedAdded: 0, candidatesAdded: 0, totalFound: 0, queries: [], sourcesUsed: [], errors: [], noChange: true };
    }

    const bundle = await getProjectBundle(user.id, id);
    return { ...bundle, adaptation, discovery, aiWarning, adaptiveResult, adaptationWarning };
    });
  });
}
