import React, { useState, useMemo } from 'react';
import { QFig } from './figview.jsx';

const shuffle = a => a.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(v => v[1]);
const pageKey = q => (q.src || '') + '|' + (q.page || '');
const qId = q => pageKey(q) + '|' + q.q;

/* عرض الأسئلة قبل الإنشاء مع تبديل أي سؤال */
export function Preview({ list, pool, same, onChange, onCreate, onBack }) {
  const swap = i => {
    const c = shuffle(pool.filter(q => !list.includes(q) && same(q, list[i])));
    if (c.length) onChange(list.map((q, j) => (j === i ? c[0] : q)));
  };
  return (
    <section className="card xb-main">
      <h2 className="lb-h">الأسئلة المختارة ({list.length})</h2>
      {list.map((q, i) => (
        <article key={i} className="xb-row">
          <div className="xb-q">
            <div className="pv-head"><span className="pv-n">{i + 1}</span><b>{q.q}</b></div>
            <QFig q={q} />
            {q.type === 'mcq' && <ul className="pv-opts">{q.options.map((o, k) => <li key={k}>{o}</li>)}</ul>}
          </div>
          <button type="button" className="btn ghost sm" disabled={!pool.some(x => !list.includes(x) && same(x, q))} onClick={() => swap(i)}>بدّل</button>
        </article>
      ))}
      <div className="xb-actions">
        <button type="button" className="btn primary lg" onClick={onCreate}>إنشاء الامتحان</button>
        <button type="button" className="btn ghost lg" onClick={onBack}>رجوع</button>
      </div>
    </section>
  );
}

