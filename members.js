// 별빛타로 사이트 회원·상담 (index.html 이 불러온다)
//   - TarotReaders 목록 그리기 (readers/readers.js)
//   - 카톡 상담 안내 창: 첫 상담 1회 무료 · 가입하면 10,000 크레딧 · 상담 1회 2,000 크레딧
//   - 가입/로그인: 이메일+비밀번호 (Firebase Auth) 또는 카카오·네이버 간편가입 (api/auth.js)
//     가입 정보(이름·전화번호·주소·이메일)는 api/member.js 가 members/{uid} 에 저장하고 크레딧을 준다
//   - 위쪽 방문 수 (api/visits.js)
import { READERS } from './readers/readers.js';

const CREDIT = 2000, SIGNUP = 10000;
const PHOTO_EXTS = ['webp', 'png', 'jpg', 'jpeg'];
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const won = (n) => Number(n || 0).toLocaleString('ko-KR');
const SRC = (() => { try { return sessionStorage.getItem('bt_src') || ''; } catch { return ''; } })();

// 비회원 기기 키 (같은 기기의 상담을 한 고객으로 묶고, 무료 1회를 기기당으로 센다)
const guestKey = (() => {
  try {
    let k = localStorage.getItem('bt_guest');
    if (!k) {
      const b = new Uint8Array(12); crypto.getRandomValues(b);
      k = Array.from(b, x => 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]).join('');
      localStorage.setItem('bt_guest', k);
    }
    return k;
  } catch { return ''; }
})();
const freeUsedHere = () => { try { return localStorage.getItem('bt_free_used') === '1'; } catch { return false; } };
const markFreeUsed = () => { try { localStorage.setItem('bt_free_used', '1'); } catch {} };

const S = { auth: null, fa: null, user: null, member: null, providers: { kakao: false, naver: false }, ready: false };

/* ═══════ 공통 UI ═══════ */
function toast(msg) {
  const t = $('#bt-toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800);
}
function modal(html) {
  $('#bt-modal-root').innerHTML = `<div class="bt-modal" data-bt-close><div class="bt-box" role="dialog" aria-modal="true">
    <button class="bt-x" data-bt-close aria-label="닫기">×</button>${html}</div></div>`;
  document.body.style.overflow = 'hidden';
}
function closeModal() { $('#bt-modal-root').innerHTML = ''; document.body.style.overflow = ''; }
document.addEventListener('click', e => {
  if (e.target.matches('[data-bt-close]')) closeModal();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

const kakaoSvg = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M10 2C5.58 2 2 4.91 2 8.5c0 2.3 1.4 4.32 3.5 5.5L4.5 18l4.2-2.8c.42.06.86.1 1.3.1 4.42 0 8-2.91 8-6.5S14.42 2 10 2z" fill="#191919"/></svg>';

/* ═══════ 사진 (01.jpg 가 없으면 .png → .webp → .jpeg, 다 없으면 이름 글자) ═══════ */
function photoHTML(r) {
  return `<img src="readers/${r.photo}.${PHOTO_EXTS[0]}" alt="${esc(r.name)} 리더" loading="lazy" data-photo="${r.photo}" data-ext="0">
    <div class="r-ph">${esc((r.hanja || r.name)[0])}</div>`;
}
document.addEventListener('error', e => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.dataset.photo) return;
  const next = +img.dataset.ext + 1;
  if (next < PHOTO_EXTS.length) { img.dataset.ext = next; img.src = `readers/${img.dataset.photo}.${PHOTO_EXTS[next]}`; }
  else img.remove();
}, true);

/* ═══════ TarotReaders 목록 ═══════ */
function renderReaders() {
  $('#readers-grid').innerHTML = READERS.map((r, i) => `
    <article class="reader">
      <div class="r-photo">${photoHTML(r)}
        <span class="r-num">No.${String(i + 1).padStart(2, '0')}</span>
        <div class="r-namebox">
          <div class="r-name">${esc(r.name)}${r.hanja ? `<span>${esc(r.hanja)}</span>` : ''}</div>
          <div class="r-line">${esc(r.tagline)}</div>
        </div>
      </div>
      <div class="r-body">
        <div class="r-tags">${r.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>
        <p class="r-intro">${esc(r.intro)}</p>
        <div class="r-style">상담 스타일 · ${esc(r.style)}</div>
        <button class="kakao-btn r-btn" data-reader="${esc(r.id)}">${kakaoSvg} 카톡 상담 신청</button>
      </div>
    </article>`).join('');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-reader]');
  if (b) openConsult({ readerId: b.dataset.reader });
});

