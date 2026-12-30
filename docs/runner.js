// 첫 화면의 여는 장면: 뛰는 사람을 뒤에서 보다가 시야가 앞으로 돌아 뒤쫓는 회수차를 비추고, 뒷거울 시점으로 들어간다.
export const CUT = 5.6; // 초
export const ease = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeRunner(T, sc) {
  const mat = (color, roughness = .75) => new T.MeshStandardMaterial({ color, roughness });
  const skin = mat(0xc98d68), shirt = mat(0xb5e23c, .55), dark = mat(0x18262b), shoe = mat(0xf4f6f2, .5), hair = mat(0x17120f);
  const c = document.createElement("canvas"); c.width = 128; c.height = 96; const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, 128, 96); g.fillStyle = "#0b6b46"; g.fillRect(0, 0, 128, 18); g.fillStyle = "#10241a"; g.font = "900 50px sans-serif"; g.textAlign = "center"; g.fillText("10K", 64, 76);
  const map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; const bib = new T.MeshStandardMaterial({ map, roughness: .9 });
  const put = (to, geo, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); to.add(o); return o; };
  const joint = (to, x, y) => { const o = new T.Group(); o.position.set(x, y, 0); to.add(o); return o; };
  const limb = (to, r, len, m) => put(to, new T.CapsuleGeometry(r, len, 6, 12), m, 0, -len / 2);
  const body = () => {
    const all = new T.Group(), top = joint(all, 0, .94), legs = [], arms = [];
    const chest = put(top, new T.CapsuleGeometry(.17, .3, 8, 18), shirt, 0, .3); chest.scale.set(1.12, 1, .74);
    put(top, new T.CapsuleGeometry(.155, .06, 6, 16), dark, 0, .02).scale.z = .85;
    for (const s of [-1, 1]) put(top, new T.PlaneGeometry(.24, .18), bib, 0, .3, s * .135).rotation.y = s < 0 ? Math.PI : 0;
    put(top, new T.CylinderGeometry(.05, .06, .12, 10), skin, 0, .6); put(top, new T.SphereGeometry(.118, 20, 16), skin, 0, .74).scale.y = 1.15;
    put(top, new T.SphereGeometry(.128, 20, 12, 0, 7, 0, 1.75), hair, 0, .77, -.012).rotation.x = -.35;
    for (const s of [-1, 1]) {
      const hip = joint(all, s * .095, .92), knee = joint(hip, 0, -.42), arm = joint(top, s * .23, .47), elbow = joint(arm, 0, -.27);
      limb(hip, .085, .2, dark); limb(hip, .068, .38, skin); limb(knee, .052, .36, skin); put(knee, new T.CapsuleGeometry(.05, .15, 6, 10), shoe, 0, -.42, .05).rotation.x = Math.PI / 2;
      limb(arm, .062, .1, shirt); limb(arm, .046, .24, skin); limb(elbow, .04, .22, skin);
      if (s < 0) { put(elbow, new T.BoxGeometry(.08, .16, .015), dark, 0, -.29, .02); put(elbow, new T.PlaneGeometry(.07, .14), new T.MeshBasicMaterial({ color: 0xffd426 }), 0, -.29, .03); } // 휴대폰
      legs.push([hip, knee]); arms.push([arm, elbow]);
    }
    sc.add(all); return { all, top, legs, arms };
  };
  const two = [body(), body()]; two[1].all.scale.y = -1; // 젖은 길에 비친 모습
  const lamp = new T.PointLight(0xffe2ae, 0, 9, 1.4); lamp.position.set(0, 1.9, -2.6); sc.add(lamp); // 등을 비추는 불빛
  const at = new T.Vector3(), look = new T.Vector3();
  return {
    hide() { for (const b of two) b.all.visible = false; lamp.intensity = 0; },
    // t초의 자세와 카메라 자리
    pose(t, clock, cam) {
      const turn = ease(1.5, 3, t), go = ease(3.8, 5.3, t), a = Math.PI + (.3 - Math.PI) * turn, r = 3.1 - .5 * turn, p = clock * 8.5;
      two.forEach(({ all, top, legs, arms }, k) => {
        all.visible = t < 5.2; all.position.set(-1 * ease(3.6, 4.5, t), (k ? -1 : 1) * Math.abs(Math.cos(p)) * .05, 5 * ease(3.7, 5.4, t)); top.rotation.set(.13, Math.sin(p) * .12, 0);
        [0, 1].forEach(i => { const q = p + i * Math.PI, f = Math.sin(q); legs[i][0].rotation.x = -.2 - f * .75; legs[i][1].rotation.x = .3 + 1.35 * Math.max(0, Math.cos(q)); arms[i][0].rotation.set(.15 + f * .65, 0, (i ? 1 : -1) * .16); arms[i][1].rotation.x = -1.55; });
      });
      lamp.intensity = 14 * (1 - turn);
      at.set(Math.sin(a) * r, 2.15 - .55 * turn, Math.cos(a) * r).lerp(look.set(0, 1.5, 0), go); cam.position.copy(at);
      look.set(0, 1.05, 2 - 4 * turn).lerp(at.set(0, 1.18, -10), go); cam.lookAt(look);
    },
  };
}
