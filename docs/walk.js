// 결과의 움직이는 그림: 같은 내가 여러 대회를 동시에 뛴다. 걷는 거리를 끌면 대회마다 완주와 시간 초과가 갈린다.
import { DISPLAY, Scene } from "./scene.js";
import { limitOf, whereAt } from "./game.js";

const TEXT = '"Pretendard","Apple SD Gothic Neo",sans-serif', INK = "#10241a", GO = "#ffd426", STOP = "#c23a00";
export const hm = min => { const m = Math.round(min); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`; };

export class Lanes {
  constructor(canvas) { this.sc = new Scene(canvas); this.sc.bib = () => {}; this.at = 1e9; } // 배번 대신 표지판에 이름을 쓴다
  set(races, me) { this.races = races; this.me = me; this.end = Math.max(...races.map(limitOf)); this.sc.resize(); }
  play(calm) { this.at = calm ? this.end : 0; }
  // 뒤쪽 walk km를 걷는다. 움직이는 중이면 true
  draw(walk, now, dt) {
    const { sc, me, races } = this, { g, W, H } = sc, moving = this.at < this.end, t = this.at = Math.min(this.end, this.at + dt * 42);
    const top = 158, bot = H - 18, yOf = km => bot - (bot - top) * km / 10, col = Math.min(W / races.length, 190), half = Math.min(50, col * .36), run = 10 - walk;
    const text = (s, x, y, size, color, room, font = DISPLAY, weight = 400) => { g.font = `${weight} ${size}px ${font}`; const w = g.measureText(s).width; if (w > room) g.font = `${weight} ${size * room / w}px ${font}`; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, x, y); };
    g.fillStyle = "#0b7a48"; g.fillRect(0, 0, W, H);
    text(`출발하고 ${hm(t)}`, W / 2, 22, 24, GO, W - 30);
    races.forEach((race, i) => {
      const x = W / 2 + (i - (races.length - 1) / 2) * col, limit = limitOf(race), km = whereAt(Math.min(t, limit), walk, me), ok = km > 9.9999, over = t >= limit, shut = over && !ok;
      g.fillStyle = "#fff"; g.fillRect(x - half - 4, top - 10, half * 2 + 8, H); g.fillStyle = INK; g.fillRect(x - half, top - 10, half * 2, H);
      // 이어진 띠는 뛰는 구간, 끊어진 띠는 걷는 구간
      g.fillStyle = "#f0541e"; g.fillRect(x - half, yOf(run), 9, yOf(0) - yOf(run));
      g.fillStyle = GO; for (let k = run; k < 9.99; k += .4) g.fillRect(x - half, yOf(Math.min(10, k + .24)), 9, yOf(k) - yOf(Math.min(10, k + .24)));
      for (let k = 2; k < 10; k += 2) { g.fillStyle = "#ffffff66"; g.fillRect(x + half - 10, yOf(k), 10, 2); text(String(k), x + half - 20, yOf(k) + 1, 14, "#ffffffb0", 20, TEXT, 600); }
      if (shut) { g.fillStyle = STOP; g.fillRect(x - half, yOf(10), half * 2, yOf(km) - yOf(10)); }
      for (let k = 0; k < 12; k++) for (let r = 0; r < 2; r++) { g.fillStyle = (k + r) % 2 ? INK : "#fff"; g.fillRect(x - half + k * half / 6, yOf(10) - 3 + r * 6, half / 6, 6); }
      g.fillStyle = "#fff"; for (const e of [-half - 2, half - 2]) g.fillRect(x + e, 92, 4, top - 90);
      sc.at = () => ({ k: 1, x, y: yOf(km) + (ok ? 24 : 8) }); sc.zoom = 66 / (H * .38 + 20); sc.lift.clear();
      sc.runner({ race: { id: race.id, speed: 1, short: ["", ""], left: 99 }, gap: 0, i: 0, passed: false }, moving && !ok && !over ? now / 1000 * (km > run ? .55 : 1.3) : .18);
      g.fillStyle = shut ? STOP : "#fff"; g.fillRect(x - col / 2 + 4, 42, col - 8, 58);
      const left = limit - (run / me.r + walk / me.w) * 60, short = Math.ceil((10 - km) * 10 - 1e-9) / 10;
      text(race.name, x, 60, 22, shut ? "#fff" : INK, col - 18);
      text(ok ? (left < 1 ? "딱 맞춰 완주" : `${hm(Math.floor(left))} 남기고 완주`) : shut ? `${short.toFixed(1)}km 못 미침` : `제한 ${hm(limit)}`, x, 85, 15, shut ? "#fff" : INK, col - 16, TEXT, 800);
    });
    return moving;
  }
}
