// يغيّر إيميل أو كلمة سر أي حساب. بس الأدمن (مسجّل بمجموعة admins) بيقدر يستعمله.
// بدون أي مكتبات خارجية (عشان يشتغل مع النشر بالسحب والإفلات).
const crypto = require('crypto');

const PROJECT = process.env.FB_PROJECT_ID;
const CLIENT_EMAIL = process.env.FB_CLIENT_EMAIL;
const PRIVATE_KEY = (process.env.FB_PRIVATE_KEY || '').replace(/\\n/g, '\n');
const API_KEY = process.env.FB_API_KEY || 'AIzaSyAdf74gyvj_hFuCs56RxpZDzWmKWnD_nz4'; // مفتاح الويب (علني أصلًا بـ index.html)

const H = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const out = (code, obj) => ({ statusCode: code, headers: H, body: JSON.stringify(obj) });
const b64u = (x) => Buffer.from(x).toString('base64url');

// توكن صلاحيات الخدمة (Service Account) عن طريق JWT موقّع
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({
    iss: CLIENT_EMAIL, scope: 'https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const sig = crypto.createSign('RSA-SHA256').update(head + '.' + claim).sign(PRIVATE_KEY, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + claim + '.' + sig,
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('token');
  return j.access_token;
}

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: H, body: '' };
  if (event.httpMethod !== 'POST') return out(405, { error: 'method' });
  if (!PROJECT || !CLIENT_EMAIL || !PRIVATE_KEY) return out(500, { error: 'env-missing' });

  try {
    // 1) مين اللي عم يطلب؟ (بنتحقق من توكن تسجيل الدخول عند Google)
    const idToken = (event.headers.authorization || event.headers.Authorization || '').replace(/^Bearer\s+/i, '');
    if (!idToken) return out(401, { error: 'unauthorized' });
    const who = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + API_KEY, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken }),
    });
    const wj = await who.json();
    const callerUid = who.ok && wj.users && wj.users[0] && wj.users[0].localId;
    if (!callerUid) return out(401, { error: 'unauthorized' });

    const tok = await accessToken();
    const AUTH = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    const FSBASE = 'https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)/documents/';

    // 2) هل هو أدمن؟
    const adm = await fetch(FSBASE + 'admins/' + encodeURIComponent(callerUid), { headers: AUTH });
    if (adm.status !== 200) return out(403, { error: 'not-admin' });

    // 3) التحقق من المدخلات
    const { uid, email, password, action } = JSON.parse(event.body || '{}');
    if (!uid || typeof uid !== 'string' || /[\/\s]/.test(uid)) return out(400, { error: 'bad-uid' });

    // حذف حساب طالب: تسجيل الدخول + مستند portal + روابط المواد، وبنحرر رقمه بالـ roster
    if (action === 'delete') {
      if (uid === callerUid) return out(400, { error: 'self' });
      const isAdm = await fetch(FSBASE + 'admins/' + encodeURIComponent(uid), { headers: AUTH });
      if (isAdm.status === 200) return out(400, { error: 'is-admin' });
      const du = await fetch('https://identitytoolkit.googleapis.com/v1/projects/' + PROJECT + '/accounts:delete', {
        method: 'POST', headers: AUTH, body: JSON.stringify({ localId: uid }),
      });
      if (!du.ok) {
        const ej = await du.json().catch(() => ({})); const m = String((ej.error && ej.error.message) || '');
        if (!m.startsWith('USER_NOT_FOUND')) return out(400, { error: 'error', detail: m.slice(0, 80) }); // لو الحساب مش موجود بنكمل نمسح البيانات
      }
      const FSROOT = 'https://firestore.googleapis.com/v1/';
      const lk = await fetch(FSBASE + 'portal/' + encodeURIComponent(uid) + '/links?pageSize=300', { headers: AUTH }).then((r) => r.json()).catch(() => ({}));
      for (const d of (lk.documents || [])) await fetch(FSROOT + d.name, { method: 'DELETE', headers: AUTH }).catch(() => {});
      const q = await fetch(FSBASE.replace(/\/$/, '') + ':runQuery', {
        method: 'POST', headers: AUTH,
        body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'roster' }], where: { fieldFilter: { field: { fieldPath: 'claimedBy' }, op: 'EQUAL', value: { stringValue: uid } } } } }),
      }).then((r) => r.json()).catch(() => []);
      for (const row of (Array.isArray(q) ? q : [])) {
        if (!row.document) continue;
        await fetch(FSROOT + row.document.name + '?updateMask.fieldPaths=claimedBy&updateMask.fieldPaths=claimedAt&updateMask.fieldPaths=claimName&updateMask.fieldPaths=linked', {
          method: 'PATCH', headers: AUTH,
          body: JSON.stringify({ fields: { claimedBy: { nullValue: null }, claimedAt: { nullValue: null }, claimName: { nullValue: null }, linked: { booleanValue: false } } }),
        }).catch(() => {});
      }
      await fetch(FSBASE + 'portal/' + encodeURIComponent(uid), { method: 'DELETE', headers: AUTH }).catch(() => {});
      return out(200, { ok: true });
    }
    const upd = { localId: uid };
    let newEmail = null;
    if (email !== undefined && email !== '') {
      newEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) return out(400, { error: 'auth/invalid-email' });
      upd.email = newEmail;
    }
    if (password !== undefined && password !== '') {
      const p = String(password);
      if (p.length < 6 || p.length > 128) return out(400, { error: 'auth/invalid-password' });
      upd.password = p;
      upd.validSince = String(Math.floor(Date.now() / 1000)); // بيطلّعه من الجلسات القديمة
    }
    if (!upd.email && !upd.password) return out(400, { error: 'nothing' });

    // 4) التنفيذ
    const u = await fetch('https://identitytoolkit.googleapis.com/v1/projects/' + PROJECT + '/accounts:update', {
      method: 'POST', headers: AUTH, body: JSON.stringify(upd),
    });
    if (!u.ok) {
      const ej = await u.json().catch(() => ({}));
      const m = String((ej.error && ej.error.message) || '');
      const map = { EMAIL_EXISTS: 'auth/email-already-exists', INVALID_EMAIL: 'auth/invalid-email', WEAK_PASSWORD: 'auth/invalid-password', USER_NOT_FOUND: 'auth/user-not-found' };
      const key = Object.keys(map).find((k) => m.startsWith(k));
      return out(400, { error: key ? map[key] : 'error', detail: m.slice(0, 80) });
    }
    if (newEmail) { // نحدّث إيميل الطالب بمستنده (إذا موجود)
      await fetch(FSBASE + 'portal/' + encodeURIComponent(uid) + '?updateMask.fieldPaths=email&currentDocument.exists=true', {
        method: 'PATCH', headers: AUTH, body: JSON.stringify({ fields: { email: { stringValue: newEmail } } }),
      }).catch(() => {});
    }
    return out(200, { ok: true });
  } catch (e) {
    return out(500, { error: 'server', detail: String(e && e.message || e).slice(0, 80) });
  }
};
