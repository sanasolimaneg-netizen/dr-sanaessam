import { Preview } from './examkit.jsx';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, cx } from './ui.jsx';
import * as cloud from './cloud.js';
import { useSession } from './store.js';
import { parseBank, readFigureFiles } from './bankjson.js';
import { useFigs, uploadFigures } from './figs.js';
import { mergeLessonBank, removeLesson, lessonRows, CATS, catOf, usage, planCats, buildExam } from './lbank.js';

const sortKey = k => String(k).split(/[^0-9]+/).filter(Boolean).map(Number);
const cmpKey = (a, b) => {
  const x = sortKey(a.key); const y = sortKey(b.key);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return String(a.key).localeCompare(String(b.key));
};
/* رسالة عربي من الموقع نفسه: أخطاء السيرفر بتتترجم، وأي رسالة إنجليزي خام بتتبدّل برسالة عامة */
const errText = e => {
  if (e && e.code) return cloud.friendlyError(e);
  const m = e && e.message;
  return m && /[\u0600-\u06FF]/.test(m) ? m : 'حصلت مشكلة في الرفع، جرّب تاني.';
};
const readJson = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(f); });

/* ---------- استيراد بنك دروس (للمالك) ---------- */
function ImportBank({ subject, lib, commit, notify }) {
  const { map: have } = useFigs();
  const [reset, setReset] = useState(0);
  const [bank, setBank] = useState(null); /* {name, parsed} */
  const [figs, setFigs] = useState(null); /* {figs, skipped} */
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false); /* لسه بيقرا/بيصغّر ملفات الأشكال */
  const [status, setStatus] = useState(null); /* {kind:'work'|'ok'|'err', title, text, retry} */

  const pickJson = async e => {
    const f = e.target.files && e.target.files[0];
    setStatus(null);
    if (!f) { setBank(null); return; }
    try { setBank({ name: f.name, parsed: parseBank(await readJson(f)) }); } catch { setBank({ name: f.name, parsed: { error: 'مقدرتش أقرا الملف.' } }); }
  };
  const pickFigs = async e => {
    const files = e.target.files;
    if (!files || !files.length) return;
    setStatus({ kind: 'work', title: 'بيتجهّز الأشكال…', text: 'بقرا الملفات وبصغّر أي صورة أكبر من الحد.' });
    setReading(true);
    try {
      const r = await readFigureFiles(files);
      setFigs(p => ({ figs: { ...(p ? p.figs : {}), ...r.figs }, skipped: r.skipped }));
      if (r.failed && r.failed.length) setStatus({ kind: 'err', title: 'في أشكال مقدرتش أجهّزها', text: `الصور دي مقدرتش أصغّرها للحد المسموح: ${r.failed.join('، ')}. الباقي اتجهّز عادي.` });
      else setStatus(null);
    } catch { setStatus({ kind: 'err', title: 'مقدرتش أقرا ملفات الأشكال', text: 'جرّب تختارها تاني، أو تأكد إنها svg أو png أو jpg.' }); }
    setReading(false);
  };
  /* إلغاء: بيقفل الرسالة وبيمسح اللي اتختار (الأسئلة والأشكال) عشان تبدأ من الأول */
  const cancel = () => { setStatus(null); setBank(null); setFigs(null); setReset(r => r + 1); };

  const p = bank && bank.parsed;
  const ok = p && !p.error;
  const stats = useMemo(() => {
    if (!ok) return null;
    const mcq = p.qs.filter(q => q.type === 'mcq').length;
    const withFig = p.qs.filter(q => q.fig || (q.optFigs && q.optFigs.some(Boolean))).length;
    const mine = figs ? figs.figs : {};
    const missing = p.figIds.filter(id => !(id in mine) && !(id in have));
    const extra = Object.keys(mine).filter(id => !p.figIds.includes(id)).length;
    return { mcq, essay: p.qs.length - mcq, withFig, missing, extra, nFigs: Object.keys(mine).length };
  }, [ok, p, figs, have]);

  const run = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try {
      let upN = 0;
      if (figs && Object.keys(figs.figs).length) {
        setStatus({ kind: 'work', title: 'بيترفع…', text: `بيترفع ${Object.keys(figs.figs).length} شكل، متقفلش الصفحة.` });
        const total = Object.keys(figs.figs).length;
        await uploadFigures(figs.figs, (i, n) => setStatus({ kind: 'work', title: 'بيترفع…', text: `بيترفع ${total} شكل${n > 1 ? ` (دفعة ${i} من ${n})` : ''}، متقفلش الصفحة.` }));
        upN = total;
      }
      setStatus({ kind: 'work', title: 'بيتحفظ…', text: 'بحفظ الأسئلة.' });
      const m = mergeLessonBank(lib, subject, p);
      if (!commit(m.lib)) {
        setStatus({ kind: 'err', title: 'مقدرتش أحفظ الأسئلة', text: `${upN ? 'الأشكال اترفعت، بس ' : ''}المتصفح مش سامح بالحفظ على الجهاز. فضّي مساحة أو غيّر إعدادات الخصوصية وجرّب تاني.`, retry: true });
        setBusy(false); return;
      }
      setStatus({
        kind: 'ok', title: 'تم الاستيراد بنجاح',
        lines: [
          `${p.qs.length} سؤال`,
          `${stats.mcq} اختياري`,
          `${stats.essay} مقالي`,
          `${stats.withFig} له شكل`,
          `${m.added} جديد`,
          ...(m.updated ? [`${m.updated} اتحدّث`] : []),
          ...(upN ? [`${upN} شكل اترفع`] : []),
        ],
      });
      setBank(null); setFigs(null); setReset(r => r + 1);
    } catch (e) {
      setStatus({ kind: 'err', title: 'الرفع فشل', text: errText(e), retry: true });
    }
    setBusy(false);
  };

  return (
    <section className="card lb-import">
      <h2 className="lb-h">استيراد بنك دروس</h2>
      <p className="muted small">ارفع ملف الأسئلة (JSON) وفولدر الصور أو ملف الصور اللي اتسلّموا مع الدفعة. الأسئلة بتتحفظ بالدرس مش بالصفحة، والأشكال بتتخزن أونلاين وبتظهر لكل المستخدمين جوه الأسئلة. لو الدفعة اتستوردت قبل كده، الأسئلة بنفس الأرقام بتتحدّث ومابتتكررش.</p>
      <div className="grid2" key={reset}>
        <div className="field">
          <label htmlFor="lbJson">ملف الأسئلة</label>
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> اختيار ملف JSON
            <input id="lbJson" type="file" accept=".json,application/json" onChange={pickJson} />
          </label>
          {bank && <span className="muted small">{bank.name}</span>}
        </div>
        <div className="field">
          <label>الصور</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> فولدر الصور
              <input type="file" webkitdirectory="" directory="" multiple onChange={pickFigs} />
            </label>
            <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> ملف الصور
              <input type="file" accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg" multiple onChange={pickFigs} />
            </label>
          </div>
          {figs && <span className="muted small">{Object.keys(figs.figs).length} شكل جاهز للرفع{figs.skipped ? ` · ${figs.skipped} ملف تاني اتجاهل` : ''}</span>}
        </div>
      </div>

      {p && p.error && <div className="diag err" role="status"><p>{p.error}</p></div>}
      {ok && (
        <div className={cx('diag', stats.missing.length || p.problems.length ? 'warn' : 'ok')} role="status">
          <div className="chips">
            <span className="chip"><b>{p.qs.length}</b> سؤال</span>
            <span className="chip"><b>{stats.mcq}</b> اختياري</span>
            <span className="chip"><b>{stats.essay}</b> مقالي</span>
            <span className="chip"><b>{p.lessons.length}</b> درس</span>
            <span className="chip"><b>{stats.withFig}</b> سؤال بشكل</span>
          </div>
          {stats.missing.length > 0 && <p>ناقص {stats.missing.length} شكل مش في ملف الصور ولا مرفوع قبل كده ({stats.missing.slice(0, 6).join('، ')}{stats.missing.length > 6 ? '…' : ''}). الأسئلة دي هتظهر من غير شكل لحد ما ترفعيه.</p>}
          {stats.extra > 0 && <p>{stats.extra} شكل في ملف الصور مفيش سؤال في الملف بيشاور عليه، وهيترفع برضه.</p>}
          {p.problems.length > 0 && <p>{p.problems.length} سؤال مش هيتستورد: {p.problems.slice(0, 4).join(' · ')}{p.problems.length > 4 ? '…' : ''}</p>}
          {!stats.missing.length && !p.problems.length && <p>كل حاجة جاهزة للاستيراد.</p>}
        </div>
      )}
      {status && (
        <div className={cx('diag', status.kind === 'err' && 'err', status.kind === 'ok' && 'ok')} role={status.kind === 'err' ? 'alert' : 'status'}>
          <p><b>{status.title}</b></p>
          {status.text && <p>{status.text}</p>}
          {status.lines && <div className="chips" style={{ marginTop: 8 }}>{status.lines.map((l, i) => <span className="chip" key={i}>{l}</span>)}</div>}
          {status.kind === 'err' && (
            <div className="save-row" style={{ marginTop: 10, paddingTop: 0, border: 0 }}>
              {status.retry && <button type="button" className="btn primary sm" onClick={run} disabled={busy}>إعادة المحاولة</button>}
              <button type="button" className="btn ghost sm" onClick={cancel}>إلغاء</button>
            </div>
          )}
          {status.kind === 'ok' && (
            <div className="save-row" style={{ marginTop: 10, paddingTop: 0, border: 0 }}>
              <button type="button" className="btn ghost sm" onClick={() => setStatus(null)}>تمام</button>
            </div>
          )}
        </div>
      )}
      <div className="save-row">
        <button className="btn primary lg" onClick={run} disabled={!ok || busy}>
          <Icon name="check" size={18} /> {busy ? 'بيتم الاستيراد…' : 'استيراد'}
        </button>
      </div>
    </section>
  );
}

