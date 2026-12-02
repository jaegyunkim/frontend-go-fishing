// 가입 없이 체험(try.html): 첫 화면 이동, 비밀키 없음, 체험 API 만 사용, 잠금 규칙(브리핑·포인트 1곳, 추천은 1순위만), 브리핑은 '해와 달'까지.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('로그인 토큰이 없으면 index.html 은 체험 화면으로, ?login=1 이면 로그인 화면', () => {
  const app = read('app.js');
  assert.match(app, /has\('login'\) \? showLogin\(\) : location\.replace\('try\.html'\)/);
  assert.match(read('index.html'), /<a class="try-link" href="try\.html">/);
});

test('체험 화면: 단계 순서(출발지 → 물어보기 → 브리핑), 로그인·베타 신청 링크, telemetry 순서', () => {
  const h = read('try.html');
  const a = h.indexOf('stepOriginTitle'), b = h.indexOf('stepAskTitle'), c = h.indexOf('stepBriefTitle');
  assert.ok(a > 0 && a < b && b < c);
  assert.match(h, /href="index\.html\?login=1"/);
  assert.match(h, /href="register\.html"/);
  assert.ok(h.indexOf('config.js') < h.indexOf('telemetry.js') && h.indexOf('telemetry.js') < h.indexOf('try.js'));
});

