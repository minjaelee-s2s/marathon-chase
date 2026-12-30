import { Beat, GOAL_MIN, RUN, StepDetector, WALK, cadence, down, fleet, gpsKmh, limitOf, mostWalk, needKmh, needRun, setup, slower, SLOW, speedOf, stride, tick } from "./game.js";
import { Engine, Mirror } from "./bus.js";
import { Lanes, hm } from "./walk.js";
import { DISPLAY, drawCard, status } from "./scene.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const day = iso => { const [, m, d] = iso.slice(0, 10).split("-").map(Number); return `${m}월 ${d}일`; };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

const road = new Mirror($("c"), calm);
const paint = (o = {}) => road.draw({ dist: 0, pace: 0, clock: 0, dt: 0, ...o });
paint(); // 받는 동안의 바탕

// 대회 정보를 받는다. 늦으면 늦다고, 실패하면 무엇을 할 수 있는지 알리고 다시 시도하게 한다.
function notice(text, retry = false) { $("notice").textContent = text; $("notice").hidden = !text; $("retry").hidden = !retry; }
async function load() {
  for (;;) {
    const slow = setTimeout(() => notice("연결이 느립니다. 계속 불러오는 중이고, 아래로 내리면 대회 목록은 지금 볼 수 있습니다."), 1500);
    const stop = new AbortController(), limit = setTimeout(() => stop.abort(), 12000);
    try {
      const res = await fetch("data.json", { signal: stop.signal, cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      const d = await res.json();
      if (!d.races?.length) { notice("받은 대회 정보가 비어 있습니다. 잠시 뒤 다시 불러오거나 아래 목록에서 대회를 보세요.", true); }
      else return d;
    } catch {
      notice(navigator.onLine === false ? "인터넷이 끊겨 있습니다. 연결한 뒤 다시 불러오세요." : "대회 정보를 불러오지 못했습니다. 다시 불러오거나 아래 목록에서 대회를 보세요.", true);
    } finally { clearTimeout(slow); clearTimeout(limit); }
    await new Promise(ok => { $("retry").onclick = ok; });
    notice("대회 정보를 다시 불러오는 중입니다.");
  }
}
const data = await load();

// 이 기기에만 남기는 기록: 고른 AI, 넣은 속도, 잡은 대회
const store = { ai: "all", caught: [], mute: false };
try { Object.assign(store, JSON.parse(localStorage.getItem("marathon-chase") ?? "{}")); } catch { /* 저장을 막은 브라우저에서는 기록 없이 쓴다 */ }
const save = () => { try { localStorage.setItem("marathon-chase", JSON.stringify(store)); } catch { /* 위와 같음 */ } };
const group = () => data.groups.find(g => g.id === store.ai);
// 고른 AI가 답한 대회만 남긴다. 그 AI가 댄 대회 중 지금 신청되는 곳이 없으면 다른 AI가 댄 대회로 뛴다.
function pick() {
  const now = Date.now(), g = group();
  if (!g) return setup(data.races, now);
  const mine = setup(data.races.filter(r => r.by[g.id]).map(r => ({ ...r, answers: r.by[g.id], late: r.lateBy[g.id] })), now);
  if (mine.open.length) return mine;
  return { ...setup(data.races, now), gone: mine.gone, notyet: mine.notyet, borrowed: true };
}

document.fonts?.load(`20px ${DISPLAY}`, document.body.textContent + JSON.stringify(data.races) + "내거울속버스는보이는것보다가까이있제한시간못찾음딱맞춰남기고완주미침").catch(() => {}); // 그림에 쓸 글자. 못 받으면 기본 글꼴로 그린다
let view = "intro", s = pick();
let steps = [], detector, beat, mode, last = 0, clock = 0, began = 0, pace = 0, sayUntil = 0, sensorSeen, lock, me = null;
let phase, sums, gps, watcher, waiting = false; // 걷기·뛰기 구간, 구간별 걸음, 위치 기록
let buses = [], talk = null, talkUntil = 0, rest = 0, engine;
const FIRST = 14; // 첫 화면에서 버스가 보이기 시작하는 거리(m)
// 고른 AI의 대회로 버스를 세우고, 버스가 할 말도 그 AI의 답에서 고른다
function line() { buses = fleet(s.open); for (const b of buses) b.say = b.why?.find(x => x.g === store.ai); road.set(buses); }
const log = window.__sound; // 시연 영상의 소리를 만들 때만 소리가 난 때를 적는다
const sound = (kind, i) => { log?.push([clock, kind, i]); engine?.[kind](i); };
function wake() { const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; try { engine ??= new Engine(new C()); engine.ctx.resume(); mute(); } catch { /* 소리를 못 내면 그림과 글자만 쓴다 */ } }
function mute() { engine?.main.gain.setValueAtTime(store.mute ? 0 : 1, engine.ctx.currentTime); $("mute").textContent = store.mute ? "소리 켜기" : "소리 끄기"; }
const quiet = () => { for (const i of [0, 1, 2]) engine?.set(i, 99); };

// 고른 AI에 맞춰 첫 화면을 바꾼다
function intro() {
  s = pick(); line(); for (const b of buses) b.gap = calm ? 5 : FIRST;
  const g = group();
  const n = s.open.length;
  const go = !n ? "지금 접수 중인 대회는 없습니다." : s.borrowed ? `이 AI가 댄 대회 중 지금 신청되는 곳은 없어, 다른 AI가 댄 ${n}곳의 버스가 옵니다.` : `지금 신청되는 곳은 ${n}곳입니다.`;
  // 고른 AI가 걸어도 된다고 한 횟수로 거울 속 문장을 바꾼다
  if ($("fact")) { $("fact").firstChild.textContent = g && !g.walk ? `${g.label} 답변 ${g.total}개에는 걸어도 된다는 말이 없습니다.` : `${g ? g.label : "AI"} 답변 ${g ? g.total : data.total}개 중 ${g ? g.walk : data.walk.yes}개가 걸어도 된다고 했습니다.`; $("fact").children[1].textContent = `${g ? "모든 AI에서 " : ""}몇 km까지인지 말한 답은 ${data.walk.km}개`; }
  $("aiLine").textContent = `${g ? g.label : "AI"} 답변 ${g ? g.total : data.total}개 중 ${(g ? g.late : data.late) || "접수일이 지난 대회를 댄 답은 없습니다"}${(g ? g.late : data.late) ? "개가 접수일이 지난 대회를 댔습니다" : ""}. ${go}`;
  $("go").disabled = $("goShow").disabled = $("goType").disabled = $("goTap").disabled = $("goOut").disabled = !n; $("who").hidden = false;
  const old = Math.floor((Date.now() - Date.parse(data.weeks[1] + "T00:00:00+09:00")) / 864e5) >= 14;
  notice(!n ? "다음 접수를 기다리는 대회를 아래 목록에서 보세요."
    : !data.update.ok || old ? `새 측정 주를 받지 못해 ${day(data.weeks[1])} 주 자료를 보여 줍니다. 접수 상태는 공식 페이지에서 확인하세요.` : "");
  // 다시 온 사람: 지난번 잡은 대회의 남은 날짜를 먼저 보여 준다
  const all = setup(data.races, Date.now()), last = store.last, mine = store.caught.map(id => all.open.find(r => r.id === id) ?? all.gone.find(r => r.id === id)).filter(Boolean);
  $("saved").hidden = !mine.length && !last;
  $("saved").replaceChildren(...(last ? [el("strong", `지난번 답: ${last.name}, ${last.km}`)] : []), ...(mine.length ? [el("p", "지난번에 버스를 따돌린 대회")] : []), ...mine.map(r => {
    const row = link("", r.official), over = r.daysAgo !== undefined;
    row.append(el("span", r.name), el("b", over ? "접수일 지남" : status(r), over ? "over" : "")); return row;
  }));
  for (const a of document.querySelectorAll("#sample a")) { const b = buses.find(r => r.id === a.dataset.race); a.hidden = !b; if (b) a.className = `l${b.lane}`; } // 지금 오는 버스의 답만 남긴다
  paint();
}
$("ai").append(...[{ id: "all", label: "전체" }, ...data.groups].map(g => {
  const l = el("label"), i = el("input"); i.type = "radio"; i.name = "ai"; i.value = g.id; i.checked = g.id === store.ai;
  i.onchange = () => { store.ai = g.id; save(); intro(); }; l.append(i, el("span", g.label)); return l;
}));

intro();

function step(now) { steps.push(now); if (steps.length > 40) steps.shift(); }
addEventListener("devicemotion", e => {
  const a = e.accelerationIncludingGravity;
  if (view !== "run" || mode === "tap" || !a || a.x === null) return;
  sensorSeen = true;
  const now = performance.now();
  const mag = Math.hypot(a.x, a.y, a.z); beat.push(mag, now); if (detector.push(mag, now)) step(now);
});
function say(text, ms = 1500) { $("say").textContent = text; sayUntil = performance.now() + ms; }

// 위치가 처음 잡힐 때까지 기다린다. 못 잡으면 false
const locate = () => new Promise(ok => {
  if (!navigator.geolocation) return ok(false);
  const quit = setTimeout(() => ok(false), 20000);
  watcher = navigator.geolocation.watchPosition(p => {
    const c = p.coords; gps.push({ t: s.time, lat: c.latitude, lon: c.longitude, acc: c.accuracy, v: c.speed ?? null });
    if (c.accuracy <= 25) { clearTimeout(quit); ok(true); }
  }, () => { clearTimeout(quit); ok(false); }, { enableHighAccuracy: true, maximumAge: 0 });
});
const tell = text => { say(text, 2200); navigator.vibrate?.([200, 80, 200]); try { const u = new SpeechSynthesisUtterance(text); u.lang = "ko-KR"; speechSynthesis.speak(u); } catch { /* 소리를 못 내면 글자와 진동만 쓴다 */ } };
function enter(p) {
  phase = p; steps = []; if (p === "walk") { detector = new StepDetector(); detector.floor = 1; beat = new Beat(); } // 걸을 때는 흔들림이 작다
  $("target").textContent = p === "walk" ? "km/h로 걷는 중" : "km/h로 뛰는 중";
  $("unit").textContent = p === "walk" ? "초 걷기" : "초 뛰기";
  if (p === "run" && mode !== "tap") tell("이제 뛰세요");
}

async function start(want) {
  mode = want; wake();
  if (want !== "tap") {
    try {
      const ask = window.DeviceMotionEvent?.requestPermission;
      if (!window.DeviceMotionEvent || (ask && await ask.call(DeviceMotionEvent) !== "granted")) mode = want === "out" ? "out" : "tap";
    } catch { mode = want === "out" ? "out" : "tap"; }
  }
  s = pick(); sensorSeen = false; pace = 0; me = null; gps = []; sums = { walk: [0, 0], run: [0, 0] };
  line(); talk = null;
  $("slots").replaceChildren(...buses.map(b => { const li = el("li", null, `l${b.lane}`); b.em = el("span"); li.append(el("b", b.short[0]), b.em); return li; }));
  $("intro").hidden = $("end").hidden = $("board").hidden = true; document.body.classList.add("play");
  $("slots").style.gridTemplateColumns = `repeat(${buses.length},1fr)`; $("run").prepend($("c")); $("run").hidden = false; $("tap").hidden = mode !== "tap";
  scrollTo(0, 0); road.resize();
  view = "run"; began = clock; enter(mode === "tap" ? "run" : "walk");
  navigator.wakeLock?.request("screen").then(l => { lock = l; }, () => {});
  if (mode === "out") {
    waiting = true; say("위치를 잡는 중입니다", 1e9);
    const ok = await locate(); waiting = false;
    if (view !== "run") return;
    if (!ok) { mode = "run"; say("위치를 못 잡아 걸음으로 잽니다", 2500); } else tell("걸으세요");
    began = clock; s.time = 0; gps = [];
  } else say(mode !== want ? "버튼으로 합니다" : mode === "tap" ? "출발!" : "평소처럼 걸으세요", 2200);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(1, (now - last) / 1000); last = now; clock += dt;
  if (view === "end") return demo(now, dt);
  if (view === "intro") {
    if (calm || document.hidden || $("c").getBoundingClientRect().bottom < 0) return;
    for (const b of buses) b.gap -= needKmh(b) / 3.6 * dt * (b.gap < 0 ? 2.5 : 1); // 서 있으면 이만큼 빨리 따라잡힌다
    if (buses[0] && buses.every(x => x.gap < -5) && (rest += dt) > 1.2) { rest = 0; for (const x of buses) x.gap = FIRST; }
    return road.draw({ dist: 0, pace: 0, clock, dt });
  }
  if (!waiting) {
    if (mode === "run" && !sensorSeen && s.time > 2) { mode = "tap"; s = { ...pick() }; $("tap").hidden = false; enter("run"); say("버튼으로 합니다"); }
    const sure = mode === "tap" ? cadence(steps, now) : phase === "run" ? beat.rate(now) : (beat.rate(now, true), cadence(steps, now)), spm = sure || (phase === "run" && mode !== "tap" ? beat.shown(now) : 0), here = gps[gps.length - 1], fresh = mode === "out" && here?.v !== null && here && s.time - here.t < 4;
    const kmh = fresh ? here.v * 3.6 : speedOf(Math.round(spm)), into = phase === "walk" || mode === "tap" ? s.time : s.time - WALK;
    pace += (kmh - pace) * Math.min(1, dt * 4);
    if (sure && into > 3) { sums[phase][0] += sure * dt; sums[phase][1] += dt; }
    const { pass, back } = tick(s, Math.abs(pace - kmh) < .05 ? kmh : pace, dt), on = l => l.filter(r => buses.includes(r));
    for (const b of on(pass)) { sound("horn", b.lane); talk = b; talkUntil = clock + 5; say(phase === "walk" ? `${b.short[0]} 버스가 앞질러 갑니다. 계속 걸으세요` : `${b.short[0]} 버스에 따라잡혔습니다`, 2600); navigator.vibrate?.([120, 60, 120]); }
    for (const b of on(back)) { sound("ding"); say(`${b.short[0]} 버스를 다시 앞질렀습니다`, 2200); }
    const end = phase === "walk" ? WALK : mode === "tap" ? RUN : WALK + RUN;
    if (now > sayUntil) {
      const next = buses.filter(b => pace < needKmh(b)).at(-1); // 지금 속도로 못 따돌리는 버스 가운데 가장 느린 것
      const hint = phase === "walk" ? (kmh > 7.5 ? "아직 뛰지 말고 걸으세요" : kmh ? "평소처럼 걸으세요" : mode === "out" ? "걸으세요" : "제자리에서 걸으세요")
        : !kmh ? (mode === "tap" ? "버튼을 계속 누르세요" : mode === "out" ? "뛰세요" : "제자리에서 뛰세요") : next ? `${next.short[0]} 버스는 시속 ${needKmh(next).toFixed(1)}km입니다` : buses.some(b => b.gap <= 0) ? "앞지른 버스를 따라잡는 중" : "모두 벌어지고 있습니다";
      if ($("say").textContent !== hint) $("say").textContent = hint;
    }
    $("left").textContent = Math.max(0, Math.ceil(end - s.time));
    $("speed").textContent = kmh.toFixed(1);
    if (phase === "walk" && s.time >= WALK) enter("run");
    else if (s.time >= end) return finish();
  }
  for (const b of buses) {
    const t = b.gap > 0 ? `${b.gap.toFixed(1)}m 뒤` : `${Math.max(.1, -b.gap).toFixed(1)}m 앞`; if (b.em.textContent !== t) { b.em.textContent = t; b.em.parentNode.classList.toggle("on", b.gap <= 0); }
    engine?.set(b.lane, b.gap); log?.push([clock, "set", b.lane, b.gap]);
  }
  if (clock > talkUntil) talk = null;
  road.draw({ dist: s.distance, pace, clock, dt, full: true, talk, top: 112 });
}

const rateOf = p => sums[p][0] / sums[p][1]; // 그 구간의 분당 걸음
// 두 구간을 다 쟀을 때만 속도를 돌려준다. 위치가 고르지 않으면 걸음으로 추정한다
function measure() {
  if (mode === "tap" || s.time < WALK + RUN - .1) return null;
  const w = gpsKmh(gps, 6, WALK), r = gpsKmh(gps, WALK + 6, WALK + RUN);
  if (w && r) return { w, r, how: "gps" };
  if (sums.walk[1] < 8 || sums.run[1] < 8) return null;
  return { w: speedOf(rateOf("walk")), r: speedOf(rateOf("run")), how: "step", cm: ["walk", "run"].map(p => Math.round(stride(rateOf(p)))) };
}
const EXAMPLE = { w: 5, r: 8 };
let ex = false; // 뛰지 않고 예시 속도로 보는 중
const TIRED = 10; // 제목과 배번 그림에서 "지치지 않으면"과 견줄 때 쓰는 %. 예측이 아니라 비교하는 값이다
const short = km => km < 0 ? "늦음" : km >= 10 ? "전부" : `${down(km).toFixed(1)}km`;
const kmOf = (r, who, pct) => mostWalk(limitOf(r), slower(who, pct).w, slower(who, pct).r);
// 느려질 때부터 지치지 않을 때까지의 범위
function span(r, who) {
  const a = kmOf(r, who, TIRED), b = kmOf(r, who, 0);
  return b < 0 ? "다 뛰어도 늦음" : a >= 10 ? "다 걸어도 완주" : a < 0 ? b >= 10 ? "늦음~전부" : `최대 ${short(b)}` : b >= 10 ? `${short(a)}~전부` : down(a) === down(b) ? short(b) : `${down(a).toFixed(1)}~${short(b)}`;
}
const words = km => km < 0 ? "다 뛰어도 늦고" : km >= 10 ? "다 걸어도 들어오고" : `${short(km)}까지 걸어도 되고`;
function answer(r, who) {
  const a = kmOf(r, who, 0), b = kmOf(r, who, TIRED), t = `${r.limit ? "제한시간" : "제한시간을 찾지 못해"} ${hm(limitOf(r))}${r.limit ? "입니다" : "으로 계산했습니다"}.`;
  return `${t} ${a < 0 ? "내내 뛰어도 늦습니다." : `지치지 않으면 ${words(a)}, ${TIRED}% 느려지면 ${b < 0 ? "다 뛰어도 늦습니다" : b >= 10 ? "그래도 다 걸어서 들어옵니다" : `${short(b)}까지입니다`}.`}`;
}

// 끌어 보는 그림
let lanes, walk = 0, idle = true, shown = [], tired = TIRED;
function demo(now, dt) {
  if (idle || $("walkBox").hidden) return;
  const b = $("lanes").getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight - 120) return;
  idle = !lanes.draw(walk, now, dt);
}
const pull = () => {
  $("pullOut").textContent = `${walk.toFixed(1)}km`; idle = false;
  const who = slower(me ?? EXAMPLE, tired);
  $("need").style.gridTemplateColumns = `repeat(${shown.length},minmax(0,1fr))`;
  $("need").replaceChildren(el("p", walk >= 10 ? "10km를 모두 걸으면" : walk ? `나머지 ${(10 - walk).toFixed(1)}km에 필요한 평균 속도` : "10km에 필요한 평균 속도"), ...shown.map(r => {
    const d = el("div"), v = Math.ceil(needRun(limitOf(r), walk, who.w) * 10 - 1e-6) / 10, sec = Math.floor(3600 / v);
    const pace = `1km ${Math.floor(sec / 60)}분 ${sec % 60}초`;
    d.append(el("span", r.short[0]), el("b", v === Infinity || v > 20 ? "못 들어옴" : v <= who.w ? "걸어도 됨" : `시속 ${v.toFixed(1)}`), el("span", v === Infinity || v > 20 ? "걷는 거리를 줄이세요" : v <= who.w ? "뛰지 않아도 완주" : pace)); return d;
  }));
};
// 고른 만큼 느려진 나로 그림을 다시 그린다
function tire(pct) {
  tired = pct; const who = slower(me ?? EXAMPLE, pct), mid = shown.map(r => mostWalk(limitOf(r), who.w, who.r)).find(x => x >= 0 && x < 10);
  lanes.set(shown, who); $("pull").value = mid === undefined ? 4 : Math.min(9.5, down(mid) + .7); walk = +$("pull").value; lanes.play(calm); pull(); lanes.draw(walk, 0, 0);
}
$("pull").oninput = e => { walk = +e.target.value; lanes.play(true); pull(); };
$("pull").onchange = () => { lanes.play(calm); pull(); };
function showWalk(list) {
  $("walkBox").hidden = !list.length; if (!list.length) return;
  const who = me ?? EXAMPLE; shown = list;
  $("walkTitle").textContent = me && !ex ? "10km를 뛰면 얼마나 느려질까요?" : "휴대폰으로 재면 내 답이 나옵니다";
  $("walkText").textContent = `${me && !ex ? "" : `시속 ${who.w}km로 걷고 ${who.r}km로 뛰는 사람의 예시입니다. `}${me?.how === "typed" ? "10km를 다 뛰면 평소 속도보다 느려지기 쉽습니다." : "30초는 지치기 전이라 10km 평균보다 빠르기 쉽습니다."} 얼마나 느려질지는 사람마다 달라 네 가지를 모두 계산했습니다. 하나를 고르고 걷는 거리를 끌어 보세요.`;
  const cols = `minmax(0,1.25fr) repeat(${list.length},minmax(0,1fr))`, head = el("legend"), top = el("div", null, "th"); head.textContent = "10km 평균 속도마다 걸어도 되는 거리";
  top.style.gridTemplateColumns = cols; top.setAttribute("aria-hidden", "true"); top.append(el("span", `${me?.how === "typed" ? "이 속도" : "30초 때"}보다`), ...list.map(r => el("span", r.short[0])));
  $("slow").replaceChildren(head, top, ...SLOW.map(p => {
    const l = el("label"), i = el("input"), name = p ? `${p}% 느리면` : "그대로면", km = list.map(r => short(kmOf(r, who, p)));
    i.type = "radio"; i.name = "slow"; i.checked = p === TIRED; i.onchange = () => tire(p); i.setAttribute("aria-label", `${name}: ${list.map((r, n) => `${r.name} ${km[n]}`).join(", ")}`);
    l.style.gridTemplateColumns = cols; l.append(i, el("span", name), ...km.map(x => el("b", x))); return l;
  }));
  $("walkSrc").replaceChildren("제한시간: ", ...list.flatMap((r, i) => [i ? ", " : "", r.limit ? link(`${r.name} ${hm(r.limit)}`, r.limitUrl) : `${r.name}은 찾지 못해 ${hm(GOAL_MIN)}으로 계산`]), ". 걷는 속도도 같은 만큼 느려진다고 계산했습니다. 급수와 출발 대기 시간은 빠져 있습니다.");
  lanes ??= new Lanes($("lanes")); tire(TIRED);
}
// AI가 한 말, 공식 제한시간, 내 답을 맞붙인다
function showAi(list) {
  const q = data.walk?.quote, rows = list.filter(r => r.limit), u = data.usual; $("aiBox").hidden = !rows.length; if (!rows.length) return;
  // 접수가 끝났어도 남은 곳과 제한시간이 다르면 비교용으로 남긴다
  for (const r of s.gone) if (r.limit && !rows.some(x => x.limit === r.limit)) rows.push({ ...r, short: [`${r.short[0]}(마감)`] });
  for (const r of s.notyet) if (r.limit) rows.push({ ...r, short: [`${r.short[0]}(${day(r.start)}부터)`] }); // 곧 접수가 열리는 곳
  $("aiUsual").hidden = !u; if (u) { const [lo, hi] = [u.lo, u.hi].map(limit => short(kmOf({ limit }, me ?? EXAMPLE, TIRED))); $("aiUsual").textContent = `${u.google ? "구글 계열 " : ""}AI 답변 ${u.n}개는 10km 제한시간이 보통 ${hm(u.lo)}~${hm(u.hi)}이라고 했습니다. ${TIRED}% 느려진 ${me && !ex ? "내" : "예시"} 속도로는 ${lo === hi ? (lo === "늦음" ? "어느 쪽이든 늦습니다." : "어느 쪽이든 다 걸어도 됩니다.") : `${lo}에서 ${hi}까지 벌어집니다. 대회를 정해야 답이 하나로 나옵니다.`}`; }
  $("aiTitle").textContent = q ? "AI가 말한 “조금”은 몇 km일까" : "AI가 말하지 않은 숫자";
  $("aiSaid").hidden = !q; if (q) { const f = el("footer"); f.append(link(`${q.who}, ${day(q.week)} 주 답변`, data.questionUrl)); $("aiSaid").replaceChildren(el("p", `“${q.text}”`), f); }
  $("aiMe").textContent = me && !ex ? "내 답" : "예시";
  $("aiRows").replaceChildren(...rows.flatMap(r => {
    const tr = el("tr"), th = el("th"), td = el("td"), a = el("a", r.short[0]); th.scope = "row"; a.href = `race/${r.id}/`; a.setAttribute("aria-label", `${r.name} 기록`); th.append(a); td.append(link(hm(r.limit), r.limitUrl));
    tr.append(th, td, el("td", `${r.told}/${r.named}개`), el("td", span(r, me ?? EXAMPLE).replace("다 걸어도 완주", "전부").replace("다 뛰어도 ", "")));
    const x = r.why?.find(y => y.g === store.ai) ?? r.why?.[0]; if (!x) return [tr]; // 고른 AI가 한 말이 있으면 그 말을 쓴다
    const says = el("tr", null, "q"), cell = el("td", `“${x.text}” `); cell.colSpan = 4; cell.append(link(`${x.who}, ${day(x.week)} 주`, r.genrank)); says.append(cell); return [tr, says];
  }));
  $("aiSrc").replaceChildren(`가운데 칸은 GenRank로 받은 AI 답변 ${data.everything}개에서 이름이 나온 답 중 제한시간을 말한 답입니다. 걸어도 된다고 한 답은 초보용 대회를 물은 ${data.total}개 중 ${data.walk.yes}개이고, ${data.walk.km ? `몇 km까지인지 말한 답은 ${data.walk.km}개` : "몇 km까지인지 말한 답은 없"}습니다. `.replace(/개습니다/, "개입니다"), Object.assign(el("a", "답변 기록 보기"), { href: "limit/" }));
}

function finish(show) {
  const typed = show?.how === "typed"; ex = show === true; me = ex ? EXAMPLE : typed ? show : measure(); view = "end"; waiting = false; if (watcher !== undefined) { navigator.geolocation.clearWatch(watcher); watcher = undefined; }
  document.body.classList.remove("play"); lock?.release().catch(() => {}); lock = null;
  quiet(); const v = me ? me.r : sums.run[1] >= 8 ? speedOf(rateOf("run")) : 0, got = s.open.filter(r => v >= needKmh(r)), miss = s.open.filter(r => v < needKmh(r)), names = got.map(r => r.name);
  const list = buses;
  // 가장 크게 보여 줄 대회: 10% 느려져도 들어오는 곳 가운데 가장 빡빡한 곳. 없으면 지치지 않을 때로 찾는다
  const find = pct => me ? list.findIndex(r => kmOf(r, me, pct) >= 0) : -1, hard = find(TIRED), pct = hard < 0 ? 0 : TIRED, lead = hard < 0 ? find(0) : hard, top = list[lead], was = store.last;
  const tried = mode !== "tap" && !me;
  if (me && list.length) {
    const last = list[list.length - 1];
    if (lead < 0) $("title").textContent = "아직은 다 뛰어도 늦어요"; else if (!pct) $("title").textContent = "조금만 지쳐도 늦어요"; else $("title").replaceChildren(el("span", `${top.name}, 걸어도 되는 거리`), " ", el("b", short(kmOf(top, me, pct))));
    $("sum").textContent = lead < 0 ? `제한시간이 가장 긴 ${last.name}도 시속 ${needKmh(last).toFixed(1)}km가 필요합니다.` : `${pct ? `${typed ? "이 속도" : "30초 때"}보다 ${TIRED}% 느려진다고 본 답입니다. 지치지 않으면 ${short(kmOf(top, me, 0))}입니다.` : `${typed ? "이 속도" : "30초 때"}보다 ${TIRED}% 느려지면 모두 늦습니다. 지치지 않으면 ${top.name}에서 ${short(kmOf(top, me, 0)).replace("전부", "10km 전부")} 걸어도 됩니다.`}${lead ? ` ${list.slice(0, lead).map(r => r.name).join(", ")}: ${pct ? `${TIRED}% 느려지면 ` : ""}다 뛰어도 늦음.` : ""}${!ex && was?.id === top.id ? ` 지난번 답은 ${was.km}였습니다.` : ""}`;
    if (!ex && lead >= 0) store.last = { id: top.id, name: top.name, km: pct ? short(kmOf(top, me, pct)) : "지치면 늦음" };
    $("mypace").replaceChildren(el("b", `걷기 ${me.w.toFixed(1)} · 뛰기 ${me.r.toFixed(1)}km/h`), ex ? "이 속도로 걷고 뛰는 사람의 예시입니다. 30초씩 재면 내 답이 나옵니다." : me.how === "gps" ? "위치로 30초씩 잰 속도라 오차가 있습니다." : typed ? "직접 넣은 속도입니다." : `걸음 박자에 한 걸음 길이(걷기 ${me.cm?.[0]}cm, 뛰기 ${me.cm?.[1]}cm)를 곱한 추정입니다. 실제와 다르면 고치세요.`);
  } else {
    const all = s.time >= WALK + RUN - .1; $("title").textContent = tried ? all ? "걸음이 잘 안 재졌어요" : "아직 답이 없어요" : got.length ? `버스 ${got.length}대를 따돌렸어요` : "모두 따라잡혔어요";
    $("sum").textContent = tried ? all ? `걷기 ${Math.round(sums.walk[1])}초, 뛰기 ${Math.round(sums.run[1])}초만 재졌습니다. 8초씩은 넘어야 합니다. 휴대폰을 손에 꼭 쥐고 다시 뛰거나, 아는 속도를 넣으세요.` : `${WALK}초 걷고 ${RUN}초 뛰어야 내 속도와 걸어도 되는 거리가 나옵니다.` : got.length ? "마감 전에 공식 페이지에서 신청 상태를 확인하세요." : "버스보다 빠르게 눌러야 따돌립니다. 아래 대회는 아직 접수 중입니다.";
  }
  $("title").classList.toggle("one", !!me && lead >= 0 && !!pct);
  $("next").hidden = !me || lead < 0;
  if (me && lead >= 0) {
    const far = list[list.length - 1];
    $("ask").textContent = `“${top.name.replace(/ ?10km$/, "")} 10km 제한시간은 ${top.limit ? `${hm(top.limit)}이 맞나요? ` : ""}출발 신호부터 재나요, 제가 출발선을 지난 때부터 재나요?”`; $("askAt").href = top.official; $("copyAsk").textContent = "질문 복사하기";
    $("more").hidden = far === top || !pct; $("more").textContent = `더 걷고 싶으면 ${far.name}: ${TIRED}% 느려져도 ${short(kmOf(far, me, TIRED)).replace("전부", "10km 전부")}`;
  }
  $("card").hidden = $("share").hidden = ex; $("fix").textContent = ex || !me ? "내 속도 넣기" : "속도 고치기"; $("fix").hidden = !me && mode === "tap"; $("typeBox").hidden = true; $("again").textContent = ex || !mode ? "30초 걷고 30초 뛰기" : "다시 뛰기";
  $("mypace").hidden = !me || !list.length;
  const card = me && lead >= 0 ? { head: `${top.name}, 내가 걸어도 되는 거리`, big: span(top, me).replace("다 걸어도 완주", "10km 전부"), note: `${TIRED}% 느려질 때부터 지치지 않을 때까지. 제한시간 ${hm(limitOf(top))}`, lines: list.map((r, i) => i === lead ? "" : `${r.name} ${span(r, me)}`).filter(Boolean) }
    : { head: "제한시간 버스를 따돌린 10km 대회", big: `${got.length}곳`, note: got.length ? "지금 신청되는 대회" : "다음엔 꼭 따돌릴게요", lines: names };
  drawCard($("card"), { ...card, cites: data.cites });
  $("card").setAttribute("aria-label", `내 배번 그림: ${card.head} ${card.big}. ${card.lines.join(", ")}`);
  shareText = [me && lead >= 0 ? `첫 10km, 나는 ${list.map((r, i) => `${r.name} ${span(r, me)}`).join(", ")} 걸어도 완주. 당신은 몇 km까지 걸어도 될까요?` : got.length ? `10km 대회 ${got.length}곳의 제한시간 버스를 따돌렸어요: ${names.join(", ")}.` : "첫 10km, 몇 km까지 걸어도 될까요?",
    data.walk?.yes && !data.walk.km ? `AI 답변 ${data.total}개 중 ${data.walk.yes}개가 걸어도 된다고 했지만, 몇 km까지인지는 말하지 않았어요.` : ""].filter(Boolean).join("\n");
  const g = group();
  $("aiNote").textContent = g ? (s.borrowed ? `${g.label} 답변 ${g.total}개에는 지금 신청되는 대회가 없어 다른 AI가 댄 대회의 버스가 왔습니다.` : `${g.label} 답변 ${g.total}개에 나온 대회의 버스가 왔습니다.`) : `모든 AI 답변 ${data.total}개에 나온 대회의 버스가 왔습니다.`;
  if (!ex) store.caught = [...new Set([...got.map(r => r.id), ...store.caught])].slice(0, 6); save();
  const more = r => { const a = el("a", "대회 기록 보기"); a.href = `race/${r.id}/`; return a; };
  $("got").replaceChildren(...[...got].sort((a, b) => (a.left ?? 0) - (b.left ?? 0)).map(r => {
    const li = el("li", null, r.left === null || r.left <= 14 ? "hot" : ""), d = el("p", null, "links"), left = el("p", null, "day");
    left.append(...(r.left === null ? [el("b", "추가"), "접수 중"] : r.left <= 1 ? [el("b", "곧"), "마감"] : [el("b", `${r.left}일`), "남음"]));
    const apply = link("신청 확인하기", r.official); apply.className = "apply"; d.append(apply);
    if (r.deadline) { const a = el("a", "마감 알림 넣기"); a.href = `race/${r.id}/deadline.ics`; d.append(a); }
    d.append(link("GenRank 원문", r.genrank), more(r)); li.append(left, el("p", r.name, "n"), el("p", `${day(r.date)} 대회. ${me ? answer(r, me) : `제한시간 ${r.limit ? hm(r.limit) : "못 찾음"}.`} ${r.note} ${r.deadline ? r.said : ""}`, "d"), d); return li;
  }));
  $("missBox").hidden = !miss.length;
  $("miss").replaceChildren(...miss.map(r => {
    const li = el("li"), p = el("p", null, "links"); p.append(link("공식 페이지", r.official), link("GenRank 원문", r.genrank), more(r)); li.append(el("b", r.name), `${status(r)}. ${me ? answer(r, me) : `제한시간 ${r.limit ? hm(r.limit) : "못 찾음"}.`} ${r.note}`, p); return li;
  }));
  $("src").replaceChildren("출처: ", link("GenRank.com", data.questionUrl), `, “${data.question}” 답변 ${data.total}개, ${day(data.weeks[0])} 주부터 ${day(data.weeks[1])} 주까지. 접수 상태는 ${day(data.checked)}에 확인했고 바뀔 수 있습니다. 제한시간은 공식 홈페이지에서 확인했고, 찾지 못한 대회는 확인한 곳 중 가장 짧은 ${hm(GOAL_MIN)}으로 계산했습니다. 걸어도 되는 거리는 완주를 보장하지 않습니다.`);
  $("mirror").append($("c")); $("run").hidden = true; $("end").hidden = false; showWalk(list); showAi(list); scrollTo(0, 0); $("title").focus({ preventScroll: true });
}

let shareText = "";

$("go").onclick = () => start("run");
$("goOut").onclick = () => start("out");
$("goTap").onclick = () => start("tap");
$("goShow").onclick = () => { s = pick(); line(); $("intro").hidden = $("board").hidden = true; finish(true); };
$("again").onclick = () => start(ex || !mode ? "run" : mode);
$("stop").onclick = () => finish();
// 러닝머신에 뜬 속도처럼 이미 아는 속도를 넣는다. 결과에서는 잰 속도를 고치는 데 쓴다
const typeAt = b => { const box = $("typeBox"), open = box.hidden || box.previousElementSibling !== b; b.after(box); box.hidden = !open; const v = me && !ex ? me : store.speed ?? EXAMPLE; $("typeW").value = v.w.toFixed(1); $("typeR").value = v.r.toFixed(1); $("typeSay").textContent = ""; if (open) box.scrollIntoView({ block: "nearest" }); };
$("goType").onclick = () => { me = null; typeAt($("goType").parentNode); };
$("fix").onclick = () => typeAt($("fix"));
$("typeBox").onsubmit = e => {
  e.preventDefault(); const w = +$("typeW").value, r = +$("typeR").value;
  if (!(w >= 2 && w <= 8 && r >= 4 && r <= 20 && r > w)) { $("typeSay").textContent = "걷기는 2~8, 뛰기는 4~20 사이로 넣고, 뛰기를 더 빠르게 적어 주세요."; return; }
  store.speed = { w, r }; if ($("end").hidden) { s = pick(); line(); } $("intro").hidden = $("board").hidden = true; finish({ w, r, how: "typed" });
};
$("copyAsk").onclick = async () => { try { await navigator.clipboard.writeText($("ask").textContent.slice(1, -1)); $("copyAsk").textContent = "복사했습니다"; } catch { $("copyAsk").textContent = "글을 길게 눌러 복사하세요"; } };
$("mute").onclick = () => { store.mute = !store.mute; save(); mute(); };
$("tap").addEventListener("pointerdown", () => step(performance.now()));
addEventListener("keydown", e => {
  if (view !== "run" || mode !== "tap" || e.repeat || !["Space", "Enter"].includes(e.code) || ["stop", "mute"].includes(document.activeElement.id)) return;
  e.preventDefault(); step(performance.now());
});
road.ready = () => { if (view === "intro" && calm) paint(); };
addEventListener("resize", () => { road.resize(); road.ready(); if (view === "end" && lanes) { lanes.sc.resize(); lanes.draw(walk, 0, 0); idle = false; } });
document.addEventListener("visibilitychange", () => { if (view === "run" && document.hidden) finish(); });
requestAnimationFrame(t => { last = t; frame(t); });

$("share").onclick = async () => {
  const url = new URL("./", location.href).href, text = shareText;
  try {
    const blob = await new Promise(ok => $("card").toBlob(ok, "image/png")), files = [new File([blob], "marathon-chase.png", { type: "image/png" })];
    if (navigator.canShare?.({ files })) await navigator.share({ files, title: "접수 마감 추격전", text: `${text}\n${url}` });
    else if (navigator.share) await navigator.share({ title: "접수 마감 추격전", text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); $("share").textContent = "복사했습니다"; }
  } catch (e) { if (e.name !== "AbortError") $("share").textContent = "보내지 못했습니다. 주소를 직접 복사하세요"; }
};
$("toBoard").onclick = e => { e.preventDefault(); intro(); view = "intro"; $("end").hidden = true; $("intro").hidden = $("board").hidden = false; road.resize(); if (calm) road.ready(); $("board").scrollIntoView(); };
