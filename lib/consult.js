// 카톡 상담 연결 (api/consult.js, api/kakao.js 가 같이 쓴다)
//   - 사이트에서는 전화번호를 묻지 않는다. 카톡으로 바로 연결하고, 연결된 콜러가 채팅에서 번호를 묻는다
//   - 콜러는 카톡 오픈프로필 링크를 등록한 사람 중 가장 오래전에 배정받은 사람부터 돌아가며 정한다
//   - 고객 문서(customers)를 만들어 콜러의 '내 콜링' 목록에 바로 뜨게 한다
//       회원  → customers/m_<uid>   (가입할 때 받은 이름·전화번호·주소·이메일이 들어 있다)
//       비회원 → customers/g_<기기 키> (전화번호는 비어 있고, 콜러가 카톡에서 받아 채운다)
//   - 첫 상담 1회는 무료. 회원은 그다음부터 상담 1회에 2,000 크레딧
//   - 같은 사람이 6시간 안에 다시 누르면 새 상담이 아니라 같은 채팅을 다시 여는 것으로 보고 차감하지 않는다
import { db, FieldValue } from './ig/store.js';
import { readerById } from '../readers/readers.js';

export const DEFAULT_LINK = 'https://open.kakao.com/o/ssxl6MTi';
export const CREDIT_PER_CONSULT = 2000;
export const SIGNUP_CREDITS = 10000;
const REOPEN_MS = 6 * 3600 * 1000;
// admin.html 의 KAKAO_LINK_RE, firestore.rules 와 같아야 한다
export const LINK_RE = /^https:\/\/open\.kakao\.com\/[A-Za-z0-9_\/-]{1,80}$/;
const linkOf = (u) => (u && u.roles && u.roles.caller && LINK_RE.test(u.kakaoLink || '') ? u.kakaoLink : '');
const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);
export const ID_RE = /^[A-Za-z0-9]{10,40}$/;

// admin.html 의 readingSummary 와 같은 모양
const summary = (r) => ({
  code: r.code, createdAt: r.createdAt || null, question: r.question || '',
  birth: r.birth || '', cards: r.cards || [], readings: r.readings || null,
  themes: r.themes || [], openTheme: r.openTheme || '',
});

/**
 * @param {{uid?:string, readingId?:string, readerId?:string, guestKey?:string, src?:string}} p
 * @returns {Promise<{link:string, free?:boolean, charge?:number, credits?:number|null, reopened?:boolean, error?:string}>}
 */
