import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Modal, cx } from './ui.jsx';
import * as cloud from './cloud.js';
import { useSession } from './store.js';
import { parseBank, readFigureFiles } from './bankjson.js';
import { useFigs, uploadFigures } from './figs.js';
import { mergeLessonBank, removeLesson, lessonRows, planLessonCounts, planLessonExam } from './lbank.js';

const sortKey = k => String(k).split(/[^0-9]+/).filter(Boolean).map(Number);
const cmpKey = (a, b) => {
  const x = sortKey(a.key); const y = sortKey(b.key);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); }
  return String(a.key).localeCompare(String(b.key));
};
/* رسالة عربي من الموقع نفسه: أخطاء Firebase بتتترجم، وأي رسالة إنجليزي خام بتتبدّل برسالة عامة */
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
  const autoFor = useRef(null); /* آخر (ملف أسئلة + أشكال) بدأ الرفع التلقائي عليهم، عشان مايكررش بعد فشل */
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
        setStatus({ kind: 'work', title: 'بيترفع…', text: `بيترفع ${Object.keys(figs.figs).length} شكل على Firebase، متقفلش الصفحة.` });
        await uploadFigures(figs.figs); upN = Object.keys(figs.figs).length;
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
          `${p.qs.length} سؤال: ${stats.mcq} اختياري · ${stats.essay} مقالي`,
          `${stats.withFig} سؤال له شكل`,
          `${m.added} سؤال جديد${m.updated ? ` · ${m.updated} اتحدّث` : ''}`,
          ...(upN ? [`${upN} شكل اترفع على Firebase`] : []),
        ],
      });
      setBank(null); setFigs(null); setReset(r => r + 1);
    } catch (e) {
      setStatus({ kind: 'err', title: 'الرفع فشل', text: errText(e), retry: true });
    }
    setBusy(false);
  };

  /* الرفع بيبدأ لوحده أول ما ملف الأسئلة والأشكال يجهزوا، بس لو مفيش مشاكل (أشكال ناقصة أو أسئلة هتتخطى): غير كده بنسيب الزر عشان تشوفي التحذير الأول */
  useEffect(() => {
    if (!ok || !figs || !stats || busy || reading || (status && status.kind === 'err')) return;
    if (!Object.keys(figs.figs).length || stats.missing.length || p.problems.length) return;
    if (autoFor.current && autoFor.current.bank === bank && autoFor.current.figs === figs) return;
    autoFor.current = { bank, figs };
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ok, bank, figs, stats, busy, reading, status]);

  return (
    <section className="card lb-import">
      <h2 className="lb-h">استيراد بنك دروس</h2>
      <p className="muted small">ارفع ملف الأسئلة (JSON) وفولدر الأشكال اللي اتسلّموا مع الدفعة. الأسئلة بتتحفظ بالدرس مش بالصفحة، والأشكال بتتخزن على Firebase وبتظهر لكل المستخدمين جوه الأسئلة. لو الدفعة اتستوردت قبل كده، الأسئلة بنفس الأرقام بتتحدّث ومابتتكررش.</p>
      <div className="grid2" key={reset}>
        <div className="field">
          <label htmlFor="lbJson">ملف الأسئلة</label>
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> اختيار ملف JSON
            <input id="lbJson" type="file" accept=".json,application/json" onChange={pickJson} />
          </label>
          {bank && <span className="muted small">{bank.name}</span>}
        </div>
        <div className="field">
          <label htmlFor="lbFigs">فولدر الأشكال</label>
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> اختيار فولدر الأشكال
            <input id="lbFigs" type="file" webkitdirectory="" directory="" multiple onChange={pickFigs} />
          </label>
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> أو اختيار ملفات أشكال (svg / png / jpg)
            <input type="file" accept=".svg,.png,.jpg,.jpeg,image/svg+xml,image/png,image/jpeg" multiple onChange={pickFigs} />
          </label>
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
          {stats.missing.length > 0 && <p>ناقص {stats.missing.length} شكل مش في الفولدر ولا مرفوع قبل كده ({stats.missing.slice(0, 6).join('، ')}{stats.missing.length > 6 ? '…' : ''}). الأسئلة دي هتظهر من غير شكل لحد ما ترفعيه.</p>}
          {stats.extra > 0 && <p>{stats.extra} شكل في الفولدر مفيش سؤال في الملف بيشاور عليه، وهيترفع برضه.</p>}
          {p.problems.length > 0 && <p>{p.problems.length} سؤال مش هيتستورد: {p.problems.slice(0, 4).join(' · ')}{p.problems.length > 4 ? '…' : ''}</p>}
          {!stats.missing.length && !p.problems.length && <p>كل حاجة جاهزة للاستيراد.</p>}
        </div>
      )}
      {status && (
        <div className={cx('diag', status.kind === 'err' && 'err', status.kind === 'ok' && 'ok')} role={status.kind === 'err' ? 'alert' : 'status'}>
          <p><b>{status.title}</b></p>
          {status.text && <p>{status.text}</p>}
          {status.lines && status.lines.map((l, i) => <p key={i}>{l}</p>)}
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
const DEF = { keys: [], total: '', random: false, type: 'all', shuffleOpts: true };

function Lessons({ subject, meta, bank, isOwner, canExam, commitLib, lib, onCreate, defaultName }) {
  const [o0, setO] = useSession('lb_' + subject, DEF);
  const o = { ...DEF, ...o0 };
  const rows = useMemo(() => lessonRows(bank).sort(cmpKey), [bank]);
  const [name, setName] = useState('');
  const [del, setDel] = useState(null);
  const keys = o.keys.filter(k => rows.some(r => r.key === k));
  const use = { ...o, keys, allKeys: rows.map(r => r.key) };
  const plan = planLessonCounts(bank, use);
  const total = plan.total;
  const toggle = k => setO({ ...o, keys: keys.includes(k) ? keys.filter(x => x !== k) : [...keys, k] });
  const allOn = rows.length > 0 && keys.length === rows.length;
  const num = (v, k) => setO({ ...o, [k]: v === '' ? '' : Math.max(0, Math.min(200, +v || 0)) });

  return (
    <section className="card lb-lessons">
      <h2 className="lb-h">دروس بنك {meta.label}</h2>
      {rows.length === 0 ? <p className="muted">مفيش دروس في البنك لسه.</p> : (
        <>
          <div className="lb-top">
            <label className="check" style={{ margin: 0 }}>
              <input type="checkbox" checked={allOn} onChange={() => setO({ ...o, keys: allOn ? [] : rows.map(r => r.key) })} />
              <span>كل الدروس</span>
            </label>
            <span className="muted small">{keys.length} درس محدد</span>
          </div>
          <ul className="plain lb-list">
            {rows.map(r => (
              <li key={r.key} className={cx('lb-row', keys.includes(r.key) && 'on')}>
                <label className="check" style={{ margin: 0, flex: 1 }}>
                  <input type="checkbox" checked={keys.includes(r.key)} onChange={() => toggle(r.key)} />
                  <span>
                    <b>{r.name}</b>
                    <span className="muted small"> {r.chapter ? '· ' + r.chapter : ''}{r.from ? ` · ص${r.from}${r.to ? '–' + r.to : ''}` : ''}</span>
                    <span className="lb-counts muted small">{r.mcq} اختياري · {r.essay} مقالي{r.figs ? ` · ${r.figs} بشكل` : ''}</span>
                  </span>
                </label>
                {isOwner && <button className="icon-btn danger" onClick={() => setDel(r)} aria-label={'حذف درس ' + r.name}><Icon name="trash" size={18} /></button>}
              </li>
            ))}
          </ul>

          {canExam && (
            <fieldset className="fs lb-setup">
              <legend>إعداد الامتحان</legend>
              <div className="row lb-nums">
                <label className="field">إجمالي عدد الأسئلة <span className="muted small">(سيبه فاضي لكل الأسئلة · المتاح {plan.avail})</span>
                  <input type="number" min="1" max={plan.avail || undefined} inputMode="numeric" value={o.total} placeholder="الكل"
                    onChange={e => setO({ ...o, total: e.target.value === '' ? '' : Math.max(1, Math.min(2000, parseInt(e.target.value, 10) || 1)) })} />
                </label>
                <label className="field">نوع الأسئلة
                  <select value={o.type} onChange={e => setO({ ...o, type: e.target.value })}>
                    <option value="all">اختياري ومقالي</option>
                    <option value="mcq">اختياري بس</option>
                    <option value="essay">مقالي بس</option>
                  </select>
                </label>
              </div>
              <label className="check"><input type="checkbox" checked={o.random} onChange={e => setO({ ...o, random: e.target.checked })} />
                <span>اختيار الأسئلة بشكل عشوائي <span className="muted small">(من {keys.length ? 'الدروس المحددة' : 'كل الدروس'} · لو مش مفعّل بتظهر أسئلة {keys.length ? 'الدروس المحددة' : 'كل الدروس'} بترتيبها)</span></span></label>
              <label className="check"><input type="checkbox" checked={o.shuffleOpts} onChange={e => setO({ ...o, shuffleOpts: e.target.checked })} />
                <span>خلط ترتيب الاختيارات <span className="muted small">(لا تفعّله لو فيه اختيارات زي «جميع ما سبق»)</span></span></label>
              <div className="field" style={{ marginTop: 12 }}>
                <label htmlFor="lbName">اسم الامتحان <span className="muted small">(اختياري)</span></label>
                <input id="lbName" type="text" value={name} onChange={e => setName(e.target.value)} placeholder={defaultName} />
              </div>
              <div className="diag" role="status">
                <div className="chips">
                  <span className="chip"><b>{total}</b> سؤال في الامتحان</span>
                  {plan.mcq != null && <span className="chip"><b>{plan.mcq}</b> اختياري</span>}
                  {plan.mcq != null && <span className="chip"><b>{plan.essay}</b> مقالي</span>}
                  {o.random && <span className="chip">عشوائي</span>}
                </div>
                <p className="muted small">المصدر: {keys.length ? `${keys.length} درس محدد` : 'كل الدروس (ماحددتش درس)'}.</p>
                {!total && <p>مفيش أسئلة مطابقة للإعدادات دي.</p>}
              </div>
              <div className="save-row">
                <button className="btn primary lg" disabled={!total} onClick={() => { if (onCreate(name, planLessonExam(bank, use))) { setName(''); setO({ ...o, total: '' }); } }}>
                  <Icon name="play" size={18} /> إنشاء امتحان
                </button>
              </div>
            </fieldset>
          )}
        </>
      )}
      {del && (
        <Modal title="حذف درس من البنك" onClose={() => setDel(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDel(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={() => { commitLib(removeLesson(lib, subject, del.key)); setDel(null); }}>حذف</button>
          </>}>
          <p>هيتحذف درس «{del.name}» بكل أسئلته ({del.mcq + del.essay}) من البنك. الامتحانات اللي اتعملت قبل كده مش هتتأثر. الأشكال المرفوعة بتفضل على Firebase.</p>
        </Modal>
      )}
    </section>
  );
}

export function LessonBankTab({ subject, meta, lib, bank, commit, notify, isOwner, canExam, onCreate, defaultName }) {
  return (
    <div className="lb">
      {isOwner && <ImportBank subject={subject} lib={lib} commit={commit} notify={notify} />}
      {(bank && bank.qs.length > 0) || !isOwner
        ? <Lessons subject={subject} meta={meta} bank={bank} isOwner={isOwner} canExam={canExam} commitLib={commit} lib={lib} onCreate={onCreate} defaultName={defaultName} />
        : null}
    </div>
  );
}
