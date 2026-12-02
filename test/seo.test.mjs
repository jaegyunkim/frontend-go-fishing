// SEO·GEO 정적 점검: 공개 페이지별 title·description 길이, 서비스 명칭 통일.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const len = s => [...s].length;
export const meta = (h, re) => (h.match(re) || [])[1];
export const PUBLIC = ['index.html', 'try.html', 'register.html', 'about.html'].filter(f => existsSync(new URL('../' + f, import.meta.url)));
export const SERVICE = '오늘의낚시 — 바다낚시 출조 AI 에이전트(베타)';

test('공개 페이지마다 고유한 title(40자 이내)·description(80자 이내)', () => {
  const titles = new Set(), descs = new Set();
  for (const f of PUBLIC) {
    const h = read(f);
    const t = meta(h, /<title>([^<]*)<\/title>/), d = meta(h, /<meta name="description" content="([^"]*)"/);
    assert.ok(t && len(t) <= 40, `${f} title ${t && len(t)}자`);
    assert.ok(d && len(d) <= 80, `${f} description ${d && len(d)}자`);
    assert.ok(t.includes('오늘의낚시'), f);
    titles.add(t); descs.add(d);
    assert.equal(meta(h, /property="og:title" content="([^"]*)"/), t, `${f} og:title`);
    assert.equal(meta(h, /name="twitter:title" content="([^"]*)"/), t, `${f} twitter:title`);
    assert.equal(meta(h, /property="og:description" content="([^"]*)"/), d, `${f} og:description`);
    assert.equal(meta(h, /name="twitter:description" content="([^"]*)"/), d, `${f} twitter:description`);
    assert.match(h, /<html lang="ko">/);
    assert.match(h, /name="viewport"/);
  }
  assert.equal(titles.size, PUBLIC.length, 'title 중복');
  assert.equal(descs.size, PUBLIC.length, 'description 중복');
});

test('서비스 명칭 통일: 로그인 화면 title과 manifest 이름이 같다', () => {
  assert.equal(meta(read('index.html'), /<title>([^<]*)<\/title>/), SERVICE);
  assert.equal(JSON.parse(read('manifest.webmanifest')).name, SERVICE);
});

const BASE = 'https://jaegyunkim.github.io/frontend-go-fishing/';
test('공개 페이지는 canonical(절대 주소)을 갖고 og:url과 같으며 noindex가 없다', () => {
  for (const f of PUBLIC) {
    const h = read(f);
    const c = meta(h, /<link rel="canonical" href="([^"]*)"/);
    assert.ok(c && c.startsWith(BASE), `${f} canonical`);
    assert.equal(c, meta(h, /property="og:url" content="([^"]*)"/), `${f} og:url`);
    assert.ok(!/name="robots"[^>]*noindex/.test(h), `${f} noindex 금지`);
  }
  assert.equal(meta(read('index.html'), /rel="canonical" href="([^"]*)"/), BASE, '로그인 화면 대표 주소는 /(index.html 아님)');
});

test('관리자·서버 연결 설정 페이지는 noindex,nofollow', () => {
  for (const f of ['admin.html', 'server-settings.html']) {
    const h = read(f);
    assert.equal(meta(h, /<meta name="robots" content="([^"]*)"/), 'noindex,nofollow', f);
    assert.ok(!/rel="canonical"/.test(h), `${f}에는 canonical을 두지 않음`);
  }
});

