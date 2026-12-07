import React, { useEffect, useMemo, useState, useContext } from 'react';
import * as cloud from './cloud.js';
import { Icon, Modal, Breadcrumb, useToast, SubjectIcon, AuthCtx } from './ui.jsx';
import { SUBJECTS, setSubjects } from './store.js';

const COLORS = ['#0d9488', '#ea580c', '#0891b2', '#c026d3', '#65a30d', '#4f46e5', '#b45309', '#be123c'];

/* إضافة صف أو تعديل اسمه */
function GradeModal({ grade, list, onClose, onSaved }) {
  const [name, setName] = useState(grade ? grade.name : '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    const n = name.trim();
    if (!n) return setErr('اكتب اسم الصف.');
    if (list.some(g => g.id !== (grade && grade.id) && g.name.trim() === n)) return setErr('فيه صف بنفس الاسم ده.');
    setBusy(true);
    try { await onSaved(n); } catch (e) { setErr(cloud.friendlyError(e)); setBusy(false); }
  };
  return (
    <Modal title={grade ? 'تعديل الصف' : 'صف جديد'} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'استنى...' : 'حفظ'}</button>
      </>}>
      <div className="field">
        <label htmlFor="gr-name">اسم الصف</label>
        <input id="gr-name" type="text" maxLength={40} value={name} data-autofocus onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') save(); }} placeholder="مثلًا: الصف الثاني الثانوي" />
        {!grade && <span className="muted small">بعد ما تحفظه هتضيف مواده من تحته.</span>}
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* إضافة مادة لصف أو تعديل اسمها ولونها */
function SubjectModal({ subject, gradeName, siblings, onClose, onSaved }) {
  const [name, setName] = useState(subject ? subject.label : '');
  const [color, setColor] = useState(subject ? subject.accent : COLORS[SUBJECTS.length % COLORS.length]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    const n = name.trim();
    if (!n) return setErr('اكتب اسم المادة.');
    if (siblings.some(s => s.key !== (subject && subject.key) && s.label.trim() === n)) return setErr('فيه مادة بنفس الاسم ده في الصف ده.');
    setBusy(true);
    try { await onSaved(n, color); } catch (e) { setErr(cloud.friendlyError(e)); setBusy(false); }
  };
  return (
    <Modal title={subject ? 'تعديل المادة' : 'مادة جديدة' + (gradeName ? ' · ' + gradeName : '')} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'استنى...' : subject ? 'حفظ' : 'إضافة المادة'}</button>
      </>}>
      <div className="field">
        <label htmlFor="sm-name">اسم المادة</label>
        <div className="row-inline">
          <input id="sm-name" type="text" maxLength={40} value={name} data-autofocus onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') save(); }} placeholder="مثلًا: التاريخ" />
          <input type="color" value={color} onChange={e => setColor(e.target.value)} aria-label="لون المادة" style={{ width: 44, height: 44, padding: 2, flex: '0 0 auto' }} />
        </div>
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* صف مادة واحدة تحت الصف */
function SubjectRow({ s, onEdit, onDelete }) {
  return (
    <div className="grade-subj" style={{ '--accent': s.accent, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <span className="badge"><SubjectIcon meta={s} size={22} /></span>
      <b style={{ flex: 1, minWidth: 0 }}>{s.label}</b>
      <button className="icon-btn" aria-label={'تعديل ' + s.label} title="تعديل المادة" onClick={() => onEdit(s)}><Icon name="edit" size={18} /></button>
      <button className="icon-btn danger" aria-label={'حذف ' + s.label} title="حذف المادة" onClick={() => onDelete(s)}><Icon name="trash" size={18} /></button>
    </div>
  );
}

/* صفحة الصفوف الدراسية (للمالك بس): كل صف وتحته مواده */
export function GradesPage() {
  const notify = useToast();
  const { setGrades } = useContext(AuthCtx);
  const [list, setList] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [err, setErr] = useState('');
  const [gradeModal, setGradeModal] = useState(null); /* {} جديد | صف للتعديل */
  const [delGrade, setDelGrade] = useState(null);
  const [subjModal, setSubjModal] = useState(null); /* {grade, subject?} */
  const [delSubj, setDelSubj] = useState(null);

  /* بنحمّل الصفوف والمواد ونحدّث سجل المواد في التطبيق كله */
  const load = async () => {
    setErr('');
    try {
      const [g, s, a] = await Promise.all([cloud.listGrades(), cloud.listSubjects(), cloud.listAccounts()]);
      setSubjects(s); setGrades(g); setList(g); setAccounts(a);
    } catch (e) { setErr(cloud.friendlyError(e)); setList([]); }
  };
  useEffect(() => { load(); }, []);

  const counts = useMemo(() => {
    const m = {};
    accounts.forEach(a => { if (a.gradeId) m[a.gradeId] = (m[a.gradeId] || 0) + 1; });
    return m;
  }, [accounts]);
  const subjOfGrade = g => (g.subjects || []).map(k => SUBJECTS.find(s => s.key === k)).filter(Boolean);
  const inAny = useMemo(() => new Set((list || []).flatMap(g => g.subjects || [])), [list]);
  const orphans = SUBJECTS.filter(s => !inAny.has(s.key) && list && list.length);

  const run = async (fn, okMsg) => {
    try { await fn(); notify(okMsg); await load(); } catch (e) { notify(cloud.friendlyError(e), 'err'); }
  };

  return (
    <main className="container users-page">
      <Breadcrumb items={[{ label: 'المواد', href: '#/' }, { label: 'الصف الدراسي' }]} />
      <div className="card-head">
        <h1 className="h1s"><Icon name="grade" size={24} className="ic" /> الصف الدراسي</h1>
        <button className="btn primary" onClick={() => setGradeModal({})}><Icon name="plus" size={16} /> صف جديد</button>
      </div>
      <p className="muted">كل صف له مواده الخاصة: ضيف الصف وبعدين ضيف مواده من تحته. لما تختار الصف للمستخدم هتظهر له مواد صفّه بس.</p>
      {err && <p className="err-text" role="alert">{err}</p>}
      {list === null && <p className="muted">جاري التحميل...</p>}

      <div className="exams-list">
        {(list || []).map(g => {
          const subs = subjOfGrade(g);
          return (
            <article key={g.id} className="card" style={{ display: 'block' }}>
              <div className="exam-item" style={{ padding: 0, boxShadow: 'none', border: 0 }}>
                <div className="ei-main">
                  <h3>{g.name} <span className="count">{counts[g.id] || 0} مستخدم</span> <span className="count">{subs.length} مادة</span></h3>
                </div>
                <div className="ei-actions">
                  <button className="btn" onClick={() => setSubjModal({ grade: g })}><Icon name="plus" size={16} /> مادة</button>
                  <button className="icon-btn" aria-label={'تعديل اسم ' + g.name} title="تعديل اسم الصف" onClick={() => setGradeModal(g)}><Icon name="edit" size={18} /></button>
                  <button className="icon-btn danger" aria-label={'حذف ' + g.name} title="حذف الصف" onClick={() => setDelGrade(g)}><Icon name="trash" size={18} /></button>
                </div>
              </div>
              <div style={{ marginTop: 8 }}>
                {subs.map(s => <SubjectRow key={s.key} s={s} onEdit={x => setSubjModal({ grade: g, subject: x })} onDelete={setDelSubj} />)}
                {!subs.length && <p className="muted small" style={{ margin: '8px 0 0' }}>لسه مفيش مواد في الصف ده. اضغط «مادة» لإضافة أول مادة.</p>}
              </div>
            </article>
          );
        })}
        {list && list.length === 0 && !err && <p className="muted">لسه مفيش صفوف. اضغط «صف جديد» عشان تضيف أول صف.</p>}
      </div>

      {orphans.length > 0 && (
        <>
          <h2 className="section-title">مواد من غير صف</h2>
          <p className="muted small">المواد دي مش تابعة لأي صف. تقدر تحذفها أو تعدّلها.</p>
          <article className="card" style={{ display: 'block' }}>
            {orphans.map(s => <SubjectRow key={s.key} s={s} onEdit={x => setSubjModal({ grade: null, subject: x })} onDelete={setDelSubj} />)}
          </article>
        </>
      )}

      {gradeModal && <GradeModal grade={gradeModal.id ? gradeModal : null} list={list || []} onClose={() => setGradeModal(null)}
        onSaved={async n => {
          const g = gradeModal;
          setGradeModal(null);
          await run(() => cloud.saveGrade({ id: g.id, name: n, subjects: g.id ? g.subjects || [] : [] }), g.id ? 'اتحفظ الصف' : 'اتضاف الصف، ضيف مواده من تحته');
        }} />}

      {subjModal && <SubjectModal subject={subjModal.subject || null} gradeName={subjModal.grade && subjModal.grade.name}
        siblings={subjModal.grade ? subjOfGrade(subjModal.grade) : SUBJECTS} onClose={() => setSubjModal(null)}
        onSaved={async (label, accent) => {
          const { grade, subject } = subjModal;
          setSubjModal(null);
          await run(() => (subject ? cloud.saveSubject({ key: subject.key, label, accent }) : cloud.addGradeSubject(grade, { label, accent })), subject ? 'اتحفظت المادة' : 'اتضافت المادة');
        }} />}

      {delGrade && (
        <Modal title="حذف الصف" onClose={() => setDelGrade(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDelGrade(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={async () => { const g = delGrade; setDelGrade(null); await run(() => cloud.deleteGrade(g.id), 'اتحذف الصف'); }}>احذف</button>
          </>}>
          <p>هتحذف «<b>{delGrade.name}</b>» ومعاه كل مواده.</p>
          {counts[delGrade.id] > 0 && <p className="muted small">{counts[delGrade.id]} مستخدم في الصف ده هيبقوا من غير صف ومن غير مواد، وتقدر تدّيهم صف تاني من صفحة «المستخدمون».</p>}
          <p className="muted small">الأسئلة والملفات اللي اتضافت على مواد الصف مابتتمسحش، لكن بتظهر للمالك تحت «ملفات قديمة بدون مادة».</p>
        </Modal>
      )}
      {delSubj && (
        <Modal title="حذف المادة" onClose={() => setDelSubj(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDelSubj(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={async () => { const s = delSubj; setDelSubj(null); await run(() => cloud.deleteSubject(s.key), 'اتحذفت المادة'); }}>احذف</button>
          </>}>
          <p>هتحذف «<b>{delSubj.label}</b>» وهتتشال من الصف ومن المستخدمين.</p>
          <p className="muted small">الأسئلة والملفات اللي اتضافت عليها مابتتمسحش، لكن بتظهر للمالك تحت «ملفات قديمة بدون مادة».</p>
        </Modal>
      )}
    </main>
  );
}
