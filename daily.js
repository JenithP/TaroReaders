// 오늘의 행운 카드 (index.html 이 불러온다)
//   - 하루 한 장, 한국 시간 자정에 새로 열린다. 뽑은 결과는 이 기기(localStorage)에만 남고 서버로 보내지 않는다
//   - 별 도장: 뽑은 날마다 1개. 하루 빠져도 사라지지 않는다. 7개를 모으면 회원에게 상담 크레딧 2,000 (lib/stamps.js)
//   - 메이저 카드 22장만 쓴다. 풀이·색·아이템은 아래 목록에서 고치면 된다 (AI 비용 없음)
//   - 카드 그림·이름은 index.html 의 ALL_CARDS 앞 22장(번호 0~21 순서)을 쓴다
(() => {
  // [한 줄 운세, 오늘의 작은 행동]
  const LUCK = [
    ['가볍게 시작한 일이 뜻밖의 재미를 데려와요.', '안 가본 길로 한 번 걸어보세요.'],
    ['생각만 하던 일을 해낼 힘이 이미 손안에 있어요.', '미뤄둔 일 하나를 10분만 시작해보세요.'],
    ['첫 느낌이 잘 맞는 날이에요. 마음의 소리를 믿어보세요.', '문득 떠오른 생각을 메모해두세요.'],
    ['주변에 따뜻한 기운이 넘쳐요. 나를 돌볼수록 운이 자라요.', '맛있는 한 끼를 나에게 선물하세요.'],
    ['차근차근 정리하면 일이 술술 풀려요.', '책상이나 가방을 한 번 정리해보세요.'],
    ['좋은 조언이 가까이에 있어요. 귀 기울이면 길이 보여요.', '믿는 사람에게 고민 하나를 물어보세요.'],
    ['마음이 통하는 순간이 찾아와요. 표현할수록 가까워져요.', '고마운 사람에게 먼저 연락해보세요.'],
    ['밀고 나가면 되는 날이에요. 속도가 붙기 시작했어요.', '오늘 꼭 할 일 하나를 정하고 끝내보세요.'],
    ['부드러운 말 한마디가 큰 힘을 발휘해요.', '나에게도 "잘하고 있어"라고 말해주세요.'],
    ['조용한 시간 속에서 답이 떠올라요.', '휴대폰을 내려놓고 5분만 쉬어보세요.'],
    ['흐름이 내 쪽으로 돌아오고 있어요. 작은 기회를 잡아보세요.', '평소라면 지나칠 제안에 "좋아요"라고 답해보세요.'],
    ['공들인 만큼 돌아오는 날이에요. 균형을 잡으면 마음도 편해져요.', '미뤄둔 답장이나 약속을 챙겨보세요.'],
    ['잠깐 멈추면 새로운 게 보여요. 서두르지 않아도 괜찮아요.', '늘 앉던 자리 말고 다른 자리에 앉아보세요.'],
    ['하나를 정리하면 더 좋은 것이 들어올 자리가 생겨요.', '안 쓰는 물건 하나를 비워보세요.'],
    ['딱 알맞은 균형이 찾아와요. 무리하지 않는 게 행운이에요.', '따뜻한 물 한 잔을 천천히 마셔보세요.'],
    ['나를 붙잡던 습관에서 한 걸음 가벼워지는 날이에요.', '습관처럼 하던 일 하나를 오늘만 쉬어보세요.'],
    ['예상 밖의 일이 오히려 시원한 해결이 돼요.', '계획이 바뀌어도 한 번 웃고 넘겨보세요.'],
    ['바라던 일에 별빛이 닿아요. 희망을 품어도 좋은 날이에요.', '이루고 싶은 소원 하나를 적어보세요.'],
    ['감성이 반짝이는 날이에요. 상상이 좋은 힌트가 돼요.', '좋아하는 노래를 한 곡 끝까지 들어보세요.'],
    ['환한 기운이 가득해요. 웃는 만큼 좋은 일이 모여요.', '햇볕을 쬐며 잠깐 걸어보세요.'],
    ['기다리던 소식이나 다시 시작할 기회가 다가와요.', '예전에 좋아하던 일을 다시 꺼내보세요.'],
    ['애써온 일이 보기 좋게 마무리돼요.', '여기까지 온 나를 마음껏 칭찬해주세요.'],
  ];
  const COLORS = [
    ['별빛 골드', '#e8c66a'], ['라벤더', '#b59ae6'], ['로즈 핑크', '#f08fb0'], ['하늘색', '#8cc8f2'],
    ['민트', '#8fe0c4'], ['코랄', '#ff8f7a'], ['크림 화이트', '#fbf3df'], ['네이비', '#2c4a8c'],
    ['레몬 옐로', '#ffe66b'], ['와인', '#9a2f4f'], ['숲 초록', '#3f8f63'], ['오렌지', '#ffa347'],
    ['은색', '#c9d0dc'], ['바이올렛', '#7d4fd0'], ['베이지', '#dcc3a1'], ['빨강', '#e2483d'],
  ];
  const ITEMS = [
    ['☕', '따뜻한 커피'], ['🍫', '초콜릿'], ['🧣', '머플러'], ['💍', '반지'], ['🔑', '열쇠고리'],
    ['🖊️', '볼펜'], ['📒', '작은 수첩'], ['🕯️', '향초'], ['🌷', '꽃 한 송이'], ['🍊', '귤'],
    ['🎧', '이어폰'], ['🧴', '핸드크림'], ['🪞', '손거울'], ['⌚', '손목시계'], ['🧦', '포근한 양말'],
    ['🍵', '허브티'], ['💌', '손편지'], ['🪙', '동전'], ['📚', '책 한 권'], ['👜', '에코백'],
    ['🍬', '사탕'], ['💄', '립밤'], ['🧤', '장갑'], ['🖼️', '사진 한 장'],
  ];

  const KEY = 'bt_daily';
  const $ = id => document.getElementById(id);
  const rand = n => { const b = new Uint32Array(1); crypto.getRandomValues(b); return b[0] % n; };
  const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  let memory = null; // localStorage 가 막힌 브라우저에서도 창을 닫기 전까지는 기억한다
  const load = () => {
    try { memory = JSON.parse(localStorage.getItem(KEY)) || memory; } catch (e) {}
    return memory && LUCK[memory.card] && COLORS[memory.color] && ITEMS[memory.item] ? memory : null;
  };
  // 어제와 같은 카드·색·아이템은 나오지 않게 한다
  const other = (n, prev) => { let v; do { v = rand(n); } while (v === prev); return v; };
  function draw() {
    const p = load() || {};
    memory = { day: today(), card: other(LUCK.length, p.card), color: other(COLORS.length, p.color), item: other(ITEMS.length, p.item) };
    try { localStorage.setItem(KEY, JSON.stringify(memory)); } catch (e) {}
    return memory;
  }

  /* ── 별 도장: { days: [뽑은 날짜…], last: 선물로 쓴 마지막 날짜 } ── */
  const SKEY = 'bt_stamps', GOAL = 7;
  let stampMem = { days: [], last: '' };
  function stamps() {
    try {
      const s = JSON.parse(localStorage.getItem(SKEY));
      if (s && Array.isArray(s.days)) stampMem = { days: s.days, last: s.last || '' };
    } catch (e) {}
    return stampMem;
  }
  function saveStamps(days, last) {
    stampMem = { days: [...new Set(days)].filter(d => d > last).sort(), last };
    try { localStorage.setItem(SKEY, JSON.stringify(stampMem)); } catch (e) {}
  }
  function stampHTML(fresh) {
    const n = Math.min(stamps().days.length, GOAL);
    return `<div class="stamps" role="group" aria-label="별 도장 ${GOAL}개 중 ${n}개">
      <div class="st-head"><b>⭐ 별 도장</b><span>${n} / ${GOAL}</span></div>
      <div class="st-row" aria-hidden="true">${Array.from({ length: GOAL }, (_, i) =>
        `<i class="${i < n ? 'on' : ''}${fresh && i === n - 1 ? ' new' : ''}">${i < n ? '★' : i === GOAL - 1 ? '🎁' : i + 1}</i>`).join('')}</div>
      ${n >= GOAL ? '<button type="button" class="st-gift" data-stamp-gift>🎁 상담 크레딧 2,000 받기</button>'
        : `<div class="st-note">${GOAL - n}개 더 모으면 <b>카톡 상담 1회분</b>(2,000 크레딧)을 드려요</div>`}
    </div>`;
  }

  let shownDay = '', busy = false;
  function renderPick() {
    $('daily-body').innerHTML = `
      <div class="daily-sub">마음을 가라앉히고 끌리는 카드 한 장을 골라주세요</div>
      <div class="daily-fan">${[0, 1, 2, 3, 4].map(i => `<button type="button" class="daily-back" data-daily-pick style="--i:${i - 2}" aria-label="${i + 1}번째 카드 뽑기"><span class="card-back-design">✦</span></button>`).join('')}</div>${stampHTML(false)}`;
  }
  function renderResult(d, fresh) {
    const st = stamps();
    const stamped = !st.days.includes(d.day) && d.day > st.last;
    if (stamped) saveStamps([...st.days, d.day], st.last);
    const c = ALL_CARDS[d.card], [msg, act] = LUCK[d.card], [cn, hex] = COLORS[d.color], [em, it] = ITEMS[d.item];
    $('daily-body').innerHTML = `
      <div class="daily-result${fresh ? ' fresh' : ''}" tabindex="-1">
        <img class="daily-img" src="${c.file}" alt="${c.name} 카드">
        <div class="daily-name">${c.name}</div>
        <div class="daily-msg">${msg}</div>
        <div class="daily-lucky">
          <div class="dl"><span class="dl-k">행운의 색</span><span class="dl-sw" style="background:${hex}"></span><b>${cn}</b></div>
          <div class="dl"><span class="dl-k">행운의 아이템</span><span class="dl-em">${em}</span><b>${it}</b></div>
        </div>
        <div class="daily-act"><span>오늘의 작은 행동</span>${act}</div>
        ${stampHTML(stamped)}
        <button type="button" class="kakao-btn themes-kakao" data-daily-consult>💬 리더에게 무료로 물어보기</button>
        <div class="daily-ask">마음 속 고민이 있나요?</div>
        <button type="button" class="daily-more" data-daily-tarot>🔮 카드 세 장 뽑고 고민 해결하기</button>
        <div class="daily-next">새 카드는 밤 12시에 열려요. 내일 또 만나요 ✦</div>
      </div>`;
    if (fresh) $('daily-body').firstElementChild.focus({ preventScroll: true });
  }
  // 화면을 열 때마다 부른다. 켜 둔 채 자정이 지났으면 새로 뽑게 한다
  window.openDaily = () => {
    if (busy) return;
    const d = load(), t = today();
    if (shownDay === t && $('daily-body').innerHTML) return;
    shownDay = t;
    const [, m, day] = t.split('-').map(Number);
    $('daily-date').textContent = `${m}월 ${day}일`;
    if (d && d.day === t) renderResult(d, false); else renderPick();
  };
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && $('section-daily').classList.contains('active')) window.openDaily();
  });

  document.addEventListener('click', async e => {
    const g = e.target.closest('[data-stamp-gift]');
    if (g) {
      if (!window.BT) return;
      g.disabled = true;
      const out = await window.BT.claimStamps(stamps().days);
      if (out) {
        saveStamps(stamps().days, out.lastDay || '');
        g.closest('.stamps').outerHTML = stampHTML(false);
      } else g.disabled = false;
      return;
    }
    const b = e.target.closest('[data-daily-pick]');
    if (b && !busy) {
      busy = true;
      haptic(20);
      const saved = load(); // 다른 탭에서 이미 뽑았으면 그 카드를 보여준다
      const d = saved && saved.day === today() ? saved : draw();
      new Image().src = ALL_CARDS[d.card].file;
      b.classList.add('chosen');
      b.parentElement.classList.add('done');
      setTimeout(() => { busy = false; shownDay = d.day; renderResult(d, true); $('section-daily').scrollTop = 0; }, 900);
    }
    if (e.target.closest('[data-daily-consult]')) {
      if (window.BT) window.BT.openConsult({}); else location.href = KAKAO_DEFAULT_URL;
    }
    if (e.target.closest('[data-daily-tarot]')) navTo('tarot');
  });

  // /daily, /?view=daily, /#daily 로 들어오면 오늘의 카드부터
  if (location.hash === '#daily' || new URLSearchParams(location.search).get('view') === 'daily') {
    window.openDaily();
    showSection('section-daily');
  }
})();
