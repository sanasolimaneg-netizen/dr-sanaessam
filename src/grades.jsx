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

const colorAt = i => COLORS[(SUBJECTS.length + i) % COLORS.length];
const splitNames = t => t.split(/[\n,،؛;]+/).map(x => x.trim()).filter(Boolean);

/* إضافة مادة أو أكتر مرة واحدة تحت الصف: كل سطر مادة (اسم + لون). Enter بيضيف سطر جديد، واللصق من قايمة بيفصلها لسطور */
function AddSubjectsModal({ gradeName, siblings, onClose, onSaved }) {
  const rid = React.useRef(1);
  const mk = (name = '', i = 0) => ({ id: rid.current++, name, color: colorAt(i) });
  const [rows, setRows] = useState(() => [mk('', 0)]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const setRow = (id, patch) => setRows(r => r.map(x => (x.id === id ? { ...x, ...patch } : x)));
  const addRow = () => setRows(r => [...r, mk('', r.length)]);
  const paste = (id, e) => {
    const t = e.clipboardData.getData('text');
    if (!/[\n,،؛;]/.test(t)) return;
    e.preventDefault();
    const names = splitNames(t);
    setRows(r => {
      const i = r.findIndex(x => x.id === id);
      const cur = r[i];
      const added = names.slice(cur.name.trim() ? 0 : 1).map((n, k) => mk(n, r.length + k));
      const first = cur.name.trim() ? [cur] : [{ ...cur, name: names[0] }];
      return [...r.slice(0, i), ...first, ...added, ...r.slice(i + 1)];
    });
  };
  const filled = rows.filter(r => r.name.trim());
  const save = async () => {
    setErr('');
    if (!filled.length) return setErr('اكتب اسم مادة واحدة على الأقل.');
    const seen = new Set(siblings.map(s => s.label.trim()));
    for (const r of filled) {
      const n = r.name.trim();
      if (seen.has(n)) return setErr(`«${n}» مكررة أو موجودة في الصف ده.`);
      seen.add(n);
    }
    setBusy(true);
    try { await onSaved(filled.map(r => ({ label: r.name.trim(), accent: r.color }))); } catch (e) { setErr(cloud.friendlyError(e)); setBusy(false); }
  };
  return (
    <Modal title={'مواد جديدة' + (gradeName ? ' · ' + gradeName : '')} onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'استنى...' : filled.length > 1 ? `إضافة ${filled.length} مواد` : 'إضافة المادة'}</button>
      </>}>
      <div className="field">
        <label>أسماء المواد</label>
        <div className="subj-rows">
          {rows.map((r, i) => (
            <div key={r.id} className="row-inline">
              <input type="text" maxLength={40} value={r.name} aria-label={'اسم المادة ' + (i + 1)} {...(i === 0 ? { 'data-autofocus': true } : { autoFocus: true })}
                onChange={e => setRow(r.id, { name: e.target.value })} onPaste={e => paste(r.id, e)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (r.name.trim() && i === rows.length - 1) addRow(); } }}
                placeholder={i === 0 ? 'مثلًا: التاريخ' : 'مادة أخرى'} />
              <input type="color" value={r.color} onChange={e => setRow(r.id, { color: e.target.value })} aria-label={'لون المادة ' + (i + 1)} style={{ width: 44, height: 44, padding: 2, flex: '0 0 auto' }} />
              {rows.length > 1 && <button type="button" className="icon-btn danger" aria-label={'شيل السطر ' + (i + 1)} onClick={() => setRows(x => x.filter(y => y.id !== r.id))}><Icon name="close" size={18} /></button>}
            </div>
          ))}
        </div>
        <div className="row-inline" style={{ marginTop: 8 }}>
          <button type="button" className="btn ghost sm" onClick={addRow}><Icon name="plus" size={16} /> مادة أخرى</button>
        </div>
        <span className="muted small">اضغط Enter لإضافة سطر جديد، أو الصق قايمة مواد (كل مادة في سطر أو بينها فاصلة) وهتتوزّع لوحدها.</span>
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* تعديل اسم مادة ولونها */
function SubjectModal({ subject, siblings, onClose, onSaved }) {
  const [name, setName] = useState(subject.label);
  const [color, setColor] = useState(subject.accent);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    const n = name.trim();
    if (!n) return setErr('اكتب اسم المادة.');
    if (siblings.some(s => s.key !== subject.key && s.label.trim() === n)) return setErr('فيه مادة بنفس الاسم ده في الصف ده.');
    setBusy(true);
    try { await onSaved(n, color); } catch (e) { setErr(cloud.friendlyError(e)); setBusy(false); }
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
          <input id="sm-name" type="text" maxLength={40} value={name} data-autofocus onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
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
  const [open, setOpen] = useState(() => new Set());
  const toggleOpen = id => setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });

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
    try { const r = await fn(); notify(okMsg); await load(); return r; } catch (e) { notify(cloud.friendlyError(e), 'err'); }
  };
  /* تحريك صف لفوق أو لتحت: بنغيّر الشاشة فورًا وبعدين نحفظ الترتيب */
  const move = async (i, d) => {
    const j = i + d;
    if (!list || j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setList(next); setGrades(next);
    try { await cloud.reorderGrades(next.map(g => g.id)); } catch (e) { notify(cloud.friendlyError(e), 'err'); load(); }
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

      {list && list.length > 1 && (
        <p style={{ margin: '4px 0' }}>
          <button type="button" className="link small" onClick={() => setOpen(open.size === list.length ? new Set() : new Set(list.map(g => g.id)))}>{open.size === list.length ? 'طي الكل' : 'فتح الكل'}</button>
          <span className="muted small"> · الأسهم بتغيّر ترتيب الصفوف في الصفحة الرئيسية وفي كل مكان.</span>
        </p>
      )}
      <div className="exams-list">
        {(list || []).map((g, i) => {
          const subs = subjOfGrade(g);
          const isOpen = open.has(g.id);
          return (
            <article key={g.id} className="card acc-card">
              <div className="acc-top">
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <button className="icon-btn" aria-label={'تحريك ' + g.name + ' لفوق'} title="لفوق" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={18} /></button>
                  <button className="icon-btn" aria-label={'تحريك ' + g.name + ' لتحت'} title="لتحت" disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={18} /></button>
                </div>
                <button type="button" className="acc-toggle" aria-expanded={isOpen} aria-controls={'acc-' + g.id} onClick={() => toggleOpen(g.id)}>
                  <h3>{g.name} <span className="count">{counts[g.id] || 0} مستخدم</span> <span className="count">{subs.length} مادة</span></h3>
                  <Icon name="down" size={20} className="acc-chev" />
                </button>
              </div>
              {isOpen && (
                <div className="acc-body" id={'acc-' + g.id}>
                  <div className="acc-actions">
                    <button className="btn" onClick={() => setSubjModal({ grade: g })}><Icon name="plus" size={16} /> مواد</button>
                    <button className="btn" onClick={() => setGradeModal(g)}><Icon name="edit" size={16} /> اسم الصف</button>
                    <button className="icon-btn danger" aria-label={'حذف ' + g.name} title="حذف الصف" onClick={() => setDelGrade(g)}><Icon name="trash" size={18} /></button>
                  </div>
                  {subs.map(s => <SubjectRow key={s.key} s={s} onEdit={x => setSubjModal({ grade: g, subject: x })} onDelete={setDelSubj} />)}
                  {!subs.length && <p className="muted small" style={{ margin: '8px 0 0' }}>لسه مفيش مواد في الصف ده. اضغط «مواد» وضيف مادة أو أكتر مرة واحدة.</p>}
                </div>
              )}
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
          const r = await run(() => cloud.saveGrade({ id: g.id, name: n, subjects: g.id ? g.subjects || [] : [] }), g.id ? 'اتحفظ الصف' : 'اتضاف الصف، ضيف مواده من تحته');
          if (r && !g.id) setOpen(o => new Set([...o, r.id]));
        }} />}

      {subjModal && !subjModal.subject && <AddSubjectsModal gradeName={subjModal.grade && subjModal.grade.name}
        siblings={subjModal.grade ? subjOfGrade(subjModal.grade) : SUBJECTS} onClose={() => setSubjModal(null)}
        onSaved={async items => {
          const { grade } = subjModal;
          setSubjModal(null);
          await run(() => cloud.addGradeSubjects(grade, items), items.length > 1 ? `اتضافت ${items.length} مواد` : 'اتضافت المادة');
        }} />}
      {subjModal && subjModal.subject && <SubjectModal subject={subjModal.subject}
        siblings={subjModal.grade ? subjOfGrade(subjModal.grade) : SUBJECTS} onClose={() => setSubjModal(null)}
        onSaved={async (label, accent) => {
          const { subject } = subjModal;
          setSubjModal(null);
          await run(() => cloud.saveSubject({ key: subject.key, label, accent }), 'اتحفظت المادة');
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