/* ═══════ 카톡 상담 안내 창 ═══════ */
let consultCtx = null;

function openConsult(opts = {}) {
  consultCtx = opts;
  // 리딩 코드는 누른 순간(사용자 동작 안에서) 복사해 둔다 — 채팅창에 붙여넣기만 하면 된다
  if (opts.readingCode) { try { navigator.clipboard.writeText(opts.readingCode).catch(() => {}); } catch {} }
  renderConsult();
}

function renderConsult(msg = '') {
  const o = consultCtx || {};
  const r = READERS.find(x => x.id === o.readerId);
  const m = S.member;
  const loggedIn = !!S.user;
  const readerRow = r ? `<div class="bt-reader">
      <span class="av">${esc((r.hanja || r.name)[0])}<img src="readers/${r.photo}.${PHOTO_EXTS[0]}" alt="" data-photo="${r.photo}" data-ext="0"></span>
      <span><b style="color:var(--gold2)">${esc(r.name)}</b> 리더 · ${r.tags.map(esc).join('·')}</span></div>` : '';
  const code = o.readingCode ? `<div class="bt-code">나의 리딩 코드 <span class="code">${esc(o.readingCode)}</span><br>
      <span style="color:rgba(232,223,200,.6)">복사해 두었어요. 카톡 채팅창에 붙여넣어 보내주세요.</span></div>` : '';
  const price = `<div class="bt-price">
      🎁 <b>첫 상담 1회는 무료</b>예요.<br>
      💎 가입하면 <b>${won(SIGNUP)} 크레딧</b>을 드려요 — 여러 번 상담할 수 있어요.<br>
      💬 카톡 상담 <b>1회에 ${won(CREDIT)} 크레딧</b>이 차감돼요. (${won(SIGNUP)} 크레딧 = 상담 ${SIGNUP / CREDIT}회)</div>`;

  let body = '';
  if (!loggedIn) {
    if (!freeUsedHere()) {
      body = `<div class="bt-free"><div class="big">첫 상담 1회 무료</div><div class="sm">전화번호 입력 없이 카톡으로 바로 연결돼요</div></div>
        ${price}
        <div class="bt-actions">
          <button class="kakao-btn" data-bt="go">${kakaoSvg} 카톡으로 무료 상담 시작</button>
          <button class="bt-sec solid" data-bt="signup">가입하고 ${won(SIGNUP)} 크레딧 받기</button>
          <button class="bt-link" data-bt="login">이미 회원이에요 · 로그인</button>
        </div>`;
    } else {
      body = `<div class="bt-free"><div class="big">무료 상담을 이미 사용하셨어요</div>
          <div class="sm">가입하면 ${won(SIGNUP)} 크레딧으로 ${SIGNUP / CREDIT}번 더 상담할 수 있어요</div></div>
        ${price}
        <div class="bt-actions">
          <button class="bt-sec solid" data-bt="signup">가입하고 ${won(SIGNUP)} 크레딧 받기</button>
          <button class="bt-link" data-bt="login">이미 회원이에요 · 로그인</button>
        </div>`;
    }
  } else if (!m || !m.creditGranted) {
    body = `<div class="bt-free"><div class="big">가입 정보만 마저 채워주세요</div>
        <div class="sm">이름·전화번호·주소를 채우면 ${won(SIGNUP)} 크레딧이 들어와요</div></div>
      <div class="bt-actions"><button class="bt-sec solid" data-bt="profile">정보 채우고 크레딧 받기</button></div>`;
  } else {
    const wallet = `<div class="bt-wallet"><span>${esc(m.name)}님 보유 크레딧</span><b>💎 ${won(m.credits)}</b></div>`;
    if (!m.freeUsed) {
      body = `${wallet}<div class="bt-free"><div class="big">첫 상담 1회 무료</div><div class="sm">이번 상담은 크레딧이 차감되지 않아요</div></div>
        ${price}<div class="bt-actions"><button class="kakao-btn" data-bt="go">${kakaoSvg} 카톡으로 무료 상담 시작</button></div>`;
    } else if (m.credits >= CREDIT) {
      body = `${wallet}${price}
        <div class="bt-actions"><button class="kakao-btn" data-bt="go">${kakaoSvg} 카톡 상담 시작 · ${won(CREDIT)} 크레딧</button></div>
        <div class="bt-note">상담 후 남는 크레딧 ${won(m.credits - CREDIT)} · 6시간 안에 같은 채팅을 다시 열면 차감되지 않아요</div>`;
    } else {
      body = `${wallet}<div class="bt-free"><div class="big">크레딧이 부족해요</div>
          <div class="sm">상담 1회에 ${won(CREDIT)} 크레딧이 필요해요. 충전은 별빛타로에 문의해 주세요</div></div>`;
    }
  }
  modal(`<div class="bt-h">💬 카카오톡 1:1 상담</div>
    <div class="bt-s">별빛타로 리더와 카톡으로 바로 이야기해요</div>
    ${readerRow}${code}${body}
    <div class="bt-ok" id="bt-consult-ok">${msg}</div>
    <div class="bt-note">연결되면 담당 리더가 카톡으로 인사드리고 상담을 안내해 드려요.</div>`);
}

