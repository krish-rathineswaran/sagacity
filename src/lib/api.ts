import type {
  AiStatus,
  BriefInput,
  CitationStyle,
  DiscoveryResult,
  EvidenceType,
  FullTextDocument,
  NewProjectInput,
  Paper,
  Project,
  ProjectBundle,
  SearchFilters,
  SettingsResponse,
  Stage,
  Synthesis,
  SynthesisSource,
  User,
  VerificationStatus,
  WorkspaceLayout,
} from '../types';

export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown };

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const init: RequestInit = {
    credentials: 'same-origin',
    ...rest,
    headers: {
      Accept: 'application/json',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(headers || {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  };

  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError('Could not reach the server. Check your connection and try again.', 0);
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const errorBody = (data || {}) as { error?: string; details?: unknown };
    const message = errorBody.error || `Something went wrong (HTTP ${res.status}).`;
    if (res.status === 401 && !path.startsWith('/api/auth/')) {
      window.dispatchEvent(new Event('sagacity:unauthorized'));
    }
    throw new ApiError(message, res.status, errorBody.details);
  }

  return data as T;
}

/* Auth */
export const authApi = {
  me: () => api<{ user: User | null; ai: AiStatus | null }>('/api/auth/me'),
  login: (email: string, password: string) =>
    api<{ user: User; ai: AiStatus }>('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (name: string, email: string, password: string) =>
    api<{ user: User; ai: AiStatus }>('/api/auth/register', { method: 'POST', body: { name, email, password } }),
  logout: () => api<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
};

type BundleWithDiscovery = ProjectBundle & { discovery: DiscoveryResult | null };

/* Projects */
export const projectApi = {
  list: () => api<{ projects: Project[] }>('/api/projects'),
  get: (id: string) => api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}`),
  create: (input: NewProjectInput) =>
    api<ProjectBundle & { discovery: DiscoveryResult | null }>('/api/projects', { method: 'POST', body: input }),
  updateBrief: (id: string, input: BriefInput) =>
    api<ProjectBundle & { discovery: DiscoveryResult | null; changed: boolean }>(`/api/projects/${encodeURIComponent(id)}/brief`, {
      method: 'PUT',
      body: input,
    }),
  updateProject: (id: string, input: { archived?: boolean; tags?: string[] }) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}`, { method: 'PATCH', body: input }),
  setStage: (id: string, stage: Stage) =>
    api<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}/stage`, { method: 'PATCH', body: { stage } }),
  saveReview: (id: string, draft: string) =>
    api<{ reviewDraft: string; updatedAt: string }>(`/api/projects/${encodeURIComponent(id)}/review`, { method: 'PUT', body: { draft } }),
  saveOutline: (id: string, outline: string, variant?: string) =>
    api<{ project: Project; outline: Record<string, unknown>; updatedAt: string }>(`/api/projects/${encodeURIComponent(id)}/outline`, {
      method: 'PUT',
      body: { outline, variant },
    }),
  saveLayout: (id: string, layout: WorkspaceLayout, citationStyle?: CitationStyle) =>
    api<{ project: Project }>(`/api/projects/${encodeURIComponent(id)}/layout`, {
      method: 'PATCH',
      body: { layout, citationStyle },
    }),
  remove: (id: string) => api<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  search: (id: string, query: string, filters?: SearchFilters) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/search`, { method: 'POST', body: { query, filters: filters || {} } }),
  setIncluded: (id: string, paperId: string, included: boolean, reason?: string) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/papers/${encodeURIComponent(paperId)}`, {
      method: 'PATCH',
      body: { included, reason: reason || '' },
    }),
  removePaper: (id: string, paperId: string) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/papers/${encodeURIComponent(paperId)}`, { method: 'DELETE' }),
  analyze: (id: string, paperId: string, mode: 'ai' | 'scan') =>
    api<ProjectBundle & { paper: Paper | null; warning: string | null }>(
      `/api/projects/${encodeURIComponent(id)}/papers/${encodeURIComponent(paperId)}/analyze`,
      { method: 'POST', body: { mode } },
    ),
  extractFullText: (id: string, paperId: string, refresh = false) =>
    api<{ document: FullTextDocument; message: string }>(
      `/api/projects/${encodeURIComponent(id)}/papers/${encodeURIComponent(paperId)}/fulltext`,
      { method: 'POST', body: { refresh } },
    ),
  discoverCitations: (id: string, paperId: string, direction: 'citations' | 'references', limit = 12) =>
    api<BundleWithDiscovery>(
      `/api/projects/${encodeURIComponent(id)}/papers/${encodeURIComponent(paperId)}/citations`,
      { method: 'POST', body: { direction, limit } },
    ),
  synthesize: (id: string, allowAI = true) =>
    api<ProjectBundle & { synthesis: Synthesis }>(`/api/projects/${encodeURIComponent(id)}/synthesize`, {
      method: 'POST',
      body: { allowAI },
    }),
  feedback: (id: string, message: string, preset?: string) =>
    api<
      ProjectBundle & {
        discovery: DiscoveryResult;
        adaptation: import('../types').Adaptation;
        aiWarning: string | null;
        adaptiveResult?: import('../types').AdaptiveProcessResult | null;
        adaptationWarning?: string | null;
      }
    >(`/api/projects/${encodeURIComponent(id)}/feedback`, { method: 'POST', body: { message, preset: preset || '' } }),
  refineQuestion: (id: string, input: { question?: string; focus?: string } = {}) =>
    api<{ questions: { question: string; rationale: string }[]; contextUsed: number }>(
      `/api/projects/${encodeURIComponent(id)}/question`,
      { method: 'POST', body: input },
    ),
  /* Notebook: notes, findings, themes */
  addNote: (id: string, input: { kind: 'note' | 'finding' | 'theme'; title?: string; content: string; sourceIds?: string[] }) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/notes`, { method: 'POST', body: input }),
  updateNote: (id: string, noteId: string, input: { title?: string; content?: string }) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, { method: 'PATCH', body: input }),
  removeNote: (id: string, noteId: string) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
  /* Evidence records */
  addEvidence: (
    id: string,
    input: {
      paperId: string;
      claim: string;
      supportingPassage?: string;
      location?: string;
      evidenceType?: EvidenceType | string;
      highlighted?: boolean;
      rejectPassage?: boolean;
      confirmSource?: boolean;
    },
  ) => api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/evidence`, { method: 'POST', body: input }),
  updateEvidence: (
    id: string,
    evidenceId: string,
    input: {
      verificationStatus?: VerificationStatus;
      highlighted?: boolean;
      claim?: string;
      supportingPassage?: string;
      location?: string;
      evidenceType?: EvidenceType | string;
      pageNumber?: number | null;
      section?: string;
    },
  ) => api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/evidence/${encodeURIComponent(evidenceId)}`, { method: 'PATCH', body: input }),
  removeEvidence: (id: string, evidenceId: string) =>
    api<ProjectBundle>(`/api/projects/${encodeURIComponent(id)}/evidence/${encodeURIComponent(evidenceId)}`, { method: 'DELETE' }),
};

/* AI settings */
export const settingsApi = {
  get: () => api<SettingsResponse>('/api/settings'),
  save: (input: { provider: string; baseUrl: string; model: string; apiKey?: string; clearKey?: boolean }) =>
    api<{ ai: AiStatus; user: User; message: string }>('/api/settings', { method: 'PUT', body: input }),
  test: (input: { provider?: string; target?: 'adaptive' | 'research'; baseUrl?: string; model?: string; apiKey?: string; clearKey?: boolean }) =>
    api<{ ok: boolean; message: string; sample?: string; model?: string; latencyMs?: number }>('/api/settings/test', {
      method: 'POST',
      body: input,
    }),
};

/* Adaptive Intelligence */
export const adaptiveApi = {
  summary: (projectId: string) =>
    api<import('../types').AdaptiveSummary>(`/api/projects/${encodeURIComponent(projectId)}/adaptive`),
  update: (
    projectId: string,
    input: {
      action:
        | 'correct'
        | 'reset'
        | 'add'
        | 'deactivate'
        | 'activate'
        | 'accept_adaptation'
        | 'reject_adaptation'
        | 'retry_adaptation';
      memoryId?: string;
      adaptationId?: string;
      kind?: string;
      label?: string;
      detail?: string;
      confidence?: number;
      scope?: 'project' | 'user';
    },
  ) =>
    api<{
      ok: boolean;
      summary: import('../types').AdaptiveSummary;
      feedback?: import('../types').AdaptiveFeedbackEvent | null;
      adaptation?: import('../types').AdaptiveAdaptation | import('../types').AdaptiveProcessResult;
      adaptationWarning?: string | null;
    }>(`/api/projects/${encodeURIComponent(projectId)}/adaptive`, { method: 'POST', body: input }),
  paperFeedback: (
    projectId: string,
    paperId: string,
    input: { action: 'rate' | 'correct' | 'save' | 'reject'; rating?: number | 'up' | 'down'; note?: string; relevant?: boolean },
  ) =>
    api<{
      feedback: import('../types').AdaptiveFeedbackEvent;
      memories: import('../types').AdaptiveMemory[];
      decisions: import('../types').AdaptiveDecision[];
      adaptive: import('../types').AdaptiveSummary;
      adaptation?: import('../types').AdaptiveProcessResult;
      adaptationWarning?: string | null;
    }>(`/api/projects/${encodeURIComponent(projectId)}/papers/${encodeURIComponent(paperId)}/feedback`, {
      method: 'POST',
      body: input,
    }),
  correctAnalysis: (projectId: string, paperId: string, corrections: Record<string, string>, note?: string) =>
    api<ProjectBundle & {
      paper: Paper | null;
      feedback: import('../types').AdaptiveFeedbackEvent[];
      memories: import('../types').AdaptiveMemory[];
      decisions: import('../types').AdaptiveDecision[];
    }>(`/api/projects/${encodeURIComponent(projectId)}/papers/${encodeURIComponent(paperId)}/analysis`, {
      method: 'PATCH',
      body: { corrections, note: note || '' },
    }),
};

/* Recommendation inbox */
export const inboxApi = {
  get: (projectId: string) =>
    api<import('../types').RecommendationInbox>(`/api/projects/${encodeURIComponent(projectId)}/inbox`),
  act: (
    projectId: string,
    input: { paperId: string; action: 'save' | 'reject' | 'rate' | 'correct'; rating?: number | 'up' | 'down'; note?: string; relevant?: boolean },
  ) =>
    api<{
      ok: boolean;
      feedback: import('../types').AdaptiveFeedbackEvent;
      memories: import('../types').AdaptiveMemory[];
      decisions: import('../types').AdaptiveDecision[];
      includedChanged: boolean;
      inbox: import('../types').RecommendationInbox;
      bundle: ProjectBundle;
    }>(`/api/projects/${encodeURIComponent(projectId)}/inbox`, {
      method: 'POST',
      body: input,
    }),
};

export type { SynthesisSource };
