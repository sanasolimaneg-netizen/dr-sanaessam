import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Icon, SubjectIcon, Modal, Breadcrumb, useToast, cx, AuthCtx } from './ui.jsx';
import { build, diagnose, SAMPLE_Q, SAMPLE_A, PROMPT, LET } from './parser.js';
import {
  SUBJECTS, NOSUBJ, subjectMeta, loadLib, saveLib, subjOf, uid, useSession, selEntries, combine, addToLibrary, getBank, mergeInto, sortQs, qKey, libStats,
  DEFAULT_OPTS, CLEAR_NUMS, typeCounts, inRange, planCounts, planExam, fmtDate, hasPages, pageGroups, pageRows, loadExams, saveExams, histOf, loadPrompt, savePrompt, NOSRC, sourcesOf, srcOfPage, withDefaultSource, DEFAULT_SRC,
} from './store.js';
import { pageLabel, parsePageSearch, matchPage, inLesson } from './pagelogic.js';
import * as cloud from './cloud.js';
import { AnswersModal } from './answers.jsx';
import { ExportModal } from './print.jsx';
import { LessonBankTab } from './lessonbank.jsx';
import { getLBank } from './lbank.js';
import { QFig, OptBody } from './figview.jsx';
import { buildPrompt, PTYPES, DEFAULT_PB } from './promptgen.js';

/* =========================================================
   الصفحة الرئيسية: اختيار المادة
   ========================================================= */
export function Home() {
  const lib = useMemo(() => loadLib(), []);
  const stat = k => {
    const all = lib.filter(s => subjOf(s) === k);
    const m = all.filter(s => !s.lbank);
    const lb = all.filter(s => s.lbank);
    const st = libStats(m);
    const lq = lb.reduce((a, s) => a + s.qs.length, 0);
    const ll = lb.reduce((a, s) => a + (s.lessons || []).length, 0);
    return { has: all.length > 0, pages: st.pages, legacy: st.legacy, q: st.q + lq, ll };
  };
  const { can, grades } = useContext(AuthCtx);
  /* المالك: المواد بتظهر بعد اختيار السنة الدراسية من قايمة منسدلة (والاختيار بيتفتكر في المتصفح) */
  const [gsel, setGsel] = useState(() => { try { return localStorage.getItem('home_grade_v1') || ''; } catch { return ''; } });
  const pickGrade = v => { setGsel(v); try { localStorage.setItem('home_grade_v1', v); } catch { /* مش مشكلة */ } };
  /* كل صف وتحته مواده (اللي المستخدم مسموحله بيها). المواد اللي مش تابعة لصف بتتجمّع في آخر القايمة */
  const used = new Set();
  const groups = [];
  (grades || []).forEach(g => {
    const items = (g.subjects || []).map(k => SUBJECTS.find(x => x.key === k)).filter(x => x && can.subject(x.key));
    items.forEach(x => used.add(x.key));
    /* المالك بيشوف كل الصفوف في القايمة حتى لو لسه من غير مواد */
    if (items.length || can.owner) groups.push({ id: g.id, title: g.name, items });
  });
  const rest = [...SUBJECTS, ...(stat('none').has ? [NOSUBJ] : [])].filter(x => !used.has(x.key) && can.subject(x.key));
  if (rest.length) groups.push({ id: 'rest', title: groups.length ? 'مواد من غير صف' : null, items: rest });
  const ownerPick = can.owner ? groups.find(g => g.id === gsel) : null;
  const card = s => {
    const st = stat(s.key);
    return (
      <a key={s.key} className="subject-card" href={'#/subject/' + s.key} style={{ '--accent': s.accent }}>
        <span className="badge"><SubjectIcon meta={s} size={28} /></span>
        <span className="sc-body">
          <b>{s.label}</b>
          <span className="sc-meta">{st.has ? `${[st.pages ? st.pages + ' صفحة' : '', st.ll ? st.ll + ' درس في البنك' : '', st.legacy ? st.legacy + ' ملف بدون صفحات' : ''].filter(Boolean).join(' · ')} · ${st.q} سؤال` : 'لسه مفيش ملفات'}</span>
        </span>
        <Icon name="back" size={20} className="sc-arrow" />
      </a>
    );
  };
  return (
    <main className="container home">
      <section className="hero">
        <h1>ذاكر من أسئلتك، وامتحن نفسك بالطريقة اللي تريحك</h1>
        <p>اختار المادة، ضيف ملف الأسئلة وملف الإجابات، واحفظهم. بعدها اختار ملف أو أكتر وحدد الصفحات والعدد والنوع اللي انت عاوزه.</p>
        <ul className="points">
          <li><Icon name="layers" size={18} /> اعمل امتحان من أكتر من درس</li>
          <li><Icon name="shield" size={18} /> نتايج امتحاناتك خاصة بيك ومحدش غيرك يشوفها</li>
          <li><Icon name="device" size={18} /> شغال على الموبايل والكمبيوتر</li>
        </ul>
      </section>

      {groups.length === 0 && <><h2 className="section-title">اختار المادة</h2><p className="muted">{can.owner ? 'لسه مفيش سنين دراسية. أضف سنة وموادها من صفحة «الصف الدراسي».' : 'لسه مفيش مواد متاحة لحسابك. كلّم المالك.'}</p></>}
      {can.owner && groups.length > 0 && (
        <section className="grade-pick">
          <div className="field">
            <label htmlFor="homeGrade">السنة الدراسية</label>
            <select id="homeGrade" value={ownerPick ? ownerPick.id : ''} onChange={e => pickGrade(e.target.value)}>
              <option value="">اختار السنة الدراسية…</option>
              {groups.map(g => <option key={g.id} value={g.id}>{g.title || 'المواد'}</option>)}
            </select>
          </div>
          {!ownerPick && <p className="muted">اختار السنة الدراسية من القايمة عشان تظهر موادها.</p>}
          {ownerPick && (
            <>
              <h2 className="section-title">{ownerPick.title || 'المواد'}</h2>
              {ownerPick.items.length
                ? <div className="subjects">{ownerPick.items.map(card)}</div>
                : <p className="muted">السنة دي لسه من غير مواد. ضيف موادها من صفحة «الصف الدراسي».</p>}
            </>
          )}
        </section>
      )}
      {!can.owner && groups.map(g => (
        <section key={g.id}>
          <h2 className="section-title">{g.title || 'اختار المادة'}</h2>
          <div className="subjects">{g.items.map(card)}</div>
        </section>
      ))}

      <h2 className="section-title">{can.owner ? 'المتابعة والإدارة' : 'المتابعة'}</h2>
      <div className="subjects tools">
        <a className="subject-card tool" href="#/results" style={{ '--accent': '#0d9488' }}>
          <span className="badge"><Icon name="results" size={28} /></span>
          <span className="sc-body">
            <b>نتائجي</b>
            <span className="sc-meta">نتايج امتحانات كل المواد</span>
          </span>
          <Icon name="back" size={20} className="sc-arrow" />
        </a>
        {can.owner && (
          <a className="subject-card tool" href="#/grades" style={{ '--accent': '#ea580c' }}>
            <span className="badge"><Icon name="grade" size={28} /></span>
            <span className="sc-body">
              <b>الصف الدراسي</b>
              <span className="sc-meta">الصفوف ومواد كل صف</span>
            </span>
            <Icon name="back" size={20} className="sc-arrow" />
          </a>
        )}
        {can.owner && (
          <a className="subject-card tool" href="#/users" style={{ '--accent': '#7c3aed' }}>
            <span className="badge"><Icon name="user" size={28} /></span>
            <span className="sc-body">
              <b>المستخدمون</b>
              <span className="sc-meta">الحسابات والصلاحيات ونتايجهم</span>
            </span>
            <Icon name="back" size={20} className="sc-arrow" />
          </a>
        )}
      </div>
    </main>
  );
}

/* =========================================================
   صفحة المادة
   ========================================================= */
/* نوع الامتحان: امتحان صفحات (من تبويب «إنشاء امتحان») أو امتحان دروس (من «بنك الدروس»). الامتحانات القديمة من غير وسم بتتعرف من أسئلتها */
export const examOrigin = ex => ex.origin || ((ex.qs || []).some(q => q.lesson) ? 'lessons' : 'pages');

