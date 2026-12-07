/* دالة سيرفر على Vercel: المالك بس يغيّر كلمة سر مستخدم.
   بتتحقق من توكن المالك، وتغيّر كلمة السر بـ Firebase Admin، وتفعّل علامة mustChange
   عشان المستخدم يتجبر يغيّرها أول ما يدخل. محتاجة المتغير FIREBASE_SERVICE_ACCOUNT في Vercel (شوف README). */
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { OWNER_UID } from '../src/firebase-config.js';

function serviceAccount() {
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
  if (!raw) return null;
  try {
    const sa = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
    if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
    return sa;
  } catch { return null; }
}

function adminApp() {
  if (getApps().length) return getApps()[0];
  const sa = serviceAccount();
  return sa ? initializeApp({ credential: cert(sa) }) : null;
}

const fail = (res, status, error) => res.status(status).json({ error });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return fail(res, 405, 'app/bad-request');

  const app = adminApp();
  if (!app) return fail(res, 500, 'app/server-config');

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return fail(res, 401, 'app/unauthorized');

  const auth = getAuth(app);
  const db = getFirestore(app);

  let caller;
  try { caller = await auth.verifyIdToken(token); } catch { return fail(res, 401, 'app/unauthorized'); }
  if (caller.uid !== OWNER_UID) return fail(res, 403, 'app/unauthorized');

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  const { uid, password } = body || {};
  if (typeof uid !== 'string' || !uid || typeof password !== 'string' || password.length < 6 || password.length > 128) {
    return fail(res, 400, 'app/bad-request');
  }
  if (uid === OWNER_UID) return fail(res, 400, 'app/cannot-edit-owner');

  const ref = db.collection('accounts').doc(uid);
  const snap = await ref.get();
  if (!snap.exists) return fail(res, 404, 'app/not-found');
  if (snap.data().role === 'owner') return fail(res, 400, 'app/cannot-edit-owner');

  try {
    /* الأول بنفعّل علامة التغيير الإجباري، وبعدين كلمة السر؛ لو فشلت كلمة السر نرجّع العلامة زي ما كانت */
    const before = snap.data().mustChange === true;
    await ref.update({ mustChange: true });
    try {
      await auth.updateUser(uid, { password });
    } catch (e) {
      await ref.update({ mustChange: before }).catch(() => {});
      throw e;
    }
    /* أي جلسة مفتوحة للمستخدم بكلمة السر القديمة بتتقفل */
    await auth.revokeRefreshTokens(uid).catch(() => {});
    return res.status(200).json({ ok: true });
  } catch (e) {
    const code = e && e.code === 'auth/user-not-found' ? 'app/not-found' : 'app/server-error';
    return fail(res, code === 'app/not-found' ? 404 : 500, code);
  }
}
