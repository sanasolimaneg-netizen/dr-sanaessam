import React, { useEffect, useMemo, useState } from 'react';
import * as cloud from './cloud.js';
import { Icon, Modal, Breadcrumb, useToast, SubjectIcon } from './ui.jsx';
import { SUBJECTS, isBuiltinSubject, setCustomSubjects } from './store.js';

const COLORS = ['#0d9488', '#ea580c', '#0891b2', '#c026d3', '#65a30d', '#4f46e5', '#b45309', '#be123c'];
const labelTaken = (name, exceptKey) => SUBJECTS.some(s => s.key !== exceptKey && s.label.trim() === name.trim());

/* حقول مادة جديدة (اسم + لون) */
function NewSubjectRow({ onAdd }) {
  const [name, setName] = useState('');
  const [color, setColor] = useState(() => COLORS[SUBJECTS.length % COLORS.length]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const add = async () => {
    setErr('');
    const n = name.trim();
    if (!n) return setErr('اكتب اسم المادة.');
    if (labelTaken(n)) return setErr('فيه مادة بنفس الاسم ده.');
    setBusy(true);
    try { await onAdd(n, color); setName(''); setColor(COLORS[(SUBJECTS.length + 1) % COLORS.length]); } catch (e) { setErr(cloud.friendlyError(e)); }
    setBusy(false);
  };
  return (
    <div className="field" style={{ marginTop: 12 }}>
      <label htmlFor="ns-name">مادة جديدة مش في القايمة</label>
      <div className="row-inline">
        <input id="ns-name" type="text" maxLength={40} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} placeholder="مثلًا: التاريخ" />
        <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="لون المادة" style={{ width: 44, height: 44, padding: 2, flex: '0 0 auto' }} />
        <button type="button" className="btn ghost sm" onClick={add} disabled={busy}>{busy ? 'استنى...' : 'إضافة'}</button>
      </div>
      {err && <span className="err-text" role="alert">{err}</span>}
    </div>
  );
}

