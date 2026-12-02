import { GoogleGenAI } from '@google/genai';
import { config } from './config.js';
import { HttpError } from './lib/http.js';
import { analysisSchema, parseJsonLoose, type ReportAnalysis } from './schemas.js';
import { REPORT_SYSTEM, reportUserPrompt, type LastDiagnosis } from './prompts.js';
import type { Profile } from './schemas.js';

const ai = new GoogleGenAI({ apiKey: config.GEMINI_API_KEY });

export interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

function toStep(turn: HistoryTurn) {
  const content = [{ type: 'text' as const, text: turn.text }];
  return turn.role === 'user'
    ? { type: 'user_input' as const, content }
    : { type: 'model_output' as const, content };
}

function mapError(err: unknown): HttpError {
  const status = (err as { status?: number })?.status;
  if (status === 429) return new HttpError(503, 'The assistant is busy right now. Please try again in a moment.', 'ai_busy');
  if (status === 400 || status === 403) {
    console.error('[gemini] request rejected:', (err as Error).message);
    return new HttpError(502, 'The assistant could not process that request.', 'ai_rejected');
  }
  console.error('[gemini] error:', err);
  return new HttpError(502, 'The assistant is unavailable right now. Please try again.', 'ai_unavailable');
}

/**
 * Streams a chat reply token-by-token.
 * Stateless (`store: false`): conversation history lives in Firestore, and we do not
 * ask Google to retain health conversations as stored interactions.
 */
export async function* streamChat(opts: { system: string; history: HistoryTurn[]; signal?: AbortSignal }): AsyncGenerator<string> {
  try {
    const stream = await ai.interactions.create({
      model: config.GEMINI_MODEL,
      system_instruction: opts.system,
      input: opts.history.map(toStep),
      store: false,
      stream: true,
      generation_config: { thinking_level: config.GEMINI_CHAT_THINKING, max_output_tokens: 8192 },
    });
    for await (const event of stream) {
      if (opts.signal?.aborted) return;
      if (event.event_type === 'step.delta' && event.delta.type === 'text') {
        yield event.delta.text;
      } else if (event.event_type === 'error') {
        throw new Error('Gemini stream error');
      }
    }
  } catch (err) {
    throw mapError(err);
  }
}

/** Reads a photo of a report/prescription and returns structured, validated analysis. */
export async function analyzeMedicalImage(opts: {
  image: { buffer: Buffer; mimeType: string };
  profile: Partial<Profile> | undefined;
  last: LastDiagnosis | null | undefined;
  note: string;
  language: string;
}): Promise<ReportAnalysis> {
  let text: string;
  try {
    const interaction = await ai.interactions.create({
      model: config.GEMINI_MODEL,
      system_instruction: REPORT_SYSTEM,
      store: false,
      input: [
        {
          type: 'user_input',
          content: [
            { type: 'text', text: reportUserPrompt(opts.profile, opts.last, opts.note, opts.language) },
            { type: 'image', data: opts.image.buffer.toString('base64'), mime_type: opts.image.mimeType },
          ],
        },
      ],
      generation_config: { thinking_level: config.GEMINI_REPORT_THINKING, max_output_tokens: 8192 },
    });
    text = interaction.output_text ?? '';
  } catch (err) {
    throw mapError(err);
  }

  try {
    return analysisSchema.parse(parseJsonLoose(text));
  } catch (err) {
    console.error('[gemini] could not parse report analysis:', (err as Error).message, text.slice(0, 300));
    throw new HttpError(502, 'We could not read that document reliably. Please try a clearer, well-lit photo.', 'analysis_parse_failed');
  }
}
