/* الطباعة / حفظ PDF: ورقة الأسئلة + ورقة الإجابة (بابل شيت). بتتعمل بالطباعة من المتصفح (حفظ كـ PDF) عشان العربي والأشكال يطلعوا بجودة عالية */
import React, { useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal, cx, AuthCtx } from './ui.jsx';
import { LET } from './parser.js';
import { subjectMeta } from './store.js';
import { PaperHeader, PaperBody, PaperQuestion, toAr, gradeNameOf, orderedQs } from './paper.jsx';

/* ---------- ورقة الإجابة ---------- */
const Bub = ({ l, on }) => <i className={cx('bb', on && 'on', l == null && 'sm')}>{l}</i>;
const SEAT_COLS = 7;
const ROW_LABELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0];
const FIRST_ROWS = 26;
const NEXT_ROWS = 36;

function SheetHead({ job }) {
  return (
    <div className="bs-head">
      <div className="bs-info">
        <div className="bs-title">ورقة الإجابة · {job.name}</div>
        <div className="bs-line"><b>اسم الطالب</b><span /></div>
        <div className="bs-line"><b>اسم المدرسة</b><span /></div>
        <div className="bs-line"><b>الإدارة التعليمية</b><span /></div>
        <div className="bs-line"><b>اسم المادة</b><span className="fill">{job.subject}{job.grade ? ' · ' + job.grade : ''}</span></div>
        <div className="bs-line"><b>رقم النموذج</b><span className="bs-model">{LET.slice(0, 4).map(l => <Bub key={l} l={l} />)}</span></div>
        <div className="bs-note">تعليمات الإجابة: ظلّل الدائرة المعبّرة عن إجابتك بالكامل هكذا <Bub on /> ولا يُعتد بأي علامة أخرى.</div>
        <div className="bs-sign"><div>توقيع الطالب ثلاثيًا</div><div>توقيع الملاحظ ١</div><div>توقيع الملاحظ ٢</div></div>
      </div>
      <div className="bs-seat">
        <div className="bs-seat-t">رقم جلوس الطالب</div>
        <div className="bs-seat-g">
          <span />
          {Array.from({ length: SEAT_COLS }, (_, c) => <span key={c} className="bs-box" />)}
          {ROW_LABELS.map(d => (
            <React.Fragment key={d}>
              <span className="bs-dl">{toAr(d)}</span>
              {Array.from({ length: SEAT_COLS }, (_, c) => <Bub key={c} />)}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BubbleSheet({ job, brk }) {
  const mcq = job.qs.map((q, i) => ({ q, i })).filter(x => x.q.type === 'mcq');
  const K = Math.min(LET.length, Math.max(4, ...mcq.map(x => x.q.options.length)));
  /* الصفحة الأولى فيها الرأس (عمودين × 26)، والباقي عمودين × 36 */
  const pages = [mcq.slice(0, FIRST_ROWS * 2)];
  for (let s = FIRST_ROWS * 2; s < mcq.length; s += NEXT_ROWS * 2) pages.push(mcq.slice(s, s + NEXT_ROWS * 2));
  return pages.map((items, p) => {
    const R = p === 0 ? FIRST_ROWS : NEXT_ROWS;
    const cols = [items.slice(0, R), items.slice(R, R * 2)];
    return (
      <section key={p} className={cx('bs', (p > 0 || brk) && 'brk')}>
        {p === 0
          ? <SheetHead job={job} />
          : <div className="bs-mini"><b>ورقة الإجابة (تابع) · {job.name}</b><span>اسم الطالب: <i /></span><span>رقم الجلوس: <i /></span></div>}
        <div className="bs-grid" style={{ '--rows': R }}>
          {cols.map((col, c) => (
            <div key={c} className="bs-col">
              {col.map(({ i }) => (
                <div key={i} className="bs-row">
                  <span className="bs-n">{toAr(i + 1)}</span>
                  {Array.from({ length: K }, (_, k) => <Bub key={k} l={LET[k]} />)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>
    );
  });
}

/* ---------- ملف الطباعة ---------- */
export function PrintDoc({ job }) {
  return (
    <div className="pd">
      {job.parts !== 'sheet' && (
        <table className="pd-tbl">
          <thead><tr><td><div className="pd-run"><span>{job.name}</span><span>{[job.subject, job.grade].filter(Boolean).join(' · ')}</span></div></td></tr></thead>
          <tbody><tr><td>
            <PaperHeader print name={job.name} subject={job.subject} grade={job.grade} count={job.qs.length} />
            <div className={cx('pd-qs', job.cols === 2 && 'cols2')}>
              <PaperBody qs={job.qs} renderQ={(q, i) => <PaperQuestion key={i} q={q} i={i} print narrow={job.cols === 2} />} />
            </div>
          </td></tr></tbody>
        </table>
      )}
      {job.parts !== 'paper' && <BubbleSheet job={job} brk={job.parts === 'both'} />}
    </div>
  );
}

let emit = null;
/* job: {name, subjectKey, grade, qs, parts:'both'|'paper'|'sheet'} */
export function startPrint(job) {
  const meta = subjectMeta(job.subjectKey);
  if (emit) emit({ ...job, subject: meta ? meta.label : '', qs: orderedQs(job.qs), at: Date.now() });
}

export function PrintHost() {
  const [job, setJob] = useState(null);
  useEffect(() => { emit = setJob; return () => { emit = null; }; }, []);
  useEffect(() => {
    if (!job) return undefined;
    let dead = false;
    const done = () => setJob(null);
    (async () => {
      /* الخط مابيتحمّلش وهو مخفي على الشاشة، فبنطلبه صراحة قبل الطباعة */
      try { await Promise.all(['400', '600', '700'].map(w => document.fonts.load(w + ' 12pt "Noto Naskh Arabic"', 'أبجد'))); await document.fonts.ready; } catch { /* مش مشكلة */ }
      await new Promise(r => setTimeout(r, 250));
      const imgs = [...document.querySelectorAll('#print-root img')];
      await Promise.race([
        Promise.all(imgs.map(im => (im.complete ? null : new Promise(r => { im.onload = r; im.onerror = r; })))),
        new Promise(r => setTimeout(r, 4000)),
      ]);
      if (dead) return;
      window.addEventListener('afterprint', done, { once: true });
      window.print();
    })();
    return () => { dead = true; window.removeEventListener('afterprint', done); };
  }, [job]);
  if (!job) return null;
  return createPortal(<div id="print-root" dir="rtl"><PrintDoc job={job} /></div>, document.body);
}

/* ---------- نافذة التصدير ---------- */
export function ExportModal({ name, subjectKey, qs, onClose }) {
  const { grades } = useContext(AuthCtx);
  const [parts, setParts] = useState('both');
  const [cols2, setCols2] = useState(false);
  const nMcq = qs.filter(q => q.type === 'mcq').length;
  const OPTS = [
    ['both', 'ورقة الأسئلة + ورقة الإجابة', 'الامتحان وبعده البابل شيت في نفس الملف'],
    ['paper', 'ورقة الأسئلة فقط', 'الامتحان بشكل ورقة للطباعة'],
    ['sheet', 'ورقة الإجابة فقط (بابل شيت)', 'ملف منفصل لنموذج الإجابة'],
  ].filter(o => nMcq > 0 || o[0] === 'paper');
  const go = () => { onClose(); startPrint({ name, subjectKey, grade: gradeNameOf(grades, subjectKey), qs, cols: cols2 ? 2 : 1, parts: nMcq > 0 ? parts : 'paper' }); };
  return (
    <Modal title="طباعة / تصدير PDF" onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={go} data-autofocus>طباعة / حفظ PDF</button>
      </>}>
      <p className="muted small" style={{ marginTop: 0 }}>«{name}» · {qs.length} سؤال{nMcq ? ` (${nMcq} اختياري في ورقة الإجابة)` : ''}</p>
      <div className="exp-opts" role="radiogroup">
        {OPTS.map(([v, t, d]) => (
          <label key={v} className={cx('opt', parts === v && 'sel')}>
            <input type="radio" name="expparts" checked={parts === v} onChange={() => setParts(v)} />
            <span className="ot"><b>{t}</b><br /><span className="muted small">{d}</span></span>
          </label>
        ))}
      </div>
      {parts !== 'sheet' && (
        <label className="check" style={{ marginBottom: 10 }}><input type="checkbox" checked={cols2} onChange={e => setCols2(e.target.checked)} />
          <span>أسئلة في عمودين <span className="muted small">(بيوفّر ورق وصفحات)</span></span></label>
      )}
      <p className="muted small">هتفتح نافذة الطباعة: اطبع على ورق، أو اختار الطابعة «حفظ كـ PDF» عشان تنزّل الملف.</p>
    </Modal>
  );
}
