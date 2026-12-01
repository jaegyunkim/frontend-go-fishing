import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('관리자 화면: 의견 보내기 옆 「체험 주소」 탭, 관리자 조회 경로 사용, 사용자 입력은 모두 esc', () => {
  const h = read('admin.html'), js = read('admin.js');
  assert.match(h, /<button data-v="opinions">의견 보내기<\/button><button data-v="trialAddresses">체험 주소<\/button>/);
  const v = js.slice(js.indexOf('async trialAddresses()'), js.indexOf('async actions()'));
  assert.match(v, /api\('\/v1\/admin\/trial-addresses\?limit=1000'\)/);
  for (const k of ['visitor', 'coarse', 'roadAddress', 'jibunAddress', 'zonecode', 'buildingName', 'query']) assert.match(v, new RegExp('esc\\(a\\.' + k), k);
  assert.match(v, /sortNewest\(addresses/);
});
