/* بنك الدروس: أسئلة مرتبطة بدرس (مش بصفحة). بيتخزن كملف واحد لكل مادة (lbank:true) جوه المكتبة نفسها */
import { uid, subjOf } from './store.js';
import { shuffleOptions } from './qopts.js';

export const LBANK_NAME = 'بنك الدروس';
export const getLBank = (lib, subject) => lib.find(s => s.lbank && subjOf(s) === subject && !s._sh) || lib.find(s => s.lbank && subjOf(s) === subject);

export function mergeLessonBank(lib, subject, parsed) {
  const cur = lib.find(s => s.lbank && subjOf(s) === subject && !s._sh);
  const base = cur || { id: uid(), subject, lbank: true, name: LBANK_NAME, created: Date.now(), qs: [], lessons: [] };
  const keyOf = q => q.lesson + '\u0001' + q.bid;
  const at = new Map(base.qs.map((q, i) => [keyOf(q), i]));
  const qs = base.qs.slice();
  let added = 0; let updated = 0;
  parsed.qs.forEach(q => {
    const k = keyOf(q);
    if (at.has(k)) { qs[at.get(k)] = q; updated++; } else { at.set(k, qs.length); qs.push(q); added++; }
  });
  const lessons = (base.lessons || []).slice();
  parsed.lessons.forEach(l => {
    const i = lessons.findIndex(x => x.key === l.key);
    if (i >= 0) lessons[i] = { ...lessons[i], ...l }; else lessons.push({ id: uid(), ...l });
  });
  const next = { ...base, qs, lessons };
  return { lib: cur ? lib.map(s => (s === cur ? next : s)) : [...lib, next], added, updated };
}

export function removeLesson(lib, subject, key) {
  const cur = lib.find(s => s.lbank && subjOf(s) === subject && !s._sh);
  if (!cur) return lib;
  const next = { ...cur, qs: cur.qs.filter(q => q.lesson !== key), lessons: (cur.lessons || []).filter(l => l.key !== key) };
  return lib.map(s => (s === cur ? next : s));
}

/* ملخص كل درس: عدد الاختياري والمقالي وكام سؤال فيه شكل */
export function lessonRows(bank) {
  if (!bank) return [];
  const rows = (bank.lessons || []).map(l => ({ ...l, mcq: 0, essay: 0, figs: 0 }));
  const by = new Map(rows.map(r => [r.key, r]));
  bank.qs.forEach(q => {
    const r = by.get(q.lesson);
    if (!r) return;
    r[q.type === 'mcq' ? 'mcq' : 'essay']++;
    if (q.fig || (q.optFigs && q.optFigs.some(Boolean))) r.figs++;
  });
  return rows;
}

const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* o: { keys:[دروس], allKeys:[كل الدروس بالترتيب], total (إجمالي عدد الأسئلة، فاضي = الكل), random (اختيار عشوائي),
        type:'all'|'mcq'|'essay', shuffleOpts }  (الأسئلة بأشكال وبدون أشكال بتتسحب مع بعض)
   لو مفيش درس متحدد بنسحب من كل الدروس. لو العشوائي مش مفعّل بتظهر أسئلة الدروس المحددة بترتيبها (وأول «إجمالي» سؤال لو حددت عدد). */
