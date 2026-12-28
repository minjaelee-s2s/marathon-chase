import { GOAL_MIN, RUN, StepDetector, WALK, cadence, down, gpsKmh, kmhOf, limitOf, mostWalk, needKmh, needRun, needSpm, setup, slower, SLOW, tick } from "./game.js";
import { Crowd, LAST } from "./crowd.js";
import { Lanes, hm } from "./walk.js";
import { DISPLAY, Scene, drawCard, status } from "./scene.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const day = iso => { const [, m, d] = iso.split("-").map(Number); return `${m}월 ${d}일`; };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

const scene = new Scene($("c"));
const field = () => { scene.g.fillStyle = "#0b7a48"; scene.g.fillRect(0, 0, scene.W, scene.H); };
field(); // 받는 동안의 바탕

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

// 이 기기에만 남기는 기록: 고른 AI, 걸음 길이, 잡은 대회
const store = { ai: "all", cm: 70, caught: [] };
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

document.fonts?.load(`20px ${DISPLAY}`, data.races.map(r => r.name + r.short.join("")).join("") + "일전0123456789시간분약곳을잡았어요모두놓쳤접수마감추격전내완주페이지중홈는개뿐인용한쪽이출발합니다으로간건걸어도돼까지km못미침남기고딱맞춰30초걷").catch(() => {}); // 못 받으면 기본 글꼴로 그린다
let view = "intro", s = pick();
let steps = [], detector, mode, last = 0, clock = 0, began = 0, pace = 0, sayUntil = 0, sensorSeen, lock, me = null;
let phase, sums, gps, watcher, waiting = false; // 걷기·뛰기 구간, 구간별 걸음, 위치 기록
const crowd = data.cites ? new Crowd(data.cites) : null;

// 고른 AI에 맞춰 첫 화면을 바꾼다
function intro() {
  s = pick();
  const g = group();
  const n = s.open.length;
  const go = !n ? "지금 접수 중인 대회는 없습니다." : s.borrowed ? `이 AI가 댄 대회 중 지금 신청되는 곳은 없어, 다른 AI가 댄 ${n}곳으로 뜁니다.` : `지금 신청되는 ${n}곳으로 뜁니다.`;
  $("aiLine").textContent = `${g ? g.label : "AI"} 답변 ${g ? g.total : data.total}개 중 ${(g ? g.late : data.late) || "접수일이 지난 대회를 댄 답은 없습니다"}${(g ? g.late : data.late) ? "개가 접수일이 지난 대회를 댔습니다" : ""}. ${go}`;
  $("go").disabled = $("goTap").disabled = $("goOut").disabled = !n; $("who").hidden = false;
  const old = Math.floor((Date.now() - Date.parse(data.weeks[1] + "T00:00:00+09:00")) / 864e5) >= 14;
  notice(!n ? "다음 접수를 기다리는 대회를 아래 목록에서 보세요."
    : !data.update.ok || old ? `새 측정 주를 받지 못해 ${day(data.weeks[1])} 주 자료를 보여 줍니다. 접수 상태는 공식 페이지에서 확인하세요.` : "");
  // 다시 온 사람: 지난번 잡은 대회의 남은 날짜를 먼저 보여 준다
  const all = setup(data.races, Date.now()), mine = store.caught.map(id => all.open.find(r => r.id === id) ?? all.gone.find(r => r.id === id)).filter(Boolean);
  $("saved").hidden = !mine.length;
  $("saved").replaceChildren(el("strong", "지난번에 잡은 대회"), ...mine.map(r => {
    const row = link("", r.official), over = r.daysAgo !== undefined;
    row.append(el("span", r.name), el("b", over ? "접수일 지남" : status(r), over ? "over" : "")); return row;
  }));
  document.body.classList.toggle("back", !!mine.length);
}
$("ai").append(...[{ id: "all", label: "전체" }, ...data.groups].map(g => {
  const l = el("label"), i = el("input"); i.type = "radio"; i.name = "ai"; i.value = g.id; i.checked = g.id === store.ai;
  i.onchange = () => { store.ai = g.id; save(); intro(); }; l.append(i, el("span", g.label)); return l;
}));