export function SubjectPage({ subject, startExam }) {
  const meta = subjectMeta(subject);
  const notify = useToast();
  const [lib, setLib] = useState(() => loadLib());
  const mine = useMemo(() => lib.filter(s => subjOf(s) === subject && !s.lbank), [lib, subject]);
  const lbank = useMemo(() => getLBank(lib, subject), [lib, subject]);
  const [selIds, setSelIds] = useSession('sel_' + subject, []);
  const [optsRaw, setOpts] = useSession('opts_' + subject, DEFAULT_OPTS);
  /* عدد الأسئلة بيتحدد من فهرس الصفحات بس، فمفيش عدد عام لكل صفحة */
  const opts = useMemo(() => ({ ...DEFAULT_OPTS, ...optsRaw, perMcq: '', perEssay: '' }), [optsRaw]);
  const { can } = useContext(AuthCtx);
  const [tab0, setTab] = useSession('tab_' + subject, mine.length ? 'library' : 'add');
  const [allExams, setAllExams] = useState(() => loadExams());
  const [exTab, setExTab] = useSession('extab_' + subject, 'pages');
  const exams = useMemo(() => allExams.filter(e => e.subject === subject).sort((a, b) => b.created - a.created), [allExams, subject]);
  const picked = useMemo(() => selEntries(mine, selIds), [mine, selIds]);
  /* مصادر البنك (لاختيار مصدر أو أكتر عند إنشاء الامتحان) */
  const bankSet = mine.find(s => s.bank);
  const srcGroups = useMemo(() => {
    const m = new Map();
    ((bankSet && bankSet.lessons) || []).forEach(l => { const k = l.source || l.name; if (!m.has(k)) m.set(k, []); m.get(k).push(l.id); });
    const order = sourcesOf(bankSet);
    return [...m.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([key, ids]) => ({ key, ids }));
  }, [bankSet]);
  const toggleSource = g => setSelIds(p => {
    const allIds = srcGroups.flatMap(x => x.ids);
    const base = bankSet && p.includes(bankSet.id) ? [...p.filter(x => x !== bankSet.id), ...allIds] : p;
    return g.ids.every(id => base.includes(id)) ? base.filter(x => !g.ids.includes(x)) : [...new Set([...base, ...g.ids])];
  });
  /* لو مفيش حاجة متعلّم عليها، الامتحان بيشتغل على كل محتوى المادة وتحدد من الفهرس */
  const sel = useMemo(() => (picked.length ? picked : selEntries(mine, mine.map(s => s.id))), [picked, mine]);

  const commit = next => {
    if (saveLib(next)) { setLib(loadLib()); return true; }
    notify('المتصفح مش سامح بالحفظ، جرّب تفضي مساحة أو تغيّر إعدادات الخصوصية.', 'err');
    return false;
  };

  const stats = libStats(mine);
  const qs = useMemo(() => combine(sel), [sel]);
  const plan = planCounts(qs, opts);
  const total = plan.mcq + plan.essay;
  const rangeErr = !!((opts.from && opts.to && +opts.from > +opts.to) || (opts.pFrom && opts.pTo && +opts.pFrom > +opts.pTo));
  const canStart = sel.length > 0 && total > 0 && !rangeErr;

  const defaultName = `${opts.comp ? 'امتحان شامل' : 'امتحان'} ${meta.label} ${exams.length + 1}`;
  const commitExams = next => {
    if (saveExams(next)) { setAllExams(loadExams()); return true; }
    notify('المتصفح مش سامح بحفظ الامتحان، جرّب تفضي مساحة.', 'err');
    return false;
  };
  /* إنشاء امتحان: بيتحفظ بالاسم اللي كتبته وبيظهر في تبويب «الامتحانات» */
  const create = nameIn => {
    if (!canStart) return false;
    const planned = planExam(qs, opts).map(q => ({ ...q, user: null, self: null }));
    const name = String(nameIn || '').trim() || defaultName;
    const ex = {
      id: uid(), subject, name, created: Date.now(), qs: planned,
      mcq: planned.filter(q => q.type === 'mcq').length, essay: planned.filter(q => q.type === 'essay').length,
      attempts: 0, last: null, best: 0, comp: !!opts.comp, origin: 'pages',
    };
    if (!commitExams([...allExams, ex])) return false;
    setOpts(p => ({ ...p, ...CLEAR_NUMS }));
    setExTab('pages');
    setTab('exams');
    notify(`تم إنشاء «${name}»`);
    return true;
  };
  /* امتحان من بنك الدروس: بيتحفظ زي أي امتحان وبيظهر في تبويب «الامتحانات» */
  const createFromBank = (nameIn, planned) => {
    if (!planned.length) return false;
    const name = String(nameIn || '').trim() || defaultName;
    const ex = {
      id: uid(), subject, name, created: Date.now(), qs: planned,
      mcq: planned.filter(q => q.type === 'mcq').length, essay: planned.filter(q => q.type === 'essay').length,
      attempts: 0, last: null, best: 0, comp: false, origin: 'lessons',
    };
    if (!commitExams([...allExams, ex])) return false;
    setExTab('lessons');
    setTab('exams');
    notify(`تم إنشاء «${name}»`);
    return true;
  };
  const startSaved = ex => startExam(ex.qs.map(q => ({ ...q, options: q.options.slice(), user: null, self: null })), ex.name, subject, ex.id);
  /* امتحان من الأخطاء الباقية (أخطاء آخر محاولة): نتيجته بتتسجل وبتحدّث العدد المتبقي */
  const startWrong = ex => {
    const h = histOf(ex);
    const idxs = h.length ? h[h.length - 1].wrong.map(w => w.i) : [];
    const qs2 = idxs.map(i => ex.qs[i]).filter(Boolean).map(q => ({ ...q, options: q.options.slice(), user: null, self: null }));
    if (qs2.length) startExam(qs2, ex.name + ' (الأخطاء)', subject, ex.id, { kind: 'wrong', idxs });
  };
  const renameExam = (id, name) => commitExams(allExams.map(e => (e.id === id ? { ...e, name } : e)));
  const deleteExam = id => commitExams(allExams.filter(e => e.id !== id));

  const TABS = [
    { k: 'add', t: 'إضافة ملف', icon: 'plus' },
    { k: 'library', t: 'بنك الصفحات', icon: 'list', n: stats.pages + stats.legacy },
    { k: 'bank', t: 'بنك الدروس', icon: 'layers', n: lbank ? (lbank.lessons || []).length : null },
    { k: 'exam', t: 'إنشاء امتحان', icon: 'play', n: picked.length || null },
    { k: 'exams', t: 'الامتحانات', icon: 'exams', n: exams.length },
    { k: 'results', t: 'نتائجي', icon: 'results' },
  ];
  /* المستخدم بيشوف الصفحات المسموحله بس (المالك بيحدد ده) */
  const canBank = can.owner || (can.tab('exam') && !!lbank && lbank.qs.length > 0);
  const allowed = TABS.filter(t => (t.k === 'bank' ? canBank : can.tab(t.k)));
  const tab = allowed.some(t => t.k === tab0) ? tab0 : (allowed[0] && allowed[0].k) || '';
  const onTabKey = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const i = allowed.findIndex(t => t.k === tab);
    const next = allowed[(i + (e.key === 'ArrowLeft' ? 1 : allowed.length - 1)) % allowed.length];
    setTab(next.k);
    setTimeout(() => document.getElementById('tab-' + next.k)?.focus(), 0);
  };

  return (
    <main className="container subject-page" style={{ '--accent': meta.accent }}>
      <Breadcrumb items={[{ label: 'المواد', href: '#/' }, { label: meta.label }]} />
      <header className="subject-head">
        <span className="badge lg"><SubjectIcon meta={meta} size={34} /></span>
        <div>
          <h1>{meta.label}</h1>
          <p className="muted">{mine.length || (lbank && lbank.qs.length) ? `${[stats.pages ? stats.pages + ' صفحة' : '', lbank && lbank.lessons && lbank.lessons.length ? lbank.lessons.length + ' درس في البنك' : '', stats.legacy ? stats.legacy + ' ملف بدون صفحات' : ''].filter(Boolean).join(' · ')} · ${stats.q + (lbank ? lbank.qs.length : 0)} سؤال` : 'لسه مفيش صفحات في المادة دي'}</p>
        </div>
      </header>

      <div className="tabs main-tabs" role="tablist" aria-label="أقسام المادة" onKeyDown={onTabKey}>
        {allowed.map(t => (
          <button key={t.k} id={'tab-' + t.k} role="tab" aria-selected={tab === t.k} aria-controls={'panel-' + t.k}
            tabIndex={tab === t.k ? 0 : -1} className={cx('tab', tab === t.k && 'on')} onClick={() => setTab(t.k)}>
            <Icon name={t.icon} size={18} /> {t.t}
            {t.n != null && <span className="count">{t.n}</span>}
          </button>
        ))}
      </div>

      {/* كل التبويبات متفتحة في الخلفية عشان اللي كتبته ما يضيعش لما تنتقل بينهم */}
      {allowed.length === 0 && <div className="card"><p>مفيش صفحات مسموحلك بيها في المادة دي. كلّم المالك.</p></div>}
      {can.tab('add') && <div className="tabpanel" id="panel-add" role="tabpanel" aria-labelledby="tab-add" hidden={tab !== 'add'}>
        <AddFile subject={subject} meta={meta} lib={lib} commit={commit}
          onSaved={r => {
            setSelIds(p => [...p, ...r.pick]);
            setTab('library');
 
            notify(r.msg);
          }} />
      </div>}
      {can.tab('library') && <div className="tabpanel" id="panel-library" role="tabpanel" aria-labelledby="tab-library" hidden={tab !== 'library'}>
        <Library meta={meta} subject={subject} lib={lib} mine={mine} selIds={selIds} setSelIds={setSelIds} setOpts={setOpts}
 
          commit={commit} goExam={() => setTab('exam')} goAdd={() => setTab('add')} />
      </div>}
      {canBank && <div className="tabpanel" id="panel-bank" role="tabpanel" aria-labelledby="tab-bank" hidden={tab !== 'bank'}>
        <LessonBankTab subject={subject} meta={meta} lib={lib} bank={lbank} commit={commit} notify={notify}
          isOwner={can.owner} canExam={can.tab('exam')} onCreate={createFromBank} defaultName={`امتحان ${meta.label} ${exams.length + 1}`} />
      </div>}
      {can.tab('exam') && <div className="tabpanel" id="panel-exam" role="tabpanel" aria-labelledby="tab-exam" hidden={tab !== 'exam'}>
        <Setup srcGroups={srcGroups} selIds={selIds} bankId={bankSet ? bankSet.id : ''} onToggleSrc={toggleSource} sel={sel} isAll={!picked.length} qs={qs} opts={opts} setOpts={setOpts} plan={plan} total={total}
          rangeErr={rangeErr} canStart={canStart} onCreate={create} goAdd={() => setTab('add')}
 
          defaultName={defaultName} />
      </div>}
      {can.tab('exams') && <div className="tabpanel" id="panel-exams" role="tabpanel" aria-labelledby="tab-exams" hidden={tab !== 'exams'}>
        <ExamsList exams={exams} kind={exTab === 'lessons' ? 'lessons' : 'pages'} setKind={setExTab} onStart={startSaved} onStartWrong={startWrong} onRename={renameExam} onDelete={deleteExam} goCreate={() => setTab(exTab === 'lessons' && canBank ? 'bank' : 'exam')} />
      </div>}

      {can.tab('results') && <div className="tabpanel" id="panel-results" role="tabpanel" aria-labelledby="tab-results" hidden={tab !== 'results'}>
        <ResultsTab subject={subject} exams={exams} active={tab === 'results'} />
      </div>}

      {tab === 'library' && can.tab('exam') && picked.length > 0 && (
        <div className="startbar">
          <div className="sb-text"><b>{picked.length}</b> محدد · {qs.length} سؤال</div>
          <button className="btn primary" onClick={() => setTab('exam')}>إنشاء امتحان <Icon name="back" size={16} className="flip" /></button>
        </div>
      )}
    </main>
  );
}