/* ---------- الدروس وإنشاء امتحان بالدروس ---------- */
const DEF = { keys: [], cats: [], total: '', essay: '', per: {}, perCat: {}, shuffleOpts: true };

function Lessons({ subject, meta, bank, isOwner, canExam, commitLib, lib, onCreate, defaultName, exams }) {
  const [o0, setO] = useSession('lb2_' + subject, DEF);
  const o = { ...DEF, ...o0 };
  const rows = useMemo(() => lessonRows(bank).sort(cmpKey), [bank]);
  const used = useMemo(() => usage(exams), [exams]);
  const [name, setName] = useState('');
  const [del, setDel] = useState(null);
  const [list, setList] = useState(null);
  const [type, setType] = useState('all');
  const dd = useRef(null);
  /* القايمة المنسدلة بتتقفل لما تدوس براها */
  useEffect(() => {
    const close = e => { const d = dd.current; if (d && d.open && !d.contains(e.target)) d.open = false; };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);
  const keys = rows.map(r => r.key).filter(k => o.keys.includes(k));
  const byType = CATS.some(c => +o.perCat[c] > 0);
  const cats = byType ? CATS.filter(c => +o.perCat[c] > 0) : o.cats.length ? o.cats : CATS;
  const qs = (bank && bank.qs) || [];
  const avail = (k, c) => qs.filter(q => (k ? q.lesson === k : keys.includes(q.lesson)) && c.includes(catOf(q)));
  const plan = useMemo(() => planCats({ qs: type === 'all' ? qs : qs.filter(q => q.type === type) }, { ...o, keys, total: o.total === '' ? 30 : o.total }, used), [bank, type, used, JSON.stringify(o)]);
  const flip = (list, v) => (list.includes(v) ? list.filter(x => x !== v) : [...list, v]);
  const set = p => setO({ ...o, ...p });
  const num = v => (v === '' ? '' : Math.max(0, Math.min(500, parseInt(v, 10) || 0)));
  const n = plan.picked.length;
  const title = r => [r.chapter, r.from ? `ص${r.from}${r.to ? '–' + r.to : ''}` : ''].filter(Boolean).join('، ');

  const createNow = chosen => {
    if (onCreate(name, buildExam(chosen, o.shuffleOpts))) {
      /* بعد عمل الامتحان الأرقام والاختيارات بتتمسح */
      setO({ ...DEF, shuffleOpts: o.shuffleOpts }); setType('all'); setList(null); setName('');
    }
  };

  if (!rows.length) return <section className="card"><p className="muted">مفيش دروس في البنك لسه.</p></section>;
  if (list) return <Preview list={list} pool={qs.filter(q => cats.includes(catOf(q)))} onChange={setList} onBack={() => setList(null)}
    same={(a, b) => a.lesson === b.lesson && a.type === b.type && catOf(a) === catOf(b)}
    onCreate={() => createNow(list)} />;
  return (
    <div className="xb">
      <div className="xb-main">
        <section className="card">
          <h2 className="lb-h">١. الدروس</h2>
          <details className="dd" ref={dd}>
            <summary>{!keys.length ? 'اختار الدروس' : keys.length === rows.length ? 'كل الدروس محددة' : keys.length === 1 ? rows.find(r => r.key === keys[0]).name : `${keys.length} دروس محددة`}</summary>
            <div className="dd-panel">
              <label className="dd-row dd-all"><input type="checkbox" checked={keys.length === rows.length} onChange={() => set({ keys: keys.length === rows.length ? [] : rows.map(r => r.key) })} /><b>كل الدروس</b></label>
              {rows.map(r => {
                const mine = qs.filter(q => q.lesson === r.key);
                const fresh = mine.filter(q => !used.has(q.lesson + '\u0001' + q.bid)).length;
                return (
                  <div key={r.key} className="dd-item">
                    <label className="dd-row">
                      <input type="checkbox" checked={keys.includes(r.key)} onChange={() => set({ keys: flip(keys, r.key) })} />
                      <span><b>{r.name}</b><span className="muted small">{[title(r), `متاح ${mine.filter(q => cats.includes(catOf(q))).length}`, `جديد ${fresh}`].filter(Boolean).join(' · ')}</span></span>
                    </label>
                    {isOwner && <button type="button" className="icon-btn danger" onClick={() => setDel(r)} aria-label={'حذف درس ' + r.name}><Icon name="trash" size={18} /></button>}
                  </div>
                );
              })}
            </div>
          </details>
          {canExam && !byType && keys.length > 0 && (
            <ul className="plain dd-picked">
              {rows.filter(r => keys.includes(r.key)).map(r => (
                <li key={r.key}>
                  <span>{r.name}</span>
                  <input type="number" min="0" aria-label={'عدد أسئلة ' + r.name} placeholder={String(plan.per[r.key] || 0)} value={o.per[r.key] ?? ''} onChange={e => set({ per: { ...o.per, [r.key]: num(e.target.value) } })} />
                </li>
              ))}
            </ul>
          )}
        </section>
        {canExam && (
          <section className="card">
            <h2 className="lb-h">٢. نوع الأسئلة</h2>
            <div className="xb-cats">
              {CATS.map((c, i) => {
                const have = avail(null, [c]).filter(q => type === 'all' || q.type === type).length;
                const on = byType ? +o.perCat[c] > 0 : o.cats.includes(c);
                return (
                  <div key={c} className="xb-catbox">
                    <button type="button" className={cx('xb-cat', 'c' + i, on && 'on')} aria-pressed={on} disabled={byType} onClick={() => set({ cats: flip(o.cats, c) })}>
                      <b>{c}</b>{keys.length > 0 && <span>{have} متاح</span>}
                    </button>
                    <input type="number" min="0" max={have} aria-label={'عدد أسئلة ' + c} placeholder="العدد" value={o.perCat[c] ?? ''} onChange={e => set({ perCat: { ...o.perCat, [c]: num(e.target.value) } })} />
                  </div>
                );
              })}
            </div>
            <p className="muted small">اكتب العدد تحت كل نوع، والنوع اللي تسيبه فاضي مش هينزل. ولو سبتهم كلهم فاضيين يتوزع الإجمالي على الأنواع المختارة.</p>
          </section>
        )}
      </div>
      {canExam && (
        <aside className="card xb-side">
          <h2 className="lb-h">٣. عدد الأسئلة</h2>
          <label className="field">الإجمالي<input type="number" min="0" disabled={byType} placeholder="30" value={byType ? CATS.reduce((a, c) => a + (+o.perCat[c] || 0), 0) : o.total} onChange={e => set({ total: num(e.target.value) })} /></label>
          <label className="field">النوع<select value={type} onChange={e => { setType(e.target.value); set({ essay: '' }); }}><option value="all">اختياري ومقالي</option><option value="mcq">اختياري بس</option><option value="essay">مقالي بس</option></select></label>
          {!byType && <label className="field">منهم مقالي<input type="number" min="0" value={o.essay} placeholder="تلقائي" onChange={e => set({ essay: num(e.target.value) })} /></label>}
          {keys.length > 0 && <>
          <div className="xb-mix">{CATS.map((c, i) => <span key={c} className={'c' + i} style={{ flex: plan.picked.filter(q => catOf(q) === c).length }} />)}</div>
          <ul className="plain">{CATS.map(c => <li key={c} className="xb-line"><span>{c}</span><b>{plan.picked.filter(q => catOf(q) === c).length}</b></li>)}</ul>
          <p><b>{n}</b> سؤال، منهم <b>{plan.picked.filter(q => q.type !== 'mcq').length}</b> مقالي</p>
          {plan.repeats > 0 && <p className="diag warn">{plan.repeats} سؤال ظهر في امتحان قبل كده.</p>}
          {plan.notes.map(x => <p key={x.k || x.cat} className="diag warn">{x.cat || rows.find(r => r.key === x.k).name}: {x.add ? `اتكمل ${x.add} من «أفكار». ` : ''}{x.short ? `ناقص ${x.short} سؤال.` : ''}</p>)}
          </>}
          {!keys.length && <p className="muted">اختار درس واحد على الأقل.</p>}
          <label className="check"><input type="checkbox" checked={o.shuffleOpts} onChange={e => set({ shuffleOpts: e.target.checked })} /><span>خلط ترتيب الاختيارات</span></label>
          <label className="field">اسم الامتحان<input type="text" value={name} placeholder={defaultName} onChange={e => setName(e.target.value)} /></label>
          <div className="xb-actions">
            <button type="button" className="btn primary lg" disabled={!n} onClick={() => createNow(plan.picked)}><Icon name="plus" size={18} /> إنشاء الامتحان</button>
            <button type="button" className="btn ghost lg" disabled={!n} onClick={() => setList(plan.picked)}>راجع الأسئلة الأول (اختياري)</button>
          </div>
        </aside>
      )}
      {canExam && n > 0 && (
        <div className="startbar">
          <div className="sb-text"><b>{keys.length}</b> درس محدد، {n} سؤال</div>
          <button type="button" className="btn primary" onClick={() => createNow(plan.picked)}>إنشاء الامتحان</button>
        </div>
      )}
      {del && (
        <Modal title="حذف درس من البنك" onClose={() => setDel(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDel(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={() => { commitLib(removeLesson(lib, subject, del.key)); setDel(null); }}>حذف</button>
          </>}>
          <p>هيتحذف درس «{del.name}» بكل أسئلته ({del.mcq + del.essay}) من البنك. الامتحانات اللي اتعملت قبل كده مش هتتأثر.</p>
        </Modal>
      )}
    </div>
  );
}

export function LessonBankTab({ subject, meta, lib, bank, commit, notify, isOwner, canExam, onCreate, defaultName, exams }) {
  return (
    <div className="lb">
      {isOwner && <ImportBank subject={subject} lib={lib} commit={commit} notify={notify} />}
      {(bank && bank.qs.length > 0) || !isOwner
        ? <Lessons subject={subject} meta={meta} bank={bank} isOwner={isOwner} canExam={canExam} commitLib={commit} lib={lib} onCreate={onCreate} defaultName={defaultName} exams={exams} />
        : null}
    </div>
  );
}
