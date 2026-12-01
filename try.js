// 어디물어 가입 없이 체험(첫 화면): ① 출발지 1곳 → ② 물어보기(대화) → ③ 포인트 1곳 브리핑('해와 달'까지).
// 서버(POST /v1/demo/chat)는 AI(MonoGPT·Jev)를 부르지 않고 규칙으로만 답하며, 브리핑은 바다·물때·해와 달까지만 보낸다.
// 그 뒤 섹션(부이·포인트 정보·지도·가는 길·주변·응급실·안전 체크)은 제목만 보여 주고 베타 신청으로 안내한다(서버가 자료를 만들지 않음).
// 두 번째 브리핑·두 번째 포인트·두 번째 출발지는 베타 안내 창을 연다. 로그인 토큰은 쓰지 않는다.
import { api } from './auth.js?v=1.33.0';
import { SAFETY_NOTE } from './guide.js?v=1.33.0';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const GATE = { PASS: '안전 양호', PASS_WITH_CAUTION: '조건부 주의', REVIEW_REQUIRED: '현장 확인', HARD_BLOCK: '출조 자제' };
const badge = g => g ? `<span class="badge b-${esc(g)}">${esc(GATE[g] ?? g)}</span>` : '';
const tapCta = (text, ico = '💬') => `<span class="tap-cta"><span aria-hidden="true">${ico}</span>${text}<b aria-hidden="true">›</b></span>`;
const tapHint = text => `<div class="tap-hint">👇 ${text}</div>`;
const actBtn = (label, ico = '💬', go = '›') => `<span class="act-ico" aria-hidden="true">${ico}</span><span class="act-label">${esc(label)}</span><span class="act-go" aria-hidden="true">${go}</span>`;
const LOCK_TAG = '<span class="lock-tag">베타 계정</span>';
const kstDay = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 서버가 판정 */ } }
};
function tappable(root, sel, label) {
  root.querySelectorAll(sel).forEach(el => {
    el.classList.add('tappable');
    if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } }); }
    if (label) el.setAttribute('aria-label', label(el));
  });
}
function toast(msg, ms = 3500) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms); }

// 이미 로그인한 사람은 체험이 아니라 앱으로
try { if (sessionStorage.getItem('gofishing.auth')) location.replace('index.html'); } catch { /* 저장소를 못 읽으면 체험 그대로 */ }

// ---------- 체험 상태 ----------
// 세션 id(서버가 'demo-' 를 붙여 로그인 대화와 분리) · 오늘 본 브리핑 1곳 · 마지막 목록(번호 → 포인트)
let SID = store.get('gofishing.demoSession') ?? (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2));
store.set('gofishing.demoSession', SID);
const briefedToday = () => { const b = store.get('gofishing.demoBrief'); return b?.day === kstDay() ? b : null; };
// 출발지는 화면 메모리에만 둔다(브라우저 저장소·캐시에 저장하지 않음). 새로 고치면 다시 주소로 찾기부터. 예전 버전이 저장해 둔 값은 지운다
let origin = null; // { label }
try { localStorage.removeItem('gofishing.demoOrigin'); } catch { /* 저장소를 못 쓰면 지울 것도 없음 */ }
let lastList = { kind: null, ids: [] };
let sending = false;

// ---------- 베타 안내 ----------
/** 베타 사용자 신청 페이지로 이동(물어보기 창의 잠긴 버튼·카드, 입력창, 보내기 버튼) */
const goRegister = () => { location.href = 'register.html'; };
function openBeta(reason) { $('#betaReason').textContent = reason; const d = $('#betaDialog'); if (!d.open) d.showModal(); }
$('#betaClose').onclick = () => $('#betaDialog').close();
$('#btnMoreOrigin').onclick = () => openBeta('체험에서는 출발지를 1곳만 쓸 수 있어요. 베타 계정이 있으면 자주 출발하는 곳을 5곳까지 저장해 두고 골라 쓸 수 있어요.');
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
const POINT_LOCK = name => `체험에서는 포인트 브리핑을 1곳만 볼 수 있어요.${name ? ` ${name}` : ' 다른 포인트'} 브리핑부터는 베타 계정으로 볼 수 있어요.`;
// 체험에서 누를 수 있는 질문 버튼은 '오늘 가까운 바다 추천'(오늘 추천해줘) 하나뿐. 나머지 질문 버튼은 베타 안내
const OPEN_ASK = '오늘 추천해줘';
const ASK_LOCK = label => `체험에서는 '오늘 가까운 바다 추천'만 이용할 수 있어요. ${label ? `'${label}' 같은 질문` : '다른 질문'}은 베타 계정으로 할 수 있어요.`;
// 추천 결과의 포인트 고르기 버튼("1번 안내해줘")은 질문이 아니라 브리핑 열기라 포인트 잠금 규칙(1순위 1곳)을 따른다
const isPick = b => b.pointId || /^\d번 안내해줘$/.test(b.message);
const RANK_LOCK = '체험에서는 추천 1순위 브리핑만 볼 수 있어요. 2·3순위 포인트 브리핑은 베타 계정으로 볼 수 있어요.';
/** 이 포인트를 체험에서 열 수 있는지: 이미 본 브리핑과 같은 포인트만, 아직 안 봤으면 추천은 1순위만(대표 포인트 목록은 아무거나 1곳) */
function lockReason(pointId, name, rank = null) {
  const b = briefedToday();
  if (b) return b.pointId === pointId ? null : POINT_LOCK(name);
  if (rank != null && rank > 1) return RANK_LOCK;
  return null;
}

