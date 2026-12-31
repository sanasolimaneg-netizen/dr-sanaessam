import React, { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Icon, Toasts, ToastCtx, AuthCtx } from './ui.jsx';
import * as cloud from './cloud.js';
import { LoginPage, NoAccountScreen, BlockedScreen, MustChangeScreen } from './auth.jsx';
import { UsersPage } from './users.jsx';
import { GradesPage } from './grades.jsx';
import { makeCan } from './accounts.js';
import { Home, SubjectPage, ResultsPage } from './pages.jsx';
import { ExamPage, ResultPage } from './exam.jsx';
import { subjectMeta, uid, setSubjects } from './store.js';
import { OWNER_UID } from './firebase-config.js';
import { ProfileButton } from './profile.jsx';
import { PrintHost } from './print.jsx';

function useHash() {
  const [h, setH] = useState(() => window.location.hash || '#/');
  useEffect(() => {
    const f = () => setH(window.location.hash || '#/');
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return h;
}

function Header() {
  const { can, logout } = React.useContext(AuthCtx);
  const sec = useHash().replace(/^#\/?/, '').split('/')[0];
  const cur = on => (on ? 'page' : undefined);
  return (
    <>
    <header className="site-header">
      <div className="container sh-in">
        <a className="brand" href="#/" aria-label="امتحان المذاكرة، الصفحة الرئيسية">
          <span className="logo"><Icon name="logo" size={22} /></span>
          <span>امتحان المذاكرة</span>
        </a>
        <div className="sh-end"><ThemeButton inHeader /><ProfileButton /></div>
      </div>
    </header>
    <nav className="subnav" aria-label="التنقل">
      <div className="container subnav-in">
        <a className="nav-link" aria-current={cur(!sec || sec === 'subject')} href="#/"><Icon name="home" size={22} /> المواد</a>
        <a className="nav-link" aria-current={cur(sec === 'results')} href="#/results"><Icon name="results" size={22} /> نتائجي</a>
        {can.owner && <a className="nav-link" aria-current={cur(sec === 'grades')} href="#/grades"><Icon name="grade" size={22} /> الصف الدراسي</a>}
        {can.owner && <a className="nav-link" aria-current={cur(sec === 'users')} href="#/users"><Icon name="user" size={22} /> المستخدمون</a>}
        <button type="button" className="nav-link out" onClick={logout}><Icon name="logout" size={22} /> تسجيل الخروج</button>
      </div>
    </nav>
    </>
  );
}

function NoAccess() {
  return (
    <main className="container home">
      <section className="hero">
        <h1>مش مسموحلك بالصفحة دي</h1>
        <p>المالك هو اللي بيحدد الصفحات المتاحة لكل مستخدم. كلّمه لو محتاج صلاحية.</p>
        <a className="btn primary" href="#/">رجوع للمواد</a>
      </section>
    </main>
  );
}

/* حفظ الامتحان الجاري في الجهاز عشان تحديث الصفحة أو قفل المتصفح ما يضيّعش الإجابات (لكل مستخدم لوحده) */
const EXAM_KEY = uid0 => 'exam-active:' + (uid0 || 'anon');
const EXAM_TTL = 48 * 3600 * 1000;
function loadActive(uid0) {
  try {
    const raw = localStorage.getItem(EXAM_KEY(uid0));
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d || !d.exam || !Array.isArray(d.exam.qs) || Date.now() - (d.at || 0) > EXAM_TTL) { localStorage.removeItem(EXAM_KEY(uid0)); return null; }
    return d.exam;
  } catch { return null; }
}
function saveActive(uid0, exam) {
  try {
    if (exam) localStorage.setItem(EXAM_KEY(uid0), JSON.stringify({ at: Date.now(), exam }));
    else localStorage.removeItem(EXAM_KEY(uid0));
  } catch { /* مساحة التخزين ممتلئة أو ممنوعة */ }
}

function App() {
  const hash = useHash();
  const [r, arg] = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const { can, user } = React.useContext(AuthCtx);
  const uid0 = user && user.uid;
  const [exam, setExam] = useState(() => loadActive(uid0));
  const [toasts, setToasts] = useState([]);
  const examRef = React.useRef(exam);
  examRef.current = exam;

  /* حفظ تلقائي بعد نص ثانية من آخر تغيير، وحفظ فوري لما الصفحة تتخفى أو تتقفل */
  useEffect(() => {
    const t = setTimeout(() => saveActive(uid0, exam), 400);
    return () => clearTimeout(t);
  }, [exam, uid0]);
  useEffect(() => {
    const flush = () => saveActive(uid0, examRef.current);
    const vis = () => { if (document.visibilityState === 'hidden') flush(); };
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', vis);
    return () => { window.removeEventListener('pagehide', flush); document.removeEventListener('visibilitychange', vis); };
  }, [uid0]);

  const notify = useCallback((text, kind = 'ok') => {
    const id = uid();
    setToasts(t => [...t, { id, text, kind }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3800);
  }, []);
  useEffect(() => { cloud.onSyncError(e => notify('مقدرناش نحفظ تغييراتك في حسابك: ' + cloud.friendlyError(e), 'err')); return () => cloud.onSyncError(() => {}); }, [notify]);
  const go = useCallback(p => { window.location.hash = '#/' + p; }, []);
  /* extra: {kind:'wrong', idxs} لو الامتحان من الأخطاء بس (idxs = أرقامها في الامتحان المحفوظ) */
  const startExam = useCallback((qs, name, subject, id, extra) => {
    /* الاختياري كله الأول وبعده المقالي كله، مع الحفاظ على أرقام الأسئلة الأصلية في الامتحان المحفوظ */
    const base = extra && extra.idxs ? extra.idxs : qs.map((_, k) => k);
    const ord = qs.map((q, k) => k).sort((x, y) => ((qs[x].type === 'mcq' ? 0 : 1) - (qs[y].type === 'mcq' ? 0 : 1)) || x - y);
    const sorted = ord.map(k => qs[k]);
    const idxs = (extra && extra.idxs) || id ? ord.map(k => base[k]) : null;
    setExam({ qs: sorted, name, subject, id, kind: 'full', ...extra, idxs, aid: uid(), active: true });
    go('exam');
  }, [go]);

  /* الخروج من الامتحان بزر «خروج» وتأكيده بس: بيمسح الامتحان وبعدين يرجع للمادة */
  const exitExam = useCallback(subj => { setExam(null); saveActive(uid0, null); go('subject/' + subj); }, [go, uid0]);

  /* الامتحان الجاري بيفضل مفتوح: أي محاولة للخروج (رجوع المتصفح، تغيير الرابط، فتح التطبيق من أول) بترجعك للامتحان */
  useEffect(() => {
    if (!exam) return;
    if (r === 'exam' && !exam.active) setExam(e => ({ ...e, active: true }));
    else if (r === 'result' && exam.active) setExam(e => ({ ...e, active: false }));
    else if (r !== 'exam' && r !== 'result') {
      if (exam.active) window.location.replace('#/exam');
      else { setExam(null); saveActive(uid0, null); }
    }
  }, [r, exam, uid0]);

  const needsExam = (r === 'exam' || r === 'result') && !exam;
  useEffect(() => { if (needsExam) window.location.replace('#/'); }, [needsExam]);
  useEffect(() => { window.scrollTo(0, 0); }, [hash]);

  let page;
  let title = 'امتحان المذاكرة';
  if (r === 'grades') {
    page = can.owner ? <GradesPage /> : <NoAccess />;
    title = 'الصف الدراسي · امتحان المذاكرة';
  } else if (r === 'users') {
    page = can.owner ? <UsersPage openNew={arg === 'new'} /> : <NoAccess />;
    title = 'المستخدمون · امتحان المذاكرة';
  } else if (r === 'results') {
    page = <ResultsPage />;
    title = 'نتائجي · امتحان المذاكرة';
  } else if (r === 'subject' && subjectMeta(arg) && !can.subject(arg)) {
    page = <NoAccess />;
  } else if (r === 'subject' && subjectMeta(arg)) {
    page = <SubjectPage key={arg} subject={arg} startExam={startExam} />;
    title = subjectMeta(arg).label + ' · امتحان المذاكرة';
  } else if (r === 'exam' && exam) {
    page = <ExamPage exam={exam} setExam={setExam} go={go} onExit={exitExam} />;
    title = 'امتحان · ' + exam.name;
  } else if (r === 'result' && exam) {
    page = <ResultPage exam={exam} setExam={setExam} go={go} />;
    title = 'النتيجة · ' + exam.name;
  } else {
    page = <Home />;
  }
  useEffect(() => { document.title = title; }, [title]);

  return (
    <ToastCtx.Provider value={notify}>
      {r !== 'exam' && <Header />}
      {page}
      <footer className="site-footer">
        <div className="container">نتايج امتحاناتك محفوظة في حسابك وبتظهر على أي جهاز تسجّل منه، ومحدش غيرك بيشوفها.</div>
      </footer>
      <Toasts items={toasts} />
      <PrintHost />
    </ToastCtx.Provider>
  );
}

/* الدخول: تحميل ← تسجيل دخول ← فحص الحساب (مفعّل؟ موقوف؟ لازم يغيّر كلمة السر؟) ← تحميل بياناته ← التطبيق */
function Root() {
  const [st, setSt] = useState({ phase: 'boot', user: null, account: null, grades: [], msg: '' });
  const [retry, setRetry] = useState(0);
  const ready = React.useRef('');

  const open = useCallback(async (user, account) => {
    if (account.mustChange) { setSt({ phase: 'mustchange', user, account, msg: '' }); return; }
    setSt({ phase: 'data', user, account, msg: '' });
    await cloud.attach(user, account);
    /* الصفوف بتحدد مواد المستخدم؛ لو القواعد لسه ماتحدّثتش بنكمّل بالمواد المحفوظة في حسابه */
    let grades = [];
    /* المالك أول مرة: بنحط المواد الافتراضية تحت «الصف الثالث الثانوي» */
    if (user.uid === OWNER_UID) { try { await cloud.seedDefaults(); } catch { /* مش مشكلة */ } }
    try { setSubjects(await cloud.listSubjects()); } catch { /* القواعد لسه ماتحدّثتش: بنكمّل بالمواد الافتراضية */ }
    try { grades = await cloud.listGrades(); } catch { /* مش مشكلة */ }
    ready.current = user.uid;
    setSt({ phase: 'ready', user, account, grades, msg: '' });
  }, []);

  useEffect(() => cloud.watchAuth(async user => {
    if (!user) { ready.current = ''; cloud.detach(); setSt({ phase: 'out', user: null, account: null, msg: '' }); return; }
    if (ready.current === user.uid) return;
    setSt({ phase: 'data', user, account: null, msg: '' });
    try {
      let account = await cloud.getAccount(user.uid);
      /* المالك بيتفعّل تلقائي أول ما يدخل (القواعد بتسمح بده لـ UID المالك بس) */
      if (!account && user.uid === OWNER_UID) account = await cloud.claimOwner(user);
      if (!account) { setSt({ phase: 'noaccount', user, account: null, msg: '' }); return; }
      if (account.active === false && user.uid !== OWNER_UID) { setSt({ phase: 'blocked', user, account, msg: '' }); return; }
      await open(user, account);
    } catch (e) { setSt({ phase: 'error', user, account: null, msg: cloud.friendlyError(e) }); }
  }), [retry, open]);

  const setGrades = useCallback(g => setSt(x => ({ ...x, grades: g })), []);
  const logout = useCallback(() => { window.location.hash = '#/'; return cloud.logout(); }, []);
  const can = React.useMemo(() => makeCan(st.account, !!st.user && st.user.uid === OWNER_UID, st.grades), [st.account, st.user, st.grades]);

  if (st.phase === 'out') return <LoginPage />;
  if (st.phase === 'noaccount') {
    return <NoAccountScreen user={st.user} onLogout={logout}
      onClaim={async () => { const a = await cloud.claimOwner(st.user); await open(st.user, a); }} />;
  }
  if (st.phase === 'blocked') return <BlockedScreen onLogout={logout} />;
  if (st.phase === 'mustchange') {
    return <MustChangeScreen onLogout={logout}
      onDone={async () => { await cloud.clearMustChange(st.user.uid); await open(st.user, { ...st.account, mustChange: false }); }} />;
  }
  if (st.phase === 'error') {
    return (
      <main className="login-wrap">
        <div className="card login">
          <h2>مقدرناش نحمّل بياناتك</h2>
          <p className="err-text" role="alert">{st.msg}</p>
          <button className="btn primary block" onClick={() => { ready.current = ''; setRetry(n => n + 1); }}><Icon name="retry" size={16} /> جرّب تاني</button>
          <div className="login-links"><button className="link" onClick={logout}>تسجيل الخروج</button></div>
        </div>
      </main>
    );
  }
  if (st.phase !== 'ready') return <div className="boot" role="status">{st.phase === 'data' ? 'جاري تحميل بياناتك...' : 'جاري التحميل...'}</div>;
  return (
    <AuthCtx.Provider value={{ user: st.user, account: st.account, grades: st.grades, setGrades, can, logout }}>
      <App key={st.user.uid} />
    </AuthCtx.Provider>
  );
}

function ThemeButton({ inHeader }) {
  const [t, setT] = React.useState(() => { try { return localStorage.getItem('theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'); } catch { return 'light'; } });
  React.useEffect(() => { document.documentElement.dataset.theme = t; try { localStorage.setItem('theme', t); } catch {} }, [t]);
  return <button type="button" className={'btn ghost theme-btn' + (inHeader ? ' in-head' : '')} onClick={() => setT(t === 'dark' ? 'light' : 'dark')}>{t === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}</button>;
}
createRoot(document.getElementById('root')).render(<><Root /><ThemeButton /></>);
