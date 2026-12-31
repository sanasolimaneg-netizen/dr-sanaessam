/* استيراد بنك الدروس: ملف JSON (الأسئلة) + ملفات الأشكال (SVG أو PNG أو JPEG).
   صيغة الملف (bank-v1):
   { "format":"bank-v1",
     "lessons":[{"key":"1-2","name":"توصيل المقاومات","chapter":"الفصل الأول","from":35,"to":61}],
     "questions":[
       {"id":"b1-01","lesson":"1-2","type":"mcq","q":"...","fig":"b1-01",
        "options":[{"t":"90 μA","why":"ضرب θ في الحساسية","fig":null}, ...],"correct":1,"exp":"...","page":40,"fam":"A","diff":"سهل"},
       {"id":"e-01","lesson":"1-2","type":"essay","q":"...","model":"..."} ] } */

const LETTERS = { 'أ': 0, 'ا': 0, 'ب': 1, 'ج': 2, 'د': 3, A: 0, B: 1, C: 2, D: 3, a: 0, b: 1, c: 2, d: 3 };
const str = v => (v == null ? '' : String(v).trim());
const figId = v => { const s = str(v).replace(/\.(svg|png|jpe?g)$/i, ''); return s || null; };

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
    ['fam', 'diff', 'origin', 'cat'].forEach(k => { if (str(r[k])) out[k] = str(r[k]); });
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

/* ضغط الصور الكبيرة وقت الرفع: لو الصورة (PNG/JPEG) داخل الحد بنسيبها زي ما هي من غير أي تعديل.
   لو أكبر، بنحوّلها JPEG بجودة عالية (بنبدأ من 95% وننزل لحد 85% بالكتير) على خلفية بيضاء،
   ولو لسه كبيرة بنصغّر الأبعاد شوية (مش الجودة). الحد هنا (900KB) أقل من حد figs.js (950000) بهامش أمان. */
const FIG_TARGET = 900 * 1024; /* بنفس مقياس الموقع (حجم الـdata URL بالـKB) */
const QUALITIES = [0.95, 0.92, 0.9, 0.88, 0.85];
const loadImg = url => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('img')); i.src = url; });

async function fitRaster(url) {
  if (url.length <= FIG_TARGET) return url;
  const img = await loadImg(url);
  const W = img.naturalWidth || img.width;
  const H = img.naturalHeight || img.height;
  let scale = 1;
  for (let round = 0; round < 8; round++) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * scale));
    c.height = Math.max(1, Math.round(H * scale));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); /* الأشكال بتتعرض على أبيض، والشفافية في JPEG بتطلع سودا */
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    for (const q of QUALITIES) {
      const out = c.toDataURL('image/jpeg', q);
      if (out.length <= FIG_TARGET) return out;
    }
    scale *= 0.9;
  }
  throw new Error('مقدرتش أصغّر الصورة للحد المسموح');
}

/* ملفات الأشكال المختارة (فولدر أو ملفات) → { الاسم_بدون_الامتداد: محتوى }. لو فيه SVG وصورة بنفس الاسم بناخد الـSVG */
export async function readFigureFiles(files) {
  const list = Array.from(files || []).filter(f => /\.(svg|png|jpe?g)$/i.test(f.name));
  const out = {};
  const raster = {};
  for (const f of list) {
    const id = f.name.replace(/\.(svg|png|jpe?g)$/i, '');
    if (/\.svg$/i.test(f.name)) out[id] = cleanSvg(await readText(f));
    else if (!(id in raster) || /\.png$/i.test(f.name)) raster[id] = f;
  }
  const failed = [];
  for (const id of Object.keys(raster)) {
    if (id in out) continue;
    try { out[id] = await fitRaster(await readUrl(raster[id])); } catch { failed.push(id); }
  }
  return { figs: out, skipped: Array.from(files || []).length - list.length, failed };
}