/* تعديل اسم/لون مادة أضافها المالك */
function SubjectModal({ subject, onClose, onSaved }) {
  const [name, setName] = useState(subject.label);
  const [color, setColor] = useState(subject.accent);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم المادة.');
    if (labelTaken(name, subject.key)) return setErr('فيه مادة بنفس الاسم ده.');
    setBusy(true);
    try { await cloud.saveSubject({ key: subject.key, label: name, accent: color }); onSaved(); } catch (e) { setErr(cloud.friendlyError(e)); }
    setBusy(false);
  };
  return (
    <Modal title="تعديل المادة" onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'استنى...' : 'حفظ'}</button>
      </>}>
      <div className="field">
        <label htmlFor="sm-name">اسم المادة</label>
        <div className="row-inline">
          <input id="sm-name" type="text" maxLength={40} value={name} data-autofocus onChange={e => setName(e.target.value)} />
          <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="لون المادة" style={{ width: 44, height: 44, padding: 2, flex: '0 0 auto' }} />
        </div>
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* إضافة صف أو تعديله: الاسم + المواد اللي بتظهر لمستخدمي الصف ده */
function GradeModal({ grade, list, onClose, onSaved, onNewSubject }) {
  const [name, setName] = useState(grade ? grade.name : '');
  const [subjects, setSubjects] = useState(grade ? (grade.subjects || []) : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toggle = k => setSubjects(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]));
  const all = SUBJECTS.map(s => s.key);

  const save = async () => {
    setErr('');
    const n = name.trim();
    if (!n) return setErr('اكتب اسم الصف.');
    if (list.some(g => g.id !== (grade && grade.id) && g.name.trim() === n)) return setErr('فيه صف بنفس الاسم ده.');
    if (!subjects.length) return setErr('اختار مادة واحدة على الأقل.');
    setBusy(true);
    try { onSaved(await cloud.saveGrade({ id: grade && grade.id, name: n, subjects: all.filter(k => subjects.includes(k)) })); } catch (e) { setErr(cloud.friendlyError(e)); }
    setBusy(false);
  };

  return (
    <Modal title={grade ? 'تعديل الصف' : 'صف جديد'} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'استنى...' : 'حفظ'}</button>
      </>}>
      <div className="field">
        <label htmlFor="gr-name">اسم الصف</label>
        <input id="gr-name" type="text" maxLength={40} value={name} data-autofocus onChange={e => setName(e.target.value)} placeholder="مثلًا: الصف الثالث الثانوي" />
      </div>
      <fieldset className="perms">
        <legend>مواد الصف <button type="button" className="link small" onClick={() => setSubjects(subjects.length === all.length ? [] : all)}>{subjects.length === all.length ? 'إلغاء الكل' : 'تحديد الكل'}</button></legend>
        <div className="checks">
          {SUBJECTS.map(s => (
            <label key={s.key} className="check"><input type="checkbox" checked={subjects.includes(s.key)} onChange={() => toggle(s.key)} /> {s.label}</label>
          ))}
        </div>
      </fieldset>
      <NewSubjectRow onAdd={async (n, c) => { const m = await onNewSubject(n, c); setSubjects(v => [...v, m.key]); }} />
      {grade && <p className="muted small" style={{ marginTop: 10 }}>أي تعديل في المواد بيتطبّق على كل مستخدمي الصف ده فورًا.</p>}
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* صفحة الصفوف الدراسية (للمالك بس) */
export function GradesPage() {
  const notify = useToast();
  const [list, setList] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState(null); /* null | {} للجديد | الصف للتعديل */
  const [deleting, setDeleting] = useState(null);
  const [editSubj, setEditSubj] = useState(null);
  const [delSubj, setDelSubj] = useState(null);
  const [, bump] = useState(0);

  /* بنحدّث سجل المواد في التطبيق كله بعد أي إضافة أو تعديل أو حذف */
  const reloadSubjects = async () => { setCustomSubjects(await cloud.listSubjects()); bump(n => n + 1); };
  const newSubject = async (label, accent) => { const m = await cloud.saveSubject({ label, accent }); await reloadSubjects(); return m; };
  const removeSubject = async () => {
    const s = delSubj;
    try { await cloud.deleteSubject(s.key); await reloadSubjects(); await load(); notify('اتحذفت المادة'); } catch (e) { notify(cloud.friendlyError(e), 'err'); }
    setDelSubj(null);
  };

  const load = async () => {
    setErr('');
    try {
      const [g, a] = await Promise.all([cloud.listGrades(), cloud.listAccounts()]);
      setList(g); setAccounts(a);
    } catch (e) { setErr(cloud.friendlyError(e)); setList([]); }
  };
  useEffect(() => { load(); }, []);

  const counts = useMemo(() => {
    const m = {};
    accounts.forEach(a => { if (a.gradeId) m[a.gradeId] = (m[a.gradeId] || 0) + 1; });
    return m;
  }, [accounts]);

  const remove = async () => {
    const g = deleting;
    try { await cloud.deleteGrade(g.id); notify('اتحذف الصف'); await load(); } catch (e) { notify(cloud.friendlyError(e), 'err'); }
    setDeleting(null);
  };

  return (
    <main className="container users-page">
      <Breadcrumb items={[{ label: 'المواد', href: '#/' }, { label: 'الصف الدراسي' }]} />
      <div className="card-head">
        <h1 className="h1s"><Icon name="grade" size={24} className="ic" /> الصف الدراسي</h1>
        <button className="btn primary" onClick={() => setEditing({})}><Icon name="plus" size={16} /> صف جديد</button>
      </div>
      <p className="muted">أضف الصفوف وحدد مواد كل صف. بعدها اختار الصف للمستخدم وقت إنشائه أو من صفحة «المستخدمون»، وهتظهر له مواد صفّه بس.</p>
      {err && <p className="err-text" role="alert">{err}</p>}
      {list === null && <p className="muted">جاري التحميل...</p>}
      <div className="exams-list">
        {(list || []).map(g => {
          const subs = SUBJECTS.filter(s => (g.subjects || []).includes(s.key));
          return (
            <article key={g.id} className="card exam-item">
              <div className="ei-main">
                <h3>{g.name} <span className="count">{counts[g.id] || 0} مستخدم</span></h3>
                <div className="muted small">{subs.length ? subs.map(s => s.label).join('، ') : 'مفيش مواد'}</div>
              </div>
              <div className="ei-actions">
                <button className="btn" onClick={() => setEditing(g)}><Icon name="edit" size={16} /> تعديل</button>
                <button className="icon-btn danger" aria-label={'حذف ' + g.name} title="حذف الصف" onClick={() => setDeleting(g)}><Icon name="trash" size={18} /></button>
              </div>
            </article>
          );
        })}
        {list && list.length === 0 && !err && <p className="muted">لسه مفيش صفوف. اضغط «صف جديد» عشان تضيف أول صف.</p>}
      </div>
      <h2 className="section-title">كل المواد</h2>
      <p className="muted small">المواد الأساسية ثابتة. أي مادة تضيفها من نافذة الصف بتظهر هنا وتقدر تعدّلها أو تحذفها.</p>
      <div className="exams-list">
        {SUBJECTS.map(s => (
          <article key={s.key} className="card exam-item" style={{ '--accent': s.accent }}>
            <div className="ei-main" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span className="badge"><SubjectIcon meta={s} size={24} /></span>
              <h3 style={{ margin: 0 }}>{s.label} {isBuiltinSubject(s.key) && <span className="count">أساسية</span>}</h3>
            </div>
            {!isBuiltinSubject(s.key) && (
              <div className="ei-actions">
                <button className="btn" onClick={() => setEditSubj(s)}><Icon name="edit" size={16} /> تعديل</button>
                <button className="icon-btn danger" aria-label={'حذف ' + s.label} title="حذف المادة" onClick={() => setDelSubj(s)}><Icon name="trash" size={18} /></button>
              </div>
            )}
          </article>
        ))}
      </div>
      {editSubj && <SubjectModal subject={editSubj} onClose={() => setEditSubj(null)} onSaved={async () => { setEditSubj(null); await reloadSubjects(); notify('اتحفظت المادة'); }} />}
      {delSubj && (
        <Modal title="حذف المادة" onClose={() => setDelSubj(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDelSubj(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={removeSubject}>احذف</button>
          </>}>
          <p>هتحذف «<b>{delSubj.label}</b>» وهتتشال من كل الصفوف ومن المستخدمين.</p>
          <p className="muted small">الأسئلة والملفات اللي اتضافت عليها مابتتمسحش، لكن بتظهر للمالك تحت «ملفات قديمة بدون مادة».</p>
        </Modal>
      )}
      {editing && <GradeModal grade={editing.id ? editing : null} list={list || []} onNewSubject={newSubject} onClose={() => setEditing(null)}
        onSaved={() => { const wasNew = !editing.id; setEditing(null); notify(wasNew ? 'اتضاف الصف' : 'اتحفظ الصف'); load(); }} />}
      {deleting && (
        <Modal title="حذف الصف" onClose={() => setDeleting(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDeleting(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={remove}>احذف</button>
          </>}>
          <p>هتحذف «<b>{deleting.name}</b>».</p>
          {counts[deleting.id] > 0 && <p className="muted small">{counts[deleting.id]} مستخدم في الصف ده هيفضلوا بنفس موادهم الحالية من غير صف، وتقدر تغيّرلهم صفهم من صفحة «المستخدمون».</p>}
        </Modal>
      )}
    </main>
  );
}
