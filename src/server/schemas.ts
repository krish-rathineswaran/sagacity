import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Structured output schemas (sent to OpenAI-compatible providers)     */
/* ------------------------------------------------------------------ */

export const SYNTHESIS_SCHEMA_NAME = 'sagacity_synthesis';
export const PAPER_ANALYSIS_SCHEMA_NAME = 'sagacity_paper_analysis';
export const FEEDBACK_SCHEMA_NAME = 'sagacity_strategy_plan';
export const RESEARCH_QUESTION_SCHEMA_NAME = 'sagacity_research_questions';

const refsSchema = {
  type: 'array',
  items: { type: 'string' },
};

export const RELATION_TYPES = ['supports', 'contradicts', 'extends', 'replicates', 'challenges', 'related'] as const;

export const SYNTHESIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overview', 'themes', 'methodologies', 'relations', 'conflicts', 'gaps'],
  properties: {
    overview: { type: 'string' },
    themes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'summary', 'sourceIds'],
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          sourceIds: refsSchema,
        },
      },
    },
    methodologies: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'name',
          'method',
          'dataset',
          'sampleSize',
          'variables',
          'approach',
          'strengths',
          'authorLimitations',
          'reviewerConcerns',
          'limitations',
          'sourceIds',
        ],
        properties: {
          name: { type: 'string' },
          method: { type: 'string' },
          dataset: { type: 'string' },
          sampleSize: { type: 'string' },
          variables: { type: 'string' },
          approach: { type: 'string' },
          strengths: { type: 'string' },
          authorLimitations: { type: 'array', items: { type: 'string' } },
          reviewerConcerns: { type: 'array', items: { type: 'string' } },
          limitations: { type: 'string' },
          sourceIds: refsSchema,
        },
      },
    },
    relations: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['from', 'to', 'relation', 'explanation', 'scopeNote', 'evidence'],
        properties: {
          from: { type: 'string' },
          to: { type: 'string' },
          relation: { type: 'string', enum: [...RELATION_TYPES] },
          explanation: { type: 'string' },
          scopeNote: { type: 'string' },
          evidence: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['ref', 'passage'],
              properties: {
                ref: { type: 'string' },
                passage: { type: 'string' },
              },
            },
          },
        },
      },
    },
    conflicts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['topic', 'summary', 'positions'],
        properties: {
          topic: { type: 'string' },
          summary: { type: 'string' },
          positions: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['stance', 'claim', 'sourceIds'],
              properties: {
                stance: { type: 'string', enum: ['supports', 'challenges', 'qualifies', 'mixed'] },
                claim: { type: 'string' },
                sourceIds: refsSchema,
              },
            },
          },
        },
      },
    },
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['gap', 'rationale', 'sourceIds'],
        properties: {
          gap: { type: 'string' },
          rationale: { type: 'string' },
          sourceIds: refsSchema,
        },
      },
    },
  },
};

export const PAPER_ANALYSIS_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'summary',
    'researchQuestion',
    'hypothesis',
    'methodology',
    'dataset',
    'sampleSize',
    'mainFindings',
    'limitations',
    'conclusion',
    'futureDirections',
    'contributions',
    'keywords',
    'claims',
  ],
  properties: {
    summary: { type: 'string' },
    researchQuestion: { type: 'string' },
    hypothesis: { type: 'string' },
    methodology: { type: 'string' },
    dataset: { type: 'string' },
    sampleSize: { type: 'string' },
    mainFindings: { type: 'array', items: { type: 'string' } },
    limitations: { type: 'array', items: { type: 'string' } },
    conclusion: { type: 'string' },
    futureDirections: { type: 'array', items: { type: 'string' } },
    contributions: { type: 'array', items: { type: 'string' } },
    keywords: { type: 'array', items: { type: 'string' } },
    claims: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'claim', 'supportingPassage', 'sourceLocation'],
        properties: {
          field: {
            type: 'string',
            enum: ['research_question', 'hypothesis', 'methodology', 'dataset', 'sample', 'finding', 'limitation', 'conclusion', 'future_research', 'contribution'],
          },
          claim: { type: 'string' },
          supportingPassage: { type: 'string' },
          sourceLocation: { type: 'string' },
        },
      },
    },
  },
};

