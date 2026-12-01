import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('관리자 화면: 의견 보내기 옆 「체험 주소」 탭, 관리자 조회 경로 사용, 사용자 입력은 모두 esc', () => {
  const h = read('admin.html'), js = read('admin.js');
  assert.match(h, /<button data-v="opinions">의견 보내기<\/button><button data-v="trialAddresses">체험 주소<\/button>/);
  const v = js.slice(js.indexOf('async trialAddresses('), js.indexOf('async funnel('));
  assert.match(v, /api\('\/v1\/admin\/trial-addresses\?limit=1000'\)/);
  for (const k of ['visitor', 'coarse', 'roadAddress', 'jibunAddress', 'zonecode', 'buildingName', 'query']) assert.match(v, new RegExp('esc\\(a\\.' + k), k);
  assert.match(v, /sortNewest\(addresses/);
});

test('체험 주소 탭: 목록·지역별 보기, CSV 내려받기(BOM·수식 주입 방지)', () => {
  const js = read('admin.js');
  assert.match(js, /data-mode="list"[\s\S]*data-mode="region"/);
  assert.match(js, /id="taCsv"/);
  const f = js.slice(js.indexOf('function downloadCsv'), js.indexOf('const backBar'));
  assert.match(f, /\\ufeff/);
  assert.match(f, /\^\[=\+\\-@/);
});

test('관리자 「체험 전환」 탭: 기간 선택·단계별 인원·비율·일별 표', () => {
  const h = read('admin.html'), js = read('admin.js');
  assert.match(h, /<button data-v="trialAddresses">체험 주소<\/button><button data-v="funnel">체험 전환<\/button>/);
  const v = js.slice(js.indexOf('async funnel('), js.indexOf('async actions('));
  assert.match(v, /api\(`\/v1\/admin\/funnel\?days=\$\{days\}`\)/);
  assert.match(v, /앞 단계 대비/); assert.match(v, /체험 방문 대비/);
  assert.match(v, /esc\(f\.label\)/);
});
