/* أشكال الأسئلة: بتتحمّل من Firestore (figures/*) مرة واحدة وبتتحفظ على الجهاز (IndexedDB)،
   وبعد كده بنقرا مستند _meta واحد بس نتأكد إن النسخة لسه هي هي. */
import { useEffect, useSyncExternalStore } from 'react';
import { figuresMeta, figuresLoadAll, figuresWriteAll } from './cloud.js';

const IDB = 'exam-figs';
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open(IDB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function idbGet(k) {
  try {
    const d = await idb();
    return await new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  } catch { return undefined; }
}
async function idbSet(k, v) {
  try {
    const d = await idb();
    await new Promise((res, rej) => { const t = d.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); });
  } catch { /* الكاش اختياري */ }
}

let map = {};
let meta = null;
let status = 'idle'; /* idle | loading | ready | err */
let ver = 0;
let promise = null;
const subs = new Set();
const emit = () => { ver++; subs.forEach(f => f()); };

export function ensureFigs(force) {
  if (promise && !force) return promise;
  status = 'loading'; emit();
  promise = (async () => {
    const local = await idbGet('data');
    if (local && local.map && !force) { map = local.map; meta = { v: local.v }; emit(); }
    try {
      const m = await figuresMeta();
      if (!m) { map = {}; meta = null; await idbSet('data', { v: 0, map: {} }); }
      else if (!local || local.v !== m.v || force) {
        map = await figuresLoadAll(m); meta = m;
        await idbSet('data', { v: m.v, map });
      } else meta = m;
      status = 'ready';
    } catch {
      status = local && local.map ? 'ready' : 'err';
    }
    emit();
  })();
  return promise;
}

export function useFigs() {
  useEffect(() => { ensureFigs(); }, []);
  useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f); }, () => ver);
  return { map, status };
}

/* محتوى الشكل (SVG نص أو data: URL) → عنوان صالح لـ <img> */
export function figSrc(content) {
  if (!content) return '';
  if (content.startsWith('data:')) return content;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(content);
}

const LIMIT = 950000; /* حد مستند Firestore 1MB (1,048,576 بايت)، والباقي هامش أمان */
const bytes = s => new TextEncoder().encode(s).length;

/* رفع أشكال جديدة (بتتدمج مع الموجود، والنفس الاسم بيتبدل) */
export async function uploadFigures(entries, onProgress) {
  await ensureFigs();
  if (status === 'err') throw new Error('مقدرتش أحمّل الأشكال الموجودة، جرّب تاني بعد ما النت يثبت');
  const merged = { ...map, ...entries };
  const chunks = []; const sizes = [];
  let cur = {}; let size = 0;
  Object.keys(merged).sort().forEach(k => {
    const n = bytes(k) + bytes(merged[k]) + 16;
    if (n > LIMIT) throw new Error(`الشكل «${k}» حجمه كبير (${Math.round(n / 1024)}KB). الحد الأقصى حوالي ${Math.round(LIMIT / 1024)}KB.`);
    if (size + n > LIMIT && Object.keys(cur).length) { chunks.push(cur); sizes.push(size); cur = {}; size = 0; }
    cur[k] = merged[k]; size += n;
  });
  if (Object.keys(cur).length) { chunks.push(cur); sizes.push(size); }
  const next = { v: Date.now(), n: chunks.length, count: Object.keys(merged).length, fmt: 2 };
  const fresh = await figuresMeta(); /* عدد المستندات القديمة من السيرفر نفسه عشان الزايد يتمسح */
  await figuresWriteAll(chunks, sizes, fresh, next, onProgress);
  map = merged; meta = next;
  await idbSet('data', { v: next.v, map });
  emit();
  return next.count;
}
