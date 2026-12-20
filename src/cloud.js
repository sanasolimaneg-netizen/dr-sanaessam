/* الربط بـ Firebase: تسجيل الدخول (Google وإيميل/باسورد) + تخزين بيانات كل مستخدم في Firestore.
   كل بيانات المستخدم تحت المسار  users/{uid}/...  وقواعد الحماية بتسمح لصاحب الحساب بس. */
import { initializeApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut,
  GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, EmailAuthProvider, reauthenticateWithCredential, updatePassword,
} from 'firebase/auth';
import {
  initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, writeBatch, query, where, arrayRemove,
} from 'firebase/firestore';
import { firebaseConfig, OWNER_UID } from './firebase-config.js';
import { createSync } from './sync.js';
import { attachBackend, detachBackend, uid as newId, defaultSubjects, builtinIcon } from './store.js';
import { toEmail, normId } from './accounts.js';

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
/* نسخة تانية من التطبيق بنستخدمها بس لإنشاء حسابات المستخدمين من غير ما المالك يتسجّل خروج */
const secAuth = getAuth(initializeApp(firebaseConfig, 'secondary'));
auth.languageCode = 'ar';
let db;
try {
  /* كاش على الجهاز عشان الموقع يفضل شغال لو النت قطع لحظات */
  db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch { db = getFirestore(app); }

const pad = k => String(k).padStart(4, '0');
const adapter = {
  async listEntities(uid, col) {
    const snap = await getDocs(collection(db, 'users', uid, col));
    return Promise.all(snap.docs.map(async d => {
      const meta = d.data();
      const { chunks, ...rest } = meta;
      const n = chunks || 0;
      let qs = [];
      if (n) {
        const cs = await getDocs(collection(db, 'users', uid, col, d.id, 'chunks'));
        qs = cs.docs.sort((a, b) => (a.id < b.id ? -1 : 1)).flatMap(c => c.data().qs || []);
      }
      return { e: { ...rest, id: d.id, qs }, n };
    }));
  },
  async writeEntity(uid, col, id, meta, chunks, oldN) {
    const b = writeBatch(db);
    b.set(doc(db, 'users', uid, col, id), meta);
    chunks.forEach((qs, k) => b.set(doc(db, 'users', uid, col, id, 'chunks', pad(k)), { qs }));
    for (let k = chunks.length; k < oldN; k++) b.delete(doc(db, 'users', uid, col, id, 'chunks', pad(k)));
    await b.commit();
  },
  async deleteEntity(uid, col, id, n) {
    const b = writeBatch(db);
    for (let k = 0; k < n; k++) b.delete(doc(db, 'users', uid, col, id, 'chunks', pad(k)));
    b.delete(doc(db, 'users', uid, col, id));
    await b.commit();
  },
  async getProfile(uid) {
    const s = await getDoc(doc(db, 'users', uid, 'meta', 'profile'));
    return s.exists() ? s.data() : null;
  },
  async setProfile(uid, p) { await setDoc(doc(db, 'users', uid, 'meta', 'profile'), p); },
  /* البرومبت المحفوظ: مستند users/{uid}/meta/prompt (خاص بصاحبه، والقواعد الحالية بتسمح بيه) */
  async getPrompt(uid) {
    const s = await getDoc(doc(db, 'users', uid, 'meta', 'prompt'));
    return s.exists() ? String(s.data().text || '') : '';
  },
  async setPrompt(uid, text) { await setDoc(doc(db, 'users', uid, 'meta', 'prompt'), { text }); },
  /* نتايج الامتحانات: مستند لكل امتحان تحت users/{uid}/results، وخاصة بصاحبها */
  async listResults(uid) {
    const snap = await getDocs(collection(db, 'users', uid, 'results'));
    return snap.docs.map(d => ({ id: d.id, data: d.data() }));
  },
  async setResult(uid, id, r) { await setDoc(doc(db, 'users', uid, 'results', id), JSON.parse(JSON.stringify(r))); },
};

let current = null;
let errHandler = () => {};
/* ---------- الأشكال (figures/*) ----------
   الأشكال بتتخزن مجمّعة في مستندات (كل واحد تحت ~950KB)، ومعاها مستند _meta فيه رقم النسخة (v) وعدد المستندات (n).
   النظام الجديد (fmt 2): كل رفعة ليها مستندات بإسم v<النسخة>_0000… بتتكتب على دفعات، ومستند _meta بيتبدّل آخر حاجة،
   فلو الرفع وقف في النص النسخة القديمة تفضل سليمة. النظام القديم كان c0000… وبيتقرا عادي.
   المالك بس يكتب، وأي مستخدم مفعّل يقرا. */
const figDocIds = m => (!m ? [] : Array.from({ length: m.n || 0 }, (_, k) => (m.fmt === 2 ? `v${m.v}_${pad(k)}` : `c${pad(k)}`)));
const BATCH_BYTES = 6 * 1024 * 1024; /* حد الطلب الواحد في Firestore حوالي 10MB، فبنسيب هامش */
export async function figuresMeta() {
  const s = await getDoc(doc(db, 'figures', '_meta'));
  return s.exists() ? s.data() : null;
}
export async function figuresLoadAll(m) {
  const snaps = await Promise.all(figDocIds(m).map(id => getDoc(doc(db, 'figures', id))));
  const map = {};
  snaps.forEach(sn => { if (sn.exists()) Object.assign(map, sn.data().items || {}); });
  return map;
}
/* chunks: مصفوفة أشكال متقسمة، sizes: حجم كل جزء بالبايت، oldMeta: _meta القديم (عشان نمسح مستنداته بعد النجاح) */
export async function figuresWriteAll(chunks, sizes, oldMeta, meta, onProgress) {
  const groups = [];
  let cur = []; let curSize = 0;
  chunks.forEach((_, k) => {
    if (cur.length && curSize + sizes[k] > BATCH_BYTES) { groups.push(cur); cur = []; curSize = 0; }
    cur.push(k); curSize += sizes[k];
  });
  if (cur.length) groups.push(cur);
  for (let i = 0; i < groups.length; i++) {
    if (onProgress) onProgress(i + 1, groups.length);
    const b = writeBatch(db);
    groups[i].forEach(k => b.set(doc(db, 'figures', `v${meta.v}_${pad(k)}`), { items: chunks[k] }));
    await b.commit();
  }
  await setDoc(doc(db, 'figures', '_meta'), { ...meta, fmt: 2 }); /* التبديل للنسخة الجديدة */
  try { /* تنضيف المستندات القديمة: لو فشل مش مشكلة، النسخة الجديدة شغالة ومحدش بيقراهم */
    const old = figDocIds(oldMeta);
    for (let i = 0; i < old.length; i += 400) {
      const b = writeBatch(db);
      old.slice(i, i + 400).forEach(id => b.delete(doc(db, 'figures', id)));
      await b.commit();
    }
  } catch { /* تجاهل */ }
}

export const onSyncError = fn => { errHandler = fn; };

window.addEventListener('beforeunload', e => {
  if (current && current.pending()) { e.preventDefault(); e.returnValue = ''; }
});

export const watchAuth = cb => onAuthStateChanged(auth, cb);

/* بعد تسجيل الدخول: بنحمّل بيانات المستخدم من Firestore ونربطها بالتطبيق */
export async function attach(user, account) {
  /* الدروس والامتحانات بتتقرا من المالك (مشتركة)، والنتايج والملف الشخصي من حساب المستخدم نفسه */
  const sync = createSync(adapter, user.uid, { sharedUid: OWNER_UID, onError: e => errHandler(e) });
  await sync.load();
  const nm = (account && account.name) || user.displayName;
  if (!sync.getProfile().name && nm) sync.setProfile({ name: nm, photo: sync.getProfile().photo });
  current = sync;
  attachBackend(sync);
}
export function detach() { current = null; detachBackend(); }
export async function logout() {
  try { if (current) await current.flush(); } catch { /* هنكمّل الخروج */ }
  detach();
  try { sessionStorage.clear(); } catch { /* مش مشكلة */ }
  await signOut(auth);
}

export const signInEmail = (idOrEmail, pw) => signInWithEmailAndPassword(auth, toEmail(idOrEmail), pw);
export const signInGoogle = () => signInWithPopup(auth, new GoogleAuthProvider());
export const resetPassword = email => sendPasswordResetEmail(auth, normId(email));
export const hasPassword = () => !!(auth.currentUser && auth.currentUser.providerData.some(p => p.providerId === 'password'));

/* ---------- الحسابات والصلاحيات (accounts/{uid}) ---------- */
export async function getAccount(uid) {
  const s = await getDoc(doc(db, 'accounts', uid));
  return s.exists() ? s.data() : null;
}
/* حساب المالك بيفعّل نفسه: القواعد بتسمح بده لـ UID المالك بس */
export async function claimOwner(user) {
  const a = { role: 'owner', active: true, name: user.displayName || '', identifier: normId(user.email), perms: null, mustChange: false, createdAt: Date.now() };
  await setDoc(doc(db, 'accounts', user.uid), a);
  return a;
}
export async function listAccounts() {
  const s = await getDocs(collection(db, 'accounts'));
  return s.docs.map(d => ({ uid: d.id, ...d.data() }));
}
export async function createAccount({ identifier, name, password, perms, mustChange, gradeId }) {
  const id = normId(identifier);
  const email = toEmail(id);
  let uid;
  try {
    uid = (await createUserWithEmailAndPassword(secAuth, email, password)).user.uid;
  } catch (e) {
    if (e && e.code === 'auth/email-already-in-use') {
      /* ممكن يكون اتعمل قبل كده ومحفظناش صلاحياته: لو كلمة السر نفسها هنكمّل عليه */
      try { uid = (await signInWithEmailAndPassword(secAuth, email, password)).user.uid; } catch { throw e; }
      if (await getAccount(uid)) throw e;
    } else throw e;
  }
  try { await signOut(secAuth); } catch { /* مش مهم */ }
  const acc = { role: 'user', active: true, identifier: id, name: (name || '').trim(), perms, gradeId: gradeId || null, mustChange: !!mustChange, createdAt: Date.now(), createdBy: auth.currentUser.uid };
  await setDoc(doc(db, 'accounts', uid), acc);
  return { uid, ...acc };
}
/* للمالك: نتايج مستخدم معيّن وامتحاناته الخاصة (القواعد بتسمح للمالك بالقراءة) */
export async function getUserView(uid) {
  const [rs, ex] = await Promise.all([adapter.listResults(uid), adapter.listEntities(uid, 'exams')]);
  return { results: Object.fromEntries(rs.map(r => [r.id, r.data])), exams: ex.map(x => x.e) };
}
/* ---------- المواد (subjects/{key}): {label, accent, createdAt} ----------
   كل مادة بتتحدد لصف في grades/{id}.subjects. أي مستخدم مفعّل يقرا المواد، والمالك بس هو اللي يكتب. */
const subjMeta = (key, d) => ({ key, ...d, icon: builtinIcon(key) || 'letter' });
export async function listSubjects() {
  const s = await getDocs(collection(db, 'subjects'));
  return s.docs.map(d => subjMeta(d.id, d.data())).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
/* أول مرة (للمالك): المواد الخمس الافتراضية تتحط في Firestore، وتتعمل «الصف الثالث الثانوي» وتحتها المواد دي */
export async function seedDefaults() {
  const [s, g] = await Promise.all([getDocs(collection(db, 'subjects')), getDocs(collection(db, 'grades'))]);
  if (!s.empty) return false;
  const now = Date.now();
  const subs = defaultSubjects();
  const b = writeBatch(db);
  subs.forEach((x, i) => b.set(doc(db, 'subjects', x.key), { label: x.label, accent: x.accent, createdAt: now + i }));
  if (g.empty) b.set(doc(db, 'grades', 'g3sec'), { name: 'الصف الثالث الثانوي', subjects: subs.map(x => x.key), order: 0, createdAt: now });
  await b.commit();
  return true;
}
export async function saveSubject({ key, label, accent }) {
  const data = { label: label.trim(), accent: accent || '#0d9488' };
  if (key) { await updateDoc(doc(db, 'subjects', key), data); return subjMeta(key, data); }
  const k = 's' + newId();
  await setDoc(doc(db, 'subjects', k), { ...data, createdAt: Date.now() });
  return subjMeta(k, data);
}
/* إضافة مادة أو أكتر مرة واحدة تحت صف (items: [{label, accent}]) */
export async function addGradeSubjects(grade, items) {
  const now = Date.now();
  const b = writeBatch(db);
  const metas = items.map((it, i) => {
    const key = 's' + newId() + i;
    const data = { label: it.label.trim(), accent: it.accent || '#0d9488' };
    b.set(doc(db, 'subjects', key), { ...data, createdAt: now + i });
    return subjMeta(key, data);
  });
  await b.commit();
  await saveGrade({ id: grade.id, name: grade.name, subjects: [...(grade.subjects || []), ...metas.map(m => m.key)] });
  return metas;
}
/* حذف مادة: بتتشال من الصفوف ومن صلاحيات المستخدمين. الملفات اللي اتضافت عليها بتظهر للمالك تحت «ملفات قديمة بدون مادة» */
export async function deleteSubject(key) {
  const b = writeBatch(db);
  (await getDocs(query(collection(db, 'grades'), where('subjects', 'array-contains', key)))).docs.forEach(d => b.update(d.ref, { subjects: arrayRemove(key) }));
  (await getDocs(query(collection(db, 'accounts'), where('perms.subjects', 'array-contains', key)))).docs.forEach(d => b.update(d.ref, { 'perms.subjects': arrayRemove(key) }));
  b.delete(doc(db, 'subjects', key));
  await b.commit();
}

/* ---------- الصفوف الدراسية (grades/{id}): {name, subjects:[مفاتيح المواد], createdAt} ---------- */
export async function listGrades() {
  const s = await getDocs(collection(db, 'grades'));
  /* الترتيب بحقل order (المالك بيغيّره من الصفحة)، والصفوف اللي لسه من غير order ترتيبها بتاريخ الإنشاء */
  return s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .map((g, i) => ({ ...g, _pos: typeof g.order === 'number' ? g.order : i })).sort((a, b) => a._pos - b._pos)
    .map(({ _pos, ...g }) => g);
}
/* حفظ ترتيب الصفوف: ids بالترتيب الجديد */
export async function reorderGrades(ids) {
  const b = writeBatch(db);
  ids.forEach((id, i) => b.update(doc(db, 'grades', id), { order: i }));
  await b.commit();
}
/* حفظ صف (جديد لو من غير id). المستخدمين اللي في الصف ده بيتحدّث كمان نسخة مواده المحفوظة في صلاحياتهم */
export async function saveGrade({ id, name, subjects }) {
  const gid = id || newId();
  const data = { name: name.trim(), subjects: subjects || [] };
  if (id) await updateDoc(doc(db, 'grades', gid), data);
  else {
    const all = await listGrades();
    await setDoc(doc(db, 'grades', gid), { ...data, order: all.length, createdAt: Date.now() });
  }
  if (id) {
    const snap = await getDocs(query(collection(db, 'accounts'), where('gradeId', '==', gid)));
    if (!snap.empty) {
      const b = writeBatch(db);
      snap.docs.forEach(d => b.update(d.ref, { 'perms.subjects': data.subjects }));
      await b.commit();
    }
  }
  return { id: gid, ...data };
}
/* حذف صف: مستخدميه بيبقوا من غير صف، ومواده (اللي مش في صف تاني) بتتحذف معاه */
export async function deleteGrade(id) {
  const grades = await listGrades();
  const g = grades.find(x => x.id === id);
  const others = new Set(grades.filter(x => x.id !== id).flatMap(x => x.subjects || []));
  const snap = await getDocs(query(collection(db, 'accounts'), where('gradeId', '==', id)));
  const b = writeBatch(db);
  snap.docs.forEach(d => b.update(d.ref, { gradeId: null }));
  b.delete(doc(db, 'grades', id));
  await b.commit();
  for (const k of ((g && g.subjects) || []).filter(k => !others.has(k))) await deleteSubject(k);
}
export const updateAccount = (uid, patch) => updateDoc(doc(db, 'accounts', uid), patch);

/* حذف مستخدم (للمالك): بيمسح بياناته ونتايجه وحسابه من التطبيق. سجل الدخول نفسه (Authentication) بيتمسح يدويًا من Firebase Console
   لأن المتصفح مايقدرش يحذف مستخدم تاني. من غير مستند الحساب مايقدرش يقرا ولا يكتب أي حاجة. */
export async function deleteAccount(uid) {
  if (uid === OWNER_UID || uid === auth.currentUser.uid) throw { code: 'app/cannot-delete-owner' };
  const refs = [];
  for (const col of ['results', 'meta']) (await getDocs(collection(db, 'users', uid, col))).docs.forEach(d => refs.push(d.ref));
  for (const col of ['sets', 'exams']) {
    for (const d of (await getDocs(collection(db, 'users', uid, col))).docs) {
      (await getDocs(collection(db, 'users', uid, col, d.id, 'chunks'))).docs.forEach(c => refs.push(c.ref));
      refs.push(d.ref);
    }
  }
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach(r => b.delete(r));
    await b.commit();
  }
  await deleteDoc(doc(db, 'accounts', uid));
}
/* للمالك: تغيير كلمة سر مستخدم. بيعدّي على دالة السيرفر /api/set-password (Firebase Admin) وبيجبر المستخدم يغيّرها أول دخول */
export async function setUserPassword(uid, password) {
  const token = await auth.currentUser.getIdToken(true);
  let r;
  try {
    r = await fetch('/api/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ uid, password }),
    });
  } catch { throw { code: 'auth/network-request-failed' }; }
  let data = null;
  try { data = await r.json(); } catch { /* مش JSON */ }
  if (!r.ok) throw { code: (data && data.error) || (r.status === 404 ? 'app/api-missing' : 'app/server-error') };
}
export const clearMustChange = uid => updateDoc(doc(db, 'accounts', uid), { mustChange: false });

