/**
 * Adaption Labs adaptive intelligence engine for Sagacity.
 *
 * Server-only. Adaption Labs interprets meaningful user feedback and proposes
 * structured adaptations (preferences, search adjustments, ranking
 * adjustments, research instructions). It never writes to the database and
 * never performs research generation itself; Sagacity validates every field
 * before it saves or applies an adaptation.
 *
 * Uses the existing Adaption Labs Responses API integration in `./adaption`.
 * The deployment stays on stack/qwen4-35b-a3b-1 (ADAPTION_MODEL).
 */
import { z } from 'zod';
import { callAdaption } from './adaption';

export const ADAPTATION_SCHEMA_NAME = 'sagacity_adaptation';

/** Memory kinds Sagacity can store from an adaptation. */
export const ADAPTATION_MEMORY_KINDS = [
  'methodology_preference',
  'topic_exclusion',
  'topic_interest',
  'venue_preference',
  'publication_preference',
  'synthesis_preference',
  'scope_preference',
  'rejection_pattern',
  'search_adjustment',
  'ranking_adjustment',
] as const;

export type AdaptationMemoryKind = (typeof ADAPTATION_MEMORY_KINDS)[number];

export const RANKING_CRITERIA = ['methodology', 'recency', 'venue', 'publication_type', 'empirical_focus', 'topic', 'other'] as const;

/** JSON Schema sent to the Adaption Labs Responses API (strict structured output). */
export const ADAPTATION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'feedback_interpretation',
    'preference_updates',
    'search_adjustments',
    'ranking_adjustments',
    'research_instruction_updates',
    'confidence',
    'reasoning_summary',
  ],
  properties: {
    feedback_interpretation: { type: 'string' },
    preference_updates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['kind', 'label', 'detail', 'scope', 'confidence'],
        properties: {
          kind: { type: 'string', enum: [...ADAPTATION_MEMORY_KINDS] },
          label: { type: 'string' },
          detail: { type: 'string' },
          scope: { type: 'string', enum: ['project', 'user'] },
          confidence: { type: 'number' },
        },
      },
    },
    search_adjustments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['action', 'query', 'reason'],
        properties: {
          action: { type: 'string', enum: ['add', 'remove', 'refine'] },
          query: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
    ranking_adjustments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['criterion', 'adjustment', 'weight', 'reason'],
        properties: {
          criterion: { type: 'string', enum: [...RANKING_CRITERIA] },
          adjustment: { type: 'string' },
          weight: { type: 'number' },
          reason: { type: 'string' },
        },
      },
    },
    research_instruction_updates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['instruction', 'reason'],
        properties: {
          instruction: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    },
    confidence: { type: 'number' },
    reasoning_summary: { type: 'string' },
  },
};

const cleanString = (max: number) => z.string().transform((value) => value.replace(/\s+/g, ' ').trim().slice(0, max));
const boundedNumber = (min: number, max: number) =>
  z.number().transform((value) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min));

export const AdaptationZod = z.object({
  feedback_interpretation: cleanString(900),
  preference_updates: z
    .array(
      z.object({
        kind: z.enum(ADAPTATION_MEMORY_KINDS),
        label: cleanString(140),
        detail: cleanString(400),
        scope: z.enum(['project', 'user']),
        confidence: boundedNumber(0, 1),
      }),
    )
    .max(12),
  search_adjustments: z
    .array(
      z.object({
        action: z.enum(['add', 'remove', 'refine']),
        query: cleanString(180),
        reason: cleanString(300),
      }),
    )
    .max(8),
  ranking_adjustments: z
    .array(
      z.object({
        criterion: z.enum(RANKING_CRITERIA),
        adjustment: cleanString(240),
        weight: boundedNumber(-1, 1),
        reason: cleanString(300),
      }),
    )
    .max(8),
  research_instruction_updates: z
    .array(
      z.object({
        instruction: cleanString(300),
        reason: cleanString(300),
      }),
    )
    .max(6),
  confidence: boundedNumber(0, 1),
  reasoning_summary: cleanString(1200),
});

export type AdaptationOutput = z.infer<typeof AdaptationZod>;

