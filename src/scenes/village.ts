import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { clamp, fovV, lerp, smooth } from '../optics';
import { Kit, NOISE_GLSL, blob, fbm, frameShot, makeSky, noise, ridged, rng, textured, warpedTerrain, type World } from './common';

export const MOUNTAIN_H = 1085;
export const MOUNTAIN_AWAY = 17300;
export const VILLAGE_H = 45;

/** Ridge lines of the Snowdon massif as seen from the south: [x, dz, height] pairs. */
const RIDGES: [number, number, number, number, number, number][] = [
  [0, 0, 1085, -900, -300, 860], [-900, -300, 860, -2300, -500, 720], [-2300, -500, 720, -4600, -300, 380],
  [0, 0, 1085, 820, 250, 830], [820, 250, 830, 1750, 420, 898], [1750, 420, 898, 2500, 700, 800], [2500, 700, 800, 4300, 1000, 420],
  [0, 0, 1085, -160, 900, 800], [-160, 900, 800, -620, 2000, 747], [-620, 2000, 747, -1200, 3600, 260],
  [0, 0, 1085, 350, -1300, 1065], [350, -1300, 1065, 2600, -1500, 923], [2600, -1500, 923, 5600, -1500, 500],
  [1750, 420, 898, 1500, 2400, 330], [-2300, -500, 720, -2900, 1600, 260],
];

function massif(x: number, dz: number) {
  const wx = x + (fbm(x * 0.0021 + 3, dz * 0.0021, 4) - 0.47) * 420;
  const wz = dz + (fbm(x * 0.0021 + 40, dz * 0.0021 + 9, 4) - 0.47) * 420;
  const near = smooth(0, 500, Math.hypot(x, dz));
  const ux = lerp(x, wx, near), uz = lerp(dz, wz, near);
  let h = 0;
  for (const [x0, z0, h0, x1, z1, h1] of RIDGES) {
    const ax = x1 - x0, az = z1 - z0;
    const t = clamp(((ux - x0) * ax + (uz - z0) * az) / (ax * ax + az * az), 0, 1);
    const dist = Math.hypot(ux - x0 - ax * t, uz - z0 - az * t);
    const crest = lerp(h0, h1, t) - Math.sin(t * Math.PI) * 25;
    h = Math.max(h, crest * Math.exp(-dist / (crest * 1.02))); // steep crests easing into wide valleys
  }
  const rough = smooth(60, 500, h) * near;
  h -= rough * (1 - ridged(x * 0.0035, dz * 0.0035, 5)) * 190;
  h += rough * (fbm(x * 0.011, dz * 0.011, 4) - 0.47) * 90;
  return clamp(h, -20, MOUNTAIN_H);
}

function headland(x: number, z: number) {
  const e = Math.hypot(x / 185, (z + 45) / 105);
  const s = smooth(1.05, 0.35, e);
  return -3 + s * 15 + smooth(40, -60, z) * s * 5 + (fbm(x * 0.05, z * 0.05, 4) - 0.45) * 4 * s;
}

const WALLS = ['#e9b39a', '#f1dba6', '#a4c9cb', '#d9906a', '#f6efe0', '#cdd3a8', '#e2b256', '#f3cdbd', '#efe4cc', '#c97b5c'];
const ROOFS = ['#9c5a42', '#a8674a', '#6b6f78', '#7c5146', '#5f6670'];

