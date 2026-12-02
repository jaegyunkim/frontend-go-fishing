// 커밋 전 확인(.githooks/pre-commit): 화면 파일(HTML·JS·CSS·manifest)을 바꿨는데 캐시 버전(sw.js 캐시 이름)을 올리지 않았으면 멈춘다.
// 버전을 안 올리면 휴대폰이 예전 파일을 캐시에서 계속 쓸 수 있다(2026-12-01 예전 출발지 표시 사고).
// 해결: node scripts/bump-version.mjs 실행 → git add -A → 다시 커밋. 문서·시험만 바꾼 커밋은 통과. 꼭 필요하면 git commit --no-verify
import { execSync } from 'node:child_process';
const staged = execSync('git diff --cached --name-only --diff-filter=ACMR', { encoding: 'utf8' }).split('\n').filter(Boolean);
const front = staged.filter(f => !f.includes('/') && /\.(html|js|css|webmanifest)$/.test(f) && f !== 'sw.js');
if (!front.length) process.exit(0);
const swDiff = staged.includes('sw.js') ? execSync('git diff --cached -U0 -- sw.js', { encoding: 'utf8' }) : '';
if (/^\+const CACHE = 'gofishing-shell-v\d+'/m.test(swDiff)) process.exit(0);
console.error(`\n화면 파일(${front.join(', ')})을 바꿨는데 캐시 버전을 올리지 않았어요.\n  node scripts/bump-version.mjs && git add -A  후 다시 커밋해 주세요.\n  (버전 없이 꼭 올려야 하면: git commit --no-verify)\n`);
process.exit(1);
