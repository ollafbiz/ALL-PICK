#!/usr/bin/env node
// sitemap.xml의 <lastmod>, 글(JSON-LD)의 dateModified, rss.xml의 lastBuildDate를
// 각 파일의 마지막 git 커밋 날짜(KST)로 맞춘다. '자동 갱신' 커밋은 날짜 계산에서 제외한다.
// 화면에 보이는 내용은 건드리지 않는다.
// 사용: node scripts/update-sitemap-lastmod.js   (git 이력이 있어야 함: fetch-depth 0)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const file = path.join(root, 'sitemap.xml');
const ORIGIN = 'https://www.all-pick.kr';

function sourceFor(loc) {
  let p = loc.replace(ORIGIN, '').replace(/^\//, '').replace(/\/$/, '');
  if (p === '') return 'index.html';
  const candidates = [p + '.html', path.join(p, 'index.html'), p];
  return candidates.find((c) => fs.existsSync(path.join(root, c))) || null;
}

function lastCommitDate(rel) {
  try {
    const iso = execFileSync('git', ['log', '-1', '--invert-grep', '--grep=자동 갱신', '--format=%cI', '--', rel], { cwd: root, encoding: 'utf8' }).trim();
    if (!iso) return null;
    // 한국 시간 기준 날짜
    const kst = new Date(new Date(iso).getTime() + 9 * 3600 * 1000);
    return kst.toISOString().slice(0, 10);
  } catch (e) {
    return null;
  }
}

let xml = fs.readFileSync(file, 'utf8');
let changed = 0;
let missing = [];
xml = xml.replace(/<url>\s*<loc>([^<]+)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g, (m, loc, old) => {
  const src = sourceFor(loc);
  if (!src) { missing.push(loc); return m; }
  const d = lastCommitDate(src);
  if (!d || d === old) return m;
  changed++;
  return m.replace(`<lastmod>${old}</lastmod>`, `<lastmod>${d}</lastmod>`);
});
fs.writeFileSync(file, xml);
console.log(`lastmod 갱신: ${changed}건` + (missing.length ? ` / 원본 파일 없음: ${missing.join(', ')}` : ''));

// --- 글 수정일(JSON-LD dateModified) ---
const htmlFiles = execFileSync('git', ['ls-files', '*.html'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
let dm = 0;
let latest = '';
for (const rel of htmlFiles) {
  const d = lastCommitDate(rel);
  if (!d) continue;
  if (d > latest) latest = d;
  const full = path.join(root, rel);
  const src = fs.readFileSync(full, 'utf8');
  const out = src.replace(/"dateModified":"(\d{4}-\d{2}-\d{2})"/g, (m, old) => {
    const pub = (src.match(/"datePublished":"(\d{4}-\d{2}-\d{2})"/) || [])[1] || '';
    const next = d < pub ? pub : d;
    return next === old ? m : `"dateModified":"${next}"`;
  });
  if (out !== src) { fs.writeFileSync(full, out); dm++; }
}
console.log(`dateModified 갱신: ${dm}건`);

// --- rss.xml lastBuildDate ---
const rssFile = path.join(root, 'rss.xml');
if (latest && fs.existsSync(rssFile)) {
  const rss = fs.readFileSync(rssFile, 'utf8');
  const stamp = new Date(latest + 'T00:00:00Z').toUTCString().slice(0, 16) + ' 09:00:00 +0900';
  const out = rss.replace(/<lastBuildDate>[^<]*<\/lastBuildDate>/, `<lastBuildDate>${stamp}</lastBuildDate>`);
  if (out !== rss) { fs.writeFileSync(rssFile, out); console.log('rss lastBuildDate 갱신: ' + stamp); }
}
