// 결과 화면의 주자와 보내기용 배번 그림. 뒤쫓는 버스 장면은 bus.js에 있다.
const FIELD = "#0b7a48", INK = "#10241a", LIME = "#a8d63b", GO = "#ffd426";
export const DISPLAY = '"Do Hyeon","BM Dohyeon","BM DoHyeon OTF","Pretendard","Apple SD Gothic Neo",sans-serif';
const TEXT = '"Pretendard","Apple SD Gothic Neo",sans-serif';

export class Scene {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext("2d"); this.resize(); }
  resize() {
    const d = Math.min(2, devicePixelRatio || 1);
    this.W = this.cv.clientWidth; this.H = this.cv.clientHeight;
    this.cv.width = this.W * d; this.cv.height = this.H * d; this.g.setTransform(d, 0, 0, d, 0, 0);
  }

  // 뒤에서 본 주자 한 사람. (x, y)는 발밑, h는 키(px), ph는 걸음의 위상
  runner(x, y, h, ph) {
    const { g } = this, up = Math.abs(Math.cos(ph)) * h * .03, [light, mid, dark] = ["#ff9a63", "#f0541e", "#9c2f08"], swing = Math.sin(ph), sway = swing * .018;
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
  }
}

// 보내기 좋은 결과 그림: 달리기 배번 한 장. 안전핀 구멍, 초록 머리띠, 가운데 큰 답
export function drawCard(cv, { name, head, big, note, lines, road, cites }) {
  const W = cv.width = 1080, H = cv.height = 1080, g = cv.getContext("2d");
  const fit = (text, x, y, max, room, color, font = DISPLAY, weight = 400) => { let f = max; g.font = `${weight} ${f}px ${font}`; const w = g.measureText(text).width; if (w > room) { f *= room / w; g.font = `${weight} ${f}px ${font}`; } g.fillStyle = color; g.fillText(text, x, y); };
  g.fillStyle = LIME; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? "#fff" : FIELD; const y = 40 + i * 124; g.beginPath(); g.moveTo(-40, y); g.lineTo(W + 40, y - 150); g.lineTo(W + 40, y - 130 + (i % 2 ? 0 : 26)); g.lineTo(-40, y + 14 + (i % 2 ? 0 : 20)); g.fill(); }
  const x = 70, y = 90, w = W - 140, h = H - 180;
  g.fillStyle = "#fff"; g.fillRect(x, y, w, h); g.fillStyle = FIELD; g.fillRect(x, y, w, 170); g.fillStyle = GO; g.fillRect(x, y + h - 120, w, 120);
  for (const px of [x + 34, x + w - 34]) for (const py of [y + 34, y + h - 34]) { g.fillStyle = INK; g.beginPath(); g.arc(px, py, 11, 0, 7); g.fill(); }
  g.textAlign = "center"; g.textBaseline = "middle";
  fit(name, W / 2, y + 90, 100, w - 150, "#fff");
  fit(head, W / 2, y + 222, 46, w - 100, INK, TEXT, 700);
  fit(big, W / 2, y + 345, 220, w - 90, INK);
  fit(note, W / 2, y + 462, 40, w - 100, INK, TEXT, 700);
  if (road) { g.save(); g.translate(x, y + 500); g.scale(1.7, 1.7); g.fillStyle = FIELD; g.fillRect(0, 0, w / 1.7, 165); road(g); g.restore(); }
  const size = Math.min(62, 208 / Math.max(1, lines.length));
  lines.slice(0, 4).forEach((n, i) => fit(n, W / 2, y + 555 + size / 2 + i * size * 1.02, size, w - 120, "#c23a00"));
  fit(cites ? `AI가 인용한 ${cites.n}쪽 중 대회 홈페이지는 ${cites.home}쪽` : "30초 걷고 30초 뛰면 나오는 답", W / 2, y + h - 76, 46, w - 130, INK);
  fit("출처: GenRank.com", W / 2, y + h - 30, 26, w, INK, TEXT, 700);
}

export const status = r => r.label ? r.label : r.left === null ? "추가 접수 중" : r.left <= 1 ? "곧 마감" : `마감 ${r.left}일 전`;
