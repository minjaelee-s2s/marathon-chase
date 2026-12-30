// 뒤쫓는 회수차. 휴대폰 화면이 뒷거울이고, 버스는 대회의 제한시간에 맞는 속도로 실제 거리(m)만큼 따라온다.
import { DISPLAY } from "./scene.js";

const INK = "#10241a", GO = "#ffd426", NEAR = 6;
export const PAINT = ["#ff7a45", "#ffd426", "#5bb8e6"]; // 왼쪽, 가운데, 오른쪽 버스
const near = z => NEAR / (NEAR + Math.max(.6 - NEAR, z));

export class Mirror {
  constructor(canvas, calm) {
    this.cv = canvas; this.g = canvas.getContext("2d"); this.calm = calm; this.buses = []; this.slow = 0; this.resize();
    import("./bus3d.js").then(m => m.make3d(calm)).then(s => { this.stage = s; s?.set(this.buses); this.ready?.(); }, () => {});
  }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1); this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = this.W * d; this.cv.height = this.H * d; this.g.setTransform(d, 0, 0, d, 0, 0);
  }
  set(buses) { this.buses = buses; buses.forEach((b, i) => { b.lane = buses.length === 1 ? 1 : buses.length === 2 ? i * 2 : i; }); this.stage?.set(buses); }
  // full이면 화면 전체, 아니면 거울 테두리를 두른다. talk는 지금 AI의 추천 문장을 말하는 버스, top은 말풍선 자리
  draw({ dist, pace, clock, dt, full, talk, top = 18, cut }) {
    const { g, W, H, stage } = this, round = [44, 44, 30, 30]; if (!W || !H) return; // 숨어 있는 동안
    g.clearRect(0, 0, W, H); g.save(); if (!full) { g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, round); g.clip(); }
    if (stage) {
      g.drawImage(stage.draw(W, H, { dist, pace, clock, cut }), 0, 0, W, H);
      this.slow = dt > .045 ? this.slow + dt : Math.max(0, this.slow - dt); if (this.slow > 2) { stage.coarse(); this.slow = 0; }
      if (!this.calm) for (const b of this.buses) this.glare(b);
    } else this.flat(dist);
    if (talk?.why?.length) this.talk(talk, top);
    if (!full) { g.fillStyle = "#dfe8e2"; g.fillRect(0, H - 32, W, 32); this.label(cut < 1.6 ? "10km를 뛰는 나" : cut < 3.8 ? `지금 신청되는 대회 ${this.buses.length}곳의 회수차가 쫓아옵니다` : "회수차: 제한시간보다 늦은 사람을 태우는 차", W / 2, H - 18, 15, INK, W - 60); }
    g.restore();
    if (!full) { g.lineWidth = 6; g.strokeStyle = "#dfe8e2"; g.beginPath(); g.roundRect(3, 3, W - 6, H - 6, round); g.stroke(); }
  }
  // 바로 앞까지 온 버스의 불빛에 눈이 부시다
  glare(b) {
    const { g, W, H } = this, mid = b.lane === 1, a = b.gap > -1 && b.gap < 2.5 ? (1 - Math.abs(b.gap) / 2.5) * (mid ? .95 : .6) : 0; if (!a) return;
    const x = W / 2 + (b.lane - 1) * W * .62, y = H * .62, q = g.createRadialGradient(x, y, 0, x, y, W * (mid ? 1.1 : .75));
    q.addColorStop(0, `rgba(255,246,222,${a})`); q.addColorStop(.35, `rgba(255,226,170,${a * .45})`); q.addColorStop(1, "rgba(255,210,140,0)");
    g.globalCompositeOperation = "lighter"; g.fillStyle = q; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "source-over";
  }
  // 입체 그림을 받는 동안, 또는 받지 못했을 때의 그림
  flat(dist) {
    const { g, W, H } = this, hy = H * .36, floor = H * .9, lane = W * .6, at = (z, side) => { const k = near(z); return [W / 2 + lane * side * k, hy + (floor - hy) * k, k]; };
    g.fillStyle = "#17353c"; g.fillRect(0, 0, W, hy); g.fillStyle = "#c98a58"; g.fillRect(0, hy - 14, W, 15); g.fillStyle = "#1c2524"; g.fillRect(0, hy, W, H);
    const quad = (a, b, z1, z2, c) => { g.fillStyle = c; g.beginPath(); for (const [z, s] of [[z1, a], [z1, b], [z2, b], [z2, a]]) g.lineTo(...at(z, s).slice(0, 2)); g.fill(); };
    quad(-1.56, 1.56, -3, 900, "#0d1514"); for (const s of [-.5, .5]) for (let z = -5 + dist % 5; z < 90; z += 5) quad(s - .012, s + .012, Math.max(-3, z), Math.max(-3, z + 2.4), "#c9d3cc");
    for (const b of [...this.buses].sort((a, c) => c.gap - a.gap)) if (b.gap > -4.9) {
      const [x, y, k] = at(b.gap, b.lane - 1), w = W * .54 * k, h = w * 1.2, box = (a, c, ww, hh, color) => { g.fillStyle = color; g.fillRect(x + (a - .5) * w, y - h + c * h, ww * w, hh * h); };
      box(.08, .93, .2, .08, "#000"); box(.72, .93, .2, .08, "#000"); box(0, 0, 1, .96, PAINT[b.lane]); box(.07, .05, .86, .19, "#000"); box(.07, .28, .86, .36, "#17352a");
      for (const a of [.08, .79]) box(a, .73, .13, .09, "#fff2b8"); this.label(`${b.short[0]} 회수차`, x, y - h * .85, w * .14, GO, w * .82);
    }
  }
  label(t, x, y, f, color, room) { const g = this.g; g.font = `400 ${f}px ${DISPLAY}`; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x, y, room); }
  // 앞지르는 버스가 AI의 추천 문장을 말한다
  talk(b, y) {
    const { g, W, H } = this, small = H < 360, f = small ? 14 : 18, lh = small ? 17 : 23, w = Math.min(W - 32, 480), x = (W - w) / 2, said = b.say ?? b.why[0], lines = [""]; g.font = `400 ${f}px ${DISPLAY}`;
    if (small) y = 10;
    for (const word of `“${said.text}”`.split(" ")) { if (g.measureText(lines.at(-1) + word).width > w - 32) lines.push(""); lines[lines.length - 1] += word + " "; }
    const h = lines.length * lh + (small ? 28 : 42), tx = Math.max(x + 34, Math.min(x + w - 34, W / 2 + W * .6 * (b.lane - 1) * near(b.gap)));
    g.fillStyle = "#fff"; g.fillRect(x, y, w, h); g.beginPath(); g.moveTo(tx - 10, y + h); g.lineTo(tx + 10, y + h); g.lineTo(tx, y + h + 14); g.fill();
    g.fillStyle = INK; g.textAlign = "left"; g.textBaseline = "middle"; lines.forEach((t, i) => g.fillText(t, x + 16, y + lh * .9 + i * lh));
    g.font = `700 ${small ? 12 : 13}px "Pretendard","Apple SD Gothic Neo",sans-serif`; g.fillText(`${said.who}, ${b.name}에 대한 답변`, x + 16, y + h - (small ? 11 : 17), w - 32);
  }
}