/* امتحان من بنك الصفحات */
export function PagesExam({ qs, exams, opts, setOpts, onCreate, defaultName }) {
  const [total, setTotal] = useState('');
  const [essay, setEssay] = useState('');
  const [type, setType] = useState('all');
  const [name, setName] = useState('');
  const [list, setList] = useState(null);
  const [empty, setEmpty] = useState(false);
  const [mode, setMode] = useState('auto');
  const [per, setPer] = useState({ mcq: '', essay: '' });
  const [over, setOver] = useState({});
  const [comp, setComp] = useState({ mcq: '', essay: '' });
  /* القيم اللي بتتاخد لو الخانة فاضية */
  const perOf = t => (per[t] === '' ? { mcq: 2, essay: 0 }[t] : per[t]);
  const compOf = t => (comp[t] === '' ? { mcq: 20, essay: 0 }[t] : comp[t]);
  const inR = q => (!opts.pFrom || +q.page >= +opts.pFrom) && (!opts.pTo || +q.page <= +opts.pTo);
  const pool = useMemo(() => qs.filter(q => inR(q) && (type === 'all' || q.type === type)), [qs, type, opts.pFrom, opts.pTo]);
  const used = useMemo(() => {
    const m = new Map();
    (exams || []).forEach(e => e.qs.forEach(q => m.set(qId(q), (m.get(qId(q)) || 0) + 1)));
    return m;
  }, [exams]);
  const make = () => {
    const rank = a => shuffle(a).sort((x, y) => (used.get(qId(x)) || 0) - (used.get(qId(y)) || 0));
    /* نسبة وتناسب بين الصفحات: كل سؤال بياخد ترتيبه النسبي جوه صفحته */
    const spread = (a, n) => {
      const g = new Map();
      rank(a).forEach(q => g.set(pageKey(q), [...(g.get(pageKey(q)) || []), q]));
      return [...g.values()].flatMap(v => v.map((q, i) => ({ q, at: (i + 0.5) / v.length })))
        .sort((x, y) => x.at - y.at).slice(0, n).map(x => x.q);
    };
    const take = (a, n) => rank(a).slice(0, Math.max(0, +n || 0));
    const of = (a, t) => a.filter(q => q.type === t);
    if (mode === 'comp') return [...take(of(pool, 'mcq'), compOf('mcq')), ...take(of(pool, 'essay'), compOf('essay'))];
    if (mode === 'page') return pages.flatMap(([k, a]) => ['mcq', 'essay'].flatMap(t => take(of(a, t), over[k]?.[t] ?? perOf(t))));
    const n = Math.min(total === '' ? 30 : +total || 0, pool.length);
    if (essay === '' || type !== 'all') return spread(pool, n);
    const e = spread(pool.filter(q => q.type === 'essay'), Math.min(+essay || 0, n));
    return [...spread(pool.filter(q => q.type === 'mcq'), n - e.length), ...e];
  };
  const pages = [...pool.reduce((m, q) => m.set(pageKey(q), [...(m.get(pageKey(q)) || []), q]), new Map())]
    .sort((a, b) => (+a[1][0].page || 0) - (+b[1][0].page || 0));
  const create = (chosen = list) => {
    if (!chosen.length) return setEmpty(true);
    setEmpty(false);
    const sorted = [...chosen.filter(q => q.type === 'mcq'), ...chosen.filter(q => q.type !== 'mcq')];
    if (onCreate(name, sorted.map(q => ({ ...q, options: (q.options || []).slice(), user: null, self: null })), mode === 'comp')) {
      /* بعد عمل الامتحان الأرقام وأرقام الصفحات بتتمسح */
      setOpts(p => ({ ...p, pFrom: '', pTo: '' }));
      setTotal(''); setEssay(''); setType('all'); setMode('auto'); setPer({ mcq: '', essay: '' }); setComp({ mcq: '', essay: '' }); setOver({});
      setList(null); setName('');
    }
  };
  if (list) return <Preview list={list} pool={pool} onChange={setList} onCreate={() => create()} onBack={() => setList(null)}
    same={(a, b) => a.type === b.type && pageKey(a) === pageKey(b)} />;
  const num = set => e => set(e.target.value);
  return (
    <section className="card xb-side" id="pages-exam">
      <h2 className="lb-h">عمل امتحان من الصفحات</h2>
      <div className="xb-cats">
        <label className="field">من صفحة<input type="number" min="1" value={opts.pFrom || ''} onChange={e => setOpts(p => ({ ...p, pFrom: e.target.value }))} /></label>
        <label className="field">لصفحة<input type="number" min="1" value={opts.pTo || ''} onChange={e => setOpts(p => ({ ...p, pTo: e.target.value }))} /></label>
        <label className="field">طريقة العدد<select value={mode} onChange={num(setMode)}><option value="auto">عدد إجمالي موزع</option><option value="page">عدد لكل صفحة</option><option value="comp">امتحان شامل</option></select></label>
        {mode === 'auto' && <label className="field">عدد الأسئلة<input type="number" min="1" placeholder="30" value={total} onChange={num(setTotal)} /></label>}
        {['mcq', 'essay'].map(t => {
          const label = t === 'mcq' ? 'اختياري' : 'مقالي';
          if (mode === 'page') return <label key={t} className="field">{label} لكل صفحة<input type="number" min="0" placeholder={String(perOf(t))} value={per[t]} onChange={e => setPer({ ...per, [t]: e.target.value })} /></label>;
          if (mode === 'comp') return <label key={t} className="field">عدد ال{label}<input type="number" min="0" placeholder={String(compOf(t))} value={comp[t]} onChange={e => setComp({ ...comp, [t]: e.target.value })} /></label>;
          return null;
        })}
        <label className="field">النوع<select value={type} onChange={num(setType)}><option value="all">اختياري ومقالي</option><option value="mcq">اختياري بس</option><option value="essay">مقالي بس</option></select></label>
        {mode === 'auto' && type === 'all' && <label className="field">منهم مقالي<input type="number" min="0" placeholder="تلقائي" value={essay} onChange={num(setEssay)} /></label>}
      </div>
      {mode === 'page' && pages.map(([k, a]) => (
        <div key={k} className="xb-row">
          <span className="xb-q">صفحة {a[0].page || 'بدون رقم'} <span className="muted small">{a[0].src}</span></span>
          {['mcq', 'essay'].map(t => <input key={t} type="number" min="0" aria-label={(t === 'mcq' ? 'اختياري' : 'مقالي') + ' صفحة ' + a[0].page}
            title={t === 'mcq' ? 'اختياري' : 'مقالي'} placeholder={String(perOf(t))} value={over[k]?.[t] ?? ''}
            onChange={e => setOver({ ...over, [k]: { ...over[k], [t]: e.target.value === '' ? undefined : e.target.value } })} />)}
        </div>
      ))}
      <p className="muted">متاح {pool.length} سؤال. الاختيار عشوائي، وبيبدأ بالأسئلة اللي ما اتسحبتش.</p>
      <label className="field">اسم الامتحان<input type="text" value={name} placeholder={mode === 'comp' ? defaultName.replace('امتحان', 'امتحان شامل') : defaultName} onChange={num(setName)} /></label>
      {empty && <p className="diag warn">عدد الأسئلة المطلوب صفر، زوّد العدد وجرّب تاني.</p>}
      <div className="xb-actions">
        <button type="button" className="btn primary lg" disabled={!pool.length} onClick={() => create(make())}>إنشاء الامتحان</button>
        <button type="button" className="btn ghost lg" disabled={!pool.length} onClick={() => setList(make())}>راجع الأسئلة الأول (اختياري)</button>
      </div>
    </section>
  );
}
