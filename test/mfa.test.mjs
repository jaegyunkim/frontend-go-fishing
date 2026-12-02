// 관리자 2단계 인증 화면: 로그인 인증 번호 칸, 보안 탭(등록·끄기), 꺼져 있으면 안내, QR 라이브러리 무결성 고정
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('로그인: MFA_REQUIRED·BAD_TOTP 면 비밀번호는 두고 인증 번호 칸을 열어 다시 보냄', () => {
  const h = read('index.html'), app = read('app.js'), auth = read('auth.js');
  assert.match(h, /<div class="field totp-field" id="totpField" hidden>[\s\S]*autocomplete="one-time-code"/);
  assert.match(auth, /export async function login\(loginId, password, totp = null\)/);
  assert.match(app, /err\.code === 'MFA_REQUIRED' \|\| err\.code === 'BAD_TOTP'/);
  assert.match(app, /login\(\$\('#loginId'\)\.value\.trim\(\), pwTyped, totp\)/);
});

test('관리자 보안 탭: 등록 시작 → QR·키 → 지금 번호로 켜기, 끄기는 번호 확인, 꺼져 있으면 안내 띠', () => {
  const h = read('admin.html'), js = read('admin.js');
  assert.match(h, /<button data-v="security">보안<\/button>/);
  assert.match(h, /id="mfaBanner" class="mfa-banner" hidden/);
  assert.match(js, /api\('\/v1\/auth\/totp\/setup', \{ method: 'POST'/);
  assert.match(js, /api\('\/v1\/auth\/totp\/enable', \{ method: 'POST'/);
  assert.match(js, /api\('\/v1\/auth\/totp\/disable', \{ method: 'POST'/);
  assert.match(js, /api\('\/v1\/auth\/totp'\)\.then\(r => \{ \$\('#mfaBanner'\)\.hidden = r\.enabled; \}\)/);
});

test('QR 라이브러리: 고정 버전 원본 파일 + 무결성 값(SRI) + 익명 요청, 비밀값은 밖으로 보내지 않음(브라우저에서 그림)', () => {
  const js = read('admin.js');
  assert.match(js, /cdn\.jsdelivr\.net\/npm\/qrcode-generator@1\.4\.4\/qrcode\.js'/);
  assert.match(js, /s\.integrity = 'sha384-[A-Za-z0-9+/=]{64}'/);
  assert.match(js, /s\.crossOrigin = 'anonymous'/);
  assert.doesNotMatch(js, /chart\.googleapis|api\.qrserver|quickchart/);
});

test('내 기록 지우기: 설정 창 버튼 → 「삭제」 입력 확인 → /v1/me/purge, 처리방침에 안내', () => {
  const h = read('index.html'), app = read('app.js');
  assert.match(h, /id="btnPurge"[^>]*>내 기록 지우기</);
  assert.match(h, /<dialog id="purgeDialog"/);
  assert.match(app, /\$\('#purgeConfirm'\)\.value\.trim\(\) !== '삭제'/);
  assert.match(app, /api\('\/v1\/me\/purge', \{ method: 'POST', body: JSON\.stringify\(\{ confirm: '삭제' \}\) \}\)/);
  assert.match(read('privacy.html'), /설정 → 내 기록 지우기/);
});
