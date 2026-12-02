import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, ArrowRight, ArrowUp, Clock3, FileText, HeartPulse, LogOut, Menu, MessageCircle,
  Paperclip, Plus, Sparkles, Square, Trash2, UserRound, X,
} from 'lucide-react';
import { Logo, SafetyNote } from '../components/Brand';
import EmergencyBanner from '../components/EmergencyBanner';
import Markdown from '../components/Markdown';
import { useAuth } from '../auth/AuthContext';
import { useChat } from '../hooks/useChat';
import { compressImage } from '../lib/image';

const suggestions = ['I have a headache and a mild fever', 'Explain my medicine prescription', 'What should I ask my doctor?'];

function formatTime(ms: number) {
  const d = new Date(ms);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export default function ChatPage() {
  const chat = useChat();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [draft, setDraft] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const messageEnd = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const busy = chat.streaming || chat.uploading;
  const name = user?.displayName || user?.email?.split('@')[0] || 'You';
  const initial = name.charAt(0).toUpperCase();

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messageEnd.current?.scrollIntoView({ behavior: reduce || chat.streaming ? 'instant' : 'smooth', block: 'end' });
  }, [chat.messages, chat.uploading, chat.streaming]);

  const resetComposer = () => {
    setDraft('');
    if (composer.current) composer.current.style.height = 'auto';
  };

  const newConversation = () => {
    chat.newConversation();
    resetComposer();
    composer.current?.focus();
    setSidebarOpen(false);
  };

  const openConversation = (id: string) => {
    void chat.openConversation(id);
    setSidebarOpen(false);
  };

  const sendMessage = (event?: FormEvent) => {
    event?.preventDefault();
    const value = draft.trim();
    if (!value || busy) return;
    resetComposer();
    void chat.send(value);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      sendMessage();
    }
  };

  const onDraftChange = (value: string) => {
    setDraft(value);
    if (composer.current) {
      composer.current.style.height = 'auto';
      composer.current.style.height = `${Math.min(composer.current.scrollHeight, 136)}px`;
    }
  };

  const onFilePicked = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = ''; // allow picking the same file again
    if (!file || busy) return;
    const note = draft.trim();
    resetComposer();
    await chat.uploadDocument(await compressImage(file), note);
  };

  const logout = async () => {
    await signOut();
    navigate('/');
  };

  const empty = chat.messages.length === 0 && !chat.opening;

  return (
    <main className="chat-app">
      <aside className={`chat-sidebar ${sidebarOpen ? 'chat-sidebar-open' : ''}`}>
        <div className="chat-side-top"><Logo /><button aria-label="Close sidebar" className="sidebar-close" onClick={() => setSidebarOpen(false)}><X size={19} /></button></div>
        <button onClick={newConversation} className="new-chat-button"><Plus size={17} /> New conversation</button>
        <div className="chat-history">
          <span className="sidebar-label">YOUR SPACE</span>
          {chat.listLoading && <p className="history-empty">Loading…</p>}
          {!chat.listLoading && chat.conversations.length === 0 && <p className="history-empty">Your conversations will appear here.</p>}
          {chat.conversations.map((c) => (
            <div key={c.id} className={`history-item ${c.id === chat.activeId ? 'active' : ''}`}>
              <button className={`history-link ${c.id === chat.activeId ? 'active' : ''}`} onClick={() => openConversation(c.id)} title={c.title}>
                <MessageCircle size={17} /> <span>{c.title}</span>
              </button>
              <button className="history-delete" aria-label={`Delete conversation ${c.title}`} onClick={() => { if (window.confirm('Delete this conversation? This cannot be undone.')) void chat.removeConversation(c.id); }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-tip"><div className="sidebar-tip-icon"><Paperclip size={17} /></div><strong>Have a report or prescription?</strong><p>Tap the paperclip to upload a photo and Carewise will explain it in plain language.</p></div>
          <Link to="/profile" className="side-back"><UserRound size={16} /> Health profile &amp; documents</Link>
          <Link to="/" className="side-back side-back-home"><ArrowLeft size={16} /> Back to Carewise home</Link>
          <div className="sidebar-user"><span className="user-avatar">{initial}</span><div><strong>{name}</strong><span>{user?.email}</span></div><button className="sidebar-signout" aria-label="Sign out" onClick={logout}><LogOut size={16} /></button></div>
        </div>
      </aside>
      {sidebarOpen && <button className="sidebar-scrim" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <section className="chat-main">
        <header className="chat-topbar">
          <button className="chat-mobile-menu" aria-label="Open chat menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="chat-top-title"><span className="chat-title-icon"><HeartPulse size={17} /></span><div><strong>Carewise guide</strong><span><i /> Powered by Gemini</span></div></div>
          <div className="chat-top-actions"><Link to="/profile" className="chat-account-link"><UserRound size={15} /> Profile <ArrowRight size={15} /></Link></div>
        </header>

        <div className="chat-scroller">
          <div className="chat-content">
            <div className="chat-date-divider"><span><Clock3 size={13} /> {chat.activeId ? 'CONVERSATION' : 'TODAY'}</span></div>
            {empty && (
              <div className="chat-welcome-block" data-reveal><div className="welcome-spark"><HeartPulse size={23} /></div><span className="chat-eyebrow">A LITTLE MORE CLARITY, A LOT MORE CARE</span><h1>What’s on your<br />mind today?</h1><p>Describe a symptom, ask about a medicine, or upload a photo of a report or prescription. We’ll help you find a place to begin.</p></div>
            )}
            {chat.opening && <div className="chat-opening" role="status"><span className="typing-dots"><i /><i /><i /></span></div>}
            <div className="chat-message-list">
              {chat.messages.map((message) => (
                <div key={message.id} className={`chat-message-row ${message.role === 'user' ? 'chat-message-user' : 'chat-message-assistant'}`}>
                  <div className={`chat-message-avatar ${message.role === 'user' ? 'avatar-user' : ''}`}>{message.role === 'assistant' ? <HeartPulse size={16} /> : initial}</div>
                  <div className="chat-message-body">
                    <span className="chat-sender">{message.role === 'assistant' ? 'CAREWISE GUIDE' : name.toUpperCase()} <span>· {message.pending && !message.text ? 'thinking' : formatTime(message.createdAt)}</span></span>
                    {message.role === 'assistant' && message.redFlag && <EmergencyBanner level={message.redFlag.level} />}
                    {message.reportId && message.role === 'user' && <Link className="attachment-chip" to={`/profile?report=${message.reportId}`}><FileText size={14} /> Medical document attached</Link>}
                    {message.role === 'assistant'
                      ? (message.text
                        ? <div className="chat-bubble"><Markdown>{message.text}</Markdown></div>
                        : <div className="typing-dots" aria-label="Carewise is thinking"><i /><i /><i /></div>)
                      : <div className="chat-bubble"><p>{message.text}</p></div>}
                  </div>
                </div>
              ))}
              {chat.uploading && <div className="chat-message-row chat-message-assistant"><div className="chat-message-avatar"><HeartPulse size={16} /></div><div className="chat-message-body"><span className="chat-sender">CAREWISE GUIDE <span>· reading your document</span></span><div className="typing-dots" aria-label="Reading your document"><i /><i /><i /></div></div></div>}
              <div ref={messageEnd} />
            </div>
            {chat.error && <div className="chat-error" role="alert"><span>{chat.error}</span><button aria-label="Dismiss" onClick={chat.clearError}><X size={14} /></button></div>}
            {empty && <div className="suggested-prompts" data-reveal><span>HERE ARE A FEW PLACES TO START</span>{suggestions.map((suggestion) => <button key={suggestion} onClick={() => { setDraft(suggestion); composer.current?.focus(); }}><span><Sparkles size={15} /></span>{suggestion}<ArrowRight size={15} /></button>)}</div>}
          </div>
        </div>

        <div className="chat-composer-area">
          <form className="chat-composer" onSubmit={sendMessage}><label className="sr-only" htmlFor="chat-input">Write a message to Carewise</label><textarea id="chat-input" ref={composer} value={draft} onChange={(event) => onDraftChange(event.target.value)} onKeyDown={handleKeyDown} placeholder="Share what’s on your mind..." rows={1} maxLength={4000} /><div className="composer-footer">
            <div className="composer-tools">
              <input ref={fileInput} type="file" accept="image/*" hidden onChange={onFilePicked} />
              <button type="button" className="attach-button" onClick={() => fileInput.current?.click()} disabled={busy} aria-label="Upload a photo of a medical report or prescription" title="Upload a report or prescription photo"><Paperclip size={16} /></button>
              <span><Sparkles size={14} /> AI can make mistakes</span>
            </div>
            {chat.streaming
              ? <button type="button" className="send-button stop-button" onClick={chat.stop} aria-label="Stop generating"><Square size={14} fill="currentColor" /></button>
              : <button type="submit" className="send-button" disabled={!draft.trim() || busy} aria-label="Send message"><ArrowUp size={18} /></button>}
          </div></form>
          <SafetyNote className="chat-safety" />
        </div>
      </section>
      <div className="chat-mobile-brand"><Logo compact /></div>
    </main>
  );
}
