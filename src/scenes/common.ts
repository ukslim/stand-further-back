import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

/** What a scene is asked to photograph. */
export interface Shot {
  /** camera-to-subject distance, m */
  d: number;
  /** focal length, mm */
  f: number;
  /** 0 = framed viewfinder, 1 = full-bleed */
  full: number;
  /** viewport aspect ratio */
  aspect: number;
  /** seconds */
  t: number;
  /** moon offset from its default position, radians (finale only) */
  moonX: number;
  moonY: number;
}

/** Something in the picture that can be measured on screen. */
export interface Measure {
  bottom: THREE.Vector3;
  top: THREE.Vector3;
}

export interface World {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(shot: Shot): void;
  measures: Record<string, Measure>;
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x: number, y: number, oct = 5) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise(x, y);
    const nx = x * 1.6 + y * 1.2 + 17.3;
    y = y * 1.6 - x * 1.2 + 9.1;
    x = nx;
    a *= 0.5;
  }
  return s;
}
/** Ridged noise, 0..1, for gullies and crests. */
export function ridged(x: number, y: number, oct = 5) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise(x, y) * 2 - 1);
    s += a * n * n;
    const nx = x * 1.6 + y * 1.2 + 31.7;
    y = y * 1.6 - x * 1.2 + 5.3;
    x = nx;
    a *= 0.5;
  }
  return s;
}

type V3 = [number, number, number];

/** Collects coloured primitives and merges them into one mesh. */
export class Kit {
  private parts: THREE.BufferGeometry[] = [];

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(
      new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)),
    );
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    this.parts.push(g);
    return this;
  }
  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, pos: V3, rot?: V3) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, pos, rot);
  }
  /** Capsule limb between two points. */
  limb(a: V3, b: V3, r: number, color: THREE.ColorRepresentation, r2 = r) {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = va.add(vb).multiplyScalar(0.5);
    this.add(new THREE.CylinderGeometry(r2, r, len, 12, 1, true), color, [mid.x, mid.y, mid.z], [e.x, e.y, e.z]);
    this.add(new THREE.SphereGeometry(r, 12, 8), color, a);
    return this.add(new THREE.SphereGeometry(r2, 12, 8), color, b);
  }
  geometry() {
    const g = mergeGeometries(this.parts)!;
    this.parts = [];
    return g;
  }
  mesh(mat: THREE.Material, shadows = false) {
    const m = new THREE.Mesh(this.geometry(), mat);
    m.castShadow = m.receiveShadow = shadows;
    return m;
  }
}

