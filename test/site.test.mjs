// 만들어진 docs/를 검사한다: 페이지별 메타, 안쪽 링크, 출처 문구, 색인, 키 노출
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { down, mostWalk } from "../docs/game.js";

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
test("화면 배치에 그라데이션과 흐림 효과가 없다", () => {
  for (const f of ["style.css", "scene.js", "walk.js", "app.js"]) assert.ok(!/gradient|backdrop-filter|blur\(/i.test(readFileSync(join(docs, f), "utf8")), f);
});
test("AI 답변에서 접수 시기와 마감일을 뽑는 규칙", () => {
  assert.equal(execFileSync("python3", [join(root, "test/extract_check.py")], { encoding: "utf8" }).trim(), "ok");
});
test("첫 화면의 늦은 대회 수가 자료로 다시 계산한 값과 같다", () => {
  const read = f => JSON.parse(readFileSync(join(root, "data", f), "utf8")), { questions } = read("answers.json"), { races } = read("races.json");
  const count = {}; for (const q of questions) for (const w of Object.values(q.weeks)) for (const t of w.timing) count[`${t.min}~${t.max}`] = (count[`${t.min}~${t.max}`] ?? 0) + 1;
  const [[span, n]] = Object.entries(count).sort((a, b) => b[1] - a[1]), months = +span.split("~")[1], known = races.filter(r => r.reg || r.deadline).map(r => r.reg ?? { race: r.date, end: r.deadline.slice(0, 10) });
  const late = known.filter(r => { const d = new Date(r.race + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() - months); return d > new Date(r.end + "T00:00:00Z"); });
  const home = readFileSync(join(docs, "index.html"), "utf8").replace(/<[^>]+>/g, "");
  const all = late.length === known.length ? `${known.length}곳 모두` : `${known.length}곳 중 ${late.length}곳은`, readme = readFileSync(join(root, "README.md"), "utf8");
  assert.ok(home.includes(`대회 ${span}개월 전에 열린다고 한 답변도 ${n}개`)); assert.ok(home.includes(`${all} 정규 접수가 끝났습니다`)); assert.ok(readme.includes(`${all} 정규 접수가 끝나 있다`));
});
test("접수 시기를 말한 답이 없거나 다른 시기가 가장 많아져도 화면이 만들어진다", () => {
  const dir = mkdtempSync(join(tmpdir(), "chase-")), f = join(dir, "data/answers.json");
  try {
    for (const d of ["data", "tools", "web", "docs"]) cpSync(join(root, d), join(dir, d), { recursive: true }); cpSync(join(root, "README.md"), join(dir, "README.md"));
    const make = change => { const a = JSON.parse(readFileSync(join(root, "data/answers.json"), "utf8")); for (const q of a.questions) for (const w of Object.values(q.weeks)) w.timing = change(w.timing); writeFileSync(f, JSON.stringify(a)); execFileSync("python3", [join(dir, "tools/build.py")]); return readFileSync(join(dir, "docs/index.html"), "utf8"); };
    const none = make(() => []); assert.ok(!/when\/|0개월|\{\{/.test(none));
    make(ts => ts.map(t => ({ ...t, min: 9, max: 10 }))); const when = readFileSync(join(dir, "docs/when/index.html"), "utf8");
    assert.match(when, /9~10개월 전/); assert.ok(!when.includes("열린 날(")); // 서울보다 일찍 잡은 답이면 "모두 늦다"고 쓰지 않는다
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
test("오탈자: 받침 있는 날짜 뒤에 였습니다를 붙이지 않는다", () => { for (const { f, t } of pages) assert.ok(!/일였습니다/.test(t), f); });
test("인용한 페이지 수가 화면·설명서·자료에서 같다", () => {
  const { questions } = JSON.parse(readFileSync(join(root, "data/answers.json"), "utf8")), all = questions.flatMap(q => Object.values(q.weeks).flatMap(w => { assert.equal(w.cites.length, w.models.length); return w.cites; }));
  const [n, home] = ["n", "home"].map(k => all.reduce((s, c) => s + (c[k] ?? 0), 0));
  for (const f of ["docs/index.html", "docs/sources/index.html"]) { const t = readFileSync(join(root, f), "utf8"); assert.ok(t.replace(/<[^>]+>/g, "").includes(`${n}쪽 중 대회 홈페이지는 ${home}쪽`)); if (f.includes("sources")) assert.equal([...t.matchAll(/<path class=[a-z]+ d="([^"]+)"/g)].flatMap(([, d]) => [...d.matchAll(/h(\d+)v(\d+)h-/g)]).reduce((s, [, w, h]) => s + w * h, 0), n); }
  assert.ok(readFileSync(join(root, "README.md"), "utf8").includes(`인용 ${n}개 중 대회 공식 홈페이지는 ${home}개`));
});
test("걸어도 된다는 답과 제한시간 횟수가 화면·설명서·자료에서 같다", () => {
  const { questions } = JSON.parse(readFileSync(join(root, "data/answers.json"), "utf8")), { races } = JSON.parse(readFileSync(join(root, "data/races.json"), "utf8")), timed = races.filter(r => r.limit);
  const yes = Object.values(questions[0].weeks).reduce((s, w) => s + w.walk.length, 0), named = questions.flatMap(q => Object.values(q.weeks)).reduce((s, w) => s + timed.reduce((n, r) => n + (w.found[r.id]?.length ?? 0), 0), 0);
  const text = f => readFileSync(join(root, f), "utf8").replace(/<[^>]+>/g, "");
  assert.ok(text("docs/index.html").includes(`중 ${yes}개가 걸어도 된다고 했지만`)); assert.ok(text("docs/limit/index.html").includes(`이름이 ${named}번 나왔습니다`)); assert.ok(text("README.md").includes(`이름은 ${named}번 나왔고`));
  for (const r of timed) assert.ok(existsSync(join(docs, "race", r.id, "index.html")) && text(`docs/race/${r.id}/index.html`).includes("몇 km까지 걸어도 되나"), r.id);
});
test("API 호출 코드와 경로가 설명서 앞부분에서 바로 보인다", () => {
  const readme = readFileSync(join(root, "README.md"), "utf8"), api = readFileSync(join(root, "api/genrank.py"), "utf8");
  for (const x of ["https://www.genrank.com/api/v2", "/runs", "/questions/{slug}/results"]) { assert.ok(readme.slice(0, 2500).includes(x), x); assert.ok(api.includes(x), x); }
  assert.ok(readme.slice(0, 3500).includes("python3 api/genrank.py")); assert.ok(readme.length < 9000, `README ${readme.length}자`);
});
test("예시와 AI 문장이 자료와 같고, 접수가 끝난 대회는 신청되는 예시에 없다", () => {
  const { questions } = JSON.parse(readFileSync(join(root, "data/answers.json"), "utf8")), { races } = JSON.parse(readFileSync(join(docs, "data.json"), "utf8")), t = readFileSync(join(docs, "index.html"), "utf8");
  const real = new Set(questions.flatMap(q => Object.entries(q.weeks).flatMap(([w, v]) => Object.entries(v.why).flatMap(([id, x]) => x.map(([i, s]) => `${id}|${w}|${v.models[i]}|${s}`)))));
  for (const r of races) for (const x of r.why ?? []) assert.ok(real.has(`${r.id}|${x.week}|${x.who}|${x.text}`), r.id);
  const timed = races.filter(r => r.limit), low = Math.min(...timed.map(r => r.limit)), sum = l => l.reduce((n, r) => n + r.answers, 0); // 첫 화면의 "35번 중 31번"
  assert.ok(t.replace(/<[^>]+>/g, "").includes(`대회 ${sum(timed)}번 중${sum(timed.filter(r => r.limit === low))}번은 다 걸으면 ${120 - low}분`));
  const shown = [...t.matchAll(/data-race="(\w+)">.*?<b>(.+?)<\/b>/g)]; assert.equal(shown.length, Math.min(3, races.filter(r => r.limit && ["open", "extra"].includes(r.state)).length));
  for (const [, id, text] of shown) { const l = races.find(r => r.id === id).limit, [a, b] = [.9, 1].map(k => mostWalk(l, 5 * k, 8 * k)); assert.ok(text.includes(b >= 10 ? "전부" : down(b).toFixed(1)) && (a < 0 || text.includes(down(a).toFixed(1))), `${id} ${text}`); }
});