// 실내에서는 걸음 박자에 이 길이를 곱해 속도를 추정한다
let cm = [65, 70, 75, 80].includes(store.cm) ? store.cm : 70, need;
function choose(v) { cm = v; need = needSpm(cm); $("stepOpen").textContent = `걸음 길이 ${cm}cm`; }
$("seg").append(...[65, 70, 75, 80].map(v => {
  const l = el("label"), i = el("input"); i.type = "radio"; i.name = "step"; i.value = v; i.checked = v === cm;
  i.onchange = () => { choose(v); store.cm = v; save(); }; l.append(i, el("span", `${v}cm`)); return l;
}));
choose(cm);
intro();
$("stepOpen").onclick = () => { const b = $("stepBox"); b.hidden = !b.hidden; $("stepOpen").setAttribute("aria-expanded", String(!b.hidden)); };

function step(now) { steps.push(now); if (steps.length > 40) steps.shift(); }
addEventListener("devicemotion", e => {
  const a = e.accelerationIncludingGravity;
  if (view !== "run" || !a || a.x === null) return;
  sensorSeen = true;
  const now = performance.now();
  if (detector.push(Math.hypot(a.x, a.y, a.z), now)) step(now);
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
  phase = p; steps = []; detector = new StepDetector(); if (p === "walk") detector.floor = 1; // 걸을 때는 흔들림이 작다
  $("target").textContent = p === "walk" ? "km/h로 걷는 중" : `km/h, ${Math.min(...s.open.map(needKmh)).toFixed(1)}부터 잡힘`;
  $("unit").textContent = p === "walk" ? "초 걷기" : "초 뛰기";
  if (p === "run" && mode !== "tap") tell("이제 뛰세요");
}

async function start(want) {
  mode = want;
  if (want !== "tap") {
    try {
      const ask = window.DeviceMotionEvent?.requestPermission;
      if (!window.DeviceMotionEvent || (ask && await ask.call(DeviceMotionEvent) !== "granted")) mode = want === "out" ? "out" : "tap";
    } catch { mode = want === "out" ? "out" : "tap"; }
  }
  s = pick(); sensorSeen = false; pace = 0; me = null; gps = []; sums = { walk: [0, 0], run: [0, 0] };
  $("slots").replaceChildren(...s.open.map(r => { const li = el("li"); li.append(r.short[0], el("br"), r.short[1]); li.id = "slot-" + r.id; return li; }));
  $("intro").hidden = $("end").hidden = $("board").hidden = true; document.body.classList.add("play"); beatOff();
  $("slots").style.gridTemplateColumns = `repeat(${s.open.length},1fr)`; $("run").hidden = $("c").hidden = false; $("tap").hidden = mode !== "tap";
  scrollTo(0, 0); scene.resize();
  view = "run"; began = clock; enter(mode === "tap" ? "run" : "walk");
  navigator.wakeLock?.request("screen").then(l => { lock = l; }, () => {});
  if (mode === "out") {
    waiting = true; say("위치를 잡는 중입니다", 1e9);
    const ok = await locate(); waiting = false;
    if (view !== "run") return;
    if (!ok) { mode = "run"; say("위치를 못 잡아 걸음으로 잽니다", 2500); } else tell("걸으세요");
    began = clock; s.time = 0; gps = [];
  } else say(mode !== want ? "버튼으로 합니다" : mode === "tap" ? "출발!" : "먼저 걸으세요", 2200);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(1, (now - last) / 1000); last = now; clock += dt;
  if (view === "end") return demo(now, dt);
  if (view === "intro") {
    // 좁은 화면에서는 글과 버튼 사이 빈자리에서, 넓은 화면에서는 왼쪽 면 아래에서 출발한다
    if (scrollY > innerHeight) return;
    field(); if (!crowd) return;
    const wide = innerWidth >= 900, top = $($("saved").hidden ? "lead" : "saved").getBoundingClientRect().bottom + scrollY + (wide ? 40 : 10), bottom = wide ? scene.H : document.querySelector(".foot").getBoundingClientRect().top + scrollY;
    if (bottom - top > 60) crowd.draw(scene.g, wide ? 44 : 0, top, scene.W - (wide ? 88 : 0), bottom - top - (wide ? 40 : 0), calm ? LAST : Math.min(LAST, clock));
    return;
  }
  if (!waiting) {
    if (mode === "run" && !sensorSeen && s.time > 2) { mode = "tap"; s = { ...pick() }; $("tap").hidden = false; enter("run"); say("버튼으로 합니다"); }
    const spm = cadence(steps, now), here = gps[gps.length - 1], fresh = mode === "out" && here?.v !== null && here && s.time - here.t < 4;
    const kmh = fresh ? here.v * 3.6 : kmhOf(Math.round(spm), cm), into = phase === "walk" || mode === "tap" ? s.time : s.time - WALK;
    pace += (kmh - pace) * Math.min(1, dt * 4);
    if (spm && into > 3) { sums[phase][0] += spm * dt; sums[phase][1] += dt; }
    for (const r of tick(s, Math.abs(pace - kmh) < .05 ? kmh : pace, dt, phase === "run")) {
      r.at = clock; say(`${r.name} 잡았다!`); navigator.vibrate?.(120);
      $("slot-" + r.id).classList.add("on");
    }
    const all = s.open.every(r => r.caught), end = phase === "walk" ? WALK : mode === "tap" ? RUN : WALK + RUN;
    if (now > sayUntil) {
      const tap = mode === "tap", k = Math.max(0, ...s.open.filter(r => !r.caught).map(r => kmh / needKmh(r)));
      const hint = phase === "walk" ? (kmh > 7.5 ? "아직 뛰지 말고 걸으세요" : kmh ? "평소처럼 걸으세요" : mode === "out" ? "걸으세요" : "제자리에서 걸으세요")
        : all ? "다 잡았어요. 조금만 더" : k >= 1 ? "" : kmh ? (tap ? "더 빨리 눌러야 잡혀요" : "이 속도로는 멀어져요") : tap ? "버튼을 계속 누르세요" : mode === "out" ? "뛰세요" : "제자리에서 뛰세요";
      if ($("say").textContent !== hint) $("say").textContent = hint;
    }
    $("left").textContent = Math.max(0, Math.ceil(end - s.time));
    $("speed").textContent = kmh.toFixed(1);
    if (phase === "walk" && s.time >= WALK) enter("run");
    else if (s.time >= end || (mode === "tap" && s.open.every(r => r.caught && clock - r.at > 1.1))) return finish();
  }
  scene.draw({
    time: clock * (phase === "walk" ? .55 : 1), dist: s.distance, gone: s.gone,
    // 이미 떠난 대회는 처음 8초만 보여 주고 올려서, 잡을 주자가 먼저 보이게 한다
    sign: clock - began < 8 ? 1 - (1 - Math.min(1, (clock - began) / 0.6)) ** 3 : Math.max(0, 1 - (clock - began - 8) / 0.5),
    bob: calm ? 0 : -Math.abs(Math.sin(s.distance * 1.3)) * 5 * Math.min(1, pace / 6),
    runners: s.open.map((race, i) => ({ race, i, gap: race.caught ? -(clock - race.at) * 9 : race.gap, passed: race.caught })).filter(r => r.gap > -6.8),
  });
}

// 두 구간을 다 쟀을 때만 속도를 돌려준다. 위치가 고르지 않으면 걸음으로 추정한다
function measure() {
  if (mode === "tap" || s.time < WALK + RUN - .1) return null;
  const w = gpsKmh(gps, 6, WALK), r = gpsKmh(gps, WALK + 6, WALK + RUN);
  if (w && r) return { w, r, how: "gps" };
  if (sums.walk[1] < 8 || sums.run[1] < 8) return null;
  return { w: kmhOf(sums.walk[0] / sums.walk[1], cm), r: kmhOf(sums.run[0] / sums.run[1], cm), how: "step" };
}
const EXAMPLE = { w: 5, r: 8 };
const TIRED = 10; // 제목과 배번 그림에서 "지치지 않으면"과 견줄 때 쓰는 %. 예측이 아니라 비교하는 값이다
const short = km => km < 0 ? "늦음" : km >= 10 ? "전부" : `${down(km).toFixed(1)}km`;
const kmOf = (r, who, pct) => mostWalk(limitOf(r), slower(who, pct).w, slower(who, pct).r);
// 느려질 때부터 지치지 않을 때까지의 범위
function span(r, who) {
  const a = kmOf(r, who, TIRED), b = kmOf(r, who, 0);
  return b < 0 ? "다 뛰어도 늦음" : a >= 10 ? "다 걸어도 완주" : a < 0 ? `최대 ${short(b)}` : b >= 10 ? `${short(a)}~전부` : down(a) === down(b) ? short(b) : `${down(a).toFixed(1)}~${short(b)}`;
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
  $("walkTitle").textContent = me ? "10km를 뛰면 얼마나 느려질까요?" : "휴대폰으로 재면 내 답이 나옵니다";
  $("walkText").textContent = `${me ? "" : `시속 ${who.w}km로 걷고 ${who.r}km로 뛰는 사람의 예시입니다. `}30초는 지치기 전이라 10km 평균보다 빠르기 쉽습니다. 얼마나 느려질지는 사람마다 달라 네 가지를 모두 계산했습니다. 하나를 고르고 걷는 거리를 끌어 보세요.`;
  const cols = `minmax(0,1.25fr) repeat(${list.length},minmax(0,1fr))`, head = el("legend"), top = el("div", null, "th"); head.textContent = "10km 평균 속도마다 걸어도 되는 거리";
  top.style.gridTemplateColumns = cols; top.setAttribute("aria-hidden", "true"); top.append(el("span", "30초 때보다"), ...list.map(r => el("span", r.short[0])));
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
  const q = data.walk?.quote, rows = list.filter(r => r.limit); $("aiBox").hidden = !rows.length; if (!rows.length) return;
  $("aiTitle").textContent = q ? "AI가 말한 “조금”은 몇 km일까" : "AI가 말하지 않은 숫자";
  $("aiSaid").hidden = !q; if (q) { const f = el("footer"); f.append(link(`${q.who}, ${day(q.week)} 주 답변`, data.questionUrl)); $("aiSaid").replaceChildren(el("p", `“${q.text}”`), f); }
  $("aiMe").textContent = me ? "내 답" : "예시";
  $("aiRows").replaceChildren(...rows.map(r => {
    const tr = el("tr"), th = el("th"), td = el("td"), a = el("a", r.short[0]); th.scope = "row"; a.href = `race/${r.id}/`; a.setAttribute("aria-label", `${r.name} 기록`); th.append(a); td.append(link(hm(r.limit), r.limitUrl));
    tr.append(th, td, el("td", `${r.named}개 중 ${r.told}개`), el("td", span(r, me ?? EXAMPLE).replace("다 걸어도 완주", "전부").replace("다 뛰어도 ", ""))); return tr;
  }));
  $("aiSrc").replaceChildren(`가운데 칸은 GenRank로 받은 AI 답변 ${data.everything}개에서 이름이 나온 답 중 제한시간을 말한 답입니다. 걸어도 된다고 한 답은 초보용 대회를 물은 ${data.total}개 중 ${data.walk.yes}개이고, ${data.walk.km ? `몇 km까지인지 말한 답은 ${data.walk.km}개` : "몇 km까지인지 말한 답은 없"}습니다. `.replace(/개습니다/, "개입니다"), Object.assign(el("a", "답변 기록 보기"), { href: "limit/" }));
}

function finish() {
  me = measure(); view = "end"; waiting = false; if (watcher !== undefined) { navigator.geolocation.clearWatch(watcher); watcher = undefined; }
  document.body.classList.remove("play"); lock?.release().catch(() => {}); lock = null;
  const got = s.open.filter(r => r.caught), miss = s.open.filter(r => !r.caught), names = got.map(r => r.name);
  const known = s.open.filter(r => r.limit).sort((a, b) => a.limit - b.limit), list = (known.length > 1 ? known : [...known, ...s.open.filter(r => !r.limit)]).slice(0, 3);
  const km = me ? list.map(r => mostWalk(limitOf(r), me.w, me.r)) : [], lead = km.findIndex(x => x >= 0), top = list[lead];
  const tried = mode !== "tap" && !me;
  if (me && list.length) {
    const pair = (label, km) => { const d = el("span", label); d.append(el("b", short(km))); return d; }, last = list[list.length - 1];
    if (lead < 0) $("title").textContent = "아직은 다 뛰어도 늦어요"; else $("title").replaceChildren(el("span", `${top.name}, 걸어도 되는 거리`), " ", pair("지치지 않으면", km[lead]), " ", pair(`${TIRED}% 느려지면`, kmOf(top, me, TIRED)));
    $("sum").textContent = lead < 0 ? `제한시간이 가장 긴 ${last.name}도 시속 ${needKmh(last).toFixed(1)}km가 필요합니다.` : `제한시간 ${hm(limitOf(top))} 안에 들어오려면 10km 중 이만큼까지 걸어도 됩니다.`;
    $("mypace").replaceChildren(el("b", `걷기 ${me.w.toFixed(1)} · 뛰기 ${me.r.toFixed(1)}km/h`), me.how === "gps" ? "위치로 30초씩 잰 속도라 오차가 있습니다." : `30초씩 잰 걸음 박자에 한 걸음 ${cm}cm를 곱한 추정입니다.`);
  } else {
    $("title").textContent = tried ? "아직 답이 없어요" : got.length ? `${got.length}곳을 잡았어요` : "모두 놓쳤어요";
    $("sum").textContent = tried ? `${WALK}초 걷고 ${RUN}초 뛰어야 내 속도와 걸어도 되는 거리가 나옵니다.` : got.length ? "마감 전에 공식 페이지에서 신청 상태를 확인하세요." : "제한시간에 맞는 속도로 눌러야 잡힙니다. 아래 대회는 아직 접수 중입니다.";
  }
  $("title").classList.toggle("pair", !!me && lead >= 0);
  $("mypace").hidden = !me || !list.length;
  const card = me && lead >= 0 ? { head: `${top.name}, 내가 걸어도 되는 거리`, big: span(top, me).replace("다 걸어도 완주", "10km 전부"), note: `${TIRED}% 느려질 때부터 지치지 않을 때까지. 제한시간 ${hm(limitOf(top))}`, lines: list.map((r, i) => i === lead ? "" : `${r.name} ${span(r, me)}`).filter(Boolean) }
    : { head: "마감 전에 잡은 10km 대회", big: `${got.length}곳`, note: got.length ? "지금 신청되는 대회" : "다음엔 꼭 잡을게요", lines: names };
  drawCard($("card"), { ...card, cites: data.cites });
  $("card").setAttribute("aria-label", `내 배번 그림: ${card.head} ${card.big}. ${card.lines.join(", ")}`);
  shareText = [me && lead >= 0 ? `첫 10km, 나는 ${list.map((r, i) => `${r.name} ${span(r, me)}`).join(", ")} 걸어도 완주. 당신은 몇 km까지 걸어도 될까요?` : got.length ? `10km 대회 ${got.length}곳을 마감 전에 잡았어요: ${names.join(", ")}.` : "첫 10km, 몇 km까지 걸어도 될까요?",
    data.walk?.yes && !data.walk.km ? `AI 답변 ${data.total}개 중 ${data.walk.yes}개가 걸어도 된다고 했지만, 몇 km까지인지는 말하지 않았어요.` : ""].filter(Boolean).join("\n");
  const g = group();
  $("aiNote").textContent = g ? (s.borrowed ? `${g.label} 답변 ${g.total}개에는 지금 신청되는 대회가 없어 다른 AI가 댄 대회로 뛰었습니다.` : `${g.label} 답변 ${g.total}개에 나온 대회로 뛰었습니다.`) : `모든 AI 답변 ${data.total}개에 나온 대회로 뛰었습니다.`;
  store.caught = [...new Set([...got.map(r => r.id), ...store.caught])].slice(0, 6); save();
  $("signBox").hidden = !s.gone.length;
  const more = r => { const a = el("a", "대회 기록 보기"); a.href = `race/${r.id}/`; return a; };
  $("got").replaceChildren(...[...got].sort((a, b) => (a.left ?? 0) - (b.left ?? 0)).map(r => {
    const li = el("li", null, r.left === null || r.left <= 14 ? "hot" : ""), d = el("p", null, "links"), left = el("p", null, "day");
    left.append(...(r.left === null ? [el("b", "추가"), "접수 중"] : r.left <= 1 ? [el("b", "곧"), "마감"] : [el("b", `${r.left}일`), "남음"]));
    const apply = link("신청 확인하기", r.official); apply.className = "apply"; d.append(apply);
    if (r.deadline) { const a = el("a", "마감 알림 넣기"); a.href = `race/${r.id}/deadline.ics`; d.append(a); }
    d.append(more(r)); li.append(left, el("p", r.name, "n"), el("p", `${day(r.date)} 대회. ${me ? answer(r, me) : `제한시간 ${r.limit ? hm(r.limit) : "못 찾음"}.`} ${r.note} ${r.deadline ? r.said : ""}`, "d"), d); return li;
  }));
  $("missBox").hidden = !miss.length;
  $("miss").replaceChildren(...miss.map(r => {
    const li = el("li"), p = el("p", null, "links"); p.append(link("공식 페이지", r.official), more(r)); li.append(el("b", r.name), `${status(r)}. ${me ? answer(r, me) : `제한시간 ${r.limit ? hm(r.limit) : "못 찾음"}.`} ${r.note}`, p); return li;
  }));
  $("gone").replaceChildren(...[...s.gone].sort((a, b) => !!b.quote - !!a.quote || b.answers - a.answers).map(r => {
    const li = el("li"), t = el("div", null, "t"); t.append(el("b", r.name), el("b", `${r.daysAgo}일 전`)); li.append(t);
    if (r.quote && (!g || g.id === "gpt")) {
      const dl = el("dl", null, "versus");
      dl.append(el("dt", day(r.closed)), el("dd", "공식 홈페이지, 모집 마감"), el("dt", `${day(r.quote.week)} 주`), el("dd", `${r.quote.who}, “${r.quote.text}”`)); li.append(dl);
    } else li.append(el("p", `${r.note} ${r.late ? `그 뒤에도 ${g ? g.label : "AI"} 답변 ${r.late}개에 이름이 나왔습니다.` : `${g ? g.label : "AI"} 답변 ${g ? g.total : data.total}개 중 ${r.answers}개에 나왔습니다.`}`));
    if (r.over > 0 && data.plan) li.append(el("p", `AI 말대로 대회 ${data.plan.max}개월 전에 신청하러 가면 정규 접수가 끝난 지 ${r.over}일 뒤입니다.`));
    const p = el("p", null, "links"); p.append(link("공식 페이지", r.official), link("GenRank 원문", r.genrank), more(r)); li.append(p); return li;
  }));
  $("beatText").textContent = `10km를 ${hm(GOAL_MIN)}에 뛰는 1분 ${need}번 소리입니다. 한 걸음 ${cm}cm로 계산했습니다. 밖에서 뛸 때 발을 맞춰 보세요.`;
  $("src").replaceChildren("출처: ", link("GenRank.com", data.questionUrl), `, “${data.question}” 답변 ${data.total}개, ${day(data.weeks[0])} 주부터 ${day(data.weeks[1])} 주까지. 접수 상태는 ${day(data.checked)}에 확인했고 바뀔 수 있습니다. 제한시간은 공식 홈페이지에서 확인했고, 찾지 못한 대회는 확인한 곳 중 가장 짧은 ${hm(GOAL_MIN)}으로 계산했습니다. 걸어도 되는 거리는 완주를 보장하지 않습니다.`);
  $("run").hidden = $("c").hidden = true; $("end").hidden = false; showWalk(list); showAi(list); scrollTo(0, 0); $("title").focus({ preventScroll: true });
}

let shareText = "";

$("go").onclick = () => start("run");
$("goOut").onclick = () => start("out");
$("goTap").onclick = () => start("tap");
$("again").onclick = () => start(mode);
$("stop").onclick = finish;
$("tap").addEventListener("pointerdown", () => step(performance.now()));
addEventListener("keydown", e => {
  if (view !== "run" || mode !== "tap" || e.repeat || !["Space", "Enter"].includes(e.code) || document.activeElement === $("stop")) return;
  e.preventDefault(); step(performance.now());
});
addEventListener("resize", () => { scene.resize(); if (view === "end" && lanes) { lanes.sc.resize(); lanes.draw(walk, 0, 0); idle = false; } });
document.addEventListener("visibilitychange", () => { if (view === "run" && document.hidden) finish(); });
requestAnimationFrame(t => { last = t; frame(t); });

// 완주 박자 소리
let audio, beatTimer, nextBeat = 0;
function beatOff() { clearInterval(beatTimer); beatTimer = 0; $("beat").textContent = "박자 소리 켜기"; $("beat").setAttribute("aria-pressed", "false"); }
$("beat").onclick = async () => {
  if (beatTimer) return beatOff();
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctx) { $("beatText").textContent = "이 브라우저에서는 소리를 낼 수 없습니다. 다른 브라우저로 열어 주세요."; return; }
  audio ??= new Ctx(); await audio.resume(); nextBeat = audio.currentTime + 0.1;
  beatTimer = setInterval(() => {
    while (nextBeat < audio.currentTime + 0.5) {
      const o = audio.createOscillator(), g = audio.createGain(); o.frequency.value = 880; o.connect(g).connect(audio.destination);
      g.gain.setValueAtTime(0.4, nextBeat); g.gain.exponentialRampToValueAtTime(0.001, nextBeat + 0.06); o.start(nextBeat); o.stop(nextBeat + 0.07); nextBeat += 60 / need;
    }
  }, 100);
  $("beat").textContent = "박자 소리 끄기"; $("beat").setAttribute("aria-pressed", "true");
};
$("share").onclick = async () => {
  const url = new URL("./", location.href).href, text = shareText;
  try {
    const blob = await new Promise(ok => $("card").toBlob(ok, "image/png")), files = [new File([blob], "marathon-chase.png", { type: "image/png" })];
    if (navigator.canShare?.({ files })) await navigator.share({ files, title: "접수 마감 추격전", text: `${text}\n${url}` });
    else if (navigator.share) await navigator.share({ title: "접수 마감 추격전", text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); $("share").textContent = "복사했습니다"; }
  } catch (e) { if (e.name !== "AbortError") $("share").textContent = "보내지 못했습니다. 주소를 직접 복사하세요"; }
};
$("toBoard").onclick = e => { e.preventDefault(); beatOff(); intro(); view = "intro"; $("end").hidden = true; $("intro").hidden = $("c").hidden = $("board").hidden = false; scene.resize(); $("board").scrollIntoView(); };