/* تغيير كلمة السر: لازم كلمة السر الحالية (إعادة تحقق) */
export async function changePassword(current, next) {
  const u = auth.currentUser;
  if (!u || !u.email) throw { code: 'auth/no-user' };
  if (!hasPassword()) throw { code: 'app/no-password' };
  await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, current));
  await updatePassword(u, next);
}

const MSG = {
  'auth/invalid-credential': 'الإيميل أو كلمة السر غلط.',
  'auth/wrong-password': 'كلمة السر غلط.',
  'auth/user-not-found': 'مفيش حساب بالإيميل ده.',
  'auth/invalid-email': 'الإيميل مكتوب غلط.',
  'auth/email-already-in-use': 'اسم المستخدم أو الإيميل ده موجود قبل كده.',
  'auth/weak-password': 'كلمة السر ضعيفة، لازم 6 حروف أو أرقام على الأقل.',
  'auth/missing-password': 'اكتب كلمة السر.',
  'auth/too-many-requests': 'محاولات كتير، استنى شوية وجرّب تاني.',
  'auth/network-request-failed': 'مفيش اتصال بالنت.',
  'auth/popup-closed-by-user': 'قفلت نافذة جوجل قبل ما تكمّل.',
  'auth/cancelled-popup-request': 'قفلت نافذة جوجل قبل ما تكمّل.',
  'auth/user-disabled': 'الحساب ده موقوف.',
  'app/no-password': 'حسابك مسجّل بجوجل ومالوش كلمة سر.',
  'app/user-exists': 'اسم المستخدم ده موجود قبل كده.',
  'app/api-missing': 'دالة السيرفر مش موجودة. لازم الموقع يتنشر على Vercel (مش من الملف مباشرة) وفيه فولدر api.',
  'app/server-config': 'السيرفر مش متظبط: ضيف FIREBASE_SERVICE_ACCOUNT في إعدادات Vercel وأعد النشر (الخطوات في README).',
  'app/unauthorized': 'مفيش صلاحية: سجّل خروج وادخل تاني بحساب المالك.',
  'app/not-found': 'المستخدم ده مش موجود.',
  'app/cannot-edit-owner': 'مينفعش تغيّر كلمة سر المالك من هنا.',
  'app/bad-request': 'البيانات غلط: كلمة السر لازم 6 حروف أو أرقام على الأقل.',
  'app/server-error': 'السيرفر مقدرش يغيّر كلمة السر، جرّب تاني.',
  'app/cannot-delete-owner': 'مينفعش تحذف حساب المالك.',
  'auth/requires-recent-login': 'سجّل خروج وادخل تاني وجرّب.',
  'auth/popup-blocked': 'المتصفح منع نافذة جوجل، اسمح بالنوافذ المنبثقة وجرّب تاني.',
  'auth/unauthorized-domain': 'دومين الموقع مش مضاف في Firebase (Authentication ← Settings ← Authorized domains).',
  'auth/operation-not-allowed': 'طريقة الدخول دي مش مفعّلة في Firebase (Authentication ← Sign-in method).',
  'permission-denied': 'مفيش صلاحية للقراءة/الكتابة: تأكد من تفعيل Firestore ولصق قواعد الحماية (firestore.rules).',
  unavailable: 'مفيش اتصال بقاعدة البيانات، تأكد من النت.',
  'resource-exhausted': 'حجم الأشكال المرفوعة كبير أو الحصة المجانية على السيرفر خلصت. جرّب ترفع أشكال أقل في المرة الواحدة.',
  'invalid-argument': 'حجم الأشكال أكبر من المسموح في طلب واحد. ارفع الأشكال على دفعات أصغر.',
  'deadline-exceeded': 'الرفع أخد وقت طويل والنت ضعيف. جرّب تاني.',
};
export const friendlyError = e => {
  const c = (e && e.code) || '';
  return MSG[c] || MSG[c.replace('firestore/', '')] || 'حصلت مشكلة، جرّب تاني. ' + (c ? `(${c})` : '');
};
