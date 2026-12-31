// 화면과 무관한 계산: 걸음 감지, 속도, 걸어도 되는 거리, 뒤쫓는 버스의 규칙. node로 시험한다.

export const WALK = 30, RUN = 30;  // 걷는 시간, 뛰는 시간(초)
export const GOAL_MIN = 90;        // 제한시간을 찾지 못한 대회에 쓰는 값. 확인한 대회 가운데 가장 짧은 시간이다

// 1분에 몇 걸음과 한 걸음 길이(cm) → 시속(km). 걸음 길이가 고른 값이라 추정이다
export const kmhOf = (spm, cm) => spm * cm * 60 / 1e5;
// 한 걸음 길이(cm). 분당 120걸음까지는 걷기 70, 145걸음부터는 뛰기 84로 본다. 고른 값이고 근거는 README에 있다
export const stride = spm => 70 + 14 * Math.max(0, Math.min(1, (spm - 120) / 25));
export const speedOf = spm => kmhOf(spm, stride(spm));
export const limitOf = r => r.limit ?? GOAL_MIN;
export const needKmh = r => 600 / limitOf(r);  // 제한시간 안에 10km를 가는 시속

// 제한시간(분) 안에 10km를 가면서 걸어도 되는 가장 긴 거리(km). 내내 뛰어도 늦으면 -1.
// 걷는 거리 x: x/걷는 속도 + (10-x)/뛰는 속도 = 제한시간
export function mostWalk(limit, walk, run) {
  const h = limit / 60;
  if (10 / walk <= h) return 10;
  if (10 / run > h) return -1;
  return (h - 10 / run) / (1 / walk - 1 / run);
}
export const down = km => Math.floor(km * 10 + 1e-9) / 10; // 넉넉하게 말하지 않도록 내린다
// 30초 속도로는 지치는 정도를 알 수 없어, 10km 평균이 이만큼(%) 느려질 때를 모두 보여 준다
export const SLOW = [0, 5, 10, 15];
export const slower = (me, pct) => ({ ...me, w: me.w * (1 - pct / 100), r: me.r * (1 - pct / 100) });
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

// 뛸 때의 박자는 흔들림의 세기가 아니라 되풀이되는 간격으로 잰다. 살살 뛰거나 한쪽 발이 약해도 덜 세지 않는다
export class Beat {
  constructor() { this.log = []; this.spm = this.sure = 0; this.at = this.seen = -1e9; this.soft = [0, 0]; } // soft: 걷는 동안의 흔들림 세기 합과 횟수
  // 가속도 크기(중력 포함, m/s²)와 시각(ms)
  push(mag, t) { this.log.push([t, mag]); while (t - this.log[0][0] > 3200) this.log.shift(); }
  // 화면에 보일 박자. 휴대폰을 들어 잠깐 놓쳐도 움직이는 동안은 4초까지 방금 박자를 잇는다
  shown(now) { return this.rate(now) || (this.moving && now - this.seen < 4000 ? this.sure : 0); }
  // 최근 3초의 분당 걸음. 105~205 안에서만 찾아 두 걸음을 한 걸음으로 보지 않는다. 못 재면 0
  rate(now, walking) {
    if (now - this.at < 200) return this.spm;
    this.at = now; const { log } = this, HZ = 50, n = Math.min(150, Math.floor((now - (log[0]?.[0] ?? now)) / 20)), v = [];
    this.spm = 0; this.moving = false; if (n < 90 || now - log[log.length - 1][0] > 500) return 0;
    for (let i = 0, k = 0; i < n; i++) { // 센서마다 다른 간격을 1초 50번으로 맞춘다
      const t = now - (n - 1 - i) * 20; while (k < log.length - 2 && log[k + 1][0] < t) k++;
      const [a, x] = log[k], [b, y] = log[k + 1]; v.push(x + (y - x) * Math.max(0, Math.min(1, (t - a) / (b - a || 1))));
    }
    const mean = p => p.reduce((a, b) => a + b) / p.length, end = v.slice(-50), m = mean(end);
    if (Math.sqrt(mean(end.map(a => (a - m) ** 2))) < .3) return 0; // 멈췄다
    this.moving = true;
    // 흔들림이 뚜렷이 커졌으면 뛰는 것이니 느린 팔 움직임을 빼고, 휴대폰을 드는 큰 움직임은 자른다
    const mid = p => p.map(Math.abs).sort((a, b) => a - b)[n >> 1], cut = w => v.map((a, i) => mean(v.slice(Math.max(0, i - 1), i + 2)) - mean(v.slice(Math.max(0, i - w), i + w + 1)));
    let x = cut(8); const force = mid(x); if (walking) { this.soft[0] += force; this.soft[1]++; return 0; }
    const base = this.soft[0] / (this.soft[1] || 1); if (force < 1.2 * base) x = cut(n);
    const cap = 3 * mid(x); x = x.map(a => Math.max(-cap, Math.min(cap, a)));
    const like = L => { let q = 0, a = 0, b = 0; for (let i = L; i < n; i++) { q += x[i] * x[i - L]; a += x[i] ** 2; b += x[i - L] ** 2; } return q / Math.sqrt(a * b || 1); };
    // 한 걸음 뒤와 두 걸음 뒤(같은 발)를 함께 본다. 두 걸음 뒤만 닮았으면 걸을 때의 두 배 넘게 흔들리거나 방금 박자와 비슷할 때만 믿는다
    const from = Math.floor(60 * HZ / 205), r = [], near = L => force > 2 * base || now - this.seen < 8000 && Math.abs(60 * HZ / L / this.sure - 1) < .12;
    for (let L = from - 1; L <= Math.ceil(60 * HZ / 105) + 1; L++) { const one = like(L), two = like(2 * L); r.push(one > .2 ? one + two : near(L) ? two + .2 : 0); }
    let best = 0; for (let i = 1; i < r.length - 1; i++) if (r[i] >= r[i - 1] && r[i] >= r[i + 1] && r[i] > (best ? r[best] : .6)) best = i;
    if (!best) return 0;
    const [a, b, c] = [r[best - 1], r[best], r[best + 1]];
    this.seen = now; return this.sure = this.spm = 60 * HZ / (from - 1 + best + ((a - c) / (2 * (a - 2 * b + c)) || 0));
  }
}
export function cadence(times, now) {
  const recent = times.filter(t => now - t < 3000);
  if (recent.length < 2 || now - recent[recent.length - 1] > 1200) return 0;
  return 60000 * (recent.length - 1) / (recent[recent.length - 1] - recent[0]);
}