export const NOISE_GLSL = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<6;i++){ s+=a*vn(p); p=mat2(1.6,-1.2,1.2,1.6)*p+7.1; a*=.5; } return s; }
`;

export interface SkyOpts {
  /** [elevation in degrees, colour], low to high; exactly four stops */
  stops: [number, string][];
  clouds?: number;
  cloudColor?: string;
  stars?: number;
  glow?: string;
}

/** Gradient sky dome that follows the camera. */
export function makeSky(o: SkyOpts) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      e: { value: o.stops.map((s) => THREE.MathUtils.degToRad(s[0])) },
      c: { value: o.stops.map((s) => new THREE.Color(s[1])) },
      clouds: { value: o.clouds ?? 0 },
      cloudColor: { value: new THREE.Color(o.cloudColor ?? '#fff') },
      stars: { value: o.stars ?? 0 },
      glow: { value: new THREE.Color(o.glow ?? '#000') },
      glowDir: { value: new THREE.Vector3(0, 0, -1) },
      time: { value: 0 },
    },
    vertexShader: `varying vec3 vd; void main(){ vd=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `
      uniform float e[4]; uniform vec3 c[4]; uniform float clouds,stars,time; uniform vec3 cloudColor,glow,glowDir; varying vec3 vd;
      ${NOISE_GLSL}
      void main(){
        vec3 d=normalize(vd); float el=asin(clamp(d.y,-1.,1.));
        vec3 col=mix(c[0],c[1],smoothstep(e[0],e[1],el));
        col=mix(col,c[2],smoothstep(e[1],e[2],el)); col=mix(col,c[3],smoothstep(e[2],e[3],el));
        if(clouds>0. && d.y>0.){
          vec2 p=d.xz/(d.y+.12)*1.5+time*.004;
          float n=fbm(p*vec2(.7,1.3)); float a=smoothstep(.5,.78,n)*smoothstep(.0,.12,d.y)*clouds;
          col=mix(col,cloudColor,a);
        }
        if(stars>0. && d.y>0.){
          vec2 g=vec2(atan(d.x,-d.z),el)*120.; vec2 i=floor(g); float h=h21(i);
          vec2 q=fract(g)-.5-(vec2(h21(i+3.),h21(i+8.))-.5)*.7;
          float s=smoothstep(.055,.0,length(q))*step(.9,h)*(h-.9)*10.;
          col+=s*stars*smoothstep(.06,.4,el)*(.75+.25*sin(time*2.+h*900.));
        }
        float ang=length(d-glowDir);
        col+=glow*(exp(-ang*140.)*.5+exp(-ang*22.)*.3+exp(-ang*4.)*.2);
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(h21(gl_FragCoord.xy)-.5)/255.;
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(50000, 48, 32), mat);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (_r, _s, cam) => {
    mesh.position.setFromMatrixPosition(cam.matrixWorld);
    mesh.updateMatrixWorld();
    mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, mesh.matrixWorld);
  };
  return { mesh, uniforms: mat.uniforms };
}

/**
 * Point a level camera down -z and *shift* the lens so `subject` lands at a chosen spot in the
 * frame. Shifting (rather than tilting) keeps verticals vertical and changes nothing about perspective.
 */
export function frameShot(cam: THREE.PerspectiveCamera, fov: number, aspect: number, subject: THREE.Vector3, nx: number, ny: number, eye: number, far = 60000) {
  cam.rotation.set(0, 0, 0);
  cam.fov = THREE.MathUtils.radToDeg(fov);
  cam.aspect = aspect;
  const depth = cam.position.z - subject.z;
  const tv = Math.tan(fov / 2);
  // Nearest thing in frame is the ground at the bottom edge: put the near plane just short of it.
  cam.near = Math.max(0.1, Math.min(depth * 0.3, (0.6 * eye) / (tv * (1.2 + Math.abs(ny)))));
  cam.far = far;
  cam.updateProjectionMatrix();
  const sx = (subject.x - cam.position.x) / depth / (tv * aspect);
  const sy = (subject.y - cam.position.y) / depth / tv;
  cam.projectionMatrix.elements[8] = sx - nx;
  cam.projectionMatrix.elements[9] = sy - ny;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
  cam.updateMatrixWorld(true);
}

/** Terrain grid whose cells are fine near the centre and coarse at the edges. */
export function warpedTerrain(size: [number, number], seg: [number, number], pow: number, height: (x: number, z: number) => number, color: (x: number, z: number, h: number, slope: number) => THREE.Color, center: [number, number] = [0, 0]) {
  const g = new THREE.PlaneGeometry(2, 2, seg[0], seg[1]);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const w = (u: number) => Math.sign(u) * Math.abs(u) ** pow;
  for (let i = 0; i < p.count; i++) {
    const x = center[0] + (w(p.getX(i)) * size[0]) / 2;
    const z = center[1] + (w(p.getZ(i)) * size[1]) / 2;
    p.setXYZ(i, x, height(x, z), z);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) color(p.getX(i), p.getZ(i), p.getY(i), 1 - n.getY(i)).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Adds fine procedural relief to a Lambert material: leaves, scree, heather. `size` is in metres. */
export function textured<T extends THREE.MeshLambertMaterial>(mat: T, size: number, bump: number, tone: number): T {
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wp=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wp=instanceMatrix*wp;
        #endif
        vW=(modelMatrix*wp).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vW;
        float h31(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
        float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
                     mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
        float relief(vec3 p){ p/=${size.toFixed(3)}; return .62*vn3(p)+.46*vn3(p*2.3+9.)+.28*vn3(p*5.1+4.)+.14*vn3(p*11.3); }`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        { float e=${(size * 0.12).toFixed(3)}, r0=relief(vW);
          vec3 g=vec3(relief(vW+vec3(e,0,0)),relief(vW+vec3(0,e,0)),relief(vW+vec3(0,0,e)))-r0;
          // fade the relief once it is finer than a pixel
          float px=length(fwidth(vW))/${size.toFixed(3)}; float k=1.-smoothstep(.25,1.4,px);
          normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*${bump.toFixed(3)}*k);
          diffuseColor.rgb*=1.+(r0-.72)*${tone.toFixed(3)}*k; }`);
  };
  mat.customProgramCacheKey = () => `textured-${size}-${bump}-${tone}`;
  return mat;
}

/** Lumpy foliage blob, radius about 1, resting on y = 0. */
export function blob(seed: number, detail = 9) {
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const g = mergeVertices(ico, 1e-3);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.66 + 0.5 * noise(x * 2.3 + seed + 9, y * 2.3 + z * 1.9 + seed * 3 + 20) + 0.22 * noise(x * 7 + z * 3 + 50, y * 7 - z * 5 + seed + 50);
    p.setXYZ(i, x * k, y * k + 0.75, z * k);
  }
  g.computeVertexNormals();
  return g;
}
