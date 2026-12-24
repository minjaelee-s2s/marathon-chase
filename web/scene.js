// 달리는 장면 그리기. 상태는 app.js가 넘겨준다.

// 포스터처럼 한 사람을 한 색의 밝음·중간·어두움 세 잉크로만 그린다
const INKS = [["#ff9a63", "#f0541e", "#9c2f08"], ["#ffec8a", "#ffc81f", "#b57f00"], ["#c4e9f8", "#5bb8e6", "#1f6c9c"], ["#ffffff", "#d3dfd7", "#7d9386"], ["#e2f58f", "#a8d63b", "#567f12"]];
const FIELD = "#0b7a48", DEEP = "#064a2b", INK = "#10241a", LIME = "#a8d63b", GO = "#ffd426";
const LANES = [-0.37, 0.5, -1.12, 1.24, 0]; // 앞줄은 안쪽, 뒷줄은 길 가장자리라 배번이 뒤 주자를 가리지 않는다
export const DISPLAY = '"Do Hyeon","BM Dohyeon","BM DoHyeon OTF","Pretendard","Apple SD Gothic Neo",sans-serif';
const TEXT = '"Pretendard","Apple SD Gothic Neo",sans-serif';

const near = gap => 1 / (1 + Math.max(-7, gap) / 12);