// 버스마다 왼쪽, 가운데, 오른쪽에서 들린다. 가까울수록 크고 또렷해서 화면을 보지 않아도 거리를 안다.
export class Engine {
  constructor(ctx) {
    this.ctx = ctx; const out = this.out = ctx.createDynamicsCompressor(); this.main = ctx.createGain(); out.connect(this.main).connect(ctx.destination);
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = buf.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) d[i] = v = v * .96 + (Math.random() * 2 - 1) * .12;
    this.v = [0, 1, 2].map(i => {
      const gain = ctx.createGain(), low = ctx.createBiquadFilter(), noise = ctx.createBufferSource(), shake = ctx.createOscillator(), depth = ctx.createGain(), body = ctx.createGain(), hz = 92 - i * 11;
      gain.gain.value = 0; low.type = "lowpass"; noise.buffer = buf; noise.loop = true; shake.frequency.value = 13 - i; depth.gain.value = .35; body.gain.value = .65; shake.connect(depth).connect(body.gain);
      for (const [type, f] of [["sawtooth", hz], ["square", hz * 1.505]]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(low); o.start(); }
      noise.connect(low); low.connect(body).connect(gain).connect(this.pan(i)); noise.start(); shake.start(); return { gain, low };
    });
  }
  pan(i) { const p = this.ctx.createStereoPanner(); p.pan.value = (i - 1) * .9; p.connect(this.out); return p; }
  // z(m)만큼 뒤에 있다. 멀리 앞서갔거나 없으면 조용하다
  set(i, z, t = this.ctx.currentTime) { const k = z < -4.8 || z > 60 ? 0 : near(Math.abs(z)); this.v[i].gain.gain.setTargetAtTime(k * k * .5, t, .08); this.v[i].low.frequency.setTargetAtTime(160 + 1500 * k * k, t, .08); }
  tone(hz, to, type, at, len, loud) { const o = this.ctx.createOscillator(), a = this.ctx.createGain(); o.type = type; o.frequency.value = hz; a.gain.setValueAtTime(loud, at); a.gain.exponentialRampToValueAtTime(.001, at + len); o.connect(a).connect(to); o.start(at); o.stop(at + len); }
  horn(i, t = this.ctx.currentTime) { const p = this.pan(i); for (const at of [0, .28]) for (const hz of [311, 392]) this.tone(hz, p, "sawtooth", t + at, .24, .16); }
  ding(t = this.ctx.currentTime) { [784, 1047].forEach((hz, n) => this.tone(hz, this.out, "sine", t + n * .13, .4, .25)); }
}
