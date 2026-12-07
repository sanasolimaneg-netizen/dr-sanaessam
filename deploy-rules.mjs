// نشر firestore.rules تلقائيًا في Firebase مع كل بناء (Deploy) على Vercel.
// بيشتغل في الإنتاج بس (VERCEL_ENV=production) أو يدويًا بـ DEPLOY_RULES=1، وبيستخدم نفس المتغير FIREBASE_SERVICE_ACCOUNT.
// لو القواعد ماتغيّرتش بيعدّي من غير نشر. وأي فشل بيطلع تحذير بس ومابيوقفش بناء الموقع.
import fs from 'fs';
import { initializeApp, cert } from 'firebase-admin/app';
import { getSecurityRules } from 'firebase-admin/security-rules';

const raw = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
const wanted = process.env.VERCEL_ENV === 'production' || process.env.DEPLOY_RULES === '1';
if (!raw || !wanted) {
  console.log('نشر القواعد: اتخطّى' + (!raw ? ' (مفيش FIREBASE_SERVICE_ACCOUNT)' : ' (مش بناء إنتاج)'));
  process.exit(0);
}

try {
  const sa = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  if (sa.private_key) sa.private_key = sa.private_key.replace(/\\n/g, '\n');
  const rules = getSecurityRules(initializeApp({ credential: cert(sa) }));
  const source = fs.readFileSync('firestore.rules', 'utf8');

  let same = false;
  try {
    const cur = await rules.getFirestoreRuleset();
    same = (cur.source || []).some(f => String(f.content || '').trim() === source.trim());
  } catch { /* مفيش قواعد منشورة قبل كده */ }

  if (same) console.log('نشر القواعد: القواعد المنشورة هي نفسها، مفيش تغيير.');
  else {
    const rs = await rules.releaseFirestoreRulesetFromSource(source);
    console.log('نشر القواعد: اتنشرت قواعد Firestore الجديدة (' + rs.name + ').');
  }
} catch (e) {
  console.warn('⚠️ مقدرتش أنشر قواعد Firestore تلقائيًا (الموقع هيتبني عادي): ' + (e && e.message ? e.message : e));
  console.warn('الصق firestore.rules يدويًا في Firebase ← Firestore ← Rules لو لسه محتاجها.');
}
