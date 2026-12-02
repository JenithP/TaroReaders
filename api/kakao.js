// 예전 리딩 화면 링크 호환: GET /api/kakao?id=<리딩 문서 ID> → 콜러 카톡 오픈프로필로 넘긴다
// 지금 사이트는 POST /api/consult 를 쓴다 (로직은 lib/consult.js 에 같이 있다)
import { startConsult, DEFAULT_LINK, ID_RE } from '../lib/consult.js';

export default async function handler(req, res) {
  const id = String((req.query && req.query.id) || '');
  let link = DEFAULT_LINK;
  if (ID_RE.test(id)) {
    try {
      const out = await startConsult({ readingId: id });
      if (out.link) link = out.link;
    } catch (e) { console.error('카톡 배정 실패:', e.message); }
  }
  res.setHeader('Cache-Control', 'no-store');
  res.redirect(302, link);
}