test('체험 스크립트: 로그인 API·AI 를 쓰지 않고 체험 API 만(noAuth)', () => {
  const js = read('try.js');
  const paths = [...js.matchAll(/api\(`?'?(\/v1\/[\w/-]+)/g)].map(m => m[1]);
  assert.ok(paths.length >= 2);
  assert.ok(paths.every(p => p.startsWith('/v1/demo/') || p === '/v1/funnel'), paths.join(','));
  assert.equal((js.match(/api\(/g) || []).length, (js.match(/noAuth: true/g) || []).length);
  assert.doesNotMatch(js, /\/v1\/chat|\/v1\/web-outlook|\/v1\/tts|\/v1\/map\/static|\/v1\/suggest/);
  assert.doesNotMatch(js, /mr_(openai|anthropic|gemini|universal)_|sk-[A-Za-z0-9]/);
});

test('잠금 규칙: 본 브리핑과 다른 포인트 · 브리핑 전 추천 2·3순위는 베타 안내', async () => {
  const js = read('try.js');
  const src = js.slice(js.indexOf('const POINT_LOCK'), js.indexOf('// ---------- 남은 질문 수'));
  let saved = null;
  const kstDay = () => '2026-12-01', briefedToday = () => saved;
  const openBeta = () => {};
  // eslint-disable-next-line no-new-func
  const lockReason = new Function('kstDay', 'briefedToday', 'openBeta', src + '; return lockReason;')(kstDay, briefedToday, openBeta);
  assert.equal(lockReason('A', 'A', 1), null, '1순위는 열림');
  assert.match(lockReason('B', 'B', 2), /1순위/);
  assert.equal(lockReason('B', 'B'), null, '대표 포인트 목록은 아무거나 1곳');
  saved = { day: '2026-12-01', pointId: 'A' };
  assert.equal(lockReason('A', 'A', 1), null, '본 포인트는 다시 볼 수 있음');
  assert.match(lockReason('C', 'C'), /1곳/);
  assert.match(lockReason('B', 'B', 2), /1곳/);
});

test('브리핑은 바다·물때·해와 달까지, 잠긴 섹션은 제목만 + 안전 안내는 항상', async () => {
  globalThis.document = { querySelector: () => null, querySelectorAll: () => [] };
  const js = read('try.js');
  const start = js.indexOf('function tideChart'), end = js.indexOf('function renderBriefing');
  const deps = `const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const GATE = {}; const badge = g => g ? '<span class="badge">' + g + '</span>' : ''; const LOCK_TAG = '<span class="lock-tag">베타 계정</span>'; const SAFETY_NOTE = '<div class="safety-note">122 119</div>';`;
  const briefingHtml = new Function(deps + js.slice(start, end).replace('export function briefingHtml', 'function briefingHtml') + '; return briefingHtml;')();
  const hourly = Array.from({ length: 24 }, (_, i) => ({ time: `${String(i).padStart(2, '0')}:00`, predictedCm: 50 + i, observedCm: null }));
  const html = briefingHtml({ date: '2026-12-01', dateLabel: '12.1(화)', point: { name: '대변항 일대', region: '부산', district: '기장군' }, safety: { gate: 'PASS', reasons: [], note: '' },
    sea: { tier: { badge: '상세' }, sun: { sunrise: '07:13', sunset: '17:11', moonrise: null, moonset: '12:39', method: '한국천문연구원 공식값' }, tide: { station: '부산', events: [{ type: '만조', time: '01:36', levelCm: 89 }] }, tideLevel: { stationName: '부산', hourly } },
    locked: [{ key: 'route', title: '가는 길' }, { key: 'emergency', title: '가장 가까운 응급실' }], sources: [], disclaimer: '해상사고 122' });
  assert.match(html, /해와 달/); assert.match(html, /월몰/); assert.match(html, /tide-chart/);
  assert.match(html, /가는 길 <span class="lock-tag">/); assert.match(html, /가장 가까운 응급실/);
  assert.doesNotMatch(html, /네이버지도 길찾기|통행료 ?[0-9]/);
  assert.match(html, /safety-note/); assert.match(html, /register\.html/);
});

test('체험 입력창은 비활성 + 안내 문구, 보내기(엔터)·입력창을 누르면 베타 사용자 신청 페이지로', () => {
  const h = read('try.html'), js = read('try.js');
  assert.match(h, /<input id="msg"[^>]*placeholder="[^"]*베타 사용자 신청[^"]*"[^>]*disabled>/);
  assert.doesNotMatch(js, /\$\('#msg'\)\.disabled = false/);
  assert.match(js, /addEventListener\('submit', e => \{ e\.preventDefault\(\); goRegister\(\); \}\)/);
  assert.match(js, /location\.href = 'register\.html'/);
});

test("질문 버튼은 '오늘 추천해줘'만 열림, 나머지 질문 버튼·예보 범위 밖 제안 버튼은 베타 안내", () => {
  const js = read('try.js');
  assert.match(js, /const OPEN_ASK = '오늘 추천해줘'/);
  assert.match(js, /b\.message === OPEN_ASK \|\| isPick\(b\) \? actionLock\(b\) : ASK_LOCK\(b\.label\)/);
  assert.match(js, /b\.onclick = goRegister; box\.appendChild\(b\)/);
  assert.match(js, /\{ label: '오늘 가까운 바다 추천해줘', message: '오늘 추천해줘' \}/);
});

test('물어보기 창 안의 잠긴 버튼·카드는 안내 창 없이 신청 페이지로 바로 이동', () => {
  const js = read('try.js');
  const chatPart = js.slice(js.indexOf('function renderMessage'), js.indexOf('function relockLists'));
  assert.match(chatPart, /if \(lock\) return goRegister\(\)/);
  assert.equal((chatPart.match(/lock \? goRegister\(\) : send\(/g) || []).length, 2, '대표 포인트 행·추천 카드');
  assert.doesNotMatch(chatPart.replace(/case 'beta_lock'[\s\S]*?break;/, ''), /openBeta\(/, '잠긴 버튼에서 안내 창을 열지 않음');
});

test('체험 바닥글: 오늘의낚시 소개 대신 의견 보내기(가입 없이 /v1/demo/opinion)', () => {
  const h = read('try.html'), js = read('try.js');
  const foot = h.slice(h.indexOf('class="try-foot"'), h.indexOf('</section>', h.indexOf('class="try-foot"')));
  assert.doesNotMatch(foot, /about\.html/);
  assert.match(foot, /id="btnOpinion"[^>]*>💬 의견 보내기/);
  assert.match(h, /<dialog id="opinionDialog"/);
  assert.match(js, /api\('\/v1\/demo\/opinion', \{ method: 'POST', noAuth: true/);
});

test('직접 로그아웃하면 체험 화면으로, 만료·자동 로그아웃은 로그인 화면 안내 유지', () => {
  const app = read('app.js');
  assert.match(app, /if \(reason === 'logout'\) \{ location\.replace\('try\.html\?logout=1'\); return; \}/);
  assert.match(read('auth.js'), /\/v1\/auth\/logout', \{ method: 'POST', keepalive: true/);
  assert.match(read('try.js'), /has\('logout'\)/);
});

test('모바일 폭 통일: 로그인·신청·소개 화면도 체험 화면과 같은 480px 단', () => {
  const css = read('style.css');
  assert.match(css, /max-width:480px/);
  assert.match(css, /\.login-view,\.about-view\{max-width:480px;margin:0 auto/);
});

test('체험: 현재 위치로 버튼 제거, 출발지는 주소로 찾기로만(위치 권한·위치 이름 조회 없음)', () => {
  const h = read('try.html'), js = read('try.js');
  assert.doesNotMatch(h, /id="btnGps"/);
  assert.doesNotMatch(js, /btnGps|geolocation|\/v1\/demo\/place-name/);
  assert.match(h, /<div class="origin-btns one">\s*<button type="button" id="btnAddr"/);
});

test('체험 → 신청 전환 단계: 방문·출발지·잠긴 기능·신청 이동만 화면이 알림', () => {
  const js = read('try.js');
  for (const s of ['try_view', 'try_origin', 'try_lock', 'try_cta']) assert.match(js, new RegExp(`step\\('${s}'\\)`), s);
  assert.doesNotMatch(js, /step\('(try_ask|try_brief|register_done)'\)/, '조회·브리핑·신청 완료는 서버가 셈');
  assert.match(js, /api\('\/v1\/funnel', \{ method: 'POST', noAuth: true, keepalive: true/);
});

test('개인정보 처리방침: 체험·로그인·신청·소개에서 연결, 실제 수집 항목·외부 서비스·권리, 검색 제외', () => {
  const p = read('privacy.html');
  for (const k of ['주소로 찾기에서 고른 주소', '접속 구분값', '대화 내용', '대략적인 위치', 'Google Analytics 4', 'MonoGPT', '카카오', '이용자 권리']) assert.ok(p.includes(k), k);
  assert.match(p, /<meta name="robots" content="noindex">/);
  for (const f of ['try.html', 'index.html', 'register.html', 'about.html']) assert.match(read(f), /href="privacy\.html"/, f);
  assert.match(read('try.html'), /주소를 고르면[^<]*동의하는 것으로 봐요/);
});

test('체험: 출발지는 처음에 비어 있고, 주소로 찾은 뒤에만 표시, 브라우저 저장소에 저장하지 않음', () => {
  const h = read('try.html'), js = read('try.js');
  assert.match(h, /<p id="originNow"[^>]*>아직 고르지 않았어요<\/p>/);
  assert.match(js, /let origin = null;/);
  assert.doesNotMatch(js, /store\.set\('gofishing\.demoOrigin'|localStorage\.setItem\('gofishing\.demoOrigin'|sessionStorage[^\n]*demoOrigin/);
  assert.match(js, /localStorage\.removeItem\('gofishing\.demoOrigin'\)/);
});

test('체험 주소로 찾기: 고른 주소 검색 결과를 서버 DB 저장 경로로 보내고, 안내 문구도 저장한다고 알림', () => {
  const h = read('try.html'), js = read('try.js');
  assert.match(js, /oncomplete: d => \{ dlg\.close\(\); const c = coarseAddress\(d\); saveAddress\(d, c\); setOrigin\(c\); \}/);
  assert.match(js, /api\('\/v1\/demo\/address', \{ method: 'POST', noAuth: true/);
  for (const k of ['zonecode', 'roadAddress', 'jibunAddress', 'buildingName', 'sido', 'sigungu', 'bname', 'query']) assert.match(js, new RegExp(k + ': d\\.' + k));
  assert.doesNotMatch(h, /정확한 주소는 저장하지 않고/);
  assert.match(h, /서비스 개선을 위해 저장/);
  assert.doesNotMatch(h, /30일간 저장/);
  assert.doesNotMatch(js, /localStorage\.setItem\('gofishing\.demoOrigin'/);
});

test('사용자 안내에는 보관 기간(○일간·○일 동안) 언급이 없음', () => {
  for (const f of ['index.html', 'try.html', 'register.html', 'about.html', 'app.js', 'try.js', 'guide.js']) {
    const t = read(f).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ''); // 주석 제외
    assert.doesNotMatch(t, /\d+\s*일\s*(간|동안)|\d+\s*일\s*보관|최근\s*\d+\s*일/, f);
  }
});

test('체험 → 가입 이어받기: 출발지가 없으면 체험 출발지 등록을 먼저 권함', () => {
  const js = read('app.js');
  assert.match(js, /api\('\/v1\/me\/trial-origin'/);
  assert.match(js, /offerTrialOrigin\(\)\.then\(offered => \{ if \(!offered/);
  assert.match(js, /if \(trialCarry && !origins\.length\) \{[^}]*addOrigin\(text\)/);
});
