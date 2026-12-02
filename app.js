// 오늘의낚시 모바일 웹(GitHub Pages). 비밀키 없음: 모든 데이터는 backend-go-fishing API 에서 받는다.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const won = n => n == null ? '-' : `${Math.round(n).toLocaleString('ko-KR')}원`;
const GATE = { PASS: '안전 양호', PASS_WITH_CAUTION: '조건부 주의', REVIEW_REQUIRED: '현장 확인', HARD_BLOCK: '출조 자제' };
const badge = g => g ? `<span class="badge b-${esc(g)}">${esc(GATE[g] ?? g)}</span>` : '';
import { sortNewest } from './sort-newest.js?v=1.34.4';
import { SAFETY_NOTE, helpHtml } from './guide.js?v=1.34.4';
// 안전 안내·도움말을 로그인 화면과 설정 창에 채운다(문구는 guide.js 한 곳에서 관리).
document.querySelectorAll('[data-safety]').forEach(el => { el.innerHTML = SAFETY_NOTE; });
document.querySelectorAll('[data-help]').forEach(el => { el.innerHTML = helpHtml(); });

// ---- 설정·인증(auth.js) ----
import { state, setApi, api, health, login, logout, startTimer, syncExpiry, saveAuth, setOnAuthLost, setOnMustChange, loadAuthImage, remaining, sessionMinutes, loginQuota, timesKo } from './auth.js?v=1.34.4';
let SID = localStorage.getItem('gofishing.session') || (crypto.randomUUID?.() ?? String(Date.now()) + Math.random().toString(16).slice(2));
localStorage.setItem('gofishing.session', SID);
const SAVED_ID_KEY = 'gofishing.savedLoginId'; // 아이디 저장(이메일만, 비밀번호는 저장하지 않음)
$('#rememberId').addEventListener('change', e => { if (!e.target.checked) localStorage.removeItem(SAVED_ID_KEY); });
let slots = {}, lastBriefing = null, timer = null, usageText = '', pickedOrigin = null;
const authed = () => state.authMode === 'required';

// 상단 안내: 로그인한 계정의 이용 시간(관리자가 계정별로 바꿀 수 있음), 로그인 전에는 서버 기본값
const sessionNotice = () => `원활한 운영을 위해 로그인 후 ${state.auth ? sessionMinutes() : state.sessionMinutes}분이 지나면 자동 로그아웃돼요.`;
function setStatus(text, cls = '') { const el = $('#status'); el.textContent = text; el.className = 'status ' + cls; }
let lastHealthError = ''; // 연결 실패 시 사용자에게 보여 줄 친절한 문구(구분 가능한 경우)
async function checkServer() {
  if (!state.api) { setStatus('백엔드 미연결 · ⚙︎ 설정에서 서버 주소를 입력하세요', 'bad'); return null; }
  const h = await health();
  if (h.error) { lastHealthError = h.friendly ? h.error : ''; setStatus(`서버 연결 실패 (${state.api}) · ${h.error}`, 'bad'); return null; }
  setStatus(authed() ? sessionNotice() : `서버 연결됨 v${h.version} · 로그인 없음(개발 모드)`, 'ok');
  return h;
}

// ---- 탭 ----
function showTab(name) {
  hideOriginTip(); hideTodayTip();
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
  if (name === 'points') loadPoints();
  if (name === 'opinion') resetOpinionMsg();
  if (name === 'history') loadHistory();
}
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

// ---- 대화 ----
const chat = $('#chat');
// 답변이 오면 맨 아래로 내리지 않고, 방금 보낸 질문이 화면 맨 위에 오도록 고정한다(답변을 처음부터 읽게).
// qAnchor 가 있으면 이후 추가되는 답변·지연 결과(웹 검색 등)도 화면을 끌어내리지 않는다.
let qAnchor = null;
const scroll = () => { if (qAnchor) return; const t = $('#tab-chat'); t.scrollTop = t.scrollHeight; };
function pinQuestion(el) {
  const t = $('#tab-chat'); if (!el || !t) return;
  const top = el.getBoundingClientRect().top - t.getBoundingClientRect().top + t.scrollTop - 8;
  t.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
}
function bubble(role, html) { const d = document.createElement('div'); d.className = 'msg ' + role; d.innerHTML = html; chat.appendChild(d); scroll(); return d; }
function node(html, cls = 'card') { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; chat.appendChild(d); scroll(); return d; }

function renderChips() {
  const L = { gasoline: '휘발유', diesel: '경유', lpg: 'LPG', ev: '전기차' };
  const c = [];
  if (slots.origin?.coarse) c.push('🏠 ' + slots.origin.coarse);
  if (slots.date) c.push('📅 ' + slots.date.replaceAll('-', '.') + (beyondReliable(slots.date) ? ' · 참고용' : ''));
  if (slots.region) c.push('🌊 ' + slots.region);
  if (slots.species) c.push('🐟 ' + slots.species);
  if (slots.experience) c.push('🎓 ' + slots.experience);
  if (slots.companion === '가족동반') c.push('👨‍👩‍👧 가족');
  if (slots.fuel) c.push('⛽ ' + (L[slots.fuel] ?? slots.fuel) + (slots.efficiency ? ` ${slots.efficiency}` : ''));
  $('#chips').innerHTML = (authed() && state.auth ? `<span class="chip" id="usageChip">${esc(usageText || '💬 질문 한도 확인 중')}</span>${tokenChipHtml()}` : '') + (c.map(x => `<span class="chip${x.endsWith(' · 참고용') ? ' chip-warn' : ''}">${esc(x)}</span>`).join('') || '<span class="chip">출발지·날짜·지역을 말씀해 주세요</span>');
}

// ---- 누를 수 있는 요소 공통 표시(대화·브리핑·포인트 화면 동일) ----
/** 카드·행 아래쪽의 '눌러서 안내받기' 표시 */
const tapCta = (text, ico = '💬') => `<span class="tap-cta"><span aria-hidden="true">${ico}</span>${text}<b aria-hidden="true">›</b></span>`;
/** 목록 위 안내 한 줄 */
const tapHint = text => `<div class="tap-hint">👇 ${text}</div>`;
/** div 로 만든 카드·행을 키보드·화면낭독기에서도 버튼처럼 */
function tappable(root, sel, label) {
  root.querySelectorAll(sel).forEach(el => {
    el.classList.add('tappable');
    if (el.tagName !== 'BUTTON') { el.setAttribute('role', 'button'); el.tabIndex = 0; el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } }); }
    if (label) el.setAttribute('aria-label', label(el));
  });
}
/** 추천 질문 버튼 모양(아이콘·이름·화살표) */
const actBtn = (label, ico = '💬', go = '›') => `<span class="act-ico" aria-hidden="true">${ico}</span><span class="act-label">${esc(label)}</span><span class="act-go" aria-hidden="true">${go}</span>`;
const BRIEF_EMPTY = `<p class="empty">포인트를 고르면 상세 브리핑이 여기에 표시돼요.</p><div class="actions brief-go">${tapHint('먼저 포인트를 골라 주세요')}<button type="button" class="act" data-go="points">${actBtn('포인트 고르러 가기', '📍')}</button></div>`;

