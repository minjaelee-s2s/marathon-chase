// 크롬으로 공유 그림(docs/og)을 만든다. 사용: node tools/shoot.mjs
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const docs = join(dirname(fileURLToPath(import.meta.url)), "../docs");
const data = JSON.parse(readFileSync(join(docs, "data.json"), "utf8"));
const type = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png" };
const LABEL = { open: "접수 중", extra: "추가 접수 중", closed: "접수일 지남", notyet: "다음 접수 안내 전", unverified: "공식 확인 못함" };
const og = id => {
  const show = data.found?.[id.slice(2)], r = data.races.find(x => x.id === id), n = data.races.filter(x => ["open", "extra"].includes(x.state)).length;
  const p = data.plan, extra = { limit: ["몇 km까지 걸어도 될까", `걸어도 된다는 AI 답변 ${data.walk?.yes}개`, "거리를 말한 답은 " + (data.walk?.km || 0) + "개"], sources: ["AI는 무엇을 보고 답하나", `AI가 인용한 페이지 ${data.cites?.n}개를 셌더니`, `대회 홈페이지는 ${data.cites?.home}개`], "c-sports-events": ["10km 마라톤 접수 상태", "GenRank 스포츠 이벤트 카테고리", `지금 신청되는 곳은 ${n}곳`], when: ["접수는 언제 열리나", `AI가 말한 “대회 ${p?.min}~${p?.max}개월 전”`, `그때 가면 ${p?.all} 접수가 끝났습니다`], "q-first-10k": ["초보용 10km 대회", "AI에게 추천해 달라고 물었더니", "답변에 나온 대회 보기"], "q-famous": ["유명한 마라톤", "AI에게 어떤 대회가 유명한지 물었더니", "답변에 나온 대회 보기"] }[id];
  const [big, mid, low] = extra ?? (r ? [r.name, `AI 답변 ${data.total}개 중 ${r.answers}개에 나온 대회`, LABEL[r.state]] : ["접수 마감 추격전", `AI가 인용한 페이지 ${data.cites?.n}개 중 대회 홈페이지는 ${data.cites?.home}개`, `지금 신청되는 곳은 ${n}곳`]);
  return `<!doctype html><meta charset=utf-8><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Do+Hyeon"><style>*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;font-family:"Do Hyeon",sans-serif;color:#fff;overflow:hidden}canvas{position:absolute;width:1200px;height:630px}
div{position:absolute;left:56px;top:40px}.n{font-size:${r && r.name.length > 8 ? 118 : 138}px;line-height:1;letter-spacing:-.03em}.q{font-size:38px;margin-top:10px}.f{position:absolute;left:0;bottom:0;background:#ffd426;color:#10241a;font-size:60px;padding:22px 40px 22px 56px;line-height:1}</style>
<canvas id=c></canvas><div><p class=n>${big}</p><p class=q>${mid}</p></div><p class=f>${low}</p>
<script type=module>import{Scene}from"/scene.js";import{setup}from"/game.js";const d=await(await fetch("/data.json")).json();await document.fonts.load('20px "Do Hyeon"',d.races.map(r=>r.name+r.short.join("")).join("")+"10km").catch(()=>{});
const s=setup(d.races.filter(r=>${r ? `r.id==="${id}"` : show ? `${JSON.stringify(show)}.includes(r.id)` : "1"}),Date.now()),c=new Scene(document.getElementById("c"));for(const r of s.open)if(r.deadline){const[,m,d]=r.deadline.slice(0,10).split("-").map(Number);r.label=m+"월 "+d+"일 마감"}c.draw({time:.33,dist:3,gone:[],sign:0,bob:0,runners:s.open.map((race,i)=>({race,i:${r ? "1" : "i"},gap:${r ? "3" : "[4,6,13,16,20][i]"},passed:false}))})</script>`;
};
const web = createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), f = normalize(decodeURIComponent(u.pathname)).replace(/\/$/, "/index.html");
  try {
    r.setHeader("content-type", type[f.split(".").pop()] ?? "text/plain");
    r.end(f.startsWith("/_og/") ? (r.setHeader("content-type", "text/html"), og(f.slice(5))) : readFileSync(join(docs, f)));
  } catch { r.statusCode = 404; r.end(); }
}).listen(0, "127.0.0.1");
await new Promise(r => web.once("listening", r));
const tmp = mkdtempSync(join(tmpdir(), "shoot-")), at = `http://127.0.0.1:${web.address().port}`;
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${tmp}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const base = await new Promise((ok, no) => { let b = ""; chrome.stderr.on("data", d => { b += d; const m = b.match(/ws:\/\/([^/]+)/); if (m) ok(m[1]); }); setTimeout(() => no(new Error("chrome")), 15000); });
async function shot(url, file) {
  const t = await (await fetch(`http://${base}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result ?? {}); };
  const send = (method, params = {}) => new Promise(ok => { wait.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  await send("Emulation.setDeviceMetricsOverride", { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url }); await new Promise(r => setTimeout(r, 1500)); await send("Runtime.evaluate", { expression: "document.fonts.ready.then(()=>1)", awaitPromise: true });
  writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "png" })).data, "base64")); await fetch(`http://${base}/json/close/${t.id}`); ws.close();
}
mkdirSync(join(docs, "og"), { recursive: true });
for (const id of ["home", "limit", "sources", "c-sports-events", "when", "q-first-10k", "q-famous", ...data.races.map(r => r.id)]) await shot(`${at}/_og/${id}`, join(docs, "og", `${id}.png`));
chrome.kill(); await new Promise(r => chrome.once("exit", r)); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); process.exit(0);
