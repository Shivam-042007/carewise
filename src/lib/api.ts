import { supabase } from './supabase';

const API_URL_SET = Boolean(import.meta.env.VITE_API_URL);
const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8080').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

// ── Types (mirror the server) ───────────────────────────────────────────────────────────
export interface Profile {
  dateOfBirth?: string | null;
  sex?: 'female' | 'male' | 'other' | 'prefer_not_to_say' | null;
  heightCm?: number | null;
  weightKg?: number | null;
  bloodGroup?: 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-' | 'unknown' | null;
  allergies: string[];
  conditions: string[];
}

export interface LastDiagnosis {
  label: string;
  notes: string;
  source: 'gemini' | 'user';
  basis?: 'stated_in_document' | 'ai_suggestion';
  reportId?: string;
  updatedAt: number;
}

export interface Me {
  uid: string;
  displayName: string;
  email: string | null;
  profile: Partial<Profile>;
  lastDiagnosis: LastDiagnosis | null;
}

export type SafetyLevel = 'emergency' | 'crisis';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  redFlag?: { level: SafetyLevel } | null;
  reportId?: string | null;
  pending?: boolean;
}

export interface ConversationSummary {
  id: string;
  title: string;
  preview: string;
  createdAt: number;
  updatedAt: number;
}

export interface Finding {
  name: string;
  value: string | null;
  unit: string | null;
  referenceRange: string | null;
  status: 'normal' | 'low' | 'high' | 'abnormal' | 'unknown';
  explanation: string | null;
}
export interface Medicine {
  name: string;
  strength: string | null;
  dosage: string | null;
  frequency: string | null;
  duration: string | null;
  purpose: string | null;
  notes: string | null;
}
export interface Analysis {
  documentType: string;
  title: string;
  summary: string;
  findings: Finding[];
  medicines: Medicine[];
  diagnosis: { label: string | null; basis: 'stated_in_document' | 'ai_suggestion'; rationale: string | null } | null;
  warnings: string[];
  questionsForDoctor: string[];
  urgency: 'routine' | 'soon' | 'urgent';
}
export interface ReportSummary {
  id: string;
  title: string;
  documentType?: string;
  urgency?: Analysis['urgency'];
  diagnosis: Analysis['diagnosis'];
  createdAt: number;
}
export interface ReportDetail {
  id: string;
  createdAt: number;
  note: string;
  analysis: Analysis;
  conversationId: string | null;
}

export type StreamEvent =
  | { event: 'meta'; data: { conversationId: string; userMessageId: string; title?: string } }
  | { event: 'safety'; data: { level: SafetyLevel; title: string; message: string } }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: { messageId: string } }
  | { event: 'error'; data: { message: string } };

// ── Core fetch helpers ──────────────────────────────────────────────────────────────────
async function authHeaders(): Promise<Record<string, string>> {
  // getSession() refreshes the access token automatically when it is about to expire.
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, 'Please sign in.', 'unauthenticated');
  return { Authorization: `Bearer ${token}` };
}

const unreachable = () =>
  new ApiError(
    0,
    import.meta.env.DEV
      ? `Could not reach the Carewise server at ${API_URL}. Is it running? Start it with "npm run dev" inside the server folder.`
      : !API_URL_SET
        ? 'This site is not connected to its API yet: VITE_API_URL is not set. Add it in your hosting settings (Vercel → Environment Variables) and redeploy.'
        : 'Could not reach the Carewise server. It may be waking up (free hosting sleeps when idle); wait a minute and try again.',
    'network',
  );


async function toError(res: Response): Promise<ApiError> {
  let body: { message?: string; error?: string } = {};
  try {
    body = await res.json();
  } catch {
    /* non-JSON error */
  }
  // The server only answers 401 for a missing/expired/invalid token → send the user back to sign in.
  if (res.status === 401 && body.error === 'unauthenticated') void supabase.auth.signOut();
  return new ApiError(res.status, body.message ?? 'Something went wrong. Please try again.', body.error);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      headers: {
        ...(await authHeaders()),
        ...(init.body && !(init.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    });
  } catch (err) {
    if (err instanceof ApiError) throw err;
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw unreachable();
  }
  if (!res.ok) throw await toError(res);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

const json = (body: unknown) => JSON.stringify(body);

export const api = {
  me: () => request<Me>('/api/me'),
  saveProfile: (profile: Profile) => request<{ profile: Profile }>('/api/me/profile', { method: 'PUT', body: json(profile) }),
  saveName: (displayName: string) => request<{ displayName: string }>('/api/me/name', { method: 'PUT', body: json({ displayName }) }),
  saveDiagnosis: (label: string, notes: string) =>
    request<{ lastDiagnosis: LastDiagnosis }>('/api/me/diagnosis', { method: 'PUT', body: json({ label, notes }) }),
  clearDiagnosis: () => request<void>('/api/me/diagnosis', { method: 'DELETE' }),
  deleteAccount: () => request<void>('/api/me', { method: 'DELETE' }),

  listConversations: () => request<{ conversations: ConversationSummary[] }>('/api/conversations').then((r) => r.conversations),
  createConversation: () => request<ConversationSummary>('/api/conversations', { method: 'POST' }),
  getConversation: (id: string) => request<{ id: string; title: string; messages: ChatMessage[] }>(`/api/conversations/${id}`),
  renameConversation: (id: string, title: string) =>
    request<{ id: string; title: string }>(`/api/conversations/${id}`, { method: 'PATCH', body: json({ title }) }),
  deleteConversation: (id: string) => request<void>(`/api/conversations/${id}`, { method: 'DELETE' }),

  listReports: () => request<{ reports: ReportSummary[] }>('/api/reports').then((r) => r.reports),
  getReport: (id: string) => request<ReportDetail>(`/api/reports/${id}`),
  deleteReport: (id: string) => request<void>(`/api/reports/${id}`, { method: 'DELETE' }),
  uploadReport: (file: File, opts: { note?: string; conversationId?: string; language?: string } = {}) => {
    const form = new FormData();
    form.append('image', file);
    if (opts.note) form.append('note', opts.note);
    if (opts.conversationId) form.append('conversationId', opts.conversationId);
    if (opts.language) form.append('language', opts.language);
    return request<{
      report: ReportDetail;
      conversationId: string;
      messages: ChatMessage[];
      lastDiagnosisUpdated: boolean;
    }>('/api/reports', { method: 'POST', body: form });
  },
  /** Images need the auth header, so fetch as a blob and hand back an object URL (caller revokes it). */
  async reportImageUrl(id: string): Promise<string> {
    const res = await fetch(`${API_URL}/api/reports/${id}/image`, { headers: await authHeaders() });
    if (!res.ok) throw await toError(res);
    return URL.createObjectURL(await res.blob());
  },
};

/** Sends a chat message and yields Server-Sent Events as Gemini streams its reply. */
export async function* streamMessage(conversationId: string, text: string, signal?: AbortSignal): AsyncGenerator<StreamEvent> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: { ...(await authHeaders()), 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: json({ text }),
      signal,
    });
  } catch (err) {
    if (err instanceof ApiError || (err instanceof DOMException && err.name === 'AbortError')) throw err;
    throw unreachable();
  }
  if (!res.ok || !res.body) throw await toError(res);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const block = buffer.slice(0, sep);
        buffer = buffer.slice(sep + 2);
        const event = /^event: (.+)$/m.exec(block)?.[1];
        const data = /^data: (.+)$/m.exec(block)?.[1];
        if (event && data) yield { event, data: JSON.parse(data) } as StreamEvent;
      }
    }
  } finally {
    reader.releaseLock();
  }
}
