// 크롬으로 공유 그림(docs/og)과 화면 폭별 캡처를 만든다. 사용: node tools/shoot.mjs og | pages <저장 폴더> | states <저장 폴더>
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const docs = join(dirname(fileURLToPath(import.meta.url)), "../docs"), [mode, out] = process.argv.slice(2);
const data = JSON.parse(readFileSync(join(docs, "data.json"), "utf8"));
const type = { html: "text/html", js: "text/javascript", css: "text/css", json: "application/json", svg: "image/svg+xml", png: "image/png" };
const LABEL = { open: "접수 중", extra: "추가 접수 중", closed: "접수 끝남", notyet: "다음 접수 안내 전", unverified: "공식 확인 못함" };
const og = id => {
  const r = data.races.find(x => x.id === id), hot = r && r.state !== "open";
  const n = data.races.filter(x => ["open", "extra"].includes(x.state)).length;
  return `<!doctype html><meta charset=utf-8><link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Do+Hyeon"><style>*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#e3f0f8;padding:56px;font-family:"Do Hyeon",sans-serif;color:#14181d}
.b{position:relative;height:518px;background:#fff;border-radius:22px;overflow:hidden;text-align:center;display:grid;grid-template-rows:1fr 150px;box-shadow:0 6px 0 #b9ccd9}.b:before,.b:after{content:"";position:absolute;top:28px;width:30px;height:30px;border-radius:50%;background:#e3f0f8}.b:before{left:30px}.b:after{right:30px}
.m{display:grid;place-content:center;gap:10px}.n{font-size:${r && r.name.length > 8 ? 128 : 150}px;line-height:1}.q{font-size:42px;color:#4d5863}.f{background:${!r || !hot ? "#1656c9" : r.state === "closed" ? "#0a7a4f" : r.state === "extra" ? "#d62f1f" : "#5d6872"};color:#fff;font-size:64px;display:grid;place-content:center}</style>
<div class=b><div class=m><div class=n>${r ? r.name : "접수 마감 추격전"}</div><div class=q>${r ? `AI 답변 ${data.total}개 중 ${r.answers}개에 나온 대회` : `AI가 답한 10km 대회 ${data.races.length}곳`}</div></div><div class=f>${r ? LABEL[r.state] : `지금 신청되는 곳은 ${n}곳`}</div></div>`;
};
let fault = ""; // states에서 data.json을 일부러 망가뜨린다
const web = createServer(async (q, r) => {
  const u = new URL(q.url, "http://x"), f = normalize(decodeURIComponent(u.pathname)).replace(/\/$/, "/index.html");
  if (f === "/data.json" && fault) {
    if (fault === "느림") await new Promise(ok => setTimeout(ok, 6000));
    if (fault === "오류") { r.statusCode = 503; return r.end(); }
    const d = structuredClone(data);
    if (fault === "빈 응답") d.races = [];
    if (fault === "갱신 실패") d.update = { tried: "2026-12-28", ok: false, reason: "503" };
    if (fault === "모두 마감") d.races = d.races.filter(x => !["open", "extra"].includes(x.state));
    return r.end(JSON.stringify(d));
  }
  try {
    r.setHeader("content-type", type[f.split(".").pop()] ?? "text/plain");
    r.end(f.startsWith("/_og/") ? (r.setHeader("content-type", "text/html"), og(f.slice(5))) : readFileSync(join(docs, f)));
  } catch { r.statusCode = 404; r.end(); }
}).listen(0, "127.0.0.1");
await new Promise(r => web.once("listening", r));
const tmp = mkdtempSync(join(tmpdir(), "shoot-")), at = `http://127.0.0.1:${web.address().port}`;
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${tmp}`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const base = await new Promise((ok, no) => { let b = ""; chrome.stderr.on("data", d => { b += d; const m = b.match(/ws:\/\/([^/]+)/); if (m) ok(m[1]); }); setTimeout(() => no(new Error("chrome")), 15000); });
async function shot(url, file, w, h, full, script, clipTop) {
  const t = await (await fetch(`http://${base}/json/new?about:blank`, { method: "PUT" })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let id = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data); wait.get(m.id)?.(m.result ?? {}); };
  const send = (method, params = {}) => new Promise(ok => { wait.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
  const run = async s => (await send("Runtime.evaluate", { expression: s, awaitPromise: true, returnByValue: true })).result?.value;
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: full ? 2 : 1, mobile: w < 700 });
  await send("Page.navigate", { url }); await new Promise(r => setTimeout(r, 1500)); await run("document.fonts.ready.then(()=>1)");
  const said = script ? await run(script) : undefined;
  const info = await run("({over:document.documentElement.scrollWidth-innerWidth,height:document.documentElement.scrollHeight,small:[...document.querySelectorAll('a,button')].filter(e=>e.offsetParent&&!e.closest('p,li p,.src')&&e.getBoundingClientRect().height<43).map(e=>e.textContent.trim().slice(0,20))})");
  const { data: png } = await send("Page.captureScreenshot", full ? { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: clipTop ? h : info.height, scale: 1 } } : { format: "png" });
  writeFileSync(file, Buffer.from(png, "base64")); await fetch(`http://${base}/json/close/${t.id}`); ws.close(); return { ...info, said };
}
if (mode === "og") {
  mkdirSync(join(docs, "og"), { recursive: true });
  for (const id of ["home", ...data.races.map(r => r.id)]) await shot(`${at}/_og/${id}`, join(docs, "og", `${id}.png`), 1200, 630);
} else if (mode === "states") {
  mkdirSync(out, { recursive: true });
  const read = 'JSON.stringify({안내:document.getElementById("notice").textContent,다시:!document.getElementById("retry").hidden,시작가능:!document.getElementById("go").disabled})';
  for (fault of ["느림", "오류", "빈 응답", "갱신 실패", "모두 마감"]) {
    const i = await shot(at + "/", join(out, `${fault}.png`), 390, 844, true, `new Promise(r=>setTimeout(r,600)).then(()=>${read})`, true); console.log(fault, i.said);
  }
  fault = "오류"; // 다시 불러오기를 누르면 살아나는지
  setTimeout(() => { fault = ""; }, 1800);
  console.log("복구", (await shot(at + "/", join(out, "복구.png"), 390, 844, true, `new Promise(r=>setTimeout(r,900)).then(()=>{document.getElementById("retry").click();return new Promise(r=>setTimeout(r,700))}).then(()=>${read})`, true)).said);
  const ai = id => `(()=>{document.querySelector('#ai input[value=${id}]').click();return document.getElementById("lead").textContent})()`;
  for (const id of ["claude", "gpt", "gemini", "google", "naver", "all"]) console.log(id, (await shot(at + "/", join(out, `ai-${id}.png`), 390, 844, true, ai(id), true)).said);
  const back = 'localStorage.setItem("marathon-chase",JSON.stringify({ai:"all",cm:70,caught:["bucheon","polar","gijang"]}));location.reload();';
  await shot(at + "/", join(out, "_.png"), 390, 844, true, back, true);
  for (const [w, h] of [[390, 844], [320, 568]]) console.log("다시 온 사람", w, (await shot(at + "/", join(out, `back-${w}.png`), w, h, true, 'document.getElementById("saved").innerText.replace(/\\n/g," ")', true)).said);
} else {
  mkdirSync(out, { recursive: true });
  for (const w of [320, 360, 390, 430, 1280]) for (const [n, p] of [["home", "/"], ["gijang", "/race/gijang/"], ["bucheon", "/race/bucheon/"]]) {
    const i = await shot(at + p, join(out, `${n}-${w}.png`), w, w > 700 ? 800 : 844, true); console.log(n, w, "넘침", i.over, "작은 버튼", i.small.join("|") || "없음");
  }
}
chrome.kill(); await new Promise(r => chrome.once("exit", r)); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }); process.exit(0);