/* ---------- إضافة ملف جديد ---------- */
function AddFile({ subject, meta, lib, commit, onSaved }) {
  const [qText, setQ] = useState('');
  const [aText, setA] = useState('');
  const [srcSel, setSrcSel] = useState('');
  const [srcNew, setSrcNew] = useState('');
  const [ask, setAsk] = useState(false);
  const notify = useToast();

  const parsed = useMemo(() => (qText.trim() ? build(qText, aText) : null), [qText, aText]);
  const diag = useMemo(() => (parsed ? diagnose(parsed, aText) : null), [parsed, aText]);
  const count = lib.filter(s => subjOf(s) === subject && !s.bank).length;
  const bank = getBank(lib, subject);

  const readFiles = async (e, set) => {
    const files = [...e.target.files].sort((x, y) => x.name.localeCompare(y.name, 'ar', { numeric: true }));
    e.target.value = '';
    if (!files.length) return;
    const texts = await Promise.all(files.map(f => f.text()));
    set(files.length > 1
      ? files.map((f, i) => '=====\n' + f.name.replace(/\.[^.]+$/, '') + '\n=====\n' + texts[i]).join('\n')
      : texts[0]);
  };

  /* الصفحات بتتضاف جوه مصدر: بتختاره من المصادر الموجودة أو بتكتب اسم جديد */
  const paged = !!parsed && hasPages(parsed.qs);
  const pgs = paged ? [...new Set(parsed.qs.map(q => +q.page).filter(Boolean))].sort((x, y) => x - y) : [];
  const knownSrcs = sourcesOf(bank);
  /* المصدر المختار من القايمة (أو اسم المصدر الجديد). لو فيه مصدر واحد بس بيتحدد تلقائي */
  const srcName = srcSel === '__new__' ? srcNew.trim() : (srcSel || (knownSrcs.length === 1 ? knownSrcs[0] : ''));

  /* بيرجّع نطاقات الصفحات الجديدة للمصدر، أو رسالة خطأ */
  const checkLessons = () => {
    if (!paged) return { lessons: [] };
    const nm = srcName;
    if (!nm) return { err: 'اختار المصدر اللي هتتضاف فيه الصفحات من القايمة.' };
    const have = p => !!bank && (bank.lessons || []).some(l => (l.source || l.name) === nm && p >= l.from && p <= l.to);
    const need = pgs.filter(p => !have(p));
    const out = [];
    need.forEach(p => {
      const last = out[out.length - 1];
      if (last && last.to === p - 1) last.to = p; else out.push({ id: uid(), name: nm, from: p, to: p, source: nm });
    });
    return { lessons: out, src: nm };
  };

  const doSave = ls => {
    const r = addToLibrary(lib, subject, parsed.qs, ls, `${meta.label} ${count + 1}`);
    setAsk(false);
    if (!r.added && !ls.length) { notify(r.dup ? `كل الأسئلة (${r.dup}) موجودة قبل كده في نفس الصفحات.` : 'مفيش حاجة اتضافت.', 'err'); return; }
    /* المصادر المستخدمة أو المضافة بتتحفظ في قايمة مصادر المادة */
    const srcAdd = [...new Set(ls.map(l => l.source).filter(Boolean))];
    const lib2 = srcAdd.length && r.bank ? r.lib.map(s => (s.id === r.bank.id ? { ...s, sources: [...new Set([...(s.sources || []), ...srcAdd])] } : s)) : r.lib;
    if (!commit(lib2)) return;
    const parts = [];
    if (r.added) parts.push(`اتضاف ${r.added} سؤال`);
    if (r.dup) parts.push(`اتخطّى ${r.dup} سؤال مكرر`);
    if (srcName && paged) parts.push(`في مصدر «${srcName}»`);
    onSaved({ msg: parts.join(' · '), pick: ls.length ? ls.map(l => l.id) : (r.legacy ? [r.legacy.id] : []) });
    setQ(''); setA(''); setSrcSel(''); setSrcNew('');
  };
  const clickSave = () => {
    if (!parsed || !parsed.qs.length) { notify('الصق الأسئلة أو اختار ملف الأول.', 'err'); return; }
    const c = checkLessons();
    if (c.err) { notify(c.err, 'err'); return; }
    if (diag.level !== 'ok') setAsk(true); else doSave(c.lessons);
  };
  const sample = () => { setQ(SAMPLE_Q); setA(SAMPLE_A); };

  return (
    <section className="card" aria-labelledby="add-h">
      <div className="card-head">
        <h2 id="add-h"><Icon name="plus" size={20} /> إضافة ملف جديد</h2>
        <button className="btn ghost sm" onClick={sample}>جرّب بأسئلة تجريبية</button>
      </div>

      <div className="grid2">
        <div className="field">
          <label htmlFor="qText">ملف الأسئلة</label>
          <textarea id="qText" value={qText} onChange={e => setQ(e.target.value)} placeholder="الصق الأسئلة هنا أو اختار ملف" />
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> اختيار ملف أو أكتر (txt)
            <input type="file" accept=".txt,.md,text/plain" multiple onChange={e => readFiles(e, setQ)} />
          </label>
        </div>
        <div className="field">
          <label htmlFor="aText">ملف الإجابات</label>
          <textarea id="aText" value={aText} onChange={e => setA(e.target.value)} placeholder="الصق الإجابات هنا أو اختار ملف" />
          <label className="btn ghost sm filebtn"><Icon name="upload" size={16} /> اختيار ملف أو أكتر (txt)
            <input type="file" accept=".txt,.md,text/plain" multiple onChange={e => readFiles(e, setA)} />
          </label>
        </div>
      </div>

      {diag && (
        <div className={cx('diag', diag.level)} role="status">
          <div className="chips">
            <span className="chip"><b>{diag.nQ}</b> سؤال</span>
            {diag.nQ > 0 && <span className="chip"><b>{diag.mc}</b> اختياري</span>}
            {diag.nQ > 0 && <span className="chip"><b>{diag.es}</b> مقالي</span>}
            <span className="chip"><b>{diag.nA}</b> إجابة</span>
          </div>
          {diag.lines.map((l, i) => <p key={i}>{l}</p>)}
          {diag.level === 'ok' && <p>الأسئلة والإجابات متطابقة وجاهزة للحفظ.</p>}
          {diag.pages && (
            <div className="pindex">
              <b>فهرس الصفحات ({diag.pages.length})</b>
              <div className="plist">
                {diag.pages.map(g => (
                  <span key={g.key} className="pchip"><b>{pageLabel(g)}</b> {g.mcq} اختياري · {g.essay} مقالي</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {paged && (
        <fieldset className="fs lessons-box">
          <legend>المصدر <span className="muted small">(الصفحات هتتضاف جواه في بنك الصفحات)</span></legend>
          <div className="field">
            <label htmlFor="add-src">اختار المصدر اللي هتتضاف فيه الصفحات</label>
            <select id="add-src" value={srcSel || (knownSrcs.length === 1 ? knownSrcs[0] : '')} onChange={e => setSrcSel(e.target.value)}>
              <option value="">اختار المصدر...</option>
              {knownSrcs.map(x => <option key={x} value={x}>{x}</option>)}
              <option value="__new__">+ مصدر جديد...</option>
            </select>
          </div>
          {srcSel === '__new__' && (
            <div className="field" style={{ marginTop: 10 }}>
              <label htmlFor="add-src-new">اسم المصدر الجديد</label>
              <input id="add-src-new" type="text" maxLength={60} value={srcNew} onChange={e => setSrcNew(e.target.value)} placeholder="مثال: كتاب المدرسة" data-autofocus />
            </div>
          )}
          {pgs.length > 0 && <p className="muted small" style={{ marginTop: 8 }}>{pgs.length} {pgs.length === 1 ? 'صفحة' : 'صفحات'} (من {pgs[0]} إلى {pgs[pgs.length - 1]}) هتتضاف في المصدر ده.</p>}
        </fieldset>
      )}

      <div className="save-row">
        <button className="btn primary lg" onClick={clickSave} disabled={!parsed || !parsed.qs.length}>
          <Icon name="check" size={18} /> حفظ في {meta.label}
        </button>
      </div>

      <details className="help">
        <summary>مولّد برومبت NotebookLM (الصفحات وعدد الأسئلة لكل نوع)</summary>
        <PromptBuilder />
      </details>

      <details className="help">
        <summary>الصيغة المطلوبة للملفين وبرومبت NotebookLM</summary>
        <p>الأرقام لازم تكون متسلسلة 1، 2، 3... في الملفين، ونفس الرقم = نفس السؤال. السؤال اللي تحته اختيارات (أ ب ج د) بيتحسب اختياري، واللي من غير اختيارات بيتحسب مقالي. لو رفعت أكتر من ملف، كل ملف بيبدأ ترقيمه من 1 واختار ملفات الأسئلة والإجابات بنفس الترتيب.</p>
        <PromptEditor />
      </details>

      {ask && (
        <Modal title="في ملاحظات على الملف" onClose={() => setAsk(false)}
          footer={<>
            <button className="btn ghost" onClick={() => setAsk(false)} data-autofocus>ارجع وراجع</button>
            <button className="btn primary" onClick={() => doSave(checkLessons().lessons || [])}>احفظ برضه</button>
          </>}>
          <ul className="plain">{diag.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        </Modal>
      )}
    </section>
  );
}

/* مولّد البرومبت: بتحدد أول وآخر صفحة وعدد الأسئلة لكل نوع، والبرومبت بيطلع جاهز تنسخه في NotebookLM بنفس صيغة الملفين */
const PB_KEY = 'prompt_builder_v1';
function PromptBuilder() {
  const [s, setS] = useState(() => {
    try {
      const o = JSON.parse(localStorage.getItem(PB_KEY) || '{}');
      return { ...DEFAULT_PB, ...o, on: { ...DEFAULT_PB.on, ...(o.on || {}) }, n: { ...DEFAULT_PB.n, ...(o.n || {}) } };
    } catch { return DEFAULT_PB; }
  });
  const [edit, setEdit] = useState(null); /* تعديل يدوي على النص الجاهز (مش بيتحفظ) */
  const upd = patch => {
    setEdit(null);
    setS(v => {
      const nv = { ...v, ...patch };
      try { localStorage.setItem(PB_KEY, JSON.stringify(nv)); } catch { /* مش مشكلة */ }
      return nv;
    });
  };
  const res = useMemo(() => buildPrompt(s), [s]);
  const num = (v, max) => (v === '' ? '' : Math.min(max, Math.max(0, parseInt(v, 10) || 0)));
  const text = edit != null ? edit : res.ok ? res.prompt : '';
  return (
    <div className="prompt-edit">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="field">
          <label htmlFor="pb-from">من صفحة</label>
          <input id="pb-from" type="number" min="1" inputMode="numeric" value={s.from} onChange={e => upd({ from: num(e.target.value, 99999) })} style={{ width: 110 }} />
        </div>
        <div className="field">
          <label htmlFor="pb-to">إلى صفحة</label>
          <input id="pb-to" type="number" min="1" inputMode="numeric" value={s.to} onChange={e => upd({ to: num(e.target.value, 99999) })} style={{ width: 110 }} />
        </div>
      </div>

      <fieldset className="perms" style={{ marginTop: 12 }}>
        <legend>أنواع الأسئلة وعدد كل نوع (اختار اللي عاوزه بس)</legend>
        <div className="seg" role="radiogroup" aria-label="طريقة العدد" style={{ gridTemplateColumns: 'repeat(2,1fr)', margin: '4px 0 10px' }}>
          {[['page', 'العدد لكل صفحة'], ['total', 'العدد إجمالي على كل الصفحات']].map(([v, t]) => (
            <label key={v} className={cx('seg-item', s.mode === v && 'on')}>
              <input type="radio" name="pb-mode" checked={s.mode === v} onChange={() => upd({ mode: v })} />{t}
            </label>
          ))}
        </div>
        {PTYPES.map(t => (
          <div key={t.k} className="row" style={{ marginTop: 8 }}>
            <label className="check" style={{ margin: 0, minWidth: 150 }}>
              <input type="checkbox" checked={!!s.on[t.k]} onChange={e => upd({ on: { ...s.on, [t.k]: e.target.checked } })} /> {t.label}
            </label>
            <input type="number" min="0" max="50" inputMode="numeric" aria-label={'عدد أسئلة ' + t.label} disabled={!s.on[t.k]} value={s.n[t.k]}
              onChange={e => upd({ n: { ...s.n, [t.k]: num(e.target.value, 50) } })} style={{ width: 90 }} />
          </div>
        ))}
        <p className="muted small" style={{ marginTop: 10 }}>«صح وغلط» بيتحفظ في الموقع كسؤال اختياري باختيارين (صح / غلط)، و«أكمل» بيتحفظ كسؤال مقالي إجابته الكلمة الناقصة، وكله بنفس ترقيم الصفحات والأسئلة في ملف الأسئلة وملف الإجابات.</p>
      </fieldset>

      {res.ok ? (
        <>
          <p className="muted small" style={{ margin: '10px 0 6px' }}>
            {res.pages} {res.pages === 1 ? 'صفحة' : 'صفحات'} · {res.total} سؤال ({res.items.map(x => `${x.count} ${x.label}`).join(' + ')}{s.mode === 'total' ? '' : ' لكل صفحة'})
          </p>
          <textarea className="prompt-area" aria-label="البرومبت الجاهز" value={text} onChange={e => setEdit(e.target.value)} spellCheck={false} />
          <div className="row">
            <CopyBtn text={text} onCopied={() => upd({ from: '', to: '', n: { mcq: '', tf: '', fill: '', essay: '' } })} />
            {edit != null && <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => setEdit(null)}>تراجع عن تعديلي</button>}
          </div>
        </>
      ) : (
        <p className="muted" role="status" style={{ marginTop: 10 }}>{res.error}</p>
      )}
    </div>
  );
}

/* برومبت NotebookLM: بيتعدّل وبيتحفظ في حساب المستخدم (وبيرجع للأصلي بزرار) */
function PromptEditor() {
  const notify = useToast();
  const [saved, setSaved] = useState(() => loadPrompt());
  const [draft, setDraft] = useState(() => loadPrompt() || PROMPT);
  const base = saved || PROMPT;
  const changed = draft !== base;
  const isDefault = !saved;
  const save = () => {
    const t = draft.trim();
    if (!t) { notify('البرومبت فاضي. اكتب حاجة أو اضغط «الرجوع للأصلي».', 'err'); return; }
    const v = t === PROMPT.trim() ? '' : draft;
    if (!savePrompt(v)) { notify('المتصفح مش سامح بالحفظ.', 'err'); return; }
    setSaved(v);
    setDraft(v || PROMPT);
    notify('اتحفظ البرومبت');
  };
  const reset = () => {
    if (!savePrompt('')) { notify('المتصفح مش سامح بالحفظ.', 'err'); return; }
    setSaved('');
    setDraft(PROMPT);
    notify('رجع البرومبت للأصلي');
  };
  return (
    <div className="field prompt-edit">
      <label htmlFor="promptText">برومبت تكتبه في NotebookLM <span className="muted small">({isDefault ? 'الأصلي' : 'نسختك المحفوظة'}{changed ? ' · فيه تعديل لسه ما اتحفظش' : ''})</span></label>
      <textarea id="promptText" className="prompt-area" value={draft} onChange={e => setDraft(e.target.value)} spellCheck={false} />
      <div className="row">
        <button className="btn primary sm" onClick={save} disabled={!changed}><Icon name="check" size={16} /> حفظ البرومبت</button>
        <button className="btn ghost sm" onClick={() => setDraft(base)} disabled={!changed}>تراجع عن التعديل</button>
        <button className="btn ghost sm" onClick={reset} disabled={isDefault && !changed}>الرجوع للأصلي</button>
        <CopyBtn text={draft} />
      </div>
    </div>
  );
}

function CopyBtn({ text, onCopied }) {
  const [done, setDone] = useState(false);
  return (
    <button className="btn ghost sm" style={{ marginTop: 8 }} onClick={() => {
      navigator.clipboard?.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); if (onCopied) onCopied(); });
    }}>
      <Icon name={done ? 'check' : 'copy'} size={16} /> {done ? 'تم النسخ' : 'نسخ البرومبت'}
    </button>
  );
}

/* ---------- محرر سؤال (إضافة سؤال لصفحة) ---------- */
function QEditor({ page: p0, src, onClose, onSave }) {
  const [page, setPage] = useState(p0 || '');
  const [type, setType] = useState('mcq');
  const [text, setText] = useState('');
  const [opts, setOpts] = useState(['', '', '', '']);
  const [correct, setCorrect] = useState(null);
  const [exp, setExp] = useState('');
  const [err, setErr] = useState('');

  const setOpt = (i, v) => setOpts(o => o.map((x, k) => (k === i ? v : x)));
  const removeOpt = i => {
    setOpts(o => o.filter((_, k) => k !== i));
    setCorrect(c => (c === i ? null : c != null && c > i ? c - 1 : c));
  };

  const save = () => {
    const pg = +page;
    if (!pg) { setErr('حدد رقم الصفحة.'); return; }
    if (!text.trim()) { setErr('اكتب نص السؤال.'); return; }
    let q;
    if (type === 'mcq') {
      const kept = opts.map((o, i) => ({ o: o.trim(), i })).filter(x => x.o);
      if (kept.length < 2) { setErr('الاختياري محتاج اختيارين على الأقل.'); return; }
      const ci = kept.findIndex(x => x.i === correct);
      if (ci < 0) { setErr('حدد الإجابة الصحيحة.'); return; }
      q = { type: 'mcq', q: text.trim(), options: kept.map(x => x.o), correct: ci, exp: exp.trim(), model: '', page: String(pg), n: 0 };
    } else {
      q = { type: 'essay', q: text.trim(), options: [], correct: null, exp: '', model: exp.trim(), page: String(pg), n: 0 };
    }
    const e = onSave(q);
    if (e) setErr(e);
  };

  return (
    <Modal title="إضافة سؤال" onClose={onClose}
      footer={<>
        <button className="btn ghost" onClick={onClose}>إلغاء</button>
        <button className="btn primary" onClick={save}>حفظ السؤال</button>
      </>}>
      {src && <p className="muted small">هتتضاف الصفحة في مصدر «{src}».</p>}
      <div className="field">
        <label htmlFor="qe-page">رقم الصفحة</label>
        <input id="qe-page" type="number" min="1" inputMode="numeric" value={page} onChange={e => setPage(e.target.value === '' ? '' : Math.max(1, parseInt(e.target.value, 10) || 1))} />
      </div>
      <div className="seg" role="radiogroup" style={{ margin: '12px 0' }}>
        {[['mcq', 'اختياري'], ['essay', 'مقالي']].map(([v, t]) => (
          <label key={v} className={cx('seg-item', type === v && 'on')}>
            <input type="radio" name="qe-type" checked={type === v} onChange={() => setType(v)} />{t}
          </label>
        ))}
      </div>
      <div className="field">
        <label htmlFor="qe-text">نص السؤال</label>
        <textarea id="qe-text" value={text} onChange={e => setText(e.target.value)} data-autofocus />
      </div>
      {type === 'mcq' && (
        <fieldset className="fs" style={{ marginTop: 12 }}>
          <legend>الاختيارات <span className="muted small">(علّم على الإجابة الصحيحة)</span></legend>
          {opts.map((o, i) => (
            <div className="opt-row" key={i}>
              <input type="radio" name="qe-correct" checked={correct === i} onChange={() => setCorrect(i)} aria-label={'الإجابة الصحيحة ' + LET[i]} />
              <span className="opt-letter">{LET[i]}</span>
              <input type="text" value={o} onChange={e => setOpt(i, e.target.value)} aria-label={'الاختيار ' + LET[i]} />
              {opts.length > 2 && <button className="icon-btn danger" onClick={() => removeOpt(i)} aria-label={'حذف الاختيار ' + LET[i]}><Icon name="trash" size={16} /></button>}
            </div>
          ))}
          {opts.length < 6 && <button className="btn ghost sm" onClick={() => setOpts(o => [...o, ''])}><Icon name="plus" size={16} /> اختيار تاني</button>}
        </fieldset>
      )}
      <div className="field" style={{ marginTop: 12 }}>
        <label htmlFor="qe-exp">{type === 'mcq' ? 'الشرح (اختياري)' : 'الإجابة النموذجية'}</label>
        <textarea id="qe-exp" value={exp} onChange={e => setExp(e.target.value)} />
      </div>
      {err && <p className="err-text" role="alert">{err}</p>}
    </Modal>
  );
}

/* ---------- بنك الصفحات: أكورديون لكل مصدر، وجواه صفحاته والبحث والعمليات ---------- */
const srcKeyOf = l => l.source || l.name;

function SourceSection({ g, bank, lib, own, selIds, setSelIds, commit, updateBank, notify, setOpts, goExam, setEditor, setDelQ, onNewRange, onEditRange, onDelRange, onDelSource, onRename, isOpen, onFlip }) {
  const [q, setQ] = useState('');
  const spec = useMemo(() => parsePageSearch(q), [q]);
  const [openP, setOpenP] = useState([]);
  const [selMode, setSelMode] = useState(false);
  const [selPages, setSelPages] = useState([]);
  const [delPagesOpen, setDelPagesOpen] = useState(false);

  const named = !g.unsourced;
  const items = g.items;
  const ranges = items.map(l => [+l.from, +l.to]);
  const lessonsAll = bank.lessons || [];
  /* صفحات المصدر: اللي جوه نطاقاته. وصفحات «بدون مصدر»: اللي مش داخلة في أي نطاق */
  const pages = useMemo(() => pageGroups(bank.qs).filter(p => {
    if (named) return ranges.some(([f, t]) => +p.page >= f && +p.page <= t);
    return !lessonsAll.some(l => +p.page >= l.from && +p.page <= l.to);
  }), [bank, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const pageSet = useMemo(() => new Set(pages.map(p => p.page)), [pages]);
  const hits = spec.active ? pages.filter(p => matchPage(p.page, spec)) : pages;
  const inG = bank.qs.filter(x => pageSet.has(x.page));
  const gc = typeCounts(inG);
  const on = named && (selIds.includes(bank.id) || items.every(l => selIds.includes(l.id)));
  const label = named ? ranges.map(([f, t]) => (f === t ? 'صفحة ' + f : `${f}–${t}`)).join('، ') : 'صفحات مش تابعة لمصدر';

  const toggleSel = () => {
    const ids = items.map(l => l.id);
    const all = ids.every(id => selIds.includes(id));
    setSelIds(p => (all ? p.filter(x => !ids.includes(x)) : [...new Set([...p, ...ids])]));
  };
  const flipP = k => setOpenP(p => (p.includes(k) ? p.filter(x => x !== k) : [...p, k]));

  /* حذف أكتر من صفحة: بنحذف أسئلة المستخدم بس (محتوى المالك للقراءة فقط) */
  const delCount = useMemo(() => {
    const m = new Map();
    bank.qs.forEach(x => { if (x.page && !x._sh && pageSet.has(x.page)) m.set(x.page, (m.get(x.page) || 0) + 1); });
    return m;
  }, [bank, pageSet]);
  const canPick = own && delCount.size > 0;
  const pickable = hits.filter(p => delCount.has(p.page));
  const allPicked = pickable.length > 0 && pickable.every(p => selPages.includes(p.page));
  const togglePick = p => setSelPages(s => (s.includes(p) ? s.filter(x => x !== p) : [...s, p]));
  const pickAll = () => setSelPages(s => (allPicked ? s.filter(p => !pickable.some(x => x.page === p)) : [...new Set([...s, ...pickable.map(x => x.page)])]));
  const exitSel = () => { setSelMode(false); setSelPages([]); setDelPagesOpen(false); };
  const closeDel = () => { setDelPagesOpen(false); if (!selMode) setSelPages([]); };
  const delOne = pg => { setSelPages([pg]); setDelPagesOpen(true); };
  const livePicked = selPages.filter(p => delCount.has(p));
  const selQCount = livePicked.reduce((n, p) => n + delCount.get(p), 0);
  const doDeletePages = () => {
    const set = new Set(livePicked);
    const qsLeft = bank.qs.filter(x => x._sh || !set.has(x.page));
    if (!qsLeft.length) {
      const ids = [bank.id, ...lessonsAll.map(l => l.id)];
      if (commit(lib.filter(s => s.id !== bank.id))) {
        setSelIds(p => p.filter(x => !ids.includes(x)));
        notify(`اتحذف ${set.size} ${set.size === 1 ? 'صفحة' : 'صفحات'} (${selQCount} سؤال)`);
        exitSel();
      }
      return;
    }
    const gone = lessonsAll.filter(l => !l._sh && !qsLeft.some(x => inLesson(x, l))).map(l => l.id);
    const ok = updateBank(b => ({ ...b, qs: sortQs(qsLeft), lessons: (b.lessons || []).filter(l => !gone.includes(l.id)) }));
    if (ok) {
      if (gone.length) setSelIds(p => p.filter(x => !gone.includes(x)));
      notify(`اتحذف ${set.size} ${set.size === 1 ? 'صفحة' : 'صفحات'} (${selQCount} سؤال)`);
      exitSel();
    }
  };

  const examOnPages = list => {
    const want = new Set(list.map(String));
    const lo = Math.min(...list.map(Number));
    const hi = Math.max(...list.map(Number));
    const off = pageGroups(combine(selEntries([bank], [bank.id]))).filter(p => p.page && +p.page >= lo && +p.page <= hi && !want.has(p.page)).map(p => p.key);
    setSelIds([bank.id]);
    setOpts(p => ({ ...p, pFrom: lo, pTo: hi, off, over: {}, perMcq: '', perEssay: '' }));
    setQ('');
    goExam();
  };

  const searchMsg = spec.active
    ? (hits.length ? `${hits.length} صفحة مطابقة ${spec.multi ? 'للأرقام دي' : 'لـ ' + spec.tokens[0].s}.` : 'مفيش صفحات بالأرقام دي في المصدر ده.')
    : 'للبحث بأكتر من رقم اكتبهم بينهم / مثلًا 1/2/4/6.';

  const src = named ? g.key : '';
  return (
    <li className={cx('file', on && 'on')}>
      <div className="file-row">
        {named ? (
          <label className="file-main">
            <input type="checkbox" checked={on} disabled={selIds.includes(bank.id)} onChange={toggleSel} />
            <span className="file-info">
              <b>{g.key}</b>
              <span className="muted small">{label} · {pages.length} صفحة · {inG.length} سؤال · {gc.mcq} اختياري · {gc.essay} مقالي</span>
            </span>
          </label>
        ) : (
          <div className="file-main">
            <span className="file-info">
              <b>بدون مصدر</b>
              <span className="muted small">{label} · {pages.length} صفحة · {inG.length} سؤال · {gc.mcq} اختياري · {gc.essay} مقالي</span>
            </span>
          </div>
        )}
        <button className="icon-btn" aria-expanded={isOpen} onClick={onFlip} aria-label={'فتح صفحات ' + (named ? g.key : 'بدون مصدر')} title="فتح الصفحات"><Icon name="back" size={16} className={cx('chev', isOpen && 'dn')} /></button>
        {named && own && items.some(l => !l._sh) && <button className="icon-btn" onClick={() => onRename(g)} aria-label={'تعديل اسم مصدر ' + g.key} title="تعديل اسم المصدر"><Icon name="edit" size={18} /></button>}
        {named && own && items.some(l => !l._sh) && <button className="icon-btn danger" onClick={() => onDelSource(g)} aria-label={'حذف مصدر ' + g.key} title="حذف المصدر وصفحاته"><Icon name="trash" size={18} /></button>}
      </div>

      {isOpen && (
        <div className="src-body">
          <div className="row src-tools">
            {own && <button className="btn ghost sm" onClick={() => setEditor({ page: '', src })}><Icon name="plus" size={16} /> سؤال</button>}
            {named && own && <button className="btn ghost sm" onClick={() => onNewRange(g.key)}><Icon name="plus" size={16} /> نطاق صفحات</button>}
            {canPick && !selMode && <button className="btn ghost sm" onClick={() => setSelMode(true)}><Icon name="trash" size={16} /> تحديد صفحات للحذف</button>}
            {spec.multi && hits.length > 1 && (
              <button className="btn ghost sm" onClick={() => examOnPages(hits.map(p => p.page))}>امتحان في الصفحات دي ({hits.length}) <Icon name="back" size={14} className="flip" /></button>
            )}
          </div>

          {named && (
            <div className="src-ranges">
              {items.map(l => (
                <span key={l.id} className="range-chip">
                  {l.from === l.to ? 'صفحة ' + l.from : `من ${l.from} إلى ${l.to}`}
                  {own && !l._sh && <button className="icon-btn" onClick={() => onEditRange(l)} aria-label="تعديل النطاق" title="تعديل"><Icon name="edit" size={15} /></button>}
                  {own && !l._sh && <button className="icon-btn danger" onClick={() => onDelRange(l)} aria-label="حذف النطاق" title="حذف النطاق"><Icon name="trash" size={15} /></button>}
                </span>
              ))}
            </div>
          )}

          <div className="searchbox sm">
            <input type="search" inputMode="text" aria-label="ابحث برقم الصفحة" value={q} onChange={e => setQ(e.target.value)} placeholder="ابحث برقم الصفحة: 56 أو 1/2/4/6 أو 5-8" />
            {q && <button className="btn ghost sm" onClick={() => setQ('')}>مسح</button>}
          </div>
          <p className="muted small">{searchMsg}</p>

          {selMode && (
            <div className="selbar" role="region" aria-label="حذف أكتر من صفحة">
              <span><b>{livePicked.length}</b> صفحة محددة{selQCount ? ` · ${selQCount} سؤال` : ''}</span>
              <div className="row">
                <button className="btn ghost sm" onClick={pickAll} disabled={!pickable.length}>{allPicked ? 'إلغاء تحديد المعروض' : 'تحديد المعروض'}</button>
                <button className="btn ghost sm" onClick={exitSel}>إلغاء</button>
                <button className="btn danger-solid sm" onClick={() => setDelPagesOpen(true)} disabled={!livePicked.length}><Icon name="trash" size={16} /> حذف المحدد</button>
              </div>
            </div>
          )}

          {!hits.length ? <p className="muted small pad">مفيش صفحات هنا.</p> : (
            <div className="page-list">
              {hits.map(p => {
                if (selMode) {
                  const n = delCount.get(p.page) || 0;
                  const picked = selPages.includes(p.page);
                  return (
                    <div key={p.page} className={cx('page-row', picked && 'picked')}>
                      <label className={cx('page-toggle', 'pick', !n && 'locked')} title={n ? '' : 'محتوى المالك للقراءة فقط'}>
                        <input type="checkbox" checked={picked} disabled={!n} onChange={() => togglePick(p.page)} />
                        <b>صفحة {p.page}</b>
                      </label>
                    </div>
                  );
                }
                const pon = openP.includes(p.page);
                const qitems = pon ? bank.qs.map((x, i) => ({ x, i })).filter(o => o.x.page === p.page) : [];
                return (
                  <div key={p.page} className={cx('page-row', pon && 'open')}>
                    <div className="page-head">
                      <button className="page-toggle" aria-expanded={pon} onClick={() => flipP(p.page)}>
                        <Icon name="back" size={16} className="chev" />
                        <b>صفحة {p.page}</b>
                      </button>
                      {own && delCount.has(p.page) && <button className="icon-btn danger" onClick={() => delOne(p.page)} aria-label={'حذف صفحة ' + p.page} title="حذف الصفحة"><Icon name="trash" size={16} /></button>}
                    </div>
                    {pon && (
                      <div className="page-body">
                        <ul className="qlist">
                          {qitems.map(({ x, i }) => (
                            <li key={i} className={cx('qitem', x.type)}>
                              <span className={cx('qtype', x.type)}>{x.type === 'mcq' ? 'اختياري' : 'مقالي'}</span>
                              <span className="qtext">{x.q}</span>
                              {own && !x._sh && <button className="icon-btn danger" onClick={() => setDelQ(i)} aria-label="حذف السؤال"><Icon name="trash" size={16} /></button>}
                            </li>
                          ))}
                        </ul>
                        {own && <button className="btn ghost sm" onClick={() => setEditor({ page: p.page, src })}><Icon name="plus" size={16} /> إضافة سؤال</button>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {delPagesOpen && livePicked.length > 0 && (
        <Modal title="حذف الصفحات المحددة" onClose={closeDel}
          footer={<>
            <button className="btn ghost" onClick={closeDel} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={doDeletePages}>احذف {livePicked.length} {livePicked.length === 1 ? 'صفحة' : 'صفحات'}</button>
          </>}>
          <p>هتحذف {livePicked.length} {livePicked.length === 1 ? 'صفحة' : 'صفحات'} ({selQCount} سؤال) نهائيًا من حسابك. محتوى المالك مش هيتأثر.</p>
          <p className="muted">{[...livePicked].sort((a, b) => (+a || 0) - (+b || 0)).join(' · ')}</p>
        </Modal>
      )}
    </li>
  );
}

function Library({ meta, subject, lib, mine, selIds, setSelIds, setOpts, commit, goExam, goAdd }) {
  const notify = useToast();
  const { can } = useContext(AuthCtx);
  const own = can.owner || can.tab('add'); /* بيعدّل في محتواه هو؛ محتوى المالك للقراءة بس */
  const bank = mine.find(s => s.bank);
  const legacy = mine.filter(s => !s.bank);
  const [open, setOpen] = useState([]); /* كل الأكورديونات مقفولة افتراضيًا */
  const [del, setDel] = useState(null);
  const [delSrc, setDelSrc] = useState(null);
  const [delQ, setDelQ] = useState(null);
  const [editor, setEditor] = useState(null);
  const [lessonOpen, setLessonOpen] = useState(false);
  const [ln, setLn] = useState({ name: '', from: '', to: '' });
  const [editId, setEditId] = useState(null);
  const [lerr, setLerr] = useState('');

  const isOpen = k => open.includes(k);
  const flip = k => setOpen(p => (p.includes(k) ? p.filter(x => x !== k) : [...p, k]));
  const groups = useMemo(() => (bank ? pageGroups(bank.qs) : []), [bank]);
  const bankPages = groups.map(g => +g.page);
  const lessons = bank ? bank.lessons || [] : [];

  const toggle = id => setSelIds(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const visibleIds = [...(bank ? [bank.id] : []), ...legacy.map(s => s.id)];
  const allSel = visibleIds.length > 0 && visibleIds.every(id => selIds.includes(id));
  const toggleAll = () => setSelIds(p => (allSel ? p.filter(id => !visibleIds.includes(id)) : [...new Set([...p, ...visibleIds])]));

  const updateBank = fn => commit(lib.map(s => (s.id === bank.id ? withDefaultSource(fn(s)) : s)));
  const [ren, setRen] = useState(null); /* تعديل اسم مصدر: { g, name, err } */

  /* ---------- المصادر: كل مصدر = اسم + نطاق صفحات أو أكتر (بيتخزنوا جوه البنك) ---------- */
  const sources = sourcesOf(bank);
  const secGroups = (() => {
    const m = new Map();
    lessons.forEach(l => { const k = srcKeyOf(l); if (!m.has(k)) m.set(k, { key: k, items: [] }); m.get(k).items.push(l); });
    const list = [...m.values()].sort((a, b) => sources.indexOf(a.key) - sources.indexOf(b.key));
    const loose = groups.some(p => !lessons.some(l => +p.page >= l.from && +p.page <= l.to));
    return loose ? [...list, { key: '', unsourced: true, items: [] }] : list;
  })();

  const saveQuestion = nq => {
    const r = addToLibrary(lib, subject, [nq], [], '');
    if (!r.added) return 'السؤال ده موجود قبل كده في نفس الصفحة.';
    let next = r.lib;
    /* لو الصفحة برّه نطاقات المصدر بنضيفها للمصدر */
    const src = editor && editor.src;
    if (src && r.bank) {
      const p = +nq.page;
      const covered = (r.bank.lessons || []).some(l => srcKeyOf(l) === src && p >= l.from && p <= l.to);
      if (!covered) {
        const nl = { id: uid(), name: src, from: p, to: p, source: src };
        next = next.map(s => (s.id === r.bank.id ? { ...s, lessons: [...(s.lessons || []), nl], sources: [...new Set([...(s.sources || []), src])] } : s));
      }
    }
    if (r.bank) next = next.map(s => (s.id === r.bank.id ? withDefaultSource(s) : s));
    if (!commit(next)) return 'المتصفح مش سامح بالحفظ.';
    notify(`اتضاف السؤال في صفحة ${nq.page}${src ? ' · مصدر «' + src + '»' : ''}`);
    setEditor(null);
    return '';
  };
  const doDeleteQ = () => {
    updateBank(b => ({ ...b, qs: sortQs(b.qs.filter((_, i) => i !== delQ)) }));
    notify('اتحذف السؤال');
    setDelQ(null);
  };
  const doDelete = () => {
    const ids = [del.id, ...(del.lessons || []).map(l => l.id)];
    if (commit(lib.filter(s => s.id !== del.id))) { setSelIds(p => p.filter(x => !ids.includes(x))); notify('اتحذف'); }
    setDel(null);
  };
  const delRange = l => {
    if (updateBank(b => ({ ...b, lessons: (b.lessons || []).filter(y => y.id !== l.id) }))) {
      setSelIds(p => p.filter(x => x !== l.id));
      notify(`اتحذف نطاق الصفحات ${l.from === l.to ? l.from : l.from + '–' + l.to} من «${srcKeyOf(l)}» (أي صفحات فضلت من غير مصدر بتروح لـ «${DEFAULT_SRC}»)`);
    }
  };
  /* حذف مصدر: بنحذف نطاقاته وأسئلة صفحاته اللي المستخدم ضافها (محتوى المالك مش بيتأثر) */
  const srcDelInfo = g => {
    const mineQs = bank.qs.filter(x => !x._sh && g.items.some(l => inLesson(x, l)));
    return { n: mineQs.length, pages: new Set(mineQs.map(x => x.page)).size };
  };
  const doDeleteSource = () => {
    const g = delSrc;
    const ids = g.items.filter(l => !l._sh).map(l => l.id);
    const qsLeft = bank.qs.filter(x => x._sh || !g.items.some(l => inLesson(x, l)));
    if (!qsLeft.length) {
      const all = [bank.id, ...lessons.map(l => l.id)];
      if (commit(lib.filter(s => s.id !== bank.id))) { setSelIds(p => p.filter(x => !all.includes(x))); notify(`اتحذف مصدر «${g.key}»`); }
    } else if (updateBank(b => ({ ...b, qs: sortQs(qsLeft), lessons: (b.lessons || []).filter(y => !ids.includes(y.id)), sources: (b.sources || []).filter(x => x !== g.key) }))) {
      setSelIds(p => p.filter(x => !ids.includes(x)));
      notify(`اتحذف مصدر «${g.key}»`);
    }
    setDelSrc(null);
  };

  const doRename = () => {
    const nn = ren.name.trim();
    if (!nn) { setRen({ ...ren, err: 'اكتب اسم المصدر.' }); return; }
    const ids = ren.g.items.filter(l => !l._sh).map(l => l.id);
    if (nn !== ren.g.key && updateBank(b => ({
      ...b,
      lessons: (b.lessons || []).map(l => (ids.includes(l.id) ? { ...l, name: nn, source: nn } : l)),
      sources: [...new Set([...(b.sources || []).map(x => (x === ren.g.key ? nn : x)), nn])],
    }))) notify(`اتغير اسم المصدر إلى «${nn}»`);
    setRen(null);
  };
  const openLesson = name => { setEditId(null); setLessonOpen(true); setLn({ name: name || '', from: '', to: '' }); setLerr(''); };
  const editLesson = l => { setEditId(l.id); setLessonOpen(true); setLn({ name: srcKeyOf(l), from: l.from, to: l.to }); setLerr(''); };
  const minB = bankPages.length ? Math.min(...bankPages) : 1;
  const maxB = bankPages.length ? Math.max(...bankPages) : 1;
  const saveLesson = () => {
    const name = ln.name.trim();
    const from = +ln.from;
    const to = +(ln.to || ln.from);
    if (!name) { setLerr('اكتب اسم المصدر.'); return; }
    if (!from) { setLerr('حدد صفحة البداية.'); return; }
    if (from > to) { setLerr('صفحة البداية أكبر من النهاية.'); return; }
    if (from < minB || to > maxB) { setLerr(`الصفحات المتاحة من ${minB} إلى ${maxB} بس.`); return; }
    if (!bank.qs.some(x => inLesson(x, { from, to }))) { setLerr('مفيش أسئلة في الصفحات دي.'); return; }
    const withSrc = b => ({ ...b, sources: [...new Set([...(b.sources || []), name])] });
    if (editId) {
      if (updateBank(b => withSrc({ ...b, lessons: (b.lessons || []).map(y => (y.id === editId ? { ...y, name, from, to, source: name } : y)) }))) {
        notify(`اتعدّل مصدر «${name}»`);
        setLn({ name: '', from: '', to: '' });
        setLessonOpen(false);
      }
      return;
    }
    const l = { id: uid(), name, from, to, source: name };
    if (updateBank(b => withSrc({ ...b, lessons: [...(b.lessons || []), l] }))) {
      setSelIds(p => [...p, l.id]);
      notify(`اتضاف نطاق لمصدر «${name}»`);
      setLn({ name: '', from: '', to: '' });
      setLessonOpen(false);
    }
  };
  /* ممنوع رقم أكبر من آخر صفحة موجودة */
  const numField = k => e => setLn({ ...ln, [k]: e.target.value === '' ? '' : Math.min(maxB, Math.max(1, parseInt(e.target.value, 10) || 1)) });
  const fixLn = k => () => { if (ln[k] !== '' && +ln[k] < minB) setLn(p => ({ ...p, [k]: minB })); };

  const empty = mine.length === 0;

  return (
    <section className="card" aria-labelledby="lib-h">
      <div className="card-head">
        <h2 id="lib-h"><Icon name="list" size={20} /> بنك الصفحات · {meta.label}</h2>
        <div className="row">
          {own && bank && <button className="btn ghost sm" onClick={() => openLesson('')}><Icon name="plus" size={16} /> مصدر جديد</button>}
          {visibleIds.length > 0 && <button className="btn ghost sm" onClick={toggleAll}>{allSel ? 'إلغاء التحديد' : 'تحديد الكل'}</button>}
        </div>
      </div>

      {empty ? (
        <div className="empty">
          <Icon name="file" size={34} />
          <p>مفيش صفحات لسه.</p>
          {own && <button className="btn primary" onClick={goAdd}><Icon name="plus" size={16} /> ضيف أول ملف</button>}
        </div>
      ) : (
        <>
          <p className="muted small">كل مصدر أكورديون: افتحه وهتلاقي صفحاته والبحث وإضافة الأسئلة وحذف الصفحات. علّم على مصدر عشان تعمل منه امتحان.</p>
          <ul className="files">
            {bank && secGroups.map(g => (
              <SourceSection key={g.unsourced ? '_none' : g.key} g={g} bank={bank} lib={lib} own={own} selIds={selIds} setSelIds={setSelIds}
                commit={commit} updateBank={updateBank} notify={notify} setOpts={setOpts} goExam={goExam} setEditor={setEditor} setDelQ={setDelQ}
                onNewRange={openLesson} onEditRange={editLesson} onDelRange={delRange} onDelSource={setDelSrc} onRename={g => setRen({ g, name: g.key, err: '' })}
                isOpen={isOpen('s:' + (g.unsourced ? '_none' : g.key))} onFlip={() => flip('s:' + (g.unsourced ? '_none' : g.key))} />
            ))}

            {legacy.map(s => {
              const c = typeCounts(s.qs);
              const on = selIds.includes(s.id);
              return (
                <li key={s.id} className={cx('file', on && 'on')}>
                  <div className="file-row">
                    <label className="file-main">
                      <input type="checkbox" checked={on} onChange={() => toggle(s.id)} />
                      <span className="file-info">
                        <b>{s.name}</b>
                        <span className="muted small">ملف بدون أرقام صفحات · {s.qs.length} سؤال · {c.mcq} اختياري · {c.essay} مقالي{s.created ? ' · ' + fmtDate(s.created) : ''}</span>
                      </span>
                    </label>
                    {own && !s._sh && <button className="icon-btn danger" onClick={() => setDel(s)} aria-label={'حذف ' + s.name}><Icon name="trash" size={18} /></button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {editor && <QEditor page={editor.page} src={editor.src} onClose={() => setEditor(null)} onSave={saveQuestion} />}

      {lessonOpen && bank && (
        <Modal title={editId ? 'تعديل النطاق' : 'نطاق صفحات لمصدر'} onClose={() => setLessonOpen(false)}
          footer={<>
            <button className="btn ghost" onClick={() => setLessonOpen(false)}>إلغاء</button>
            <button className="btn primary" onClick={saveLesson}>{editId ? 'حفظ التعديل' : 'حفظ'}</button>
          </>}>
          <div className="field">
            <label htmlFor="ln-name">اسم المصدر</label>
            <input id="ln-name" type="text" list="src-list-lib" maxLength={60} value={ln.name} onChange={e => setLn({ ...ln, name: e.target.value })} placeholder="مثال: كتاب المدرسة" data-autofocus />
            <datalist id="src-list-lib">{sources.map(x => <option key={x} value={x} />)}</datalist>
          </div>
          <div className="grid2 tight" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="ln-from">من صفحة</label>
              <input id="ln-from" type="number" min={minB} max={maxB} inputMode="numeric" value={ln.from} placeholder={String(minB)} onChange={numField('from')} onBlur={fixLn('from')} />
            </div>
            <div className="field">
              <label htmlFor="ln-to">إلى صفحة</label>
              <input id="ln-to" type="number" min={minB} max={maxB} inputMode="numeric" value={ln.to} placeholder={String(ln.from || maxB)} onChange={numField('to')} onBlur={fixLn('to')} />
            </div>
          </div>
          <p className="muted small">الصفحات المتاحة من {minB} إلى {maxB}، ومينفعش تحدد صفحة برّه الحدود دي.</p>
          {lerr && <p className="err-text" role="alert">{lerr}</p>}
        </Modal>
      )}

      {delQ != null && bank && bank.qs[delQ] && (
        <Modal title="حذف السؤال" onClose={() => setDelQ(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDelQ(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={doDeleteQ}>احذف</button>
          </>}>
          <p>هتحذف السؤال ده من صفحة {bank.qs[delQ].page}:</p>
          <p className="muted">{bank.qs[delQ].q}</p>
        </Modal>
      )}

      {ren && (
        <Modal title="تعديل اسم المصدر" onClose={() => setRen(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setRen(null)}>إلغاء</button>
            <button className="btn primary" onClick={doRename}>حفظ الاسم</button>
          </>}>
          <div className="field">
            <label htmlFor="ren-name">اسم المصدر</label>
            <input id="ren-name" type="text" maxLength={60} value={ren.name} onChange={e => setRen({ ...ren, name: e.target.value, err: '' })}
              onKeyDown={e => { if (e.key === 'Enter') doRename(); }} data-autofocus />
          </div>
          <p className="muted small">لو كتبت اسم مصدر موجود، الصفحات بتتدمج فيه.</p>
          {ren.err && <p className="err-text" role="alert">{ren.err}</p>}
        </Modal>
      )}

      {delSrc && bank && (
        <Modal title="حذف المصدر" onClose={() => setDelSrc(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDelSrc(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={doDeleteSource}>احذف المصدر</button>
          </>}>
          <p>هتحذف مصدر «{delSrc.key}» بكل صفحاته ({srcDelInfo(delSrc).pages} صفحة · {srcDelInfo(delSrc).n} سؤال) نهائيًا من حسابك. محتوى المالك مش هيتأثر.</p>
        </Modal>
      )}

      {del && (
        <Modal title="حذف الملف" onClose={() => setDel(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDel(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={doDelete}>احذف</button>
          </>}>
          <p>هتحذف «{del.name}» ({del.qs.length} سؤال) نهائيًا من حسابك. محتوى المالك مش هيتأثر.</p>
        </Modal>
      )}
    </section>
  );
}

/* ---------- إعداد الامتحان ---------- */
function Setup({ srcGroups, selIds, bankId, onToggleSrc, sel, isAll, qs, opts, setOpts, plan, total, rangeErr, canStart, onCreate, goAdd, defaultName }) {
  const o = opts;
  const [naming, setNaming] = useState(false);
  const [nameVal, setNameVal] = useState('');
  const [pq, setPq] = useState('');
  const pspec = parsePageSearch(pq);
  const set = patch => setOpts(p => ({ ...p, ...patch }));
  const paged = plan.paged;
  const rc = { mcq: plan.avail.rangeMcq, essay: plan.avail.rangeEssay };
  const any = rc.mcq + rc.essay;

  /* لو النوع المختار مش موجود في الملفات المحددة نرجع لـ "الكل" */
  useEffect(() => {
    if (!sel.length || !any) return;
    if ((o.mode === 'mcq' && !rc.mcq) || (o.mode === 'essay' && !rc.essay)) set({ mode: 'all' });
  }, [rc.mcq, rc.essay, o.mode, sel.length]);

  if (!sel.length) {
    return (
      <div className="card setup empty-setup">
        <h2>إنشاء امتحان</h2>
        <p className="muted">لسه مفيش أسئلة في المادة دي. ضيف ملف الأول وبعدها هنا هتظبط الصفحات ونوع الأسئلة وعددها.</p>
        <button className="btn primary" onClick={goAdd}><Icon name="plus" size={16} /> ضيف ملف</button>
      </div>
    );
  }

  const MODES = [
    { v: 'all', t: 'الاتنين', off: !any },
    { v: 'mcq', t: 'اختياري', off: !rc.mcq },
    { v: 'essay', t: 'مقالي', off: !rc.essay },
  ];
  const num = k => e => { const v = e.target.value; set({ [k]: v === '' ? '' : Math.max(1, parseInt(v, 10) || 1) }); };
  const clamp = (k, max) => () => { if (o[k] !== '' && max > 0 && +o[k] > max) set({ [k]: max }); };

  const pageNums = paged ? pageGroups(qs).filter(g => g.page).map(g => +g.page) : [];
  const minP = pageNums.length ? Math.min(...pageNums) : '';
  const maxP = pageNums.length ? Math.max(...pageNums) : '';
  const pRangeErr = !!(o.pFrom && o.pTo && +o.pFrom > +o.pTo);
  const idx = paged ? pageRows(qs, o, true) : [];
  const multiSrc = new Set(idx.map(r => r.g.src)).size > 1;
  const view = pspec.active ? idx.filter(r => matchPage(r.g.page, pspec)) : idx;
  const overOf = key => (o.over || {})[key] || {};
  const setOver = (key, k, max) => e => {
    const v = e.target.value;
    const val = v === '' ? '' : Math.min(max || 9999, Math.max(1, parseInt(v, 10) || 1));
    set({ over: { ...o.over, [key]: { ...overOf(key), [k]: val } } });
  };
  const toggleOff = key => set({ off: o.off.includes(key) ? o.off.filter(x => x !== key) : [...o.off, key] });

  return (
    <div className="card setup">
      <h2>إنشاء امتحان</h2>

      <div className="source">
        <span className="muted small">المصدر ({isAll ? 'كل محتوى المادة' : `${sel.length} ${sel.every(e => e.lesson) ? 'مصدر' : 'اختيار'}`} · {qs.length} سؤال)</span>
        <div className="tags">{sel.map(e => <span key={e.id} className="tag">{e.name}</span>)}</div>
      </div>

      {srcGroups.length > 0 && (
        <fieldset className="fs">
          <legend>المصدر <span className="muted small">(اختار مصدر أو أكتر · سيبه من غير تحديد لكل المصادر)</span></legend>
          <div className="tags">
            {srcGroups.map(g => {
              const on = (!!bankId && selIds.includes(bankId)) || g.ids.every(id => selIds.includes(id));
              return (
                <label key={g.key} className={cx('srcchip', on && 'on')}>
                  <input type="checkbox" checked={on} onChange={() => onToggleSrc(g)} />{g.key}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      <fieldset className="fs">
        <legend>شكل الامتحان</legend>
        <div className="seg two" role="radiogroup">
          {[[false, 'عادي'], [true, 'شامل (عشوائي)']].map(([v, t]) => (
            <label key={t} className={cx('seg-item', !!o.comp === v && 'on')}>
              <input type="radio" name="examkind" checked={!!o.comp === v} onChange={() => set({ comp: v })} />{t}
            </label>
          ))}
        </div>
        {o.comp && <p className="muted small" style={{ marginTop: 8 }}>الامتحان الشامل: حدد عدد الأسئلة من كل نوع، وبيتسحبوا عشوائي من الصفحات اللي تعلّم عليها تحت.</p>}
      </fieldset>

      <fieldset className="fs">
        <legend>نوع الأسئلة</legend>
        <div className="seg" role="radiogroup">
          {MODES.map(m => (
            <label key={m.v} className={cx('seg-item', o.mode === m.v && 'on', m.off && 'off')}>
              <input type="radio" name="mode" value={m.v} checked={o.mode === m.v} disabled={m.off} onChange={() => set({ mode: m.v })} />
              {m.t}
            </label>
          ))}
        </div>
      </fieldset>

      {o.comp && (
        <fieldset className="fs">
          <legend>عدد الأسئلة</legend>
          <div className="grid2 tight">
            <div className="field">
              <label htmlFor="cMcq">عدد الاختياري <span className="muted small">من {plan.avail.mcq}</span></label>
              <input id="cMcq" type="number" min="0" max={plan.avail.mcq || undefined} value={o.cMcq} placeholder="0"
                disabled={!plan.avail.mcq} onChange={num('cMcq')} onBlur={clamp('cMcq', plan.avail.mcq)} />
            </div>
            <div className="field">
              <label htmlFor="cEssay">عدد المقالي <span className="muted small">من {plan.avail.essay}</span></label>
              <input id="cEssay" type="number" min="0" max={plan.avail.essay || undefined} value={o.cEssay} placeholder="0"
                disabled={!plan.avail.essay} onChange={num('cEssay')} onBlur={clamp('cEssay', plan.avail.essay)} />
            </div>
          </div>
        </fieldset>
      )}

      {paged ? (
        <>
          <fieldset className="fs">
            <legend>نطاق الصفحات {pageNums.length > 0 && <span className="muted small">(من {minP} إلى {maxP})</span>}</legend>
            <div className="grid2 tight">
              <div className="field">
                <label htmlFor="pFrom">من صفحة</label>
                <input id="pFrom" type="number" min="1" value={o.pFrom} placeholder={String(minP)} onChange={num('pFrom')} aria-invalid={pRangeErr} />
              </div>
              <div className="field">
                <label htmlFor="pTo">إلى صفحة</label>
                <input id="pTo" type="number" min="1" value={o.pTo} placeholder={String(maxP)} onChange={num('pTo')} aria-invalid={pRangeErr} />
              </div>
            </div>
            {pRangeErr && <p className="err-text">رقم صفحة البداية أكبر من رقم النهاية.</p>}
          </fieldset>

          <fieldset className="fs">
            <legend>فهرس الصفحات <span className="muted small">({plan.comp ? plan.pages : plan.rows.length} صفحة في الامتحان)</span></legend>
            <p className="muted small">{o.comp ? 'علّم على الصفحات اللي عاوز تسحب منها، والأسئلة بتتختار عشوائي من مجموعها.' : 'علّم على الصفحات اللي عاوزها، واكتب عدد الأسئلة لأي صفحة في الجدول (سيبه فاضي لو عاوز كل أسئلتها).'}</p>
            <div className="searchbox sm">
              <label htmlFor="pidxq" className="sr">دوّر على صفحة في الفهرس</label>
              <input id="pidxq" type="search" inputMode="numeric" value={pq} onChange={e => setPq(e.target.value)} placeholder="دوّر على صفحة: 56 أو 1/2/4/6" />
            </div>
            {view.length ? (
              <div className="pidx-table">
                <div className={cx('prow', 'head', o.comp && 'comp')}><span>الصفحة</span>{!o.comp && <><span>اختياري</span><span>مقالي</span></>}</div>
                {view.map((r, i) => (
                  <React.Fragment key={r.g.key}>
                    {multiSrc && (i === 0 || view[i - 1].g.src !== r.g.src) && <div className="pfile">{r.g.src || 'بدون اسم'}</div>}
                    <div className={cx('prow', !r.on && 'off', o.comp && 'comp')}>
                      <label className="pl">
                        <input type="checkbox" checked={r.on} onChange={() => toggleOff(r.g.key)} aria-label={'تضمين ' + pageLabel(r.g)} />
                        <span><b>{pageLabel(r.g)}</b>{r.g.source && <span className="psrc inline">{r.g.source}</span>}<span className="muted small"> {r.g.mcq} اختياري · {r.g.essay} مقالي</span></span>
                      </label>
                      {!o.comp && <>
                        <input type="number" min="1" max={r.maxM || undefined} value={overOf(r.g.key).m ?? ''} placeholder={r.maxM ? String(r.defM) : '-'}
                          disabled={!r.on || !r.maxM} onChange={setOver(r.g.key, 'm', r.maxM)} aria-label={'عدد الاختياري من ' + pageLabel(r.g)} />
                        <input type="number" min="1" max={r.maxE || undefined} value={overOf(r.g.key).e ?? ''} placeholder={r.maxE ? String(r.defE) : '-'}
                          disabled={!r.on || !r.maxE} onChange={setOver(r.g.key, 'e', r.maxE)} aria-label={'عدد المقالي من ' + pageLabel(r.g)} />
                      </>}
                    </div>
                  </React.Fragment>
                ))}
              </div>
            ) : <p className="muted small">{pspec.active ? 'مفيش صفحة بالرقم ده في النطاق.' : 'مفيش صفحات في النطاق ده.'}</p>}
          </fieldset>
        </>
      ) : (
        <>
          {!o.comp && <div className="grid2 tight">
            <div className="field">
              <label htmlFor="nMcq">عدد الاختياري <span className="muted small">من {plan.avail.mcq}</span></label>
              <input id="nMcq" type="number" min="1" max={plan.avail.mcq || undefined} value={o.nMcq} placeholder="الكل"
                disabled={!plan.avail.mcq} onChange={num('nMcq')} onBlur={clamp('nMcq', plan.avail.mcq)} />
            </div>
            <div className="field">
              <label htmlFor="nEssay">عدد المقالي <span className="muted small">من {plan.avail.essay}</span></label>
              <input id="nEssay" type="number" min="1" max={plan.avail.essay || undefined} value={o.nEssay} placeholder="الكل"
                disabled={!plan.avail.essay} onChange={num('nEssay')} onBlur={clamp('nEssay', plan.avail.essay)} />
            </div>
          </div>}

          <fieldset className="fs">
            <legend>نطاق الأسئلة <span className="muted small">(اختياري، من 1 إلى {qs.length})</span></legend>
            <div className="grid2 tight">
              <div className="field">
                <label htmlFor="from">من سؤال رقم</label>
                <input id="from" type="number" min="1" max={qs.length} value={o.from} placeholder="1" onChange={num('from')} aria-invalid={rangeErr} />
              </div>
              <div className="field">
                <label htmlFor="to">إلى سؤال رقم</label>
                <input id="to" type="number" min="1" max={qs.length} value={o.to} placeholder={String(qs.length)} onChange={num('to')} aria-invalid={rangeErr} />
              </div>
            </div>
            {rangeErr && <p className="err-text">رقم البداية أكبر من رقم النهاية.</p>}
            {sel.length > 1 && <p className="muted small">الترقيم بعد جمع الملفات المحددة بالترتيب من الأقدم للأحدث.</p>}
          </fieldset>
        </>
      )}

      {!o.comp && <label className="check"><input type="checkbox" checked={o.shuffle} onChange={e => set({ shuffle: e.target.checked })} />
        <span>ترتيب واختيار عشوائي للأسئلة <span className="muted small">(لو حددت عدد أقل من المتاح بيتسحب عشوائي)</span></span></label>}
      <label className="check"><input type="checkbox" checked={o.shuffleOpts} onChange={e => set({ shuffleOpts: e.target.checked })} />
        <span>خلط ترتيب الاختيارات <span className="muted small">(لا تفعّله لو فيه اختيارات زي «جميع ما سبق»)</span></span></label>

      <div className={cx('summary', !canStart && 'bad')}>
        {canStart
          ? <><b>{total}</b> سؤال في الامتحان <span className="muted small">({plan.mcq} اختياري + {plan.essay} مقالي{paged ? ` من ${plan.comp ? plan.pages : plan.rows.length} صفحة` : ''}{plan.comp ? ' · عشوائي' : ''})</span></>
          : <span>{rangeErr ? 'صحّح النطاق الأول.' : o.comp ? 'اكتب عدد الأسئلة من كل نوع (أكبر من صفر) وتأكد إن فيه صفحات محددة.' : 'مفيش أسئلة بالاختيارات دي، غيّر النوع أو النطاق.'}</span>}
      </div>
      <button className="btn primary lg block" disabled={!canStart} onClick={() => { setNameVal(''); setNaming(true); }}><Icon name="plus" size={18} /> إنشاء الامتحان</button>
      <p className="muted small center-note">هتكتب اسم الامتحان قبل ما يتنشأ، وبعدها بيتحفظ في تبويب «الامتحانات».</p>

      {naming && (
        <Modal title="اسم الامتحان" onClose={() => setNaming(false)}
          footer={<>
            <button className="btn ghost" onClick={() => setNaming(false)}>رجوع</button>
            <button className="btn primary" onClick={() => { if (onCreate(nameVal)) { setNaming(false); setPq(''); } }}><Icon name="check" size={16} /> إنشاء الامتحان</button>
          </>}>
          <div className="field">
            <label htmlFor="examName">اكتب اسم الامتحان</label>
            <input id="examName" type="text" maxLength={80} value={nameVal} placeholder={defaultName} data-autofocus
              onChange={e => setNameVal(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && onCreate(nameVal)) { setNaming(false); setPq(''); } }} />
            <span className="muted small">لو سبته فاضي هيتسمّى «{defaultName}».</span>
          </div>
          <p className="muted small" style={{ marginTop: 12 }}>{total} سؤال ({plan.mcq} اختياري + {plan.essay} مقالي)</p>
        </Modal>
      )}
    </div>
  );
}

/* ---------- نتائجي: نتايج الامتحانات (والمالك يقدر يشوف نتايج أي مستخدم) ---------- */
/* subject = null معناها كل المواد (صفحة نتائجي الرئيسية) */
function ResultsTab({ subject, exams, active }) {
  const { can } = useContext(AuthCtx);
  const notify = useToast();
  const [who, setWho] = useState('me');
  const [users, setUsers] = useState(null);
  const [other, setOther] = useState(null);
  const [review, setReview] = useState(null);

  useEffect(() => {
    if (!can.owner || !active || users) return;
    cloud.listAccounts().then(l => setUsers(l.filter(a => a.role !== 'owner'))).catch(e => { setUsers([]); notify(cloud.friendlyError(e), 'err'); });
  }, [can.owner, active, users, notify]);

  useEffect(() => {
    if (who === 'me') { setOther(null); return undefined; }
    let live = true;
    setOther({ loading: true, items: [] });
    cloud.getUserView(who).then(v => {
      if (!live) return;
      const base = exams.filter(e => !e._sh).map(e => ({ ...e, history: undefined, last: null, best: 0, attempts: 0 }));
      const ids = new Set(base.map(e => e.id));
      const items = [...base, ...v.exams.filter(e => !ids.has(e.id) && (!subject || e.subject === subject))]
        .map(e => (v.results[e.id] ? { ...e, ...v.results[e.id] } : e))
        .sort((a, b) => (b.created || 0) - (a.created || 0));
      setOther({ loading: false, items });
    }).catch(e => { if (live) { setOther({ loading: false, items: [] }); notify(cloud.friendlyError(e), 'err'); } });
    return () => { live = false; };
  }, [who, subject]); // eslint-disable-line react-hooks/exhaustive-deps

  const viewing = who === 'me' ? null : (users || []).find(u => u.uid === who);
  const items = who === 'me' ? exams : (other ? other.items : []);
  const solved = items.filter(e => histOf(e).length);
  const lastOf = e => { const h = histOf(e); return h[h.length - 1]; };
  const avg = solved.length ? Math.round(solved.reduce((t, e) => t + (lastOf(e).pct || 0), 0) / solved.length) : 0;
  const best = solved.reduce((m, e) => Math.max(m, ...histOf(e).filter(h => h.kind === 'full').map(h => h.pct), 0), 0);

  return (
    <section className="exams-list" aria-labelledby="res-h">
      <div className="card-head">
        <h2 id="res-h"><Icon name="results" size={20} className="ic" /> {viewing ? 'نتايج ' + (viewing.name || viewing.identifier) : 'نتائجي'}</h2>
        {can.owner && (
          <div className="field" style={{ margin: 0 }}>
            <label htmlFor="res-who" className="sr">عرض نتايج</label>
            <select id="res-who" value={who} onChange={e => setWho(e.target.value)}>
              <option value="me">نتايجي أنا</option>
              {(users || []).map(u => <option key={u.uid} value={u.uid}>{u.name || u.identifier}</option>)}
            </select>
          </div>
        )}
      </div>

      {other && other.loading && <p className="muted">جاري التحميل...</p>}
      {!(other && other.loading) && items.length === 0 && (
        <div className="card setup empty-setup"><p className="muted">مفيش امتحانات {subject ? 'في المادة دي ' : ''}لسه.</p></div>
      )}
      {!(other && other.loading) && items.length > 0 && (
        <div className="card">
          <p><b>{solved.length}</b> امتحان اتحل من {items.length}
            {solved.length > 0 && <> · متوسط آخر النتايج <b>{avg}%</b> · أعلى نتيجة <b>{best}%</b></>}</p>
        </div>
      )}
      {!(other && other.loading) && items.map(ex => {
        const hist = histOf(ex);
        const last = hist[hist.length - 1] || {};
        return (
          <article key={ex.id} className="card exam-item">
            <div className="ei-main">
              <h3>{ex.name} {ex._sh && <span className="count">من المالك</span>}</h3>
              <div className="muted small">{!subject && subjectMeta(ex.subject) ? subjectMeta(ex.subject).label + ' · ' : ''}{ex.qs ? ex.qs.length + ' سؤال · ' : ''}{hist.length ? `${hist.length} محاولة` : 'لسه ما اتحلش'}</div>
              {hist.length > 0 && last.total > 0 && <ScoreBreakdown h={last} best={ex.best} />}
              {hist.length > 0 && (
                <div className="ei-hist">
                  <span className="muted small">المحاولات بالترتيب (دوس على أي محاولة تشوف أخطاءها):</span>
                  <div className="hist-list">
                    {hist.map((h, k) => (
                      <button key={h.aid} className={cx('hist-chip', h.pct >= 50 ? 'ok' : 'bad')} onClick={() => setReview({ ex, h, n: k + 1 })}>
                        <b>{k + 1}</b>{h.kind === 'wrong' ? ' · أخطاء' : ''} · {h.right}/{h.total} · {h.pct}%
                        <span className="hist-w">{h.wrong.length ? h.wrong.length + ' خطأ' : 'من غير أخطاء'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </article>
        );
      })}
      {review && <ReviewWrong ex={review.ex} h={review.h} n={review.n} onClose={() => setReview(null)} />}
    </section>
  );
}

/* صفحة نتائجي الرئيسية: نتايج كل المواد */
export function ResultsPage() {
  const { can } = useContext(AuthCtx);
  const exams = useMemo(() => loadExams().filter(e => can.subject(e.subject)).sort((a, b) => (b.created || 0) - (a.created || 0)), [can]);
  return (
    <main className="container">
      <Breadcrumb items={[{ label: 'المواد', href: '#/' }, { label: 'نتائجي' }]} />
      <ResultsTab subject={null} exams={exams} active />
    </main>
  );
}

/* ---------- الامتحانات المنشأة ---------- */
function ExamsList({ exams: allList, kind, setKind, onStart, onStartWrong, onRename, onDelete, goCreate }) {
  const { can } = useContext(AuthCtx);
  const canMake = can.owner || can.tab('exam');
  const canAnswers = can.owner || can.tab('answers');
  const [ansEx, setAnsEx] = useState(null);
  const [printEx, setPrintEx] = useState(null);
  const [renaming, setRenaming] = useState(null);
  const [nm, setNm] = useState('');
  const [del, setDel] = useState(null);
  const [review, setReview] = useState(null);

  const KINDS = [
    { k: 'pages', t: 'امتحانات الصفحات', icon: 'list' },
    { k: 'lessons', t: 'امتحانات الدروس', icon: 'layers' },
  ];
  const nOf = k => allList.filter(e => examOrigin(e) === k).length;
  const exams = allList.filter(e => examOrigin(e) === kind);
  const onKindKey = e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const next = KINDS[(KINDS.findIndex(t => t.k === kind) + 1) % KINDS.length];
    setKind(next.k);
    setTimeout(() => document.getElementById('extab-' + next.k)?.focus(), 0);
  };
  const kindTabs = (
    <div className="tabs ex-tabs" role="tablist" aria-label="نوع الامتحانات" onKeyDown={onKindKey}>
      {KINDS.map(t => (
        <button key={t.k} id={'extab-' + t.k} role="tab" aria-selected={kind === t.k} tabIndex={kind === t.k ? 0 : -1}
          className={cx('tab', kind === t.k && 'on')} onClick={() => setKind(t.k)}>
          <Icon name={t.icon} size={16} /> {t.t} <span className="count">{nOf(t.k)}</span>
        </button>
      ))}
    </div>
  );

  if (!exams.length) {
    const lessonsKind = kind === 'lessons';
    return (
      <div className="exams-list">
        {kindTabs}
        <div className="card setup empty-setup">
          <h2>{lessonsKind ? 'امتحانات الدروس' : 'امتحانات الصفحات'}</h2>
          <p className="muted">{canMake
            ? (lessonsKind ? 'لسه مفيش امتحانات دروس في المادة دي. أنشئ امتحان من تبويب «بنك الدروس» وهيظهر هنا.' : 'لسه مفيش امتحانات صفحات في المادة دي. أنشئ امتحان وسمّيه وهيظهر هنا.')
            : 'لسه مفيش امتحانات من النوع ده في المادة دي. هتظهر هنا أول ما المالك ينشئها.'}</p>
          {canMake && <button className="btn primary" onClick={goCreate}><Icon name="plus" size={16} /> {lessonsKind ? 'امتحان من بنك الدروس' : 'إنشاء امتحان'}</button>}
        </div>
      </div>
    );
  }
  const submitRename = () => {
    const v = nm.trim();
    if (!v) return;
    onRename(renaming.id, v);
    setRenaming(null);
  };
  return (
    <section className="exams-list">
      {kindTabs}
      <div className="card-head">
        <h2><Icon name="exams" size={20} className="ic" /> {kind === 'lessons' ? 'امتحانات الدروس' : 'امتحانات الصفحات'} <span className="count">{exams.length}</span></h2>
        {canMake && <button className="btn sm" onClick={goCreate}><Icon name="plus" size={16} /> امتحان جديد</button>}
      </div>
      {exams.map(ex => {
        const hist = histOf(ex);
        const last = hist[hist.length - 1] || {};
        const left = last.wrong ? last.wrong.length : 0;
        return (
        <article key={ex.id} className="card exam-item">
          <div className="ei-main">
            <h3>{ex.name} {ex._sh && <span className="count">من المالك</span>}</h3>
            <div className="muted small">
              {ex.qs.length} سؤال ({ex.mcq} اختياري{ex.essay ? ` + ${ex.essay} مقالي` : ''}) · اتعمل {fmtDate(ex.created)}
              {hist.length ? ` · ${hist.length} محاولة (نتايجك انت بس)` : ' · لسه ما حلتهوش'}
            </div>
            {hist.length > 0 && last.total > 0 && <ScoreBreakdown h={last} best={ex.best} />}
            {hist.length > 0 && (
              <div className="ei-hist">
                <span className="muted small">النتايج بالترتيب (دوس على أي نتيجة تشوف أخطاءها):</span>
                <div className="hist-list">
                  {hist.map((h, k) => (
                    <button key={h.aid} className={cx('hist-chip', h.pct >= 50 ? 'ok' : 'bad')} onClick={() => setReview({ ex, h, n: k + 1 })}
                      aria-label={`نتيجة المحاولة ${k + 1}: ${h.right} من ${h.total}، ${h.wrong.length} خطأ`}>
                      <b>{k + 1}</b>{h.kind === 'wrong' ? ' · أخطاء' : ''} · {h.right}/{h.total} · {h.pct}%
                      <span className="hist-w">{h.wrong.length ? h.wrong.length + ' خطأ' : 'من غير أخطاء'}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="ei-actions">
            <button className="btn primary" onClick={() => onStart(ex)}>
              <Icon name={hist.length ? 'retry' : 'play'} size={16} /> {hist.length ? 'حلّه تاني' : 'ابدأ'}
            </button>
            {left > 0 && (
              <button className="btn" onClick={() => onStartWrong(ex)} title="امتحان من الأخطاء المتبقية (أخطاء آخر محاولة)">
                <Icon name="shuffle" size={16} /> الأخطاء فقط <span className="count">{left}</span>
              </button>
            )}
            <button className="btn" onClick={() => setPrintEx(ex)} title="طباعة الامتحان وورقة الإجابة / حفظ PDF"><Icon name="print" size={16} /> طباعة / PDF</button>
            {canAnswers && <button className="btn" onClick={() => setAnsEx(ex)} title="عرض الأسئلة والإجابات"><Icon name="list" size={16} /> الإجابات</button>}
            {!ex._sh && <button className="icon-btn" aria-label={'تغيير اسم ' + ex.name} title="تغيير الاسم" onClick={() => { setRenaming(ex); setNm(ex.name); }}><Icon name="edit" size={18} /></button>}
            {!ex._sh && <button className="icon-btn danger" aria-label={'حذف ' + ex.name} title="حذف" onClick={() => setDel(ex)}><Icon name="trash" size={18} /></button>}
          </div>
        </article>
        );
      })}
      {review && <ReviewWrong ex={review.ex} h={review.h} n={review.n} onClose={() => setReview(null)} />}
      {printEx && <ExportModal name={printEx.name} subjectKey={printEx.subject} qs={printEx.qs} onClose={() => setPrintEx(null)} />}
      {ansEx && <AnswersModal ex={ansEx} onClose={() => setAnsEx(null)} />}
      {renaming && (
        <Modal title="تغيير اسم الامتحان" onClose={() => setRenaming(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setRenaming(null)}>إلغاء</button>
            <button className="btn primary" disabled={!nm.trim()} onClick={submitRename}>حفظ</button>
          </>}>
          <div className="field">
            <label htmlFor="renameExam">الاسم الجديد</label>
            <input id="renameExam" type="text" maxLength={80} value={nm} data-autofocus onChange={e => setNm(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitRename(); }} />
          </div>
        </Modal>
      )}
      {del && (
        <Modal title="حذف الامتحان" onClose={() => setDel(null)}
          footer={<>
            <button className="btn ghost" onClick={() => setDel(null)} data-autofocus>إلغاء</button>
            <button className="btn danger-solid" onClick={() => { onDelete(del.id); setDel(null); }}>احذف</button>
          </>}>
          <p>هتحذف «<b>{del.name}</b>» ونتايجه. الأسئلة نفسها في المادة مش هتتأثر.</p>
        </Modal>
      )}
    </section>
  );
}

/* تفصيل نتيجة المحاولة: الاختياري لوحده والمقالي لوحده والإجمالي */
const fmtN = x => (Number.isInteger(x) ? String(x) : x.toFixed(1));
const pctOf = (a, b) => (b ? Math.round(a / b * 100) : 0);
function ScoreBreakdown({ h, best }) {
  const legacy = h.mcqTotal == null;
  const mS = legacy ? h.right : h.mcqRight;
  const mT = legacy ? h.total : h.mcqTotal;
  const eT = h.essays || 0;
  const eS = legacy ? null : (h.essayScore || 0);
  const row = (label, sc, tot) => (
    <div className={cx('sb-row', pctOf(sc, tot) >= 50 ? 'ok' : 'bad')}>
      <span className="sb-l">{label}</span>
      <b>{fmtN(sc)} / {tot}</b>
      <span className="sb-p">{pctOf(sc, tot)}%</span>
      <span className="sb-w">{tot - sc > 0 ? fmtN(tot - sc) + ' خطأ' : 'من غير أخطاء'}</span>
    </div>
  );
  return (
    <div className="ei-score score-break">
      {mT > 0 && row('الاختياري', mS, mT)}
      {eT > 0 && (legacy
        ? <div className="sb-row"><span className="sb-l">المقالي</span><span className="muted small">{eT} سؤال (من نتيجة قديمة، من غير درجة)</span></div>
        : row('المقالي', eS, eT))}
      {!legacy && mT > 0 && eT > 0 && (
        <div className={cx('sb-row sb-total', h.pct >= 50 ? 'ok' : 'bad')}>
          <span className="sb-l">الإجمالي</span><b>{fmtN(h.right)} / {h.total}</b><span className="sb-p">{h.pct}%</span>
          <span className="sb-w">{fmtN(h.total - h.right) > 0 ? fmtN(h.total - h.right) + ' خطأ' : 'من غير أخطاء'}</span>
        </div>
      )}
      {best > 0 && best > h.pct && h.kind === 'full' && <div className="muted small">أعلى نتيجة {best}%</div>}
    </div>
  );
}

/* ---------- أخطاء محاولة معيّنة وقتها ---------- */
function ReviewWrong({ ex, h, n, onClose }) {
  const items = h.wrong.map(w => ({ q: ex.qs[w.i], u: w.u, i: w.i })).filter(x => x.q);
  return (
    <Modal title={`أخطاء المحاولة ${n}${h.kind === 'wrong' ? ' (امتحان الأخطاء)' : ''}`} onClose={onClose}
      footer={<button className="btn primary" onClick={onClose} data-autofocus>تمام</button>}>
      <ScoreBreakdown h={h} />
      <p className="muted small">{fmtDate(h.at)}</p>
      {items.length === 0 ? <p>مفيش أخطاء في المحاولة دي.</p> : (
        <ol className="plain rv-list">
          {items.map(({ q, u, i }) => (
            <li key={i} className="rv-item">
              <div className="rv-q">{q.q}{q.page ? <span className="muted small"> · صفحة {q.page}</span> : null}</div>
              <QFig q={q} />
              <div className="rv-a bad">إجابتك: {u == null ? 'ما جاوبتش' : <>{LET[u]}) <OptBody q={q} k={u} /></>}</div>
              <div className="rv-a ok">الإجابة الصحيحة: {LET[q.correct]}) <OptBody q={q} k={q.correct} /></div>
              {q.why && u != null && u !== q.correct && q.why[u] && <div className="muted small rv-exp">ليه غلط: {q.why[u]}</div>}
              {q.exp && <div className="muted small rv-exp">الشرح: {q.exp}</div>}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
