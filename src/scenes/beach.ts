import * as THREE from 'three';
import { fovV, lerp } from '../optics';
import { Kit, NOISE_GLSL, fbm, frameShot, makeSky, rng, warpedTerrain, type World } from './common';

/** No two groups on this beach sit closer than this. */
export const GAP = 6;
export const BEACH = { x0: -20, x1: 34, z0: -330, z1: 7 };

export interface Spot { x: number; z: number; color: string }

/** Poisson-disc scatter: group zero is the family we photograph. */
export const spots: Spot[] = (() => {
  const R = rng(41), out: Spot[] = [{ x: 0, z: 0, color: '#d8352c' }];
  const cols = ['#e4572e', '#f2b134', '#2a7f9e', '#f6f0e2', '#3a9d8f', '#e88aa0', '#365c9e', '#f3d250', '#d8352c'];
  for (let i = 0; i < 26000; i++) {
    const x = lerp(BEACH.x0, BEACH.x1, R()), z = lerp(BEACH.z0, BEACH.z1, R());
    if (z > -4 && Math.abs(x) < 5) continue;
    if (out.every((s) => (s.x - x) ** 2 + (s.z - z) ** 2 >= GAP * GAP)) out.push({ x, z, color: cols[(R() * cols.length) | 0] });
  }
  return out;
})();
/** Nearest neighbour directly behind the red parasol. */
export const nearestGap = Math.min(...spots.slice(1).map((s) => Math.hypot(s.x, s.z)));

