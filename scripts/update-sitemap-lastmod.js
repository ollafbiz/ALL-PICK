#!/usr/bin/env node
// sitemap.xml의 <lastmod>를 각 페이지 파일의 마지막 git 커밋 날짜(KST)로 맞춘다.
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
    const iso = execFileSync('git', ['log', '-1', '--format=%cI', '--', rel], { cwd: root, encoding: 'utf8' }).trim();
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
