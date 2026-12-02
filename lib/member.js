// 회원 (사이트 가입자) — members/{uid}. 크레딧은 서버만 바꾼다 (firestore.rules 는 본인 읽기만 허용)
import { getAuth } from 'firebase-admin/auth';
import { db } from './ig/store.js';

export async function userFromReq(req) {
  const h = String(req.headers.authorization || '');
  const m = h.match(/^Bearer (.+)$/);
  if (!m) return null;
  db(); // Admin 앱 초기화
  try { return await getAuth().verifyIdToken(m[1]); }
  catch { return null; }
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
