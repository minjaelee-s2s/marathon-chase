import test from "node:test";
import assert from "node:assert/strict";
import { StepDetector, cadence, setup, tick } from "../docs/game.js";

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
test("마감이 가까울수록 빠르고, 끝난 대회는 잡을 수 없다", () => {
  const s = setup(races, now);
  assert.deepEqual(s.open.map(r => r.name), ["여유", "추가", "급"]); assert.equal(s.gone.length, 1);
  for (let i = 0; i < 600; i++) tick(s, 3, 0.1);
  assert.ok(s.open.every(r => r.caught)); assert.equal(s.gone.length, 1);
});
test("마감일이 지나면 스스로 떠난 대회가 된다", () => {
  const s = setup(races, Date.parse("2026-12-27T00:00:00+09:00")); assert.ok(s.gone.some(r => r.name === "급"));
});
test("서 있으면 아무것도 못 잡는다", () => { const s = setup(races, now); for (let i = 0; i < 600; i++) tick(s, 0, 0.1); assert.ok(s.open.every(r => !r.caught)); });

test("완주 페이스보다 느리면 한 곳도 못 잡고, 넘으면 잡는다", async () => {
  const { speedOf, needSpm, finishMin } = await import("../docs/game.js");
  const d = JSON.parse(await (await import("node:fs/promises")).readFile(new URL("../docs/data.json", import.meta.url), "utf8"));
  const now = Date.parse("2026-12-24T12:00:00+09:00");
  assert.deepEqual([65, 70, 75, 80].map(needSpm), [171, 159, 149, 139]);
  for (const cm of [65, 70, 75, 80]) {
    const need = needSpm(cm);
    assert.ok(finishMin(need, cm) <= 90 && finishMin(need - 1, cm) > 90, `${cm}`);
    const play = spm => { const s = setup(d.races, now), first = s.open[0].gap; for (let i = 0; i < 1800; i++) tick(s, speedOf(spm, need), 1 / 30); return { s, first }; };
    for (const spm of [60, 110, need - 1]) {
      const { s, first } = play(spm);
      assert.equal(s.open.filter(r => r.caught).length, 0); assert.ok(s.open[0].gap > first);
    }
    for (const spm of [need, need + 15]) assert.ok(play(spm).s.open.every(r => r.caught), `${cm} ${spm}`);
    // 마감이 아주 멀어도 느리면 못 잡는다
    const far = setup([{ id: "x", name: "x", state: "open", date: "2028-01-01", deadline: "2027-12-01T00:00:00+09:00" }], now);
    for (let i = 0; i < 1800; i++) tick(far, speedOf(need - 1, need), 1 / 30);
    assert.equal(far.open[0].caught, false);
  }
});