async function startConsult(btn) {
  const o = consultCtx || {};
  btn.disabled = true;
  btn.innerHTML = '카톡 여는 중…';
  // 팝업 차단을 피하려고 누른 순간 창을 먼저 연다 (막히면 지금 창에서 이동)
  let win = null;
  try { win = window.open('', '_blank'); } catch {}
  const go = (link) => { if (win && !win.closed) win.location.href = link; else location.href = link; };
  try {
    const readingId = o.readingId ? await o.readingId() : '';
    const headers = { 'Content-Type': 'application/json' };
    if (S.user) headers.Authorization = 'Bearer ' + await S.user.getIdToken();
    const resp = await fetch('/api/consult', {
      method: 'POST', headers,
      body: JSON.stringify({ readingId: readingId || '', readerId: o.readerId || '', guestKey, src: SRC }),
    });
    const out = await resp.json().catch(() => ({}));
    if (out.error) {
      if (win) win.close();
      if (out.error === 'free_used') { markFreeUsed(); renderConsult(); return; }
      if (out.error === 'profile') { openProfile(); return; }
      if (out.error === 'credits' && S.member) { S.member.credits = out.credits || 0; S.member.freeUsed = true; renderConsult(); paintAccount(); return; }
      throw new Error(out.error);
    }
    if (!S.user) markFreeUsed();
    if (S.member && !out.reopened && !out.fallback) {
      if (out.free) S.member.freeUsed = true;
      if (typeof out.credits === 'number') S.member.credits = out.credits;
      paintAccount();
    }
    go(out.link);
    const left = S.member ? ` · 남은 크레딧 ${won(S.member.credits)}` : '';
    renderConsult(`카톡을 열었어요 ✓${out.free ? ' (무료 상담)' : out.charge ? ` (${won(out.charge)} 크레딧 사용)` : ''}${left}<br>카톡이 안 열리면 아래 버튼을 한 번 더 눌러주세요.`);
  } catch (e) {
    console.warn('상담 연결 실패:', e.message);
    if (win) win.close();
    btn.disabled = false;
    btn.innerHTML = '다시 시도하기';
    toast('연결하지 못했어요. 잠시 뒤 다시 눌러주세요.');
  }
}

document.addEventListener('click', e => {
  const b = e.target.closest('[data-bt]');
  if (!b) return;
  const a = b.dataset.bt;
  if (a === 'go') startConsult(b);
  if (a === 'signup') openAuth('signup');
  if (a === 'login') openAuth('login');
  if (a === 'profile') openProfile();
  if (a === 'logout') S.fa.signOut(S.auth).then(() => { closeModal(); toast('로그아웃했어요'); });
  if (a === 'back-consult') renderConsult();
  if (a === 'reset-pw') resetPassword();
  if (a === 'addr-search') openPostcode();
  if (a === 'toggle-detail') document.getElementById(b.dataset.target).classList.toggle('open');
  if (a === 'social') rememberReturn();
});