// 처음 쓰는 사람을 위한 안내: 추천 버튼을 3번 누르기 전까지 '눌러서 물어보기' 문구를 보여 준다
const ACT_KEY = 'gofishing.actionTaps';
const actionHintNeeded = () => { try { return Number(localStorage.getItem(ACT_KEY) || 0) < 3; } catch { return true; } };
const actionUsed = () => { try { localStorage.setItem(ACT_KEY, String(Number(localStorage.getItem(ACT_KEY) || 0) + 1)); } catch { /* 저장 못 해도 동작에는 영향 없음 */ } };
function renderMessage(m) {
  switch (m.type) {
    case 'text': bubble('bot', md(m.text)); break;
    case 'web_lookup': { // 공공데이터·API 에 자료가 없는 날짜: 공식 누리집 웹 검색으로 보완(검증 통과한 경우만 내용 표시)
      const d = bubble('bot web-ref', md(`🔎 ${m.region} ${m.date.replaceAll('-', '.')}은 아직 공공데이터 예보 범위 밖이라, 기상청·국립해양조사원 누리집에서 최신 전망을 찾아보고 있어요…`));
      api(`/v1/web-outlook?region=${encodeURIComponent(m.region)}&date=${m.date}`, { timeoutMs: 100000 }).then(r => {
        if (r.status === 'ok') {
          const a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = `${r.host} · ${r.published.replaceAll('-', '.')} 발표`;
          d.innerHTML = md(`**📰 공식 누리집 참고 자료** (웹 검색)\n${r.summary}`) + '<div class="web-ref-src">출처: </div><div class="web-ref-note">공식 예보 API 수치가 아니라 참고용이며, 안전 판단에는 쓰지 않아요. 출조 10일 전부터 중기예보, 2~3일 전에는 상세 예보로 다시 확인해 주세요.</div>';
          d.querySelector('.web-ref-src').appendChild(a);
        } else if (r.status === 'limit') d.innerHTML = md('오늘은 누리집 검색을 더 할 수 없어요. 날짜가 가까워지면 다시 물어봐 주세요.');
        else d.innerHTML = md(`공식 누리집에서도 ${m.date.replaceAll('-', '.')} 무렵의 믿을 만한 최신 전망을 찾지 못했어요. 출조 10일 전부터는 기상청 중기예보로 안내해 드릴 수 있으니 그때 다시 물어봐 주세요.`);
        scroll();
      }).catch(() => { d.innerHTML = md('누리집 검색에 실패했어요. 잠시 후 다시 물어봐 주세요.'); });
      break;
    }
    case 'horizon_notice': { // 신뢰 예보 범위(오늘~글피)를 넘는 날짜: 안내 + 범위 안 날짜로 다시 묻는 버튼
      const h = m.data;
      const el = node(`<h3>⏳ 예보 신뢰 범위 밖이에요</h3><div class="hz-text">${esc(h.text)}</div><div class="hz-ask">이렇게 다시 물어보세요</div><div class="actions hz-actions"></div>`, 'card horizon');
      const box = el.querySelector('.hz-actions');
      for (const x of h.suggestions ?? []) { const b = document.createElement('button'); b.type = 'button'; b.className = 'act'; b.innerHTML = actBtn(x.label); b.onclick = () => send(x.message); box.appendChild(b); }
      break;
    }
    case 'actions': {
      // 추천 질문 버튼: 눌러서 바로 물어볼 수 있다는 걸 알 수 있게(안내 문구·아이콘·최신 묶음 강조)
      chat.querySelectorAll('.actions.fresh').forEach(x => { x.classList.remove('fresh'); x.querySelector('.actions-hint')?.remove(); });
      const d = node('', 'actions fresh');
      d.setAttribute('role', 'group'); d.setAttribute('aria-label', '추천 질문');
      if (actionHintNeeded()) d.insertAdjacentHTML('afterbegin', `<div class="actions-hint">👇 버튼을 누르면 바로 물어볼 수 있어요</div>`);
      for (const b of m.buttons) {
        const fillOnly = b.message.endsWith(' ') && !(b.message === '출발지는 ' && authed() && state.auth);
        const el = document.createElement('button'); el.type = 'button'; el.className = 'act' + (fillOnly ? ' fill' : '');
        el.innerHTML = `<span class="act-ico" aria-hidden="true">${fillOnly ? '✏️' : '💬'}</span><span class="act-label">${esc(b.label)}</span><span class="act-go" aria-hidden="true">${fillOnly ? '' : '›'}</span>`;
        if (fillOnly) el.title = '입력창에 채워 드려요. 이어서 입력한 뒤 보내 주세요';
        el.onclick = () => { if (tokenLocked) { toast(TOKEN_EMPTY_MSG); return; } actionUsed(); d.querySelectorAll('.act').forEach(x => x.classList.toggle('picked', x === el)); d.classList.add('used'); d.classList.remove('fresh'); d.querySelector('.actions-hint')?.remove(); return (b.message === '출발지는 ' && authed() && state.auth) ? openOriginDialog() : fillOnly ? ($('#msg').value = b.message, $('#msg').dispatchEvent(new Event('input')), $('#msg').focus()) : send(b.message, b.pointId ? { pointId: b.pointId, date: b.date } : {}); };
        d.appendChild(el);
      }
      break;
    }
    case 'points_table': {
      const rows = m.rows.map(r => `<div class="prow" data-msg="${r.no}번 안내해줘"><div class="t"><span>${r.no}. ${esc(r.name)}</span><span class="sub">${esc(r.district)}</span></div>
        <div class="d">${esc(r.species)}</div><div class="c">${esc(r.cautions)}</div>
        <div class="d">허용: ${esc(r.restriction)} · 출처: ${esc((r.sources || []).join(', '))}</div>${tapCta('이 포인트 안내받기')}</div>`).join('');
      const el = node(`<h3>${esc(m.region)} 대표 포인트</h3>${tapHint('포인트를 누르면 날씨·물때·가는 길을 안내해 드려요')}<div class="ptable">${rows}</div>`);
      el.querySelectorAll('.prow').forEach(p => p.onclick = () => send(p.dataset.msg));
      tappable(el, '.prow', p => `${p.querySelector('.t span').textContent} 안내받기`);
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
      const items = m.data.items.map(i => `<div class="item" data-msg="${i.rank}번 안내해줘">
        <div><span class="rank">${i.rank}</span><b>${esc(i.point.name)}</b> ${badge(i.safety.gate)}</div>
        <div class="sub">${esc(i.point.district)} · ${esc(i.point.type)}${i.travel ? ` · 🚗 ${i.travel.minutes}분 ${i.travel.km}km${i.travel.toll ? ' · 통행료 ' + won(i.travel.toll) : ''}` : ''}</div>
        ${i.score.total != null ? `<div class="bar"><i style="width:${Math.min(100, i.score.total)}%"></i></div><div class="sub">추천점수 <b>${i.score.total}점</b>${i.score.weights ? ` · ${esc(String(i.score.weights).replace(/\(초기값\)/g, '').replace(/([가-힣])(\d)/g, '$1 $2').replace(/·/g, ' · '))}` : ''}</div>` : ''}
        <div class="reason">${esc(i.score.reason)}</div>
        ${i.safety.reasons.length ? `<ul class="warn-list">${i.safety.reasons.map(r => `<li>${esc(r.text)}</li>`).join('')}</ul>` : ''}${tapCta('자세히 안내받기')}</div>`).join('');
      const blocked = m.data.blocked?.length ? blockedList(m.data.blocked) : '';
      const el = node(`<h3>${esc(m.data.date)} 추천 TOP ${m.data.items.length}</h3><div class="sub">${esc(m.data.tier?.badge ?? '')}</div><div class="top3">${items}</div>${blocked}${SAFETY_NOTE}`);
      el.querySelectorAll('.item').forEach(p => p.onclick = () => send(p.dataset.msg));
      tappable(el, '.top3 .item', p => `${p.querySelector('b')?.textContent ?? ''} 자세히 안내받기`);
      break;
    }
    case 'safety_block':
      node(`<h3>🚨 출조 자제 권고 ${m.data.point ? '· ' + esc(m.data.point) : ''}</h3><div class="sub">${esc(m.data.date)}</div><ul class="list">${m.data.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>${SAFETY_NOTE}`, 'card block');
      break;
    case 'briefing': {
      lastBriefing = m.data; renderBriefing(m.data);
      const b = m.data;
      const r = b.routes?.options?.[0];
      const el = node(`<h3>${esc(b.point.name)} ${badge(b.safety.gate)}</h3><div class="sub">${esc(b.dateLabel)} · ${esc(b.sea.index ? `지수 ${b.sea.index.grade}(${b.sea.index.name})` : '지수 미제공')}${r?.minutes ? ` · 🚗 ${r.minutes}분` : ''}</div>
        <div class="actions" style="margin-top:10px"><button type="button" class="act act-primary">${actBtn('상세 브리핑 보기', '🧭')}</button></div>`);
      el.querySelector('button').onclick = () => showTab('brief');
      break;
    }
  }
}

// ---- AI 크레딧 소진 잠금: 메인 화면의 모든 입력·버튼을 막고 안내만 보여 준다(관리자는 관리자 페이지 이동 가능) ----
let aiLocked = false;
const AI_DEFAULT_MSG = '지금은 AI 이용량이 모두 소진되어 오늘의낚시를 잠시 이용할 수 없어요. 관리자가 확인한 뒤 최대한 빨리 다시 열어 드릴게요. 기다려 주셔서 감사해요.';
function applyAiLock(ai) {
  if (!ai || ai.available !== false) return;
  aiLocked = true;
  const view = $('#appView');
  view.classList.add('ai-locked');
  $('#aiLockMsg').textContent = ai.message || AI_DEFAULT_MSG;
  $('#aiLockAdmin').hidden = state.auth?.user?.role !== 'admin';
  $('#aiLock').hidden = false;
  view.querySelectorAll('input, button, textarea, select').forEach(el => { if (!el.closest('#aiLock')) { el.disabled = true; el.setAttribute('aria-disabled', 'true'); } });
  view.querySelectorAll('a').forEach(el => { if (!el.closest('#aiLock')) { el.setAttribute('aria-disabled', 'true'); el.tabIndex = -1; } });
  $('#settings')?.open && $('#settings').close();
  toast('');
}
function clearAiLock() {
  if (!aiLocked) return; aiLocked = false;
  const view = $('#appView'); view.classList.remove('ai-locked'); $('#aiLock').hidden = true;
  view.querySelectorAll('[aria-disabled="true"]').forEach(el => { el.disabled = false; el.removeAttribute('aria-disabled'); if (el.tagName === 'A') el.removeAttribute('tabindex'); });
  applyTokenLock();
}
// 잠금 후 새로 그려지는 버튼(대화 응답의 선택 버튼 등)도 막는다
new MutationObserver(() => { if (aiLocked) $('#appView').querySelectorAll('button:not([disabled]), input:not([disabled])').forEach(el => { if (!el.closest('#aiLock')) el.disabled = true; }); }).observe(document.getElementById('appView'), { childList: true, subtree: true });
$('#aiLockLogout').onclick = () => { clearAiLock(); endSession('로그아웃했어요.', true); };

