// 카톡 상담 신청 버튼
//   POST /api/consult  { readingId?, readerId?, guestKey?, src? }   (회원이면 Authorization: Bearer <ID 토큰>)
//   → { link, free, charge, credits, reopened }  또는  { error: 'free_used' | 'credits' | 'profile' | 'no_member' }
import { startConsult, DEFAULT_LINK } from '../lib/consult.js';
import { userFromReq, readBody } from '../lib/member.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const b = readBody(req);
  const user = req.headers.authorization ? await userFromReq(req) : null;
  if (req.headers.authorization && !user) return res.status(401).json({ error: 'auth' });
  try {
    const out = await startConsult({
      uid: user ? user.uid : '',
      readingId: String(b.readingId || ''),
      readerId: String(b.readerId || ''),
      guestKey: String(b.guestKey || ''),
      src: String(b.src || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 30),
    });
    res.status(out.error ? 409 : 200).json(out);
  } catch (e) {
    console.error('상담 연결 실패:', e.message);
    // 서버 문제로 손님을 놓치지 않도록 기본 카톡 링크는 늘 돌려준다
    res.status(200).json({ link: DEFAULT_LINK, free: true, charge: 0, credits: null, fallback: true });
  }
}
