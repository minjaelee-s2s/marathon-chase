import { Beat, chase, GOAL_MIN, LEAD, RUN, StepDetector, WALK, cadence, down, fleet, gpsKmh, limitOf, mostWalk, needKmh, setup, slower, SLOW, speedOf, stride, tick } from "./game.js";
import { Engine, Mirror } from "./bus.js";
import { CUT, ease } from "./runner.js";
import { drawRoad, hm } from "./walk.js";
import { DISPLAY, Scene, drawCard, status } from "./scene.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const lines = (id, ...t) => $(id).replaceChildren(...t.filter(Boolean).map(x => el("span", x)));
const GR = "https://www.genrank.com/ko-kr", link = (text, href) => { const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const day = iso => { const [, m, d] = iso.slice(0, 10).split("-").map(Number); return `${m}월 ${d}일`; };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

const road = new Mirror($("c"), calm);
const paint = (o = {}) => road.draw({ dist: 0, pace: 0, clock: 0, dt: 0, ...o });
paint(); // 받는 동안의 바탕

// 대회 정보를 받는다. 늦거나 실패하면 알리고 다시 시도하게 한다.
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
const store = { ai: "all", caught: [], mute: false, wish: 3 };
try { Object.assign(store, JSON.parse(localStorage.getItem("marathon-chase") ?? "{}")); } catch { /* 저장을 막은 브라우저에서는 기록 없이 쓴다 */ }
const save = () => { try { localStorage.setItem("marathon-chase", JSON.stringify(store)); } catch { /* 위와 같음 */ } };
const TIRED = 10; // 제목과 배번 그림에서 "지치지 않으면"과 견줄 때 쓰는 %. 예측이 아니라 비교하는 값이다
const kmOf = (r, who, pct) => mostWalk(limitOf(r), slower(who, pct).w, slower(who, pct).r);
const group = () => data.groups.find(g => g.id === store.ai);
// 고른 AI가 답한 대회만 남긴다. 그 AI가 댄 대회 중 지금 신청되는 곳이 없으면 다른 AI가 댄 대회로 뛴다.
function pick() {
  const now = Date.now(), g = group();
  if (!g) return setup(data.races, now);
  const mine = setup(data.races.filter(r => r.by[g.id]).map(r => ({ ...r, answers: r.by[g.id], late: r.lateBy[g.id] })), now);
  if (mine.open.length) return mine;
  return { ...setup(data.races, now), gone: mine.gone, notyet: mine.notyet, borrowed: true };
}

document.fonts?.load(`20px ${DISPLAY}`, document.body.textContent + JSON.stringify(data.races) + "10km를뛰는나제한시간에맞춘회수차가뒤쫓아옵니다:지금신청되는대회곳의보다늦은사람을태우못찾음완주출발전부걷기초과다안").catch(() => {}); // 그림에 쓸 글자. 못 받으면 기본 글꼴로 그린다
let view = "intro", s = pick();
let steps = [], detector, beat, mode, last = 0, clock = 0, began = 0, pace = 0, sayUntil = 0, sensorSeen, lock, me = null;
let phase, sums, gps, watcher, waiting = false; // 걷기·뛰기 구간, 구간별 걸음, 위치 기록
let cut = 0, ran = 0; // 여는 장면이 흐른 시간과 뛴 거리
let buses = [], talk = null, talkUntil = 0, rest = 0, engine;
const FIRST = 14; // 첫 화면에서 회수차가 보이기 시작하는 거리(m)
// 고른 AI의 대회로 버스를 세우고, 버스가 할 말도 그 AI의 답에서 고른다
function line() { buses = fleet(s.open); for (const b of buses) b.say = b.why?.find(x => x.g === store.ai); road.set(buses); }
const log = window.__sound; // 시연 영상의 소리를 만들 때만 소리가 난 때를 적는다
const sound = (kind, i) => { log?.push([clock, kind, i]); engine?.[kind](i); };
function wake() { const C = window.AudioContext ?? window.webkitAudioContext; if (!C) return; try { engine ??= new Engine(new C()); engine.ctx.resume(); mute(); } catch { /* 소리를 못 내면 그림과 글자만 쓴다 */ } }
function mute() { engine?.main.gain.setValueAtTime(store.mute ? 0 : 1, engine.ctx.currentTime); $("mute").textContent = store.mute ? "소리 켜기" : "소리 끄기"; }
const quiet = () => { for (const i of [0, 1, 2]) engine?.set(i, 99); };

// 고른 AI에 맞춰 첫 화면을 바꾼다
function intro() {
  s = pick(); line(); for (const b of buses) b.gap = calm ? 9 : FIRST;
  const g = group();
  const n = s.open.length;
  const go = !n ? "지금 접수 중인 대회는 없습니다." : s.borrowed ? `이 AI가 댄 대회 중 지금 신청되는 곳은 없어, 다른 AI가 댄 ${n}곳의 회수차가 옵니다.` : `지금 신청되는 곳은 ${n}곳입니다.`;
  const who = g ? g.label : "AI", sum = g ? g.total : data.total, yes = g ? g.walk : data.walk.yes, late = g ? g.late : data.late;
  lines("aiLine", yes ? `${who} 답변 ${sum}개 중 ${yes}개가 걸어도 된다고 했습니다.` : `${who} 답변 ${sum}개에는 걸어도 된다는 말이 없습니다.`, `${g ? "모든 AI에서 " : ""}몇 km까지인지 말한 답은 ${data.walk.km}개였습니다.`, late ? `${sum}개 중 ${late}개는 접수일이 지난 대회를 댔습니다.` : "접수일이 지난 대회를 댄 답은 없습니다.", go);
  $("aiLine").append("출처: ", link("GenRank.com", data.questionUrl), `, ${day(data.weeks[0])}~${day(data.weeks[1])} 주 측정`);
  $("go").disabled = $("goShow").disabled = $("goType").disabled = $("goTap").disabled = $("goOut").disabled = !n; $("who").hidden = false;
  const old = Math.floor((Date.now() - Date.parse(data.weeks[1] + "T00:00:00+09:00")) / 864e5) >= 14;
  notice(!n ? "다음 접수를 기다리는 대회를 아래 목록에서 보세요."
    : !data.update.ok || old ? `새 측정 주를 받지 못해 ${day(data.weeks[1])} 주 자료를 보여 줍니다. 접수 상태는 공식 페이지에서 확인하세요.` : "");
  // 다시 온 사람: 지난번 잡은 대회의 남은 날짜를 먼저 보여 준다
  const all = setup(data.races, Date.now()), last = store.last, mine = store.caught.map(id => all.open.find(r => r.id === id) ?? all.gone.find(r => r.id === id)).filter(Boolean);
  const again = last && [...all.open, ...all.gone].find(r => r.id === last.id);
  if (last) $("lead").textContent = `지난번 답: ${last.name} ${last.km}${again ? `, ${again.daysAgo === undefined ? status(again) : "접수일 지남"}` : ""}`;
  const far = last?.v && buses.find(b => b.limit && down(kmOf(b, last.v, TIRED)) < store.wish), had = far && Math.max(0, down(kmOf(far, last.v, TIRED))); // 지난번 속도로는 바라는 만큼 못 걷는 가장 빠듯한 대회
  if (far) $("lead").textContent = `지난번 ${far.short[0]} ${had.toFixed(1)}km, 목표 ${store.wish}km까지 ${(store.wish - had).toFixed(1)}km 남았습니다.`;
  $("saved").hidden = !mine.length;
  $("saved").replaceChildren(...(mine.length ? [el("p", "지난번에 회수차를 따돌린 대회")] : []), ...mine.map(r => {
    const row = link("", r.official), over = r.daysAgo !== undefined;
    row.append(el("span", r.name), el("b", over ? "접수일 지남" : status(r), over ? "over" : "")); return row;
  }));
  for (const a of document.querySelectorAll("#sample [data-race]")) { const b = buses.find(r => r.id === a.dataset.race); a.hidden = !b; if (b) a.className = `l${b.lane}`; } // 지금 오는 회수차의 답만 남긴다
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
  phase = p; steps = []; if (p === "walk") { detector = new StepDetector(); detector.floor = 1; beat = new Beat(); for (const r of s.open) r.gap = LEAD; } // 걸을 때는 흔들림이 작다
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
  $("slots").replaceChildren(...buses.map(b => { const li = el("li", null, `l${b.lane}`); b.em = el("span"); li.append(el("b", b.name.replace(/ |(?=10km)/, "\n")), el("small", b.limit ? `제한 ${hm(b.limit)}` : "제한시간 모름"), b.em); return li; }));
  $("intro").hidden = $("end").hidden = $("board").hidden = true; document.body.classList.add("play");
  $("slots").style.gridTemplateColumns = `repeat(${buses.length},minmax(0,1fr))`; $("run").prepend($("c")); $("run").hidden = false; $("tap").hidden = mode !== "tap";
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
    const open = road.stage && cut < CUT; if (open) { if (!cut) for (const b of buses) b.gap = FIRST; cut += dt; ran += 3 * dt * (1 - ease(4, CUT, cut)); }
    for (const b of buses) b.gap -= open ? dt : needKmh(b) / 3.6 * dt * (b.gap < 0 ? 2.5 : 1); // 서 있으면 이만큼 빨리 따라잡힌다
    if (buses[0] && buses.every(x => x.gap < -5) && (rest += dt) > 1.2) { rest = 0; for (const x of buses) x.gap = FIRST; }
    return road.draw({ dist: ran, pace: 0, clock, dt, cut: open ? cut : undefined });
  }
  if (!waiting) {
    if (mode === "run" && !sensorSeen && s.time > 2) { mode = "tap"; s = { ...pick() }; $("tap").hidden = false; enter("run"); say("버튼으로 합니다"); }
    const sure = mode === "tap" ? cadence(steps, now) : phase === "run" ? beat.rate(now) : (beat.rate(now, true), cadence(steps, now)), spm = sure || (phase === "run" && mode !== "tap" ? beat.shown(now) : 0), here = gps[gps.length - 1], fresh = mode === "out" && here?.v !== null && here && s.time - here.t < 4;
    const kmh = fresh ? here.v * 3.6 : speedOf(Math.round(spm)), into = phase === "walk" || mode === "tap" ? s.time : s.time - WALK;
    pace += (kmh - pace) * Math.min(1, dt * 4);
    if (sure && into > 3) { sums[phase][0] += sure * dt; sums[phase][1] += dt; }
    const { pass, back } = tick(s, Math.abs(pace - kmh) < .05 ? kmh : pace, dt, phase === "walk"), on = l => l.filter(r => buses.includes(r));
    for (const b of on(pass)) { sound("horn", b.lane); talk = b; talkUntil = clock + 5; say(`${b.short[0]} 회수차에 따라잡혔습니다`, 2600); navigator.vibrate?.([120, 60, 120]); }
    for (const b of on(back)) { sound("ding"); say(`${b.short[0]} 회수차를 다시 앞질렀습니다`, 2200); }
    const end = phase === "walk" ? WALK : mode === "tap" ? RUN : WALK + RUN;
    if (now > sayUntil) {
      const next = buses.filter(b => pace < needKmh(b)).at(-1); // 지금 속도로 못 따돌리는 회수차 가운데 가장 느린 것
      const hint = phase === "walk" ? (kmh > 7.5 ? "아직 뛰지 말고 걸으세요" : kmh ? "걷는 동안에는 잡히지 않습니다" : mode === "out" ? "걸으세요" : "제자리에서 걸으세요")
        : !kmh ? (mode === "tap" ? "버튼을 계속 누르세요" : mode === "out" ? "뛰세요" : "제자리에서 뛰세요") : next ? `${next.short[0]} 회수차는 시속 ${needKmh(next).toFixed(1)}km입니다` : buses.some(b => b.gap <= 0) ? "앞지른 회수차를 따라잡는 중" : "모두 벌어지고 있습니다";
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
  const turn = phase === "run" && buses[Math.floor((s.time - (mode === "tap" ? 0 : WALK) - 3) / 8)]; // 뛰는 동안 회수차마다 한 번씩 AI의 추천 문장을 말한다
  if (clock > talkUntil) talk = turn || null;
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
const short = km => km < 0 ? "늦음" : km >= 10 ? "전부" : `${down(km).toFixed(1)}km`;
// 느려질 때부터 지치지 않을 때까지의 범위
function span(r, who) {
  const a = kmOf(r, who, TIRED), b = kmOf(r, who, 0);
  return b < 0 ? "다 뛰어도 늦음" : a >= 10 ? "다 걸어도 완주" : a < 0 ? b >= 10 ? "늦음~전부" : `최대 ${short(b)}` : b >= 10 ? `${short(a)}~전부` : down(a) === down(b) ? short(b) : `${down(a).toFixed(1)}~${short(b)}`;
}
const each = r => { const m = limitOf(r) / 10, sec = Math.round(m % 1 * 60); return `걷기 포함 1km 평균 ${Math.floor(m)}분${sec ? ` ${sec}초` : ""} 안에 가야 합니다.`; };
const unknown = r => r.limit ? "" : `제한시간을 찾지 못해 ${hm(GOAL_MIN)}으로 계산했습니다.`;

// 10km 길 그림. 주자는 내가 걷고 싶은 거리만 남기고 뛰어간다
let way, shown = [], tired = TIRED, spot = 0, play = -1; // play는 5초 재생이 흐른 시간
const goal = () => 10 - store.wish;
function route(now = 0, dt = 0, race) {
  const to = race ? spot : goal(), gone = Math.max(-dt * 4, Math.min(dt * 4, to - spot)), W = way.W, w = Math.min(W - 56, 560); spot = calm ? to : spot + gone;
  way.g.clearRect(0, 0, W, way.H);
  drawRoad(way.g, { x: (W - w) / 2, y: way.H - 58, w, r: 56 }, shown.map((r, i) => ({ name: r.short[0], lane: r.lane ?? i, km: kmOf(r, me ?? EXAMPLE, tired) })), spot, gone || race ? now / 85 : 1.6, race);
}
function demo(now, dt) {
  if ($("walkBox").hidden) return;
  if (play < 0) { if (spot !== goal()) route(now, dt); return; }
  if ($("walkText").getBoundingClientRect().top < innerHeight) play += dt; // 길이 다 보일 때 출발한다
  if (play > 7) { play = -1; return tire(tired); }
  const c = chase(shown, slower(me ?? EXAMPLE, tired), store.wish, play / 5), names = c.caught.map(i => shown[i].short[0]).join("·"), text = c.km < 10 ? names ? `${names} 회수차에 잡혔습니다.` : "회수차보다 앞서 있습니다." : names ? `완주했지만 ${names}에서는 늦었습니다.` : "모든 회수차보다 먼저 들어왔습니다.";
  if ($("walkText").textContent !== text) $("walkText").textContent = text;
  spot = c.km; route(now, 0, { time: hm(c.min), cars: c.cars, caught: c.caught });
}
const replay = () => { if (!calm) play = 0; };
function tire(pct) { tired = pct; $("walkText").textContent = `${me && !ex ? "" : "예시 속도로 "}${pct ? `${pct}% 느려진다고` : "안 느려진다고"} 본 길입니다. ${kmOf(shown[shown.length - 1], me ?? EXAMPLE, pct) < 0 ? "다 뛰어도 제한시간을 넘깁니다." : "먼저 뛰고, 표지판부터 걸으면 됩니다."}`; fit(); }
// 걷고 싶은 거리를 대회마다 견준다
function fit() {
  const want = store.wish, got = shown.map(r => ({ r, km: down(kmOf(r, me ?? EXAMPLE, tired)) })), ok = got.filter(x => x.km >= want).length, n = got.length;
  const most = got.reduce((a, b) => b.r.answers > a.r.answers ? b : a), alone = got.every(x => x === most || x.r.answers < most.r.answers);
  $("wish").value = want; $("wishKm").textContent = `${want}km`; $("wish").setAttribute("aria-valuetext", `${want}km`);
  $("wishSay").textContent = ok === n ? `${n === 1 ? "이 대회는" : `${n}곳 모두`} 그만큼 걸어도 됩니다` : ok && alone && most.km < want ? "AI가 가장 많이 말한 곳에서는 안 됩니다" : ok ? `${n}곳 중 ${ok}곳만 됩니다` : "그만큼 걸으면 모두 늦습니다";
  $("fits").replaceChildren(...got.map(({ r, km }, i) => {
    const li = el("li", null, `f${r.lane ?? i}`), gap = Math.abs(km - want).toFixed(1);
    li.append(el("b", r.short[0]), el("span", km < 0 ? "다 뛰어도 늦음" : km < want ? `${gap}km 더 뛰어야 함` : gap > 0 ? `${gap}km 더 걸어도 됨` : "딱 맞음"), link(`AI 답변 ${r.answers}개`, GR + r.genrank)); return li;
  })); route();
}
$("wish").oninput = e => { play = -1; store.wish = +e.target.value; save(); tire(tired); };
$("wish").onchange = $("replay").onclick = replay;
function showWalk(list) {
  $("walkBox").hidden = !list.length; if (!list.length) return;
  const who = me ?? EXAMPLE; shown = list;
  const cols = `minmax(0,1.25fr) repeat(${list.length},minmax(0,1fr))`, head = el("legend"), top = el("div", null, "th"); head.textContent = "10km 평균 속도마다 걸어도 되는 거리";
  top.style.gridTemplateColumns = cols; top.setAttribute("aria-hidden", "true"); top.append(el("span", "느려짐"), ...list.map(r => el("span", r.short[0])));
  $("slow").replaceChildren(head, top, ...SLOW.map(p => {
    const l = el("label"), i = el("input"), name = `${p}%`, km = list.map(r => short(kmOf(r, who, p)));
    i.type = "radio"; i.name = "slow"; i.checked = p === TIRED; i.onchange = () => { play = -1; tire(p); }; i.setAttribute("aria-label", `${name} 느려지면 ${list.map((r, n) => `${r.name} ${km[n]}`).join(", ")}`);
    l.style.gridTemplateColumns = cols; l.append(i, el("span", name), ...km.map(x => el("b", x))); return l;
  }));
  $("walkSrc").replaceChildren("제한시간: ", ...list.flatMap((r, i) => [i ? ", " : "", r.limit ? link(`${r.name} ${hm(r.limit)}`, r.limitUrl) : `${r.name}은 찾지 못해 ${hm(GOAL_MIN)}으로 계산`]), ". 예측이 아닌 가정에 따른 시간 계산입니다. 걷는 속도도 같은 만큼 느려진다고 봤고, 급수와 출발 대기 시간은 뺐습니다.");
  way ??= new Scene($("way")); way.resize(); spot = 0; tire(TIRED); replay(); $("replay").hidden = calm;
}
// AI가 한 말, 공식 제한시간, 내 답을 맞붙인다
function showAi(list) {
  const q = data.walk?.quote, rows = list.filter(r => r.limit); $("aiBox").hidden = !rows.length; if (!rows.length) return;
  // 접수가 끝났어도 남은 곳과 제한시간이 다르면 비교용으로 남긴다
  for (const r of s.gone) if (r.limit && !rows.some(x => x.limit === r.limit)) rows.push({ ...r, short: [`${r.short[0]}(마감)`] });
  for (const r of s.notyet) if (r.limit) rows.push({ ...r, short: [`${r.short[0]}(${day(r.start)}부터)`] }); // 곧 접수가 열리는 곳
  $("aiTitle").textContent = q ? "AI가 말한 “조금”은 몇 km일까요" : "AI가 말하지 않은 숫자";
  $("aiSaid").hidden = !q; if (q) { const f = el("footer"); f.append(link(`${q.who}, ${day(q.week)} 주 답변`, data.questionUrl)); $("aiSaid").replaceChildren(el("p", `“${q.text}”`), f); }
  $("aiMe").textContent = me && !ex ? "내 계산" : "예시";
  $("aiRows").replaceChildren(...rows.flatMap(r => {
    const tr = el("tr"), th = el("th"), td = el("td"), a = el("a", r.short[0]); th.scope = "row"; a.href = `race/${r.id}/`; a.setAttribute("aria-label", `${r.name} 기록`); th.append(a); td.append(link(hm(r.limit), r.limitUrl));
    tr.append(th, td, el("td", `${r.told}/${r.named}개`), el("td", short(kmOf(r, me ?? EXAMPLE, TIRED))));
    const x = r.why?.find(y => y.g === store.ai) ?? r.why?.[0]; if (!x) return [tr]; // 고른 AI가 한 말이 있으면 그 말을 쓴다
    const says = el("tr", null, "q"), cell = el("td", `“${x.text}” `); cell.colSpan = 4; cell.append(link(`${x.who}, ${day(x.week)} 주`, GR + r.genrank)); says.append(cell); return [tr, says];
  }));
  $("aiSrc").replaceChildren(`${TIRED}% 느려진다고 가정한 시간 계산입니다. 시간 언급은 이름이 나온 답 중 제한시간을 말한 답입니다. AI 답변 자료: GenRank.com. `, Object.assign(el("a", "답변 기록 보기"), { href: "limit/" }));
}

function finish(show) {
  const typed = show?.how === "typed"; ex = show === true; me = ex ? EXAMPLE : typed ? show : measure(); view = "end"; waiting = false; if (watcher !== undefined) { navigator.geolocation.clearWatch(watcher); watcher = undefined; }
  document.body.classList.remove("play"); lock?.release().catch(() => {}); lock = null;
  quiet(); const v = me ? me.r : sums.run[1] >= 8 ? speedOf(rateOf("run")) : 0, got = s.open.filter(r => v >= needKmh(r)), names = got.map(r => r.name);
  const list = buses;
  // 맨 위에는 가장 여유 있는 대회를 적는다. 제한시간을 확인한 대회끼리만 견준다
  const sure = list.filter(r => r.limit), known = sure.length ? sure : list, top = me && known[known.length - 1], a = top ? kmOf(top, me, TIRED) : -1, b = top ? kmOf(top, me, 0) : -1, ok = b >= 0, tried = mode !== "tap" && !me;
  const base = typed ? "넣은" : "30초", more = "3~5km 기록이 있다면 아래에 넣어 보세요.", big = (head, num, text) => $("title").replaceChildren(el("span", head), " ", ...(num ? [el("b", num)] : []), text);
  $("title").classList.toggle("one", down(a) > 0); const was = !ex && top && store.last?.v ? down(a) - down(kmOf(top, store.last.v, TIRED)) : 0;
  if (top) {
    if (a >= 0) {
      big(ex ? `예시 속도: ${top.name}` : top.name, a >= 10 ? "10km" : down(a) ? `${down(a).toFixed(1)}km` : "", a >= 10 ? "를 전부 걸어도 됩니다" : down(a) ? "까지 걸어도 됩니다" : "10km를 다 뛰어야 합니다");
      lines("sum", ex && `걷기 ${me.w} · 뛰기 ${me.r}km/h 기준 예시입니다.`, a >= 10 ? "계산상 뛰지 않아도 제한시간 안입니다." : down(a) && `앞 ${(10 - down(a)).toFixed(1)}km를 뛰면 ${hm(limitOf(top))} 안에 들어옵니다.`, `${TIRED}% 느려진다고 가정한 시간 계산입니다.`, Math.abs(was) > .05 && `지난번보다 ${Math.abs(was).toFixed(1)}km ${was > 0 ? "더" : "덜"} 걸을 수 있습니다.`, unknown(top));
    } else if (ok) { big(`${TIRED}% 느려지면 모두 시간 초과`, "", "안 느려져야 제한시간 안입니다"); lines("sum", `${base} 속도를 유지한 계산만 시간 안입니다.`, `가장 여유 있는 곳: ${top.name}`, down(b) ? `안 느려지면 ${short(b).replace("전부", "10km 전부").replace(/km$/, "km까지")} 걸어도 됩니다.` : "안 느려져도 전부 뛰어야 합니다.", each(top), more); }
    else { big("지금 속도는 모두 시간 초과입니다", "", "10km를 다 뛰어도 늦습니다"); lines("sum", "안 느려지고 다 뛰어도 제한시간을 넘깁니다.", `가장 여유 있는 곳: ${top.name}`, each(top), more); }
    if (!ex && ok) store.last = { id: top.id, name: top.name, km: a < 0 ? "느려지면 늦음" : short(a), v: { w: me.w, r: me.r } };
  } else {
    const all = s.time >= WALK + RUN - .1; $("title").textContent = tried ? all ? "걸음이 잘 안 재졌어요" : "아직 답이 없어요" : got.length ? `회수차 ${got.length}대를 따돌렸어요` : "모두 따라잡혔어요";
    lines("sum", ...(tried ? all ? [`걷기 ${Math.round(sums.walk[1])}초, 뛰기 ${Math.round(sums.run[1])}초만 재졌습니다.`, "8초씩은 넘어야 합니다.", "휴대폰을 손에 꼭 쥐고 다시 뛰거나, 아는 속도를 넣으세요."] : [`${WALK}초 걷고 ${RUN}초 뛰어야 답이 나옵니다.`] : [got.length ? "마감 전에 공식 페이지에서 신청 상태를 확인하세요." : "회수차보다 빠르게 눌러야 따돌립니다."]));
  }
  $("exGo").hidden = !ex; $("paceBox").hidden = ex || (!me && mode === "tap");
  $("paceTitle").textContent = typed ? "직접 넣은 속도로 계산했습니다" : "최근 3~5km 기록이 있나요?";
  lines("mypace", me && `현재 속도: 걷기 ${me.w.toFixed(1)} · 뛰기 ${me.r.toFixed(1)}km/h`, !typed && (me ? "최근 3~5km 속도가 더 믿을 만합니다." : "그 속도를 넣으면 뛰지 않고도 답을 볼 수 있습니다."));
  $("next").hidden = !ok; if (ok) $("askAt").href = top.official; $("copyAsk").textContent = "질문 복사하기";
  $("card").hidden = $("share").hidden = ex; $("typeBox").hidden = true; $("again").textContent = mode === "tap" ? "다시 하기" : me && !ex ? "30초 다시 측정하기" : "30초 측정하기";
  const card = ok ? { head: `${top.name}, 내가 걸어도 되는 거리`, big: a < 0 ? span(top, me) : short(a).replace("전부", "10km 전부"), note: `${a < 0 ? "안 느려질 때" : `${TIRED}% 느려진다고 볼 때`}. 제한시간 ${hm(limitOf(top))}`, lines: [], road: g => drawRoad(g, { x: 36, y: 121, w: 476, r: 0 }, list.map((r, i) => ({ name: r.short[0], lane: r.lane ?? i, km: kmOf(r, me, a < 0 ? 0 : TIRED) })), 10 - down(Math.min(10, a < 0 ? b : a)), 1.6) }
    : { head: "제한시간 회수차를 따돌린 10km 대회", big: `${got.length}곳`, note: got.length ? "지금 신청되는 대회" : "다음엔 꼭 따돌릴게요", lines: names };
  drawCard($("card"), { ...card, name: data.name, cites: data.cites });
  $("card").setAttribute("aria-label", `내 배번 그림: ${card.head} ${card.big}. ${ok ? list.map(r => `${r.name} ${short(kmOf(r, me, a < 0 ? 0 : TIRED))}`).join(", ") : card.lines.join(", ")}`);
  shareText = [ok ? `첫 10km, 나는 ${list.map((r, i) => `${r.name} ${span(r, me)}`).join(", ")} 걸어도 완주. 당신은 몇 km까지 걸어도 될까요?` : got.length ? `10km 대회 ${got.length}곳의 제한시간 회수차를 따돌렸어요: ${names.join(", ")}.` : "첫 10km, 몇 km까지 걸어도 될까요?",
    data.walk?.yes && !data.walk.km ? `AI 답변 ${data.total}개 중 ${data.walk.yes}개가 걸어도 된다고 했지만, 몇 km까지인지는 말하지 않았어요.` : ""].filter(Boolean).join("\n");
  const g = group();
  $("aiNote").textContent = `${g && s.borrowed ? `${g.label} 답변에는 지금 신청되는 대회가 없어 다른 AI가 댄 대회입니다. ` : ""}일정은 공식 페이지에서 다시 확인하세요.`;
  if (!ex) store.caught = [...new Set([...got.map(r => r.id), ...store.caught])].slice(0, 6); save();
  $("got").replaceChildren(...[...s.open].sort((a, b) => (a.left ?? 0) - (b.left ?? 0)).map(r => {
    const li = el("li"), d = el("p", null, "links"), n = el("p", null, "n"), name = el("a", r.name), km = me && kmOf(r, me, TIRED); name.href = `race/${r.id}/`; n.append(name);
    const apply = link("신청 확인하기", r.official); apply.className = "alt line link"; d.append(apply);
    if (r.deadline) { const a = el("a", "달력 알림", "alt line link"); a.href = `race/${r.id}/deadline.ics`; d.append(a); }
    li.append(n, el("p", `${status(r)} · 제한 ${r.limit ? hm(r.limit) : `못 찾아 ${hm(GOAL_MIN)}으로 계산`}`, r.left === null || r.left <= 14 ? "hot" : ""), ...(me ? [el("p", `${TIRED}% 느려짐 가정: ${km < 0 ? "제한시간 초과" : `${km >= 10 ? "10" : down(km).toFixed(1)}km까지 걷기`}`)] : []), el("p", r.note, "d"), d); return li;
  }));
  $("src").replaceChildren("속도에 따른 시간 계산만 보여 줍니다. 훈련·건강 조언이나 완주 보장이 아닙니다. 출처: ", link("GenRank.com", data.questionUrl), `, “${data.question}” 답변 ${data.total}개, ${day(data.weeks[0])} 주부터 ${day(data.weeks[1])} 주까지. 접수 상태는 ${day(data.checked)}에 확인했고 바뀔 수 있습니다.`);
  $("mirror").append($("c")); $("run").hidden = true; $("end").hidden = false; showWalk(list); showAi(list); scrollTo(0, 0); $("title").focus({ preventScroll: true });
}

let shareText = "";

$("go").onclick = () => start("run");
$("goOut").onclick = () => start("out");
$("goTap").onclick = () => start("tap");
$("goShow").onclick = () => { s = pick(); line(); $("intro").hidden = $("board").hidden = true; finish(true); };
$("exRun").onclick = $("again").onclick = () => start(ex || !mode ? "run" : mode);
$("stop").onclick = () => finish();
// 러닝머신에 뜬 속도처럼 이미 아는 속도를 넣는다. 결과에서는 잰 속도를 고치는 데 쓴다
const typeAt = b => { const box = $("typeBox"), open = box.hidden || box.previousElementSibling !== b; b.after(box); box.hidden = !open; const v = me && !ex ? me : store.speed ?? EXAMPLE; $("typeW").value = v.w.toFixed(1); $("typeR").value = v.r.toFixed(1); $("typeGo").textContent = $("end").hidden ? "내 답 보기" : "이 속도로 다시 계산하기"; $("typeSay").textContent = me?.cm ? `30초 측정은 한 걸음 길이 추정입니다(걷기 ${me.cm[0]}cm, 뛰기 ${me.cm[1]}cm 기준).` : ""; if (open) box.scrollIntoView({ block: "nearest" }); };
$("goType").onclick = () => { me = null; typeAt($("goType").parentNode); };
$("fix").onclick = () => typeAt($("fix"));
$("exType").onclick = () => typeAt($("exGo"));
$("typeBox").onsubmit = e => {
  e.preventDefault(); const w = +$("typeW").value, r = +$("typeR").value;
  if (!(w >= 2 && w <= 8 && r >= 4 && r <= 20 && r > w)) { $("typeSay").textContent = "걷기는 2~8, 뛰기는 4~20 사이로 넣고, 뛰기를 더 빠르게 적어 주세요."; return; }
  store.speed = { w, r }; if ($("end").hidden) { s = pick(); line(); } $("intro").hidden = $("board").hidden = true; finish({ w, r, how: "typed" });
};
$("copyAsk").onclick = async () => { try { await navigator.clipboard.writeText($("ask").textContent); $("copyAsk").textContent = "복사했습니다"; } catch { $("copyAsk").textContent = "글을 길게 눌러 복사하세요"; } };
$("mute").onclick = () => { store.mute = !store.mute; save(); mute(); };
$("tap").addEventListener("pointerdown", () => step(performance.now()));
addEventListener("keydown", e => {
  if (view !== "run" || mode !== "tap" || e.repeat || !["Space", "Enter"].includes(e.code) || ["stop", "mute"].includes(document.activeElement.id)) return;
  e.preventDefault(); step(performance.now());
});
road.ready = () => { if (view === "intro" && calm) paint({ cut: 3.3 }); };
addEventListener("resize", () => { road.resize(); road.ready(); if (view === "end" && way && shown.length) { way.resize(); route(); } });
document.addEventListener("visibilitychange", () => { if (view === "run" && document.hidden) finish(); });
requestAnimationFrame(t => { last = t; frame(t); });

$("share").onclick = async () => {
  const url = new URL("./", location.href).href, text = shareText;
  try {
    const blob = await new Promise(ok => $("card").toBlob(ok, "image/png")), files = [new File([blob], "marathon-chase.png", { type: "image/png" })];
    if (navigator.canShare?.({ files })) await navigator.share({ files, title: data.name, text: `${text}\n${url}` });
    else if (navigator.share) await navigator.share({ title: data.name, text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); $("share").textContent = "복사했습니다"; }
  } catch (e) { if (e.name !== "AbortError") $("share").textContent = "보내지 못했습니다. 주소를 직접 복사하세요"; }
};
$("toBoard").onclick = e => { e.preventDefault(); intro(); view = "intro"; $("end").hidden = true; $("intro").hidden = $("board").hidden = false; road.resize(); if (calm) road.ready(); $("board").scrollIntoView(); };
