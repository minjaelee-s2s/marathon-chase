// 화면과 무관한 계산: 걸음 감지, 속도, 걸어도 되는 거리, 추격 규칙. node로 시험한다.

export const WALK = 30, RUN = 30;  // 걷는 시간, 뛰는 시간(초)
export const GOAL_MIN = 90;        // 제한시간을 찾지 못한 대회에 쓰는 값. 확인한 대회 가운데 가장 짧은 시간이다

// 1분에 몇 걸음과 한 걸음 길이(cm) → 시속(km). 걸음 길이가 고른 값이라 추정이다
export const kmhOf = (spm, cm) => spm * cm * 60 / 1e5;
export const limitOf = r => r.limit ?? GOAL_MIN;
export const needKmh = r => 600 / limitOf(r);  // 제한시간 안에 10km를 가는 시속
export const needSpm = cm => Math.ceil(1e6 / GOAL_MIN / cm);

// 제한시간(분) 안에 10km를 가면서 걸어도 되는 가장 긴 거리(km). 내내 뛰어도 늦으면 -1.
// 걷는 거리 x: x/걷는 속도 + (10-x)/뛰는 속도 = 제한시간
export function mostWalk(limit, walk, run) {
  const h = limit / 60;
  if (10 / walk <= h) return 10;
  if (10 / run > h) return -1;
  return (h - 10 / run) / (1 / walk - 1 / run);
}
export const down = km => Math.floor(km * 10 + 1e-9) / 10; // 넉넉하게 말하지 않도록 내린다
// 걷고 싶은 거리(km)를 정했을 때 나머지를 뛰어야 하는 시속. 걷기만으로 제한시간을 넘기면 Infinity
export function needRun(limit, km, walk) {
  const h = limit / 60 - km / walk;
  return km >= 10 ? (h >= -1e-9 ? 0 : Infinity) : h > 0 ? (10 - km) / h : Infinity;
}
// 30초 속도로는 지치는 정도를 알 수 없어, 10km 평균이 이만큼(%) 느려질 때를 모두 보여 준다
export const SLOW = [0, 5, 10, 15];
export const slower = (me, pct) => ({ ...me, w: me.w * (1 - pct / 100), r: me.r * (1 - pct / 100) });
// 뒤쪽 walk km를 걷기로 했을 때 출발 뒤 t분에 있는 곳(km)
export function whereAt(t, walk, me) {
  const h = t / 60, run = 10 - walk;
  return Math.min(10, h * me.r <= run ? h * me.r : run + (h - run / me.r) * me.w);
}

// 위치 기록 [{t(초), lat, lon, acc(m), v(m/s 또는 null)}]에서 구간의 시속을 잰다. 믿기 어려우면 null
export function gpsKmh(points, from, to) {
  const p = points.filter(x => x.t >= from && x.t <= to && x.acc <= 25), v = p.map(x => x.v).filter(x => x !== null && x >= 0).sort((a, b) => a - b);
  if (v.length >= 5) return v[v.length >> 1] * 3.6; // 휴대폰이 준 속도의 가운데 값
  if (p.length < 5 || p[p.length - 1].t - p[0].t < 12) return null;
  let m = 0, last = p[0];
  for (const x of p) if (x.t - last.t >= 4) { // 짧은 간격의 흔들림이 거리로 쌓이지 않게 4초마다 잰다
    m += Math.hypot((x.lat - last.lat) * 111320, (x.lon - last.lon) * 111320 * Math.cos(x.lat * Math.PI / 180)); last = x;
  }
  return m / (last.t - p[0].t) * 3.6;
}

export class StepDetector {
  constructor() { this.floor = 1.6; this.slow = null; this.fast = 0; this.level = 0; this.up = false; this.last = -1e9; }
  // 가속도 크기(중력 포함, m/s²)와 시각(ms)을 넣으면 걸음일 때 true
  push(mag, t) {
    if (this.slow === null) { this.slow = mag; this.t = t; return false; }
    const dt = Math.min(0.1, Math.max(0.001, (t - this.t) / 1000));
    this.t = t;
    this.slow += (mag - this.slow) * Math.min(1, dt / 0.8);
    this.fast += (mag - this.slow - this.fast) * Math.min(1, dt / 0.04);
    this.level = Math.max(Math.abs(this.fast), this.level * Math.exp(-dt / 1.2));
    const high = Math.max(this.floor, this.level * 0.45);
    if (!this.up && this.fast > high && t - this.last > 260) {
      this.up = true; this.last = t; return true;
    }
    if (this.fast < high * 0.3) this.up = false;
    return false;
  }
}

export function cadence(times, now) {
  const recent = times.filter(t => now - t < 3000);
  if (recent.length < 2 || now - recent[recent.length - 1] > 1200) return 0;
  return 60000 * (recent.length - 1) / (recent[recent.length - 1] - recent[0]);
}

const DAY = 86400000;
export function setup(races, now) {
  const open = [], gone = [], notyet = [];
  for (const r of races) {
    if (r.state === "unverified") continue; // 공식 확인이 안 된 대회는 추격에 넣지 않는다
    if (r.state === "notyet") { notyet.push(r); continue; }
    const end = r.deadline ? Date.parse(r.deadline) : null;
    const over = r.state === "closed" || (end !== null && end <= now) || Date.parse(r.date) <= now;
    if (over) {
      const since = r.closed ? Date.parse(r.closed + "T00:00:00+09:00") : end ?? Date.parse(r.date);
      gone.push({ ...r, daysAgo: Math.max(0, Math.floor((now - since) / DAY)) });
    } else {
      const left = end === null ? null : Math.ceil((end - now) / DAY);
      open.push({ ...r, left, speed: left === null ? 1.6 : 1 + Math.exp(-left / 20) });
    }
  }
  open.sort((a, b) => a.speed - b.speed);
  open.forEach((r, i) => { r.gap = 8 + i * 3.5; r.caught = false; });
  gone.sort((a, b) => a.daysAgo - b.daysAgo);
  return { open, gone, notyet, time: 0, distance: 0 };
}

// kmh: 내 시속. 뛰는 동안 그 대회의 제한시간에 맞는 속도를 넘으면 가까워지고, 못 넘으면 멀어진다. 이번에 따라잡은 대회를 돌려준다.
export function tick(s, kmh, dt, running = true) {
  s.time += dt; s.distance += kmh / 3 * dt;
  const hit = [];
  if (running) for (const r of s.open) {
    if (r.caught) continue;
    const k = kmh / needKmh(r);
    r.gap = Math.min(150, r.gap - (k >= 1 ? (1.4 - 0.25 * (r.speed - 1)) * Math.min(k, 1.4) : -0.4 - 0.8 * (1 - k)) * dt);
    if (r.gap <= 0) { r.gap = 0; r.caught = true; hit.push(r); }
  }
  return hit;
}