export function sea(shore: number, sandY = 0) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, a: { value: new THREE.Color('#2f8fa6') }, b: { value: new THREE.Color('#8fd0cc') }, h: { value: new THREE.Color('#cfe6ea') }, shore: { value: shore } },
    vertexShader: `varying vec3 w; void main(){ w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
    fragmentShader: `uniform float time,shore; uniform vec3 a,b,h; varying vec3 w; ${NOISE_GLSL}
      void main(){ float d=shore-w.x; float n=fbm(vec2(w.x*.12,w.z*.03)+time*.05);
        vec3 c=mix(b,a,smoothstep(0.,38.,d+n*10.)); c+= (fbm(vec2(w.x*.9+time*.5,w.z*.16))-.5)*.16;
        float edge=d+fbm(vec2(w.z*.06,time*.08))*7.+sin(time*.5)*.8;
        for(int i=0;i<3;i++){ float p=edge-3.-float(i)*8.-n*4.; c=mix(c,vec3(1.,.99,.96),smoothstep(1.1,.0,abs(p))*(.85-float(i)*.25)*step(.35,vn(vec2(w.z*.12+float(i)*9.,time*.12))+.35)); }
        c=mix(c,h,smoothstep(100.,2600.,length(w-cameraPosition))*.75);
        gl_FragColor=vec4(c,smoothstep(.2,2.4,edge));
        #include <colorspace_fragment>
      }`,
    transparent: true,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8000, 12000).rotateX(-Math.PI / 2), mat);
  mesh.position.set(shore - 4000 + 6, sandY + 0.02, -4000);
  return { mesh, uniforms: mat.uniforms };
}

/** Bathers in three poses; skin and swimwear are separate geometries so each can be tinted. */
export function poses() {
  const w = '#ffffff';
  const head = (k: Kit, x: number, y: number, z: number) => k.add(new THREE.SphereGeometry(0.115, 12, 10), w, [x, y, z], [0, 0, 0], [0.92, 1.15, 1]);
  const stand = new Kit(), standW = new Kit(), standH = new Kit();
  stand.limb([-0.11, 0.05, 0], [-0.09, 0.85, 0], 0.055, w, 0.085).limb([0.12, 0.05, 0.06], [0.09, 0.85, 0], 0.055, w, 0.085);
  stand.limb([0, 0.92, 0], [0, 1.34, 0], 0.145, w, 0.17).limb([0, 1.42, 0], [0, 1.52, 0], 0.055, w);
  stand.limb([-0.2, 1.36, 0], [-0.3, 0.86, 0.06], 0.052, w, 0.042).limb([0.2, 1.36, 0], [0.34, 1.05, 0.1], 0.052, w, 0.042);
  head(stand, 0, 1.59, 0);
  standW.limb([0, 0.82, 0], [0, 0.98, 0], 0.175, w, 0.16).limb([-0.09, 0.62, 0], [-0.09, 0.84, 0], 0.1, w).limb([0.1, 0.62, 0.01], [0.09, 0.84, 0], 0.1, w);
  standH.add(new THREE.SphereGeometry(0.125, 12, 8, 0, 7, 0, 1.7), w, [0, 1.62, -0.015], [-0.25, 0, 0], [1, 1.1, 1.05]);
  const sit = new Kit(), sitW = new Kit(), sitH = new Kit();
  sit.limb([0, 0.14, 0], [0, 0.6, -0.06], 0.15, w, 0.165).limb([0, 0.68, -0.06], [0, 0.78, -0.05], 0.05, w);
  sit.limb([-0.1, 0.12, 0.05], [-0.13, 0.46, 0.42], 0.085, w, 0.06).limb([-0.13, 0.46, 0.42], [-0.13, 0.05, 0.68], 0.058, w, 0.045);
  sit.limb([0.1, 0.12, 0.05], [0.13, 0.4, 0.45], 0.085, w, 0.06).limb([0.13, 0.4, 0.45], [0.15, 0.05, 0.75], 0.058, w, 0.045);
  sit.limb([-0.2, 0.62, -0.06], [-0.3, 0.1, -0.22], 0.05, w, 0.04).limb([0.2, 0.62, -0.06], [0.3, 0.1, -0.22], 0.05, w, 0.04);
  head(sit, 0, 0.86, -0.04);
  sitW.limb([0, 0.14, 0], [0, 0.26, -0.01], 0.185, w, 0.165);
  sitH.add(new THREE.SphereGeometry(0.125, 12, 8, 0, 7, 0, 1.7), w, [0, 0.89, -0.055], [-0.25, 0, 0], [1, 1.1, 1.05]);
  const lie = new Kit(), lieW = new Kit(), lieH = new Kit();
  lie.limb([0, 0.15, 0.1], [0, 0.16, -0.36], 0.14, w, 0.15).limb([-0.09, 0.12, 0.2], [-0.12, 0.08, 1.0], 0.08, w, 0.045).limb([0.09, 0.12, 0.2], [0.13, 0.08, 1.0], 0.08, w, 0.045);
  lie.limb([-0.2, 0.16, -0.34], [-0.34, 0.07, 0.14], 0.05, w, 0.04).limb([0.2, 0.16, -0.34], [0.34, 0.07, 0.14], 0.05, w, 0.04);
  head(lie, 0, 0.17, -0.66);
  lieW.limb([0, 0.14, 0.06], [0, 0.13, 0.2], 0.158, w, 0.15);
  lieH.add(new THREE.SphereGeometry(0.125, 12, 8, 0, 7, 0, 1.6), w, [0, 0.18, -0.68], [-1.6, 0, 0]);
  return [stand, standW, standH, sit, sitW, sitH, lie, lieW, lieH].map((k) => k.geometry());
}

export const SKINS = ['#f0c3a0', '#e2ab84', '#c98d63', '#9a6440', '#6d4530', '#f4d0b4'];
export const SUITS = ['#d8352c', '#1f5f8b', '#f2b134', '#2b2b38', '#3a9d8f', '#f3f0e6', '#e0607e', '#6a4c93'];
export const HAIR = ['#3a2a20', '#1f1a1a', '#8a5a30', '#c9a25a', '#5a3a28', '#b9b4ac'];

export interface Person { x: number; z: number; pose: number; ry: number; s: number }

/** One draw call per body part, however many thousand people there are. */
export function crowd(people: Person[], seed: number, scene: THREE.Scene) {
  const R = rng(seed), geos = poses(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (let p = 0; p < 3; p++) {
    const ps = people.filter((x) => x.pose === p);
    [SKINS, SUITS, HAIR].forEach((cols, part) => {
      const im = new THREE.InstancedMesh(geos[p * 3 + part], new THREE.MeshLambertMaterial(), ps.length);
      ps.forEach((x, i) => {
        m.compose(new THREE.Vector3(x.x, 0, x.z), q.setFromAxisAngle(up, x.ry), new THREE.Vector3(x.s, x.s, x.s));
        im.setMatrixAt(i, m);
        im.setColorAt(i, c.set(cols[(R() * cols.length) | 0]));
      });
      im.castShadow = true;
      im.frustumCulled = false;
      scene.add(im);
    });
  }
}

/** Two-tone parasol canopy on a pole. White panels stay white; the others take the instance tint. */
export function parasolParts() {
  const panel = (odd: number) => {
    const k = new Kit();
    for (let i = 0; i < 8; i++)
      if (i % 2 === odd) k.add(new THREE.SphereGeometry(1.55, 4, 7, (i * Math.PI) / 4, Math.PI / 4, 0, 0.86), '#ffffff', [0, 0.98, 0]);
    return k.geometry();
  };
  const pole = new Kit().add(new THREE.CylinderGeometry(0.022, 0.022, 2.5, 8), '#f4ead6', [0, 1.28, 0]).add(new THREE.SphereGeometry(0.05, 8, 6), '#f4ead6', [0, 2.56, 0]).geometry();
  return { tint: panel(0), white: panel(1), pole };
}

export function makeBeachWorld(): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.FogExp2('#dfeaea', 1 / 1500);
  const sky = makeSky({ stops: [[-1, '#e6f0ec'], [5, '#c4e2ea'], [25, '#7fc0dd'], [70, '#3f8fc4']], clouds: 0.75, cloudColor: '#ffffff' });
  scene.add(sky.mesh);
  scene.add(new THREE.HemisphereLight('#e8f5ff', '#d9b98a', 1.9));
  const sun = new THREE.DirectionalLight('#fff1d4', 2.4);
  sun.position.set(20, 38, 18);
  scene.add(sun);

  const a = new THREE.Color('#ecd3a0'), b = new THREE.Color('#dfc08a'), wet = new THREE.Color('#b99b6c'), c = new THREE.Color();
  const sand = new THREE.Mesh(
    warpedTerrain([260, 4200], [130, 420], 2, (x, z) => (fbm(x * 0.35, z * 0.35, 3) - 0.45) * 0.12, (x, z) => c.copy(a).lerp(b, fbm(x * 0.7, z * 0.7, 4) * 1.1).lerp(wet, THREE.MathUtils.smoothstep(-x, 21, 27))),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  scene.add(sand);
  const water = sea(-24);
  scene.add(water.mesh);

  // Promenade wall, town terrace and a far headland give the beach an edge.
  const k = new Kit(), R = rng(8);
  k.box(6, 4, 1400, '#d9cdb8', [43, 1.2, -500]).box(6.6, 0.35, 1400, '#f4ecdd', [43, 3.3, -500]);
  const cols = ['#f3e3cf', '#e9c9b1', '#c9dcdc', '#f6efe2', '#ecd9a5', '#dcb9a8'];
  for (let i = 0; i < 74; i++) {
    const h = 11 + R() * 7, z = 80 - i * 14;
    k.box(12, h, 13, cols[(R() * 6) | 0], [62, h / 2 + 2, z]);
    k.add(new THREE.CylinderGeometry(0.1, Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4), '#7d6a66', [62, h + 4, z], [0, 0, 0], [12.6, 4, 13.4]);
    for (let r = 0; r < 4; r++) for (let j = 0; j < 3; j++) k.box(0.1, 1.7, 1.2, '#5b6c78', [55.95, 4.4 + r * 3, z - 4 + j * 4]);
  }
  scene.add(k.mesh(new THREE.MeshLambertMaterial({ vertexColors: true })));
  const cape = new THREE.Mesh(warpedTerrain([2600, 700], [120, 24], 1, (x, z) => { const u = (z + 2000) / 350, v = THREE.MathUtils.smoothstep(x, -900, 100); return v * 130 * (1 - u * u) * (0.6 + 0.8 * fbm(x * 0.006, z * 0.006, 5)) - 3; }, () => c.set('#7d9a68'), [500, -2000]), new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(cape);

  // The families.
  const people: Person[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pp = parasolParts();
  const lam = () => new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const brolly = spots.filter((_, i) => i === 0 || i % 5 !== 1);
  const pTint = new THREE.InstancedMesh(pp.tint, lam(), brolly.length), pWhite = new THREE.InstancedMesh(pp.white, lam(), brolly.length), pPole = new THREE.InstancedMesh(pp.pole, lam(), brolly.length);
  const shade = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#6b4a2a', transparent: true, opacity: 0.3, depthWrite: false }), brolly.length + 2600);
  const towels = new THREE.InstancedMesh(new THREE.BoxGeometry(0.95, 0.03, 1.9), new THREE.MeshLambertMaterial(), spots.length * 2);
  let sh = 0;
  const shadow = (x: number, z: number, rx: number, rz: number) => { m.makeScale(rx, 1, rz).setPosition(x, 0.075 + (sh % 7) * 0.001, z); shade.setMatrixAt(sh++, m); };
  brolly.forEach((s, i) => {
    const tilt = i === 0 ? 0.06 : (R() - 0.5) * 0.3;
    m.compose(new THREE.Vector3(s.x + (i ? 0.2 : 0.35), 0, s.z - 0.5), q.setFromEuler(e.set((R() - 0.5) * 0.15, R() * 3, tilt)), new THREE.Vector3(1, i ? 0.86 + R() * 0.12 : 0.92, 1));
    for (const o of [pTint, pWhite, pPole]) o.setMatrixAt(i, m);
    pTint.setColorAt(i, c.set(s.color));
    shadow(s.x - 0.6, s.z - 1.2, 1.2, 1.15);
  });
  spots.forEach((s, i) => {
    for (let j = 0; j < 2; j++) {
      const x = s.x - 0.55 + j * 1.2, z = s.z + 0.1, ry = i ? (R() - 0.5) * 0.5 : 0;
      m.compose(new THREE.Vector3(x, 0.07, z), q.setFromEuler(e.set(0, ry, 0)), new THREE.Vector3(1, 1, 1));
      towels.setMatrixAt(i * 2 + j, m);
      towels.setColorAt(i * 2 + j, c.set(SUITS[(R() * SUITS.length) | 0]).lerp(new THREE.Color('#fff'), 0.35));
      const pose = i === 0 ? 1 : R() < 0.25 ? 2 : R() < 0.75 ? 1 : 0;
      if (i === 0 || R() < 0.86) {
        people.push({ x, z, pose, ry: pose === 0 ? R() * 6 : ry + (i ? (R() - 0.5) * 0.8 : 0), s: 0.93 + R() * 0.13 });
        shadow(x - 0.15, z - 0.1, pose === 2 ? 0.4 : 0.42, pose === 2 ? 0.9 : 0.4);
      }
    }
    if (i === 0) {
      people.push({ x: -1.5, z: 0.1, pose: 0, ry: 0.35, s: 1 });
      shadow(-1.75, -0.2, 0.55, 0.3);
    } else if (R() < 0.55) {
      const x = s.x + (R() - 0.5) * 3.4, z = s.z + (R() - 0.5) * 3;
      people.push({ x, z, pose: 0, ry: R() * 6, s: R() < 0.3 ? 0.68 : 0.95 + R() * 0.12 });
      shadow(x - 0.25, z - 0.25, 0.5, 0.3);
    }
  });
  for (let i = 0; i < 90; i++) people.push({ x: -26 - R() * 7, z: 10 - R() * 330, pose: 0, ry: R() * 6, s: 0.7 + R() * 0.3 });
  shade.count = sh;
  for (const o of [pTint, pWhite, pPole, shade, towels]) { o.frustumCulled = false; scene.add(o); }
  crowd(people, 3, scene);

  const mid = new THREE.Vector3(0, 1.1, 0);
  return {
    scene,
    camera,
    measures: { hero: { bottom: new THREE.Vector3(-1.5, 0, 0.1), top: new THREE.Vector3(-1.5, 1.72, 0.1) } },
    update(s) {
      camera.position.set(0, 1.7, s.d);
      const p = s.aspect < 1;
      frameShot(camera, fovV(s.f, s.aspect), s.aspect, mid, lerp(0, p ? 0 : 0.52, s.full), lerp(-0.3, p ? -0.45 : -0.3, s.full), 1.7);
      water.uniforms.time.value = sky.uniforms.time.value = s.t;
    },
  };
}