/* ═══════ 가입 / 로그인 ═══════ */
const PRIVACY = `<strong>운영:</strong> 별빛타로<br>
  <strong>수집 항목:</strong> 이름, 전화번호, 주소, 이메일, (간편가입 시) 카카오·네이버 회원 번호<br>
  <strong>이용 목적:</strong> 회원 관리, 크레딧 지급·차감, 카톡 상담 연결과 안내<br>
  <strong>보유 기간:</strong> 탈퇴 시까지 (탈퇴하시면 지체 없이 파기)<br>
  <strong>처리 위탁:</strong> 데이터 보관(Google Firebase)<br>
  동의하지 않으실 수 있으나, 이 경우 가입하실 수 없어요. 첫 1회 무료 상담은 가입 없이 이용하실 수 있어요.`;

function socialButtons() {
  const p = S.providers;
  if (!p.kakao && !p.naver) return '';
  return `<div class="bt-social">
      ${p.kakao ? `<a class="k" href="/api/auth/kakao" data-bt="social">${kakaoSvg} 카카오로 3초 가입</a>` : ''}
      ${p.naver ? `<a class="n" href="/api/auth/naver" data-bt="social"><b>N</b> 네이버로 가입</a>` : ''}
    </div><div class="bt-or">또는 이메일로</div>`;
}
// 간편가입으로 다른 페이지를 다녀온 뒤 보던 화면(상담 창)으로 돌아오기
function rememberReturn() {
  try { sessionStorage.setItem('bt_after_login', JSON.stringify({ readerId: (consultCtx || {}).readerId || '', consult: !!consultCtx })); } catch {}
}

function openAuth(tab = 'signup') {
  const sign = tab === 'signup';
  modal(`<div class="bt-h">${sign ? `가입하고 💎 ${won(SIGNUP)} 크레딧 받기` : '로그인'}</div>
    <div class="bt-s">${sign ? `카톡 상담 1회에 ${won(CREDIT)} 크레딧 — 가입하면 ${SIGNUP / CREDIT}번 상담할 수 있어요` : '가입한 방법으로 로그인해 주세요'}</div>
    <div class="bt-tabs"><button class="${sign ? 'on' : ''}" data-tab="signup">가입하기</button><button class="${sign ? '' : 'on'}" data-tab="login">로그인</button></div>
    ${socialButtons()}
    ${sign ? `<form id="bt-signup" autocomplete="on">
        ${profileFields({})}
        <div class="bt-f"><label>이메일 (로그인 아이디)</label><input name="email" type="email" autocomplete="email" required placeholder="you@example.com"></div>
        <div class="bt-f"><label>비밀번호 (6자 이상)</label><input name="pw" type="password" autocomplete="new-password" minlength="6" required></div>
        ${consentFields()}
        <div class="bt-err" id="bt-err"></div>
        <div class="bt-actions"><button class="bt-sec solid" type="submit">가입하고 ${won(SIGNUP)} 크레딧 받기</button></div>
      </form>`
    : `<form id="bt-login">
        <div class="bt-f"><label>이메일</label><input name="email" type="email" autocomplete="email" required></div>
        <div class="bt-f"><label>비밀번호</label><input name="pw" type="password" autocomplete="current-password" required></div>
        <div class="bt-err" id="bt-err"></div>
        <div class="bt-actions"><button class="bt-sec solid" type="submit">로그인</button>
          <button class="bt-link" type="button" data-bt="reset-pw">비밀번호를 잊었어요</button></div>
      </form>`}
    ${consultCtx ? '<div class="bt-actions" style="margin-top:8px"><button class="bt-link" data-bt="back-consult">← 상담 안내로 돌아가기</button></div>' : ''}`);
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]');
  if (t) openAuth(t.dataset.tab);
});

function profileFields(m) {
  return `<div class="bt-f"><label>이름</label><input name="name" maxlength="20" autocomplete="name" required value="${esc(m.name || '')}"></div>
    <div class="bt-f"><label>전화번호</label><input name="phone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="010-0000-0000" required value="${esc(m.phone || '')}"></div>
    <div class="bt-f"><label>주소</label>
      <div class="bt-addr"><input name="addr1" id="bt-addr1" autocomplete="street-address" placeholder="도로명 주소" required value="${esc(m.address || '')}">
        <button type="button" data-bt="addr-search">주소 검색</button></div></div>
    <div id="bt-postcode"></div>
    <div class="bt-f"><input name="addr2" id="bt-addr2" placeholder="상세 주소 (동·호수)" autocomplete="address-line2"></div>`;
}
function consentFields() {
  return `<label class="bt-check"><input type="checkbox" name="agree" required>
      <span><b>[필수]</b> 개인정보 수집·이용에 동의합니다. <button type="button" class="bt-link" data-bt="toggle-detail" data-target="bt-privacy">내용 보기</button></span></label>
    <div class="bt-detail" id="bt-privacy">${PRIVACY}</div>
    <label class="bt-check"><input type="checkbox" name="mkt"><span><b>[선택]</b> 모임·세미나·이벤트 소식을 카카오톡·문자로 받겠습니다.</span></label>`;
}

