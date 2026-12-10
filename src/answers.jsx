import React, { useMemo, useState } from 'react';
import { Modal, Icon, cx } from './ui.jsx';
import { LET } from './parser.js';
import { QFig, OptBody, Why } from './figview.jsx';

/* ---------- البحث في الأسئلة والإجابات: برقم السؤال أو بنص ---------- */
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const latinDigits = s => String(s || '').replace(/[٠-٩]/g, d => AR_DIGITS.indexOf(d));
/* توحيد الحروف العربية (التشكيل والألف والياء والتاء المربوطة) عشان البحث يلقط أي كتابة */
const norm = s => latinDigits(s).toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');

/* رقم (5) أو أرقام بينها / أو , أو مسافة (1/3/7) أو نطاق (5-8) أو خليط (1/4-6/9) → دالة بتطابق رقم السؤال، أو null لو البحث نص */
export function parseNumberQuery(raw) {
  const t = latinDigits(raw).trim();
  if (!t || !/^[\d\s\/,،\-–]+$/.test(t) || !/\d/.test(t)) return null;
  const ranges = [];
  for (const part of t.split(/[\s\/,،]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:[-–](\d+))?$/);
    if (!m) return null;
    const a = +m[1];
    const b = m[2] != null ? +m[2] : a;
    ranges.push([Math.min(a, b), Math.max(a, b)]);
  }
  return n => ranges.some(([a, b]) => n >= a && n <= b);
}

export function filterQuestions(qs, raw) {
  const rows = qs.map((q, i) => ({ q, n: i + 1 }));
  if (!String(raw || '').trim()) return rows;
  const byNum = parseNumberQuery(raw);
  if (byNum) return rows.filter(r => byNum(r.n));
  const words = norm(raw).split(/\s+/).filter(Boolean);
  return rows.filter(({ q }) => {
    const hay = norm([q.q, ...(q.options || []), q.exp, q.model].filter(Boolean).join(' '));
    return words.every(w => hay.includes(w));
  });
}

/* نافذة الإجابات: كل أسئلة الامتحان مع إجاباتها وشرحها، مع بحث بالرقم أو بالنص */
export function AnswersModal({ ex, onClose }) {
  const [term, setTerm] = useState('');
  const rows = useMemo(() => filterQuestions(ex.qs || [], term), [ex, term]);
  const total = (ex.qs || []).length;

  return (
    <Modal title={'إجابات: ' + ex.name} onClose={onClose} wide
      footer={<button className="btn primary" onClick={onClose}>تمام</button>}>
      <div className="ans-search">
        <div className="searchbox sm">
          <input type="search" value={term} data-autofocus onChange={e => setTerm(e.target.value)}
            placeholder="ابحث برقم السؤال (5 أو 2-6 أو 1/4/9) أو بنص من السؤال أو الإجابة" aria-label="بحث في الأسئلة والإجابات" />
          {term && <button className="icon-btn" onClick={() => setTerm('')} aria-label="مسح البحث"><Icon name="close" size={18} /></button>}
        </div>
        <div className="muted small" role="status">{rows.length === total ? `${total} سؤال` : `${rows.length} من ${total} سؤال`}</div>
      </div>
      {rows.length === 0 ? <p className="muted">مفيش سؤال مطابق للبحث.</p> : (
        <ol className="plain rv-list ans-list">
          {rows.map(({ q, n }) => (
            <li key={n} className="rv-item" id={'ans-' + n} value={n}>
              <div className="rv-q"><span className="qn">{n}</span> {q.q}
                <span className="muted small"> · {q.type === 'mcq' ? 'اختياري' : 'مقالي'}{q.page ? ' · صفحة ' + q.page : ''}</span>
              </div>
              <QFig q={q} />
              {q.type === 'mcq' ? (
                <div className="opts">
                  {(q.options || []).map((o, k) => {
                    const right = q.correct != null && k === q.correct;
                    return (
                      <React.Fragment key={k}>
                        <div className={cx('opt static', right && 'right')}>
                          <span className="l">{LET[k]}</span><span className="ot"><OptBody q={q} k={k} /></span>
                          <span className="mark">{right ? 'الإجابة الصحيحة' : ''}</span>
                        </div>
                        <Why q={q} k={k} />
                      </React.Fragment>
                    );
                  })}
                  {q.correct == null && <div className="muted small">مفيش إجابة صحيحة مسجلة للسؤال ده</div>}
                </div>
              ) : (
                <div className="exp model"><b>الإجابة النموذجية</b>{q.model || 'مفيش إجابة نموذجية مسجلة للسؤال ده'}</div>
              )}
              {q.exp && <div className="exp"><b>الشرح</b>{q.exp}</div>}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
