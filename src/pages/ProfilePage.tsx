import { useCallback, useEffect, useState } from 'react';
import type { FormEvent, KeyboardEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileText, LoaderCircle, LogOut, MessageCircle, Pencil, Plus, ShieldAlert, Trash2, X } from 'lucide-react';
import { Logo } from '../components/Brand';
import { useAuth } from '../auth/AuthContext';
import { api, ApiError } from '../lib/api';
import type { LastDiagnosis, Me, Profile, ReportDetail, ReportSummary } from '../lib/api';

const errorText = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Please try again.');
const dateText = (ms: number) => new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

const SEX = [['', 'Prefer not to say'], ['female', 'Female'], ['male', 'Male'], ['other', 'Other']] as const;
const BLOOD = ['', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown'] as const;

function TagInput({ label, hint, values, onChange }: { label: string; hint: string; values: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const parts = text.split(',').map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    for (const p of parts) if (p.length <= 80 && next.length < 30 && !next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setText('');
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Backspace' && !text && values.length) onChange(values.slice(0, -1));
  };
  return (
    <div className="field-label">
      <span>{label}</span>
      <div className="tag-box">
        {values.map((v) => <span key={v} className="tag">{v}<button type="button" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}><X size={12} /></button></span>)}
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={add} placeholder={values.length ? '' : hint} aria-label={label} />
      </div>
      <span className="field-hint">Press Enter or comma to add.</span>
    </div>
  );
}

function diagnosisBadge(d: LastDiagnosis) {
  if (d.source === 'user') return 'Added by you';
  return d.basis === 'stated_in_document' ? 'Stated in your document' : 'AI-suggested · please confirm with your doctor';
}

function ReportModal({ id, onClose, onDeleted }: { id: string; onClose: () => void; onDeleted: () => void }) {
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    api.getReport(id).then((d) => alive && setDetail(d)).catch((e) => alive && setError(errorText(e)));
    api.reportImageUrl(id).then((u) => { url = u; if (alive) setImageUrl(u); else URL.revokeObjectURL(u); }).catch(() => undefined);
    const onKey = (e: globalThis.KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => { alive = false; window.removeEventListener('keydown', onKey); if (url) URL.revokeObjectURL(url); };
  }, [id, onClose]);

  const remove = async () => {
    if (!window.confirm('Delete this document and its analysis? This cannot be undone.')) return;
    setDeleting(true);
    try { await api.deleteReport(id); onDeleted(); } catch (e) { setError(errorText(e)); setDeleting(false); }
  };

  const a = detail?.analysis;
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label="Document details" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" aria-label="Close" onClick={onClose}><X size={18} /></button>
        {error && <p className="auth-feedback" role="alert">{error}</p>}
        {!detail && !error && <div className="modal-loading"><LoaderCircle className="spin" size={22} /></div>}
        {a && (
          <>
            <span className="eyebrow"><span className="eyebrow-dot" /> {a.documentType.replace(/_/g, ' ').toUpperCase()} · {dateText(detail.createdAt)}</span>
            <h2>{a.title}</h2>
            {a.urgency === 'urgent' && <p className="modal-urgent">Some details here may need same-day medical attention. Please contact your doctor or emergency services promptly.</p>}
            {imageUrl && <img className="report-image" src={imageUrl} alt="The photo you uploaded" />}
            <p className="modal-summary">{a.summary}</p>
            {a.diagnosis?.label && <div className="modal-block"><h3>Diagnosis</h3><p><strong>{a.diagnosis.label}</strong> <span className="badge">{a.diagnosis.basis === 'stated_in_document' ? 'Stated in the document' : 'AI-suggested'}</span></p>{a.diagnosis.rationale && <p>{a.diagnosis.rationale}</p>}</div>}
            {a.findings.length > 0 && <div className="modal-block"><h3>Results</h3><ul className="finding-list">{a.findings.map((f, i) => <li key={i} className={`finding finding-${f.status}`}><span>{f.name}</span><span>{[f.value, f.unit].filter(Boolean).join(' ')}{f.referenceRange ? ` (ref ${f.referenceRange})` : ''}</span><em>{f.status !== 'unknown' ? f.status : ''}</em>{f.explanation && <small>{f.explanation}</small>}</li>)}</ul></div>}
            {a.medicines.length > 0 && <div className="modal-block"><h3>Medicines</h3><ul>{a.medicines.map((m, i) => <li key={i}><strong>{[m.name, m.strength].filter(Boolean).join(' ')}</strong>{[m.dosage, m.frequency, m.duration].filter(Boolean).length ? ` — ${[m.dosage, m.frequency, m.duration].filter(Boolean).join(', ')}` : ''}{m.purpose ? ` (${m.purpose})` : ''}{m.notes ? <small>{m.notes}</small> : null}</li>)}</ul></div>}
            {a.warnings.length > 0 && <div className="modal-block modal-warn"><h3>Things to check</h3><ul>{a.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
            {a.questionsForDoctor.length > 0 && <div className="modal-block"><h3>Questions to ask your doctor</h3><ul>{a.questionsForDoctor.map((q, i) => <li key={i}>{q}</li>)}</ul></div>}
            <p className="modal-note">This is an AI reading of your photo, not a medical diagnosis. Always confirm with a qualified clinician.</p>
            <div className="modal-actions">
              {detail.conversationId && <button className="button button-outline" onClick={() => navigate('/chat')}><MessageCircle size={16} /> Back to chat</button>}
              <button className="button button-ghost danger" onClick={remove} disabled={deleting}><Trash2 size={16} /> Delete document</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [loadError, setLoadError] = useState('');

  // health form
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [sex, setSex] = useState('');
  const [height, setHeight] = useState('');
  const [weight, setWeight] = useState('');
  const [blood, setBlood] = useState('');
  const [allergies, setAllergies] = useState<string[]>([]);
  const [conditions, setConditions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [formError, setFormError] = useState('');

  // diagnosis editor
  const [editingDx, setEditingDx] = useState(false);
  const [dxLabel, setDxLabel] = useState('');
  const [dxNotes, setDxNotes] = useState('');
  const [dxError, setDxError] = useState('');

  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const openReport = params.get('report');
  const closeReport = useCallback(() => setParams({}, { replace: true }), [setParams]);

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([api.me(), api.listReports()]);
      setMe(m);
      setReports(r);
      setName(m.displayName);
      const p = m.profile;
      setDob(p.dateOfBirth ?? '');
      setSex(p.sex && p.sex !== 'prefer_not_to_say' ? p.sex : '');
      setHeight(p.heightCm ? String(p.heightCm) : '');
      setWeight(p.weightKg ? String(p.weightKg) : '');
      setBlood(p.bloodGroup ?? '');
      setAllergies(p.allergies ?? []);
      setConditions(p.conditions ?? []);
    } catch (e) {
      setLoadError(errorText(e));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setSaved(''); setFormError('');
    try {
      const body: Profile = {
        dateOfBirth: dob || null,
        sex: (sex || 'prefer_not_to_say') as Profile['sex'],
        heightCm: height ? Number(height) : null,
        weightKg: weight ? Number(weight) : null,
        bloodGroup: (blood || null) as Profile['bloodGroup'],
        allergies,
        conditions,
      };
      await api.saveProfile(body);
      if (me && name.trim() && name.trim() !== me.displayName) await api.saveName(name.trim());
      setSaved('Saved. Carewise will use these details to give more relevant guidance.');
      await load();
    } catch (e) {
      setFormError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const startEditDx = () => {
    setDxLabel(me?.lastDiagnosis?.label ?? '');
    setDxNotes(me?.lastDiagnosis?.notes ?? '');
    setDxError('');
    setEditingDx(true);
  };
  const saveDx = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.saveDiagnosis(dxLabel.trim(), dxNotes.trim());
      setEditingDx(false);
      await load();
    } catch (e) {
      setDxError(errorText(e));
    }
  };
  const clearDx = async () => {
    if (!window.confirm('Remove the diagnosis on file?')) return;
    try { await api.clearDiagnosis(); await load(); } catch (e) { setDxError(errorText(e)); }
  };

  const deleteAccount = async () => {
    setDeleting(true); setDeleteError('');
    try {
      await api.deleteAccount();
      await signOut();
      navigate('/');
    } catch (e) {
      setDeleteError(errorText(e));
      setDeleting(false);
    }
  };

  const dx = me?.lastDiagnosis;

  return (
    <main className="profile-page">
      <header className="profile-top">
        <Logo />
        <div className="profile-top-actions">
          <Link to="/chat" className="button button-outline"><ArrowLeft size={16} /> Back to chat</Link>
          <button className="button button-ghost" onClick={async () => { await signOut(); navigate('/'); }}><LogOut size={16} /> Sign out</button>
        </div>
      </header>

      <div className="profile-wrap">
        <div className="profile-heading page-arrive">
          <span className="eyebrow"><span className="eyebrow-dot" /> YOUR HEALTH SPACE</span>
          <h1>{me ? `Hello, ${me.displayName.split(' ')[0]}.` : 'Your profile'}</h1>
          <p>Keep your details up to date so Carewise can tailor what it shares. Only you can see this information.</p>
        </div>

        {loadError && <p className="auth-feedback" role="alert">{loadError}</p>}
        {!me && !loadError && <div className="modal-loading"><LoaderCircle className="spin" size={24} /></div>}

        {me && (
          <>
            <section className="profile-card page-arrive" aria-labelledby="dx-h">
              <div className="card-head"><h2 id="dx-h">Last diagnosis</h2>{dx && !editingDx && <div className="card-actions"><button className="icon-btn" onClick={startEditDx} aria-label="Edit diagnosis"><Pencil size={15} /></button><button className="icon-btn" onClick={clearDx} aria-label="Remove diagnosis"><Trash2 size={15} /></button></div>}</div>
              {dxError && <p className="auth-feedback" role="alert">{dxError}</p>}
              {editingDx ? (
                <form className="dx-form" onSubmit={saveDx}>
                  <label className="field-label">Diagnosis<div className="input-wrap"><input required maxLength={160} value={dxLabel} onChange={(e) => setDxLabel(e.target.value)} placeholder="e.g. Type 2 diabetes" /></div></label>
                  <label className="field-label">Notes (optional)<div className="input-wrap"><input maxLength={1000} value={dxNotes} onChange={(e) => setDxNotes(e.target.value)} placeholder="Doctor, date, anything useful" /></div></label>
                  <div className="form-row"><button className="button button-primary" type="submit">Save</button><button className="button button-ghost" type="button" onClick={() => setEditingDx(false)}>Cancel</button></div>
                </form>
              ) : dx ? (
                <div className="dx-body">
                  <p className="dx-label">{dx.label}</p>
                  <span className={`badge ${dx.source === 'gemini' && dx.basis === 'ai_suggestion' ? 'badge-warn' : ''}`}>{diagnosisBadge(dx)}</span>
                  {dx.notes && <p className="dx-notes">{dx.notes}</p>}
                  <p className="dx-meta">Updated {dateText(dx.updatedAt)}{dx.reportId && <> · <button className="link-btn" onClick={() => setParams({ report: dx.reportId! })}>View source document</button></>}</p>
                </div>
              ) : (
                <div className="dx-body"><p className="dx-empty">Nothing on file yet. Upload a report or prescription in chat and Carewise will fill this in, or add it yourself.</p><button className="button button-outline" onClick={startEditDx}><Plus size={16} /> Add manually</button></div>
              )}
            </section>

            <section className="profile-card page-arrive" aria-labelledby="hd-h">
              <div className="card-head"><h2 id="hd-h">Health details</h2></div>
              <form className="profile-form" onSubmit={saveProfile}>
                <label className="field-label">Display name<div className="input-wrap"><input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></div></label>
                <div className="form-grid">
                  <label className="field-label">Date of birth<div className="input-wrap"><input type="date" max={new Date().toISOString().slice(0, 10)} value={dob} onChange={(e) => setDob(e.target.value)} /></div></label>
                  <label className="field-label">Sex<div className="input-wrap"><select value={sex} onChange={(e) => setSex(e.target.value)}>{SEX.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div></label>
                  <label className="field-label">Height (cm)<div className="input-wrap"><input type="number" inputMode="decimal" min={30} max={260} step="0.1" value={height} onChange={(e) => setHeight(e.target.value)} /></div></label>
                  <label className="field-label">Weight (kg)<div className="input-wrap"><input type="number" inputMode="decimal" min={2} max={500} step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} /></div></label>
                  <label className="field-label">Blood group<div className="input-wrap"><select value={blood} onChange={(e) => setBlood(e.target.value)}>{BLOOD.map((b) => <option key={b} value={b}>{b === '' ? 'Not set' : b === 'unknown' ? "Don't know" : b}</option>)}</select></div></label>
                </div>
                <TagInput label="Allergies" hint="e.g. Penicillin, peanuts" values={allergies} onChange={setAllergies} />
                <TagInput label="Chronic conditions" hint="e.g. Asthma, hypertension" values={conditions} onChange={setConditions} />
                {formError && <p className="auth-feedback" role="alert">{formError}</p>}
                {saved && <p className="save-ok" role="status">{saved}</p>}
                <div className="form-row"><button className="button button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save details'}</button></div>
              </form>
            </section>

            <section className="profile-card page-arrive" aria-labelledby="docs-h">
              <div className="card-head"><h2 id="docs-h">Your documents</h2></div>
              {reports.length === 0 ? <p className="dx-empty">No documents yet. Tap the paperclip in chat to upload a photo of a report or prescription.</p> : (
                <ul className="report-list">
                  {reports.map((r) => (
                    <li key={r.id}><button className="report-card" onClick={() => setParams({ report: r.id })}>
                      <span className="report-icon"><FileText size={18} /></span>
                      <span className="report-meta"><strong>{r.title}</strong><small>{(r.documentType ?? '').replace(/_/g, ' ')} · {dateText(r.createdAt)}</small></span>
                      {r.urgency && r.urgency !== 'routine' && <span className={`badge ${r.urgency === 'urgent' ? 'badge-danger' : 'badge-warn'}`}>{r.urgency === 'urgent' ? 'Urgent' : 'Follow up soon'}</span>}
                    </button></li>
                  ))}
                </ul>
              )}
            </section>

            <section className="profile-card danger-card page-arrive" aria-labelledby="del-h">
              <div className="card-head"><h2 id="del-h"><ShieldAlert size={18} /> Delete my account</h2></div>
              <p>This permanently deletes your account, health details, conversations and uploaded documents. It cannot be undone.</p>
              <label className="field-label">Type DELETE to confirm<div className="input-wrap"><input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" /></div></label>
              {deleteError && <p className="auth-feedback" role="alert">{deleteError}</p>}
              <div className="form-row"><button className="button button-danger" disabled={confirmText !== 'DELETE' || deleting} onClick={deleteAccount}>{deleting ? 'Deleting…' : 'Delete everything'}</button></div>
            </section>
          </>
        )}
      </div>

      {openReport && <ReportModal id={openReport} onClose={closeReport} onDeleted={() => { closeReport(); void load(); }} />}
    </main>
  );
}