// ---- 출발지(최대 5곳): 상단 스와이프 탭으로 고르고, 없으면 말풍선으로 등록을 권한다 ----
let origins = [], originMax = 5, originTipTimer = null, originNudgeTimer = null;
const activeOrigin = () => origins.find(o => o.active) ?? null;
const TIP_FIRST = '어디서 출발하세요? 🚗\n출발지를 등록해 두시면 하루에 한 번, 가까운 바다낚시 포인트와 오늘 오전·오후 날씨를 골라서 먼저 알려 드릴게요. 가는 길·이동 시간까지 함께 챙겨 드려요.\n출발지는 최대 5곳까지 등록할 수 있어요.';
const TIP_MORE = '출발지는 5곳까지 등록해 둘 수 있어요. 위에서 눌러 바로 바꿔 보세요 🙂';
function renderOrigins() {
  const bar = $('#originBar'), box = $('#originChips');
  bar.hidden = !(authed() && state.auth);
  if (bar.hidden) return;
  box.innerHTML = '';
  for (const o of origins) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'origin-chip' + (o.active ? ' active' : ''); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(o.active)); b.title = o.coarse;
    b.innerHTML = '<span aria-hidden="true">📍</span>' + esc(o.label);
    b.onclick = () => o.active ? openOriginDialog() : chooseOrigin(o);
    box.appendChild(b);
  }
  const add = document.createElement('button');
  add.type = 'button'; add.className = 'origin-chip add';
  add.textContent = origins.length ? (origins.length < originMax ? '＋ 출발지 추가' : '편집') : '＋ 출발지 등록';
  add.onclick = openOriginDialog; box.appendChild(add);
  box.querySelector('.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}
async function loadOrigins() {
  if (!authed() || !state.auth) return;
  try { const r = await api('/v1/origins', { timeoutMs: 10000 }); origins = r.origins; originMax = r.max ?? 5; } catch { origins = []; }
  renderOrigins(); nudgeOrigins();
}
function showOriginTip(text) {
  if (aiLocked) return;
  $('#originTipText').textContent = text; $('#originTip').hidden = false;
  clearTimeout(originTipTimer); originTipTimer = setTimeout(hideOriginTip, 15000);
}
// 말풍선 밖을 누르면 바로 닫는다(가리는 시간 최소화)
document.addEventListener('pointerdown', e => { const d = $('#todayTip'); if (d && !d.hidden && !d.contains(e.target) && !(todayAudio && !todayAudio.paused)) hideTodayTip(); }, true);
document.addEventListener('pointerdown', e => { const t = $('#originTip'); if (t && !t.hidden && !t.contains(e.target) && !e.target.closest?.('#originBar')) hideOriginTip(); }, true);
function hideOriginTip() { $('#originTip').hidden = true; clearTimeout(originTipTimer); }
/** 가끔씩 안내: 출발지가 없으면 로그인할 때마다 + 3분 뒤 한 번 더, 1~4곳이면 사흘에 한 번 */
// 체험 → 가입 이어받기: 출발지가 하나도 없을 때, 같은 접속에서 최근 1일 안에 체험 「주소로 찾기」로 고른 출발지(시·군·구·동)가 있으면 그걸 바로 등록하자고 권한다
let trialCarry = null;
async function offerTrialOrigin() {
  try { trialCarry = (await api('/v1/me/trial-origin', { timeoutMs: 8000 })).origin || null; } catch { trialCarry = null; }
  if (!trialCarry || origins.length || !state.auth) return false;
  showOriginTip(`체험에서 고른 출발지 '${trialCarry}'(으)로 등록할까요?\n등록하면 가까운 바다낚시 포인트와 오늘 날씨를 먼저 알려 드려요. 다른 곳이면 '나중에'를 누르고 출발지 관리에서 바꿔 주세요.`);
  $('#originTipAdd').textContent = `'${trialCarry}' 등록하기`;
  return true;
}
$('#originTipAdd').onclick = async () => {
  if (trialCarry && !origins.length) { const text = trialCarry; trialCarry = null; $('#originTipAdd').textContent = '출발지 등록하기'; if (await addOrigin(text)) return; toast('체험 출발지를 등록하지 못했어요. 주소로 다시 찾아 주세요.'); }
  openOriginDialog();
};
function nudgeOrigins() {
  clearTimeout(originNudgeTimer);
  if (!origins.length) {
    offerTrialOrigin().then(offered => { if (!offered && state.auth && !origins.length) showOriginTip(TIP_FIRST); });
    originNudgeTimer = setTimeout(() => { if (state.auth && !origins.length) showOriginTip(TIP_FIRST); }, 180000);
  } else if (origins.length < originMax) {
    const last = Number(localStorage.getItem('gofishing.originTipAt') || 0);
    if (Date.now() - last > 3 * 86400000) { localStorage.setItem('gofishing.originTipAt', String(Date.now())); showOriginTip(TIP_MORE); }
  }
}
async function chooseOrigin(o) {
  try { const r = await api(`/v1/origins/${o.id}/select`, { method: 'POST', body: '{}' }); origins = r.origins; renderOrigins(); toast(`출발지를 ${o.label}(으)로 바꿨어요.`); }
  catch (e) { toast(e.message); }
}
function renderOriginList() {
  $('#originCount').textContent = `${origins.length}/${originMax}`;
  const full = origins.length >= originMax;
  $('#originInput').disabled = full;
  $('#originInput').placeholder = full ? '5곳을 모두 등록했어요. 하나를 지우면 추가할 수 있어요' : '동네·도로명 키워드 입력';
  syncOriginButtons();
  $('#originList').innerHTML = origins.length ? origins.map(o => `<li class="origin-item${o.active ? ' active' : ''}"><div class="origin-item-text"><b>${esc(o.label)}</b>${o.active ? ' <span class="origin-badge">사용 중</span>' : ''}<span>${esc(o.coarse)}</span></div><div class="origin-item-acts">${o.active ? '' : `<button type="button" data-use="${o.id}">사용</button>`}<button type="button" class="danger" data-del="${o.id}" aria-label="${esc(o.label)} 삭제">삭제</button></div></li>`).join('') : '<li class="origin-empty">아직 등록한 출발지가 없어요.</li>';
  $('#originList').querySelectorAll('[data-use]').forEach(b => b.onclick = async () => { const o = origins.find(x => String(x.id) === b.dataset.use); await chooseOrigin(o); renderOriginList(); });
  $('#originList').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const o = origins.find(x => String(x.id) === b.dataset.del); if (!confirm(`'${o.label}' 출발지를 지울까요?`)) return;
    try { const r = await api(`/v1/origins/${o.id}/delete`, { method: 'POST', body: '{}' }); origins = r.origins; renderOrigins(); renderOriginList(); } catch (e) { $('#originFormMsg').textContent = originError(e); }
  });
}
// ---- 다음(카카오) 우편번호 서비스: 도로명·지번 주소 검색. 키 없이 쓰는 공개 스크립트를 처음 열 때만 불러온다. ----
let postcodeLoading = null;
function loadPostcode() {
  if (window.daum?.Postcode) return Promise.resolve();
  return postcodeLoading ??= new Promise((ok, no) => {
    const urls = ['https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js', 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js'];
    const tryNext = i => { if (i >= urls.length) { postcodeLoading = null; return no(new Error('주소 검색을 불러오지 못했어요. 동네 이름으로 입력해 주세요.')); }
      const s = document.createElement('script'); s.src = urls[i]; s.async = true; s.onload = () => ok(); s.onerror = () => { s.remove(); tryNext(i + 1); }; document.head.appendChild(s); };
    tryNext(0);
  });
}
async function openPostcode(query = '') {
  const msg = $('#originFormMsg');
  try { await loadPostcode(); } catch (e) { msg.textContent = e.message; return; }
  const wrap = $('#postcodeWrap'), box = $('#postcodeBox'); box.innerHTML = ''; wrap.hidden = false;
  new window.daum.Postcode({
    width: '100%', height: '100%',
    oncomplete: d => {
      // 서버에는 시·도 시·군·구 읍·면·동까지만 보낸다(도로명·건물번호는 보내지도 저장하지도 않음)
      const town = d.bname1 || d.bname || '';
      const coarse = [d.sido, d.sigungu, town].filter(Boolean).join(' ');
      wrap.hidden = true; box.innerHTML = '';
      $('#originInput').value = d.roadAddress || d.jibunAddress || coarse;
      setPicked(coarse);   // 바로 등록하지 않고, 선택 결과를 보여 준 뒤 '추가'를 눌러 등록
    }
  }).embed(box, { q: query, autoClose: false });
  wrap.scrollIntoView({ block: 'nearest' });
}
// 출발지 등록 절차: ① 키워드 입력 → ② 주소 찾기(검색 결과에서 선택) → ③ 추가. 선택 전에는 '추가'가 꺼져 있다.
function syncOriginButtons() {
  const full = origins.length >= originMax;
  $('#postcodeOpen').disabled = full || !$('#originInput').value.trim();
  $('#originAddBtn').disabled = full || !pickedOrigin;
}
function setPicked(coarse) {
  pickedOrigin = coarse || null;
  $('#originPicked').hidden = !pickedOrigin; $('#originPickedText').textContent = pickedOrigin ?? '';
  syncOriginButtons();
  if (pickedOrigin) $('#originAddBtn').focus();
}
$('#originInput').addEventListener('input', () => { if (pickedOrigin) setPicked(null); else syncOriginButtons(); });
$('#postcodeOpen').onclick = e => { e.preventDefault(); const q = $('#originInput').value.trim(); $('#originFormMsg').textContent = ''; if (!q) { $('#originFormMsg').textContent = '찾을 동네나 도로명을 먼저 입력해 주세요.'; return; } openPostcode(q); };
$('#originAddBtn').onclick = async () => { if (!pickedOrigin) { $('#originFormMsg').textContent = '주소 찾기에서 주소를 먼저 선택해 주세요.'; return; } if (await addOrigin(pickedOrigin, true)) setPicked(null); };
$('#postcodeClose').onclick = () => { $('#postcodeWrap').hidden = true; $('#postcodeBox').innerHTML = ''; };
const originError = e => e.status === 404 && !e.code ? '출발지 기능이 아직 서버에 적용되지 않았어요. 관리자가 서버를 업데이트하면 바로 쓸 수 있어요.' : e.message;
async function addOrigin(text, fromSearch = false) {
  const input = $('#originInput'), btn = $('#originAddBtn'), msg = $('#originFormMsg');
  btn.disabled = true; btn.textContent = '찾는 중…'; msg.textContent = '';
  try {
    const r = await api('/v1/origins', { method: 'POST', body: JSON.stringify({ text }) });
    const wasEmpty = !origins.length;
    origins = r.origins; input.value = ''; renderOrigins(); renderOriginList();
    toast(`'${r.origin.label}'을(를) 출발지로 등록했어요.`);
    if (wasEmpty) { hideOriginTip(); showNearby(); }  // 첫 출발지를 등록하면 바로 주변 포인트를 추천
    return true;
  } catch (err) {
    // 주소처럼 보이는데 못 찾았으면 주소 검색을 바로 열어 고를 수 있게 한다
    msg.textContent = originError(err);
    return false;
  } finally { btn.textContent = '추가'; renderOriginList(); }
}
function openOriginDialog() { hideOriginTip(); setPicked(null); $('#originInput').value = ''; $('#originFormMsg').textContent = ''; $('#postcodeWrap').hidden = true; $('#postcodeBox').innerHTML = ''; renderOriginList(); $('#originDialog').showModal(); if (origins.length < originMax) setTimeout(() => $('#originInput').focus(), 50); }
$('#originDialogClose').onclick = () => { $('#postcodeWrap').hidden = true; $('#postcodeBox').innerHTML = ''; $('#originDialog').close(); };
$('#originTipClose').onclick = hideOriginTip;
$('#originForm').addEventListener('submit', async e => {
  e.preventDefault(); // 엔터 = 주소 찾기(키워드 그대로 등록하지 않음)
  $('#postcodeOpen').click();
});

// 답변을 기다리는 동안 새 질문은 받지 않는다(답변이 섞이거나 질문 한도가 두 번 차감되는 것 방지)
let sending = false;
async function send(text, extra = {}) {
  if (aiLocked) return;
  if (tokenLocked) { toast(TOKEN_EMPTY_MSG); return; }   // 오늘 토큰을 다 쓰면 질문을 보내지 않는다
  if (sending) { toast('앞 질문의 답변을 준비하고 있어요. 잠시만 기다려 주세요.'); return; }
  text = String(text || '').trim(); if (!text) return;
  showTab('chat');
  hideOriginTip(); hideTodayTip(); sending = true; const sendBtn = $('#composer button[type=submit]'); if (sendBtn) sendBtn.disabled = true;
  qAnchor = null; const qEl = bubble('user', esc(text));
  const t = document.createElement('div'); t.className = 'typing'; t.textContent = '오늘의낚시가 공공데이터를 조회하고 있어요…'; chat.appendChild(t); scroll();
  try {
    const r = await api('/v1/chat', { method: 'POST', body: JSON.stringify({ ...(authed() ? { message: text, client: 'pages', ...(activeOrigin() ? { originLabel: activeOrigin().coarse } : {}) } : { sessionId: SID, message: text, client: 'pages' }), ...extra }) });
    t.remove();
    if (!authed() && r.sessionId && r.sessionId !== SID) { SID = r.sessionId; localStorage.setItem('gofishing.session', SID); }
    if (r.session) syncExpiry(r.session.remainingSec);
    if (r.usage) renderUsage(r.usage);
    if (r.ai) applyAiLock(r.ai);
    slots = r.slots || slots; renderChips();
    const before = chat.children.length;
    qAnchor = qEl; r.messages.forEach(renderMessage);
    tagTokens(before);
    requestAnimationFrame(() => pinQuestion(qEl));
  } catch (e) {
    t.remove();
    if (e.status === 401) return;                       // 자동 로그아웃 처리됨
    if (e.code === 'AI_CREDIT_EXHAUSTED') { applyAiLock({ available: false, message: e.message }); return; }
    if (e.status === 429) { bubble('bot', md(`⏳ ${e.message}`)); if (e.usage) renderUsage({ today: { messages: e.usage.messages, tokens: e.usage.tokens } }); return; }
    if (e.status === 403) { bubble('bot', md(e.message)); return; }
    bubble('bot', md(e.friendly ? e.message : `서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요. (${e.message})`));
  } finally {
    sending = false; const sb = $('#composer button[type=submit]'); if (sb && !aiLocked && !tokenLocked) sb.disabled = false;
  }
}
$('#composer').addEventListener('submit', e => { e.preventDefault(); const v = $('#msg').value; $('#msg').value = ''; $('#msg').dispatchEvent(new Event('input')); send(v); });

// ---- 브리핑 ----
function list(items, fmt, cls = '') { return items?.length ? `<ul class="list ${cls}">${items.map(fmt).join('')}</ul>` : '<div class="sub">결과 없음</div>'; }
// ---- 브리핑 추가 공공데이터(v1.9.0): 조위 곡선·해와 달·부이 실황·선박운항지수·기상청 통보문 ----
const SHIP_CLS = { 매우좋음: 'PASS', 좋음: 'PASS', 보통: 'REVIEW_REQUIRED', 나쁨: 'PASS_WITH_CAUTION', 매우나쁨: 'HARD_BLOCK' };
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
function marineCard(b) {
  const s = b.sea, parts = [];
  const chart = tideChart(s.tideLevel, s.tide?.events, b.date);
  if (chart) parts.push(`<div class="mc-block"><div class="mc-title">🌊 물때·조위 <span class="sub">${esc(s.tideLevel.stationName)} 조위관측소 · 선 예측${s.tideLevel.hourly.some(x => x.observedCm != null) ? ' · 점 실측' : ''}</span></div>${chart}</div>`);
  const sun = s.sun ?? {};
  if (sun.sunrise) parts.push(`<div class="mc-block"><div class="mc-title">☀️ 해와 달 <span class="sub">${esc(sun.method ?? '')}${sun.location ? ' · ' + esc(sun.location) + ' 기준' : ''}</span></div><div class="mc-grid">
    <div><span>일출</span><b>${esc(sun.sunrise)}</b></div><div><span>일몰</span><b>${esc(sun.sunset ?? '-')}</b></div>
    ${sun.civilDawn ? `<div><span>새벽 밝아짐</span><b>${esc(sun.civilDawn)}</b></div><div><span>저녁 어두워짐</span><b>${esc(sun.civilDusk ?? '-')}</b></div>` : ''}
    ${'moonrise' in sun ? `<div><span>월출</span><b>${esc(sun.moonrise ?? '없음')}</b></div><div><span>월몰</span><b>${esc(sun.moonset ?? '없음')}</b></div>` : ''}</div></div>`);
  if (s.buoy) { const o = s.buoy; parts.push(`<div class="mc-block"><div class="mc-title">📡 지금 바다(부이 실측) <span class="sub">${esc(o.name)} ${o.distanceKm}km · ${esc(String(o.observedAt).slice(11, 16))} 관측</span></div><div class="mc-grid">
    <div><span>파고</span><b>${o.wave ?? '-'}m</b></div><div><span>파주기</span><b>${o.wavePeriod ?? '-'}초</b></div><div><span>풍속(순간)</span><b>${o.wind ?? '-'}(${o.gust ?? '-'})m/s</b></div>
    <div><span>수온</span><b>${o.waterTemp != null ? o.waterTemp.toFixed(1) : '-'}°C</b></div><div><span>기온</span><b>${o.airTemp ?? '-'}°C</b></div><div><span>유속</span><b>${o.current ?? '-'}cm/s</b></div></div></div>`); }
  if (s.ship) parts.push(`<div class="mc-block"><div class="mc-title">⛵ 선박운항지수 <span class="sub">${esc(s.ship.name)} ${esc(s.ship.kind)}${s.ship.distanceKm != null ? ` ${s.ship.distanceKm}km` : ''} ${s.ship.lastDate ? ` · ${esc(String(s.ship.lastDate).slice(5).replace('-', '.'))}까지 제공` : ''}</span></div><div class="mc-ship">${s.ship.slots.map(x => `<div><span>${esc(x.slot)}</span><span class="badge b-${SHIP_CLS[x.grade] ?? 'REVIEW_REQUIRED'}">${esc(x.grade)}</span>${x.wave != null || x.wind != null ? `<small>${[x.wave != null ? `파고 ${x.wave}m` : '', x.wind != null ? `바람 ${x.wind}m/s` : ''].filter(Boolean).join(' · ')}</small>` : ''}</div>`).join('')}</div></div>`);
  if (s.forecastText) { const d = Number(String(b.date).slice(8)); const day = s.forecastText.days.find(x => x.label.includes(`${d}일`));
    parts.push(`<div class="mc-block"><div class="mc-title">📝 기상청 예보 통보문 <span class="sub">${esc(String(s.forecastText.issuedAt).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$2.$3 $4:$5'))} 발표</span></div>${s.forecastText.summary ? `<p class="mc-text"><b>종합</b> ${esc(s.forecastText.summary)}</p>` : ''}${day ? `<p class="mc-text"><b>${esc(day.label)}</b> ${esc(day.text)}</p>` : ''}</div>`); }
  return parts.length ? `<div class="card sec marine"><h4>■ 물때·해와 달·해상 상황</h4>${parts.join('')}</div>` : '';
}
function renderBriefing(b) {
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
  const routes = b.routes ? `<table class="routes"><tr><th>경로</th><th>거리·시간</th><th>통행료</th><th>${esc(b.routes.fuel?.type ?? '연료')}비</th></tr>
      ${b.routes.options.map(o => o.km != null ? `<tr><td>${esc(o.name)}<div class="sub">${esc((o.via || []).slice(0, 5).join(' → '))}</div></td><td>${o.km}km<br>${o.minutes}분</td><td>${won(o.toll)}</td><td>${won(o.cost?.energy)}<div class="sub">왕복≈${won(o.cost?.roundTripEstimate)}</div></td></tr>` : `<tr><td>${esc(o.name)}</td><td colspan="3" class="sub">${esc(o.message ?? '조회 실패')}</td></tr>`).join('')}</table>
      <div class="sub">${esc(b.routes.note)}${b.routes.fuel?.price ? ` · ${esc(b.routes.fuel.type)} ${esc(b.routes.fuel.scope)} ${Math.round(b.routes.fuel.price).toLocaleString('ko-KR')}원/L(오피넷)` : ''}${b.routes.fuel?.note ? ' · ' + esc(b.routes.fuel.note) : ''} · 연비 ${esc(b.routes.fuel?.efficiency ?? '')}</div>
      <div class="links"><a class="link-btn" href="${esc(b.routes.links.naverWeb)}" target="_blank" rel="noopener"><span aria-hidden="true">🗺️</span>네이버지도 길찾기<b aria-hidden="true">↗</b></a><a class="link-btn nmap-app" href="${esc(b.routes.links.naverApp)}" data-web="${esc(b.routes.links.naverWeb)}"><span aria-hidden="true">📱</span>네이버지도 앱으로 길안내<b aria-hidden="true">↗</b></a></div>`
    : '<div class="sub">출발지를 알려 주시면 고속도로·일반도로 경로와 통행료·유류비를 계산해요.</div>';
  const traffic = b.traffic ? (b.traffic.events.length ? list(b.traffic.events.slice(0, 5), e => `<li><span>${esc(e.type)}·${esc(e.detail)} · ${esc(e.road)} ${esc(e.start ?? '')}</span><span class="m">${esc(e.message)}</span></li>`, 'stack') : '<div class="sub">경로 주변 돌발상황 없음</div>') + `<div class="sub">${esc(b.traffic.note ?? '')}</div>` : '';
  const nearby = b.nearby.map(n => `<div class="nb-cat"><div class="nb-cat-head"><b>${esc(n.title)}</b>${n.radiusM ? `<span class="nb-cat-r">반경 ${n.radiusM / 1000}km${n.widened ? ' (확장 검색)' : ''}</span>` : ''}</div>
      ${n.status !== 'ok' ? `<div class="sub st-error">${esc(n.message ?? n.status)}</div>` : list(n.items.slice(0, 3), i => `<li><a href="${esc(i.url ?? '#')}" target="_blank" rel="noopener">${esc(i.name)}</a><span class="m">${i.price ? won(i.price) + ' · ' : ''}${i.distanceM != null ? (i.distanceM >= 1000 ? (i.distanceM / 1000).toFixed(1) + 'km' : i.distanceM + 'm') : ''}${i.phone ? ' · ' + esc(i.phone) : ''}</span></li>`)}</div>`).join('');
  const er = b.emergency?.name ? `<b>${esc(b.emergency.name)}</b> · ${b.emergency.distanceKm}km${b.emergency.phone ? `<div class="links"><a class="link-btn tel" href="tel:${esc(b.emergency.phone)}"><span aria-hidden="true">📞</span>전화 걸기 ${esc(b.emergency.phone)}</a></div>` : ''}<div class="sub">${esc(b.emergency.note)}</div>` : `<div class="sub">${esc(b.emergency?.message ?? '')}</div>`;
  const srcs = b.sources.map(x => `<span class="st-${esc(x.status)}">● ${esc(x.provider)}(${esc(x.status)})</span>`).join('');
  $('#brief').innerHTML = `
    <div class="card"><h3>${esc(b.point.name)} ${badge(b.safety.gate)}</h3><div class="sub">${esc(b.point.region)} ${esc(b.point.district)} · ${esc(b.dateLabel)} · ${esc(s.tier?.badge ?? '')}</div>
      ${b.safety.reasons.length ? `<ul class="list" style="margin-top:6px">${b.safety.reasons.map(r => `<li><span>${esc(r.text)}</span></li>`).join('')}</ul>` : ''}<div class="sub" style="margin-top:4px">${esc(b.safety.note)}</div></div>
    <div class="card sec"><h4>■ 바다 (${esc(b.dateLabel)})</h4><div class="metrics">${metrics}</div>
      <div class="sub" style="margin-top:6px">특보: ${esc(warn)}${s.warnings?.issuedAt ? ` (특보현황 발표 ${esc(String(s.warnings.issuedAt).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3 $4:$5'))})` : ''}</div>
      ${s.observation ? `<div class="sub">실측: ${esc(s.observation.name)}(${s.observation.distanceKm}km) 파고 ${s.observation.wave ?? '-'}m · 풍속 ${s.observation.wind ?? '-'}m/s · ${esc(s.observation.observedAt)}</div>` : ''}
      ${tide ? `<div style="margin-top:6px" class="sub">조석(${esc(s.tide.station)})</div><ul class="list">${tide}</ul>` : ''}
      ${mid ? `<div style="margin-top:6px" class="sub">중기예보(발표 ${esc(String(s.mid.tmFc).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3 $4:$5'))})</div><ul class="list">${mid}</ul>` : ''}
      <div class="sub" style="margin-top:6px">일출 ${esc(s.sun?.sunrise ?? '-')} · 일몰 ${esc(s.sun?.sunset ?? '-')} (${esc(s.sun?.method ?? '')})${b.point.mapping?.indexPlace ? ` · 지수 해역: ${esc(b.point.mapping.indexPlace.name)}(${b.point.mapping.indexPlace.distanceKm}km)` : ''}</div></div>
    ${marineCard(b)}
    <div class="card sec"><h4>■ 포인트 정보</h4><dl class="kv"><dt>어종·장르</dt><dd>${esc(b.point.headline_species)}${b.point.methods?.length ? ' / ' + esc(b.point.methods.join('·')) : ''}</dd><dt>유형·난이도</dt><dd>${esc(b.point.type)} · ${esc(b.point.difficulty)}${b.point.family_friendly ? ' · 가족 적합' : ''}</dd>
      <dt>특징·주의</dt><dd>${esc(b.point.cautions)}</dd><dt>허용 여부</dt><dd>${esc(b.point.restriction_status)} — ${esc(b.point.restriction_note)}</dd>${b.point.walk_note ? `<dt>도보</dt><dd>${esc(b.point.walk_note)}</dd>` : ''}
      <dt>차량 목적지</dt><dd>${esc(b.point.access?.label ?? '미정')}</dd></dl></div>
    <div class="card sec map"><h4>■ 지도 (네이버)</h4><img alt="포인트 지도" data-auth-src="${esc(b.map.staticUrl)}"><div class="sub">P 낚시 자리 · C 차량 목적지 · S 출발지(약 100m 단위)</div></div>
    <div class="card sec"><h4>■ 가는 길 ${b.origin ? '(' + esc(b.origin.coarse) + ' 출발)' : ''}</h4>${routes}${traffic ? `<div style="margin-top:8px" class="sub"><b class="sec-label">실시간 돌발(ITS)</b></div>${traffic}` : ''}</div>
    <div class="card sec"><h4>■ 주변 정보</h4>${nearby}</div>
    <div class="card sec"><h4>■ 가장 가까운 응급실</h4>${er}</div>
    <div class="card sec"><h4>■ 안전 체크</h4><ul class="list check">${b.checklist.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>
    <div class="card src"><b>출처·수집 상태</b><br>${srcs}<div class="disc">${esc(b.disclaimer)}</div></div>
    ${SAFETY_NOTE}`;
  $('#brief').querySelectorAll('img[data-auth-src]').forEach(img => loadAuthImage(img, img.dataset.authSrc));
}

// ---- 포인트 탭 ----
async function loadPoints() {
  const region = slots.region || '부산';
  $('#points').innerHTML = '<p class="sub">불러오는 중…</p>';
  try {
    const r = await api('/v1/points?region=' + encodeURIComponent(region));
    const row = (p, i) => `<div class="prow" data-msg="${esc(p.name)} 안내해줘"><div class="t"><span>${esc(p.name)}</span><span class="sub">${esc(p.type)}</span></div><div class="d">${esc(p.district)}</div><div class="c">${esc(p.headline_species ?? '')}</div>${tapCta('이 포인트 안내받기')}</div>`;
    $('#points').innerHTML = `${tapHint('포인트를 누르면 대화 화면에서 날씨·물때·가는 길을 안내해 드려요')}<div class="card"><h3>${esc(region)} 검증 포인트 (${r.verified.length})</h3><div class="ptable">${r.verified.map(row).join('') || '<div class="sub">아직 없음</div>'}</div></div>
      <div class="card" style="margin-top:10px"><h3>국립해양조사원 지수 해역 (${r.official.length})</h3><div class="sub">해역 대표 좌표 · 낚시 자리는 현장 확인</div><div class="ptable">${r.official.map(row).join('')}</div></div>`;
    $('#points').querySelectorAll('.prow').forEach(p => p.onclick = () => send(p.dataset.msg));
    tappable($('#points'), '.prow', p => `${p.querySelector('.t span').textContent} 안내받기`);
  } catch (e) { $('#points').innerHTML = `<p class="sub">${esc(e.message)}</p>`; }
}

// ---- 설정 ----
async function openSettings() {
  $('#serverSettingsLink').hidden = true;
  if (state.auth?.token) {
    try { const me = await api('/v1/auth/me'); $('#serverSettingsLink').hidden = !(me.role === 'admin' && !me.mustChangePassword); } catch { return; }
  }
  const a = state.auth;
  $('#accountBox').hidden = !(authed() && a);
  $('#resetSession').hidden = authed();
  if (a) { $('#accountInfo').textContent = `${a.user.displayName}(${a.user.loginId}) · ${({ admin: '관리자', tester: '내부 테스터', user: '베타 테스터' })[a.user.role] ?? a.user.role} · 남은 시간 ${Math.floor(remaining() / 60)}분 ${remaining() % 60}초`; $('#adminLink').hidden = a.user.role !== 'admin'; }
  $('#settings').showModal();
}
$('#btnSettings').onclick = openSettings;
// 로그아웃: 확인 팝업 먼저(확인 = 로그아웃 후 로그인 화면, 취소 = 로그인된 메인 화면 그대로)
$('#btnLogout').onclick = () => {
  const role = state.auth?.user?.role, d = $('#logoutDialog');
  if ($('#settings').open) $('#settings').close();
  // 이용 조건(로그인 횟수·이용 시간·자동 로그아웃·하루 AI 사용량)을 계정 한도 값으로 짧게 안내
  $('#logoutMsg').textContent = logoutText(role);
  d.returnValue = 'cancel';
  d.onclose = () => { if (d.returnValue === 'ok') endSession('로그아웃했어요.', true); else markActive?.(); };
  d.showModal();
};
$('#btnPw').onclick = () => { $('#settings').close(); openPw(false); };
// 내 기록 지우기(처리방침의 삭제 요청을 스스로): 「삭제」를 입력해야 실행, 내 계정 기록만 지우고 계정은 남김
$('#btnPurge').onclick = () => { $('#settings').close(); $('#purgeConfirm').value = ''; $('#purgeMsg').textContent = ''; $('#purgeDialog').showModal(); setTimeout(() => $('#purgeConfirm').focus(), 50); };
$('#purgeCancel').onclick = () => $('#purgeDialog').close();
$('#purgeForm').addEventListener('submit', async e => {
  e.preventDefault();
  if ($('#purgeConfirm').value.trim() !== '삭제') { $('#purgeMsg').textContent = "'삭제'를 그대로 입력해 주세요"; return; }
  $('#purgeOk').disabled = true;
  try {
    const r = await api('/v1/me/purge', { method: 'POST', body: JSON.stringify({ confirm: '삭제' }) });
    $('#purgeDialog').close();
    chat.innerHTML = ''; $('#brief').innerHTML = BRIEF_EMPTY; slots = {}; renderChips(); origins = []; renderOrigins(); welcome();
    toast(`내 기록을 지웠어요(대화 ${r.deleted.messages}건·출발지 ${r.deleted.origins}곳·의견 ${r.deleted.opinions}건).`);
  } catch (err) { $('#purgeMsg').textContent = err.message; }
  finally { $('#purgeOk').disabled = false; }
});
$('#resetSession').onclick = () => { SID = crypto.randomUUID?.() ?? String(Date.now()); localStorage.setItem('gofishing.session', SID); chat.innerHTML = ''; slots = {}; renderChips(); $('#settings').close(); welcome(); };

// ---- 오늘의 추천 말풍선: 내가 찾아본 포인트 중 한 곳을 오늘 예보로 짧게(무작위). 음성은 버튼을 눌렀을 때만 재생. ----
// ---- 하단 '의견' 탭: 별점(선택)+의견 500자 ----
let opinionRating = null;
function setOpinionRating(v) {
  opinionRating = opinionRating === v ? null : v;
  document.querySelectorAll('.op-star').forEach(b => { const on = opinionRating && Number(b.dataset.v) <= opinionRating; b.classList.toggle('on', !!on); b.setAttribute('aria-checked', String(Number(b.dataset.v) === opinionRating)); });
}
function resetOpinionMsg() { $('#opinionMsg').textContent = ''; $('#opinionMsg').className = 'login-msg'; $('#opinionSend').disabled = false; }
document.querySelectorAll('.op-star').forEach(b => b.onclick = () => setOpinionRating(Number(b.dataset.v)));
$('#opinionText').addEventListener('input', () => { $('#opinionCount').textContent = `${$('#opinionText').value.length}/500`; });
$('#opinionForm').addEventListener('submit', async e => {
  e.preventDefault();
  const text = $('#opinionText').value.trim(), m = $('#opinionMsg'), btn = $('#opinionSend');
  if (!text) { m.textContent = '의견을 한 줄이라도 적어 주세요.'; return; }
  btn.disabled = true; m.textContent = '';
  try {
    await api('/v1/opinions', { method: 'POST', body: JSON.stringify({ rating: opinionRating, text }) });
    $('#opinionText').value = ''; $('#opinionCount').textContent = '0/500'; opinionRating = 1; setOpinionRating(1);
    resetOpinionMsg(); showTab('chat'); toast('소중한 의견 감사해요! 꼼꼼히 읽고 더 나은 오늘의낚시로 보답할게요. 🙏');
  } catch (err) { m.textContent = err.message || '의견을 보내지 못했어요. 잠시 뒤 다시 시도해 주세요.'; }
  finally { btn.disabled = false; }
});

// ---- 입력칸 오른쪽 ⓧ: 값이 있을 때만 보이고, 누르면 지운 뒤 그 칸에 다시 포커스 ----
// 비밀번호 보기/숨기기(지우기 버튼 왼쪽에 함께 둠). 로그인 화면을 다시 열면 항상 숨김으로 돌아간다
function setPwVisible(on) {
  const inp = $('#loginPw'), b = $('#loginPwEye'); if (!inp || !b) return;
  inp.type = on ? 'text' : 'password';
  b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-label', on ? '비밀번호 숨기기' : '비밀번호 보기'); b.classList.toggle('on', on);
}
$('#loginPwEye')?.addEventListener('mousedown', e => e.preventDefault()); // 포커스 유지(키보드가 닫히지 않게)
$('#loginPwEye')?.addEventListener('click', () => { setPwVisible($('#loginPw').type === 'password'); $('#loginPw').focus(); });
document.querySelectorAll('input[data-clearable]').forEach(inp => {
  const btn = inp.parentElement.querySelector('.clear-btn'); if (!btn) return;
  const sync = () => { btn.hidden = !inp.value; };
  ['input', 'change', 'focus'].forEach(ev => inp.addEventListener(ev, sync));
  setTimeout(sync, 300); // 비밀번호 관리자의 자동 입력 반영
  btn.addEventListener('mousedown', e => e.preventDefault()); // 포커스가 빠져 키보드가 닫히지 않게
  btn.onclick = () => { inp.value = ''; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.focus(); };
});

// ---- 로그인 위치: 브라우저가 위치 허용을 묻고, 허용한 경우만 세션당 1회 저장(서버에서 약 100m 단위로 반올림) ----
function recordLoginLocation() {
  const sid = state.auth?.token?.slice(-12); if (!sid || sessionStorage.getItem('gofishing.locAsked') === sid) return;
  sessionStorage.setItem('gofishing.locAsked', sid);
  const post = body => api('/v1/auth/location', { method: 'POST', body: JSON.stringify(body), timeoutMs: 10000 }).catch(() => {});
  if (!navigator.geolocation) return post({ status: 'unavailable' });
  navigator.geolocation.getCurrentPosition(
    p => post({ status: 'granted', lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
    e => post({ status: e.code === 1 ? 'denied' : 'unavailable' }),
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
}

// ---- 내 대화 기록(서버가 보관 중인 대화) ----
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const kst = iso => { const d = new Date(new Date(iso).getTime() + 9 * 3600e3); return { date: `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}(${WD[d.getUTCDay()]})`, time: d.toISOString().slice(11, 16) }; };
async function loadHistory() {
  const box = $('#history'); if (!state.auth) return;
  box.innerHTML = '<p class="empty">대화 기록을 불러오는 중이에요…</p>';
  try {
    const { sessions } = await api('/v1/me/history', { timeoutMs: 15000 });
    if (!sessions.length) { box.innerHTML = '<p class="empty">아직 저장된 대화가 없어요. 대화 탭에서 궁금한 바다를 물어보세요!</p>'; return; }
    box.innerHTML = sortNewest(sessions, s => s.startedAt, s => s.id ?? s.sessionId).map((s, i) => { const t = kst(s.startedAt), q = s.messages.filter(m => m.role === 'user').length;
      return `<details class="hist-sess"${i === 0 ? ' open' : ''}><summary><span><b>${esc(t.date)}</b> ${esc(t.time)} 로그인</span><span class="hist-n">질문 ${q}개</span></summary><div class="hist-msgs">${s.messages.map(m => m.role === 'user'
        ? `<div class="msg user">${esc(m.content)}</div><div class="hist-re"><span>${esc(kst(m.at).time)}</span><button type="button" data-ask="${esc(m.content)}">다시 묻기</button></div>`
        : `<div class="msg bot">${md(m.content)}</div>`).join('')}</div></details>`; }).join('') + '<p class="hist-hint">대화는 서비스 개선과 운영을 위해 보관돼요.</p>';
    box.querySelectorAll('[data-ask]').forEach(b => b.onclick = () => { showTab('chat'); send(b.dataset.ask); });
  } catch (e) { box.innerHTML = `<p class="empty">대화 기록을 불러오지 못했어요. ${esc(e.message || '')}</p>`; }
}
$('#btnHistory').onclick = () => showTab('history');
// 빈 브리핑 화면의 '포인트 고르러 가기'
$('#brief').addEventListener('click', e => { const b = e.target.closest('[data-go]'); if (b) showTab(b.dataset.go); });
$('#btnHistory2').onclick = () => { $('#settings').close(); showTab('history'); };
$('#historyBack').onclick = () => showTab('chat');

// ---- 하루 한 번 추천 말풍선: 대화 기록 → 없으면 출발지 주변 ----
const dailyKey = () => 'gofishing.dailyAt.' + (state.auth?.user?.id ?? '');
async function showDailyTip() {
  if (!state.auth || aiLocked || localStorage.getItem(dailyKey()) === kstToday()) return false;
  try {
    const t = await api('/v1/suggest/daily', { timeoutMs: 30000 });
    if (!t?.available || aiLocked || !state.auth) return false;
    localStorage.setItem(dailyKey(), kstToday());
    todayTipData = t;
    $('#todayTipBadge').textContent = `🎣 오늘의 추천 · ${t.basisLabel}`;
    $('#todayTipText').textContent = t.text;
    $('#todayTipSrc').textContent = t.source ? '출처: ' + t.source : '';
    $('#todayTipVoice').hidden = !(t.voice && t.speechId); $('#todayTipVoice').textContent = '🔊 듣기'; $('#todayTipVoice').disabled = false;
    $('#todayTipMore').hidden = !t.actions?.length;
    $('#todayTipNearby').hidden = !(t.basis === 'origin' && t.more);
    if (todayAudioUrl) { URL.revokeObjectURL(todayAudioUrl); todayAudioUrl = null; todayAudio = null; }
    $('#todayTip').hidden = false;
    return true;
  } catch { return false; }
}

// ---- 출발지 주변 포인트 추천(첫 출발지 등록 때·말풍선의 '주변 더 보기') ----
const GATE_TEXT = { PASS: '출조 무난', PASS_WITH_CAUTION: '주의', REVIEW_REQUIRED: '판단 보류', HARD_BLOCK: '쉬어 가세요' };
const nearbyKey = () => 'gofishing.nearbyAt.' + (state.auth?.user?.id ?? '');
const kstToday = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
/** 오늘 아직 안 보여 줬으면 주변 추천을 대화에 띄운다. 띄웠으면 true */
async function showNearby(force = false) {
  if (!state.auth || aiLocked || (!force && localStorage.getItem(nearbyKey()) === kstToday())) return false;
  const wait = bubble('bot typing-note', '📍 출발지 주변 포인트와 오늘 날씨를 살펴보는 중이에요…');
  try {
    const r = await api('/v1/suggest/nearby', { timeoutMs: 30000 });
    wait.remove();
    if (!state.auth) return false;
    if (!r?.available) { if (r?.reason === 'no-points' && r.text) { bubble('bot', esc(r.text)); localStorage.setItem(nearbyKey(), kstToday()); return true; } return false; }
    localStorage.setItem(nearbyKey(), kstToday());
    const items = r.items.map(i => {
      const line = [i.am ? `<span class="nb-slot">오전</span> ${esc(i.am)}` : '', i.pm ? `<span class="nb-slot">오후</span> ${esc(i.pm)}` : ''].filter(Boolean).join('<br>') || '<span class="sub">오늘 예보를 아직 받지 못했어요</span>';
      const click = i.gate !== 'HARD_BLOCK';
      return `<${click ? 'button type="button"' : 'div'} class="item nb-item" ${click ? `data-nb="${esc(i.id)}"` : ''}><div class="nb-head"><span class="rank">${i.rank}</span><b>${esc(i.name)}</b><span class="nb-dist">${i.distanceKm}km</span><span class="badge b-${esc(i.gate)}">${esc(GATE_TEXT[i.gate] ?? i.verdict)}</span></div><div class="nb-wx">${line}</div>${click ? tapCta('이 포인트 안내받기') : ''}</${click ? 'button' : 'div'}>`;
    }).join('');
    const card = node(`<h3>📍 ${esc(r.origin.label)} 주변 오늘의 포인트</h3><p class="nb-intro">${esc(r.text).replace(/\n/g, '<br>')}</p>${items}${r.source ? `<p class="src">출처: ${esc(r.source)} · 반경 ${r.radiusKm}km · 출입·낚시 허용은 현장 안내판을 꼭 확인해 주세요</p>` : ''}`, 'card top3 nearby');
    tappable(card, '[data-nb]');
    card.querySelectorAll('[data-nb]').forEach(b => b.onclick = () => { const a = r.actions.find(x => x.pointId === b.dataset.nb); if (a) send(a.message, { pointId: a.pointId, date: a.date }); });
    return true;
  } catch { wait.remove(); return false; }
}

let todayTipData = null, todayAudio = null, todayAudioUrl = null;
function hideTodayTip() { $('#todayTip').hidden = true; if (todayAudio) { todayAudio.pause(); } }
async function showTodayTip() {
  try {
    const t = await api('/v1/suggest/today', { timeoutMs: 20000 });
    if (!t?.available || aiLocked || !state.auth) return;
    todayTipData = t;
    $('#todayTipText').textContent = t.text;
    $('#todayTipSrc').textContent = (t.source ? '출처: ' + t.source + ' · ' : '') + '내가 찾아본 포인트 기준';
    $('#todayTipVoice').hidden = !(t.voice && t.speechId); $('#todayTipVoice').textContent = '🔊 듣기'; $('#todayTipVoice').disabled = false;
    $('#todayTipMore').hidden = !t.actions?.length;
    if (todayAudioUrl) { URL.revokeObjectURL(todayAudioUrl); todayAudioUrl = null; todayAudio = null; }
    $('#todayTip').hidden = false;
  } catch { /* 부가 기능: 실패하면 보이지 않음 */ }
}
$('#todayTipClose').onclick = hideTodayTip;
$('#todayTipNearby').onclick = () => { hideTodayTip(); showTab('chat'); showNearby(true); };
$('#todayTipMore').onclick = () => { const a = todayTipData?.actions?.[0]; hideTodayTip(); if (a) send(a.message, { pointId: a.pointId, date: a.date }); };
$('#todayTipVoice').onclick = async () => {
  const b = $('#todayTipVoice');
  if (todayAudio && !todayAudio.paused) { todayAudio.pause(); todayAudio.currentTime = 0; b.textContent = '🔊 듣기'; return; }
  if (!todayAudio) {
    b.disabled = true; b.textContent = '불러오는 중…';
    try {
      const r = await fetch(state.api + '/v1/tts/' + todayTipData.speechId, { headers: { Authorization: 'Bearer ' + state.auth.token }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || '음성을 불러오지 못했어요'); }
      todayAudioUrl = URL.createObjectURL(await r.blob()); todayAudio = new Audio(todayAudioUrl);
      todayAudio.onended = () => { b.textContent = '🔊 다시 듣기'; };
    } catch (e) { b.disabled = false; b.textContent = '🔊 듣기'; toast(e.message); return; }
    b.disabled = false;
  }
  try { await todayAudio.play(); b.textContent = '⏹ 멈추기'; } catch { b.textContent = '🔊 듣기'; toast('소리를 재생하지 못했어요. 무음 모드인지 확인해 주세요.'); }
};

// 장기기억(내가 자주 찾은 포인트) 기반 이번 주말 출조 제안. 히스토리가 없으면 아무것도 보이지 않는다.
async function suggestWeekend() {
  try {
    const s = await api('/v1/suggest', { timeoutMs: 20000 });
    if (!s?.available || aiLocked || !state.auth) return;
    const d = bubble('bot suggest', md('**📌 이번 주말 출조 제안**\n' + s.text) + (s.sources?.length ? '<div class="suggest-src">출처: ' + esc(s.sources.join(' · ')) + ' · 누적·최근 조회 지역·출발지 기준 추천</div>' : ''));
    if (s.actions?.length) renderMessage({ type: 'actions', buttons: s.actions });
    return d;
  } catch { /* 제안은 부가 기능: 실패해도 대화는 그대로 */ }
}
function welcome() {
  bubble('bot', md('안녕하세요! **오늘의낚시**예요 🎣\n출발지와 날짜, 가고 싶은 지역을 알려 주시면 공공데이터로 바다 상태를 확인하고 포인트·가는 길·주변 정보까지 정리해 드릴게요.'));
  renderMessage({ type: 'actions', buttons: [
    { label: '오늘 부산 대표 포인트 알려줘', message: '오늘 부산 대표 포인트 알려줘' },
    { label: '이번주 토요일 부산 추천해줘', message: '이번주 토요일 부산 추천해줘' },
    { label: '출발지 입력', message: '출발지는 ' }] });
}
async function restore() {
  try {
    const r = await api('/v1/sessions' + (authed() ? '' : '?id=' + encodeURIComponent(SID)), { timeoutMs: 10000 });
    if (r.messages?.length) {
      chat.innerHTML = '';
      bubble('bot', md('이번 세션의 대화를 이어서 보여 드려요.'));
      r.messages.slice(-10).forEach(m => bubble(m.role === 'user' ? 'user' : 'bot', md(m.text)));
      slots = r.slots || {}; renderChips();
    }
  } catch { /* 기억 없음 */ }
}

// ---- 로그인·세션 ----
// 사용량: 서버가 알려 준 값만 덮어쓴다(응답마다 일부만 올 수 있음)
let usage = {};
const fmt = v => Number(v || 0).toLocaleString('ko-KR');
const hasTokens = () => usage.tokLim != null;
const tokensLeft = () => Math.max(0, (usage.tokLim ?? 0) - (usage.tok ?? 0));
const tokenText = () => `${fmt(tokensLeft())} / ${fmt(usage.tokLim)}`;
const tokenEnforced = () => state.auth?.user?.role !== 'admin';   // 관리자는 서버에서도 토큰 한도를 적용하지 않음
const tokenChipHtml = () => hasTokens() ? `<span class="chip${tokensLeft() <= usage.tokLim * 0.1 ? ' chip-warn' : ''}" id="tokenChip">🔋 남은 토큰 ${tokenText()}</span>` : '';
function renderUsage(u) {
  const s = u.session ?? {}, d = u.today ?? {};
  if (s.messages != null) usage.sMsg = s.messages; if (s.limit) usage.sLim = s.limit;
  if (d.messages != null) usage.dMsg = d.messages; if (d.limit) usage.dLim = d.limit;
  if (d.tokens != null) usage.tok = d.tokens; if (d.tokenLimit != null) usage.tokLim = d.tokenLimit;
  const lines = [];
  if (usage.sLim) lines.push(`이번 로그인에서 한 질문: ${fmt(usage.sMsg)}개 (최대 ${fmt(usage.sLim)}개)`);
  if (usage.dLim) lines.push(`오늘 한 질문: ${fmt(usage.dMsg)}개 (하루 최대 ${fmt(usage.dLim)}개)`);
  if (hasTokens()) lines.push(`오늘 남은 AI 사용량: ${tokenText()} 토큰`, '※ 토큰은 AI가 질문을 읽고 답을 만드는 데 쓰는 양이에요. 질문이 길거나 답이 자세할수록 많이 줄어요.');
  const el = $('#usageInfo'); if (el) { el.style.whiteSpace = 'pre-line'; el.textContent = lines.join('\n'); }
  if (usage.sLim) usageText = `💬 질문 ${fmt(usage.sMsg)}/${fmt(usage.sLim)}`;
  const chip = document.getElementById('usageChip'); if (chip && usageText) chip.textContent = usageText;
  const tc = document.getElementById('tokenChip');
  if (tc) tc.outerHTML = tokenChipHtml(); else if (chip && hasTokens()) chip.insertAdjacentHTML('afterend', tokenChipHtml());
  if (welcomeEl?.isConnected) welcomeEl.innerHTML = md(welcomeText());
  applyTokenLock();
}
/** 응답 첫 말풍선 오른쪽 위에 남은 토큰을 작게 표시 */
function tagTokens(fromIndex) {
  if (!hasTokens()) return;
  const first = [...chat.children].slice(fromIndex).find(el => el.classList.contains('msg') && el.classList.contains('bot'));
  first?.insertAdjacentHTML('afterbegin', `<span class="token-tag">남은 토큰 ${tokenText()}</span>`);
}
// 오늘 토큰을 다 쓰면 입력창·보내기를 막는다(관리자 제외). 날짜가 바뀌거나 한도가 늘면 1분 안에 자동으로 풀린다.
let tokenLocked = false;
const TOKEN_EMPTY_MSG = '오늘 쓸 수 있는 AI 사용량을 모두 썼어요. 내일 다시 질문해 주세요.';
const MSG_PLACEHOLDER = '예) 내일 부산 포인트 추천해줘';
function applyTokenLock() {
  tokenLocked = !!(state.auth && tokenEnforced() && hasTokens() && tokensLeft() <= 0);
  const inp = $('#msg'), sb = $('#composer button[type=submit]');
  if (tokenLocked && inp.value) { inp.value = ''; inp.dispatchEvent(new Event('input')); }
  if (!aiLocked) { inp.disabled = tokenLocked; if (sb) sb.disabled = tokenLocked || sending; }
  inp.placeholder = tokenLocked ? '오늘 AI 사용량을 모두 써서 질문할 수 없어요' : MSG_PLACEHOLDER;
  $('#composer').classList.toggle('token-empty', tokenLocked);
}
// 로그인 환영 말풍선: 이용 시간·로그인 횟수·남은 토큰을 한 문단으로(값이 바뀌면 다시 그림)
let welcomeEl = null;
function welcomeText() {
  const u = state.auth?.user; if (!u) return '';
  const lq = loginQuota();
  let t = `**${u.displayName}**님, 반가워요! 이번 로그인으로 **${sessionMinutes()}분** 동안 이용할 수 있어요.`;
  if (lq) t += ` 24시간 동안 ${timesKo(lq.limit)} 로그인할 수 있는데, 지금이 ${lq.used}번째예요.`;
  if (hasTokens()) t += ` 오늘 남은 AI 사용량은 **${tokenText()}** 토큰이에요.`;
  return t;
}
/** 로그아웃 확인창 안내: 이용 조건을 간단히 */
function logoutText(role) {
  const L = state.auth?.user?.limits ?? {}, lq = loginQuota(), min = sessionMinutes();
  const lines = [role === 'user' ? `• 하루(24시간)에 ${timesKo(L.dailySessions ?? lq?.limit ?? 1)}, 한 번에 ${min}분 동안 이용할 수 있어요.` : `• 로그인 횟수 제한 없이, 한 번에 ${min}분 동안 이용할 수 있어요.`];
  if (role === 'user' && lq) {
    const at = lq.nextAt ? new Date(lq.nextAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    lines.push(lq.left > 0 ? `• 앞으로 24시간 안에 ${timesKo(lq.left)} 더 로그인할 수 있어요.` : `• 오늘 로그인 횟수를 모두 썼어요.${at ? ` 다음 로그인: ${at}` : ''}`);
  }
  lines.push('• 5분 동안 아무 조작이 없으면 자동으로 로그아웃돼요.');
  if (role !== 'admin' && L.dailyTokens != null) lines.push(`• AI 사용량은 하루 ${fmt(L.dailyTokens)} 토큰이에요${hasTokens() ? `(지금 ${fmt(tokensLeft())} 남음)` : ''}. 다 쓰면 그날은 질문할 수 없어요.`);
  return `${role === 'user' ? '오늘도 ' : ''}이용해 주셔서 감사해요.\n${lines.join('\n')}`;
}
function showLogin(msg = '', ok = false) {
  setPwVisible(false);
  hideTodayTip(); todayTipData = null;
  origins = []; clearTimeout(originNudgeTimer); hideOriginTip(); $('#originBar').hidden = true; if ($('#originDialog').open) $('#originDialog').close();
  clearAiLock();
  timer?.stop(); timer = null;
  $('#settings').close(); $('#serverSettingsLink').hidden = true;
  $('#appView').hidden = true; $('#loginView').hidden = false;
  $('#sessionMinutesNote').textContent = state.sessionMinutes;
  $('#dailySessionsNote').textContent = timesKo(state.dailySessions);
  const m = $('#loginMsg'); m.textContent = msg; m.className = 'login-msg' + (ok ? ' ok' : '');
  // 아이디 저장: 저장된 이메일이 있으면 채우고 비밀번호 칸으로 바로 이동
  const saved = localStorage.getItem(SAVED_ID_KEY);
  $('#rememberId').checked = !!saved;
  if (saved && !$('#loginId').value) { $('#loginId').value = saved; $('#loginId').dispatchEvent(new Event('input')); }
  setTimeout(() => (saved ? $('#loginPw') : $('#loginId')).focus(), 50);
}
function enterApp() {
  $('#loginView').hidden = true; $('#appView').hidden = false;
  chat.innerHTML = ''; slots = {}; renderChips();
  if (authed() && state.auth) {
    setStatus(sessionNotice(), 'ok');
    timer?.stop();
    timer = startTimer($('#timer'), {
      onWarn: s => toast(`약 ${s}초 뒤 자동 로그아웃돼요. 필요한 내용은 지금 확인해 주세요.`),
      onExpire: () => { const min = sessionMinutes(), role = state.auth?.user?.role, lq = loginQuota(); endSession(`${min}분 이용 시간이 끝나 로그아웃했어요.`, false, 'expired'); showSessionEnd(min, role, lq); }
    });
    const u = state.auth.user;
    welcomeEl = bubble('bot', md(welcomeText()));
    refreshUsage();
    suggestWeekend();
    // 하루 한 번 추천 말풍선(대화 기록 → 없으면 출발지 주변). 출발지가 없으면 등록 독려 말풍선이 함께 뜬다
    loadOrigins().then(() => showDailyTip());
    recordLoginLocation();
    clearInterval(window.__usageSync); window.__usageSync = setInterval(() => { if (state.auth) refreshUsage(); }, 60000);
  }
  welcome(); restore();
}
async function refreshUsage() {
  try {
    const me = await api('/v1/auth/me', { timeoutMs: 10000 });
    syncExpiry(me.remainingSec);
    if (state.auth) {
      // 관리자가 바꾼 한도(세션 시간·로그인 횟수·토큰 등)를 바로 화면에 반영
      saveAuth({ ...state.auth, minutes: me.limits.sessionMinutes, user: { ...state.auth.user, limits: me.limits }, ...(me.logins ? { logins: me.logins } : {}) });
      if ($('#status').textContent.startsWith('원활한 운영')) setStatus(sessionNotice(), 'ok');
    }
    renderUsage({ session: { messages: me.session.messages, limit: me.limits.sessionMessages }, today: { messages: me.usage.today.messages, limit: me.limits.dailyMessages, tokens: me.usage.today.tokens, tokenLimit: me.limits.dailyTokens } });
    applyAiLock(me.ai);
  } catch { /* 401 은 자동 로그아웃 처리 */ }
}
let ending = false;
function endSession(msg, ok = false, reason = 'logout') {
  if (ending) return; ending = true;
  logout(reason); timer?.stop(); timer = null; toast(''); usageText = ''; usage = {}; welcomeEl = null; applyTokenLock();
  // 직접 로그아웃(로그아웃 버튼·AI 잠금 화면·비밀번호 변경 취소)은 체험 화면으로. 시간 만료·자동 로그아웃은 안내 창을 보여 주려고 로그인 화면에 머문다
  if (reason === 'logout') { location.replace('try.html?logout=1'); return; }
  chat.innerHTML = ''; $('#brief').innerHTML = BRIEF_EMPTY; slots = {}; renderChips();
  showLogin(msg, ok); ending = false;
}
/** 베타 테스터 다음 로그인 안내(계정별 하루 로그인 횟수 기준) */
function nextLoginText(lq, lead = '') {
  if (!lq) return '로그인한 시각부터 24시간이 지나면 다시 이용할 수 있어요.';
  if (lq.left > 0) return `${lead ? lead + ' ' : ''}24시간 안에 ${timesKo(lq.left)} 더 로그인할 수 있어요(하루 ${timesKo(lq.limit)}).`;
  const at = lq.nextAt ? new Date(lq.nextAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return `24시간 동안 로그인할 수 있는 ${timesKo(lq.limit)}을 모두 썼어요.${at ? `\n다음 로그인: ${at}` : '\n가장 이른 로그인 시각부터 24시간이 지나면 다시 이용할 수 있어요.'}`;
}
function showSessionEnd(min, role, lq) {
  // 이용 시간 만료 안내창: 로그아웃은 이미 끝났고, 확인을 누르면 로그인 화면에 그대로 머문다
  if (role !== 'user') return showNotice('이용 시간이 끝났어요', `이 계정은 로그인 1회당 ${min}분 이용할 수 있어요.\n필요하시면 다시 로그인해 주세요.`);
  const more = lq && lq.left > 0;
  showNotice(more ? '이번 이용 시간이 끝났어요' : '오늘 이용 시간이 끝났어요', `로그인 1회당 ${min}분 이용할 수 있어요.\n${nextLoginText(lq)}\n이용해 주셔서 감사해요.${more ? '' : ' 내일 다시 찾아 주세요.'}`);
}
function showNotice(title, msg) {
  const d = $('#sessionEndDialog'); if (!d || d.open) return;
  $('#sessionEndTitle').textContent = title; $('#sessionEndMsg').textContent = msg;
  try { d.showModal(); } catch { /* 안내창을 못 띄워도 로그인 화면 문구로 안내됨 */ }
}
function toast(text) { const t = $('#toast'); t.textContent = text; t.hidden = !text; if (text) setTimeout(() => { if (t.textContent === text) t.hidden = true; }, 15000); }
setOnAuthLost(msg => endSession(msg, false, 'lost'));

// 무응답 자동 로그아웃: 로그인 상태에서 5분간 입력(키·글자)·스크롤(화면·목록)·터치·클릭이 없으면 로그아웃(4분에 1분 전 경고).
// 답변을 기다리는 동안(조회 중 표시)은 무응답으로 세지 않는다. 백그라운드 탭은 타이머가 늦어지므로 다시 보일 때 바로 확인.
const IDLE_MS = 5 * 60 * 1000, IDLE_WARN_MS = 4 * 60 * 1000;
let lastActive = Date.now(), idleWarned = false;
const markActive = () => { lastActive = Date.now(); if (idleWarned) { idleWarned = false; toast(''); } };
['pointerdown', 'touchstart', 'touchmove', 'keydown', 'input', 'wheel', 'scroll'].forEach(ev => window.addEventListener(ev, markActive, { passive: true, capture: true }));
function checkIdle() {
  if (!(authed() && state.auth)) { lastActive = Date.now(); idleWarned = false; return; }
  if (document.querySelector('#chat .typing')) { lastActive = Date.now(); return; }
  const idle = Date.now() - lastActive;
  if (idle >= IDLE_MS) {
    idleWarned = false;
    endSession('5분 동안 사용이 없어 자동 로그아웃했어요.', false, 'idle');
    showNotice('자동 로그아웃되었어요', '5분 동안 사용이 없어 안전을 위해 로그아웃했어요.\n다시 로그인해 주세요.');
  } else if (idle >= IDLE_WARN_MS && !idleWarned) { idleWarned = true; toast('1분 동안 사용이 없으면 자동 로그아웃돼요. 화면을 터치하면 계속 이용할 수 있어요.'); }
}
setInterval(checkIdle, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkIdle(); });

setOnMustChange(() => openPw(true));

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const btn = $('#loginBtn'); btn.disabled = true; $('#loginMsg').textContent = '';
  try {
    const pwTyped = $('#loginPw').value;
    setPwVisible(false);
    const totp = $('#totpField').hidden ? null : $('#loginTotp').value.trim();
    const r = await login($('#loginId').value.trim(), pwTyped, totp);
    $('#loginTotp').value = ''; $('#totpField').hidden = true;
    if ($('#rememberId').checked) localStorage.setItem(SAVED_ID_KEY, $('#loginId').value.trim()); else localStorage.removeItem(SAVED_ID_KEY);
    $('#loginPw').value = ''; $('#loginPw').dispatchEvent(new Event('input'));
    loginPwMemo = r.user.mustChangePassword ? pwTyped : '';
    if (r.user.mustChangePassword) openPw(true); else enterApp();
  } catch (err) {
    if (err.code === 'MFA_REQUIRED' || err.code === 'BAD_TOTP') {
      // 2단계 인증을 켠 관리자: 비밀번호는 그대로 두고 인증 앱 번호 칸을 연다
      $('#totpField').hidden = false; $('#loginTotp').value = ''; $('#loginTotp').focus();
      $('#loginMsg').textContent = err.message;
    } else if (err.code === 'ACTIVE_SESSION') {
      // 다른 기기 이용 중: 안내창 → 확인 시 로그인되지 않은 상태로 로그인 화면에 머문다
      $('#loginPw').value = ''; $('#loginPw').dispatchEvent(new Event('input')); saveAuth(null);
      $('#activeSessionMsg').textContent = err.message;
      const d = $('#activeSessionDialog');
      d.onclose = () => { $('#loginMsg').textContent = ''; $('#loginId').focus(); };
      d.showModal();
    } else $('#loginMsg').textContent = err.message;
  }
  finally { btn.disabled = false; }
});

let pwForced = false, loginPwMemo = ''; // 첫 로그인 직후 비밀번호 변경 창에서만 쓰고 바로 지운다
function openPw(forced) {
  pwForced = forced; $('#pwReason').hidden = !forced; $('#pwCancel').textContent = forced ? '로그아웃' : '취소';
  $('#pwMsg').textContent = ''; $('#pwForm').reset();
  // 방금 로그인에 쓴 임시 비밀번호를 현재 비밀번호 칸에 채우고 숨긴다(다시 입력할 필요 없음)
  const curLabel = $('#pwCur').closest('label');
  if (forced && loginPwMemo) { $('#pwCur').value = loginPwMemo; curLabel.hidden = true; } else curLabel.hidden = false;
  if (!$('#pwDialog').open) $('#pwDialog').showModal();
}
$('#pwDialog').addEventListener('cancel', e => { if (pwForced) e.preventDefault(); });
$('#pwCancel').onclick = () => { loginPwMemo = ''; $('#pwDialog').close(); if (pwForced) endSession('로그아웃했어요.', true); };
$('#pwForm').addEventListener('submit', async e => {
  e.preventDefault();
  if ($('#pwNew').value !== $('#pwNew2').value) { $('#pwMsg').textContent = '새 비밀번호 확인이 일치하지 않아요'; return; }
  try {
    await api('/v1/auth/password', { method: 'POST', body: JSON.stringify({ current: $('#pwCur').value, next: $('#pwNew').value }) });
    loginPwMemo = '';
    if (state.auth) saveAuth({ ...state.auth, user: { ...state.auth.user, mustChangePassword: false } });
    $('#pwDialog').close();
    if (pwForced) enterApp(); else toast('비밀번호를 바꿨어요.');
  } catch (err) { $('#pwMsg').textContent = err.message; }
});

async function boot() {
  const h = await checkServer();
  if (h && authed()) {
    // 처음 오는 사람은 로그인 화면이 아니라 가입 없이 체험하는 화면(try.html)으로. 로그인은 ?login=1 로 바로 들어온다.
    if (!state.auth?.token) return new URLSearchParams(location.search).has('login') ? showLogin() : location.replace('try.html');
    try {
      const me = await api('/v1/auth/me', { timeoutMs: 10000 });
      syncExpiry(me.remainingSec);
      saveAuth({ ...state.auth, user: { ...state.auth.user, ...me.user, mustChangePassword: me.mustChangePassword } });
      if (me.mustChangePassword) return openPw(true);
      enterApp();
    } catch (e) { if (e.status !== 401) showLogin(e.message); }
    return;
  }
  // 서버에 연결되지 않으면 로그인 화면에서 안내(로그인 필요 서비스이므로 대화 화면을 먼저 열지 않음)
  if (!h) return showLogin(state.api ? (lastHealthError || '서버에 연결할 수 없어요. 관리자에게 운영 서버 상태 확인을 요청해 주세요.') : '서버 주소가 설정되지 않았어요. 관리자에게 연결된 접속 주소를 요청해 주세요.');
  // AUTH_MODE=off(로컬 개발 서버)일 때만 로그인 없이 바로 대화
  timer?.stop(); $('#loginView').hidden = true; $('#appView').hidden = false; $('#btnLogout').hidden = true; // 로그인 없는 개발 모드
  chat.innerHTML = ''; welcome(); restore();
  api('/v1/auth/me', { timeoutMs: 10000 }).then(me => applyAiLock(me.ai)).catch(() => {});
}

renderChips(); boot();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});

// 제외 지점: 사유(파고/풍속 등)별로 묶어 접이식 목록으로 표시. 예) "[파고] 최대 3.3m (차단 기준 2m 이상)"
function blockedList(list) {
  const groups = new Map();
  for (const b of list) {
    // 백엔드 v1.3.29+ 는 metric({label,value,unit,limit})을 보냄. 구버전은 사유 문구를 해석
    const m = b.metric;
    const mt = m ? null : /^\[(.+?)\]\s*최대\s*([\d.]+\s*[a-zA-Z/]+)\s*\(차단 기준\s*(.+?)\)/.exec(b.reason ?? '');
    const key = m ? `${m.label} 차단 기준 ${m.limit}${m.unit} 이상` : mt ? `${mt[1]} 차단 기준 ${mt[3]}` : '기타';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ name: String(b.name ?? '').replace(/\s*\(지수 해역\)$/, ''), val: m ? `${m.value}${m.unit}` : mt ? mt[2].replace(/\s+/g, '') : (b.reason ?? '') });
  }
  const rows = [...groups].map(([k, items]) => `<div class="blk-group"><div class="blk-head">${esc(k)}</div><ul class="blk-list">${
    items.map(i => `<li><span>${esc(i.name)}</span><b>${esc(i.val)}</b></li>`).join('')}</ul></div>`).join('');
  return `<details class="blocked"><summary>🚫 안전 기준으로 제외된 지점 ${list.length}곳</summary>${rows}</details>`;
}

// 신뢰 예보 범위: 오늘(KST)부터 RELIABLE_DAYS일 후까지(오늘·내일·모레·글피). 백엔드 FORECAST_RELIABLE_DAYS 와 맞춘다.
const RELIABLE_DAYS = 3;
function beyondReliable(dateStr) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
  const d = Math.round((Date.parse(dateStr + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
  return d > RELIABLE_DAYS;
}

// 네이버지도 앱 열기: 미설치 시 설치 유도.
//  - Android: intent:// 로 열어 미설치면 브라우저가 Play 스토어로 이동(오류 팝업 없음)
//  - iOS 등: nmap:// 시도 후 1.6초 안에 화면이 앱으로 넘어가지 않으면 설치 안내 창 표시
//    (iOS 브라우저의 '열 수 없음' 시스템 알림은 웹에서 막을 수 없어, 그 뒤에 안내 창이 이어서 뜬다)
const NMAP_STORE = { ios: 'https://apps.apple.com/kr/app/id311867728', android: 'https://play.google.com/store/apps/details?id=com.nhn.android.nmap' };
const isAndroid = /Android/i.test(navigator.userAgent), isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
document.addEventListener('click', e => {
  const a = e.target.closest?.('a.nmap-app'); if (!a) return;
  e.preventDefault();
  const url = a.getAttribute('href'), web = a.dataset.web;
  if (isAndroid) {
    const rest = url.replace(/^nmap:\/\//, '');
    location.href = `intent://${rest}#Intent;scheme=nmap;action=android.intent.action.VIEW;category=android.intent.category.BROWSABLE;package=com.nhn.android.nmap;S.browser_fallback_url=${encodeURIComponent(NMAP_STORE.android)};end`;
    return;
  }
  let left = false; const mark = () => { left = true; };
  document.addEventListener('visibilitychange', mark, { once: true }); window.addEventListener('pagehide', mark, { once: true });
  const t0 = Date.now(); location.href = url;
  setTimeout(() => { if (!left && document.visibilityState === 'visible' && Date.now() - t0 < 6000) nmapInstallDialog(web); }, 1600);
});
function nmapInstallDialog(web) {
  let d = document.getElementById('nmapDialog');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'nmapDialog'; d.className = 'registration-dialog nmap-dialog';
    d.innerHTML = `<h2>네이버지도 앱이 필요해요</h2><p>앱이 설치되어 있지 않아 열지 못했어요. 앱을 설치하면 출발지에서 포인트까지 바로 길안내를 받을 수 있어요. 설치 없이 웹 지도로 보셔도 돼요.</p>
      <div class="nmap-btns"><a class="primary" target="_blank" rel="noopener" href="${isAndroid ? NMAP_STORE.android : NMAP_STORE.ios}">앱 설치하기</a><a class="web" target="_blank" rel="noopener">웹으로 길찾기</a><button type="button">닫기</button></div>`;
    d.querySelector('button').onclick = () => d.close();
    d.querySelectorAll('a').forEach(a => a.addEventListener('click', () => d.close()));
    document.body.appendChild(d);
  }
  d.querySelector('a.web').href = web || 'https://map.naver.com';
  d.showModal();
}