/** Extra validation and filtering so blank model rows are never saved. */
export function validateAdaptationOutput(raw: unknown): { ok: true; data: AdaptationOutput } | { ok: false; message: string } {
  const parsed = AdaptationZod.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path?.length ? issue.path.join('.') : 'root';
    return { ok: false, message: `The adaptation reply did not match the schema (${where}: ${issue?.message || 'invalid value'}).` };
  }
  const data = parsed.data;
  data.preference_updates = data.preference_updates.filter((item) => item.label.length >= 2);
  data.search_adjustments = data.search_adjustments.filter((item) => item.query.length >= 2);
  data.ranking_adjustments = data.ranking_adjustments.filter((item) => item.adjustment.length >= 2);
  data.research_instruction_updates = data.research_instruction_updates.filter((item) => item.instruction.length >= 6);
  if (!data.feedback_interpretation && !data.preference_updates.length && !data.search_adjustments.length && !data.ranking_adjustments.length && !data.research_instruction_updates.length) {
    return { ok: false, message: 'The adaptation reply had no usable feedback interpretation or adjustments.' };
  }
  return { ok: true, data };
}

export const ADAPTION_ADAPTIVE_SYSTEM = `You are the adaptive intelligence engine for Sagacity, a research platform.
Your only job is to interpret research feedback and propose structured adjustments to how Sagacity searches, ranks, and explains research for one researcher and one project.

Use only the supplied feedback, project context, and existing memory. Do not invent papers, authors, numbers, or findings. Do not write research content, literature reviews, or paper analyses.

Rules:
1. Separate explicit user preferences from inferred patterns. When the researcher stated a preference directly, keep it explicit in the detail. Never propose removing or overriding a preference the researcher set explicitly.
2. Send durable, cross-project preferences (general research interests, methods, publication types) with scope "user". Keep project-specific instructions with scope "project".
3. Only propose changes supported by the supplied feedback. Keep proposals specific and small.
4. search_adjustments change the next discovery queries. ranking_adjustments change paper ordering. Never propose hiding contradictory or high-quality evidence; quality and relevance stay more important than personal preference.
5. research_instruction_updates are short instructions for how research synthesis or paper briefs should be written.
6. confidence is a number from 0 to 1 for the whole adaptation. Use lower confidence when the evidence is thin or one event.
7. Reply with JSON only that matches the supplied schema.`;

export interface AdaptationCallOutcome {
  ok: boolean;
  data?: AdaptationOutput;
  model: string;
  code?: string;
  message?: string;
  usage?: Record<string, unknown>;
}

/**
 * Ask Adaption Labs to interpret one batch of feedback. Validates the reply
 * before returning it. Retries with JSON object mode if the model rejects the
 * strict schema. Never throws and never fabricates an answer.
 */
export async function interpretFeedbackWithAdaption(input: {
  system: string;
  prompt: string;
  maxTokens?: number;
  model?: string;
  apiKey?: string;
  baseUrl?: string;
}): Promise<AdaptationCallOutcome> {
  const base = {
    task: 'adaptive_feedback' as const,
    system: input.system,
    prompt: input.prompt,
    json: true as const,
    // The reasoning stack can spend tokens before its JSON answer; leave room
    // so a valid structured reply is not cut off.
    maxTokens: Math.max(2400, Math.trunc(input.maxTokens || 6000)),
    temperature: 0.1,
    model: input.model,
    apiKey: input.apiKey,
    baseUrl: input.baseUrl,
  };
  const schema = { name: ADAPTATION_SCHEMA_NAME, strict: true, schema: ADAPTATION_JSON_SCHEMA as Record<string, unknown> };

  let result = await callAdaption({ ...base, jsonSchema: schema });

  // A reasoning stack can occasionally use its whole output budget before the
  // JSON answer. Retry once with more room and a brief-reasoning instruction.
  if (!result.ok && result.code === 'truncated') {
    result = await callAdaption({
      ...base,
      maxTokens: Math.max(base.maxTokens * 2, 9000),
      system: `${input.system}\nKeep internal reasoning brief. Return at most 3 preference updates, 2 search adjustments, 2 ranking adjustments, and 2 research instructions.`,
      jsonSchema: schema,
    });
  }

  if (!result.ok && (result.code === 'bad_request' || result.code === 'schema_mismatch')) {
    result = await callAdaption({ ...base, jsonSchema: undefined });
  }
  if (!result.ok) {
    return { ok: false, model: result.model, code: result.code, message: result.message };
  }
  const validated = validateAdaptationOutput(result.data);
  if (!validated.ok) {
    return { ok: false, model: result.model, code: 'schema_mismatch', message: validated.message };
  }
  return { ok: true, model: result.model, data: validated.data, usage: result.usage };
}
