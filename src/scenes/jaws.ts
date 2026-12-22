import * as THREE from 'three';
import { fovV, lerp } from '../optics';
import { Kit, blob, fbm, frameShot, makeSky, rng, textured, warpedTerrain, type World } from './common';
import { crowd, parasolParts, type Person } from './beach';

export const HUT_X = 4.6;
export const HUTS = 16;
export const HUT_STEP = 3.6;
export const HUT_Z0 = -4;

const HUT_COLS = ['#d8493a', '#f1ead9', '#2f7f93', '#f0b93c', '#7fb3a6', '#e79a86', '#33527e'];

function chief() {
  const k = new Kit();
  const skin = '#d9a07c', shade = '#c4876a', navy = '#26354a', hair = '#3b2a20';
  const S = (r: number, w = 32, h = 24) => new THREE.SphereGeometry(r, w, h);
  // torso and shirt
  k.limb([0, 0.42, 0.02], [0, 0.86, -0.1], 0.2, navy, 0.2);
  k.limb([-0.17, 0.88, -0.1], [0.17, 0.88, -0.1], 0.105, navy);
  k.add(new THREE.TorusGeometry(0.085, 0.028, 10, 24), '#e9e2cf', [0, 0.975, -0.075], [1.25, 0, 0]);
  // arms out along the chair
  for (const s of [-1, 1]) {
    k.limb([s * 0.24, 0.88, -0.1], [s * 0.33, 0.6, -0.04], 0.075, navy, 0.066);
    k.limb([s * 0.33, 0.6, -0.04], [s * 0.31, 0.57, 0.28], 0.056, skin, 0.042);
    k.add(S(0.055, 16, 12), skin, [s * 0.31, 0.572, 0.33], [0, 0, 0], [0.95, 0.6, 1.25]);
    for (let i = 0; i < 4; i++) k.limb([s * 0.31 + (i - 1.5) * 0.022, 0.578, 0.37], [s * 0.31 + (i - 1.5) * 0.024, 0.545, 0.415], 0.0125, skin);
  }
  // legs
  for (const s of [-1, 1]) k.limb([s * 0.11, 0.38, 0.1], [s * 0.15, 0.5, 0.52], 0.1, '#b9a67f', 0.075).limb([s * 0.15, 0.5, 0.52], [s * 0.15, 0.08, 0.68], 0.07, '#b9a67f', 0.055);
  // neck and head
  k.limb([0, 0.93, -0.09], [0, 1.08, -0.055], 0.062, shade, 0.058);
  k.add(S(0.118), skin, [0, 1.2, -0.03], [0, 0, 0], [0.9, 1.16, 1]);
  k.add(S(0.078), skin, [0, 1.113, -0.005], [0, 0, 0], [0.95, 0.74, 1.0]);
  // hair: cap plus side-parted fringe
  k.add(S(0.127), hair, [0, 1.232, -0.052], [0, 0, 0], [0.93, 1.06, 0.98]);
  k.add(S(0.06), hair, [0.03, 1.318, 0.035], [0.35, 0, -0.25], [1.45, 0.5, 0.75]);
  for (const s of [-1, 1]) {
    k.add(S(0.026, 14, 10), shade, [s * 0.108, 1.195, -0.03], [0, 0, 0], [0.5, 1.3, 0.9]);
    k.box(0.018, 0.075, 0.04, hair, [s * 0.103, 1.225, -0.008]);
    // eyes, wide open
    k.add(S(0.021, 18, 14), '#fbf8f2', [s * 0.042, 1.212, 0.073], [0, 0, 0], [1.12, 0.92, 0.6]);
    k.add(S(0.0092, 14, 10), '#2d5063', [s * 0.041, 1.212, 0.083], [0, 0, 0], [1, 1, 0.5]);
    k.add(S(0.005, 10, 8), '#111', [s * 0.041, 1.212, 0.0868], [0, 0, 0], [1, 1, 0.5]);
    // spectacles
    k.add(new THREE.TorusGeometry(0.034, 0.0034, 8, 32), '#3a2d22', [s * 0.043, 1.207, 0.096], [0, s * 0.12, 0], [1.08, 0.92, 1]);
    k.limb([s * 0.079, 1.215, 0.09], [s * 0.108, 1.215, -0.02], 0.003, '#3a2d22');
    k.limb([s * 0.022, 1.262, 0.082], [s * 0.066, 1.258, 0.072], 0.0066, hair, 0.005);
  }
  k.limb([-0.01, 1.212, 0.099], [0.01, 1.212, 0.099], 0.003, '#3a2d22');
  // nose, mouth just parting
  k.limb([0, 1.2, 0.086], [0, 1.163, 0.108], 0.011, skin, 0.0165);
  k.add(S(0.017, 18, 12), '#5a2320', [0, 1.112, 0.0735], [0, 0, 0], [1.35, 0.72, 0.35]);
  k.limb([-0.022, 1.1255, 0.074], [0.022, 1.1255, 0.074], 0.0052, '#b06a58');
  k.limb([-0.016, 1.0985, 0.073], [0.016, 1.0985, 0.073], 0.0058, '#b87362');
  return k.geometry();
}