// 다음(카카오) 우편번호 검색 — 상담 창 안에 펼친다
function openPostcode() {
  const box = document.getElementById('bt-postcode');
  const run = () => {
    box.style.display = 'block';
    new window.daum.Postcode({
      oncomplete: (d) => {
        document.getElementById('bt-addr1').value = d.roadAddress || d.jibunAddress || d.address;
        box.style.display = 'none';
        document.getElementById('bt-addr2').focus();
      },
      width: '100%', height: '100%',
    }).embed(box);
  };
  if (window.daum && window.daum.Postcode) return run();
  const sc = document.createElement('script');
  sc.src = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
  sc.onload = run;
  sc.onerror = () => toast('주소 검색을 불러오지 못했어요. 직접 입력해 주세요.');
  document.head.appendChild(sc);
}

const readProfile = (f) => ({
  name: f.name.value.trim(),
  phone: f.phone.value.trim(),
  address: [f.addr1.value.trim(), f.addr2 ? f.addr2.value.trim() : ''].filter(Boolean).join(' '),
  marketingConsent: !!(f.mkt && f.mkt.checked),
});
function checkProfile(p) {
  if (!p.name) return '이름을 입력해주세요.';
  if (!/^01\d{8,9}$/.test(p.phone.replace(/\D/g, ''))) return '전화번호를 확인해주세요. (예: 010-1234-5678)';
  if (p.address.length < 4) return '주소를 입력해주세요.';
  return '';
}

async function saveProfile(p) {
  const resp = await fetch('/api/member', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await S.user.getIdToken() },
    body: JSON.stringify({ ...p, freeUsed: freeUsedHere(), src: SRC }),
  });
  const out = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(out.error || '저장하지 못했어요.');
  S.member = out.member;
  paintAccount();
  return out;
}

const AUTH_ERR = {
  'auth/email-already-in-use': '이미 가입된 이메일이에요. 로그인해 주세요.',
  'auth/invalid-email': '이메일 주소를 확인해주세요.',
  'auth/weak-password': '비밀번호는 6자 이상으로 해주세요.',
  'auth/invalid-credential': '이메일 또는 비밀번호가 맞지 않아요.',
  'auth/wrong-password': '이메일 또는 비밀번호가 맞지 않아요.',
  'auth/user-not-found': '가입되지 않은 이메일이에요.',
  'auth/too-many-requests': '시도가 많아요. 잠시 뒤 다시 해주세요.',
  'auth/operation-not-allowed': '이메일 가입이 아직 준비 중이에요. 잠시 뒤 다시 시도해주세요.',
  'auth/network-request-failed': '인터넷 연결을 확인해주세요.',
};

document.addEventListener('submit', async e => {
  const f = e.target;
  if (!['bt-signup', 'bt-login', 'bt-profile'].includes(f.id)) return;
  e.preventDefault();
  const err = $('#bt-err');
  const btn = f.querySelector('[type=submit]');
  err.textContent = '';
  if (!S.auth) { err.textContent = '잠시 뒤 다시 시도해주세요.'; return; }
  try {
    if (f.id === 'bt-login') {
      btn.disabled = true;
      await S.fa.signInWithEmailAndPassword(S.auth, f.email.value.trim(), f.pw.value);
      await loadMember();
      afterLogin('로그인했어요');
      return;
    }
    const p = readProfile(f);
    const bad = checkProfile(p);
    if (bad) { err.textContent = bad; return; }
    if (!f.agree.checked) { err.textContent = '개인정보 수집·이용에 동의해주세요.'; return; }
    btn.disabled = true;
    btn.textContent = '저장하는 중…';
    if (f.id === 'bt-signup') {
      await S.fa.createUserWithEmailAndPassword(S.auth, f.email.value.trim(), f.pw.value);
    }
    const out = await saveProfile(p);
    afterLogin(out.granted ? `가입 완료! 💎 ${won(SIGNUP)} 크레딧이 들어왔어요` : '정보를 저장했어요');
  } catch (x) {
    err.textContent = AUTH_ERR[x.code] || x.message || '다시 시도해주세요.';
    btn.disabled = false;
    btn.textContent = f.id === 'bt-login' ? '로그인' : f.id === 'bt-signup' ? `가입하고 ${won(SIGNUP)} 크레딧 받기` : '저장하기';
  }
});

