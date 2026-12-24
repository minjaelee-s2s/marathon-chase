import { GOAL_MIN, LENGTH, STEP_M, StepDetector, cadence, finishMin, needSpm, setup, speedOf, tick } from "./game.js";
import { DISPLAY, Scene, drawCard, status } from "./scene.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const day = iso => { const [, m, d] = iso.split("-").map(Number); return `${m}월 ${d}일`; };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

const scene = new Scene($("c"));
scene.draw({ time: 0, dist: 0, runners: [], gone: [], sign: 0, bob: 0 }); // 받는 동안에도 길은 보인다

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

document.fonts?.load(`20px ${DISPLAY}`, data.races.map(r => r.name + r.short.join("")).join("") + "일전0123456789시간분약곳을잡았어요모두놓쳤접수마감추격전내완주페이지중홈는개뿐인용한").catch(() => {}); // 못 받으면 기본 글꼴로 그린다
let view = "intro", s = pick();
let gapBox = null, steps = [], detector, mode, last = 0, clock = 0, began = 0, pace = 0, sayUntil = 0, sensorSeen, lock;

// 고른 AI에 맞춰 첫 화면을 바꾼다
function intro() {
  s = pick();
  const g = group(), a = el("a", g && !g.late ? `답변 ${g.total}개` : `답변 ${g ? g.total : data.total}개 중 ${g ? g.late : data.late}개`); a.href = "q/first-10k/";
  const n = s.open.length;
  const go = !n ? "지금 접수 중인 대회는 없습니다." : s.borrowed ? `이 AI가 댄 대회 중 지금 신청되는 곳은 없어, 다른 AI가 댄 ${n}곳을 뛰어서 잡습니다.` : `지금 신청되는 ${n}곳을 뛰어서 잡으세요.`;
  if (!g && data.cites) {
    a.textContent = `${data.cites.home}개`; a.href = "sources/";
    $("lead").replaceChildren(`AI가 인용한 페이지 ${data.cites.n}개 중 대회 홈페이지는 `, a, `뿐입니다. 답변 ${data.total}개 중 ${data.late}개에는 접수일이 지난 대회가 나왔습니다. ${go}`);
  } else if (g && data.plan && g.plan > g.late) {
    const p = data.plan; a.textContent = `답변 ${g.total}개 중 ${g.plan}개`; a.href = "when/";
    $("lead").replaceChildren(`첫 10km 대회를 ${g.label}에 물었더니 `, a, `가 접수는 대회 ${p.min}~${p.max}개월 전에 열린다고 했습니다. 그때 가면 확인한 ${p.all} 정규 접수가 끝났습니다. ${go}`);
  } else $("lead").replaceChildren(`첫 10km 대회를 ${g ? g.label : "AI"}에 물었더니 `, a, g && !g.late ? "에는 접수일이 지난 대회가 없었습니다. " : "에 접수일이 지난 대회가 나왔습니다. ", go);
  $("go").disabled = $("goTap").disabled = !n; $("who").hidden = false;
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

// 걸음 길이를 고르면 완주에 필요한 박자가 정해진다
let cm = [65, 70, 75, 80].includes(store.cm) ? store.cm : 70, need, beat = 0, beatTime = 0;
const hm = min => { const m = Math.round(min); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`; };
function choose(v) {
  cm = v; need = needSpm(cm);
  $("need").textContent = `10km를 ${hm(GOAL_MIN)}에 뛰려면 1분에 ${need}걸음`;
  $("target").textContent = `목표 ${need}걸음/분`;
}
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

async function start(want) {
  mode = want;
  if (want === "run") {
    try {
      const ask = window.DeviceMotionEvent?.requestPermission;
      if (!window.DeviceMotionEvent || (ask && await ask.call(DeviceMotionEvent) !== "granted")) mode = "tap";
    } catch { mode = "tap"; }
  }
  s = pick(); steps = []; detector = new StepDetector(); sensorSeen = false; pace = beat = beatTime = 0;
  $("slots").replaceChildren(...s.open.map(r => { const li = el("li"); li.append(r.short[0], el("br"), r.short[1]); li.id = "slot-" + r.id; return li; }));
  $("intro").hidden = $("end").hidden = $("board").hidden = true; document.body.classList.add("play"); beatOff();
  $("slots").style.gridTemplateColumns = `repeat(${s.open.length},1fr)`; $("run").hidden = $("c").hidden = false; $("tap").hidden = mode !== "tap";
  scrollTo(0, 0); scene.resize();
  view = "run"; began = clock;
  say(mode !== want ? "버튼으로 합니다" : "출발!");
  navigator.wakeLock?.request("screen").then(l => { lock = l; }, () => {});
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(1, (now - last) / 1000); last = now; clock += dt;
  if (view === "end" || (view === "intro" && scrollY > innerHeight)) return;
  if (view === "run") {
    if (mode === "run" && !sensorSeen && s.time > 2) { mode = "tap"; $("tap").hidden = false; say("버튼으로 합니다"); }
    const spm = cadence(steps, now);
    pace += (speedOf(spm, need) - pace) * Math.min(1, dt * 4);
    if (spm) { beat += spm * dt; beatTime += dt; }
    for (const r of tick(s, pace, dt)) {
      r.at = clock; say(`${r.name} 잡았다!`); navigator.vibrate?.(120);
      const slot = $("slot-" + r.id); slot.classList.add("on");
    }
    if (now > sayUntil) {
      const tap = mode === "tap";
      const hint = Math.round(spm) >= need ? "" : spm ? (tap ? "더 빨리 눌러야 잡혀요" : "완주 페이스보다 느려요") : tap ? "버튼을 계속 누르세요" : "제자리에서 뛰세요";
      if ($("say").textContent !== hint) $("say").textContent = hint;
    }
    $("left").textContent = Math.max(0, Math.ceil(LENGTH - s.time));
    $("spm").textContent = Math.round(spm);
    if (s.time >= LENGTH || s.open.every(r => r.caught && clock - r.at > 1.1)) return finish();
  }
  const t = calm && view === "intro" ? 0.4 : clock, idle = view === "intro";
  // 좁은 화면에서는 글과 버튼 사이 빈자리에 주자를 세우고, 출발하면 화면 전체로 넓힌다
  if (idle) gapBox = innerWidth < 900 ? [document.querySelector(".head").getBoundingClientRect().bottom + scrollY, document.querySelector(".foot").getBoundingClientRect().top + scrollY] : null;
  scene.draw({
    frame: gapBox, mix: idle ? 1 : Math.max(0, 1 - (clock - began) / (calm ? 0.01 : 0.7)),
    time: t, dist: idle ? t * 2.2 : s.distance, gone: s.gone,
    // 이미 떠난 대회는 처음 8초만 보여 주고 올려서, 잡을 주자가 먼저 보이게 한다
    sign: idle ? 0 : clock - began < 8 ? 1 - (1 - Math.min(1, (clock - began) / 0.6)) ** 3 : Math.max(0, 1 - (clock - began - 8) / 0.5),
    bob: idle || calm ? 0 : -Math.abs(Math.sin(s.distance / STEP_M * Math.PI)) * 5 * Math.min(1, pace),
    runners: s.open.map((race, i) => ({ race, i, gap: race.caught ? -(clock - race.at) * 9 : race.gap, passed: race.caught })).filter(r => r.gap > -6.8),
  });
}

function finish() {
  view = "end"; document.body.classList.remove("play"); lock?.release().catch(() => {}); lock = null;
  const got = s.open.filter(r => r.caught), miss = s.open.filter(r => !r.caught);
  $("title").textContent = got.length ? `${got.length}곳을 잡았어요` : "모두 놓쳤어요";
  $("sum").textContent = got.length ? "마감 전에 공식 페이지에서 신청 상태를 확인하세요." : `1분에 ${need}걸음 이상으로 뛰어야 잡힙니다. 아래 대회는 아직 접수 중입니다.`;
  const known = mode === "run" && beatTime >= 10, avg = Math.round(beat / beatTime);
  $("mypace").hidden = !known;
  if (known) $("mypace").replaceChildren(el("b", `10km 약 ${hm(finishMin(avg, cm))}`), `평균 1분에 ${avg}걸음, 한 걸음 ${cm}cm로 계산한 추정 페이스입니다. 목표는 ${hm(GOAL_MIN)}입니다.`);
  drawCard($("card"), { time: known ? hm(finishMin(avg, cm)) : null, got: got.map(r => r.name), cites: data.cites });
  $("card").setAttribute("aria-label", `내 배번 그림: ${known ? `10km ${hm(finishMin(avg, cm))}, ` : ""}${got.map(r => r.name).join(", ") || "잡은 대회 없음"}`);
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
    d.append(more(r)); li.append(left, el("p", r.name, "n"), el("p", `${day(r.date)} 대회. ${r.note} ${r.deadline ? r.said : ""}`, "d"), d); return li;
  }));
  $("missBox").hidden = !miss.length;
  $("miss").replaceChildren(...miss.map(r => {
    const li = el("li"), p = el("p", null, "links"); p.append(link("공식 페이지", r.official), more(r)); li.append(el("b", r.name), `${status(r)}. ${r.note}`, p); return li;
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
  $("beatText").textContent = `${hm(GOAL_MIN)} 목표에 맞는 1분 ${need}번 소리입니다. 밖에서 뛸 때 발을 맞춰 보세요.`;
  $("src").replaceChildren("출처: ", link("GenRank.com", data.questionUrl), `, “${data.question}” 답변 ${data.total}개, ${day(data.weeks[0])} 주부터 ${day(data.weeks[1])} 주까지. 접수 상태는 ${day(data.checked)}에 확인했고 바뀔 수 있습니다. 목표 ${hm(GOAL_MIN)}은 이 게임이 정한 시간이고, 제한시간은 대회마다 다릅니다. 페이스는 완주를 보장하지 않습니다.`);
  $("run").hidden = $("c").hidden = true; $("end").hidden = false; scrollTo(0, 0); $("title").focus({ preventScroll: true });
}

$("go").onclick = () => start("run");
$("goTap").onclick = () => start("tap");
$("again").onclick = () => start(mode);
$("stop").onclick = finish;
$("tap").addEventListener("pointerdown", () => step(performance.now()));
addEventListener("keydown", e => {
  if (view !== "run" || mode !== "tap" || e.repeat || !["Space", "Enter"].includes(e.code) || document.activeElement === $("stop")) return;
  e.preventDefault(); step(performance.now());
});
addEventListener("resize", () => scene.resize());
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
  const got = s.open.filter(r => r.caught).map(r => r.name), url = new URL("./", location.href).href;
  const ran = mode === "run" && beatTime >= 10 ? `10km를 ${hm(finishMin(Math.round(beat / beatTime), cm))}에 뛰는 박자로 ` : "", c = data.cites;
  const text = [got.length ? `${ran}10km 대회 ${got.length}곳을 마감 전에 잡았어요: ${got.join(", ")}.` : "10km 대회를 모두 놓쳤어요. 대신 잡아 주세요.",
    c ? `AI가 인용한 페이지 ${c.n}개 중 대회 홈페이지는 ${c.home}개뿐이었어요.` : ""].filter(Boolean).join("\n");
  try {
    const blob = await new Promise(ok => $("card").toBlob(ok, "image/png")), files = [new File([blob], "marathon-chase.png", { type: "image/png" })];
    if (navigator.canShare?.({ files })) await navigator.share({ files, title: "접수 마감 추격전", text: `${text}\n${url}` });
    else if (navigator.share) await navigator.share({ title: "접수 마감 추격전", text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); $("share").textContent = "복사했습니다"; }
  } catch (e) { if (e.name !== "AbortError") $("share").textContent = "보내지 못했습니다. 주소를 직접 복사하세요"; }
};
$("toBoard").onclick = e => { e.preventDefault(); beatOff(); intro(); view = "intro"; $("end").hidden = true; $("intro").hidden = $("c").hidden = $("board").hidden = false; scene.resize(); $("board").scrollIntoView(); };
