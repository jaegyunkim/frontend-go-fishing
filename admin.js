import { sortNewest, sortUsers } from './sort-newest.js?v=1.34.4';
import { approvalMailto } from './approval-email.js?v=1.34.4';
// 오늘의낚시 관리자 화면: 계정·세션·사용량·대화 로그·로그인/작업 기록. 관리자 계정으로 로그인한 탭에서만 동작.
import { state, api, health, startTimer, syncExpiry, setOnAuthLost, logout } from './auth.js?v=1.34.4';
import { visitsHtml } from './admin-visits.js?v=1.34.4';
import { resendPath, resendName, canResend, resendConfirmText, resendErrorText, GENERATE_LABEL, userForRequest, canGenerateOnRequest } from './resend-temp.js?v=1.34.4';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dt = v => v ? new Date(v).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '-';
const n = v => Number(v ?? 0).toLocaleString('ko-KR');
const view = $('#view');
let current = 'users';

function note(text, bad = false) { const m = $('#msg'); m.textContent = text; m.hidden = !text; m.style.color = bad ? 'var(--bad)' : ''; if (text) setTimeout(() => { if (m.textContent === text) m.hidden = true; }, 8000); }
// 미인증·접속 불가가 확정되면 상단 상태 문구(#who)도 "확인 중…"에서 그 상태로 바꾼다.
function gone(msg, status = '로그인 필요 · 관리자 계정으로 로그인해 주세요') { $('#who').textContent = status; $('#userPageLink').hidden = true; view.innerHTML = `<div class="card"><h3>관리자 로그인이 필요해요</h3><p class="sub">${esc(msg)}</p><p><a class="link-btn tap" href="./">채팅 화면에서 관리자 계정으로 로그인 →</a></p></div>`; $('#timer').hidden = true; }
setOnAuthLost(msg => { logout(); gone(msg); });

const dialog = (html, onSubmit) => new Promise(resolve => {
  const f = $('#dlgForm'); f.innerHTML = html + '<div class="row"><button value="ok">확인</button><button value="cancel" class="ghost" formnovalidate>취소</button></div>';
  $('#dlg').onclose = async () => { if ($('#dlg').returnValue === 'ok' && onSubmit) resolve(await onSubmit(new FormData(f))); else resolve(null); };
  $('#dlg').showModal();
});
// 한도 입력값을 그대로 풀어 쓴 안내(예: 하루 로그인 2, 세션 20분 → 하루에 두 번, 한 번에 20분·하루 최대 40분)
const COUNT_KO = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const times = v => { const k = Math.trunc(Number(v)); return (COUNT_KO[k] ?? k.toLocaleString('ko-KR')) + ' 번'; };
const num = v => Number(v || 0).toLocaleString('ko-KR');
const minutesKo = v => { const m = Math.trunc(Number(v) || 0), h = Math.floor(m / 60), r = m % 60; return h ? `${h}시간${r ? ` ${r}분` : ''}` : `${m}분`; };
function limitsText(role, L) {
  const per = `로그인할 때마다 ${minutesKo(L.sessionMinutes)} 동안 이용할 수 있어요`;
  const q = `질문은 세션당 ${num(L.sessionMessages)}개·하루 ${num(L.dailyMessages)}개, AI 토큰은 하루 ${num(L.dailyTokens)}개까지예요.`;
  if (role === 'user') return `이 계정은 하루(24시간)에 ${times(L.dailySessions)} 로그인할 수 있고, ${per}(하루 최대 ${minutesKo(L.sessionMinutes * L.dailySessions)}). ${q}`;
  if (role === 'tester') return `내부 테스터는 로그인 횟수 제한 없이 ${per}. ${q} (하루 로그인 ${num(L.dailySessions)}회 한도는 베타 테스터로 바꾸면 적용돼요.)`;
  return `관리자는 로그인 횟수 제한 없이 ${per}. 질문·토큰 한도는 관리자에게는 적용되지 않고, 베타 테스터·내부 테스터로 바꾸면 적용돼요.`;
}
const showSecret = async (title, pw, approvalEmail = null) => {
 const pending=dialog('<h2>'+esc(title)+'</h2><p class="hint">임시 비밀번호는 이 창에서만 확인할 수 있어요. 신청자에게 안전하게 전달해 주세요. 첫 로그인에 비밀번호를 변경해야 해요.</p><p class="access-url"><span>모바일 접속 주소</span><a id="accessUrl" target="_blank" rel="noopener noreferrer"></a></p><input id="issuedSecret" type="password" readonly autocomplete="off"><div class="row secret-actions"><button id="revealSecret" type="button">비밀번호 보기</button>'+(approvalEmail?'<button id="sendApprovalEmail" type="button" class="ghost">메일 보내기</button></div><p id="approvalMailStatus" class="hint" role="status">기기의 기본 메일 앱에 받는 사람·제목·내용을 채워요. 메일 앱에서 확인 후 직접 보내 주세요. 메일 앱이 설정되어 있어야 해요.</p>':'</div>'));
 const accessUrl=window.GOFISHING_PUBLIC_URL||new URL('./',location.href).href; $('#accessUrl').href=accessUrl; $('#accessUrl').textContent=accessUrl; $('#issuedSecret').value=pw; $('#revealSecret').onclick=()=>{const x=$('#issuedSecret');x.type=x.type==='password'?'text':'password';$('#revealSecret').textContent=x.type==='password'?'비밀번호 보기':'비밀번호 숨기기';};
 if (approvalEmail) $('#sendApprovalEmail').onclick = () => {
   try {
     const mailto = approvalMailto(approvalEmail, pw);
     window.location.href = mailto;
     $('#approvalMailStatus').textContent = '메일 앱에서 받는 사람과 내용을 확인한 뒤 직접 보내 주세요. 앱이 열리지 않으면 기기의 기본 메일 앱 설정을 확인해 주세요.';
   } catch {
     $('#approvalMailStatus').textContent = '메일 앱을 열지 못했어요. 신청자 이메일과 기기의 기본 메일 앱 설정을 확인해 주세요.';
   }
 };
 await pending;$('#dlgForm').replaceChildren();
};

