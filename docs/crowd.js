// 첫 화면: AI가 인용한 페이지 하나가 주자 한 명. 한꺼번에 출발해 대회 홈페이지, 블로그·카페, 그 밖의 사이트로 갈라진다.
import { DISPLAY } from "./scene.js";

const TEXT = '"Pretendard","Apple SD Gothic Neo",sans-serif', INK = "#10241a";
export const LAST = 7; // 이 시간(초)이 지나면 모두 도착해 멈춘다

export class Crowd {
  constructor({ n, home, blog }) {
    this.n = n; this.home = home;
    this.to = [{ name: "대회 홈페이지", n: home, c: ["#ffec8a", "#ffd426"] }, { name: "블로그·카페", n: blog, c: ["#e2f58f", "#a8d63b"] }, { name: "그 밖의 사이트", n: n - home - blog, c: ["#c4e9f8", "#5bb8e6"] }];
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, slot = [0, 0, 0];
    this.all = this.to.flatMap((d, i) => Array(d.n).fill(i)).map(v => [rnd(), v]).sort((a, b) => a[0] - b[0]).map(([, to], i) => ({ to, i, seat: slot[to]++, a: rnd(), b: rnd(), v: .85 + rnd() * .3, ph: rnd() * 6 }));
  }
  // x, y, w, h: 그릴 자리
  draw(g, x, y, w, h, t) {
    const s = Math.max(.6, Math.min(2.2, w / 360, h / 190)), cap = 30 * s, signW = 104 * s, laneH = (h - cap) / 3, rows = Math.max(3, Math.floor((laneH - 10 * s) / (5 * s)));
    const text = (str, px, py, size, color, al = "left", font = DISPLAY, weight = 400) => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = al; g.textBaseline = "middle"; g.fillText(str, px, py); };
    const gate = x + w - signW, all = Math.ceil((h - cap - 12 * s) / (5.2 * s)), wide = Math.ceil(this.n / all), step = Math.min(5.4 * s, w * .3 / wide), pile = Math.min(4.6 * s, (gate - x) * .62 / Math.ceil(this.to[2].n / rows));
    const done = t >= LAST, cnt = [0, 0, 0], mid = i => y + cap + laneH * (i + .5);
    g.fillStyle = INK; g.fillRect(x, y + cap, w, h - cap);
    g.fillStyle = "#ffffff55"; for (const i of [1, 2]) for (let k = x + w * .36; k < gate; k += 16 * s) g.fillRect(k, y + cap + laneH * i - 1, 8 * s, 2);
    if (!done) { g.fillStyle = "#fff"; g.fillRect(x + step * wide + 10 * s, y + cap, 3, h - cap); }
    const list = this.all.map(p => {
      const c = Math.floor(p.i / all), x0 = x + 6 * s + (wide - 1 - c) * step + p.a * 2, y0 = y + cap + 10 * s + (p.i % all) * 5.2 * s + p.b * 2;
      const d = this.to[p.to], x1 = gate - 6 * s - Math.floor(p.seat / rows) * pile - p.a, y1 = mid(p.to) + (p.seat % rows - (Math.min(rows, d.n) - 1) / 2) * 5 * s + 4 * s;
      const k = Math.max(0, Math.min(1, (t - .9 - c * .07 - p.b * .3) / (3.6 / p.v))), e = Math.max(0, Math.min(1, (k - .12) / .5)), f = e * e * (3 - 2 * e);
      if (k === 1) cnt[p.to]++;
      return { x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * f, c: f > .4 ? d.c : ["#fff", "#e4ebe6"], ph: p.ph + t * 15, still: k === 0 || k === 1 };
    }).sort((a, b) => a.y - b.y);
    const u = s * .62;
    for (const p of list) {
      const a = p.still ? .4 : Math.sin(p.ph) * 2.6;
      g.fillStyle = p.c[1]; g.fillRect(p.x - 1 * u - a * u, p.y - 4 * u, 2 * u, 5 * u); g.fillRect(p.x - 1 * u + a * u, p.y - 4 * u, 2 * u, 5 * u);
      g.fillStyle = p.c[0]; g.fillRect(p.x - 2.6 * u, p.y - 11 * u, 5.4 * u, 7.6 * u); g.beginPath(); g.arc(p.x + .8 * u, p.y - 13.4 * u, 2.5 * u, 0, 7); g.fill();
    }
    this.to.forEach((d, i) => {
      const hot = i === 0, top = y + cap + laneH * i + 3 * s, hh = laneH - 6 * s; g.fillStyle = hot ? "#ffd426" : "#fff"; g.fillRect(gate, top, signW, hh);
      text(d.name, gate + 8 * s, top + hh * .3, Math.min(14 * s, hh * .34), INK, "left", TEXT, 800); text(String(cnt[i]), gate + 8 * s, top + hh * .7, Math.min(26 * s, hh * .55), INK);
    });
    text(t < 5 ? `AI가 인용한 ${this.n}쪽이 출발합니다` : `${this.n}쪽 중 대회 홈페이지로 간 건 ${this.home}쪽`, x + Math.max(0, 22 - x), y + cap * .45, 21 * s, t < 5 ? "#fff" : "#ffd426");
  }
}