function deckChair() {
  const k = new Kit(), wood = '#b98a56';
  for (const s of [-1, 1]) {
    k.limb([s * 0.33, 0.03, 0.55], [s * 0.33, 1.06, -0.36], 0.018, wood);
    k.limb([s * 0.36, 0.03, -0.42], [s * 0.36, 0.52, 0.42], 0.018, wood);
    k.box(0.055, 0.025, 0.72, wood, [s * 0.35, 0.535, 0.06]);
  }
  k.limb([-0.35, 1.06, -0.36], [0.35, 1.06, -0.36], 0.018, wood);
  const cols = ['#f4ecd8', '#e6a92e', '#f4ecd8', '#1d7a86', '#f4ecd8', '#e6a92e', '#f4ecd8'];
  const pts: [number, number][] = [[1.06, -0.36], [0.8, -0.27], [0.55, -0.16], [0.36, -0.02], [0.32, 0.2], [0.36, 0.42]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [y0, z0] = pts[i], [y1, z1] = pts[i + 1];
    const len = Math.hypot(y1 - y0, z1 - z0) + 0.01, a = Math.atan2(z1 - z0, y1 - y0);
    cols.forEach((c, j) => k.add(new THREE.BoxGeometry(0.09, len, 0.008), c, [(j - 3) * 0.09, (y0 + y1) / 2, (z0 + z1) / 2 - 0.02], [a, 0, 0]));
  }
  return k.geometry();
}