export const FEEDBACK_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'interpretation',
    'rationale',
    'addQueries',
    'removeQueries',
    'yearFrom',
    'yearTo',
    'openAccessOnly',
    'focus',
    'preferences',
  ],
  properties: {
    interpretation: { type: 'string' },
    rationale: { type: 'string' },
    addQueries: { type: 'array', items: { type: 'string' } },
    removeQueries: { type: 'array', items: { type: 'string' } },
    yearFrom: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    yearTo: { anyOf: [{ type: 'integer' }, { type: 'null' }] },
    openAccessOnly: { anyOf: [{ type: 'boolean' }, { type: 'null' }] },
    focus: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    preferences: {
      type: 'object',
      additionalProperties: false,
      required: ['preferredMethodologies', 'excludedTopics', 'publicationPreference', 'preferredVenues'],
      properties: {
        preferredMethodologies: { type: 'array', items: { type: 'string' } },
        excludedTopics: { type: 'array', items: { type: 'string' } },
        publicationPreference: { type: 'string', enum: ['any', 'peer-reviewed', 'preprints-ok'] },
        preferredVenues: { type: 'array', items: { type: 'string' } },
      },
    },
  },
};

export const RESEARCH_QUESTION_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['questions'],
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['question', 'rationale'],
        properties: {
          question: { type: 'string' },
          rationale: { type: 'string' },
        },
      },
    },
  },
};

export const ResearchQuestionsZod = z.object({
  questions: z.array(z.object({ question: z.string(), rationale: z.string() })).min(1).max(5),
});

/* ------------------------------------------------------------------ */
/* Zod validation (runs in addition to the existing evidence checks)   */
/* ------------------------------------------------------------------ */

const refList = z.array(z.string());

const relationZod = z.object({
  from: z.string(),
  to: z.string(),
  relation: z.enum(['supports', 'contradicts', 'extends', 'replicates', 'challenges', 'related']),
  explanation: z.string(),
  scopeNote: z.string(),
  evidence: z.array(z.object({ ref: z.string(), passage: z.string() })),
});

export const SynthesisResponseZod = z.object({
  overview: z.string(),
  themes: z.array(z.object({ title: z.string(), summary: z.string(), sourceIds: refList })),
  methodologies: z.array(
    z.object({
      name: z.string(),
      method: z.string(),
      dataset: z.string(),
      sampleSize: z.string(),
      variables: z.string(),
      approach: z.string(),
      strengths: z.string(),
      authorLimitations: z.array(z.string()),
      reviewerConcerns: z.array(z.string()),
      limitations: z.string(),
      sourceIds: refList,
    }),
  ),
  relations: z.array(relationZod),
  conflicts: z.array(
    z.object({
      topic: z.string(),
      summary: z.string(),
      positions: z.array(z.object({ stance: z.string(), claim: z.string(), sourceIds: refList })),
    }),
  ),
  gaps: z.array(z.object({ gap: z.string(), rationale: z.string(), sourceIds: refList })),
});

export const PaperAnalysisZod = z.object({
  summary: z.string(),
  researchQuestion: z.string(),
  hypothesis: z.string(),
  methodology: z.string(),
  dataset: z.string(),
  sampleSize: z.string(),
  mainFindings: z.array(z.string()),
  limitations: z.array(z.string()),
  conclusion: z.string(),
  futureDirections: z.array(z.string()),
  contributions: z.array(z.string()),
  keywords: z.array(z.string()),
  claims: z.array(
    z.object({
      field: z.string(),
      claim: z.string(),
      supportingPassage: z.string(),
      sourceLocation: z.string(),
    }),
  ),
});

const yearValue = z.union([z.number(), z.string(), z.null()]);

export const FeedbackPlanZod = z.object({
  interpretation: z.string(),
  rationale: z.string(),
  addQueries: z.array(z.string()),
  removeQueries: z.array(z.string()),
  yearFrom: yearValue,
  yearTo: yearValue,
  openAccessOnly: z.union([z.boolean(), z.null()]),
  focus: z.union([z.string(), z.null()]),
  preferences: z
    .object({
      preferredMethodologies: z.array(z.string()),
      excludedTopics: z.array(z.string()),
      publicationPreference: z.enum(['any', 'peer-reviewed', 'preprints-ok']),
      preferredVenues: z.array(z.string()),
    })
    .optional(),
});

/** Validate a parsed AI object against a Zod schema and return it, or throw. */
export function validateStructuredOutput<T>(raw: unknown, schema: z.ZodType<T>, label: string): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue?.path?.length ? issue.path.join('.') : 'root';
    throw new Error(`${label} did not match the expected schema (${where}: ${issue?.message || 'invalid value'}).`);
  }
  return result.data;
}