export class Scene {
  constructor(canvas) { this.cv = canvas; this.lift = new Map(); this.g = canvas.getContext("2d"); this.resize(); }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = this.W * d; this.cv.height = this.H * d; this.g.setTransform(d, 0, 0, d, 0, 0);
  }

  // runners: [{race, gap, i, passed}], gone: [], sign: 0~1, dist: 달린 거리, bob: 걸음 흔들림
  // frame: 첫 화면에서 글과 버튼 사이에 비어 있는 세로 구간 [위, 아래]. mix 1이면 그 안에, 0이면 화면 전체에 그린다.
  draw({ time, dist, runners, gone, sign, bob, frame, mix = 0 }) {
    const { g, W, H } = this;
    let hy = H * 0.43, floor = H * 0.9;
    if (frame && mix > 0) {
      const top = frame[0] + 58, bottom = Math.max(top + 60, frame[1] - 8), m = mix * mix * (3 - 2 * mix);
      hy += (top - hy) * m; floor += (top + (bottom - top) / near(10) - floor) * m;
    }
    this.hy = Math.round(hy); this.floor = floor; this.zoom = Math.min(1.1, (floor - hy) / (H * 0.47)); this.road = Math.min(W * 0.62, 430);
    g.save(); g.translate(0, bob);
    this.sky(); this.ground(dist);
    if (sign > 0 && gone.length) this.sign(gone, sign);
    // 뒤쪽 선수는 페이스메이커처럼 이름을 깃발로 들어 앞 선수에게 가리지 않게 한다
    const ahead = runners.filter(r => !r.passed).sort((a, b) => a.gap - b.gap);
    ahead.forEach((r, rank) => {
      const goal = rank > 1 ? 1 : 0, now = this.lift.get(r.race.id) ?? goal;
      this.lift.set(r.race.id, now + Math.max(-.05, Math.min(.05, goal - now)));
    });
    [...runners].sort((a, b) => b.gap - a.gap).forEach(r => this.runner(r, time));
    g.restore();
  }

  // 하늘은 표지판과 같은 초록 한 면. 길 끝에 결승 아치 하나만 세운다
  sky() {
    const { g, W, hy } = this, w = 64, h = 30, x = W / 2 - w / 2;
    g.fillStyle = FIELD; g.fillRect(-10, -40, W + 20, hy + 41);
    g.fillStyle = "#fff"; g.fillRect(x, hy - h, w, 15); g.fillRect(x, hy - h, 5, h); g.fillRect(x + w - 5, hy - h, 5, h);
    g.fillStyle = INK; g.font = `400 13px ${DISPLAY}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("10km", W / 2, hy - h + 8.5);
  }

  at(z, side) { // 거리 z, 길 폭 기준 가로 위치 side
    const k = near(z);
    return { k, x: this.W / 2 + this.road * side * k * 1.25, y: this.hy + (this.floor - this.hy) * k };
  }

  ground(dist) {
    const { g, W, H, hy, road, floor } = this, cx = W / 2;
    g.fillStyle = LIME; g.fillRect(-10, hy, W + 20, H - hy + 40);
    const edge = s => { const b = (H + 60 - hy) / (floor - hy); return cx + road * 1.25 * s * b; };
    const quad = (a, b, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(cx + a * 3, hy); g.lineTo(cx + b * 3, hy); g.lineTo(edge(b), H + 60); g.lineTo(edge(a), H + 60); g.fill(); };
    quad(-1.05, 1.05, "#fff"); quad(-1, 1, INK);
    quad(-0.215, -0.185, "#5bb8e6"); // 마라톤 최단 코스를 알리는 파란 선
    const strip = (side, w, z, len, color) => {
      const a = near(z), b = near(z + len), ya = hy + (floor - hy) * a, yb = hy + (floor - hy) * b, c = road * 1.25;
      g.fillStyle = color; g.beginPath();
      g.moveTo(cx + c * (side - w) * a, ya); g.lineTo(cx + c * (side + w) * a, ya); g.lineTo(cx + c * (side + w) * b, yb); g.lineTo(cx + c * (side - w) * b, yb); g.fill();
    };
    // 길가는 나무 대신 뒤로 흐르는 띠로 속도를 보인다
    for (const [side, w, step, len, c] of [[1.35, .07, 22, 15, FIELD], [1.75, .035, 13, 7, "#fff"], [2.2, .13, 31, 20, FIELD], [2.9, .06, 17, 10, "#fff"], [3.7, .2, 37, 24, FIELD]])
      for (const s of [-1, 1]) for (let z = -7 - (dist + (s > 0 ? step * .4 : 0)) % step; z < 170; z += step) if (z + len > -6) strip(s * side, w, Math.max(-7, z), len + Math.min(0, z + 7), c);
    for (let z = -6 - dist % 8 + 8; z < 150; z += 8) strip(0.3, 0.014, z - 5, 3.4, "#fff");
    const gapT = 15, far = 6;
    for (let n = far; n >= 0; n--) {
      const z = n * gapT - dist % gapT;
      for (const s of [-1, 1]) {
        const c = this.at(z + 4, s * 1.0); if (z + 4 > -6) this.cone(c);
      }
    }
  }

  cone({ x, y, k }) {
    const g = this.g, h = this.H * 0.062 * k * this.zoom;
    g.fillStyle = "#ff6a2b"; g.beginPath(); g.moveTo(x - h * .1, y - h); g.lineTo(x + h * .1, y - h); g.lineTo(x + h * .34, y); g.lineTo(x - h * .34, y); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.moveTo(x - h * .17, y - h * .68); g.lineTo(x + h * .17, y - h * .68); g.lineTo(x + h * .24, y - h * .4); g.lineTo(x - h * .24, y - h * .4); g.fill();
    g.fillStyle = "#d9501a"; g.fillRect(x - h * .46, y - h * .07, h * .92, h * .12);
  }

  // 도로 표지판: 이미 떠난 대회
  sign(gone, t) {
    const { g, W, H, hy } = this, w = Math.min(330, W - 44), rows = gone.slice(0, 3);
    const small = H < 660, line = small ? 21 : Math.min(29, H * 0.036), pad = small ? 11 : 40, h = pad + rows.length * line + (small ? 11 : 8), x = (W - w) / 2;
    const y = Math.max(small ? 98 : 0, hy - h - H * 0.085) - (1 - t) * (h + hy);
    g.fillStyle = "#fff"; for (const px of [x + 22, x + w - 30]) { g.fillRect(px, y + h, 8, Math.max(0, hy + 22 - y - h)); if (t === 1) { g.fillStyle = INK; g.fillRect(px - 5, hy + 20, 18, 5); g.fillStyle = "#fff"; } }
    g.fillStyle = DEEP; g.beginPath(); g.roundRect(x, y, w, h, 9); g.fill();
    g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.roundRect(x + 5, y + 5, w - 10, h - 10, 6); g.stroke();
    g.textBaseline = "middle"; g.fillStyle = "#fff"; g.textAlign = "left"; g.font = `600 13px ${TEXT}`;
    if (!small) g.fillText("접수일이 지나 떠난 대회", x + 18, y + 24);
    rows.forEach((r, i) => {
      const ry = y + pad + line * (i + .5);
      g.font = `400 ${line * .74}px ${DISPLAY}`; g.textAlign = "left"; g.fillText(r.name.replace(" 10km", ""), x + 18, ry);
      g.fillStyle = GO; g.textAlign = "right"; g.fillText(`${r.daysAgo}일 전${small ? " 떠남" : ""}`, x + w - 18, ry); g.fillStyle = "#fff";
    });
  }

  runner({ race, gap, i, passed }, time) {
    const { g, W } = this, k = near(gap), h = (this.H * 0.38 * k + 20) * this.zoom;
    const o = this.at(gap, LANES[i % 5] * (Math.abs(LANES[i % 5]) > .9 ? .88 + .1 * k : .6 + .4 * k));
    const bibW = Math.max(h * 0.42, 72), x = passed ? o.x + Math.sign(LANES[i % 5] || 1) * (k - 1) * W * 0.5 : Math.max(bibW / 2 + 6, Math.min(W - bibW / 2 - 6, o.x));
    const ph = time * (7.6 + race.speed * 1.4) + i * 1.7, y = o.y, up = Math.abs(Math.cos(ph)) * h * .03;
    const [light, mid, dark] = INKS[i % 5], swing = Math.sin(ph), sway = swing * .018;
    const P = (a, b) => [x + a * h, y - up - b * h];
    const poly = (c, ...pts) => { g.fillStyle = c; g.beginPath(); pts.forEach((p, n) => g[n ? "lineTo" : "moveTo"](...P(...p))); g.fill(); };
    // 굵기가 줄어드는 팔다리: [가로, 세로, 반지름] 점을 잇는다
    const limb = (c, ...pts) => {
      g.fillStyle = c;
      pts.forEach(([a, b, r], n) => {
        const [px, py] = P(a, b); g.beginPath(); g.arc(px, py, r * h, 0, 7); g.fill();
        if (!n) return;
        const [a0, b0, r0] = pts[n - 1], [qx, qy] = P(a0, b0), an = Math.atan2(py - qy, px - qx) + Math.PI / 2, ux = Math.cos(an) * h, uy = Math.sin(an) * h;
        g.beginPath(); g.moveTo(qx + ux * r0, qy + uy * r0); g.lineTo(px + ux * r, py + uy * r); g.lineTo(px - ux * r, py - uy * r); g.lineTo(qx - ux * r0, qy - uy * r0); g.fill();
      });
    };
    g.fillStyle = "#00000059"; g.beginPath(); g.ellipse(x, y, h * .17, h * .022, 0, 0, 7); g.fill();
    // 다리: 디딘 다리는 곧게 가운데로, 접은 다리는 발바닥을 보이며 엉덩이 쪽으로
    for (const s of swing > 0 ? [-1, 1] : [1, -1]) {
      const lift = Math.max(0, s > 0 ? -swing : swing), c = lift > .15 ? dark : mid;
      const knee = [s * (.058 + lift * .012), .27 + lift * .045, .036], foot = [s * (.036 + lift * .045), .04 + lift * .3, .02];
      limb(c, [s * .052, .47, .06], knee); limb(c, knee, [(knee[0] + foot[0]) / 2 + s * .006, (knee[1] * .6 + foot[1] * .4), .037], foot);
      const [a, b] = foot; poly(light, [a - .026, b + .012], [a + .026, b + .012], [a + s * .008 + .026, b - .036 - lift * .03], [a + s * .008 - .022, b - .036 - lift * .03]);
    }
    poly(dark, [-.098, .53], [.098, .53], [.118, .385], [.012, .4], [0, .43], [-.012, .4], [-.118, .385]);
    // 팔: 팔꿈치를 뒤로 꺾어 번갈아 친다
    for (const s of [-1, 1]) { const f = s * swing; limb(f > 0 ? mid : dark, [s * .135 + sway, .775, .036], [s * (.205 + f * .012), .655 + f * .045, .028], [s * (.15 - f * .02), .63 + f * .1, .02]); }
    poly(mid, [-.05 + sway, .85], [.05 + sway, .85], [.155 + sway, .79 - sway], [.1, .5], [-.1, .5], [-.155 + sway, .79 + sway]);
    poly(light, [-.05 + sway, .85], [-.02 + sway, .85], [-.05, .5], [-.1, .5], [-.155 + sway, .79 + sway]);
    limb(dark, [sway, .84, .03], [sway, .89, .027]);
    g.fillStyle = mid; g.beginPath(); g.ellipse(...P(sway, .935), h * .05, h * .062, 0, 0, 7); g.fill();
    poly(dark, [sway - .052, .93], [sway - .048, .975], [sway - .02, 1.002], [sway + .02, 1.002], [sway + .048, .975], [sway + .052, .93]);
    if (i % 2) limb(dark, [sway, .955, .022], [sway + swing * .035, .9, .02], [sway + swing * .06, .845, .008]);
    const L = passed ? 0 : this.lift.get(race.id) ?? 0, e = L * L * (3 - 2 * L), bibH = Math.max(h * .25, 38);
    const back = y - up - h * .665, flag = y - up * .5 - h * 1.06 - bibH / 2;
    const side = Math.sign(LANES[i % 5]), fx = x + (side ? W / 2 + side * Math.max(Math.abs(x - W / 2), bibW + 5) - x : W / 2 - x) * e;
    if (e > .05) limb("#fff", [.15, .63, .008], [(fx - x) / h, .63 + .43 * e, .008]);
    this.bib(race, fx, back + (flag - back) * e, bibW, bibH);
  }

  bib(r, x, cy, w, h) {
    const g = this.g, top = cy - h / 2, left = x - w / 2, urgent = r.left === null || r.left <= 14;
    // 급한 대회는 배번 전체가 노랗다
    g.fillStyle = urgent ? GO : "#fff"; g.fillRect(left, top, w, h);
    g.textAlign = "center"; g.textBaseline = "middle";
    const fit = (text, max, font, weight, room) => { let f = max; g.font = `${weight} ${f}px ${font}`; const tw = g.measureText(text).width; if (tw > room) { f *= room / tw; g.font = `${weight} ${f}px ${font}`; } g.fillText(text, x, this.ty); };
    this.ty = top + h * .36; g.fillStyle = INK; fit(r.short.join(" "), h * .42, DISPLAY, 400, w - 10);
    this.ty = top + h * .76; fit(status(r), h * .27, TEXT, 800, w - 12);
    if (h > 46) { for (const a of [left + 5, left + w - 5]) for (const b of [top + 5, top + h - 5]) { g.beginPath(); g.arc(a, b, 1.6, 0, 7); g.fill(); } }
  }
}

// 보내기 좋은 결과 그림: 달리기 배번 한 장. 안전핀 구멍, 초록 머리띠, 가운데 큰 기록
export function drawCard(cv, { time, got, cites }) {
  const W = cv.width = 1080, H = cv.height = 1080, g = cv.getContext("2d");
  const fit = (text, x, y, max, room, color, font = DISPLAY, weight = 400) => { let f = max; g.font = `${weight} ${f}px ${font}`; const w = g.measureText(text).width; if (w > room) { f *= room / w; g.font = `${weight} ${f}px ${font}`; } g.fillStyle = color; g.fillText(text, x, y); };
  g.fillStyle = LIME; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#fff" : FIELD; const y = 40 + i * 124; g.beginPath(); g.moveTo(-40, y); g.lineTo(W + 40, y - 150); g.lineTo(W + 40, y - 130 + (i % 2 ? 0 : 26)); g.lineTo(-40, y + 14 + (i % 2 ? 0 : 20)); g.fill(); }
  const x = 70, y = 90, w = W - 140, h = H - 180;
  g.fillStyle = "#fff"; g.fillRect(x, y, w, h); g.fillStyle = FIELD; g.fillRect(x, y, w, 170); g.fillStyle = GO; g.fillRect(x, y + h - 120, w, 120);
  for (const px of [x + 34, x + w - 34]) for (const py of [y + 34, y + h - 34]) { g.fillStyle = INK; g.beginPath(); g.arc(px, py, 11, 0, 7); g.fill(); }
  g.textAlign = "center"; g.textBaseline = "middle";
  fit("접수 마감 추격전", W / 2, y + 90, 100, w - 150, "#fff");
  fit(time ? "내 10km 예상 기록" : "마감 전에 잡은 10km 대회", W / 2, y + 235, 44, w - 100, INK, TEXT, 700);
  fit(time ?? (got.length ? `${got.length}곳` : "0곳"), W / 2, y + 370, 240, w - 90, INK);
  const names = got.length ? got : ["다음엔 꼭 잡을게요"], size = Math.min(62, 208 / names.length);
  if (time) fit(got.length ? `마감 전에 ${got.length}곳을 잡았어요` : "모두 놓쳤어요", W / 2, y + 515, 40, w - 100, INK, TEXT, 700);
  names.slice(0, 4).forEach((n, i) => fit(n, W / 2, y + 555 + size / 2 + i * size * 1.02, size, w - 120, "#c23a00"));
  fit(cites ? `AI가 인용한 ${cites.n}쪽 중 대회 홈페이지는 ${cites.home}쪽` : "지금 신청되는 대회를 뛰어서 잡기", W / 2, y + h - 76, 46, w - 130, INK);
  fit("출처: GenRank.com", W / 2, y + h - 30, 26, w, INK, TEXT, 700);
}

export const status = r => r.label ? r.label : r.left === null ? "추가 접수 중" : r.left <= 1 ? "곧 마감" : `마감 ${r.left}일 전`;
