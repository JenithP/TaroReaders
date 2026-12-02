// 회원 (사이트 가입자) — members/{uid}. 크레딧은 서버만 바꾼다 (firestore.rules 는 본인 읽기만 허용)
//
// firebase-admin/auth 는 Vercel 에서 불러오다 죽는다 (jwks-rsa → jose ESM require 오류).
// 그래서 Firebase 로그인 토큰 검증과 커스텀 토큰 발급을 node:crypto 로 직접 한다.
import crypto from 'node:crypto';

const PROJECT_ID = 'club-member-admin-807f9';
const CERTS_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let certCache = { at: 0, maxAge: 0, certs: null };

async function googleCerts() {
  if (certCache.certs && Date.now() - certCache.at < certCache.maxAge) return certCache.certs;
  const r = await fetch(CERTS_URL);
  const m = String(r.headers.get('cache-control') || '').match(/max-age=(\d+)/);
  certCache = { at: Date.now(), maxAge: (m ? +m[1] : 3600) * 1000, certs: await r.json() };
  return certCache.certs;
}

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const unb64url = (s) => Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

// Firebase ID 토큰 검증 (https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library)
export async function verifyIdToken(token) {
  const [h, p, s] = String(token).split('.');
  if (!h || !p || !s) throw new Error('bad token');
  const header = JSON.parse(unb64url(h));
  const payload = JSON.parse(unb64url(p));
  if (header.alg !== 'RS256') throw new Error('bad alg');
  const cert = (await googleCerts())[header.kid];
  if (!cert) throw new Error('unknown kid');
  const ok = crypto.createVerify('RSA-SHA256').update(`${h}.${p}`).verify(cert, unb64url(s));
  if (!ok) throw new Error('bad signature');
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== PROJECT_ID || payload.iss !== `https://securetoken.google.com/${PROJECT_ID}`) throw new Error('bad audience');
  if (!payload.sub || payload.exp < now - 30 || payload.iat > now + 300) throw new Error('expired');
  return { ...payload, uid: payload.sub };
}

// 카카오·네이버 로그인 뒤 사이트가 signInWithCustomToken 으로 쓸 토큰 (서비스 계정 키로 서명)
export function createCustomToken(uid, claims = {}) {
  const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({
    iss: sa.client_email, sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now, exp: now + 3600, uid, claims,
  }));
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(sa.private_key);
  return `${head}.${body}.${b64url(sig)}`;
}

export async function userFromReq(req) {
  const m = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!m) return null;
  try { return await verifyIdToken(m[1]); }
  catch (e) { console.warn('토큰 검증 실패:', e.message); return null; }
}

export const normPhone = (v) => {
  let p = String(v || '').replace(/[^0-9+]/g, '');
  if (p.startsWith('+82')) p = '0' + p.slice(3);
  p = p.replace(/\D/g, '');
  return /^01\d{8,9}$/.test(p) ? p : '';
};

export function readBody(req) {
  let b = req.body;
  if (!b || typeof b === 'string') { try { b = JSON.parse(b || '{}'); } catch { b = {}; } }
  return b || {};
}

export function cookie(req, name) {
  const m = String(req.headers.cookie || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

// 화면에 돌려줄 회원 정보
export const publicMember = (m) => m && ({
  name: m.name || '', phone: m.phone || '', address: m.address || '', email: m.email || '',
  provider: m.provider || '', credits: m.credits || 0, freeUsed: !!m.freeUsed,
  creditGranted: !!m.creditGranted, consultCount: m.consultCount || 0,
  marketingConsent: !!m.marketingConsent,
});
