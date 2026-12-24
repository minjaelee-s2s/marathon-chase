import data from "./races.js";
import { GOAL_MIN, LENGTH, STEP_M, StepDetector, cadence, finishMin, needSpm, setup, speedOf, tick } from "./game.js";
import { DISPLAY, Scene, status } from "./scene.js";

const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
const link = (text, href) => { const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a; };
const day = iso => { const [, m, d] = iso.split("-").map(Number); return `${m}월 ${d}일`; };
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;

const scene = new Scene($("c"));
document.fonts?.load(`20px ${DISPLAY}`, data.races.map(r => r.name + r.short.join("")).join("") + "일전0123456789").catch(() => {}); // 못 받으면 기본 글꼴로 그린다
let view = "intro", s = setup(data.races, Date.now());
let steps = [], detector, mode, last = 0, clock = 0, began = 0, pace = 0, sayUntil = 0, sensorSeen, lock;

$("lead").querySelector("a").nextSibling.textContent = s.open.length ? ` 중 ${s.open.length}곳만 접수 중입니다. 완주할 페이스로 뛰어 마감 전에 잡으세요.` : " 가운데 지금 접수 중인 곳이 없습니다.";
$("go").disabled = $("goTap").disabled = !s.open.length;

// 걸음 길이를 고르면 완주에 필요한 박자가 정해진다
let cm = 70, need, beat = 0, beatTime = 0;
const hm = min => { const m = Math.round(min); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`; };
function choose(v) {
  cm = v; need = needSpm(cm);
  $("need").textContent = `10km를 ${hm(GOAL_MIN)}에 뛰려면 1분에 ${need}걸음`;
  $("target").textContent = `목표 ${need}걸음/분`;
}
$("seg").append(...[65, 70, 75, 80].map(v => {
  const l = el("label"), i = el("input"); i.type = "radio"; i.name = "step"; i.value = v; i.checked = v === cm;
  i.onchange = () => choose(v); l.append(i, el("span", `${v}cm`)); return l;
}));
choose(cm);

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
  s = setup(data.races, Date.now()); steps = []; detector = new StepDetector(); sensorSeen = false; pace = beat = beatTime = 0;
  $("slots").replaceChildren(...s.open.map(r => { const li = el("li"); li.append(r.short[0], el("br"), r.short[1]); li.id = "slot-" + r.id; li.setAttribute("aria-hidden", "true"); return li; }));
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
      const slot = $("slot-" + r.id); slot.classList.add("on"); slot.removeAttribute("aria-hidden");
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
  scene.draw({
    time: t, dist: idle ? t * 2.2 : s.distance, gone: s.gone,
    sign: idle ? 0 : 1 - (1 - Math.min(1, (clock - began) / 0.6)) ** 3,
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
const more = r => { const a = el("a", "대회 기록 보기"); a.href = `race/${r.id}/`; return a; };
  $("got").replaceChildren(...[...got].sort((a, b) => (a.left ?? 0) - (b.left ?? 0)).map(r => {
    const li = el("li", null, r.left === null || r.left <= 14 ? "hot" : ""), d = el("p", null, "links");
    if (r.deadline) { const a = el("a", "마감 알림 넣기"); a.href = `race/${r.id}/deadline.ics`; d.append(a); }
    d.append(more(r));
    const bar = link("", r.official); bar.className = "bar"; bar.append(el("span", status(r)), el("span", "신청 확인하기"));
    li.append(el("p", r.name, "n"), el("p", `${day(r.date)} 대회. ${r.note}`, "d"), d, bar); return li;
  }));
  $("missBox").hidden = !miss.length;
  $("miss").replaceChildren(...miss.map(r => {
    const li = el("li"), p = el("p", null, "links"); p.append(link("공식 페이지", r.official), more(r)); li.append(el("b", r.name), `${status(r)}. ${r.note}`, p); return li;
  }));
  $("gone").replaceChildren(...[...s.gone].sort((a, b) => !!b.quote - !!a.quote || b.answers - a.answers).map(r => {
    const li = el("li"), t = el("div", null, "t"); t.append(el("b", r.name), el("b", `${r.daysAgo}일 전`)); li.append(t);
    if (r.quote) {
      const dl = el("dl", null, "versus");
      dl.append(el("dt", day(r.closed)), el("dd", "공식 홈페이지, 모집 마감"), el("dt", `${day(r.quote.week)} 주`), el("dd", `${r.quote.who}, “${r.quote.text}”`)); li.append(dl);
    } else li.append(el("p", `${r.note} ${r.late ? `그 뒤에도 AI 답변 ${r.late}개에 이름이 나왔습니다.` : `AI 답변 ${data.total}개 중 ${r.answers}개에 나왔습니다.`}`));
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
  const text = got.length ? `마감 전에 잡은 10km 대회: ${got.join(", ")}` : "10km 대회를 모두 놓쳤어요. 대신 잡아 주세요.";
  try {
    if (navigator.share) await navigator.share({ title: "접수 마감 추격전", text, url });
    else { await navigator.clipboard.writeText(`${text}\n${url}`); $("share").textContent = "복사했습니다"; }
  } catch (e) { if (e.name !== "AbortError") $("share").textContent = "보내지 못했습니다. 주소를 직접 복사하세요"; }
};
$("toBoard").onclick = e => { e.preventDefault(); beatOff(); s = setup(data.races, Date.now()); view = "intro"; $("end").hidden = true; $("intro").hidden = $("c").hidden = $("board").hidden = false; scene.resize(); $("board").scrollIntoView(); };
