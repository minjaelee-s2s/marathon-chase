// 시험 화면을 크롬으로 열어 가짜 흔들림으로 달리게 하고 영상과 스크린샷을 만든다.
// 사용: node src/tools/record.mjs <저장 폴더> [shots|video|tap|walk] [너비] [높이]
// video는 PART=0/3 처럼 나눠 동시에 돌릴 수 있다. 장면은 <저장 폴더>/frames에 모이고, 합치기는 ffmpeg로 따로 한다.
import { spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const [out, kind = "shots", W = 390, H = 844] = process.argv.slice(2);
const root = join(dirname(fileURLToPath(import.meta.url)), "../docs"), FPS = 30;
const types = { svg: "image/svg+xml", html: "text/html", js: "text/javascript", css: "text/css", json: "application/json" };
const web = createServer(async (q, r) => {
  const f = normalize(q.url.split("?")[0]).replace(/\/$/, "/index.html");
  try { r.setHeader("content-type", types[f.split(".").pop()] ?? "text/plain"); r.end(await readFile(join(root, f))); } catch { r.statusCode = 404; r.end(); }
}).listen(0, "127.0.0.1");
await new Promise(r => web.once("listening", r));
const tmp = mkdtempSync(join(tmpdir(), "rec-")), frames = join(out, "frames"); mkdirSync(frames, { recursive: true });
const [part, parts] = (process.env.PART ?? "0/1").split("/").map(Number), CHUNK = Math.ceil(1900 / parts);
const mine = n => Math.min(parts - 1, Math.floor(n / CHUNK)) === part;
const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${tmp}/p`, "--no-first-run", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((ok, no) => { let b = ""; chrome.stderr.on("data", d => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) ok(m[0]); }); setTimeout(() => no(new Error("chrome")), 15000); });
const list = await (await fetch(wsUrl.replace(/^ws/, "http").replace(/\/devtools.*/, "/json"))).json();
const ws = new WebSocket(list.find(t => t.type === "page").webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let id = 0; const wait = new Map(), errors = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const [ok, no] = wait.get(m.id); wait.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); } else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description); };
const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const run = async code => (await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true, userGesture: true })).result.value;

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: +W, height: +H, deviceScaleFactor: 2, mobile: +W < 700 });
// 시계를 직접 넘겨 한 장씩 찍는다. 흔들림도 이 시계로 만든다.
await send("Page.addScriptToEvaluateOnNewDocument", { source: `(()=>{let now=0,q=[];performance.now=()=>now;window.requestAnimationFrame=f=>q.push(f);
Object.defineProperty(DeviceMotionEvent,"requestPermission",{value:async()=>"granted",configurable:true});window.__spm=0;let ph=0;
window.__step=ms=>{const e=now+ms;while(now<e-1e-6){now+=ms/2;ph+=2*Math.PI*__spm/60*ms/2000;dispatchEvent(new DeviceMotionEvent("devicemotion",{accelerationIncludingGravity:{x:0,y:9.81+(__spm?9*Math.sin(ph):0),z:0}}))}const c=q;q=[];c.forEach(f=>f(now))}})()` });
await send("Page.navigate", { url: process.env.SITE_URL ?? `http://127.0.0.1:${web.address().port}/` }); // SITE_URL을 주면 배포된 주소를 찍는다
await new Promise(r => setTimeout(r, 900)); await run("document.fonts.ready.then(()=>1)");

let n = 0;
const shot = async (file, opt = {}) => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: file.endsWith("png") ? "png" : "jpeg", quality: 92, ...opt })).data, "base64"));
const go = async (sec, film = kind === "video") => { for (let i = 0; i < sec * FPS; i++) { await run(`__step(${1000 / FPS})`); if (film) { if (mine(n)) await shot(join(frames, `${String(n).padStart(5, "0")}.jpg`)); n++; } } };
const S = name => shot(join(out, `${name}.png`));
if (kind === "tap") {
  await run('document.getElementById("goTap").click()'); await go(0.5);
  const [x, y] = await run('(()=>{const r=document.getElementById("tap").getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()');
  for (let i = 0; i < 40; i++) { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }); await go(0.35); }
  await S("버튼방식"); console.log("tap", await run('document.getElementById("spm").textContent+"걸음/분, 잡은 대회 "+document.querySelectorAll("#slots .on").length'), errors);
  chrome.kill(); process.exit(0);
}
if (kind === "walk") { // 60초 내내 걷기만 한다
  await run('document.getElementById("go").click()'); await run("__spm=120"); await go(61); await S("걷기만");
  console.log("walk", await run('document.getElementById("title").textContent+" / "+document.getElementById("sum").textContent'), errors);
  chrome.kill(); process.exit(0);
}
await go(2.5); await S("1_첫화면");
const scroll = async (from, to, frames) => { for (let i = 1; i <= frames; i++) { const t = i / frames; await run(`scrollTo(0,${from + (to - from) * t * t * (3 - 2 * t)})`); await go(1 / FPS); } };
if (kind === "video") { // AI가 인용한 페이지 그림을 보여 주고 돌아온다
  const y = await run('document.getElementById("board").getBoundingClientRect().top+scrollY'); await scroll(0, y, 40); await go(4); await scroll(y, 0, 30); await go(0.6);
}
await run('document.getElementById("go").click()'); await go(1.2);
await run("__spm=110"); await go(4); await S("2_느리면");
await run("__spm=166"); await go(4); await S("3_뛰면");
await go(5); await S("4_따라잡기");
for (let i = 0; i < 120 && await run('document.getElementById("end").hidden'); i++) await go(0.5);
await go(1.8); await S("5_결과");
const full = await run("document.documentElement.scrollHeight");
if (kind === "video") { await scroll(0, full - H, 210); await go(1.5); }
await run("scrollTo(0,0)");
await shot(join(out, "6_결과전체.png"), { captureBeyondViewport: true, clip: { x: 0, y: 0, width: +W, height: full, scale: 1 } });
if (kind === "shots") { // 결과 화면의 버튼이 실제로 이어지는지 확인
  const click = async id => { await run(`document.getElementById("${id}").click()`); await new Promise(r => setTimeout(r, 400)); };
  await click("beat"); const on = await run('document.getElementById("beat").textContent'); await click("beat");
  await run("navigator.share=async d=>{window.__shared=d.text+' '+d.url}"); await click("share");
  console.log("박자", on, "→", await run('document.getElementById("beat").textContent'), "| 공유", await run("window.__shared"));
  await click("toBoard"); console.log("목록", await run('!document.getElementById("board").hidden&&scrollY>300'));
  await click("goTap"); await go(1); console.log("다시 시작", await run('!document.getElementById("run").hidden&&document.getElementById("slots").children.length'), errors);
}
console.log(JSON.stringify({ title: await run('document.getElementById("title").textContent'), overflow: await run("document.documentElement.scrollWidth-innerWidth"), full, frames: n, errors }));
ws.close(); chrome.kill(); await new Promise(r => chrome.once("exit", r)); web.close(); rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
process.exit(0);
