/* استيراد بنك الدروس: ملف JSON (الأسئلة) + ملفات الأشكال (SVG أو PNG).
   صيغة الملف (bank-v1):
   { "format":"bank-v1",
     "lessons":[{"key":"1-2","name":"توصيل المقاومات","chapter":"الفصل الأول","from":35,"to":61}],
     "questions":[
       {"id":"b1-01","lesson":"1-2","type":"mcq","q":"...","fig":"b1-01",
        "options":[{"t":"90 μA","why":"ضرب θ في الحساسية","fig":null}, ...],"correct":1,"exp":"...","page":40,"fam":"A","diff":"سهل"},
       {"id":"e-01","lesson":"1-2","type":"essay","q":"...","model":"..."} ] } */

const LETTERS = { 'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3, A: 0, B: 1, C: 2, D: 3, a: 0, b: 1, c: 2, d: 3 };
const str = v => (v == null ? '' : String(v).trim());
const figId = v => { const s = str(v).replace(/\.(svg|png)$/i, ''); return s || null; };

export function parseBank(text) {
  let j;
  try { j = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { return { error: 'الملف مش JSON سليم. اتأكد إنه الملف اللي اتسلّم مع الدفعة من غير تعديل.' }; }
  const arr = Array.isArray(j) ? j : j && j.questions;
  if (!Array.isArray(arr) || !arr.length) return { error: 'مفيش أسئلة في الملف.' };
  const lin = Array.isArray(j.lessons) ? j.lessons : (j.lesson ? [j.lesson] : []);
  const lessons = lin.filter(l => l && str(l.key)).map(l => ({
    key: str(l.key), name: str(l.name) || str(l.key), chapter: str(l.chapter),
    ...(+l.from ? { from: +l.from } : {}), ...(+l.to ? { to: +l.to } : {}),
  }));
  const problems = [];
  const qs = [];
  const seen = new Set();
  arr.forEach((r, idx) => {
    const tag = `سؤال ${idx + 1}${r && r.id ? ' (' + r.id + ')' : ''}`;
    if (!r || typeof r !== 'object') { problems.push(`${tag}: مش مفهوم`); return; }
    const lesson = str(r.lesson) || (lessons.length === 1 ? lessons[0].key : '');
    if (!lesson) { problems.push(`${tag}: من غير درس`); return; }
    if (!lessons.some(l => l.key === lesson)) lessons.push({ key: lesson, name: lesson, chapter: '' });
    const bid = str(r.id) || `${lesson}-${idx + 1}`;
    if (seen.has(lesson + '\u0001' + bid)) { problems.push(`${tag}: الرقم متكرر في الملف`); return; }
    const type = r.type === 'essay' ? 'essay' : 'mcq';
    const q = str(r.q);
    if (!q) { problems.push(`${tag}: نص السؤال فاضي`); return; }
    const out = { type, q, bid, lesson };
    if (r.fig) out.fig = figId(r.fig);
    if (r.page) out.bpage = String(r.page);
    ['fam', 'diff', 'origin'].forEach(k => { if (str(r[k])) out[k] = str(r[k]); });
    if (type === 'mcq') {
      const opts = Array.isArray(r.options) ? r.options : [];
      if (opts.length < 2) { problems.push(`${tag}: أقل من اختيارين`); return; }
      const norm = opts.map(o => (typeof o === 'string' ? { t: o } : { t: o && (o.t ?? o.text), fig: o && o.fig, why: o && o.why }));
      if (norm.some(o => !str(o.t) && !o.fig)) { problems.push(`${tag}: فيه اختيار فاضي`); return; }
      let c = r.correct;
      if (typeof c === 'string' && c in LETTERS) c = LETTERS[c];
      if (!Number.isInteger(c) || c < 0 || c >= norm.length) { problems.push(`${tag}: الإجابة الصحيحة مش واضحة`); return; }
      out.options = norm.map(o => str(o.t));
      out.correct = c;
      if (norm.some(o => o.fig)) out.optFigs = norm.map(o => figId(o.fig));
      if (norm.some(o => str(o.why))) out.why = norm.map(o => str(o.why));
      if (str(r.exp)) out.exp = str(r.exp);
    } else {
      out.options = [];
      if (str(r.model)) out.model = str(r.model);
    }
    seen.add(lesson + '\u0001' + bid);
    qs.push(out);
  });
  if (!qs.length) return { error: 'مفيش ولا سؤال سليم في الملف.', problems };
  const figIds = new Set();
  qs.forEach(q => { if (q.fig) figIds.add(q.fig); (q.optFigs || []).forEach(f => f && figIds.add(f)); });
  return { lessons, qs, figIds: [...figIds], problems };
}

/* تنضيف SVG قبل التخزين: شيل التعليقات والميتاداتا وأي كود قابل للتنفيذ، وصغّر الفراغات */
export function cleanSvg(txt) {
  let s = String(txt).replace(/^\uFEFF/, '');
  s = s.replace(/<\?xml[\s\S]*?\?>/g, '').replace(/<!DOCTYPE[\s\S]*?>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
  s = s.replace(/<metadata[\s\S]*?<\/metadata>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
  s = s.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '');
  s = s.replace(/>\s+</g, '><').replace(/\s{2,}/g, ' ').trim();
  return s;
}

const readText = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsText(f); });
const readUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(f); });

/* ملفات الأشكال المختارة (فولدر أو ملفات) → { الاسم_بدون_الامتداد: محتوى }. لو فيه SVG وPNG بنفس الاسم بناخد الـSVG */
export async function readFigureFiles(files) {
  const list = Array.from(files || []).filter(f => /\.(svg|png)$/i.test(f.name));
  const out = {};
  const png = {};
  for (const f of list) {
    const id = f.name.replace(/\.(svg|png)$/i, '');
    if (/\.svg$/i.test(f.name)) out[id] = cleanSvg(await readText(f));
    else png[id] = f;
  }
  for (const id of Object.keys(png)) if (!(id in out)) out[id] = await readUrl(png[id]);
  return { figs: out, skipped: Array.from(files || []).length - list.length };
}