export async function startConsult({ uid = '', readingId = '', readerId = '', guestKey = '', src = '' }) {
  const fs = db();
  const reader = readerById(readerId);
  const memberRef = uid ? fs.collection('members').doc(uid) : null;
  const readingRef = ID_RE.test(readingId) ? fs.collection('readings').doc(readingId) : null;
  const consultRef = fs.collection('consults').doc();
  const customerId = uid ? `m_${uid}`
    : ID_RE.test(guestKey) ? `g_${guestKey}`
    : readingRef ? `r_${readingId}` : `g_${consultRef.id}`;
  const customerRef = fs.collection('customers').doc(customerId);

  return fs.runTransaction(async (tx) => {
    const [mSnap, rSnap, cSnap, usersSnap] = await Promise.all([
      memberRef ? tx.get(memberRef) : null,
      readingRef ? tx.get(readingRef) : null,
      tx.get(customerRef),
      tx.get(fs.collection('users').where('roles.caller', '==', true)),
    ]);
    const m = mSnap && mSnap.exists ? mSnap.data() : null;
    if (uid && !m) return { error: 'no_member' };
    if (m && !m.creditGranted) return { error: 'profile' };
    const r = rSnap && rSnap.exists ? rSnap.data() : null;
    // 없는 리딩 ID 로만 들어온 비회원(옛 링크·잘못된 주소)은 고객을 만들지 않고 기본 카톡으로 보낸다
    if (readingRef && !r && !m && customerId === `r_${readingId}`) return { link: DEFAULT_LINK, free: true, charge: 0, credits: null };
    const c = cSnap.exists ? cSnap.data() : null;

    // 6시간 안에 다시 누름 → 같은 채팅 다시 열기 (차감 없음)
    const last = Math.max(ms(c && c.lastConsultAt), ms(m && m.lastConsultAt));
    const reopened = !!last && Date.now() - last < REOPEN_MS && (!r || (c && (c.codes || []).includes(r.code)));

    let free = false, charge = 0;
    if (!reopened) {
      if (m) {
        if (!m.freeUsed) free = true;
        else if ((m.credits || 0) >= CREDIT_PER_CONSULT) charge = CREDIT_PER_CONSULT;
        else return { error: 'credits', credits: m.credits || 0 };
      } else {
        // 비회원은 기기당 1회 무료. 이미 썼으면 가입을 안내한다
        if (c && (c.consultCount || 0) >= 1) return { error: 'free_used' };
        free = true;
      }
    }

    const callers = usersSnap.docs.map(d => ({ uid: d.id, ...d.data() })).filter(linkOf);
    const keep = (c && callers.find(u => u.uid === c.callerUid)) || (r && callers.find(u => u.uid === r.kakaoCallerUid));
    const caller = keep || callers.sort((a, b) =>
      ms(a.kakaoLastAssignedAt) - ms(b.kakaoLastAssignedAt) || (a.kakaoAssignCount || 0) - (b.kakaoAssignCount || 0))[0];
    const link = caller ? caller.kakaoLink : DEFAULT_LINK;
    const now = FieldValue.serverTimestamp();

    // 고객 문서
    const cust = {
      name: (m && m.name) || (r && r.name) || (c && c.name) || '',
      phone: (m && m.phone) || (c && c.phone) || '',
      kakaoAt: now,
      kakaoCode: (r && r.code) || (c && c.kakaoCode) || '',
      lastContactAt: now,
    };
    if (m) Object.assign(cust, { memberUid: uid, email: m.email || '', address: m.address || '', marketingConsent: !!m.marketingConsent });
    if (reader) Object.assign(cust, { readerId: reader.id, readerName: reader.name });
    if (!reopened) Object.assign(cust, { consultCount: FieldValue.increment(1), lastConsultAt: now });
    const codes = (c && c.codes) || [];
    if (r && !codes.includes(r.code)) Object.assign(cust, {
      codes: [...codes, r.code],
      latestCode: r.code,
      latest: summary(r),
      history: [summary(r), ...((c && c.history) || [])],
      readingCount: ((c && c.readingCount) || 0) + 1,
    });
    if (!c) Object.assign(cust, {
      src: (r && r.src) || (m && m.src) || src || '',
      firstContactAt: now,
      readingCount: r ? 1 : 0,
      applicationCount: 0,
      contactStatus: 'before', callResult: '', callAttempts: 0, memo: '',
      createdAt: now,
    });
    if (caller && (!c || c.callerUid !== caller.uid)) {
      Object.assign(cust, { callerUid: caller.uid, callerName: caller.name || '', callerAssignedAt: now });
    }
    tx.set(customerRef, cust, { merge: true });

    if (r) {
      const rp = { customerId };
      if (!r.kakaoAt) rp.kakaoAt = now;
      if (caller && r.kakaoCallerUid !== caller.uid) Object.assign(rp, { kakaoCallerUid: caller.uid, kakaoCallerName: caller.name || '' });
      tx.update(readingRef, rp);
    }

    if (m && !reopened) {
      tx.update(memberRef, {
        ...(free ? { freeUsed: true } : { credits: FieldValue.increment(-charge) }),
        consultCount: FieldValue.increment(1),
        lastConsultAt: now,
      });
    }

    if (!reopened) {
      tx.set(consultRef, {
        uid, customerId, readingId: readingRef ? readingId : '', readingCode: (r && r.code) || '',
        readerId: reader ? reader.id : '', readerName: reader ? reader.name : '',
        free, charge, src: src || '',
        callerUid: caller ? caller.uid : '', callerName: caller ? caller.name || '' : '',
        createdAt: now,
      });
    }

    // 돌아가며 배정: 새로 배정했을 때만 순서를 넘긴다
    if (caller && !keep) {
      tx.update(fs.collection('users').doc(caller.uid), {
        kakaoLastAssignedAt: now,
        kakaoAssignCount: FieldValue.increment(1),
      });
    }

    return {
      link, free, charge, reopened,
      credits: m ? (m.credits || 0) - charge : null,
    };
  });
}
