// 배포 전 캐시 버전 한 번에 올리기: 모든 HTML·JS 의 `?v=X.Y.Z` 를 같은 새 버전으로, 서비스 워커 캐시 이름(gofishing-shell-vN)은 +1.
// 쓰는 법: node scripts/bump-version.mjs            → 지금 가장 높은 버전의 끝자리 +1
//          node scripts/bump-version.mjs 1.35.0     → 지정한 버전으로
// 파일 버전 표시가 그대로면 휴대폰이 예전 파일을 캐시(최대 10분, 서비스 워커는 더 길게)에서 계속 쓸 수 있다(2026-12-01 예전 출발지 표시 사고).
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const files = fs.readdirSync(root).filter(f => /\.(html|js)$/.test(f));
const RE = /\?v=(\d+)\.(\d+)\.(\d+)/g;
const all = files.flatMap(f => [...fs.readFileSync(path.join(root, f), 'utf8').matchAll(RE)].map(m => m.slice(1, 4).map(Number)));
const top = all.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0] ?? [1, 0, 0];
const arg = process.argv[2];
if (arg && !/^\d+\.\d+\.\d+$/.test(arg)) { console.error('버전은 1.35.0 형식으로 주세요'); process.exit(1); }
const next = arg ?? `${top[0]}.${top[1]}.${top[2] + 1}`;
let changed = 0;
for (const f of files) {
  const p = path.join(root, f), s = fs.readFileSync(p, 'utf8');
  let t = s.replace(RE, `?v=${next}`);
  if (f === 'sw.js') t = t.replace(/gofishing-shell-v(\d+)/, (_, n) => `gofishing-shell-v${Number(n) + 1}`);
  if (t !== s) { fs.writeFileSync(p, t); changed++; }
}
console.log(`버전 ${next} · 파일 ${changed}개 갱신`);