function house(k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, wall: string, roof: string, ry: number, hip: boolean) {
  const c = Math.cos(ry), s = Math.sin(ry);
  const at = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  k.box(w, h + 6, d, wall, at(0, h / 2 - 3, 0), [0, ry, 0]);
  k.box(w + 0.5, 0.35, d + 0.5, '#f7f1e4', at(0, h, 0), [0, ry, 0]);
  if (hip) {
    k.add(new THREE.CylinderGeometry(0.02, Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4), roof, at(0, h + 0.17 + w * 0.14, 0), [0, ry, 0], [w + 0.7, w * 0.28, d + 0.7]);
  } else {
    const g = new THREE.CylinderGeometry(1, 1, 1, 3, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(0, -b.min.y, -(b.min.z + b.max.z) / 2).scale(1 / (b.max.x - b.min.x), 1 / (b.max.y - b.min.y), 1 / (b.max.z - b.min.z));
    k.add(g, roof, at(0, h + 0.15, 0), [0, ry, 0], [w + 0.6, d * 0.42, d + 0.8]);
    k.box(0.9, 2.2, 0.9, wall, at(w * 0.3, h + d * 0.36, 0), [0, ry, 0]);
  }
  const cols = Math.max(2, Math.round(w / 2.6)), rows = Math.max(1, Math.floor(h / 3));
  for (let i = 0; i < cols; i++)
    for (let j = 0; j < rows; j++) {
      const wx = ((i + 0.5) / cols - 0.5) * w * 0.92, wy = (j + 0.5) * (h / rows);
      const door = j === 0 && i === (cols >> 1);
      k.box(1.12, door ? 2.3 : 1.65, 0.12, '#fbf6ea', at(wx, door ? 1.15 : wy, d / 2 + 0.02), [0, ry, 0]);
      k.box(0.8, door ? 2.0 : 1.35, 0.14, door ? '#2f6f73' : '#3d4a55', at(wx, door ? 1.0 : wy, d / 2 + 0.05), [0, ry, 0]);
    }
}

function village() {
  const k = new Kit(), R = rng(29);
  const rows: [number, number, number, number][] = [
    // z, count, half-span, height
    [40, 7, 92, 6.5], [18, 8, 104, 7.5], [-8, 8, 98, 8.5], [-36, 6, 70, 8.5],
  ];
  const taken: [number, number][] = [[-14, -20], [34, -22]];
  rows.forEach(([z, n, span, h0], r) => {
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * 2 * span + (R() - 0.5) * 9, zz = z + (R() - 0.5) * 9;
      if (taken.some(([a, b]) => Math.hypot(a - x, b - zz) < 12)) continue;
      const w = 9 + R() * 8, h = h0 * (0.75 + R() * 0.55);
      house(k, x, Math.max(0.8, headland(x, zz) - 0.5), zz, w, h, 7 + R() * 3, WALLS[(i * 3 + r * 4 + ((R() * 3) | 0)) % WALLS.length], ROOFS[(R() * ROOFS.length) | 0], (R() - 0.5) * 0.5, R() < 0.4);
    }
  });
  // The hotel on the quay.
  house(k, -30, 1.6, 57, 34, 8.5, 9, '#faf5ea', '#6b6f78', 0, true);
  house(k, -6, 1.6, 57, 12, 6.5, 8, '#f6ecd6', '#6b6f78', 0, false);
  k.box(150, 3.4, 5, '#a89a86', [-8, 0.2, 64]);
  k.box(150, 0.5, 5.4, '#c9bca5', [-8, 2, 64]);
  for (let i = 0; i < 24; i++) k.box(0.35, 1.1, 0.35, '#f7f1e4', [-80 + i * 6.3, 2.7, 66]);

  // Campanile: its finial defines VILLAGE_H above the water.
  const bx = -14, bz = -20, by = headland(bx, bz) - 1;
  const shaft = VILLAGE_H - by - 11;
  k.box(6, shaft + 4, 6, '#efd9b4', [bx, by + shaft / 2 - 2, bz]);
  for (const y of [0.35, 0.68, 1]) k.box(6.7, 0.6, 6.7, '#fbf4e4', [bx, by + shaft * y, bz]);
  for (let i = 0; i < 3; i++) k.box(0.9, 2.4, 0.2, '#4b4a4c', [bx, by + shaft * (0.2 + i * 0.28), bz + 3.02]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(1.2, 5, 1.2, '#f3dfbd', [bx + x * 2.3, by + shaft + 2.7, bz + z * 2.3]);
  k.box(3.4, 5, 3.4, '#5c5450', [bx, by + shaft + 2.6, bz]);
  k.box(6.6, 0.6, 6.6, '#fbf4e4', [bx, by + shaft + 5.4, bz]);
  k.add(new THREE.CylinderGeometry(1.7, 2, 2.2, 8), '#f3dfbd', [bx, by + shaft + 6.8, bz]);
  k.add(new THREE.SphereGeometry(1.9, 16, 8, 0, 7, 0, 1.57), '#5f8f86', [bx, by + shaft + 7.8, bz]);
  k.add(new THREE.CylinderGeometry(0.05, 0.12, 1.9, 6), '#d8a53c', [bx, VILLAGE_H - 0.95, bz]);

  // Domed pantheon.
  const px = 34, pz = -22, py = headland(px, pz) - 1;
  k.add(new THREE.CylinderGeometry(6.4, 6.4, 9, 8).rotateY(Math.PI / 8), '#f0c2ac', [px, py + 4, pz]);
  k.add(new THREE.CylinderGeometry(6.9, 6.9, 0.7, 24), '#fbf4e4', [px, py + 8.7, pz]);
  k.add(new THREE.CylinderGeometry(5.2, 5.2, 2, 24), '#f7ead6', [px, py + 9.9, pz]);
  k.add(new THREE.SphereGeometry(5.4, 28, 14, 0, 7, 0, 1.57), '#6fa197', [px, py + 10.8, pz]);
  k.add(new THREE.CylinderGeometry(0.9, 1, 1.8, 10), '#fbf4e4', [px, py + 16.8, pz]);
  k.add(new THREE.SphereGeometry(0.95, 12, 8, 0, 7, 0, 1.57), '#d8a53c', [px, py + 17.6, pz]);
  for (let i = 0; i < 6; i++) k.add(new THREE.CylinderGeometry(0.42, 0.46, 7, 10), '#fbf6ea', [px - 4.4 + i * 1.76, py + 4, pz + 8]);
  k.box(11, 1, 3, '#fbf4e4', [px, py + 7.9, pz + 7.4]);
  return k.geometry();
}

export function makeVillageWorld(): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const haze = '#c9cfd6';
  scene.fog = new THREE.FogExp2(haze, 1 / 27000);
  const sky = makeSky({ stops: [[-0.5, '#f3dcc6'], [3, '#e6d3cd'], [12, '#a9c0d2'], [50, '#5d8db4']], clouds: 0.55, cloudColor: '#fff3e6' });
  scene.add(sky.mesh);
  scene.add(new THREE.HemisphereLight('#cfe0f2', '#6d6a55', 1.25));
  const sun = new THREE.DirectionalLight('#ffd9a6', 3);
  sun.position.set(-230, 120, 190);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 90, bottom: -90, near: 10, far: 700 });
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.3;
  scene.add(sun);

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const c = new THREE.Color();
  const C = (s: string) => new THREE.Color(s);
  const grass = C('#7f8a4c'), bracken = C('#8c6b42'), rock = C('#6c6a6c'), rockD = C('#4d4d55'), snow = C('#f7f8fb'), wood = C('#3f5a35'), sand = C('#c8b48c'), stone = C('#8d8474');

  const mount = new THREE.Mesh(
    warpedTerrain([15000, 9000], [460, 300], 1.55, (x, z) => massif(x, z + MOUNTAIN_AWAY), (x, z, h, sl) => {
      const n = fbm(x * 0.006, z * 0.006, 4);
      c.copy(grass).lerp(bracken, smooth(0.35, 0.6, n)).lerp(rock, smooth(260, 620, h + (n - 0.5) * 300)).lerp(rockD, smooth(0.25, 0.5, sl) * smooth(200, 500, h));
      return c.lerp(snow, smooth(560, 860, h + (n - 0.5) * 420 - sl * 260));
    }, [0, -MOUNTAIN_AWAY + 300]),
    textured(new THREE.MeshLambertMaterial({ vertexColors: true }), 95, 1.5, 0.75),
  );
  scene.add(mount);

  // Lower hills step back toward the mountain.
  const hills: [number, number, number, number, string][] = [[-1500, 62, 0.0021, 420, '#4e6a3f'], [-3600, 130, 0.0011, 900, '#5e7748'], [-7000, 215, 0.0007, 1500, '#6f7f55'], [-11500, 300, 0.0005, 2200, '#76805f']];
  hills.forEach(([z0, h, f, depth, col], i) => {
    const base = C(col), alt = C('#8a7a4c');
    const g = warpedTerrain([26000, depth], [420, 26], 1.6, (x, z) => {
      const u = (z - z0) / (depth / 2);
      const dip = 1 - 0.45 * Math.exp(-((x / (1500 + i * 700)) ** 2));
      return Math.max(-2, h * dip * (0.45 + 0.95 * fbm(x * f + i * 31 + 90, z * f + i * 3, 6)) * (1 - u * u) + (noise(x * 0.05, z * 0.05) - 0.5) * 7 * (i < 2 ? 1 : 0));
    }, (x, z) => c.copy(base).lerp(alt, smooth(0.4, 0.65, fbm(x * 0.004 + i, z * 0.004, 4)) * 0.6), [0, z0]);
    scene.add(new THREE.Mesh(g, textured(new THREE.MeshLambertMaterial({ vertexColors: true }), [16, 24, 40, 60][i], 1.5, 1.1)));
  });

  const land = new THREE.Mesh(warpedTerrain([560, 330], [150, 100], 1, headland, (x, z, h, sl) => c.copy(h < 1.2 ? sand : wood).lerp(stone, smooth(0.12, 0.3, sl)).lerp(grass, fbm(x * 0.1, z * 0.1, 3) * 0.4), [0, -40]), mat);
  land.receiveShadow = true;
  scene.add(land);

  const town = new THREE.Mesh(village(), mat);
  town.castShadow = town.receiveShadow = true;
  scene.add(town);

  const R = rng(77), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const greens = ['#4b6b38', '#5d7d3f', '#3c5a37', '#6e8445', '#8a8a45'];
  [blob(2, 5), blob(5, 5), blob(9, 5)].forEach((g) => {
    const t = new THREE.InstancedMesh(g, textured(new THREE.MeshLambertMaterial(), 1.3, 2.2, 1.0), 260);
    let i = 0;
    while (i < t.count) {
      const x = (R() - 0.5) * 350, z = -130 + R() * 190;
      const h = headland(x, z);
      const inTown = Math.abs(x) < 108 && z > -44;
      if (h < 2.5 || (inTown && R() < 0.82)) continue;
      const s = inTown ? 1.5 + R() * 1.3 : 2 + R() * 2.2;
      m.compose(new THREE.Vector3(x, h - 0.6, z), q.setFromEuler(e.set(0, R() * 6, 0)), new THREE.Vector3(s, s * (1 + R() * 0.35), s));
      t.setMatrixAt(i, m);
      t.setColorAt(i++, c.set(greens[(R() * greens.length) | 0]));
    }
    t.castShadow = t.receiveShadow = true;
    scene.add(t);
  });
  const cyp = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 9, 12).scale(1, 4.6, 1).translate(0, 4.2, 0), new THREE.MeshLambertMaterial({ color: '#2f4a33' }), 26);
  for (let i = 0; i < cyp.count; i++) {
    const x = (R() - 0.5) * 190, z = -40 + R() * 80;
    m.makeScale(0.9, 0.9 + R() * 0.5, 0.9).setPosition(x, headland(x, z) - 0.5, z);
    cyp.setMatrixAt(i, m);
  }
  cyp.castShadow = true;
  scene.add(cyp);

  // Estuary: a true planar reflection, broken up by ripples.
  const water = new Reflector(new THREE.PlaneGeometry(60000, 40000), {
    textureWidth: 1024,
    textureHeight: 1024,
    multisample: 2,
    shader: {
      name: 'Estuary',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, time: { value: 0 }, deep: { value: C('#7f97a3') } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 w;
        void main(){ vUv=textureMatrix*vec4(position,1.); w=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec3 deep; uniform float time; varying vec4 vUv; varying vec3 w; ${NOISE_GLSL}
        void main(){
          vec2 uv=vUv.xy/vUv.w; float dist=length(w-cameraPosition);
          // ripple in screen space so it neither shimmers nor vanishes at long range
          vec2 r=vec2(uv.x*90.,uv.y*420.);
          float n=vn(r+vec2(time*.25,time*.9))-.5, n2=vn(r*vec2(.35,.5)-time*.3)-.5;
          vec2 o=vec2(n*.004+n2*.004,n*.014+n2*.014);
          vec3 c=texture2D(tDiffuse,uv+o).rgb*.5+texture2D(tDiffuse,uv+o*2.2+vec2(0.,.006)).rgb*.5;
          float near=smoothstep(140.,8.,dist);
          c=mix(c,deep,.2+.35*near); c+=smoothstep(.36,.5,n)*.035;
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }`,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0, 18800);
  scene.add(water);

  const mid = new THREE.Vector3(0, 0, 0);
  return {
    scene,
    camera,
    measures: {
      village: { bottom: new THREE.Vector3(-14, 0, -20), top: new THREE.Vector3(-14, VILLAGE_H, -20) },
      mountain: { bottom: new THREE.Vector3(0, 0, -MOUNTAIN_AWAY), top: new THREE.Vector3(0, MOUNTAIN_H, -MOUNTAIN_AWAY) },
    },
    update(s) {
      camera.position.set(0, 2.2, s.d);
      const p = s.aspect < 1;
      frameShot(camera, fovV(s.f, s.aspect), s.aspect, mid, lerp(0, p ? 0 : 0.4, s.full), lerp(-0.62, p ? -0.7 : -0.72, s.full), 2.2);
      ((water.material as THREE.ShaderMaterial).uniforms.time.value as number) = s.t;
      sky.uniforms.time.value = s.t;
    },
  };
}
