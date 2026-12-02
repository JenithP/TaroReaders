// 카카오·네이버 간편가입 (vercel.json 이 /api/auth/kakao, /api/auth/naver 를 여기로 보낸다)
//   1) 버튼 → /api/auth/kakao → 카카오 동의 화면
//   2) 카카오가 ?code= 로 다시 /api/auth/kakao 를 부른다 → 이름·이메일·전화번호(·배송지)를 받아 members/{uid} 에 채워 둔다
//   3) Firebase 로그인 토큰을 잠깐 쿠키에 담고 사이트로 돌아간다 → 사이트가 /api/member?claim=1 로 꺼내 로그인
//   4) 빠진 정보(주소 등)는 사이트의 '추가 정보' 칸에서 채우고, 다 채우면 10,000 크레딧
//
// 환경변수
//   KAKAO_REST_KEY (+ 보안 설정을 켰다면 KAKAO_CLIENT_SECRET)
//     카카오 디벨로퍼스 → 카카오 로그인 Redirect URI: https://<도메인>/api/auth/kakao
//     동의 항목: 이름, 카카오계정(이메일), 전화번호, 배송지 — 이름·전화번호·배송지는 비즈 앱(사업자 등록) 전환 후 신청 가능
//   NAVER_CLIENT_ID, NAVER_CLIENT_SECRET
//     네이버 개발자센터 → Callback URL: https://<도메인>/api/auth/naver
//     제공 정보: 이름, 이메일, 휴대전화번호 (네이버는 주소를 주지 않는다)
import crypto from 'node:crypto';
import { getAuth } from 'firebase-admin/auth';
import { db, FieldValue } from '../lib/ig/store.js';
import { normPhone, cookie } from '../lib/member.js';

const back = (res, q) => { res.setHeader('Cache-Control', 'no-store'); res.redirect(302, '/?' + q); };

const P = {
  kakao: {
    on: () => !!process.env.KAKAO_REST_KEY,
    authorize: (redirect, state) => 'https://kauth.kakao.com/oauth/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: process.env.KAKAO_REST_KEY, redirect_uri: redirect, state,
    }),
    async profile(code, redirect) {
      const form = { grant_type: 'authorization_code', client_id: process.env.KAKAO_REST_KEY, redirect_uri: redirect, code };
      if (process.env.KAKAO_CLIENT_SECRET) form.client_secret = process.env.KAKAO_CLIENT_SECRET;
      const t = await fetch('https://kauth.kakao.com/oauth/token', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body: new URLSearchParams(form),
      }).then(r => r.json());
      if (!t.access_token) throw new Error('kakao token: ' + JSON.stringify(t).slice(0, 200));
      const auth = { Authorization: 'Bearer ' + t.access_token };
      const me = await fetch('https://kapi.kakao.com/v2/user/me', { headers: auth }).then(r => r.json());
      if (!me.id) throw new Error('kakao me: ' + JSON.stringify(me).slice(0, 200));
      const a = me.kakao_account || {};
      let address = '';
      try {
        const s = await fetch('https://kapi.kakao.com/v1/user/shipping_address', { headers: auth }).then(r => r.json());
        const list = s.shipping_addresses || [];
        const d = list.find(x => x.is_default) || list[0];
        if (d) address = [d.base_address, d.detail_address].filter(Boolean).join(' ');
      } catch {}
      return {
        id: String(me.id),
        name: a.name || (a.profile && a.profile.nickname) || '',
        email: a.email || '', phone: normPhone(a.phone_number), address,
      };
    },
  },
  naver: {
    on: () => !!(process.env.NAVER_CLIENT_ID && process.env.NAVER_CLIENT_SECRET),
    authorize: (redirect, state) => 'https://nid.naver.com/oauth2.0/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: process.env.NAVER_CLIENT_ID, redirect_uri: redirect, state,
    }),
    async profile(code, redirect, state) {
      const t = await fetch('https://nid.naver.com/oauth2.0/token?' + new URLSearchParams({
        grant_type: 'authorization_code', client_id: process.env.NAVER_CLIENT_ID,
        client_secret: process.env.NAVER_CLIENT_SECRET, code, state,
      })).then(r => r.json());
      if (!t.access_token) throw new Error('naver token: ' + JSON.stringify(t).slice(0, 200));
      const me = await fetch('https://openapi.naver.com/v1/nid/me', {
        headers: { Authorization: 'Bearer ' + t.access_token },
      }).then(r => r.json());
      const u = me.response || {};
      if (!u.id) throw new Error('naver me: ' + JSON.stringify(me).slice(0, 200));
      return { id: String(u.id), name: u.name || u.nickname || '', email: u.email || '', phone: normPhone(u.mobile), address: '' };
    },
  },
};

export default async function handler(req, res) {
  const p = String((req.query && req.query.p) || '');
  const prov = P[p];
  if (!prov || !prov.on()) return back(res, 'login=off');
  const redirect = `https://${req.headers.host}/api/auth/${p}`;
  const { code, state, error } = req.query || {};

  if (!code && !error) {
    const st = crypto.randomBytes(16).toString('hex');
    res.setHeader('Set-Cookie', `bt_st=${st}; Path=/api/auth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`);
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, prov.authorize(redirect, st));
  }
  if (error || !state || state !== cookie(req, 'bt_st')) return back(res, 'login=fail');

  try {
    const info = await prov.profile(String(code), redirect, String(state));
    const uid = `${p}:${info.id}`;
    const ref = db().collection('members').doc(uid);
    await db().runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      const cur = snap.exists ? snap.data() : {};
      // 회원이 사이트에서 직접 고친 값은 덮어쓰지 않는다 (비어 있는 칸만 채운다)
      const patch = { provider: p, lastLoginAt: FieldValue.serverTimestamp() };
      for (const k of ['name', 'email', 'phone', 'address']) if (!cur[k] && info[k]) patch[k] = info[k];
      if (!snap.exists) Object.assign(patch, {
        credits: 0, creditGranted: false, freeUsed: false, consultCount: 0,
        createdAt: FieldValue.serverTimestamp(),
      });
      tx.set(ref, patch, { merge: true });
    });
    const token = await getAuth().createCustomToken(uid, { provider: p });
    res.setHeader('Set-Cookie', [
      'bt_st=; Path=/api/auth; Max-Age=0; HttpOnly; Secure; SameSite=Lax',
      `bt_ct=${token}; Path=/api/member; Max-Age=300; HttpOnly; Secure; SameSite=Lax`,
    ]);
    return back(res, 'login=social');
  } catch (e) {
    console.error('간편가입 실패:', e.message);
    return back(res, 'login=fail');
  }
}
