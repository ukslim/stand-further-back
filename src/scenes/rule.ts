import * as THREE from 'three';
import { fovV, lerp } from '../optics';
import { Kit, blob, fbm, frameShot, makeSky, rng, textured, warpedTerrain, type World } from './common';

export const BOX_H = 2.5;
export const BOX_GAP = 40;

/** A red telephone box, 2.5 m tall and 0.92 m square. */
function phoneBox() {
  const red = '#c4161c', dk = '#8e0f14', glass = '#b9d3d6', k = new Kit();
  k.box(0.98, 0.12, 0.98, '#3a3a3c', [0, 0.06, 0]);
  k.box(0.94, 0.16, 0.94, red, [0, 0.2, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.13, 1.85, 0.13, red, [x * 0.395, 1.2, z * 0.395]);
  k.box(0.8, 1.9, 0.8, glass, [0, 1.2, 0]);
  for (let s = 0; s < 4; s++) {
    const a = (s * Math.PI) / 2, c = Math.cos(a), n = Math.sin(a);
    const at = (x: number, y: number, z: number): [number, number, number] => [x * c + z * n, y, -x * n + z * c];
    k.box(0.66, 0.24, 0.04, red, at(0, 0.4, 0.41), [0, a, 0]);
    k.box(0.52, 0.12, 0.02, dk, at(0, 0.4, 0.432), [0, a, 0]);
    k.box(0.66, 0.07, 0.04, red, at(0, 2.02, 0.41), [0, a, 0]);
    for (let i = 1; i < 8; i++) k.box(0.66, 0.022, 0.03, red, at(0, 0.52 + i * 0.185, 0.41), [0, a, 0]);
    for (const x of [-0.2, 0.2]) k.box(0.026, 1.5, 0.03, red, at(x, 1.26, 0.41), [0, a, 0]);
    k.box(0.72, 0.15, 0.03, '#f6f1e2', at(0, 2.17, 0.462), [0, a, 0]);
    for (let i = 0; i < 9; i++) if (i !== 4) k.box(0.034, 0.066, 0.012, '#17171a', at(-0.23 + i * 0.0575, 2.17, 0.478), [0, a, 0]);
    // segmental pediment
    const arc = new THREE.Shape();
    arc.moveTo(-0.48, 0).quadraticCurveTo(0, 0.3, 0.48, 0).lineTo(-0.48, 0);
    k.add(new THREE.ExtrudeGeometry(arc, { depth: 0.05, bevelEnabled: false, curveSegments: 20 }), red, at(0, 2.31, 0.44), [0, a, 0]);
    k.add(new THREE.CircleGeometry(0.045, 20), '#e2b33c', at(0, 2.375, 0.494), [0, a, 0]);
  }
  k.box(0.94, 0.24, 0.94, red, [0, 2.17, 0]);
  k.box(1.0, 0.035, 1.0, red, [0, 2.295, 0]);
  k.add(new THREE.SphereGeometry(0.74, 28, 10, 0, Math.PI * 2, 0, 0.72), red, [0, 1.76, 0]);
  return k.geometry();
}

export function makeRuleWorld(): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.FogExp2('#cfe0e4', 1 / 900);
  const sky = makeSky({ stops: [[-1, '#dcebea'], [6, '#c3dfe6'], [25, '#8fc3dc'], [70, '#4f97c6']], clouds: 0.9, cloudColor: '#fffaf2' });
  scene.add(sky.mesh);
  scene.add(new THREE.HemisphereLight('#dff1ff', '#7d9a5a', 1.7));
  const sun = new THREE.DirectionalLight('#fff0d6', 2.4);
  sun.position.set(-26, 30, 24);
  sun.target.position.set(0, 0, -18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 120 });
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  const a = new THREE.Color('#6f9f45'), b = new THREE.Color('#8fb858'), c = new THREE.Color();
  const height = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 20) - 230) * 0.03 * (0.4 + fbm(x * 0.01, z * 0.01, 3));
  const lawn = new THREE.Mesh(
    // mown stripes run toward the camera and make depth easy to read
    warpedTerrain([2400, 2400], [260, 260], 2.2, height, (x, z) => c.copy(a).lerp(b, fbm(x * 0.3, z * 0.3, 3) * 0.9)),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  lawn.receiveShadow = true;
  scene.add(lawn);

  // Mown stripes every 4 m across the lawn, so distance is countable.
  const stripe = new THREE.InstancedMesh(new THREE.PlaneGeometry(60, 4).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#a6cc68', transparent: true, opacity: 0.4 }), 34);
  const m = new THREE.Matrix4();
  for (let i = 0; i < stripe.count; i++) stripe.setMatrixAt(i, m.makeTranslation(0, 0.012, 130 - i * 8));
  stripe.receiveShadow = true;
  scene.add(stripe);

  const geo = phoneBox();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const near = new THREE.Mesh(geo, mat), far = new THREE.Mesh(geo, mat);
  near.position.set(-1.05, 0, 0);
  far.position.set(1.25, 0, -BOX_GAP);
  for (const o of [near, far]) {
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
  }

  const R = rng(11), q = new THREE.Quaternion(), e = new THREE.Euler();
  const greens = ['#4f7d3c', '#5f8f45', '#3f6b3a', '#7a9f4a'];
  [blob(1), blob(7), blob(13)].forEach((g) => {
    const t = new THREE.InstancedMesh(g, textured(new THREE.MeshLambertMaterial(), 0.9, 2.6, 1.1), 60);
    for (let i = 0; i < t.count; i++) {
      const x = (R() - 0.5) * 460, z = -130 - R() * 90 - Math.abs(x) * 0.1, s = 5 + R() * 6;
      m.compose(new THREE.Vector3(x, 0, z), q.setFromEuler(e.set(0, R() * 6, 0)), new THREE.Vector3(s * 1.1, s * 1.15, s));
      t.setMatrixAt(i, m);
      t.setColorAt(i, c.set(greens[(R() * 4) | 0]));
    }
    t.frustumCulled = false;
    scene.add(t);
  });

  const top = 2.5;
  const mid = new THREE.Vector3(0, 1.25, 0);
  return {
    scene,
    camera,
    measures: {
      near: { bottom: new THREE.Vector3(-1.05, 0, 0), top: new THREE.Vector3(-1.05, top, 0) },
      far: { bottom: new THREE.Vector3(1.25, 0, -BOX_GAP), top: new THREE.Vector3(1.25, top, -BOX_GAP) },
    },
    update(s) {
      camera.position.set(0, 1.6, s.d);
      const p = s.aspect < 1;
      frameShot(camera, fovV(s.f, s.aspect), s.aspect, mid, lerp(0, p ? 0 : 0.5, s.full), lerp(-0.08, p ? -0.35 : -0.05, s.full), 1.6);
      sky.uniforms.time.value = s.t;
    },
  };
}
