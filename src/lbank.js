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
const hasFig = q => !!(q.fig || (q.optFigs && q.optFigs.some(Boolean)));

/* o: { keys:[دروس], perMcq, perEssay, figs:'all'|'only'|'none', shuffle, shuffleOpts } — العدد لكل درس */
export function poolFor(bank, o) {
  const keys = new Set(o.keys || []);
  return (bank ? bank.qs : []).filter(q => keys.has(q.lesson) && (o.figs === 'only' ? hasFig(q) : o.figs === 'none' ? !hasFig(q) : true));
}
export function planLessonCounts(bank, o) {
  const pool = poolFor(bank, o);
  let mcq = 0; let essay = 0;
  (o.keys || []).forEach(k => {
    const m = pool.filter(q => q.lesson === k && q.type === 'mcq').length;
    const e = pool.filter(q => q.lesson === k && q.type === 'essay').length;
    mcq += Math.min(+o.perMcq || 0, m); essay += Math.min(+o.perEssay || 0, e);
  });
  return { mcq, essay };
}
export function planLessonExam(bank, o) {
  const pool = poolFor(bank, o);
  const mcq = []; const essay = [];
  (o.keys || []).forEach(k => {
    const m = shuffle(pool.filter(q => q.lesson === k && q.type === 'mcq')).slice(0, +o.perMcq || 0);
    const e = shuffle(pool.filter(q => q.lesson === k && q.type === 'essay')).slice(0, +o.perEssay || 0);
    mcq.push(...m); essay.push(...e);
  });
  if (o.shuffle) { shuffle(mcq); shuffle(essay); }
  return [...mcq, ...essay].map(q => {
    const { bpage, ...rest } = q;
    const c = { ...rest, ...(bpage ? { page: bpage } : {}), options: q.options.slice(), user: null, self: null };
    if (q.optFigs) c.optFigs = q.optFigs.slice();
    if (q.why) c.why = q.why.slice();
    if (o.shuffleOpts) shuffleOptions(c);
    return c;
  });
}
