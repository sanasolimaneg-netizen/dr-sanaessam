/* ورقة الامتحان: نفس المكوّنات بتتستخدم على الشاشة (للحل) وفي الطباعة / PDF */
import React from 'react';
import { cx } from './ui.jsx';
import { LET } from './parser.js';
import { QFig, OptBody } from './figview.jsx';

const AR = '٠١٢٣٤٥٦٧٨٩';
export const toAr = n => String(n).replace(/\d/g, d => AR[d]);
const ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'];

/* السنة الدراسية = الصف اللي المادة تابعة له */
export const gradeNameOf = (grades, subject) => {
  const g = (grades || []).find(x => (x.subjects || []).includes(subject));
  return g ? g.name : '';
};
/* الاختياري الأول وبعده المقالي (نفس ترتيب الحل) */
export const orderedQs = qs => [...qs.filter(q => q.type === 'mcq'), ...qs.filter(q => q.type !== 'mcq')];

/* اختيارات قصيرة = عمودين جنب بعض زي الورقة الحقيقية */
const compact = (q, narrow) => q.options.length <= 4 && q.options.every((o, k) => String(o || '').length <= (narrow ? 13 : 26) && !(q.optFigs && q.optFigs[k]));

/* تاريخ الامتحان بيتكتب ضمن بيانات الامتحان (بدل ما يطلع في أعلى الصفحة) */
export const fmtPaperDate = at => { try { return new Date(at || Date.now()).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }); } catch { return ''; } };

export function PaperHeader({ name, subject, grade, count, print, date }) {
  return (
    <header className="ph">
      {!print && <div className="ph-bar">{[grade, subject].filter(Boolean).join(' · ')}</div>}
      <h1 className="ph-title">{name}</h1>
      <div className="ph-meta">
        <span><b>المادة:</b>{subject}</span>
        {grade && <span><b>السنة الدراسية:</b>{grade}</span>}
        <span><b>عدد الأسئلة:</b>{toAr(count)}</span>
        {date && <span><b>التاريخ:</b>{date}</span>}
      </div>
      {print && (
        <div className="ph-fill">
          <span>اسم الطالب: <i /></span>
          <span>رقم الجلوس: <i /></span>
        </div>
      )}
      <hr className="ph-rule" />
    </header>
  );
}

export const PaperQuestion = React.memo(function PaperQuestion({ q, i, onAnswer, print, narrow }) {
  return (
    <section className="pq" id={print ? undefined : 'q-' + i} aria-label={'سؤال ' + (i + 1)}>
      <div className="pq-row">
        <span className="pq-n">{toAr(i + 1)}-</span>
        <div className="pq-body">
          <div className="pq-t">{q.q}</div>
          <QFig q={q} print={print} />
          {q.type === 'mcq' ? (
            <div className={cx('pq-opts', compact(q, narrow) && 'two')} role={print ? undefined : 'radiogroup'} aria-label={'اختيارات سؤال ' + (i + 1)}>
              {q.options.map((o, k) => (
                <label key={k} className={cx('pq-opt', !print && q.user === k && 'sel')}>
                  {!print && <input type="radio" name={'q' + i} checked={q.user === k} onChange={() => onAnswer(i, k)} />}
                  <span className="pq-l" aria-hidden="true">{LET[k]}</span>
                  <span className="pq-ot"><OptBody q={q} k={k} print={print} /></span>
                </label>
              ))}
            </div>
          ) : print
            ? <div className="pq-lines" />
            : <textarea className="pq-essay" value={q.user || ''} onChange={e => onAnswer(i, e.target.value)} placeholder="اكتب إجابتك هنا" aria-label={'إجابة سؤال ' + (i + 1)} />}
        </div>
      </div>
    </section>
  );
});

/* الأسئلة بعناوين الأقسام: «السؤال الأول» للاختياري و«السؤال الثاني» للمقالي */
export function PaperBody({ qs, renderQ }) {
  const hasM = qs.some(q => q.type === 'mcq');
  const firstE = qs.findIndex(q => q.type !== 'mcq');
  return qs.map((q, i) => {
    let head = null;
    if (i === 0 && q.type === 'mcq') head = ['السؤال ' + ORD[0], 'اختر الإجابة الصحيحة من بين الإجابات المعطاة'];
    else if (i === firstE) head = ['السؤال ' + ORD[hasM ? 1 : 0], 'أجب عن الأسئلة الآتية'];
    return (
      <React.Fragment key={i}>
        {head && <div className="pq-sec"><b>{head[0]}</b> <span>{head[1]}</span></div>}
        {renderQ(q, i)}
      </React.Fragment>
    );
  });
}