export function makeJawsWorld(): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.FogExp2('#cfe2e2', 1 / 420);
  const sky = makeSky({ stops: [[-1, '#e9efe2'], [6, '#bfdfe0'], [28, '#6fb4c6'], [70, '#2f7f9e']], clouds: 0.8, cloudColor: '#fffdf4' });
  scene.add(sky.mesh);
  scene.add(new THREE.HemisphereLight('#e8f6ff', '#d7b98c', 1.7));
  const sun = new THREE.DirectionalLight('#fff0d2', 2.5);
  sun.position.set(-16, 24, 17);
  sun.target.position.set(0, 0, -16);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 90 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.012;
  scene.add(sun, sun.target);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const a = new THREE.Color('#efd6a4'), b = new THREE.Color('#dcbb84'), g = new THREE.Color('#93a76a'), c = new THREE.Color();
  const height = (x: number, z: number) => {
    const back = THREE.MathUtils.smoothstep(-z, 66, 130) + THREE.MathUtils.smoothstep(Math.abs(x), 12, 60) * THREE.MathUtils.smoothstep(-z, 0, 40);
    return (fbm(x * 0.6, z * 0.6, 3) - 0.45) * 0.09 + Math.min(1.4, back) * 11 * fbm(x * 0.03 + 3, z * 0.03, 4);
  };
  const sand = new THREE.Mesh(warpedTerrain([900, 900], [260, 260], 2.2, height, (x, z, h) => c.copy(a).lerp(b, fbm(x * 0.9, z * 0.9, 4)).lerp(g, THREE.MathUtils.smoothstep(h, 1.4, 4) * 0.9)), mat);
  sand.receiveShadow = true;
  scene.add(sand);

  // Boardwalk between the huts: planks give the eye something to measure depth with.
  const k = new Kit(), R = rng(19);
  for (let i = 0; i < 150; i++) k.box(2.3, 0.05, 0.38, ['#b7946a', '#a98660', '#c3a27a'][(R() * 3) | 0], [0, 0.05, -2.6 - i * 0.42]);
  for (let i = 0; i < HUTS; i++)
    for (const s of [-1, 1]) {
      const x = s * HUT_X, z = HUT_Z0 - i * HUT_STEP, col = HUT_COLS[(i * 2 + (s > 0 ? 3 : 0)) % HUT_COLS.length], w = 2.2, h = 2.15;
      k.box(2.5, 0.22, w + 0.3, '#c9b08a', [x, 0.12, z]);
      for (let j = 0; j < 8; j++) k.box(2.1, h, w / 8 - 0.012, j % 2 ? '#f6efe0' : col, [x, 0.2 + h / 2, z - w / 2 + (w / 8) * (j + 0.5)]);
      // gable facing the walk
      const tri = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, 0.85)]);
      k.add(new THREE.ExtrudeGeometry(tri, { depth: 2.1, bevelEnabled: false }).translate(0, 0, -1.05), col, [x, 0.2 + h, z], [0, Math.PI / 2, 0]);
      const rl = Math.hypot(w / 2, 0.85) + 0.22, ra = Math.atan2(0.85, w / 2);
      for (const t of [-1, 1]) k.box(2.5, 0.07, rl, '#5f6b70', [x, 0.2 + h + 0.44, z + (t * w) / 4 + t * 0.05], [t * ra, 0, 0]);
      k.box(0.05, 1.75, 0.85, '#f8f3e6', [x - s * 1.06, 1.08, z]);
      k.box(0.06, 1.62, 0.7, col === '#f1ead9' ? '#2f7f93' : col, [x - s * 1.075, 1.05, z]);
    }
  // bunting poles
  for (let i = 0; i < 9; i++) {
    const z = -3 - i * 7;
    for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(0.035, 0.045, 3.9, 8), '#f6efe0', [s * 2.6, 1.95, z]);
    for (let j = 0; j < 13; j++) {
      const u = j / 12, x = lerp(-2.6, 2.6, u), y = 3.82 - Math.sin(u * Math.PI) * 0.42;
      k.add(new THREE.CircleGeometry(0.17, 3).rotateZ(-Math.PI / 2), HUT_COLS[j % 7], [x, y - 0.1, z]);
    }
  }
  const town = k.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), true);
  scene.add(town);

  const man = new THREE.Mesh(chief(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
  const chair = new THREE.Mesh(deckChair(), mat);
  for (const o of [man, chair]) { o.castShadow = o.receiveShadow = true; scene.add(o); }

  const people: Person[] = [
    { x: -1.5, z: -9, pose: 0, ry: 0.4, s: 1 }, { x: 0.9, z: -15, pose: 0, ry: 2.8, s: 0.98 }, { x: 1.5, z: -15.4, pose: 0, ry: 3.3, s: 0.65 },
    { x: -0.7, z: -26, pose: 0, ry: 0, s: 1 }, { x: 0.7, z: -38, pose: 0, ry: 3, s: 1 }, { x: 2.5, z: -6.2, pose: 1, ry: -0.5, s: 1 }, { x: -2.7, z: -19, pose: 1, ry: 0.6, s: 1 },
  ];
  crowd(people, 6, scene);
  const pp = parasolParts();
  [[-2.9, -5.8, '#d8493a'], [3.0, -12.4, '#f0b93c'], [-3, -22, '#2f7f93']].forEach(([x, z, col]) => {
    const g3 = new THREE.Group();
    const side = THREE.DoubleSide;
    for (const [geo, color] of [[pp.tint, col], [pp.white, '#fff'], [pp.pole, '#fff']] as [THREE.BufferGeometry, string][]) {
      const o = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side }));
      o.castShadow = true;
      g3.add(o);
    }
    g3.position.set(x as number, 0, z as number);
    g3.scale.setScalar(0.82);
    scene.add(g3);
  });

  const t = new THREE.InstancedMesh(blob(4), textured(new THREE.MeshLambertMaterial({ color: '#6f8f58' }), 0.8, 2.4, 1.0), 130);
  const m = new THREE.Matrix4();
  for (let i = 0; i < t.count; i++) {
    const x = (R() - 0.5) * 260, z = -90 - R() * 90, s = 2 + R() * 4.5;
    m.makeScale(s * 1.2, s, s).setPosition(x, height(x, z) - 0.4, z);
    t.setMatrixAt(i, m);
  }
  scene.add(t);

  const head = new THREE.Vector3(0, 1.17, 0);
  return {
    scene,
    camera,
    measures: { man: { bottom: new THREE.Vector3(0, 1.06, 0), top: new THREE.Vector3(0, 1.36, 0) } },
    update(s) {
      camera.position.set(0, 1.28, s.d);
      const p = s.aspect < 1;
      frameShot(camera, fovV(s.f, s.aspect), s.aspect, head, lerp(0, p ? 0 : 0.42, s.full), lerp(0.02, p ? -0.35 : -0.02, s.full), 0.8);
      sky.uniforms.time.value = s.t;
    },
  };
}
