// 회원 정보
//   GET  /api/member              → { providers: {kakao, naver} }  (로그인 전: 어떤 간편가입 버튼을 보여 줄지)
//   GET  /api/member  (Bearer)    → { member }
//   GET  /api/member?claim=1      → { token }  카카오·네이버 로그인 직후 쿠키에 담아 둔 Firebase 토큰을 한 번 꺼내 준다
//   POST /api/member  (Bearer) { name, phone, address, marketingConsent, freeUsed }
//        → 처음이면 회원을 만들고, 이름·전화번호·주소가 다 채워지면 가입 크레딧 10,000 을 한 번 준다
//   POST /api/member  (Bearer) { action: 'stamps', days: ['2026-12-21', …] }
//        → { credits, given, lastDay }  별 도장 7개를 모은 선물 (lib/stamps.js)
import { db, FieldValue } from '../lib/ig/store.js';
import { userFromReq, normPhone, readBody, cookie, publicMember } from '../lib/member.js';
import { SIGNUP_CREDITS } from '../lib/consult.js';
import { claimStamps } from '../lib/stamps.js';

const providers = () => ({
  kakao: !!process.env.KAKAO_REST_KEY,
  naver: !!(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET),
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'GET' && req.query && req.query.claim) {
    const token = cookie(req, 'bt_ct');
    res.setHeader('Set-Cookie', 'bt_ct=; Path=/api/member; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
    return token ? res.json({ token }) : res.status(404).json({ error: 'none' });
  }

  const user = await userFromReq(req);
  if (req.method === 'GET' && !user) return res.json({ providers: providers() });
  if (!user) return res.status(401).json({ error: 'auth' });

  const ref = db().collection('members').doc(user.uid);

  if (req.method === 'GET') {
    const snap = await ref.get();
    return res.json({ member: snap.exists ? publicMember(snap.data()) : null, providers: providers() });
  }
  if (req.method !== 'POST') return res.status(405).end();

  const b = readBody(req);
  if (b.action === 'stamps') {
    try {
      const out = await claimStamps(db(), user.uid, b.days);
      return res.status(out.error ? 409 : 200).json(out);
    } catch (e) {
      console.error('도장 선물 실패:', e.message);
      return res.status(500).json({ error: 'server' });
    }
  }
  const name = String(b.name || '').trim().slice(0, 20);
  const phone = normPhone(b.phone);
  const address = String(b.address || '').trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: '이름을 입력해주세요.' });
  if (!phone) return res.status(400).json({ error: '전화번호를 확인해주세요. (예: 010-1234-5678)' });
  if (address.length < 4) return res.status(400).json({ error: '주소를 입력해주세요.' });

  // 같은 전화번호로 여러 번 가입해 크레딧을 받는 것을 막는다
  const dup = await db().collection('members').where('phone', '==', phone).limit(2).get();
  if (dup.docs.some(d => d.id !== user.uid)) {
    return res.status(409).json({ error: '이미 가입된 전화번호예요. 처음 가입한 방법으로 로그인해 주세요.' });
  }

  try {
    const out = await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : null;
      const patch = {
        name, phone, address,
        marketingConsent: !!b.marketingConsent,
        email: (cur && cur.email) || user.email || '',
        updatedAt: FieldValue.serverTimestamp(),
      };
      if (!cur) Object.assign(patch, {
        provider: (user.firebase && user.firebase.sign_in_provider) || 'password',
        credits: 0, freeUsed: !!b.freeUsed, consultCount: 0,
        src: String(b.src || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30),
        createdAt: FieldValue.serverTimestamp(),
      });
      let granted = false;
      if (!cur || !cur.creditGranted) {
        patch.credits = ((cur && cur.credits) || 0) + SIGNUP_CREDITS;
        patch.creditGranted = true;
        patch.creditGrantedAt = FieldValue.serverTimestamp();
        granted = true;
      }
      tx.set(ref, patch, { merge: true });
      return { member: publicMember({ ...(cur || {}), ...patch, creditGranted: true }), granted };
    });
    res.json(out);
  } catch (e) {
    console.error('회원 저장 실패:', e.message);
    res.status(500).json({ error: '저장하지 못했어요. 잠시 뒤 다시 시도해주세요.' });
  }
}