test('로그인 화면: 정적 HTML에 h1 하나와 정의 문장, 스크립트 없이도 로그인 화면이 보이게 함', () => {
  const h = read('index.html');
  assert.equal((h.match(/<h1[ >]/g) || []).length, 1, 'h1은 하나(앱 화면 상단 이름은 h1 아님)');
  const login = h.slice(h.indexOf('id="loginView"'), h.indexOf('id="appView"'));
  assert.match(login, /<h1>오늘의낚시<\/h1>/);
  assert.match(login, /<p class="login-intro">오늘의낚시는 출발지와 날짜를 말하면 바람·파도·물때 등 공공 자료를 바탕으로 출조 후보를 살펴 주는 대화형 바다낚시 서비스예요\(베타 테스트\)\.<\/p>/);
  assert.ok(!/(display:none|sr-only|visually-hidden)/.test(login.split('<p class="login-intro">')[1].split('</p>')[0]), '숨김 텍스트 금지');
  assert.match(h, /<noscript><style>#appView\{display:none!important\}#loginView\[hidden\]\{display:flex!important\}<\/style><\/noscript>/);
  assert.match(login, /<a class="about-link" href="about\.html">오늘의낚시 소개<\/a>/);
  assert.ok(!login.includes('loginSafety'), '노란 안내 상자는 되살리지 않음');
});

import { FAQ } from '../guide.js';
const plain = s => s.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
export const aboutFaq = () => {
  const h = read('about.html');
  const blk = h.slice(h.indexOf('class="about-faq"'), h.indexOf('</section>', h.indexOf('class="about-faq"')));
  return [...blk.matchAll(/<h3>([^<]*)<\/h3>\s*<p>([\s\S]*?)<\/p>/g)].map(m => [plain(m[1]), plain(m[2])]);
};

test('about.html: h1 하나, h1→h2→h3 계층(건너뛰기 없음), 이미지 속 글자 없음, 로그인 화면 링크', () => {
  const h = read('about.html');
  const hs = [...h.matchAll(/<h([1-6])[ >]/g)].map(m => +m[1]);
  assert.equal(hs.filter(n => n === 1).length, 1);
  assert.equal(hs[0], 1);
  hs.forEach((n, i) => { if (i) assert.ok(n <= hs[i - 1] + 1, `제목 단계 건너뜀: h${hs[i - 1]}→h${n}`); });
  assert.ok(hs.includes(2) && hs.includes(3));
  assert.match(h, /오늘의낚시는 출발지와 날짜를 말하면 바람·파도·물때 등 공공 자료를 바탕으로 출조 후보를 살펴 주는 대화형 바다낚시 서비스예요\(베타 테스트\)/);
  assert.match(h, /추천은 조과·안전·출입을 보장하지 않아요/);
  assert.match(h, /href="\.\/"/);
  assert.ok(!/<img[^>]+alt="[^"]+"/.test(h), '의미 있는 글자는 이미지 말고 본문으로');
  // 방문 분석(GA4·네이버 애널리틱스, 오너 지시 439426c)은 허용. 그 밖의 앱 스크립트는 없음
  const appScripts = h.replace(/<script[^>]*googletagmanager[^>]*><\/script>|<script[^>]*wcs\.pstatic\.net[^>]*><\/script>|<script>[^<]*(gtag\(|wcs_add)[^<]*<\/script>/g, '');
  assert.ok(!/<script(?![^>]*ld\+json)/.test(appScripts), '구조화 데이터·방문 분석 외 스크립트 없음');
});

test('about.html 자주 묻는 질문은 앱 도움말(guide.js FAQ)과 같은 내용', () => {
  const faq = aboutFaq();
  assert.equal(faq.length, FAQ.length);
  FAQ.forEach(([q, a], i) => { assert.equal(faq[i][0], plain(q)); assert.equal(faq[i][1], plain(a)); });
});

test('about.html은 확인되지 않은 내용(요금·연락처·수치)을 쓰지 않음', () => {
  const body = read('about.html').split('<body>')[1];
  assert.ok(!/요금|무료|유료|@|\d{2,3}-\d{3,4}-\d{4}|정식 출시|삭제 방법/.test(body));
});

const ldOf = f => [...read(f).matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m => JSON.parse(m[1]));

test('JSON-LD: 로그인 화면 WebSite·WebApplication은 유효한 JSON이고 확인된 사실만 담음', () => {
  const [d] = ldOf('index.html');
  assert.equal(d['@context'], 'https://schema.org');
  const types = d['@graph'].map(n => n['@type']);
  assert.deepEqual(types, ['WebSite', 'WebApplication']);
  const app = d['@graph'][1], html = read('index.html');
  assert.equal(app.url, BASE);
  assert.equal(app.inLanguage, 'ko');
  assert.equal(app.description, meta(html, /<meta name="description" content="([^"]*)"/));
  for (const bad of ['offers', 'aggregateRating', 'telephone', 'email', 'publisher', 'author', 'address', 'sameAs']) assert.ok(!JSON.stringify(d).includes(`"${bad}"`), bad);
});

test('JSON-LD: about.html FAQPage는 화면에 보이는 FAQ와 질문·답변이 정확히 같음', () => {
  const [d] = ldOf('about.html');
  assert.equal(d['@type'], 'FAQPage');
  const shown = aboutFaq();
  assert.equal(d.mainEntity.length, shown.length);
  d.mainEntity.forEach((q, i) => {
    assert.equal(q['@type'], 'Question');
    assert.equal(q.name, shown[i][0]);
    assert.equal(q.acceptedAnswer['@type'], 'Answer');
    assert.equal(q.acceptedAnswer.text, shown[i][1]);
  });
});

test('sitemap.xml: 공개·색인 대상 페이지만 절대 URL로, 실제 파일을 가리킴(noindex 페이지 제외)', () => {
  const xml = read('sitemap.xml');
  const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1]);
  assert.equal(new Set(locs).size, locs.length);
  for (const u of locs) {
    assert.ok(u.startsWith(BASE), u);
    const f = u.slice(BASE.length) || 'index.html';
    assert.ok(existsSync(new URL('../' + f, import.meta.url)), `${u} 파일 없음`);
    assert.ok(!/noindex/.test(read(f)), `${u} noindex 페이지는 사이트맵 제외`);
    assert.equal(meta(read(f), /rel="canonical" href="([^"]*)"/), u, `${u} canonical 일치`);
  }
  assert.equal(locs.length, PUBLIC.length, '공개 페이지가 모두 포함');
});

test('robots.txt: sitemap 위치를 알리고 AI 크롤러를 막는 규칙이 없음', () => {
  const r = read('robots.txt');
  assert.match(r, /^Sitemap: https:\/\/jaegyunkim\.github\.io\/frontend-go-fishing\/sitemap\.xml$/m);
  assert.ok(!/^Disallow:\s*\S/m.test(r));
  assert.ok(!/^User-agent:\s*(GPTBot|Google-Extended|PerplexityBot|ClaudeBot|CCBot)/mi.test(r));
});

test('서비스 워커 캐시 목록에 sitemap·robots 없음', () => {
  assert.ok(!/sitemap|robots/.test(read('sw.js')));
});