// ---- AI 연결(제공사·엔드포인트·API 키·모델) ----
let llmState = null;
async function renderLlm() {
  const box = $('#llmCard'); if (!box) return;
  const { config, status } = await api('/v1/admin/llm'); llmState = config;
  const cur = config.active ? config.providers[config.active] : null;
  box.innerHTML = '<h2>AI 연결</h2>'
    + '<p>현재 사용 중: ' + (cur ? '<b>' + esc(cur.label) + '</b> · ' + esc(cur.model || '모델 미지정') : '<span class="pill bad">미설정</span>') + '</p>'
    + '<p class="sub">' + esc(status.purpose) + '<br>최근 호출: ' + esc(status.last ? status.last.status + (status.last.model ? ' · ' + status.last.model : '') + (status.last.ms ? ' · ' + status.last.ms + 'ms' : '') : '재시작 이후 호출 없음') + '</p>'
    + '<form id="llmForm" class="llm-form" autocomplete="off">'
    + '<label>제공사<select name="provider">' + Object.entries(config.providers).map(([id, p]) => '<option value="' + id + '"' + (id === (config.active || 'openai') ? ' selected' : '') + '>' + esc(p.label) + (p.hasKey ? '' : ' (키 없음)') + '</option>').join('') + '</select></label>'
    + '<label>엔드포인트<input name="endpoint" type="url" inputmode="url" required spellcheck="false" autocapitalize="none"></label>'
    + '<div class="llm-row"><button type="button" id="llmDefault" class="ghost-btn">기본 주소로</button></div>'
    + '<label>API 키<input name="apiKey" type="password" autocomplete="new-password" spellcheck="false" autocapitalize="none"></label>'
    + '<div class="llm-row"><button type="button" id="llmKeyShow" class="ghost-btn">키 보기</button></div>'
    + '<label>모델<select name="model" required></select></label>'
    + '<p class="sub" id="llmModelNote"></p>'
    + '<div class="llm-row"><button type="button" id="llmLoad" class="ghost-btn">모델 목록 불러오기</button></div>'
    + '<button type="submit" id="llmSave">연결 테스트 후 저장</button>'
    + '<p class="sub">저장 전에 실제 호출로 연결을 확인하고, 실패하면 저장하지 않아요. 키는 서버에만 보관되고 화면에는 끝 4자리만 보여요. 엔드포인트 주소를 다른 곳으로 바꿀 때는 키를 다시 입력해야 해요.</p>'
    + '</form>';
  const f = $('#llmForm'), sel = f.provider, ep = f.endpoint, key = f.apiKey, model = f.model, note = $('#llmModelNote');
  const fillModels = (list, keep) => { model.innerHTML = list.map(m => '<option' + (m === keep ? ' selected' : '') + '>' + esc(m) + '</option>').join(''); if (keep && !list.includes(keep)) model.insertAdjacentHTML('afterbegin', '<option selected>' + esc(keep) + '</option>'); };
  const load = async () => {
    note.textContent = '모델 목록을 불러오는 중…'; $('#llmLoad').disabled = true;
    try { const r = await api('/v1/admin/llm/models', { method: 'POST', body: JSON.stringify({ provider: sel.value, endpoint: ep.value, apiKey: key.value || undefined }) });
      fillModels(r.models, model.value || config.providers[sel.value].model);
      note.textContent = (r.source === 'live' ? '키로 조회한 실시간 목록' : 'MonoRouter 화면 기준 목록') + ' · 대화용 ' + r.models.length + '개' + (r.note ? ' · ' + r.note : '');
    } catch (e) { note.textContent = e.message; } finally { $('#llmLoad').disabled = false; }
  };
  const pick = () => {
    const p = config.providers[sel.value]; ep.value = p.endpoint; key.value = '';
    key.placeholder = p.hasKey ? '저장된 키 ' + p.keyHint + ' · 바꿀 때만 입력' : sel.value === 'openai' ? 'mr_openai_… 키 입력' : sel.value === 'anthropic' ? 'mr_anthropic_… 키 입력' : 'mr_gemini_… 키 입력';
    fillModels(p.model ? [p.model] : [], p.model);
    load();
  };
  sel.onchange = pick; $('#llmLoad').onclick = load;
  $('#llmDefault').onclick = () => { ep.value = config.providers[sel.value].defaultEndpoint; };
  $('#llmKeyShow').onclick = () => { key.type = key.type === 'password' ? 'text' : 'password'; $('#llmKeyShow').textContent = key.type === 'password' ? '키 보기' : '키 숨기기'; };
  f.onsubmit = async e => {
    e.preventDefault(); const b = $('#llmSave'); b.disabled = true; b.textContent = '연결 테스트 중…';
    try { const r = await api('/v1/admin/llm', { method: 'POST', body: JSON.stringify({ provider: sel.value, endpoint: ep.value, apiKey: key.value || undefined, model: model.value }) });
      key.value = ''; note.textContent = '';
      noteTop('저장했어요 · ' + r.config.providers[sel.value].label + ' · ' + r.test.model + ' (테스트 ' + r.test.ms + 'ms)');
      renderLlm();
    } catch (err) { noteTop(err.message, true); b.disabled = false; b.textContent = '연결 테스트 후 저장'; }
  };
  pick();
}
const noteTop = (t, bad) => note(t, bad);
const ROLE_LABEL = { admin: '관리자', tester: '내부 테스터', user: '베타 테스터' };
const roleText = r => ROLE_LABEL[r] ?? r;
const views = {
 async requests(){
 const [{requests,capacity},users]=await Promise.all([api('/v1/admin/registrations'),api('/v1/admin/users').then(o=>o.users).catch(()=>[])]);
 view.innerHTML='<div class="tool"><h2>이용 신청 · 승인</h2></div>'+capBar(capacity)+'<p class="sub">승인 즉시 랜덤 임시 비밀번호가 발급돼요. 승인 완료 창의 메일 보내기로 신청자에게 안내해 주세요. 메일 앱에서 직접 발송해야 해요.</p><div class="requestCards">'+sortNewest(requests,r=>r.created_at).map(r=>'<article class="card"><h3>'+esc(r.login_id)+' · '+esc(r.display_name)+'</h3><p class="sub">'+dt(r.created_at)+' · '+esc({pending:'승인 대기',approved:'승인 완료',rejected:'거절'}[r.status])+'</p>'+(r.reapply_count?'<p><span class="pill warn">재신청 '+n(r.reapply_count)+'회</span> <span class="sub">'+(r.last_rejected_at?dt(r.last_rejected_at)+'에 거절했던 신청':'이전에 거절했던 신청')+'</span></p>':'')+(canGenerateOnRequest(r,userForRequest(users,r))?'<div class="acts"><button type="button" class="resend-btn" data-regen="'+esc(userForRequest(users,r).id)+'">'+GENERATE_LABEL+'</button></div>':'')+(r.status==='pending'?'<div class="acts"><button class="approve-btn" data-review="approve" data-id="'+r.id+'">승인·비밀번호 발급</button><button data-review="reject" data-id="'+r.id+'">거절</button></div>':'')+'</article>').join('')+'</div>';
 if(!requests.length)view.innerHTML+='<p>접수된 신청이 없어요.</p>';
 view.querySelectorAll('[data-regen]').forEach(b=>b.onclick=async()=>{
  if(b.disabled)return;const id=b.dataset.regen;const u=users.find(x=>String(x.id)===id);if(!u||!canResend(u))return;
  if(!confirm(resendConfirmText(resendName(u))))return;
  b.disabled=true;let out=null;
  try{out=await api(resendPath(id),{method:'POST'});await showSecret(u.loginId+' 승인 완료',out.tempPassword,u.loginId);}
  catch(e){note(resendErrorText(e),true);}
  finally{if(out)out.tempPassword=null;out=null;b.disabled=false;}
 });
 view.querySelectorAll('[data-review]').forEach(b=>b.onclick=async()=>{if(!confirm(b.dataset.review==='approve'?'이 사용자를 승인할까요?':'이 신청을 거절할까요?'))return;b.disabled=true;try{const out=await api('/v1/admin/registrations/'+b.dataset.id+'/review',{method:'POST',body:JSON.stringify({action:b.dataset.review})});if(out.tempPassword)await showSecret(out.user.loginId+' 승인 완료',out.tempPassword,out.user.loginId);await views.requests();}catch(e){note(e.message,true);b.disabled=false;}});
 },
 async model(){const {llm,credits,ai}=await api('/v1/admin/model');
 view.innerHTML='<div class="card"><h2>서비스 상태</h2><p><span class="pill '+(ai.available?'ok':'bad')+'">'+(ai.available?'이용 가능':'이용 중지(크레딧 소진)')+'</span></p>'+(ai.available?'':'<p class="sub">사유: '+esc(ai.reason||'')+(ai.since?' · '+dt(ai.since)+'부터':'')+'</p><p class="sub">베타 테스터 화면은 모든 입력이 잠기고 안내 문구가 표시돼요.</p>')+'<p class="sub">잔여 크레딧이 '+n(ai.threshold)+' 이하이거나 GPT가 크레딧 부족으로 응답을 거부하면 자동으로 이용을 멈춰요.</p><div class="acts"><button id="aiRecheck">GPT 다시 확인·재개</button></div></div>'
  +'<div class="card" id="llmCard"><h2>AI 연결</h2><p class="sub">불러오는 중…</p></div>'
 +'<div class="card"><h2>MonoGPT 잔여 크레딧</h2><p>'+n(credits.remaining)+' / '+n(credits.total)+'</p><p class="sub">'+dt(credits.checkedAt)+' 확인 · '+esc(credits.source||'')+' · 실시간 아님</p><a href="https://monogpt.kr/apps/mono-router" target="_blank" rel="noopener noreferrer">MonoGPT에서 최신 잔액 확인</a><form id="creditForm" class="grid2" style="margin-top:10px"><label>잔여 크레딧<input name="remaining" type="number" min="0" required value="'+(credits.remaining??'')+'"></label><label>전체 크레딧<input name="total" type="number" min="1" required value="'+(credits.total??'')+'"></label><button>확인한 잔액 저장</button></form></div>';
 $('#creditForm').onsubmit=async ev=>{ev.preventDefault();try{const fd=Object.fromEntries(new FormData(ev.target));await api('/v1/admin/model/credit',{method:'POST',body:JSON.stringify(fd)});note('잔액을 저장했어요');views.model();}catch(err){note(err.message,true);}};
 $('#aiRecheck').onclick=async()=>{const b=$('#aiRecheck');b.disabled=true;b.textContent='확인 중…';try{const r=await api('/v1/admin/model/recheck',{method:'POST',body:'{}'});note(r.ai.available?'GPT 호출 정상 · 서비스 이용 가능':'아직 이용할 수 없어요: '+(r.ai.reason||r.call.reason||r.call.status),!r.ai.available);views.model();}catch(err){note(err.message,true);b.disabled=false;b.textContent='GPT 다시 확인·재개';}};
 renderLlm();
 },
  async users() {
    const [{ users }, { capacity }] = await Promise.all([api('/v1/admin/users'), api('/v1/admin/capacity')]);
    view.innerHTML = `<div class="tool"><h2>사용자 ${users.length}명</h2><div class="acts"><button id="add">+ 계정 발급</button></div></div>${capBar(capacity)}
    <div class="scroll"><table class="tbl"><tr><th>아이디·이름</th><th>역할·상태</th><th class="num">오늘 질문</th><th class="num">오늘 토큰</th><th class="num">로그인</th><th>세션 한도</th><th>기기·최근 로그인</th><th>작업</th></tr>
    ${sortUsers(users).map(u => `<tr><td><b>${esc(u.loginId)}</b><br><span class="sub">${esc(u.displayName)}${u.memo ? ' · ' + esc(u.memo) : ''}</span><br><button class="mini-btn" data-detail="opinions" data-id="${u.id}" data-login="${esc(u.loginId)}"${u.opinionCount ? '' : ' disabled title="보낸 의견이 없어요"'}>의견 ${n(u.opinionCount)}</button></td>
      <td>${roleText(u.role)} <span class="sub">${u.role === 'user' ? '· 1기기' : '· 동시 접속 허용'}</span><br><span class="pill ${u.status === 'active' ? 'ok' : 'bad'}">${u.status === 'active' ? '사용' : '중지'}</span>${u.lockedUntil && new Date(u.lockedUntil) > new Date() ? ' <span class="pill warn">잠김</span>' : ''}${u.activeSessions ? ' <span class="pill ok">접속 중</span>' : ''}${u.mustChangePassword ? ' <span class="pill warn">비번 변경 대기</span>' : ''}</td>
      <td class="num">${n(u.today.messages)}/${n(u.limits.dailyMessages)}${u.today.blocked ? `<br><span class="sub">거절 ${u.today.blocked}</span>` : ''}<br><button class="mini-btn" data-detail="questions" data-id="${u.id}" data-login="${esc(u.loginId)}">질문</button></td><td class="num">${n(u.today.tokens)}/${n(u.limits.dailyTokens)}<br><button class="mini-btn" data-detail="usage" data-id="${u.id}" data-login="${esc(u.loginId)}">토큰</button></td>
      <td class="num">${n(u.today.sessions)}<br><span class="sub">${u.role === "user" ? `24시간 ${n(u.logins24h ?? 0)}/${n(u.limits.dailySessions)}회` : "제한 없음"}</span></td><td>${u.limits.sessionMinutes}분 · 질문 ${u.limits.sessionMessages}</td><td>${esc(devPlat(u.device))}<br>${esc(devBrowser(u.device))}<br>${dt(u.lastLoginAt)}${u.nextLoginAt?`<br><span class="sub">재이용 ${dt(u.nextLoginAt)}</span>`:""}<br><button class="mini-btn" data-detail="logins" data-id="${u.id}" data-login="${esc(u.loginId)}">위치</button></td>
      <td><div class="acts" data-id="${u.id}" data-login="${esc(u.loginId)}"><button data-a="limits">한도</button><button data-a="role">권한</button><button data-a="reset">비번 초기화</button>${u.lockedUntil ? '<button data-a="unlock">잠금 해제</button>' : ''}
        <button data-a="toggle" class="${u.status === 'active' ? 'danger' : ''}">${u.status === 'active' ? '중지' : '재개'}</button><button data-a="chats">대화</button><button data-a="purge" class="danger">개인정보 삭제</button></div></td></tr>`).join('')}</table></div>`;
    view.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => go(b.dataset.detail === 'opinions' ? 'opinions' : 'user_' + b.dataset.detail, { user: b.dataset.id, label: b.dataset.login }));
    $('#add').onclick = async () => {
      const r = await dialog(`<h2>계정 발급</h2><label>아이디 (베타 테스터는 이메일, 관리자·내부 테스터는 영문 아이디도 가능)<input name="loginId" required maxlength="254"></label><label>이름<input name="displayName" required maxlength="40"></label>
        <label>역할<select name="role"><option value="user">일반 (한 기기만)</option><option value="tester">내부 테스터 (동시 접속 허용)</option><option value="admin">관리자 (동시 접속 허용)</option></select></label><label>메모<input name="memo" maxlength="100"></label>
        <p class="hint">한도 기본값: 세션 10분·24시간에 1번 로그인(베타 테스터), 세션당 질문 10·하루 질문 10·토큰 1,000. 정원: 베타 테스터 100명·하루 신청 100건·하루 로그인 100명(관리자·내부 테스터 예외). 발급 후 '한도'에서 바꿀 수 있어요.</p>`,
        fd => api('/v1/admin/users', { method: 'POST', body: JSON.stringify(Object.fromEntries(fd)) }).catch(e => ({ error: e.message })));
      if (r?.error) return note(r.error, true);
      if (r?.user?.tempPassword) await showSecret(`${r.user.loginId} 계정을 만들었어요`, r.user.tempPassword);
      views.users();
    };
    view.querySelectorAll('.acts[data-id] button').forEach(b => b.onclick = async () => {
      const box = b.parentElement, id = box.dataset.id, login = box.dataset.login, u = users.find(x => String(x.id) === id);
      const patch = body => api(`/v1/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      try {
        if (b.dataset.a === 'limits') {
          const L = u.limits;
          const pending = dialog(`<h2>${esc(login)} 한도</h2><div class="grid2">
            <label>세션 시간(분)<input name="sessionMinutes" type="number" min="1" max="1440" step="1" required value="${L.sessionMinutes}"></label><label>세션당 질문<input name="sessionMessages" type="number" min="1" max="10000" step="1" required value="${L.sessionMessages}"></label>
            <label>하루 질문<input name="dailyMessages" type="number" min="1" max="10000" step="1" required value="${L.dailyMessages}"></label><label>하루 로그인<input name="dailySessions" type="number" min="1" max="100" step="1" required value="${L.dailySessions}"></label>
            <label>하루 AI 토큰<input name="dailyTokens" type="number" min="0" max="100000000" step="1" required value="${L.dailyTokens}"></label></div><p class="hint" id="limitsHint" aria-live="polite"></p>
            <p class="hint">저장하면 바로 적용돼요. 세션 시간은 이용 중인 세션에도 로그인 시각 기준으로 바로 반영돼요.</p>`,
          fd => patch(Object.fromEntries([...fd].map(([k, v]) => [k, Number(v)]))));
          const lf = $('#dlgForm'), showHint = () => { $('#limitsHint').textContent = limitsText(u.role, Object.fromEntries(new FormData(lf))); };
          lf.oninput = showHint; showHint();
          const r = await pending; lf.oninput = null;
          if (r) { note(`${login} 한도를 저장했어요 · 즉시 적용${r.adjustedSessions ? ` (이용 중인 세션 ${r.adjustedSessions}개 시간 변경)` : ''}`); if (String(id) === String(state.auth?.user?.id)) { const me = await api('/v1/auth/me'); syncExpiry(me.remainingSec); $('#who').textContent = `${me.user.displayName}(${me.user.loginId}) · 세션 ${me.limits.sessionMinutes}분`; } }
        } else if (b.dataset.a === 'role') {
          const r = await dialog(`<h2>${esc(login)} 권한</h2><label>역할<select name="role">${['user', 'tester', 'admin'].map(x => `<option value="${x}"${x === u.role ? ' selected' : ''}>${roleText(x)}</option>`).join('')}</select></label>
            <p class="hint">베타 테스터: 한 기기에서만 로그인 · 내부 테스터·관리자: 여러 기기 동시 접속 허용 · 관리자만 이 관리자 페이지를 쓸 수 있어요.<br>권한을 바꾸면 이 계정의 이용 중인 세션은 종료되고, 다시 로그인할 때 새 권한이 적용돼요.</p>`,
            fd => patch({ role: fd.get('role') }).catch(e => ({ error: e.message })));
          if (r?.error) return note(r.error, true);
          if (r) note(`${login} 권한: ${roleText(r.user.role)}`);
        } else if (b.dataset.a === 'reset') {
          if (!confirm(`${login} 비밀번호를 초기화할까요? 접속 중인 세션도 종료돼요.`)) return;
          const r = await patch({ resetPassword: true, unlock: true }); await showSecret(`${login} 비밀번호를 초기화했어요`, r.tempPassword);
        } else if (b.dataset.a === 'unlock') { await patch({ unlock: true }); note('잠금을 풀었어요'); }
        else if (b.dataset.a === 'toggle') {
          const off = u.status === 'active';
          if (off && !confirm(`${login} 계정을 중지할까요? 접속 중인 세션도 즉시 종료돼요.`)) return;
          await patch({ status: off ? 'disabled' : 'active' }); note(`${login}: ${off ? '중지' : '재개'}`);
        } else if (b.dataset.a === 'chats') return go('chats', { user: id, label: login });
        else if (b.dataset.a === 'purge') {
          // 삭제 요청 처리: 계정은 남기고 이용 기록만 지운다. 되돌릴 수 없으니 아이디를 그대로 입력해야 실행
          const ok = await dialog(`<h2>개인정보 삭제</h2><p class="hint"><b>${esc(login)}</b>의 대화·출발지·의견·로그인 위치·선호·추천 기록을 지워요. 계정(로그인 정보)은 남고, <b>되돌릴 수 없어요.</b> 지운 건수만 작업 기록에 남아요.</p>
            <label>확인을 위해 아이디를 그대로 입력해 주세요<input name="confirm" required autocomplete="off" maxlength="254"></label>`, fd => String(fd.get('confirm')).trim() === login);
          if (ok === null) return;
          if (!ok) return note('아이디가 맞지 않아 지우지 않았어요', true);
          const r = await api(`/v1/admin/users/${id}/purge-data`, { method: 'POST', body: '{}' });
          const d = r.deleted; note(`지웠어요: 대화 ${n(d.messages)}건·세션 ${n(d.sessions)}·출발지 ${n(d.origins)}·의견 ${n(d.opinions)}·위치 ${n(d.locations)}·선호 ${n(d.profile)}·추천 기록 ${n(d.audits)}`);
        }
        views.users();
      } catch (e) { note(e.message, true); }
    });
  },
  async sessions(opt = {}) {
    const all = opt.all ? '?all=1' : '';
    const { sessions } = await api('/v1/admin/sessions' + all);
    view.innerHTML = `<div class="tool"><h2>${opt.all ? '최근 세션' : '접속 중인 세션'} ${sessions.length}</h2><div class="acts"><button id="tg">${opt.all ? '접속 중만' : '최근 전체 보기'}</button><button id="rf">새로고침</button></div></div>
    <div class="scroll"><table class="tbl"><tr><th>사용자</th><th>시작</th><th>남은 시간·종료</th><th class="num">질문</th><th class="num">AI 호출·토큰</th><th>외부 API 호출</th><th>작업</th></tr>
    ${sortNewest(sessions, s => s.created_at).map(s => { const left = Math.max(0, Math.round((new Date(s.expires_at) - Date.now()) / 1000));
      const end = s.active ? `<span class="pill ok">${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</span>` : `${dt(s.ended_at)}<br><span class="sub">${esc({ logout: '로그아웃', expired: '시간 만료', revoked: '강제 종료', replaced: '새 로그인', disabled: '계정 중지' }[s.end_reason] ?? s.end_reason ?? '만료')}</span>`;
      const apis = Object.entries(s.api_calls || {}).map(([k, v]) => `${esc(k)} ${v}`).join(', ') || '-';
      return `<tr><td><b>${esc(s.login_id)}</b><br><span class="sub">${esc(s.display_name)} · ${esc(s.device ? devPlat(s.device) : s.client ?? '')} · ${esc(devBrowser(s.device))}</span></td><td>${dt(s.created_at)}</td><td>${end}</td><td class="num">${n(s.message_count)}</td>
        <td class="num">${n(s.llm_calls)} · ${n(s.tokens_in + s.tokens_out)}</td><td class="sub">${apis}</td>
        <td><div class="acts"><button data-chat="${s.id}" data-label="${esc(s.login_id)}">대화</button>${s.active ? `<button class="danger" data-revoke="${s.id}">강제 종료</button>` : ''}</div></td></tr>`; }).join('')}</table></div>`;
    $('#tg').onclick = () => views.sessions({ all: !opt.all }); $('#rf').onclick = () => views.sessions(opt);
    view.querySelectorAll('[data-revoke]').forEach(b => b.onclick = async () => { if (!confirm('이 세션을 강제 종료할까요?')) return; await api(`/v1/admin/sessions/${b.dataset.revoke}/revoke`, { method: 'POST', body: '{}' }); note('세션을 종료했어요'); views.sessions(opt); });
    view.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => go('chats', { session: b.dataset.chat, label: b.dataset.label }));
  },
  async usage() {
    const { usage } = await api('/v1/admin/usage?days=14');
    const tot = usage.reduce((a, r) => ({ m: a.m + r.messages, t: a.t + r.tokens_in + r.tokens_out, s: a.s + r.sessions, b: a.b + r.blocked }), { m: 0, t: 0, s: 0, b: 0 });
    view.innerHTML = `<div class="tool"><h2>최근 14일 사용량</h2><span class="sub">로그인 ${n(tot.s)} · 질문 ${n(tot.m)} · AI 토큰 ${n(tot.t)} · 한도 거절 ${n(tot.b)}</span></div>
    <div class="scroll"><table class="tbl"><tr><th>날짜</th><th>사용자</th><th class="num">로그인</th><th class="num">질문</th><th class="num">AI 호출</th><th class="num">토큰(입력/출력)</th><th class="num">거절</th><th>외부 API 호출</th></tr>
    ${sortNewest(usage, r => r.day, () => null).map(r => `<tr><td>${String(r.day).slice(0, 10)}</td><td>${esc(r.login_id)}</td><td class="num">${n(r.sessions)}</td><td class="num">${n(r.messages)}</td><td class="num">${n(r.llm_calls)}</td>
      <td class="num">${n(r.tokens_in)}/${n(r.tokens_out)}</td><td class="num">${n(r.blocked)}</td><td class="sub">${Object.entries(r.api_calls || {}).map(([k, v]) => `${esc(k)} ${v}`).join(', ') || '-'}</td></tr>`).join('')}</table></div>`;
  },
  async chats(opt = {}) {
    if (!opt.session && !opt.user) { view.innerHTML = '<div class="card"><p class="sub">세션 탭이나 사용자 탭에서 "대화"를 눌러 열람할 대화를 고르세요.</p></div>'; return; }
    const qs = opt.session ? `session=${opt.session}` : `user=${opt.user}`;
    const { messages } = await api(`/v1/admin/chats?${qs}&limit=300`);
    view.innerHTML = `<div class="tool"><h2>대화 로그 · ${esc(opt.label ?? '')}</h2><span class="sub">${messages.length}건 · 주소 번지는 저장 시 가려짐 · 보관 30일</span></div>
    <div class="chatlog">${messages.map(m => `<div class="m ${m.role}">${esc(m.content).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')}<div class="meta">${dt(m.created_at)} · ${esc(m.login_id ?? '')} · ${esc(m.intent ?? '')}${m.latency_ms ? ` · ${m.latency_ms}ms` : ''}${m.tokens_in ? ` · 토큰 ${m.tokens_in}/${m.tokens_out}` : ''}</div></div>`).join('') || '<p class="sub">대화 없음</p>'}</div>`;
  },
  async logins() {
    const { logins } = await api('/v1/admin/logins');
    view.innerHTML = `<div class="tool"><h2>로그인 기록(최근 200)</h2></div><div class="scroll"><table class="tbl"><tr><th>시각</th><th>아이디</th><th>결과</th><th>기기</th></tr>
    ${sortNewest(logins, l => l.at, () => null).map(l => `<tr><td>${dt(l.at)}</td><td>${esc(l.login_id)}</td><td><span class="pill ${l.success ? 'ok' : 'bad'}">${l.success ? '성공' : '실패'}</span> <span class="sub">${esc(l.reason ?? '')}</span></td><td class="sub">${esc((l.user_agent ?? '').slice(0, 60))}</td></tr>`).join('')}</table></div>`;
  },
  async skills() {
    const r = await api('/v1/admin/skills');
    const ul = a => `<ul class="sk-ul">${(a ?? []).map(x => `<li>${esc(x)}</li>`).join('') || '<li class="sub">없음</li>'}</ul>`;
    view.innerHTML = `<div class="tool"><h2>에이전트 스킬 ${r.skills.length}개 <span class="sub">v${esc(r.version)}</span></h2></div>
    <p class="sub">${esc(r.framework)}. 원본은 백엔드 <code>skills/registry.json</code>, 대화마다 의도에 맞는 스킬 id가 기록됩니다.</p>
    <details class="card"><summary><b>공통 원칙</b></summary>${ul(r.principles)}</details>
    ${r.skills.map(s => `<details class="card sk"><summary><b>${esc(s.name)}</b> <code>${esc(s.id)}</code><div class="sub">${esc(s.goal)}</div><div class="sk-tags">${s.intents.map(i => `<span class="pill ok">${esc(i)}</span>`).join('')}</div></summary>
      <h4>1. API 명세</h4><div class="scroll"><table class="tbl"><tr><th>호출</th><th>입력</th><th>출력</th></tr>${s.endpoints.map(e => `<tr><td><code>${esc(e.method)} ${esc(e.path)}</code></td><td class="sub">${esc(e.input)}</td><td class="sub">${esc(e.output)}</td></tr>`).join('')}</table></div>
      <p class="sub">제공기관: ${s.providers.map(esc).join(' · ')}</p>
      <h4>2. 의도</h4>${ul(s.examples.map(x => '"' + x + '"'))}
      <h4>3. 문맥</h4><p class="sub">필수</p>${ul(s.context.required)}<p class="sub">선택</p>${ul(s.context.optional)}${s.context.memory?.length ? `<p class="sub">기억·상태</p>${ul(s.context.memory)}` : ''}
      <h4>4. 실행 조건</h4>${ul(s.conditions)}<p class="sub">실패 시 대체</p>${ul(s.fallbacks)}
      <h4>참고한 외부 MCP</h4>${ul(s.references)}</details>`).join('')}`;
  },
  // 접속현황: 메인(로그인)·이용 신청 화면 방문자(하루 IP 1회) — 시간별·일간·요일별·주간별·월간·시즌별·연간(섹션 탭)
  async visits(opt = {}) {
    const days = [7, 14, 30, 90].includes(opt.days) ? opt.days : 30;
    const { visits } = await api(`/v1/admin/visits?days=${days}`);
    const draw = () => {
      view.innerHTML = visitsHtml(visits, days, view.clientWidth - 50, visitsUi);
      view.querySelectorAll('[data-vdays]').forEach(b => b.onclick = () => views.visits({ days: Number(b.dataset.vdays) }));
      $('#vRefresh').onclick = async () => { const b = $('#vRefresh'); b.disabled = true; b.textContent = '불러오는 중…'; await views.visits({ days }); };
    };
    draw(); visitsRedraw = draw;
  },
  async reports() {
    const { reports } = await api('/v1/admin/reports?limit=90');
    const ST = { ok: '<span class="pill ok">정상</span>', warn: '<span class="pill warn">주의</span>', critical: '<span class="pill bad">위험</span>' };
    view.innerHTML = `<div class="tool"><h2>서버 운영 리포트</h2><div class="acts"><button id="genReport">오늘 리포트 지금 만들기</button></div></div>
    <p class="sub">매일 00:10(한국 시간)에 전날 리포트를 자동으로 만들고 Slack 로그 채널에 요약을 보내요. 수동 생성은 오늘 0시부터 지금까지를 집계해요. 리포트는 2년, 시간별 지표는 180일 보관해요.</p>
    ${reports.length ? `<div class="rep-list">${sortNewest(reports, r => r.generated_at ?? r.date, r => r.date).map(r => `<button class="rep-item" data-date="${esc(r.date)}"><div class="rep-top"><b>${esc(r.date)}</b>${ST[r.status] ?? esc(r.status)}${r.alert_count ? `<span class="sub">경보 ${r.alert_count}</span>` : ''}<span class="sub">${r.trigger === 'auto' ? '자동' : '수동'} · ${dt(r.generated_at)}</span></div>
      <div class="rep-nums"><span>요청 <b>${n(r.requests)}</b></span><span>로그인 <b>${n(r.users)}</b>명</span><span>질문 <b>${n(r.questions)}</b></span></div></button>`).join('')}</div>` : '<div class="card"><p class="sub">아직 만들어진 리포트가 없어요. 위 버튼으로 오늘 리포트를 만들어 보세요.</p></div>'}`;
    $('#genReport').onclick = async () => { const b = $('#genReport'); b.disabled = true; b.textContent = '만드는 중…'; try { const { report } = await api('/v1/admin/reports/generate', { method: 'POST', body: '{}' }); go('report', { date: report.date }); } catch (e) { note(e.message, true); b.disabled = false; b.textContent = '오늘 리포트 지금 만들기'; } };
    view.querySelectorAll('[data-date]').forEach(b => b.onclick = () => go('report', { date: b.dataset.date }));
  },
  async report(opt = {}) {
    const { report: r } = await api(`/v1/admin/reports/${opt.date}`); const m = r.metrics, t = m.traffic, u = m.users, res = m.resources;
    const ST = { ok: ['정상', 'ok'], warn: ['주의', 'warn'], critical: ['위험', 'bad'] }[r.status] ?? [r.status, ''];
    const kv = rows => `<dl class="kv rep-kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('')}</dl>`;
    const pctTxt = v => v == null ? '-' : (Math.round(v * 1000) / 10) + '%';
    const hours = Array.from({ length: 24 }, (_, i) => { const h = (t.hourly ?? []).find(x => Number(x.h) === i); return { i, n: h?.n ?? 0, e: h?.e ?? 0 }; }), hmax = Math.max(1, ...hours.map(h => h.n));
    view.innerHTML = `<div class="tool"><div class="acts"><button id="backReports">← 리포트 목록</button></div><h2>운영 리포트 · ${esc(r.date)} <span class="pill ${ST[1]}">${ST[0]}</span></h2></div>
    <p class="sub">${esc(r.summary)}<br>${r.trigger === 'auto' ? '자동' : '수동'} 생성 ${dt(r.generated_at)} · 집계 ${dt(r.period_start)} ~ ${dt(r.period_end)} · 백엔드 v${esc(r.version ?? '-')}</p>
    <div class="card"><h3>경보 ${r.alerts.length}건</h3>${r.alerts.length ? `<ul class="rep-alerts">${r.alerts.map(a => `<li class="${a.level}"><span class="pill ${a.level === 'critical' ? 'bad' : 'warn'}">${a.level === 'critical' ? '위험' : '주의'}</span> <b>${esc(a.area)}</b> ${esc(a.message)}</li>`).join('')}</ul>` : '<p class="sub">경보 없음 — 모든 지표가 기준 안에 있어요.</p>'}</div>
    <div class="card"><h3>가용성·트래픽</h3>${kv([['서버 재시작', `${n(m.availability.restarts)}회`], ['요청', `${n(t.requests)}건 (가장 많은 시간 ${t.peakHour ? esc(t.peakHour.h) + '시 ' + n(t.peakHour.n) + '건' : '-'})`], ['오류', `서버 오류(5xx) ${n(t.errors5xx)}건 (${pctTxt(t.errorRate5xx)}) · 요청 오류(4xx) ${n(t.errors4xx)}건 · 요청 제한(429) ${n(t.rateLimited429)}건`], ['응답 시간', `평균 ${t.avgMs ?? '-'}ms · 95% ${t.p95Ms ?? '-'}ms 이하`], ['클라이언트 오류 보고', `${n(m.errors.clientReports)}건`]])}
      <div class="rep-hours" aria-label="시간별 요청">${hours.map(h => `<i title="${h.i}시 ${h.n}건" style="height:${Math.max(2, h.n / hmax * 100)}%" class="${h.e ? 'err' : ''}"></i>`).join('')}</div><div class="rep-axis"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
      ${t.topRoutes?.length ? `<div class="scroll"><table class="tbl"><tr><th>많이 쓴 경로</th><th class="num">요청</th><th class="num">평균</th><th class="num">최대</th><th class="num">5xx</th></tr>${t.topRoutes.map(x => `<tr><td>${esc(x.route)}</td><td class="num">${n(x.requests)}</td><td class="num">${x.avgMs}ms</td><td class="num">${x.maxMs}ms</td><td class="num">${n(x.errors5xx)}</td></tr>`).join('')}</table></div>` : ''}</div>
    <div class="card"><h3>사용자·서비스</h3>${kv([['로그인', `성공 ${n(u.loginOk)} · 실패 ${n(u.loginFail)} · 이용자 ${n(u.activeUsers)}명`], ['신청·승인', `신청 ${n(u.registrations)} · 승인 ${n(u.approvals)} · 거절 ${n(u.rejections)}`], ['질문·AI', `질문 ${n(u.questions)} · AI 호출 ${n(u.llmCalls)} · 토큰 ${n(u.tokens)} · 한도 거절 ${n(u.blockedByLimit)}`], ['답변 시간', `평균 ${u.answer?.avgMs ?? '-'}ms · 95% ${u.answer?.p95Ms ?? '-'}ms (${n(u.answer?.count)}건)`], ['의견', `${n(u.opinions)}건${u.avgRating != null ? ` · 평균 ${u.avgRating}점` : ''}`],
      ['정원', `오늘 신청 ${u.capacity.registers.used}/${u.capacity.registers.max} · 베타 테스터 ${u.capacity.users.used}/${u.capacity.users.max} · 오늘 로그인 ${u.capacity.logins.used}/${u.capacity.logins.max}`]])}</div>
    <div class="card"><h3>외부 API 사용량</h3>${m.external.length ? `<div class="scroll"><table class="tbl"><tr><th>제공기관</th><th class="num">호출</th><th class="num">하루 한도</th><th>사용률</th><th class="num">오류</th></tr>${m.external.map(e => `<tr><td>${esc(e.provider)}</td><td class="num">${n(e.calls)}</td><td class="num">${e.quota ? n(e.quota) : '-'}</td><td>${e.usage != null ? `<div class="ubar"><i style="width:${Math.min(100, e.usage * 100).toFixed(1)}%"${e.usage >= 0.8 ? ' class="over"' : ''}></i></div><span class="sub">${pctTxt(e.usage)}</span>` : '-'}</td><td class="num">${n(e.errors)}</td></tr>`).join('')}</table></div><p class="sub">로그인 사용자 요청에서 실제로 호출한 수(캐시 적중 제외)</p>` : '<p class="sub">호출 기록 없음</p>'}</div>
    <div class="card"><h3>오류 로그</h3>${kv([['건수', `오류 ${n(m.errors.error)} · 경고 ${n(m.errors.warn)} · 정보 ${n(m.errors.info)}`]])}${m.errors.top.length ? `<ul class="qlist">${m.errors.top.map(e => `<li><span class="sub">${n(e.n)}회 · 마지막 ${dt(e.last)}</span><div>${esc(e.title)}</div></li>`).join('')}</ul>` : '<p class="sub">오류·경고 없음</p>'}</div>
    <div class="card"><h3>자원·백업 <span class="sub">(${dt(res.sampledAt)} 측정)</span></h3>${kv([['서버 프로세스', `가동 ${res.process.uptimeH}시간 · 메모리 ${res.process.rssMB}MB · Node ${esc(res.process.node)}`], ['호스트', `CPU ${res.host.cpus}개 · 부하 ${res.host.load.join(' / ')} · 메모리 ${res.host.memTotalGB}GB`],
      ['디스크', res.disk ? `남은 공간 ${res.disk.freeGB}GB / ${res.disk.totalGB}GB (${pctTxt(res.disk.freeRatio)})` : '-'], ['DB', `${res.db.sizeMB}MB · 큰 테이블 ${res.db.tables.slice(0, 3).map(x => `${esc(x.name)} ${x.sizeMB}MB`).join(', ')}`],
      ['백업', res.backup.latest ? `마지막 ${dt(res.backup.latest.at)} · ${esc(res.backup.latest.file)} (${res.backup.latest.sizeMB}MB)` : '<span class="st-error">백업 파일 없음</span>'], ['Notion 요약', res.notionSummary?.log ? esc(res.notionSummary.log) : '-']])}</div>
    <div class="card"><h3>AI</h3>${kv([['상태', m.ai.status?.available === false ? '<span class="pill bad">크레딧 소진 잠금</span>' : '<span class="pill ok">이용 가능</span>'], ['크레딧', m.ai.credit?.remaining != null ? `${n(m.ai.credit.remaining)} / ${n(m.ai.credit.total)} (${dt(m.ai.credit.checkedAt)} 확인값)` : '확인 기록 없음']])}</div>`;
    $('#backReports').onclick = () => go('reports');
  },
  async user_usage(opt = {}) {
    const { user, days } = await api(`/v1/admin/users/${opt.user}/usage?days=30`);
    const max = Math.max(user.dailyTokens || 0, ...days.map(d => d.tokens), 1), sum = days.reduce((a, d) => a + d.tokens, 0);
    view.innerHTML = `${backBar(`토큰 사용 기록 · ${esc(user.loginId)}`)}<p class="sub">최근 30일 · 합계 ${n(sum)} 토큰 · 하루 한도 ${n(user.dailyTokens)} · 사용이 없던 날은 빠져요</p>
    ${days.length ? `<div class="scroll"><table class="tbl"><tr><th>날짜</th><th class="num">토큰(입력/출력)</th><th>한도 대비</th><th class="num">AI 호출</th><th class="num">질문</th><th class="num">로그인</th></tr>
    ${sortNewest(days, d => d.day, d => d.day).map(d => `<tr><td>${esc(d.day)}</td><td class="num"><b>${n(d.tokens)}</b><br><span class="sub">${n(d.tokensIn)} / ${n(d.tokensOut)}</span></td><td><div class="ubar"><i style="width:${Math.min(100, d.tokens / max * 100).toFixed(1)}%"${user.dailyTokens && d.tokens > user.dailyTokens ? ' class="over"' : ''}></i></div><span class="sub">${user.dailyTokens ? Math.round(d.tokens / user.dailyTokens * 100) + '%' : '-'}</span></td><td class="num">${n(d.llmCalls)}</td><td class="num">${n(d.messages)}${d.blocked ? `<br><span class="sub">거절 ${d.blocked}</span>` : ''}</td><td class="num">${n(d.sessions)}</td></tr>`).join('')}</table></div>` : '<div class="card"><p class="sub">최근 30일 사용 기록이 없어요.</p></div>'}`;
    bindBack();
  },
  async user_questions(opt = {}) {
    const { user, days } = await api(`/v1/admin/users/${opt.user}/questions?days=30`);
    view.innerHTML = `${backBar(`질문 기록 · ${esc(user.loginId)}`)}<p class="sub">최근 30일 · 날짜별 질문 ${n(days.reduce((a, d) => a + d.count, 0))}건 · 주소 번지는 저장할 때 가려짐</p>
    ${days.length ? sortNewest(days, d => d.day, d => d.day).map((d, i) => `<details class="card qday"${i === 0 ? ' open' : ''}><summary><b>${esc(d.day)}</b> <span class="pill ok">질문 ${d.count}</span></summary><ul class="qlist">${sortNewest(d.items, m => m.at, () => null).map(m => `<li><span class="sub">${esc(new Date(m.at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }))}${m.intent ? ' · ' + esc(m.intent) : ''}</span><div>${esc(m.content)}</div></li>`).join('')}</ul></details>`).join('') : '<div class="card"><p class="sub">최근 30일 질문이 없어요.</p></div>'}
    <div class="acts" style="margin-top:8px"><button id="toChats">답변까지 전체 대화 보기</button></div>`;
    bindBack(); $('#toChats').onclick = () => go('chats', { user: opt.user, label: user.loginId });
  },
  async user_logins(opt = {}) {
    const { user, logins } = await api(`/v1/admin/users/${opt.user}/logins?days=30`);
    const ST = { granted: '<span class="pill ok">허용</span>', denied: '<span class="pill warn">거부</span>', unavailable: '<span class="pill">확인 불가</span>', none: '<span class="sub">요청 전·이전 버전</span>' };
    view.innerHTML = `${backBar(`로그인 위치 기록 · ${esc(user.loginId)}`)}<p class="sub">최근 30일 로그인 · 위치는 사용자가 허용한 경우만 약 100m 단위로 저장하고 30일 뒤 지워요</p>
    ${logins.length ? `<div class="scroll"><table class="tbl"><tr><th>로그인</th><th>기기</th><th>위치 동의</th><th>위경도</th><th>지도</th></tr>
    ${sortNewest(logins, l => l.at, () => null).map(l => `<tr><td>${dt(l.at)}${l.endedAt ? `<br><span class="sub">종료 ${dt(l.endedAt)}${l.endReason ? ' · ' + esc(l.endReason) : ''}</span>` : ''}</td><td>${esc(devPlat(l.device))}<br><span class="sub">${esc(devBrowser(l.device))}</span></td><td>${ST[l.locationStatus] ?? esc(l.locationStatus)}</td>
      <td>${l.location ? `${l.location.lat.toFixed(3)}, ${l.location.lon.toFixed(3)}${l.location.address ? ` (${esc(l.location.address)} 부근)` : ''}${l.location.accuracyM ? `<br><span class="sub">오차 약 ${n(l.location.accuracyM)}m</span>` : ''}` : '-'}</td>
      <td>${l.location ? `<a href="https://map.kakao.com/link/map/${encodeURIComponent(user.loginId + ' 로그인')},${l.location.lat},${l.location.lon}" target="_blank" rel="noopener noreferrer">카카오맵</a>` : '-'}</td></tr>`).join('')}</table></div>` : '<div class="card"><p class="sub">최근 30일 로그인 기록이 없어요.</p></div>'}`;
    bindBack();
  },
  async opinions(opt = {}) {
    const { opinions } = await api('/v1/admin/opinions' + (opt.user ? `?user=${opt.user}` : ''));
    const avg = opinions.filter(o => o.rating).map(o => o.rating);
    view.innerHTML = `${opt.user ? backBar(`의견 · ${esc(opt.label ?? '')}`) : '<div class="tool"><h2>의견 보내기(최근 200)</h2></div>'}<p class="sub">사용자가 하단 '의견' 탭에서 보낸 의견이에요. 새 의견은 Slack 18_gofishing_feedback 채널로도 알려 드려요.${avg.length ? ` 평균 만족도 ${(avg.reduce((a, b) => a + b, 0) / avg.length).toFixed(1)}점(${avg.length}건)` : ''}</p>
    ${opinions.length ? `<div class="scroll"><table class="tbl"><tr><th>시각</th><th>아이디</th><th>만족도</th><th>의견</th></tr>
    ${sortNewest(opinions, o => o.createdAt).map(o => `<tr><td>${dt(o.createdAt)}</td><td>${esc(o.loginId ?? '')}</td><td>${o.rating ? '★'.repeat(o.rating) + '☆'.repeat(5 - o.rating) : '<span class="sub">-</span>'}</td><td style="white-space:pre-wrap">${esc(o.text)}</td></tr>`).join('')}</table></div>` : '<div class="card"><p class="sub">아직 받은 의견이 없어요.</p></div>'}`;
    bindBack();
  },
  // 체험 화면 「주소로 찾기」에서 고른 주소(보관 기간 없음). 구분값은 접속 IP 의 해시(체험·xxxxxxxx), IP 원문은 없음
  async trialAddresses(opt = {}) {
    const full = !!opt.full;
    const { addresses } = await api(`/v1/admin/trial-addresses?limit=1000${full ? '&full=1&purpose=view' : ''}`);
    const list = sortNewest(addresses, a => a.createdAt), mode = opt.mode === 'region' ? 'region' : 'list';
    const visitors = new Set(list.map(a => a.visitor)).size;
    const area = a => String(a.coarse ?? '').split(' ').slice(0, 2).join(' ') || '알 수 없음'; // 시·도 + 시·군·구
    const groups = [...list.reduce((m, a) => { const k = area(a); const g = m.get(k) ?? { n: 0, visitors: new Set(), dongs: new Map(), last: a.createdAt }; g.n++; g.visitors.add(a.visitor); const d = String(a.coarse ?? '').split(' ').slice(2).join(' ') || '-'; g.dongs.set(d, (g.dongs.get(d) ?? 0) + 1); m.set(k, g); return m; }, new Map())].sort((x, y) => y[1].n - x[1].n);
    const top = groups.slice(0, 5).map(([k, g]) => `${esc(k)} ${n(g.n)}`).join(' · ');
    const table = mode === 'region'
      ? `<div class="scroll"><table class="tbl"><tr><th>지역(시·도 시·군·구)</th><th class="num">건수</th><th class="num">구분값</th><th>많이 고른 동</th><th>최근</th></tr>
        ${groups.map(([k, g]) => `<tr><td><b>${esc(k)}</b></td><td class="num">${n(g.n)}</td><td class="num">${n(g.visitors.size)}</td><td>${[...g.dongs].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([d, c]) => `${esc(d)} ${n(c)}`).join(' · ')}</td><td>${dt(g.last)}</td></tr>`).join('')}</table></div>`
      : `<div class="scroll"><table class="tbl"><tr><th>시각</th><th>구분값</th><th>조회 출발지</th><th>도로명·지번</th><th>우편번호·건물명</th><th>검색어</th></tr>
        ${list.map(a => `<tr><td>${dt(a.createdAt)}</td><td>${esc(a.visitor)}</td><td>${esc(a.coarse)}</td><td>${esc(a.roadAddress ?? '-')}${a.jibunAddress ? `<br><span class="sub">${esc(a.jibunAddress)}</span>` : ''}</td><td>${esc(a.zonecode ?? '-')}${a.buildingName ? ` · ${esc(a.buildingName)}` : ''}</td><td>${esc(a.query ?? '-')}<br><button class="mini-btn" data-purge="${esc(a.visitor)}">이 구분값 기록 삭제</button></td></tr>`).join('')}</table></div>`;
    view.innerHTML = `<div class="tool"><h2>체험 주소(최근 1000)</h2><div class="acts"><button data-mode="list" class="${mode === 'list' ? 'on' : ''}">목록</button><button data-mode="region" class="${mode === 'region' ? 'on' : ''}">지역별</button><button id="taFull" class="${full ? 'on' : ''}">${full ? '가려서 보기' : '전체 주소 보기'}</button><button id="taCsv"${list.length ? '' : ' disabled'}>CSV 내려받기</button></div></div>
    <p class="sub">가입 없이 체험 화면에서 「주소로 찾기」로 고른 주소예요. 구분값은 접속 IP 를 해시한 값이라 같은 사람(같은 IP)이면 같은 값이고, IP 원문은 저장하지 않아요. ${full ? '<b>전체 주소를 보고 있어요(작업 기록에 남아요).</b>' : '집 주소일 수 있어 번지·건물명·우편번호 뒷자리는 가려서 보여 드려요.'}</p>
    <div class="card"><p class="sub">${n(list.length)}건 · 구분값 ${n(visitors)}개 · 지역 ${n(groups.length)}곳${top ? ` · 많이 찾은 지역 ${top}` : ''}</p></div>
    ${list.length ? table : '<div class="card"><p class="sub">아직 저장된 체험 주소가 없어요.</p></div>'}`;
    view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => go('trialAddresses', { mode: b.dataset.mode, full }));
    const askFull = what => dialog(`<h2>${what}</h2><p class="hint">집 주소일 수 있는 전체 주소(번지·건물명·우편번호)를 열어요. 연 사람과 시각이 작업 기록에 남아요. 꼭 필요할 때만 열어 주세요.</p>`, () => true);
    $('#taFull').onclick = async () => { if (full) return go('trialAddresses', { mode }); if (await askFull('전체 주소 보기')) go('trialAddresses', { mode, full: true }); };
    const csv = $('#taCsv'); if (csv) csv.onclick = async () => {
      if (!(await askFull('CSV 내려받기(전체 주소)'))) return;
      const all = sortNewest((await api('/v1/admin/trial-addresses?limit=1000&full=1&purpose=csv')).addresses, a => a.createdAt);
      downloadCsv(`체험주소-${new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)}.csv`,
        ['시각', '구분값', '조회 출발지', '도로명', '지번', '우편번호', '건물명', '검색어'], all.map(a => [new Date(a.createdAt).toISOString(), a.visitor, a.coarse, a.roadAddress, a.jibunAddress, a.zonecode, a.buildingName, a.query]));
    };
    view.querySelectorAll('[data-purge]').forEach(b => b.onclick = async () => {
      const v = b.dataset.purge;
      if (!(await dialog(`<h2>체험 기록 삭제</h2><p class="hint"><b>${esc(v)}</b>의 체험 주소·체험 의견·체험 사용량을 모두 지워요. <b>되돌릴 수 없어요.</b> 지운 건수만 작업 기록에 남아요.</p>`, () => true))) return;
      try { const r = await api('/v1/admin/trial-visitors/purge', { method: 'POST', body: JSON.stringify({ visitor: v }) }); note(`지웠어요: 주소 ${n(r.deleted.addresses)}건·의견 ${n(r.deleted.opinions)}건`); go('trialAddresses', { mode, full }); }
      catch (e) { note(e.message, true); }
    });
  },
  // 체험 → 이용 신청 전환(같은 날 같은 사람을 접속 구분값으로 이어서 셈). 앞 단계 대비·체험 방문 대비 비율
  async funnel(opt = {}) {
    const days = [7, 14, 30, 60, 90].includes(Number(opt.days)) ? Number(opt.days) : 30;
    const r = await api(`/v1/admin/funnel?days=${days}`);
    const pct = v => v == null ? '-' : `${Math.round(v * 1000) / 10}%`;
    const max = Math.max(1, ...r.funnel.map(f => f.fromTry));
    view.innerHTML = `<div class="tool"><h2>체험 전환</h2><div class="acts">${[7, 14, 30, 60, 90].map(d => `<button data-days="${d}" class="${d === days ? 'on' : ''}">${d}일</button>`).join('')}</div></div>
    <p class="sub">${esc(r.from)} ~ ${esc(r.today)} · 가입 없이 체험 화면에서 이용 신청까지 몇 명이 이어졌는지예요. 같은 날 같은 사람(접속 구분값)만 이어서 세고, 날짜가 바뀌면 이어지지 않아요. 신청 화면 방문·신청 완료는 체험 화면을 거친 사람만 비율에 넣어요.</p>
    <div class="card"><div class="fn-list">${r.funnel.map((f, i) => `<div class="fn-row"><div class="fn-head"><b>${i + 1}. ${esc(f.label)}</b><span>${n(f.fromTry)}명${f.visitors !== f.fromTry ? ` <span class="sub">(전체 ${n(f.visitors)})</span>` : ''}</span></div>
      <div class="ubar fn-bar"><i style="width:${(f.fromTry / max * 100).toFixed(1)}%"></i></div><div class="sub">${i ? `앞 단계 대비 ${pct(f.ofPrev)} · 체험 방문 대비 ${pct(f.ofTry)}` : '기준'}</div></div>`).join('')}</div></div>
    <div class="scroll"><table class="tbl"><tr><th>날짜</th><th class="num">체험 방문</th><th class="num">추천 조회</th><th class="num">브리핑</th><th class="num">신청 이동</th><th class="num">신청 완료</th></tr>
      ${[...r.daily].reverse().map(d => `<tr><td>${esc(d.day)}</td><td class="num">${n(d.try_view)}</td><td class="num">${n(d.try_ask)}</td><td class="num">${n(d.try_brief)}</td><td class="num">${n(d.try_cta)}</td><td class="num">${n(d.register_done)}</td></tr>`).join('')}</table></div>`;
    view.querySelectorAll('[data-days]').forEach(b => b.onclick = () => go('funnel', { days: b.dataset.days }));
  },
  // 보안: 관리자 2단계 인증(TOTP). 등록 시작 → 인증 앱에 QR/키 넣기 → 지금 번호로 켜기. 끄려면 지금 번호 확인
  async security() {
    const { enabled } = await api('/v1/auth/totp');
    $('#mfaBanner').hidden = enabled;
    view.innerHTML = `<div class="tool"><h2>보안 · 2단계 인증</h2></div>
    <div class="card"><p>상태: ${enabled ? '<span class="pill ok">켜짐</span> 로그인할 때 인증 앱의 6자리 번호를 함께 받아요.' : '<span class="pill bad">꺼짐</span> 비밀번호만으로 로그인돼요.'}</p>
      <p class="sub">구글 OTP·Microsoft Authenticator 같은 인증 앱을 써요. 휴대폰을 잃어버리면 맥미니에서 <code>node scripts/admin/user.mjs totp-reset &lt;아이디&gt;</code> 로 끈 뒤 다시 등록해요.</p>
      <div class="acts">${enabled ? '<button id="mfaOff" class="danger">2단계 인증 끄기</button>' : '<button id="mfaOn">2단계 인증 켜기</button>'}</div></div>
    <div id="mfaSetup"></div>`;
    const on = $('#mfaOn'), off = $('#mfaOff');
    if (on) on.onclick = startTotpSetup;
    if (off) off.onclick = async () => {
      const code = await dialog('<h2>2단계 인증 끄기</h2><p class="hint">인증 앱의 지금 번호를 넣어야 꺼져요. 끄면 비밀번호만으로 관리자 로그인이 돼요.</p><label>6자리 번호<input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code"></label>', fd => String(fd.get('code')).trim());
      if (!code) return;
      try { await api('/v1/auth/totp/disable', { method: 'POST', body: JSON.stringify({ code }) }); note('2단계 인증을 껐어요'); go('security'); } catch (e) { note(e.message, true); }
    };
  },
  async actions() {
    const { actions } = await api('/v1/admin/actions');
    view.innerHTML = `<div class="tool"><h2>관리자 작업 기록</h2></div><div class="scroll"><table class="tbl"><tr><th>시각</th><th>관리자</th><th>작업</th><th>대상</th><th>내용</th></tr>
    ${sortNewest(actions, a => a.at).map(a => `<tr><td>${dt(a.at)}</td><td>${esc(a.admin ?? 'CLI')}</td><td>${esc(a.action)}</td><td>${esc(a.target ?? '')}</td><td class="sub">${esc(JSON.stringify(a.detail ?? {}))}</td></tr>`).join('')}</table></div>`;
  }
};
// 기기 표시: 아이폰 · iOS 26.7.3 / Chrome 157 (User-Agent 추정, 구버전 서버 응답은 기존 필드로 표시)
const devPlat = d => d ? [d.platform, d.model, d.os].filter(Boolean).join(' · ') : '';
const devBrowser = d => d ? (d.label ?? d.browser ?? '') : '';
const capBar = c => c ? `<div class="capbar">${[['오늘 신청', c.registers], ['베타 테스터', c.users], ['오늘 로그인', c.logins]].map(([l, v]) => `<div class="${v.used >= v.max ? 'full' : v.used >= v.max * 0.8 ? 'near' : ''}"><span>${l}</span><b>${n(v.used)} / ${n(v.max)}</b><i><em style="width:${Math.min(100, v.max ? v.used / v.max * 100 : 100).toFixed(1)}%"></em></i></div>`).join('')}</div><p class="sub">정원에 닿으면 새 신청·승인·로그인을 막아요(관리자·내부 테스터 예외).</p>` : '';
/** CSV 내려받기(엑셀 한글이 깨지지 않게 BOM, =·+·-·@ 로 시작하는 칸은 수식으로 실행되지 않게 앞에 ' ) */
function downloadCsv(name, head, rows) {
  const cell = v => { let t = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const blob = new Blob(['\ufeff' + [head, ...rows].map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
/** 2단계 인증 등록: 비밀값은 이 화면에서만 보이고(QR 은 브라우저 안에서 그림) 저장하지 않는다 */
let qrLoading = null;
const loadQr = () => window.qrcode ? Promise.resolve() : (qrLoading ??= new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.integrity = 'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k'; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { qrLoading = null; no(new Error('QR 그리기를 불러오지 못했어요. 아래 키를 직접 입력해 주세요')); }; document.head.appendChild(s); }));
async function startTotpSetup() {
  const box = $('#mfaSetup');
  try {
    const { secret, otpauth } = await api('/v1/auth/totp/setup', { method: 'POST', body: '{}' });
    box.innerHTML = `<div class="card"><h3>1. 인증 앱에 등록</h3><p class="sub">인증 앱에서 QR 을 찍거나, 휴대폰이면 아래 「인증 앱으로 열기」, 안 되면 키를 직접 입력해 주세요.</p>
      <div id="mfaQr" class="mfa-qr"></div><p><a class="link-btn" href="${esc(otpauth)}">인증 앱으로 열기</a></p><p class="sub">키(직접 입력용)</p><p class="secret">${esc(secret.replace(/(.{4})/g, '$1 ').trim())}</p>
      <h3>2. 인증 앱의 지금 번호 입력</h3><form id="mfaForm" class="acts"><input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code" placeholder="123456"><button>켜기</button></form></div>`;
    loadQr().then(() => { const q = window.qrcode(0, 'M'); q.addData(otpauth); q.make(); $('#mfaQr').innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true }); }).catch(e => { $('#mfaQr').textContent = e.message; });
    $('#mfaForm').onsubmit = async e => {
      e.preventDefault();
      try { await api('/v1/auth/totp/enable', { method: 'POST', body: JSON.stringify({ code: new FormData(e.target).get('code') }) }); box.innerHTML = ''; note('2단계 인증을 켰어요. 다음 로그인부터 인증 번호를 함께 넣어 주세요'); go('security'); }
      catch (err) { note(err.message, true); }
    };
  } catch (e) { note(e.message, true); }
}
const backBar = title => `<div class="tool"><div class="acts"><button id="backUsers">← 사용자</button></div><h2>${title}</h2></div>`;
function bindBack() { const b = $('#backUsers'); if (b) b.onclick = () => go('users'); }
async function go(v, opt) {
  current = v; visitsRedraw = null; document.querySelectorAll('#atabs button').forEach(b => b.classList.toggle('active', b.dataset.v === v)); document.querySelector('#atabs button.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  try { await views[v](opt); } catch (e) { if (e.status !== 401) view.innerHTML = `<div class="card"><p class="sub">${esc(e.message)}</p></div>`; }
}
document.querySelectorAll('#atabs button').forEach(b => b.onclick = () => go(b.dataset.v));
// 메뉴가 화면보다 넓으면 가장자리 페이드와 화살표로 "옆에 더 있어요"를 알린다(좁은 화면에서 뒤쪽 메뉴가 잘려 보이는 문제).
const tabsNav = $('#atabs'), tabsWrap = $('#atabsWrap');
function tabsEdges() {
  const max = tabsNav.scrollWidth - tabsNav.clientWidth;
  tabsWrap.classList.toggle('can-prev', tabsNav.scrollLeft > 4);
  tabsWrap.classList.toggle('can-next', tabsNav.scrollLeft < max - 4);
}
tabsNav.addEventListener('scroll', tabsEdges, { passive: true });
addEventListener('resize', tabsEdges);
tabsWrap.querySelectorAll('.atabs-arrow').forEach(b => b.onclick = () => tabsNav.scrollBy({ left: (b.classList.contains('next') ? 1 : -1) * tabsNav.clientWidth * 0.7, behavior: 'smooth' }));
tabsEdges();
// 모바일 카드형 표: 각 칸에 머리글을 data-label 로 붙여, 좁은 화면에서 '머리글: 값' 카드로 보이게 한다(CSS).
function labelTables(root = view) {
  root.querySelectorAll('table.tbl').forEach(t => {
    const rows = [...t.rows]; const head = rows.find(r => r.querySelector('th')); if (!head) return;
    head.classList.add('thead-row');
    const labels = [...head.cells].map(c => c.textContent.trim());
    rows.forEach(r => { if (r === head) return; [...r.cells].forEach((c, i) => { if (c.hasAttribute('data-label')) return; c.setAttribute('data-label', labels[i] ?? ''); if (!labels[i]) c.classList.add('no-label'); const w = document.createElement('div'); w.className = 'cell'; while (c.firstChild) w.appendChild(c.firstChild); c.appendChild(w); }); });
  });
}
new MutationObserver(() => labelTables()).observe(view, { childList: true, subtree: true });
// 접속현황 차트: 누르거나 올리면 아래 줄에 수치(휴대폰은 title 말풍선이 없어서), 화면 폭이 바뀌면 다시 그림
let visitsRedraw = null, visitsW = 0;
const visitsUi = { sec: 'daily', modes: {} }; // 고른 섹션 탭·차트 보기(하루 평균/합계 등)는 새로 고침·기간 바꿈·화면 폭 변경에도 유지
const resetRead = card => { const out = card?.querySelector('.vz-read'); if (out) out.textContent = out.dataset.hint ?? ''; card?.querySelectorAll('.vz-hit.on').forEach(x => x.classList.remove('on')); };
view.addEventListener('click', e => {
  const tab = e.target.closest?.('[data-vsec]');
  if (tab) {
    visitsUi.sec = tab.dataset.vsec;
    view.querySelectorAll('[data-vsec]').forEach(b => { const on = b === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    view.querySelectorAll('[data-vsec-pane]').forEach(p => { p.hidden = p.dataset.vsecPane !== visitsUi.sec; });
    return;
  }
  const mode = e.target.closest?.('[data-vmode]');
  if (mode) {
    const card = mode.closest('.vz-card'); visitsUi.modes[card.dataset.vsecPane] = mode.dataset.vmode;
    card.querySelectorAll('[data-vmode]').forEach(b => { const on = b === mode; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    card.querySelectorAll('[data-vpane]').forEach(p => { p.hidden = p.dataset.vpane !== mode.dataset.vmode; });
    resetRead(card);
  }
});
const showTip = e => { const t = e.target.closest?.('[data-tip]'); if (!t) return; const card = t.closest('.vz-card'); const out = card?.querySelector('.vz-read'); if (!out) return; out.textContent = t.dataset.tip; card.querySelectorAll('.vz-hit.on').forEach(x => x.classList.remove('on')); t.classList.add('on'); };
view.addEventListener('click', showTip); view.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') showTip(e); });
addEventListener('resize', () => { clearTimeout(visitsW); visitsW = setTimeout(() => visitsRedraw?.(), 250); });

(async () => {
  const h = await health();
  if (h.error) return gone(`서버 연결 실패: ${h.error}`, '서버 연결 안 됨 · 잠시 후 다시 시도해 주세요');
  if (state.authMode !== 'required') return gone('서버가 로그인 없이 동작 중이에요(AUTH_MODE=off). 관리자 기능은 로그인 모드에서만 써요.', '관리자 기능 사용 불가 · 로그인 모드 아님');
  if (!state.auth?.token) return gone('이 탭에 로그인 정보가 없어요.');
  try {
    const me = await api('/v1/auth/me');
    if (me.role !== 'admin') return gone('관리자 계정이 아니에요.', '권한 없음 · 관리자 계정이 아니에요');
    $('#userPageLink').hidden = false;
    syncExpiry(me.remainingSec);
    $('#who').textContent = `${me.user.displayName}(${me.user.loginId}) · 세션 ${me.limits.sessionMinutes}분`;
    startTimer($('#timer'), { onWarn: s => note(`약 ${s}초 뒤 자동 로그아웃돼요`), onExpire: () => { logout('expired'); gone('이용 시간이 끝나 자동 로그아웃됐어요.'); } });
    go('users');
    api('/v1/auth/totp').then(r => { $('#mfaBanner').hidden = r.enabled; }).catch(() => {});
    $('#mfaBannerGo').onclick = () => go('security');
  } catch (e) { if (e.status !== 401) gone(e.message, '확인 실패 · 잠시 후 다시 시도해 주세요'); }
})();