function afterLogin(msg) {
  toast(msg);
  if (consultCtx) renderConsult();
  else closeModal();
}

async function resetPassword() {
  const email = (document.querySelector('#bt-login [name=email]') || {}).value || '';
  if (!email.trim()) { $('#bt-err').textContent = '이메일을 먼저 입력해주세요.'; return; }
  try {
    await S.fa.sendPasswordResetEmail(S.auth, email.trim());
    $('#bt-err').textContent = '';
    toast('비밀번호 재설정 메일을 보냈어요');
  } catch (x) { $('#bt-err').textContent = AUTH_ERR[x.code] || x.message; }
}

// 간편가입 뒤 빠진 정보 채우기 · 내 정보 고치기
function openProfile() {
  const m = S.member || {};
  const first = !m.creditGranted;
  modal(`<div class="bt-h">${first ? `정보 채우고 💎 ${won(SIGNUP)} 크레딧 받기` : '내 정보'}</div>
    <div class="bt-s">${first ? '상담 연결과 크레딧 지급에 필요한 기본 정보예요' : '바뀐 정보를 고쳐 주세요'}</div>
    <form id="bt-profile">
      ${profileFields(m)}
      ${m.email ? `<div class="bt-f"><label>이메일</label><input value="${esc(m.email)}" disabled></div>` : ''}
      ${first ? consentFields() : '<input type="checkbox" name="agree" checked hidden>'}
      <div class="bt-err" id="bt-err"></div>
      <div class="bt-actions"><button class="bt-sec solid" type="submit">${first ? `저장하고 ${won(SIGNUP)} 크레딧 받기` : '저장하기'}</button></div>
    </form>`);
}

/* ═══════ 별 도장 선물 (daily.js 가 부른다) ═══════
   돌려주는 값: { given, lastDay } 받음 · { lastDay } 이미 쓴 도장 정리 · null 로그인·가입이 먼저이거나 실패 */
async function claimStamps(days) {
  consultCtx = null;
  if (!S.user) { openAuth('signup'); toast('가입하거나 로그인하면 선물을 받을 수 있어요'); return null; }
  if (!S.member || !S.member.creditGranted) { openProfile(); return null; }
  try {
    const resp = await fetch('/api/member', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await S.user.getIdToken() },
      body: JSON.stringify({ action: 'stamps', days }),
    });
    const out = await resp.json().catch(() => ({}));
    if (out.error === 'profile') { openProfile(); return null; }
    if (out.error === 'stamps') { toast('이미 선물로 바꾼 도장이 있어 다시 맞췄어요'); return { lastDay: out.lastDay }; }
    if (!resp.ok) throw new Error(out.error);
    S.member.credits = out.credits;
    paintAccount();
    toast(`🎁 ${won(out.given)} 크레딧을 받았어요!`);
    return out;
  } catch (e) {
    console.warn('도장 선물 실패:', e.message);
    toast('선물을 받지 못했어요. 잠시 뒤 다시 눌러주세요.');
    return null;
  }
}

/* ═══════ 위쪽 계정 버튼 ═══════ */
function paintAccount() {
  const b = $('#tb-account');
  if (!S.user) b.textContent = '로그인 · 가입';
  else if (S.member && S.member.creditGranted) b.textContent = `💎 ${won(S.member.credits)}`;
  else b.textContent = '내 정보';
}
function openAccount() {
  if (!S.user) { consultCtx = null; openAuth('signup'); return; }
  const m = S.member;
  if (!m || !m.creditGranted) { openProfile(); return; }
  consultCtx = null;
  modal(`<div class="bt-h">${esc(m.name)}님</div>
    <div class="bt-s">${esc(m.email || '')}</div>
    <div class="bt-wallet"><span>보유 크레딧</span><b>💎 ${won(m.credits)}</b></div>
    <div class="bt-price">카톡 상담 1회에 <b>${won(CREDIT)} 크레딧</b>이 차감돼요.${m.freeUsed ? '' : '<br>🎁 아직 <b>첫 상담 1회 무료</b>가 남아 있어요.'}<br>지금까지 상담 ${m.consultCount || 0}회</div>
    <div class="bt-actions">
      <button class="kakao-btn" onclick="BT.close();navTo('readers')">${kakaoSvg} 리더 고르고 상담하기</button>
      <button class="bt-sec" data-bt="profile">내 정보 고치기</button>
      <button class="bt-link" data-bt="logout">로그아웃</button>
    </div>`);
}

