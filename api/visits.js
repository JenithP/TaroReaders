// 사이트 위쪽 방문 수 표시: GET /api/visits → { today, total }
//   today: 오늘(한국 날짜) 방문 수 — visitDays/{날짜}_{유입 코드} 카운터를 더한다
//   total: 누적 방문 수. 처음 부를 때 그 시점 합계를 BASE(3,487명)에 맞춰 visitStats/anchor 에 기준점을 남기고,
//          그 뒤로는 기준점 이후에 늘어난 만큼 더한다
import { AggregateField } from 'firebase-admin/firestore';
import { db, FieldValue } from '../lib/ig/store.js';

const BASE_TOTAL = 3487;

export default async function handler(req, res) {
  try {
    const fs = db();
    const col = fs.collection('visitDays');
    const day = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
    const sumOf = async (q) => (await q.aggregate({ s: AggregateField.sum('n') }).get()).data().s || 0;
    // 날짜 조건 + 합계는 복합 색인이 필요해서, 오늘 것은 문서 몇 개를 직접 더한다
    const [todaySnap, all] = await Promise.all([col.where('day', '==', day).get(), sumOf(col)]);
    const today = todaySnap.docs.reduce((t, d) => t + (d.get('n') || 0), 0);

    const anchorRef = fs.collection('visitStats').doc('anchor');
    let anchor = (await anchorRef.get()).data();
    if (!anchor) {
      anchor = { base: BASE_TOTAL, sumAt: all, createdAt: FieldValue.serverTimestamp() };
      await anchorRef.create(anchor).catch(async () => { anchor = (await anchorRef.get()).data(); });
    }
    const total = anchor.base + Math.max(0, all - anchor.sumAt);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.json({ today, total });
  } catch (e) {
    console.error('방문 수 실패:', e.message);
    res.setHeader('Cache-Control', 'no-store');
    res.status(500).json({ error: 'visits' });
  }
}
