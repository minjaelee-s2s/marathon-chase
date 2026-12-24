// 달리는 장면 그리기. 상태는 app.js가 넘겨준다.

const SHIRTS = ["#ff5b4d", "#ffc629", "#12a57c", "#8a5cf0", "#ff8fb4"];
const SKINS = ["#e9b48f", "#d99b72", "#f0c3a0", "#c98a62", "#e9b48f"];
const LANES = [-0.46, 0.46, -0.98, 0.98, 0];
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

  sky() {
    const { g, W, hy } = this;
    const s = g.createLinearGradient(0, -20, 0, hy);
    s.addColorStop(0, "#5fb4ee"); s.addColorStop(0.7, "#bfe3f7"); s.addColorStop(1, "#fff0d2");
    g.fillStyle = s; g.fillRect(-10, -40, W + 20, hy + 41);
    // 강 건너 아파트
    const unit = 34;
    for (let layer = 0; layer < 2; layer++) {
      g.fillStyle = layer ? "#7f9fb8" : "#a9c5d8";
      for (let i = -1; i < W / unit + 1; i++) {
        const n = Math.abs(Math.sin((i + 3) * 12.9 + layer * 7.7) * 43758.5) % 1;
        const h = (layer ? 12 : 30) + n * (layer ? 26 : 34), w = unit * (layer ? 0.82 : 0.62);
        g.fillRect(i * unit + layer * 14, hy - h, w, h);
        if (layer) { g.fillStyle = "#9db8cc"; for (let y = hy - h + 5; y < hy - 4; y += 7) g.fillRect(i * unit + layer * 14 + 4, y, w - 8, 2.4); g.fillStyle = "#7f9fb8"; }
      }
    }
  }

  at(z, side) { // 거리 z, 길 폭 기준 가로 위치 side
    const k = near(z);
    return { k, x: this.W / 2 + this.road * side * k * 1.25, y: this.hy + (this.floor - this.hy) * k };
  }

  ground(dist) {
    const { g, W, H, hy, road, floor } = this, cx = W / 2;
    const grass = g.createLinearGradient(0, hy, 0, H);
    grass.addColorStop(0, "#b9c98d"); grass.addColorStop(1, "#86a45a");
    g.fillStyle = grass; g.fillRect(-10, hy, W + 20, H - hy + 40);
    const edge = s => { const b = (H + 60 - hy) / (floor - hy); return cx + road * 1.25 * s * b; };
    const quad = (a, b, color) => { g.fillStyle = color; g.beginPath(); g.moveTo(cx + a * 3, hy); g.lineTo(cx + b * 3, hy); g.lineTo(edge(b), H + 60); g.lineTo(edge(a), H + 60); g.fill(); };
    quad(-1.06, 1.06, "#eef1f3"); quad(-1, 1, "#4a5057");
    quad(-0.235, -0.205, "#2f7bff"); quad(-0.195, -0.165, "#2f7bff"); // 마라톤 최단 코스를 알리는 파란 선
    const strip = (side, w, z, len, color) => {
      const a = near(z), b = near(z + len), ya = hy + (floor - hy) * a, yb = hy + (floor - hy) * b, c = road * 1.25;
      g.fillStyle = color; g.beginPath();
      g.moveTo(cx + c * (side - w) * a, ya); g.lineTo(cx + c * (side + w) * a, ya); g.lineTo(cx + c * (side + w) * b, yb); g.lineTo(cx + c * (side - w) * b, yb); g.fill();
    };
    for (let z = -6 - dist % 8 + 8; z < 150; z += 8) strip(0.3, 0.014, z - 5, 3.4, "#f4f6f7");
    const gapT = 15, far = 6;
    for (let n = far; n >= 0; n--) {
      const z = n * gapT - dist % gapT;
      for (const s of [-1, 1]) {
        const o = this.at(z + (s > 0 ? 7 : 0), s * 1.42); if (z + (s > 0 ? 7 : 0) > -6) this.tree(o);
        const c = this.at(z + 4, s * 1.0); if (z + 4 > -6) this.cone(c);
      }
    }
  }

  tree({ x, y, k }) {
    const g = this.g, h = this.H * 0.44 * k * this.zoom;
    g.fillStyle = "#7a5a41"; g.fillRect(x - h * .025, y - h * .5, h * .05, h * .5);
    for (const [dx, dy, r, c] of [[0, .72, .2, "#4f8a4b"], [-.11, .56, .15, "#437b42"], [.12, .58, .15, "#5f9c55"]]) {
      g.fillStyle = c; g.beginPath(); g.arc(x + dx * h, y - dy * h, r * h, 0, 7); g.fill();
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
    g.fillStyle = "#8a949c"; for (const px of [x + 22, x + w - 30]) g.fillRect(px, y + h, 8, Math.max(0, hy + 6 - y - h));
    g.fillStyle = "#0a7a4f"; g.beginPath(); g.roundRect(x, y, w, h, 9); g.fill();
    g.strokeStyle = "#fff"; g.lineWidth = 2; g.beginPath(); g.roundRect(x + 5, y + 5, w - 10, h - 10, 6); g.stroke();
    g.textBaseline = "middle"; g.fillStyle = "#fff"; g.textAlign = "left"; g.font = `600 13px ${TEXT}`;
    if (!small) g.fillText("접수가 끝나 이미 떠난 대회", x + 18, y + 24);
    rows.forEach((r, i) => {
      const ry = y + pad + line * (i + .5);
      g.font = `400 ${line * .74}px ${DISPLAY}`; g.textAlign = "left"; g.fillText(r.name.replace(" 10km", ""), x + 18, ry);
      g.fillStyle = "#ffe14a"; g.textAlign = "right"; g.fillText(`${r.daysAgo}일 전${small ? " 떠남" : ""}`, x + w - 18, ry); g.fillStyle = "#fff";
    });
  }

  runner({ race, gap, i, passed }, time) {
    const { g, W } = this, k = near(gap), h = (this.H * 0.38 * k + 20) * this.zoom;
    const o = this.at(gap, LANES[i % 5] * (0.62 + 0.38 * k));
    const bibW = Math.max(h * 0.42, 72), x = passed ? o.x + Math.sign(LANES[i % 5] || 1) * (k - 1) * W * 0.5 : Math.max(bibW / 2 + 6, Math.min(W - bibW / 2 - 6, o.x));
    const ph = time * (7.6 + race.speed * 1.4) + i * 1.7, y = o.y, up = Math.abs(Math.cos(ph)) * h * .03;
    const limb = (pts, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = "round"; g.beginPath(); pts.forEach(([a, b], n) => g[n ? "lineTo" : "moveTo"](x + a * h, y - up - b * h)); g.stroke(); };
    const skin = SKINS[i % 5], shirt = SHIRTS[i % 5];
    g.fillStyle = "#0000002e"; g.beginPath(); g.ellipse(x, y, h * .17, h * .035, 0, 0, 7); g.fill();
    // 다리: 한쪽이 디디면 다른 쪽 발바닥이 이쪽으로 올라온다
    for (const s of [-1, 1]) {
      const lift = Math.max(0, Math.sin(ph + (s > 0 ? Math.PI : 0))), fy = .035 + lift * .24, ky = .27 + lift * .02;
      limb([[s * .055, .47], [s * .062, ky], [s * (.055 - lift * .012), fy]], h * .062, skin);
      limb([[s * .055, .47], [s * .06, .37]], h * .1, "#1f2937");
      g.fillStyle = lift > .3 ? "#dfe5ea" : "#fff"; g.beginPath();
      g.ellipse(x + s * h * .058, y - up - h * (fy - .008), h * .034, h * (.022 + lift * .032), 0, 0, 7); g.fill();
      g.strokeStyle = shirt; g.lineWidth = h * .01; g.stroke();
    }
    for (const s of [-1, 1]) {
      const sw = Math.sin(ph + (s > 0 ? 0 : Math.PI)) * .045;
      limb([[s * .125, .775], [s * .185, .64 + sw * .4], [s * .14, .6 + sw]], h * .045, skin);
    }
    const P = (a, b) => [x + a * h, y - up - b * h];
    g.fillStyle = shirt; g.beginPath(); g.moveTo(...P(-.06, .84)); g.quadraticCurveTo(...P(-.14, .82), ...P(-.135, .74)); g.lineTo(...P(-.095, .46)); g.lineTo(...P(.095, .46)); g.lineTo(...P(.135, .74)); g.quadraticCurveTo(...P(.14, .82), ...P(.06, .84)); g.fill();
    limb([[0, .82], [0, .88]], h * .055, skin);
    g.fillStyle = ["#3a2a20", "#1d1d22", "#5b3a26", "#1d1d22", "#3a2a20"][i % 5]; g.beginPath(); g.ellipse(...P(0, .94), h * .056, h * .066, 0, 0, 7); g.fill();
    if (i % 2) { const t = Math.sin(ph) * .05; limb([[0, .95], [t * .6, .89], [t, .84]], h * .035, g.fillStyle); }
    else { g.fillStyle = shirt; g.beginPath(); g.ellipse(...P(0, .965), h * .06, h * .045, 0, Math.PI, 0); g.fill(); g.fillRect(x - h * .06, y - up - h * .97, h * .12, h * .016); }
    const L = passed ? 0 : this.lift.get(race.id) ?? 0, e = L * L * (3 - 2 * L), bibH = Math.max(h * .25, 38);
    const back = y - up - h * .665, flag = y - up * .5 - h * 1.06 - bibH / 2;
    const side = Math.sign(LANES[i % 5]), fx = x + (side ? W / 2 + side * Math.max(Math.abs(x - W / 2), bibW + 5) - x : W / 2 - x) * e;
    if (e > .05) limb([[.13, .62], [(fx - x) / h, .62 + (.44 * e)]], 3, "#6b7680");
    this.bib(race, fx, back + (flag - back) * e, bibW, bibH);
  }

  bib(r, x, cy, w, h) {
    const g = this.g, top = cy - h / 2, left = x - w / 2, urgent = r.left === null || r.left <= 14;
    g.fillStyle = "#00000026"; g.beginPath(); g.roundRect(left + 1.5, top + 2.5, w, h, 4); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.roundRect(left, top, w, h, 4); g.fill();
    g.fillStyle = urgent ? "#d62f1f" : "#1656c9"; g.beginPath(); g.roundRect(left, top + h * .66, w, h * .34, [0, 0, 4, 4]); g.fill();
    g.textAlign = "center"; g.textBaseline = "middle";
    const fit = (text, max, font, weight, room) => { let f = max; g.font = `${weight} ${f}px ${font}`; const tw = g.measureText(text).width; if (tw > room) { f *= room / tw; g.font = `${weight} ${f}px ${font}`; } g.fillText(text, x, this.ty); };
    this.ty = top + h * .35; g.fillStyle = "#14181d"; fit(r.short.join(" "), h * .42, DISPLAY, 400, w - 10);
    this.ty = top + h * .84; g.fillStyle = "#fff"; fit(status(r), h * .24, TEXT, 700, w - 8);
    if (h > 46) { g.fillStyle = "#9aa3ab"; for (const a of [left + 5, left + w - 5]) { g.beginPath(); g.arc(a, top + 5, 1.7, 0, 7); g.fill(); } }
  }
}

export const status = r => r.left === null ? "추가 접수 중" : r.left <= 1 ? "곧 마감" : `마감 ${r.left}일 전`;