/* ═══════ 로그인 상태 ═══════ */
async function loadMember() {
  if (!S.user) { S.member = null; paintAccount(); return; }
  try {
    const resp = await fetch('/api/member', { headers: { Authorization: 'Bearer ' + await S.user.getIdToken() } });
    const out = await resp.json();
    // 가입 직후 저장(POST)이 먼저 끝났으면 그 결과를 지우지 않는다
    if (out.member || !S.member || !S.user) S.member = out.member || null;
    if (out.providers) S.providers = out.providers;
  } catch (e) { console.warn('회원 정보를 못 불러왔어요:', e.message); }
  paintAccount();
}

async function initAuth() {
  fetch('/api/member').then(r => r.json()).then(o => { if (o.providers) S.providers = o.providers; }).catch(() => {});
  const fb = window.fbReady ? await window.fbReady : null;
  if (!fb || !fb.app) return;
  const fa = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js');
  S.fa = fa;
  S.auth = fa.getAuth(fb.app);

  // 카카오·네이버 간편가입에서 돌아온 경우: 서버가 쿠키에 담아 둔 토큰으로 로그인
  const q = new URLSearchParams(location.search);
  const login = q.get('login');
  if (login) {
    q.delete('login');
    history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash);
    if (login === 'social') {
      try {
        const r = await fetch('/api/member?claim=1');
        if (r.ok) await fa.signInWithCustomToken(S.auth, (await r.json()).token);
      } catch (e) { toast('로그인하지 못했어요. 다시 시도해주세요.'); }
    } else if (login === 'fail') toast('로그인하지 못했어요. 다시 시도해주세요.');
    else if (login === 'off') toast('간편가입은 준비 중이에요. 이메일로 가입해 주세요.');
  }

  let first = true;
  fa.onAuthStateChanged(S.auth, async (u) => {
    S.user = u;
    await loadMember();
    if (first) {
      first = false;
      // 로그인 확인 전에 띄운 상담 창은 회원 화면(크레딧)으로 다시 그린다
      if (u && consultCtx && $('#bt-consult-ok')) renderConsult();
      let back = null;
      try { back = JSON.parse(sessionStorage.getItem('bt_after_login') || 'null'); sessionStorage.removeItem('bt_after_login'); } catch {}
      if (u && login === 'social') {
        if (back && back.consult) consultCtx = { readerId: back.readerId };
        if (!S.member || !S.member.creditGranted) openProfile();
        else afterLogin('로그인했어요');
      }
    }
  });
}

/* ═══════ 방문 수 ═══════ */
async function loadVisits() {
  try {
    const r = await fetch('/api/visits');
    if (!r.ok) return;
    const v = await r.json();
    $('.visit-bar').style.visibility = 'visible';
    countUp($('#v-today'), v.today);
    countUp($('#v-total'), v.total);
  } catch {}
}
function countUp(el, to) {
  const from = 0, t0 = performance.now(), dur = 1200;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    el.textContent = won(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ═══════ 시작 ═══════ */
window.BT = { claimStamps, openConsult, openAccount, openAuth, close: closeModal };
renderReaders();
loadVisits();
setInterval(loadVisits, 60000);
initAuth();
// /go/kakao, ?view=consult 로 들어오면 카톡 상담 신청 창을 바로 띄운다 (인스타 프로필 링크용)
if (new URLSearchParams(location.search).get('view') === 'consult') {
  window.showSection('section-readers');
  openConsult({});
}
// /readers, /#readers, ?view=readers 로 들어오면 TarotReaders 부터
if (location.hash === '#readers' || new URLSearchParams(location.search).get('view') === 'readers') {
  window.showSection('section-readers');
}
