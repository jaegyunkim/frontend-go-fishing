// 캐시 버전 표시: 모든 HTML·JS 의 ?v= 가 같은 버전이어야 한다(일부만 올리면 휴대폰이 예전 파일을 섞어 쓴다). 올릴 때는 node scripts/bump-version.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
test('모든 파일의 ?v= 버전 표시가 하나로 같음', () => {
  const seen = new Map();
  for (const f of fs.readdirSync(root).filter(f => /\.(html|js)$/.test(f))) for (const m of fs.readFileSync(new URL(f, root), 'utf8').matchAll(/\?v=(\d+\.\d+\.\d+)/g)) seen.set(m[1], [...(seen.get(m[1]) ?? []), f]);
  assert.equal(seen.size, 1, [...seen].map(([v, fs]) => `${v}: ${[...new Set(fs)].join(', ')}`).join(' / '));
});
test('서비스 워커 캐시 이름이 있음(버전 올릴 때 함께 +1)', () => {
  assert.match(fs.readFileSync(new URL('sw.js', root), 'utf8'), /const CACHE = 'gofishing-shell-v\d+'/);
});
