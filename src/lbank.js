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
