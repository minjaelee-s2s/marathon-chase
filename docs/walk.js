// 결과 맨 위의 10km 길. 먼저 뛰다가 대회 표지판부터 걸으면 제한시간에 맞는다. 배번 그림에도 같은 길을 그린다.
import { DISPLAY, Scene } from "./scene.js";
import { down } from "./game.js";

const INK = "#10241a", LANE = ["#ff7a45", "#ffd426", "#5bb8e6"], WIDE = 36;
export const hm = min => { const m = Math.round(min); return m < 60 ? `${m}분` : `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ""}`; };

// 길 위 km 지점의 좌표. r은 꺾이는 반지름이고, 0이면 곧은 길이다. y는 맨 아래 길의 높이
function at(km, { x, y, w, r }) {
  const s = w - 2 * r, turn = Math.PI * r; let d = km / 10 * (r ? 3 * s + 2 * turn : w);
  if (!r || d <= s) return [x + r + d, y];
  if ((d -= s) <= turn) return [x + r + s + Math.sin(d / r) * r, y - r + Math.cos(d / r) * r];
  if ((d -= turn) <= s) return [x + r + s - d, y - 2 * r];
  if ((d -= s) <= turn) return [x + r - Math.sin(d / r) * r, y - 3 * r + Math.cos(d / r) * r];
  return [x + r + d - turn, y - 4 * r];
}

// stops: [{ name, lane, km }], km은 걸어도 되는 거리(늦으면 음수). me는 주자가 있는 곳(km)
// race: 5초 재생 중이면 { time, cars: [회수차가 있는 km], caught: [나를 앞지른 차례] }. 표지판이 회수차를 따라간다
export function drawRoad(g, box, stops, me, phase, race) {
  const line = (from, to, side, width, color, dash = []) => {
    g.beginPath(); g.lineWidth = width; g.strokeStyle = color; g.setLineDash(dash);
    for (let k = from; ; k = Math.min(to, k + .05)) {
      const [x, y] = at(k, box), [a, b] = at(Math.max(0, k - .01), box), [c, d] = at(Math.min(10, k + .01), box), n = Math.hypot(c - a, d - b);
      g.lineTo(x - (d - b) / n * side, y + (c - a) / n * side); if (k >= to) break;
    }
    g.stroke(); g.setLineDash([]);
  };
  const text = (s, x, y, size, color) => { g.font = `${size}px ${DISPLAY}`; g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, x, y); };
  line(0, 10, 0, WIDE + 6, "#fff"); line(0, 10, 0, WIDE, INK); line(0, 10, 0, 2, "#ffffffb0", [10, 9]);
  const mid = (stops.length - 1) / 2, wide = WIDE / stops.length;
  const set = stops.map((p, i) => ({ ...p, i, from: race ? race.cars[i] : 10 - Math.max(0, Math.min(10, down(p.km))) })).sort((a, b) => a.from - b.from);
  if (!race) for (const p of set) if (p.from < 10) line(p.from, 10, (p.i - mid) * wide, wide - 2, LANE[p.lane]);
  const [ex, ey] = at(10, box); // 결승선
  for (let k = 0; k < 12; k++) { g.fillStyle = (k + (k >> 1)) % 2 ? INK : "#fff"; g.fillRect(ex + k % 2 * 6, ey - WIDE / 2 + (k >> 1) * 6, 6, 6); }
  const low = WIDE / 2 + 15; text("출발", at(0, box)[0] + 14, box.y + low, 16, "#fff"); text("10km", ex - 10, ey + low, 16, "#fff");
  let old, level = 0; const boards = [];
  race?.cars.forEach((km, i) => { const to = Math.max(.6, km), side = (i - mid) * wide; line(to - .6, to, side, wide - 1, LANE[stops[i].lane]); line(to - .5, to - .04, side, wide * .4, INK, [5, 3]); });
  if (race) text(race.time, box.x + box.w / 2, box.y + low + 4, 26, "#fff");
  for (const p of set) {
    const [x, y] = at(p.from, box), late = race ? race.caught.includes(p.i) : p.km < 0, say = race ? p.name + (late ? "에 잡힘" : "") : `${p.name} ${late ? "시간 초과" : p.from === 0 ? "전부 걷기" : p.from === 10 ? "다 뛰기" : `${down(p.km).toFixed(1)}km 걷기`}`;
    g.font = `16px ${DISPLAY}`; const w = g.measureText(say).width + 14, left = Math.max(box.x, Math.min(box.x + box.w - w, x - w / 2));
    level = race ? set.indexOf(p) : old && Math.abs(old.y - y) < 30 && left < old.right + 4 ? level + 1 : 0; old = { y, right: left + w };
    const up = y - 67 - level * 25; g.fillStyle = "#fff"; g.fillRect(x - 1.5, up + 20, 3, y - up - 20);
    boards.push(() => { g.fillStyle = late ? "#c23a00" : LANE[p.lane]; g.fillRect(left, up, w, 23); text(say, left + w / 2, up + 12, 16, late ? "#fff" : INK); });
  }
  const [x, y] = at(me, box); Scene.prototype.runner.call({ g }, x, y + 12, 54, phase);
  for (const draw of boards) draw(); // 기둥과 주자 위에 표지판을 얹는다
}