export const LEAD = 22; // 걷기 시작할 때 회수차가 뒤에 있는 거리(m)
const DAY = 86400000, START = 10, AHEAD = 6, HOLD = 4; // 바로 뛸 때의 거리, 회수차가 나보다 앞서갈 수 있는 거리, 걷는 동안 회수차가 다가오는 한계(m)
export function setup(races, now) {
  const open = [], gone = [], notyet = [];
  for (const r of races) {
    if (r.state === "unverified") continue; // 공식 확인이 안 된 대회는 넣지 않는다
    if (r.state === "notyet" && !(Date.parse(r.start) <= now)) { notyet.push(r); continue; }
    const end = r.deadline ? Date.parse(r.deadline) : null;
    const over = r.state === "closed" || (end !== null && end <= now) || Date.parse(r.date) <= now;
    if (over) {
      const since = r.closed ? Date.parse(r.closed + "T00:00:00+09:00") : end ?? Date.parse(r.date);
      gone.push({ ...r, daysAgo: Math.max(0, Math.floor((now - since) / DAY)) });
    } else {
      const left = end === null ? null : Math.ceil((end - now) / DAY);
      open.push({ ...r, left, gap: START });
    }
  }
  open.sort((a, b) => limitOf(a) - limitOf(b));
  gone.sort((a, b) => a.daysAgo - b.daysAgo);
  return { open, gone, notyet, time: 0, distance: 0 };
}

// 뒤쫓는 버스는 제한시간에 딱 맞는 시속으로 간다. gap은 내 뒤로 남은 실제 거리(m)이고, 0보다 작으면 버스가 앞질러 간 것이다.
// 걷는 동안(walking)에는 앞지르지 않는다. 나를 앞지른 버스(pass)와 내가 다시 앞지른 버스(back)를 돌려준다.
export function tick(s, kmh, dt, walking) {
  s.time += dt; s.distance += kmh / 3.6 * dt;
  const pass = [], back = [];
  for (const r of s.open) {
    const was = r.gap; r.gap = Math.max(walking ? HOLD : -AHEAD, was + (kmh - needKmh(r)) / 3.6 * dt);
    if (was > 0 && r.gap <= 0) pass.push(r); else if (was <= 0 && r.gap > 0) back.push(r);
  }
  return { pass, back };
}
// 버스는 셋까지. 제한시간을 공식 확인한 대회를 먼저 고른다
export function fleet(open) {
  const known = open.filter(r => r.limit);
  return (known.length > 1 ? known : [...known, ...open.filter(r => !r.limit)]).slice(0, 3);
}
// 10km를 줄인 추격. 뛰다가 마지막 want km를 걷는 나와 제한시간에 맞춘 회수차가 part(0~1)만큼 갔을 때
export function chase(races, who, want, part) {
  const run = (10 - want) / who.r, t = Math.min(1, part) * (run + want / who.w), km = part >= 1 ? 10 : t < run ? t * who.r : 10 - want + (t - run) * who.w, at = races.map(r => t * 600 / limitOf(r));
  return { km, min: t * 60, cars: at.map(x => Math.min(10, x)), caught: at.flatMap((x, i) => x > km + .02 ? [i] : []) };
}
