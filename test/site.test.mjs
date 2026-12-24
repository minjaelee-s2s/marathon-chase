// 만들어진 docs/를 검사한다: 페이지별 메타, 안쪽 링크, 출처 문구, 색인, 키 노출
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), ".."), docs = join(root, "docs");
const walk = d => readdirSync(d).flatMap(f => { const p = join(d, f); return [".git", "__pycache__", "node_modules"].includes(f) ? [] : statSync(p).isDirectory() ? walk(p) : [p]; });
const pages = walk(docs).filter(f => f.endsWith("index.html")).map(f => ({ f, t: readFileSync(f, "utf8") }));
const pick = (t, re) => t.match(re)?.[1];

test("페이지마다 제목·설명·공유 그림이 있고 서로 다르다", () => {
  for (const re of [/<title>(.+?)<\/title>/, /name="description" content="(.+?)"/, /property="og:image" content="(.+?)"/, /rel="canonical" href="(.+?)"/]) {
    const got = pages.map(p => pick(p.t, re)); assert.ok(got.every(Boolean)); assert.equal(new Set(got).size, pages.length);
  }
  for (const p of pages) assert.ok(existsSync(join(docs, "og", pick(p.t, /og:image" content=".+?\/og\/(.+?)"/))));
});
test("첫 HTML에 내용·출처·측정 주·원문 링크가 있고 색인을 막지 않는다", () => {
  for (const { f, t } of pages) {
    const text = t.replace(/<[^>]+>/g, "");
    assert.ok(!/noindex/.test(t) && !/\{\{/.test(t), f); assert.match(text, /출처: GenRank\.com/); assert.match(text, /측정 주/); assert.match(t, /genrank\.com\/ko-kr\/e\//);
  }
});
test("안쪽 링크가 모두 있는 파일을 가리킨다", () => {
  for (const { f, t } of pages) for (const [, u] of t.matchAll(/(?:href|src)="([^"#:]+)(?:#[^"]*)?"/g)) {
    const p = join(dirname(f), u); assert.ok(existsSync(u.endsWith("/") ? join(p, "index.html") : p), `${f} → ${u}`);
  }
});
test("사이트맵이 모든 페이지를 담는다", () => {
  const map = readFileSync(join(docs, "sitemap.xml"), "utf8"); for (const p of pages) assert.ok(map.includes(`<loc>${pick(p.t, /canonical" href="(.+?)"/)}</loc>`));
});
test("저장소 어디에도 API 키가 없다", () => {
  for (const f of walk(root)) assert.ok(!/grk_[A-Za-z0-9]{20,}/.test(readFileSync(f, "latin1")), f);
});
test("화면 코드에 그라데이션과 흐림 효과가 없다", () => {
  for (const f of ["style.css", "scene.js", "app.js"]) assert.ok(!/gradient|backdrop-filter|blur\(/i.test(readFileSync(join(root, "web", f), "utf8")), f);
});
