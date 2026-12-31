import test from "node:test";
import assert from "node:assert/strict";
import { StepDetector, cadence, chase, fleet, setup, tick } from "../docs/game.js";

// 60Hz 신호: 중력 + 걸음 충격 + 두 배 주파수 흔들림 + 잡음
function count(spm, amp, sec = 30, hz = 60) {
  const d = new StepDetector(); let n = 0, seed = 1;
  const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5;
  for (let i = 0; i < sec * hz; i++) {
    const t = i / hz, w = 2 * Math.PI * spm / 60;
    if (d.push(9.81 + amp * (Math.sin(w * t) + 0.3 * Math.sin(2 * w * t + 1)) + rnd() * 0.6, t * 1000)) n++;
  }
  return n / sec * 60;
}
for (const [spm, amp] of [[110, 3], [150, 8], [170, 12], [185, 15]])
  test(`${spm}걸음/분을 10% 안에서 센다`, () => { const n = count(spm, amp); assert.ok(Math.abs(n - spm) < spm * 0.1, String(n)); });
test("30Hz 센서에서도 센다", () => { const n = count(165, 10, 30, 30); assert.ok(Math.abs(n - 165) < 17, String(n)); });
test("가만히 들고 있으면 0", () => assert.equal(count(0, 0), 0));

test("멈추면 박자가 0이 된다", () => {
  const t = Array.from({ length: 8 }, (_, i) => i * 400);
  assert.ok(Math.abs(cadence(t, 2800) - 150) < 1); assert.equal(cadence(t, 4200), 0);
});

const now = Date.parse("2026-12-24T12:00:00+09:00");
const races = [
  { name: "끝", state: "closed", closed: "2026-12-22", date: "2027-02-28" },
  { name: "급", state: "open", deadline: "2026-12-26T12:00:00+09:00", date: "2027-03-07" },
  { name: "여유", state: "open", deadline: "2027-02-20T12:00:00+09:00", date: "2027-03-14" },
  { name: "추가", state: "extra", deadline: null, date: "2027-04-11" }, { name: "미정", state: "notyet" }];
test("끝난 대회는 버스가 되지 않고, 제한시간이 짧은 대회부터 놓는다", () => {
  const s = setup([{ ...races[2], limit: 120 }, ...races], now); assert.deepEqual(s.open.map(r => r.name), ["급", "여유", "추가", "여유"]); assert.equal(s.gone.length, 1);
  assert.deepEqual(fleet([{ id: 1 }, { id: 2, limit: 90 }, { id: 3, limit: 100 }]).map(r => r.id), [2, 3]); assert.deepEqual(fleet([{ id: 1 }, { id: 2, limit: 90 }]).map(r => r.id), [2, 1]);
});
test("마감일이 지나면 스스로 떠난 대회가 된다", () => {
  const s = setup(races, Date.parse("2026-12-27T00:00:00+09:00")); assert.ok(s.gone.some(r => r.name === "급"));
});
test("서 있으면 모두 앞질러 간다", () => { const s = setup(races, now); for (let i = 0; i < 600; i++) tick(s, 0, 0.1); assert.ok(s.open.every(r => r.gap < 0)); });

const { LEAD, mostWalk, down, needKmh, limitOf, kmhOf, gpsKmh } = await import("../docs/game.js");
test("버스와의 거리는 두 속도의 차이를 실제 m로 센 값이고, 앞지르고 다시 앞지른 때를 알린다", () => {
  const s = setup([{ name: "가", state: "open", limit: 90, date: "2027-03-07" }], now), r = s.open[0], from = r.gap; let at = 0, back = 0, t = 0;
  for (let i = 0; i < 300; i++) tick(s, 6, 1 / 30); assert.ok(Math.abs(r.gap - (from + (6 - 600 / 90) / 3.6 * 10)) < 1e-9);
  r.gap = from; for (let i = 0; i < 900; i++) { t += 1 / 30; if (tick(s, 5, 1 / 30).pass.length) at = t; } assert.ok(Math.abs(at - from / ((600 / 90 - 5) / 3.6)) < .1, String(at));
  for (let i = 0; i < 900; i++) if (tick(s, 8, 1 / 30).back.length) back++; assert.equal(back, 1);
  r.gap = 5; for (let i = 0; i < 900; i++) tick(s, needKmh(r), 1 / 30); assert.ok(Math.abs(r.gap - 5) < 1e-9);
});
test("걷는 동안에는 회수차가 다가오기만 하고, 뛸 때 느리면 앞지른다", () => {
  const s = setup([{ name: "가", state: "open", limit: 90, date: "2027-03-07" }], now), r = s.open[0]; r.gap = LEAD; let n = 0;
  for (let i = 0; i < 900; i++) n += tick(s, 1, 1 / 30, true).pass.length; assert.equal(n, 0); assert.ok(r.gap > 0 && r.gap < LEAD);
  for (let i = 0; i < 900; i++) n += tick(s, 5, 1 / 30).pass.length; assert.equal(n, 1);
});
test("걸어도 되는 거리는 제한시간 안이고 0.1km만 더 걸어도 늦는다", () => {
  const time = (x, w, r) => (x / w + (10 - x) / r) * 60;
  for (const limit of [90, 100, 120]) for (let w = 3; w <= 6.5; w += .25) for (let r = w; r <= 13; r += .25) {
    const km = mostWalk(limit, w, r), at = `${limit} ${w} ${r} ${km}`;
    if (km < 0) assert.ok(time(0, w, r) > limit, at);
    else if (km === 10) assert.ok(time(10, w, r) <= limit + 1e-6, at);
    else { assert.ok(time(down(km), w, r) <= limit + 1e-6, at); assert.ok(time(down(km) + .11, w, r) > limit, at); }
  }
  assert.deepEqual([90, 100, 120].map(m => down(mostWalk(m, 5, 8))), [3.3, 5.5, 10]); assert.equal(limitOf({}), 90); assert.equal(kmhOf(100, 100), 6);
});
test("위치 기록으로 속도를 5% 안에서 재고, 믿기 어려우면 재지 않는다", () => {
  let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  const walk = (kmh, v, acc = 8, noise = 0) => Array.from({ length: 31 }, (_, t) => ({ t, lat: 37.5 + (kmh / 3.6 * t + rnd() * noise) / 111320, lon: 127, acc, v: v ? kmh / 3.6 + rnd() * .3 : null }));
  for (const kmh of [4.5, 8, 11]) { assert.ok(Math.abs(gpsKmh(walk(kmh, true), 6, 30) / kmh - 1) < .05); assert.ok(Math.abs(gpsKmh(walk(kmh, false, 8, 1), 6, 30) / kmh - 1) < .05); }
  assert.equal(gpsKmh(walk(8, true, 60), 6, 30), null); assert.equal(gpsKmh(walk(8, false).slice(0, 9), 6, 30), null);
});
test("약하게 흔들리는 걷기도 센다", () => {
  const d = new StepDetector(); d.floor = 1; let n = 0;
  for (let i = 0; i < 1800; i++) { const t = i / 60; if (d.push(9.81 + 1.8 * Math.sin(2 * Math.PI * 1.8 * t), t * 1000)) n++; }
  assert.ok(Math.abs(n * 2 - 108) < 11, String(n * 2));
});

