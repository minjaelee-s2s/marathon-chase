// 화면과 무관한 계산: 걸음 감지, 추격 규칙. node로 시험한다.

export const LENGTH = 60; // 초
export const STEP_M = 1;  // 게임 안에서 한 걸음 = 1m (실제 보폭 아님)

export const RACE_M = 10000, GOAL_MIN = 90; // 이 게임이 정한 목표: 10km를 1시간 30분에

// 한 걸음 길이(cm) → 목표 시간 안에 10km를 뛰는 데 필요한 걸음/분
export const needSpm = cm => Math.ceil(RACE_M * 100 / GOAL_MIN / cm);
// 걸음/분과 걸음 길이로 추정한 10km 시간(분). 걸음 길이가 고른 값이라 추정치다.
export const finishMin = (spm, cm) => RACE_M * 100 / (spm * cm);

// 걸음/분 → 게임 속도(m/s). 완주 페이스보다 느리면 가장 느린 대회(1m/s 초과)보다 항상 느려서 거리가 벌어진다.
export function speedOf(spm, need) {
  const r = Math.round(spm) / need;
  return r >= 1 ? 2.35 * r : 0.9 * r;
}

export class StepDetector {
  constructor() { this.slow = null; this.fast = 0; this.level = 0; this.up = false; this.last = -1e9; }
  // 가속도 크기(중력 포함, m/s²)와 시각(ms)을 넣으면 걸음일 때 true
  push(mag, t) {
    if (this.slow === null) { this.slow = mag; this.t = t; return false; }
    const dt = Math.min(0.1, Math.max(0.001, (t - this.t) / 1000));
    this.t = t;
    this.slow += (mag - this.slow) * Math.min(1, dt / 0.8);
    this.fast += (mag - this.slow - this.fast) * Math.min(1, dt / 0.04);
    this.level = Math.max(Math.abs(this.fast), this.level * Math.exp(-dt / 1.2));
    const high = Math.max(1.6, this.level * 0.45);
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
  open.forEach((r, i) => { r.gap = 10 + i * 6; r.caught = false; });
  gone.sort((a, b) => a.daysAgo - b.daysAgo);
  return { open, gone, notyet, time: 0, distance: 0 };
}

// v: 내 속도(m/s). 이번에 따라잡은 대회를 돌려준다.
export function tick(s, v, dt) {
  s.time += dt; s.distance += v * dt;
  const hit = [];
  for (const r of s.open) {
    if (r.caught) continue;
    r.gap = Math.min(150, r.gap + (r.speed - v) * dt);
    if (r.gap <= 0) { r.gap = 0; r.caught = true; hit.push(r); }
  }
  return hit;
}