export function effKeys(bank, o) {
  const all = o.allKeys && o.allKeys.length ? o.allKeys : ((bank && bank.lessons) || []).map(l => l.key);
  const sel = new Set(o.keys || []);
  const picked = all.filter(k => sel.has(k));
  return picked.length ? picked : all;
}
export function poolFor(bank, o) {
  const keys = effKeys(bank, o);
  const rank = new Map(keys.map((k, i) => [k, i]));
  return (bank ? bank.qs : [])
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => rank.has(q.lesson)
      && (o.type === 'mcq' ? q.type === 'mcq' : o.type === 'essay' ? q.type === 'essay' : true))
    .sort((a, b) => (rank.get(a.q.lesson) - rank.get(b.q.lesson)) || a.i - b.i)
    .map(x => x.q);
}
const limit = (n, max) => (+n > 0 ? Math.min(Math.floor(+n), max) : max);
/* العدد اللي هيتسحب: المتاح، وعدد الامتحان، وتوزيعه (اختياري/مقالي) بس لو الاختيار مش عشوائي لأن التوزيع وقتها بيتحدد وقت السحب */
export function planLessonCounts(bank, o) {
  const pool = poolFor(bank, o);
  const total = limit(o.total, pool.length);
  const out = { avail: pool.length, total, mcq: null, essay: null };
  if (!o.random) {
    const first = pool.slice(0, total);
    out.mcq = first.filter(q => q.type === 'mcq').length;
    out.essay = first.length - out.mcq;
  }
  return out;
}
export function planLessonExam(bank, o) {
  const pool = poolFor(bank, o);
  const n = limit(o.total, pool.length);
  const picked = (o.random ? shuffle(pool.slice()) : pool).slice(0, n);
  /* الاختياري الأول وبعده المقالي، وجوه كل نوع الترتيب زي ما هو */
  const ordered = [...picked.filter(q => q.type === 'mcq'), ...picked.filter(q => q.type !== 'mcq')];
  return ordered.map(q => {
    const { bpage, ...rest } = q;
    const c = { ...rest, ...(bpage ? { page: bpage } : {}), options: q.options.slice(), user: null, self: null };
    if (q.optFigs) c.optFigs = q.optFigs.slice();
    if (q.why) c.why = q.why.slice();
    if (o.shuffleOpts) shuffleOptions(c);
    return c;
  });
}

/* ---------- امتحان بالأنواع: توزيع نسبة وتناسب ومنع تكرار ---------- */
export const CATS = ['امتحانات', 'الكتاب', 'أفكار', 'نادر'];
export const catOf = q => q.cat || (/^R/.test(q.bid) ? 'امتحانات' : /^K/.test(q.bid) ? 'الكتاب' : 'أفكار');
const qKey = q => q.lesson + '\u0001' + q.bid;
export function usage(exams) {
  const m = new Map();
  (exams || []).forEach(e => (e.qs || []).forEach(q => {
    if (!q.bid) return;
    const u = m.get(qKey(q)) || { n: 0, last: 0 };
    m.set(qKey(q), { n: u.n + 1, last: Math.max(u.last, e.created || 0) });
  }));
  return m;
}
/* تقسيم n على أوزان بطريقة أكبر باقى */
function share(w, n) {
  const S = w.reduce((a, b) => a + b, 0);
  if (!S || n <= 0) return w.map(() => 0);
  const x = w.map(v => v * n / S); const r = x.map(Math.floor);
  const rest = n - r.reduce((a, b) => a + b, 0);
  x.map((v, i) => [v - r[i], i]).sort((a, b) => b[0] - a[0]).slice(0, rest).forEach(p => r[p[1]]++);
  return r;
}
/* o: { keys, cats, total, essay, per:{درس:عدد}, perCat:{نوع:عدد} }
   لو فيه أي عدد في perCat بيبقى هو اللي بيحدد الامتحان (والنوع الفاضي = صفر) */
