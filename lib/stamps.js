// 별 도장 선물 (api/member.js 가 쓴다)
//   - 도장은 오늘의 행운 카드를 뽑은 날짜 목록으로 방문자 기기에 쌓인다 (daily.js)
//   - 7개를 모아 보내면 회원에게 상담 크레딧 2,000 을 준다
//   - 기기 기록은 고칠 수 있으므로, 한 번 쓴 마지막 날짜(stampLastDay) 뒤의 서로 다른 7일만 인정한다
//     → 기록을 꾸며내도 7일에 한 번을 넘겨 받을 수 없다
import { FieldValue } from './ig/store.js';

export const STAMP_GOAL = 7;
export const STAMP_CREDITS = 2000;
const START_DAY = '2026-12-21'; // 행운 카드가 열린 날

export const kstDay = (t = Date.now()) => new Date(t + 9 * 36e5).toISOString().slice(0, 10);
const realDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

// 인정되는 앞의 7일을 돌려준다. 모자라면 null
export function usableDays(days, lastDay = '', today = kstDay()) {
  const ok = [...new Set((Array.isArray(days) ? days : []).slice(0, 400).map(String))]
    .filter(d => realDay(d) && d >= START_DAY && d <= today && d > lastDay).sort();
  return ok.length >= STAMP_GOAL ? ok.slice(0, STAMP_GOAL) : null;
}

export async function claimStamps(fs, uid, days, today = kstDay()) {
  const ref = fs.collection('members').doc(uid);
  return fs.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const m = snap.exists ? snap.data() : null;
    if (!m || !m.creditGranted) return { error: 'profile' };
    const use = usableDays(days, m.stampLastDay || '', today);
    if (!use) return { error: 'stamps', lastDay: m.stampLastDay || '' };
    const lastDay = use[STAMP_GOAL - 1];
    tx.update(ref, {
      credits: FieldValue.increment(STAMP_CREDITS),
      stampLastDay: lastDay,
      stampGifts: FieldValue.increment(1),
      stampGiftAt: FieldValue.serverTimestamp(),
    });
    return { credits: (m.credits || 0) + STAMP_CREDITS, given: STAMP_CREDITS, lastDay };
  });
}
