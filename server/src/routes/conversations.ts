import { Router } from 'express';
import type { Response } from 'express';
import { streamChat, type HistoryTurn } from '../gemini.js';
import * as db from '../lib/db.js';
import { HttpError } from '../lib/http.js';
import { chatSystemPrompt } from '../prompts.js';
import { detectRedFlag } from '../safety.js';
import { messageBodySchema, renameSchema } from '../schemas.js';
import { chatLimiter } from '../middleware/limits.js';

export const conversationsRouter = Router();

const HISTORY_LIMIT = 30; // messages sent to Gemini as context

async function mustOwn(uid: string, id: string) {
  const conv = await db.getConversation(uid, id);
  if (!conv) throw new HttpError(404, 'Conversation not found', 'not_found');
  return conv;
}

conversationsRouter.get('/', async (req, res) => {
  res.json({ conversations: await db.listConversations(req.user!.uid) });
});

conversationsRouter.post('/', async (req, res) => {
  await db.getOrCreateUser(req.user!);
  res.status(201).json(await db.createConversation(req.user!.uid));
});

conversationsRouter.get('/:id', async (req, res) => {
  const conv = await mustOwn(req.user!.uid, String(req.params.id));
  res.json({ id: conv.id, title: conv.title, messages: await db.listMessages(req.user!.uid, conv.id) });
});

conversationsRouter.patch('/:id', async (req, res) => {
  const { title } = renameSchema.parse(req.body);
  const conv = await mustOwn(req.user!.uid, String(req.params.id));
  await db.updateConversation(req.user!.uid, conv.id, { title, touchedAt: conv.updatedAt });
  res.json({ id: conv.id, title });
});

conversationsRouter.delete('/:id', async (req, res) => {
  const conv = await mustOwn(req.user!.uid, String(req.params.id));
  await db.deleteConversation(req.user!.uid, conv.id); // messages cascade
  res.status(204).end();
});

// ── Streaming chat (Server-Sent Events) ─────────────────────────────────────────────────
// Events: meta → [safety] → delta* → done | error
function sse(res: Response) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  return (event: string, data: unknown) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
}

conversationsRouter.post('/:id/messages', chatLimiter, async (req, res) => {
  const uid = req.user!.uid;
  const { text } = messageBodySchema.parse(req.body);
  const conv = await mustOwn(uid, String(req.params.id));
  const user = await db.getOrCreateUser(req.user!);

  // Context: the most recent messages, oldest first, then the new one.
  const recent = await db.recentMessages(uid, conv.id, HISTORY_LIMIT);
  const history: HistoryTurn[] = recent.filter((m) => m.text.trim()).map((m) => ({ role: m.role, text: m.text }));
  history.push({ role: 'user', text });

  // Persist the user's message first so it is never lost if the AI call fails.
  const flag = detectRedFlag(text);
  const [userMsg] = await db.addMessages(uid, [{ conversationId: conv.id, role: 'user', text }]);
  const isFirst = conv.title === db.DEFAULT_TITLE;
  const title = isFirst ? text.replace(/\s+/g, ' ').slice(0, 48) : undefined;
  await db.updateConversation(uid, conv.id, { preview: text.slice(0, 120), ...(title ? { title } : {}) });

  const send = sse(res);
  send('meta', { conversationId: conv.id, userMessageId: userMsg!.id, title });
  if (flag) send('safety', flag);

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) abort.abort();
  });

  let reply = '';
  try {
    const system = chatSystemPrompt(user.profile, user.lastDiagnosis, Boolean(flag));
    for await (const chunk of streamChat({ system, history, signal: abort.signal })) {
      reply += chunk;
      send('delta', { text: chunk });
    }
  } catch (err) {
    const message = err instanceof HttpError ? err.message : 'The assistant is unavailable right now. Please try again.';
    send('error', { message });
  }

  // Save whatever was generated (even if the user stopped it early).
  if (reply.trim()) {
    try {
      const [assistantMsg] = await db.addMessages(uid, [
        { conversationId: conv.id, role: 'assistant', text: reply, redFlag: flag?.level ?? null },
      ]);
      await db.updateConversation(uid, conv.id, { preview: reply.replace(/\s+/g, ' ').slice(0, 120) });
      send('done', { messageId: assistantMsg!.id });
    } catch (err) {
      console.error('[chat] could not save the reply:', err);
      send('error', { message: 'The reply could not be saved to your history.' });
    }
  }
  res.end();
});