const { slower, SLOW } = await import("../docs/game.js");
test("느려질수록 걸을 거리가 준다", () => {
  for (const limit of [90, 100, 120]) for (const w of [4, 5, 5.5]) {
    const km = SLOW.map(p => slower({ w, r: 9 }, p)).map(m => mostWalk(limit, m.w, m.r)); for (let i = 1; i < km.length; i++) assert.ok(km[i] <= km[i - 1]);
  }
});

const { Beat, speedOf } = await import("../docs/game.js");
// 발마다 짧은 충격이 오는 뛰기. weak은 약한 발의 세기 비율
const jog = (spm, amp, weak, hz = 60) => {
  const d = new Beat(), got = []; let seed = 3; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (let i = 0; i < 20 * hz; i++) { const t = i / hz, k = Math.round(t * spm / 60), x = (t - k * 60 / spm) / .05; d.push(9.81 + amp * (k % 2 ? weak : 1) * Math.exp(-x * x) + rnd() * .5, t * 1000); const v = d.rate(t * 1000); if (t > 4) got.push(v); }
  return got.sort((a, b) => a - b)[got.length >> 1];
};
test("살살 뛰거나 한쪽 발이 약해도 뛰는 박자를 5% 안에서 잰다", () => {
  for (const spm of [130, 145, 160, 180]) for (const amp of [2, 4, 12]) for (const weak of [1, .6, .3]) for (const hz of [30, 60]) { const v = jog(spm, amp, weak, hz); assert.ok(Math.abs(v / spm - 1) < .05, `${spm} ${amp} ${weak} ${hz} ${v}`); }
  assert.equal(jog(160, 0, 1), 0); assert.deepEqual([107, 120, 160].map(v => +speedOf(v).toFixed(1)), [4.5, 5, 8.1]);
});
// 앞 10초는 걷고 뒤 20초는 뛴다. 4초마다 화면을 보려고 휴대폰을 들고, 팔도 흔든다
const look = (spm, amp, swing) => {
  const d = new Beat(), got = []; for (let i = 0; i < 1800; i++) { const t = i / 60, run = t > 10, T = 60 / (run ? spm : 107), k = Math.round(t / T), hit = Math.exp(-(((t - k * T) / .05) ** 2)), up = 7 * Math.exp(-(((t % 4 - 1) / .12) ** 2)); d.push(9.81 + (run ? amp * (k % 2 ? .5 : 1) * hit + swing * Math.sin(Math.PI * t / T) + up : 2 * hit), t * 1000); if (!run) d.rate(t * 1000, true); else if (t > 14) got.push(d.shown(t * 1000)); }
  return [got.filter(v => !v).length / got.length, got.sort((a, b) => a - b)[got.length >> 1]];
};
test("뛰다가 화면을 보거나 팔을 흔들어도 0이 되지 않는다", () => { for (const spm of [145, 160, 180]) for (const amp of [6, 12]) for (const swing of [0, 2, 4]) { const [zero, v] = look(spm, amp, swing); assert.ok(zero < .05 && Math.abs(v / spm - 1) < .05, `${spm} ${amp} ${swing} ${zero} ${v}`); } });
test("5초 재생에서 잡히는 대회가 걸어도 되는 거리 계산과 같다", () => {
  const races = [90, 100, 120].map(limit => ({ limit }));
  for (const w of [3.6, 4.5, 5.4]) for (const r of [5.8, 7.2, 9, 11]) for (let want = 1; want <= 10; want += .5) {
    const end = chase(races, { w, r }, want, 1);
    races.forEach((x, i) => { const late = ((10 - want) / r + want / w) * 60 - x.limit; if (Math.abs(late) > .3) { assert.equal(end.caught.includes(i), late > 0); assert.equal(mostWalk(x.limit, w, r) < want, late > 0); } });
    let old = 0; for (let k = 0; k <= 1; k += .05) { const { km } = chase(races, { w, r }, want, k); assert.ok(km >= old - 1e-9 && km <= 10); old = km; }
  }
});
