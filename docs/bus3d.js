// 뒷거울 속 장면을 입체로 그린다: 해 뜨기 전 비 젖은 도로. 모형과 질감은 모두 코드로 만든다.
// three.js(MIT)를 받지 못하면 null을 돌려주고, bus.js가 납작한 그림을 그대로 쓴다.
import { DISPLAY } from "./scene.js";
import { makeRunner } from "./runner.js";
import { hm } from "./walk.js";

export async function make3d(calm) {
  let T, buses = []; try { T = await import("https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js"); } catch { return null; }
  let re; try { re = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); } catch { return null; }
  let fine = Math.min(1.5, devicePixelRatio || 1); re.setPixelRatio(fine); re.toneMapping = T.ACESFilmicToneMapping; re.toneMappingExposure = 1.15;
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(74, 1, .1, 400), HAZE = 0x2b3a3a; sc.fog = new T.Fog(HAZE, 14, 130);
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const tex = (w, h, paint, rep) => { const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"), w, h); const t = new T.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(...rep); } t.anisotropy = 8; return t; };
  const color = t => { t.colorSpace = T.SRGBColorSpace; return t; };
  const add = (geo, mat, x, y, z, to = sc) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); to.add(m); return m; };

  // 하늘: 위는 남은 밤, 지평선은 해 뜨기 직전
  const sky = color(tex(8, 256, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); [[0, "#07131a"], [.22, "#0f2c38"], [.34, "#2f5358"], [.41, "#8a7a62"], [.455, "#ee8f4c"], [.5, "#ffd694"], [.52, "#4a4a42"], [1, "#0a100e"]].forEach(([p, c]) => a.addColorStop(p, c)); g.fillStyle = a; g.fillRect(0, 0, w, h); }));
  const dome = new T.Mesh(new T.SphereGeometry(300, 24, 48), new T.MeshBasicMaterial({ map: sky, side: T.BackSide, fog: false })); sc.add(dome);
  const env = new T.Scene(); env.add(dome.clone());
  sc.environment = new T.PMREMGenerator(re).fromScene(env).texture; sc.environmentIntensity = 1.1;
  sc.add(new T.HemisphereLight(0x9fc4cc, 0x1a1c18, .9)); const front = new T.DirectionalLight(0xffc48a, 1.1); front.position.set(2, 6, 8); sc.add(front);

  // 젖은 아스팔트: 뒤집힌 장면이 반투명한 길 아래로 비친다. 웅덩이일수록 더 투명하다
  const LOOP = 24, noise = (g, w, h, n, r, c) => { for (let i = 0; i < n; i++) { const x = rnd() * w, y = rnd() * h, s = r * (.3 + rnd()); for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s); q.addColorStop(0, c); q.addColorStop(1, c.slice(0, 7) + "00"); g.fillStyle = q; g.fillRect(x + dx - s, y + dy - s, s * 2, s * 2); } } };
  const wet = tex(256, 512, (g, w, h) => { g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, w, h); noise(g, w, h, 30, 58, "#707070b0"); for (let i = 0; i < 9000; i++) { const v = 150 + rnd() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * w, rnd() * h, 1.4, 1.4); } }, [1, 400 / LOOP]);
  const road = add(new T.PlaneGeometry(10.4, 400), new T.MeshStandardMaterial({ color: 0x141b1a, roughness: .5, metalness: 0, alphaMap: wet, bumpMap: wet, bumpScale: 3, transparent: true }), 0, 0, 12); road.rotation.x = -Math.PI / 2; road.renderOrder = 2;
  const under = add(new T.PlaneGeometry(10.4, 400), new T.MeshBasicMaterial({ color: 0x1c2524 }), 0, -14, 12); under.rotation.x = -Math.PI / 2;
  // 빠를수록 길이 번진다
  const smear = tex(256, 64, (g, w, h) => { g.fillStyle = "#000"; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,236,200,${rnd() * .5})`; g.fillRect(rnd() * w, 0, .6 + rnd() * 2, h); } });
  const blur = add(new T.PlaneGeometry(10.4, 40), new T.MeshBasicMaterial({ map: smear, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }), 0, .02, -16); blur.rotation.x = -Math.PI / 2; blur.renderOrder = 4;
  const moving = []; // [물체, 간격, 개수에 따른 처음 자리]
  const line = new T.MeshBasicMaterial({ color: 0xc9d3cc }), lineGeo = new T.BoxGeometry(.13, .01, 3);
  for (const x of [-1.55, 1.55]) for (let i = 0; i < 17; i++) moving.push([add(lineGeo, line, x, .012, 0), 102, i * 6]);
  const curb = new T.MeshStandardMaterial({ color: 0x68736c, roughness: .8 }); for (const s of [-1, 1]) { add(new T.BoxGeometry(.3, .2, 400), curb, s * 5.3, .06, 12); add(new T.BoxGeometry(9, .16, 400), new T.MeshStandardMaterial({ color: 0x232d29, roughness: .9 }), s * 9.9, .06, 12); }

  const glowTex = tex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); [[0, "#ffffff"], [.12, "#ffffffc0"], [.35, "#ffffff38"], [1, "#ffffff00"]].forEach(([p, c]) => q.addColorStop(p, c)); g.fillStyle = q; g.fillRect(0, 0, 128, 128); });
  const glow = (c, size, op, to, x, y, z, h = size) => { const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: c, opacity: op, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.scale.set(size, h, 1); s.position.set(x, y, z); s.renderOrder = 5; to.add(s); return s; };
  // 버스 밑 그림자
  const shade = tex(64, 128, (g, w, h) => { g.filter = "blur(7px)"; g.fillStyle = "#000"; g.fillRect(12, 12, w - 24, h - 24); });
  // 가로등과 불 켜진 건물
  const steel = new T.MeshStandardMaterial({ color: 0x2c3735, roughness: .5, metalness: .6 }), lampMat = new T.MeshBasicMaterial({ color: 0xffd9a0 });
  for (let i = 0; i < 12; i++) { const p = new T.Group(), s = i % 2 ? 1 : -1; add(new T.CylinderGeometry(.06, .09, 7, 8), steel, s * 6, 3.5, 0, p); add(new T.BoxGeometry(1.7, .08, .1), steel, s * 5.2, 7, 0, p); add(new T.BoxGeometry(.7, .08, .24), lampMat, s * 4.5, 6.94, 0, p); glow(0xffb866, 3.2, .6, p, s * 4.5, 6.9, .1); const r = glow(0xffa850, 1.1, .34, p, s * 4.3, -4.6, 0, 8); r.renderOrder = 1; sc.add(p); moving.push([p, 120, i * 10]); }
  const win = [0, 1, 2].map(() => color(tex(64, 128, (g, w, h) => { g.fillStyle = "#0c1615"; g.fillRect(0, 0, w, h); for (let y = 4; y < h - 4; y += 9) for (let x = 4; x < w - 4; x += 8) { const v = rnd(); g.fillStyle = v < .2 ? "#ffd48c" : v < .27 ? "#bfe3ea" : "#15221f"; g.fillRect(x, y, 5, 5); } })));
  for (let i = 0; i < 26; i++) { const w = 6 + rnd() * 6, h = 9 + rnd() * rnd() * 34, s = i % 2 ? 1 : -1, b = add(new T.BoxGeometry(w, h, 9), new T.MeshBasicMaterial({ map: win[i % 3] }), s * (12 + w / 2 + rnd() * 5), h / 2, 0); moving.push([b, 156, i * 6]); }

  /* 버스: 앞 유리에 하늘이 비치고, 행선지판과 전조등이 스스로 빛난다 */
  const PAINT = [0xff5410, 0xf5b400, 0x2f9ad0];
  const slab = (w, h, d, r, bevel = .05) => { const s = new T.Shape(), x = w / 2 - bevel, y = h / 2 - bevel; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y); s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); const g = new T.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 6 }); g.translate(0, 0, -d + bevel); return g; };
  const glass = new T.MeshStandardMaterial({ color: 0x0b1514, roughness: .06, metalness: .85 }), black = new T.MeshStandardMaterial({ color: 0x070a09, roughness: .5 }), chrome = new T.MeshStandardMaterial({ color: 0xc7d0cc, roughness: .2, metalness: 1 });
  const draws = PAINT.map((_, i) => {
    const bus = new T.Group(), paint = new T.MeshPhysicalMaterial({ color: PAINT[i], roughness: .38, metalness: .15, clearcoat: 1, clearcoatRoughness: .12 });
    add(slab(2.44, 2.75, 10, .22, .09), paint, 0, 1.72, 0, bus);
    add(slab(2.2, 1.2, .1, .14), glass, 0, 1.98, .05, bus); // 앞 유리
    for (const s of [-1, 1]) { add(new T.BoxGeometry(.02, .82, 8.6), glass, s * 1.225, 2.1, -4.9, bus); for (let k = 0; k < 6; k++) add(new T.BoxGeometry(.03, .82, .09), paint, s * 1.226, 2.1, -1.6 - k * 1.45, bus); }
    const sign = document.createElement("canvas"); sign.width = 512; sign.height = 104; const g2 = sign.getContext("2d"), st = color(new T.CanvasTexture(sign));
    const letter = b => { g2.fillStyle = "#050807"; g2.fillRect(0, 0, 512, 104); g2.fillStyle = "#ffcf33"; g2.font = `400 82px ${DISPLAY}`; g2.textBaseline = "middle"; g2.textAlign = "left"; g2.fillText(b.short[0], 26, 56); g2.textAlign = "right"; g2.fillText("회수차", 488, 56); g2.fillStyle = "#05080766"; for (let y = 0; y < 104; y += 4) g2.fillRect(0, y, 512, 1.3); st.needsUpdate = true; };
    add(new T.PlaneGeometry(2.1, .43), new T.MeshBasicMaterial({ map: st, toneMapped: false }), 0, 2.83, .012, bus);
    add(new T.BoxGeometry(2.46, .26, .16), black, 0, .5, .04, bus); add(new T.BoxGeometry(1.5, .05, .04), chrome, 0, 1.12, .03, bus);
    const pc = document.createElement("canvas"); pc.width = 256; pc.height = 64; const g = pc.getContext("2d"), plate = color(new T.CanvasTexture(pc)), limit = b => { g.fillStyle = "#e9efe9"; g.fillRect(0, 0, 256, 64); g.fillStyle = "#10241a"; g.font = '800 38px "Apple SD Gothic Neo",sans-serif'; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(b.limit ? `제한 ${hm(b.limit)}` : "제한시간 못 찾음", 128, 34, 240); plate.needsUpdate = true; }; add(new T.PlaneGeometry(.92, .23), new T.MeshBasicMaterial({ map: plate, color: 0xbfc7c1 }), 0, .87, .03, bus);
    for (const s of [-1, 1]) {
      for (const z of [-2, -7.6]) { const w = add(new T.CylinderGeometry(.47, .47, .3, 18), black, s * 1.05, .47, z, bus); w.rotation.z = Math.PI / 2; }
      add(new T.CylinderGeometry(.5, .5, .1, 18), black, s * 1.02, .47, -.35, bus).rotation.z = Math.PI / 2;
      add(slab(.52, .24, .06, .08, .02), new T.MeshBasicMaterial({ color: 0xfff3d2, toneMapped: false }), s * .86, .87, .05, bus);
      add(new T.BoxGeometry(.05, .05, .32), black, s * 1.3, 2.35, .16, bus); add(slab(.2, .5, .1, .06, .02), black, s * 1.42, 2.15, .32, bus); // 뒷거울
      const wiper = add(new T.BoxGeometry(.03, .8, .02), black, s * .42, 1.75, .12, bus); wiper.rotation.z = s * .55; bus.userData[`w${s}`] = wiper;
    }
    // 운전석 불빛에 비친 기사
    const dim = new T.MeshBasicMaterial({ color: 0x3a3128 }); const man = new T.Shape(); man.moveTo(-.34, 0); man.quadraticCurveTo(-.33, .27, -.1, .32); man.lineTo(-.08, .38); man.quadraticCurveTo(-.17, .46, -.14, .58); man.lineTo(-.19, .6); man.lineTo(-.15, .7); man.quadraticCurveTo(0, .78, .15, .7); man.lineTo(.19, .6); man.lineTo(.14, .58); man.quadraticCurveTo(.17, .46, .08, .38); man.lineTo(.1, .32); man.quadraticCurveTo(.33, .27, .34, 0); add(new T.ShapeGeometry(man), dim, -.55, 1.42, .104, bus);
    const low = bus.clone(); low.scale.y = -1.18; low.children.find(m => m.material?.map === st).material = new T.MeshBasicMaterial({ color: 0x8a6a1c }); sc.add(bus, low); // 길에 비친 모습
    const lamps = [-1, 1].map(s => glow(0xfff0cc, 1.5, .85, bus, s * .86, .87, .2)); [-1, 1].forEach(s => { const k = glow(0xffe2a8, .7, .75, bus, s * .86, -.95, .2, 3.4); k.renderOrder = 1; });
    const beam = add(new T.PlaneGeometry(3.2, 9), new T.MeshBasicMaterial({ map: glowTex, color: 0xffdf9e, transparent: true, opacity: .3, blending: T.AdditiveBlending, depthWrite: false }), 0, .03, 3.6, bus); beam.rotation.x = -Math.PI / 2; beam.renderOrder = 4;
    const dark = add(new T.PlaneGeometry(3.5, 12), new T.MeshBasicMaterial({ map: shade, transparent: true, opacity: .85, depthWrite: false }), 0, .015, -4.8, bus); dark.rotation.x = -Math.PI / 2; dark.renderOrder = 3;
    return { bus, low, lamps, beam, set(b) { letter(b); limit(b); } };
  });

  // 비와 바퀴 물보라
  const RAIN = 420, drops = new Float32Array(RAIN * 6), seeds = Array.from({ length: RAIN }, () => [(rnd() - .5) * 13, rnd() * 9, -.8 - rnd() * 24, 9 + rnd() * 4]);
  const rg = new T.BufferGeometry(); rg.setAttribute("position", new T.BufferAttribute(drops, 3)); const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: 0xcfe2e0, transparent: true, opacity: .26 })); rain.frustumCulled = false; rain.renderOrder = 6; sc.add(rain);
  const MIST = 150, mp = new Float32Array(MIST * 3), mist = Array.from({ length: MIST }, (_, i) => ({ b: i % 3, s: i % 2 ? 1 : -1, t: rnd(), a: rnd(), c: rnd() }));
  const mg = new T.BufferGeometry(); mg.setAttribute("position", new T.BufferAttribute(mp, 3)); const spray = new T.Points(mg, new T.PointsMaterial({ map: glowTex, color: 0xd8e2d8, size: .55, transparent: true, opacity: .2, depthWrite: false })); spray.frustumCulled = false; spray.renderOrder = 5; sc.add(spray);

  const runner = makeRunner(T, sc), ahead = moving.map(([m]) => { const c = m.clone(); sc.add(c); return c; }); // 여는 장면에서만 보이는 앞쪽 길
  let cw = 0, ch = 0;
  return { set(list) { buses = list; const paint = () => list.forEach(b => draws[b.lane].set(b)); paint(); document.fonts?.load(`82px "Do Hyeon"`, list.map(b => b.short[0]).join("") + "회수차").then(paint, () => {}); }, draw(W, H, { dist, pace, clock, cut }) {
    if (cw !== W || ch !== H) { re.setSize(cw = W, ch = H, false); cam.aspect = W / H; cam.fov = Math.min(78, 2 * Math.atan(.52 / Math.min(1.1, W / H)) * 57.3); cam.updateProjectionMatrix(); }
    const close = Math.max(0, ...buses.map(b => b.gap > -3 ? 1 - Math.abs(b.gap) / 5 : 0)), quake = calm ? 0 : close * close * .035;
    cam.position.set(Math.sin(clock * 41) * quake + (calm ? 0 : Math.sin(dist * 2.24) * .02), 1.5 + Math.sin(clock * 53) * quake + (calm ? 0 : Math.abs(Math.sin(dist * 4.49)) * .05 * Math.min(1, pace / 6)), 0); cam.lookAt(0, 1.18, -10);
    if (cut === undefined) runner.hide(); else runner.pose(cut, clock, cam);
    moving.forEach(([m, loop, at], i) => { m.position.z = 6 - (at + dist) % loop; ahead[i].visible = cut < 5; ahead[i].position.copy(m.position).z += loop; });
    wet.offset.y = -dist / LOOP % 1 * -1; blur.material.opacity = calm ? 0 : Math.min(.42, pace / 8 * .3 + close * .18);
    draws.forEach(d => { d.bus.visible = d.low.visible = false; });
    buses.forEach(b => {
      const i = b.lane, d = draws[i], x = (i - 1) * 3.1, z = i === 1 ? -b.gap - 2.3 * Math.exp(-Math.max(0, b.gap) / 2.5) : -b.gap, show = b.gap > (i === 1 ? 0 : -11.5) && b.gap < 120, near = Math.max(0, 1 - b.gap / 12);
      d.bus.visible = d.low.visible = show; d.bus.position.set(x, calm ? 0 : Math.sin(clock * 17 + i) * .008, z); d.low.position.set(x, 0, z);
      const blink = b.gap < 6 && b.gap > -1 && Math.floor(clock * 5) % 2 ? 1.5 : 1; for (const l of d.lamps) { l.scale.setScalar((1.3 + near * 1.3) * blink); l.material.opacity = .7 + near * .3; } d.beam.material.opacity = .22 + near * .25 * blink;
      for (const s of [-1, 1]) d.bus.userData[`w${s}`].rotation.z = .55 * Math.cos(clock * 2.6 + i) + s * .1;
    });
    seeds.forEach(([x, y, z, v], i) => { const h = 8 - (y + clock * v) % 8, k = i * 6; drops[k] = x; drops[k + 1] = h; if (cut < 5 && i % 2) z = -z; drops[k + 2] = z; drops[k + 3] = x + .02; drops[k + 4] = h + .3; drops[k + 5] = z - .05 * Math.min(1, pace / 6); }); rg.attributes.position.needsUpdate = true;
    mist.forEach((m, i) => { const b = buses.find(x => x.lane === m.b), t = (m.t + clock * 1.3) % 1; mp[i * 3] = (m.b - 1) * 3.1 + m.s * (1.15 + t * .5 + m.a * .2); mp[i * 3 + 1] = b && b.gap > -11 && b.gap < 60 ? .1 + t * (.35 + m.c * .5) : -50; mp[i * 3 + 2] = -(b?.gap ?? 0) - .2 - t * 1.6; }); mg.attributes.position.needsUpdate = true;
    re.render(sc, cam); return re.domElement;
  }, coarse() { // 느린 휴대폰에서는 덜 곱게 그린다
    if (fine > .75) re.setPixelRatio(fine = Math.max(.75, fine * .75));
  } };
}
