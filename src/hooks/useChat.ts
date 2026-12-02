import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, streamMessage } from '../lib/api';
import type { ChatMessage, ConversationSummary } from '../lib/api';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** All chat state: conversation history, streaming Gemini replies, and document uploads. */
export function useChat() {
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [opening, setOpening] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const setActive = (id: string | null) => {
    activeRef.current = id;
    setActiveId(id);
  };

  useEffect(() => {
    let alive = true;
    api.listConversations()
      .then((list) => alive && setConversations(list))
      .catch((e) => alive && setError(errorText(e)))
      .finally(() => alive && setListLoading(false));
    return () => {
      alive = false;
      abortRef.current?.abort();
    };
  }, []);

  const touch = useCallback((id: string, patch: Partial<ConversationSummary>) => {
    setConversations((list) => {
      const next = list.map((c) => (c.id === id ? { ...c, ...patch, updatedAt: Date.now() } : c));
      return next.sort((a, b) => b.updatedAt - a.updatedAt);
    });
  }, []);

  const stop = useCallback(() => abortRef.current?.abort(), []);

  const newConversation = useCallback(() => {
    abortRef.current?.abort();
    setActive(null);
    setMessages([]);
    setError(null);
  }, []);

  const openConversation = useCallback(async (id: string) => {
    abortRef.current?.abort();
    setActive(id);
    setMessages([]);
    setError(null);
    setOpening(true);
    try {
      const conv = await api.getConversation(id);
      if (activeRef.current === id) setMessages(conv.messages);
    } catch (e) {
      if (activeRef.current === id) setError(errorText(e));
    } finally {
      if (activeRef.current === id) setOpening(false);
    }
  }, []);

  const removeConversation = useCallback(async (id: string) => {
    try {
      await api.deleteConversation(id);
      setConversations((list) => list.filter((c) => c.id !== id));
      if (activeRef.current === id) newConversation();
    } catch (e) {
      setError(errorText(e));
    }
  }, [newConversation]);

  const send = useCallback(async (text: string) => {
    const value = text.trim();
    if (!value || streaming || uploading) return;
    setError(null);

    const stamp = Date.now();
    setMessages((m) => [
      ...m,
      { id: `u-${stamp}`, role: 'user', text: value, createdAt: stamp },
      { id: `a-${stamp}`, role: 'assistant', text: '', createdAt: stamp, pending: true },
    ]);
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;
    const patchPending = (patch: (m: ChatMessage) => Partial<ChatMessage>) =>
      setMessages((list) => list.map((m) => (m.pending ? { ...m, ...patch(m) } : m)));

    let convId = activeRef.current;
    try {
      if (!convId) {
        const created = await api.createConversation();
        convId = created.id;
        setActive(created.id);
        setConversations((list) => [created, ...list]);
      }
      for await (const ev of streamMessage(convId, value, controller.signal)) {
        if (ev.event === 'meta') touch(convId, { preview: value, ...(ev.data.title ? { title: ev.data.title } : {}) });
        else if (ev.event === 'safety') patchPending(() => ({ redFlag: { level: ev.data.level } }));
        else if (ev.event === 'delta') patchPending((m) => ({ text: m.text + ev.data.text }));
        else if (ev.event === 'done') patchPending(() => ({ id: ev.data.messageId, pending: false }));
        else if (ev.event === 'error') setError(ev.data.message);
      }
    } catch (e) {
      if (!isAbort(e)) setError(errorText(e));
    } finally {
      // Drop an empty placeholder (failed before any text); keep partial text if the user pressed stop.
      setMessages((list) => list.flatMap((m) => (m.pending ? (m.text ? [{ ...m, pending: false }] : []) : [m])));
      setStreaming(false);
      abortRef.current = null;
      if (convId) touch(convId, {});
    }
  }, [streaming, uploading, touch]);

  const uploadDocument = useCallback(async (file: File, note = '') => {
    if (streaming || uploading) return null;
    setError(null);
    setUploading(true);
    try {
      const out = await api.uploadReport(file, { note, conversationId: activeRef.current ?? undefined });
      const isNew = activeRef.current !== out.conversationId;
      setActive(out.conversationId);
      setMessages((m) => [...m, ...out.messages]);
      if (isNew) setConversations(await api.listConversations());
      else touch(out.conversationId, {});
      return out;
    } catch (e) {
      setError(errorText(e));
      return null;
    } finally {
      setUploading(false);
    }
  }, [streaming, uploading, touch]);

  return {
    conversations, listLoading, activeId, messages, opening, streaming, uploading, error,
    clearError: () => setError(null),
    send, stop, newConversation, openConversation, removeConversation, uploadDocument,
  };
}