export function planCats(bank, o, used) {
  if (CATS.some(c => +o.perCat?.[c] > 0)) return planByCat(bank, o, used);
  const cats = o.cats.length ? o.cats : CATS;
  const L = o.keys.map(k => {
    const all = bank.qs.filter(q => q.lesson === k);
    const pool = all.filter(q => cats.includes(catOf(q)));
    const fixed = o.per[k] === '' || o.per[k] == null ? null : Math.max(0, Math.floor(+o.per[k]));
    return { k, all, pool, fixed };
  });
  const fixedSum = L.reduce((a, l) => a + (l.fixed || 0), 0);
  const free = L.map(l => (l.fixed == null ? l.pool.length : 0));
  const rest = Math.min(Math.max((+o.total || 0) - fixedSum, 0), free.reduce((a, b) => a + b, 0));
  const auto = share(free, rest);
  L.forEach((l, i) => { l.want = l.fixed == null ? auto[i] : l.fixed; });
  const total = L.reduce((a, l) => a + l.want, 0);
  const essays = o.essay === '' ? null : share(L.map(l => l.want), Math.min(+o.essay || 0, total));
  const picked = []; const notes = [];
  L.forEach((l, i) => {
    const fams = new Set(); const taken = new Set();
    const rnd = new Map(l.all.map(q => [q, Math.random()]));
    const u = q => used.get(qKey(q)) || { n: 0, last: 0 };
    const pick = (pool, n) => {
      let got = 0;
      while (got < n) {
        let best = null; let bs = null;
        pool.forEach(q => {
          if (taken.has(q)) return;
          const s = [u(q).n, fams.has(q.fam) ? 1 : 0, u(q).last, rnd.get(q)];
          const d = bs ? s.findIndex((v, j) => v !== bs[j]) : -1;
          if (!bs || (d >= 0 && s[d] < bs[d])) { best = q; bs = s; }
        });
        if (!best) break;
        taken.add(best); if (best.fam) fams.add(best.fam); picked.push(best); got++;
      }
      return got;
    };
    const byCat = (type, n) => {
      const P = cats.map(c => l.pool.filter(q => catOf(q) === c && (!type || q.type === type)));
      const s = share(P.map(p => p.length), Math.min(n, P.reduce((a, p) => a + p.length, 0)));
      return P.reduce((a, p, j) => a + pick(p, s[j]), 0);
    };
    let got = essays ? byCat('essay', essays[i]) + byCat('mcq', l.want - essays[i]) : byCat(null, l.want);
    if (got < l.want) {
      const extra = l.all.filter(q => catOf(q) === 'أفكار');
      const add = pick(essays ? extra.filter(q => q.type === 'mcq') : extra, l.want - got);
      got += add;
      notes.push({ k: l.k, add, short: l.want - got });
    }
  });
  return { picked, notes, repeats: picked.filter(q => used.has(qKey(q))).length,
    per: Object.fromEntries(L.map(l => [l.k, l.want])) };
}
/* عدد محدد لكل نوع، وكل نوع بيتوزع على الدروس المحددة بنسبة المتاح في كل درس */
function planByCat(bank, o, used) {
  const u = q => used.get(qKey(q)) || { n: 0, last: 0 };
  const picked = []; const notes = []; const fams = new Set();
  CATS.forEach(c => {
    const want = Math.max(0, Math.floor(+o.perCat[c] || 0));
    if (!want) return;
    const P = o.keys.map(k => bank.qs.filter(q => q.lesson === k && catOf(q) === c));
    const s = share(P.map(p => p.length), Math.min(want, P.reduce((a, p) => a + p.length, 0)));
    let got = 0;
    P.forEach((pool, i) => {
      const rnd = new Map(pool.map(q => [q, Math.random()]));
      const left = pool.slice();
      const score = q => [u(q).n, fams.has(q.lesson + '\u0001' + q.fam) ? 1 : 0, u(q).last, rnd.get(q)];
      for (let n = 0; n < s[i] && left.length; n++) {
        left.sort((a, b) => { const x = score(a); const y = score(b); const d = x.findIndex((v, j) => v !== y[j]); return d < 0 ? 0 : x[d] - y[d]; });
        const q = left.shift();
        if (q.fam) fams.add(q.lesson + '\u0001' + q.fam);
        picked.push(q); got++;
      }
    });
    if (got < want) notes.push({ cat: c, short: want - got });
  });
  return { picked, notes, repeats: picked.filter(q => used.has(qKey(q))).length,
    per: Object.fromEntries(o.keys.map(k => [k, picked.filter(q => q.lesson === k).length])) };
}
export function buildExam(picked, shuffleOpts) {
  return [...picked.filter(q => q.type === 'mcq'), ...picked.filter(q => q.type !== 'mcq')].map(q => {
    const { bpage, ...rest } = q;
    const c = { ...rest, ...(bpage ? { page: bpage } : {}), options: q.options.slice(), user: null, self: null };
    if (q.optFigs) c.optFigs = q.optFigs.slice();
    if (q.why) c.why = q.why.slice();
    if (shuffleOpts) shuffleOptions(c);
    return c;
  });
}