// ---------- 남은 질문 수(서버가 판정, 화면은 보여 주기만) ----------
function drawLeft(limit) {
  if (limit) store.set('gofishing.demoLeft', { day: kstDay(), ...limit });
  const v = store.get('gofishing.demoLeft');
  $('#tryLeft').innerHTML = v?.day === kstDay() ? (v.left > 0 ? `오늘 체험 질문 <b>${v.max}번 중 ${v.left}번</b> 남았어요` : `오늘 체험 질문 ${v.max}번을 모두 썼어요 · 내일 다시 할 수 있어요`) : '체험은 AI 없이 공공데이터로만 답해요';
}

// ---------- ① 출발지(1곳): 현재 위치 또는 주소 ----------
function setOrigin(label) {
  const changed = origin?.label && origin.label !== label;
  origin = { label };
  $('#originNow').innerHTML = `<b>${esc(label)}</b> <span>에서 출발해요</span>`;
  if (!$('#chat').dataset.started || changed) startChat(changed);
}
function startChat(changed = false) {
  const chat = $('#chat'); if (!chat.dataset.started) chat.innerHTML = '';
  chat.dataset.started = '1';
  bubble('bot', md(changed ? `출발지를 **${origin.label}**(으)로 바꿨어요. 체험에서는 출발지 1곳만 쓸 수 있어서 이전 출발지 대신 이곳을 기준으로 볼게요.` : `**${origin.label}** 기준으로 볼게요. 무엇이 궁금하세요? 아래 버튼을 눌러 보세요. 직접 질문은 베타 계정에서 할 수 있어요.`));
  renderMessage({ type: 'actions', buttons: [{ label: '오늘 가까운 바다 추천해줘', message: '오늘 추천해줘' }, { label: '내일 추천해줘', message: '내일 추천해줘' }, { label: '대표 포인트 알려줘', message: '대표 포인트 알려줘' }, { label: '이번주 토요일 바다 날씨', message: '이번주 토요일 바다 날씨 알려줘' }] });
}
let locating = false;
// 체험에서는 현재 위치 조회를 쓰지 않는다(버튼 비활성). 출발지는 주소로 찾기로만 정한다
$('#btnGps').onclick = () => {
  if ($('#btnGps').hasAttribute('disabled') && !locating) return toast('체험에서는 주소로 찾기로 출발지를 정해 주세요');
  if (!navigator.geolocation) return toast('이 기기에서는 위치를 쓸 수 없어요. 주소로 찾아 주세요');
  if (locating) return; locating = true; $('#btnGps').disabled = true; $('#originNow').textContent = '현재 위치를 찾는 중이에요…';
  const done = () => { locating = false; };
  navigator.geolocation.getCurrentPosition(async p => {
    const lat = p.coords.latitude.toFixed(4), lon = p.coords.longitude.toFixed(4);
    try {
      const r = await api(`/v1/demo/place-name?lat=${lat}&lon=${lon}`, { noAuth: true, timeoutMs: 10000 });
      done(); if (r.label) setOrigin(r.label); else { $('#originNow').textContent = '주소를 찾지 못했어요. 주소로 찾아 주세요'; }
    } catch (e) { done(); $('#originNow').textContent = e?.status === 400 ? '국내 위치만 안내할 수 있어요. 주소로 찾아 주세요' : '위치 이름을 찾지 못했어요. 주소로 찾아 주세요'; }
  }, e => {
    done(); $('#originNow').innerHTML = origin ? `<b>${esc(origin.label)}</b> <span>에서 출발해요</span>` : '아직 고르지 않았어요';
    toast(e?.code === 1 ? '위치 사용이 허용되지 않았어요. 브라우저 설정에서 허용하거나 주소로 찾아 주세요' : '현재 위치를 찾지 못했어요. 주소로 찾아 주세요', 5000);
  }, { timeout: 10000, maximumAge: 600000 });
};
let postcodeLoading = null;
function loadPostcode() {
  if (window.daum?.Postcode) return Promise.resolve();
  return postcodeLoading ??= new Promise((ok, no) => {
    const urls = ['https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js', 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'];
    const next = i => { if (i >= urls.length) { postcodeLoading = null; return no(new Error('주소 검색을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')); }
      const s = document.createElement('script'); s.src = urls[i]; s.async = true; s.onload = () => window.daum?.Postcode ? ok() : (s.remove(), next(i + 1)); s.onerror = () => { s.remove(); next(i + 1); }; document.head.appendChild(s); };
    next(0);
  });
}
/** 고른 주소를 서버 DB 에 저장(보관 기간 없음, 아이디 대신 IP 해시 구분값). 실패해도 체험 동작에는 영향 없음. 브라우저에는 저장하지 않는다 */
function saveAddress(d, coarse) {
  const body = { query: d.query, zonecode: d.zonecode, roadAddress: d.roadAddress, jibunAddress: d.jibunAddress || d.autoJibunAddress, buildingName: d.buildingName, sido: d.sido, sigungu: d.sigungu, bname: d.bname, coarse };
  api('/v1/demo/address', { method: 'POST', noAuth: true, keepalive: true, timeoutMs: 10000, body: JSON.stringify(body) }).catch(() => {});
}
const coarseAddress = d => [d.sido, d.sigungu, d.bname1 || d.bname || ''].filter(Boolean).join(' ');
$('#addrClose').onclick = () => $('#addrDialog').close();
$('#btnAddr').onclick = async () => {
  const dlg = $('#addrDialog'), box = $('#postcodeBox'); $('#addrMsg').textContent = ''; box.innerHTML = ''; dlg.showModal();
  try { await loadPostcode(); } catch (e) { $('#addrMsg').textContent = e.message; return; }
  new window.daum.Postcode({ width: '100%', height: '100%', oncomplete: d => { dlg.close(); const c = coarseAddress(d); saveAddress(d, c); setOrigin(c); } }).embed(box, { autoClose: false });
};

// ---------- ② 물어보기 ----------
const chat = $('#chat');
const scroll = () => { chat.scrollTop = chat.scrollHeight; };
function bubble(role, html) { const d = document.createElement('div'); d.className = 'msg ' + role; d.innerHTML = html; chat.appendChild(d); scroll(); return d; }
function node(html, cls = 'card') { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; chat.appendChild(d); scroll(); return d; }

async function send(text, extra = {}) {
  text = String(text || '').trim(); if (!text) return;
  if (!origin) { toast('출발지를 먼저 골라 주세요'); $('#btnAddr').focus(); return; }
  if (sending) { toast('앞 질문의 답을 준비하고 있어요. 잠시만 기다려 주세요.'); return; }
  const left = store.get('gofishing.demoLeft');
  if (left?.day === kstDay() && left.left <= 0) { openBeta(`체험 질문은 하루 ${left.max}번까지예요. 베타 계정이 있으면 더 많이 물어보고 포인트를 여러 곳 비교할 수 있어요.`); return; }
  sending = true;
  bubble('user', esc(text));
  const t = document.createElement('div'); t.className = 'typing'; t.textContent = '공공데이터를 조회하고 있어요…'; chat.appendChild(t); scroll();
  try {
    const r = await api('/v1/demo/chat', { method: 'POST', noAuth: true, timeoutMs: 60000, body: JSON.stringify({ sessionId: SID, message: text, originLabel: origin.label, ...extra }) });
    t.remove();
    if (r.sessionId) { SID = r.sessionId.replace(/^demo-/, ''); store.set('gofishing.demoSession', SID); }
    drawLeft(r.limit);
    r.messages.forEach(renderMessage);
  } catch (e) {
    t.remove();
    if (e.code === 'DEMO_LIMIT') { drawLeft({ max: store.get('gofishing.demoLeft')?.max ?? 10, left: 0 }); bubble('bot', md(e.message)); openBeta(e.message); }
    else bubble('bot', md(e.friendly || e.status === 429 || e.status === 400 ? e.message : `서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.`));
  } finally { sending = false; }
}
// 체험에서는 직접 입력을 막는다(입력창 비활성). 보내기(엔터) 버튼이나 입력창을 누르면 베타 사용자 신청 페이지로
$('#composer').addEventListener('submit', e => { e.preventDefault(); goRegister(); });
$('#composer .composer-field').addEventListener('click', goRegister);

/** 번호로 고르는 버튼(“2번 안내해줘”)을 마지막 목록의 포인트로 바꿔 잠금 여부를 판단 */
function actionLock(b) {
  const n = /^(\d)번 안내해줘$/.exec(b.message)?.[1];
  const id = b.pointId ?? (n ? lastList.ids[Number(n) - 1] : null);
  if (!id) return null;
  return lockReason(id, null, lastList.kind === 'top3' && n ? Number(n) : null);
}
function renderMessage(m) {
  switch (m.type) {
    case 'text': bubble('bot', md(m.text)); break;
    case 'horizon_notice': {
      const h = m.data;
      const el = node(`<h3>⏳ 예보 신뢰 범위 밖이에요</h3><div class="hz-text">${esc(h.text)}</div><div class="hz-ask">이렇게 다시 물어보세요</div><div class="actions hz-actions"></div>`, 'card horizon');
      const box = el.querySelector('.hz-actions');
      for (const x of h.suggestions ?? []) { const b = document.createElement('button'); b.type = 'button'; b.className = 'act locked'; b.innerHTML = actBtn(x.label, '🔒', '') + LOCK_TAG; b.onclick = goRegister; box.appendChild(b); }
      break;
    }
    case 'actions': {
      chat.querySelectorAll('.actions.fresh').forEach(x => x.classList.remove('fresh'));
      const d = node('', 'actions fresh'); d.setAttribute('role', 'group'); d.setAttribute('aria-label', '추천 질문');
      for (const b of m.buttons) {
        const isOrigin = b.message === '출발지는 ', lock = isOrigin ? null : b.message === OPEN_ASK || isPick(b) ? actionLock(b) : ASK_LOCK(b.label);
        const el = document.createElement('button'); el.type = 'button'; el.className = 'act' + (lock ? ' locked' : '');
        el.innerHTML = isOrigin ? actBtn('출발지 바꾸기', '📍') : actBtn(b.label, lock ? '🔒' : '💬', lock ? '' : '›') + (lock ? LOCK_TAG : '');
        el.onclick = () => {
          if (isOrigin) return $('#btnAddr').scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (lock) return goRegister(); // 물어보기 창 안의 잠긴 버튼은 안내 창 없이 바로 베타 사용자 신청 페이지로
          d.querySelectorAll('.act').forEach(x => x.classList.toggle('picked', x === el)); d.classList.add('used'); d.classList.remove('fresh');
          send(b.message, b.pointId ? { pointId: b.pointId, date: b.date } : {});
        };
        d.appendChild(el);
      }
      break;
    }
    case 'points_table': {
      lastList = { kind: 'table', ids: m.rows.map(r => r.id) };
      const rows = m.rows.map(r => { const lock = lockReason(r.id, r.name);
        return `<div class="prow${lock ? ' locked' : ''}" data-id="${esc(r.id)}" data-name="${esc(r.name)}" data-msg="${r.no}번 안내해줘"><div class="t"><span>${r.no}. ${esc(r.name)}</span><span class="sub">${esc(r.district)}</span></div>
        <div class="d">${esc(r.species)}</div><div class="c">${esc(r.cautions)}</div>${lock ? tapCta('베타 계정으로 보기', '🔒') : tapCta('이 포인트 브리핑 보기')}</div>`; }).join('');
      const el = node(`<h3>${esc(m.region)} 대표 포인트</h3>${tapHint(briefedToday() ? '체험에서 본 포인트 외에는 베타 계정으로 볼 수 있어요' : '체험에서는 포인트 1곳의 브리핑을 볼 수 있어요')}<div class="ptable">${rows}</div>`);
      el.querySelectorAll('.prow').forEach(p => p.onclick = () => { const lock = lockReason(p.dataset.id, p.dataset.name); return lock ? goRegister() : send(p.dataset.msg, { pointId: p.dataset.id }); });
      tappable(el, '.prow', p => `${p.dataset.name} 브리핑 보기`);
      break;
    }
    case 'sea_summary': {
      const s = m.data; const tide = s.tide?.events?.map(e => `${e.type} ${e.time}`).join(' · ');
      node(`<h3>바다 상태 ${badge(s.gate)}</h3><div class="reason" style="white-space:pre-wrap">${md(s.text)}</div>
        ${s.grades?.length ? `<div class="grades">${s.grades.map(g => `<span class="grade">${esc(g.place)} <b>${esc(g.best)}</b> (${esc(g.species)}·${esc(g.period)})</span>`).join('')}</div>` : ''}
        <div class="sub" style="margin-top:6px">${tide ? `조석(${esc(s.tide.station)}): ${esc(tide)} · ` : ''}${s.sun?.sunrise ? `일출 ${esc(s.sun.sunrise)} · 일몰 ${esc(s.sun.sunset)}` : ''}</div>
        <div class="sub">${esc(s.tier?.badge ?? '')} · 기준 지점: ${esc(s.representative ?? '')}</div>`);
      break;
    }
    case 'top3': {
      lastList = { kind: 'top3', ids: m.data.items.map(i => i.point.id) };
      const items = m.data.items.map(i => { const lock = lockReason(i.point.id, i.point.name, i.rank);
        return `<div class="item${lock ? ' locked' : ''}" data-id="${esc(i.point.id)}" data-name="${esc(i.point.name)}" data-rank="${i.rank}" data-msg="${i.rank}번 안내해줘">
        <div><span class="rank">${i.rank}</span><b>${esc(i.point.name)}</b> ${badge(i.safety.gate)}</div>
        <div class="sub">${esc(i.point.district)} · ${esc(i.point.type)}</div>
        ${i.score.total != null ? `<div class="bar"><i style="width:${Math.min(100, i.score.total)}%"></i></div><div class="sub">추천점수 <b>${i.score.total}점</b></div>` : ''}
        <div class="reason">${esc(i.score.reason)}</div>
        ${i.safety.reasons.length ? `<ul class="warn-list">${i.safety.reasons.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${lock ? tapCta('베타 계정으로 보기', '🔒') : tapCta('브리핑 보기')}</div>`; }).join('');
      const blocked = m.data.blocked?.length ? `<details class="blocked"><summary>🚫 안전 기준으로 제외된 지점 ${m.data.blocked.length}곳</summary><ul class="blk-list">${m.data.blocked.map(b => `<li><span>${esc(b.name)}</span><b>${esc(b.reason ?? '')}</b></li>`).join('')}</ul></details>` : '';
      const el = node(`<h3>${esc(m.data.date)} 추천 TOP ${m.data.items.length}</h3><div class="sub">${esc(m.data.tier?.badge ?? '')} · 체험에서는 이동시간 없이 바다 상태·공식 지수로 정렬해요</div><div class="top3">${items}</div>${blocked}${SAFETY_NOTE}`);
      el.querySelectorAll('.item').forEach(p => p.onclick = () => { const lock = lockReason(p.dataset.id, p.dataset.name, Number(p.dataset.rank)); return lock ? goRegister() : send(p.dataset.msg, { pointId: p.dataset.id }); });
      tappable(el, '.top3 .item', p => `${p.dataset.name} 브리핑 보기`);
      break;
    }
    case 'safety_block':
      node(`<h3>🚨 출조 자제 권고 ${m.data.point ? '· ' + esc(m.data.point) : ''}</h3><div class="sub">${esc(m.data.date)}</div><ul class="list">${m.data.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>${SAFETY_NOTE}`, 'card block');
      break;
    case 'beta_lock':
      bubble('bot', md(`🔒 ${m.data.text}`));
      openBeta(m.data.text);
      break;
    case 'briefing': {
      const b = m.data;
      store.set('gofishing.demoBrief', { day: kstDay(), pointId: b.point.id, name: b.point.name });
      renderBriefing(b);
      const el = node(`<h3>${esc(b.point.name)} ${badge(b.safety.gate)}</h3><div class="sub">${esc(b.dateLabel)} · ${esc(b.sea.index ? `지수 ${b.sea.index.grade}(${b.sea.index.name})` : '지수 미제공')}</div>
        <div class="actions" style="margin-top:10px"><button type="button" class="act act-primary">${actBtn('브리핑 보기', '🧭')}</button></div>`);
      el.querySelector('button').onclick = () => $('#briefStep').scrollIntoView({ behavior: 'smooth', block: 'start' });
      relockLists();
      setTimeout(() => $('#briefStep').scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
      break;
    }
    default: break; // web_lookup 등 체험에서 쓰지 않는 형식
  }
}
/** 브리핑을 본 뒤에는 이미 보여 준 목록의 다른 포인트도 잠금 표시로 바꾼다 */
function relockLists() {
  chat.querySelectorAll('.prow[data-id], .top3 .item[data-id]').forEach(p => {
    const lock = lockReason(p.dataset.id, p.dataset.name, p.dataset.rank ? Number(p.dataset.rank) : null);
    if (!lock || p.classList.contains('locked')) return;
    p.classList.add('locked'); const c = p.querySelector('.tap-cta'); if (c) c.outerHTML = tapCta('베타 계정으로 보기', '🔒');
  });
}

// ---------- ③ 브리핑: 포인트·바다·물때·조위·해와 달까지, 나머지는 제목만 ----------
function tideChart(level, events = [], date) {
  const h = (level?.hourly ?? []).filter(x => x.predictedCm != null);
  if (h.length < 2) return '';
  const W = 320, H = 132, P = 18, vals = h.flatMap(x => [x.predictedCm, x.observedCm].filter(v => v != null));
  const lo = Math.min(...vals), hi = Math.max(...vals), sx = i => P + i * (W - 2 * P) / 23, sy = v => H - 36 - (v - lo) / ((hi - lo) || 1) * (H - 58);
  const mins = t => { const [a, b] = t.split(':').map(Number); return a * 60 + b; };
  const line = h.map(x => `${sx(mins(x.time) / 60).toFixed(1)},${sy(x.predictedCm).toFixed(1)}`).join(' ');
  const obs = h.filter(x => x.observedCm != null).map(x => `<circle cx="${sx(mins(x.time) / 60).toFixed(1)}" cy="${sy(x.observedCm).toFixed(1)}" r="2.2" class="tc-obs"/>`).join('');
  const ev = events.map(e => { const x = sx(mins(e.time) / 60), y = sy(e.levelCm ?? lo); return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" class="${e.type === '만조' ? 'tc-high' : 'tc-low'}"/><text x="${x.toFixed(1)}" y="${(e.type === '만조' ? y - 7 : y + 13).toFixed(1)}" class="tc-lbl">${esc(e.type === '만조' ? '만' : '간')} ${esc(e.time)}</text></g>`; }).join('');
  const now = new Date(Date.now() + 9 * 3600e3); const nowX = now.toISOString().slice(0, 10) === date ? sx((now.getUTCHours() * 60 + now.getUTCMinutes()) / 60) : null;
  const ticks = [0, 6, 12, 18, 24].map(t => `<text x="${sx(t).toFixed(1)}" y="${H - 4}" class="tc-tick">${t}시</text>`).join('');
  return `<svg class="tide-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="시간별 예측 조위"><polyline points="${line}" class="tc-line"/>${obs}${nowX != null ? `<line x1="${nowX.toFixed(1)}" x2="${nowX.toFixed(1)}" y1="6" y2="${H - 18}" class="tc-now"/>` : ''}${ev}${ticks}</svg>`;
}
const fmtTm = v => String(v ?? '').replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3 $4:$5');
const lockedSection = s => `<div class="card sec locked"><h4>■ ${esc(s.title)} ${LOCK_TAG}</h4><button type="button" class="lock-body" data-lock="${esc(s.title)}" aria-label="${esc(s.title)} · 베타 계정으로 볼 수 있어요"><span class="blank" aria-hidden="true"><i></i><i></i></span><span class="lock-hint">🔒 베타 계정으로 볼 수 있어요</span></button></div>`;
export function briefingHtml(b) {
  const s = b.sea; const fp = s.fishingPeriods || [];
  const rng = a => a && a[0] != null ? (a[0] === a[1] ? `${a[0]}` : `${a[0]}~${a[1]}`) : '-';
  const sw = s.shortWind, swave = s.shortWave;
  const metrics = [
    ['바다낚시지수', s.index ? `${s.index.grade}` : '미제공', s.index ? `${s.index.name}·${s.index.period}` : ''],
    ['물때', s.tidePhase ?? '-', ''], ['파고(m)', rng(s.waveRange) !== '-' ? rng(s.waveRange) : (swave?.am ? `${swave.am.min}~${Math.max(swave.am.max, swave.pm?.max ?? 0)}` : '-'), fp.length ? '지수 예보' : '단기예보'],
    ['최대풍속', s.windMax != null && s.windMax > -1 ? `${s.windMax}m/s` : (sw?.am ? `${Math.max(sw.am.max, sw.pm?.max ?? 0)}m/s` : '-'), ''],
    ['수온(°C)', rng(s.waterTemp), s.observation?.waterTemp != null ? `실측 ${s.observation.waterTemp}` : ''],
    ['기온(°C)', s.temp?.min != null ? `${s.temp.min}~${s.temp.max}` : '-', s.pop != null ? `강수 ${s.pop}%` : '']
  ].map(([l, v, x]) => `<div class="metric"><div class="l">${esc(l)}</div><div class="v">${esc(v)}</div><div class="l">${esc(x)}</div></div>`).join('');
  const tide = s.tide?.events?.map(e => `<li><span>${esc(e.type)} ${esc(e.time)}</span><span class="m">${e.levelCm ?? '-'}cm</span></li>`).join('') ?? '';
  const mid = s.mid?.periods?.map(p => `<li><span>${esc(p.period)} ${esc(p.seaWeather ?? '')}</span><span class="m">파고 ${p.waveMin ?? '-'}~${p.waveMax ?? '-'}m · 강수 ${p.rainProb ?? '-'}%</span></li>`).join('') ?? '';
  const warn = s.warnings ? (s.warnings.active.length ? s.warnings.active.map(w => `${w.kind}(${w.areas.join(', ')})`).join(' / ') : '관련 해역 발효 특보 없음') : '특보 확인 불가';
  const chart = tideChart(s.tideLevel, s.tide?.events, b.date), sun = s.sun ?? {};
  const marine = [
    chart ? `<div class="mc-block"><div class="mc-title">🌊 물때·조위 <span class="sub">${esc(s.tideLevel.stationName)} 조위관측소 · 선 예측${s.tideLevel.hourly.some(x => x.observedCm != null) ? ' · 점 실측' : ''}</span></div>${chart}</div>` : '',
    sun.sunrise ? `<div class="mc-block"><div class="mc-title">☀️ 해와 달 <span class="sub">${esc(sun.method ?? '')}${sun.location ? ' · ' + esc(sun.location) + ' 기준' : ''}</span></div><div class="mc-grid">
      <div><span>일출</span><b>${esc(sun.sunrise)}</b></div><div><span>일몰</span><b>${esc(sun.sunset ?? '-')}</b></div>
      ${sun.civilDawn ? `<div><span>새벽 밝아짐</span><b>${esc(sun.civilDawn)}</b></div><div><span>저녁 어두워짐</span><b>${esc(sun.civilDusk ?? '-')}</b></div>` : ''}
      ${'moonrise' in sun ? `<div><span>월출</span><b>${esc(sun.moonrise ?? '없음')}</b></div><div><span>월몰</span><b>${esc(sun.moonset ?? '없음')}</b></div>` : ''}</div></div>` : ''
  ].join('');
  const srcs = (b.sources ?? []).map(x => `<span class="st-${esc(x.status)}">● ${esc(x.provider)}(${esc(x.status)})</span>`).join('');
  return `
    <div class="card"><h3>${esc(b.point.name)} ${badge(b.safety.gate)}</h3><div class="sub">${esc(b.point.region)} ${esc(b.point.district)} · ${esc(b.dateLabel)} · ${esc(s.tier?.badge ?? '')}</div>
      ${b.safety.reasons.length ? `<ul class="list" style="margin-top:6px">${b.safety.reasons.map(r => `<li><span>${esc(r.text)}</span></li>`).join('')}</ul>` : ''}<div class="sub" style="margin-top:4px">${esc(b.safety.note ?? '')}</div>
      ${b.point.verification ? `<div class="sub" style="margin-top:4px">${esc(b.point.verification)}</div>` : ''}</div>
    <div class="card sec"><h4>■ 바다 (${esc(b.dateLabel)})</h4><div class="metrics">${metrics}</div>
      <div class="sub" style="margin-top:6px">특보: ${esc(warn)}${s.warnings?.issuedAt ? ` (특보현황 발표 ${esc(fmtTm(s.warnings.issuedAt))})` : ''}</div>
      ${s.observation ? `<div class="sub">실측: ${esc(s.observation.name)}(${s.observation.distanceKm}km) 파고 ${s.observation.wave ?? '-'}m · 풍속 ${s.observation.wind ?? '-'}m/s · ${esc(s.observation.observedAt)}</div>` : ''}
      ${tide ? `<div style="margin-top:6px" class="sub">조석(${esc(s.tide.station)})</div><ul class="list">${tide}</ul>` : ''}
      ${mid ? `<div style="margin-top:6px" class="sub">중기예보(발표 ${esc(fmtTm(s.mid.tmFc))})</div><ul class="list">${mid}</ul>` : ''}
      <div class="sub" style="margin-top:6px">일출 ${esc(sun.sunrise ?? '-')} · 일몰 ${esc(sun.sunset ?? '-')} (${esc(sun.method ?? '')})${b.point.mapping?.indexPlace ? ` · 지수 해역: ${esc(b.point.mapping.indexPlace.name)}(${b.point.mapping.indexPlace.distanceKm}km)` : ''}</div></div>
    ${marine ? `<div class="card sec marine"><h4>■ 물때·해와 달</h4>${marine}</div>` : ''}
    ${(b.locked ?? []).map(lockedSection).join('')}
    <section class="try-cta-card" aria-label="베타 테스트 신청"><h3>여기부터는 베타 계정으로 볼 수 있어요</h3>
      <p>부이 실측·선박운항지수, 포인트 정보, 지도, 가는 길(통행료·유류비), 주변 낚시점·편의점·주차, 가장 가까운 응급실까지 전부 보여 드려요. 다른 포인트 브리핑도 비교할 수 있어요.</p>
      <a class="try-cta" href="register.html">베타 테스트 신청하기</a>
      <a class="try-login-link" href="index.html?login=1">이미 계정이 있어요 · 로그인</a></section>
    <div class="card src"><b>출처·수집 상태</b><br>${srcs}<div class="disc">${esc(b.disclaimer ?? '')}</div></div>
    ${SAFETY_NOTE}`;
}
function renderBriefing(b) {
  $('#brief').innerHTML = briefingHtml(b);
  $('#briefStep').hidden = false;
  $('#brief').querySelectorAll('[data-lock]').forEach(x => x.onclick = () => openBeta(`'${x.dataset.lock}'부터는 베타 계정으로 볼 수 있어요. 신청하면 이 포인트의 가는 길·주변 정보까지 이어서 볼 수 있어요.`));
}

// ---------- 의견 보내기(가입 없이): 별점(선택)+500자, 아이디 대신 서버가 접속 IP 의 해시 구분값으로 저장, 하루 5번 ----------
let rating = null;
function setRating(v) { rating = rating === v ? null : v; document.querySelectorAll('#opinionDialog .op-star').forEach(b => { const n = Number(b.dataset.v); b.classList.toggle('on', !!rating && n <= rating); b.setAttribute('aria-checked', String(n === rating)); }); }
document.querySelectorAll('#opinionDialog .op-star').forEach(b => b.onclick = () => setRating(Number(b.dataset.v)));
$('#btnOpinion').onclick = () => { $('#opinionMsg').textContent = ''; const d = $('#opinionDialog'); if (!d.open) d.showModal(); };
$('#opinionClose').onclick = () => $('#opinionDialog').close();
$('#opinionText').addEventListener('input', () => { $('#opinionCount').textContent = `${$('#opinionText').value.length}/500`; });
$('#opinionForm').onsubmit = async e => {
  e.preventDefault(); const text = $('#opinionText').value.trim(), m = $('#opinionMsg');
  if (!text) { m.textContent = '의견을 한 줄이라도 적어 주세요.'; return; }
  $('#opinionSend').disabled = true; m.textContent = '';
  try {
    await api('/v1/demo/opinion', { method: 'POST', noAuth: true, timeoutMs: 15000, body: JSON.stringify({ rating, text }) });
    $('#opinionText').value = ''; $('#opinionCount').textContent = '0/500'; rating = null; setRating(null); $('#opinionDialog').close();
    toast('소중한 의견 감사합니다! 더 나은 어디물어로 보답할게요.');
  } catch (err) { m.textContent = err.status === 429 || err.status === 400 || err.friendly ? err.message : '의견을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.'; }
  finally { $('#opinionSend').disabled = false; }
};

// 로그인 화면에서 직접 로그아웃하고 온 경우: 한 번 알려 주고 주소에서 표시를 지운다(새로 고침해도 다시 뜨지 않게)
if (new URLSearchParams(location.search).has('logout')) { history.replaceState(null, '', location.pathname); setTimeout(() => toast('로그아웃했어요. 다시 쓰려면 오른쪽 위 로그인을 눌러 주세요.', 4500), 300); }

// ---------- 시작 ----------
drawLeft();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
