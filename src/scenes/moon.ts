import * as THREE from 'three';
import { MOON_ANGLE, fovV, lerp, smooth } from '../optics';
import { Kit, NOISE_GLSL, blob, fbm, frameShot, makeSky, rng, warpedTerrain, type World } from './common';

export const TREE_H = 10;
const HILL_H = 24;
const HILL_R = 52;

function ground(x: number, z: number) {
  const r = Math.hypot(x, z * 0.9);
  const rough = Math.min(1, r / 300);
  return HILL_H * Math.exp(-((r / HILL_R) ** 2)) + (fbm(x * 0.05, z * 0.05, 3) - 0.45) * 0.5 + (fbm(x * 0.004 + 5, z * 0.004, 3) - 0.45) * 5 * rough;
}

/** The maria, rays and big craters in roughly their true places, painted once into a texture. */
function paintMoon(renderer: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 });
  const mat = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 v; void main(){ v=position.xy; gl_Position=vec4(position.xy,0.,1.); }`,
    fragmentShader: `
      varying vec2 v; ${NOISE_GLSL}
      vec3 ll(float la,float lo){ la=radians(la);lo=radians(lo); return vec3(cos(la)*sin(lo),sin(la),cos(la)*cos(lo)); }
      float mare(vec3 p,float la,float lo,float km,float w){ return 1.-smoothstep(.80,1.12,acos(clamp(dot(p,ll(la,lo)),-1.,1.))/(km/1737.)+w); }
      float crater(vec3 p,float la,float lo,float km){ float a=acos(clamp(dot(p,ll(la,lo)),-1.,1.))/(km/1737.); return exp(-a*a*.5); }
      float rays(vec3 p,float la,float lo,float len,float seed){
        vec3 c=ll(la,lo); float a=acos(clamp(dot(p,c),-1.,1.));
        vec3 e=normalize(cross(vec3(0,1,0),c)),n=cross(c,e); float t=atan(dot(p,n),dot(p,e));
        float r=pow(vn(vec2(t*5.+seed,seed)),3.)+pow(vn(vec2(t*13.+seed,seed+4.)),5.);
        return r*exp(-a/len)*(.6+.6*vn(p.xy*40.)); }
      void main(){
        float r=length(v); vec3 p=vec3(v,sqrt(max(0.,1.-r*r)));
        float w=(fbm(p.xy*3.2+p.z*2.+4.)-.5)*.75+(fbm(p.xy*11.+2.)-.5)*.3;
        float m=0.;
        m=max(m,mare(p,33.,-16.,590.,w)); m=max(m,mare(p,28.,17.5,345.,w*.7)); m=max(m,mare(p,8.5,30.,430.,w));
        m=max(m,mare(p,17.,59.,250.,w*.4)); m=max(m,mare(p,-7.,51.,390.,w)*.95); m=max(m,mare(p,-15.,35.,180.,w*.6)*.9);
        m=max(m,mare(p,-20.,-16.,370.,w)*.85); m=max(m,mare(p,-24.,-39.,215.,w*.5)); m=max(m,mare(p,-9.,-23.,260.,w)*.85);
        m=max(m,mare(p,14.,4.,170.,w)*.8); m=max(m,mare(p,7.,-31.,320.,w)*.8); m=max(m,mare(p,18.,-56.,520.,w)*.95);
        m=max(m,mare(p,42.,-57.,420.,w)*.9); m=max(m,mare(p,2.,-50.,430.,w)*.85);
        for(int i=0;i<14;i++) m=max(m,mare(p,57.-abs(float(i)-6.)*.5,-46.+float(i)*7.,105.,w*1.5+.12)*.4);
        float high=.86+.16*(fbm(p.xy*9.)-.5)+.12*(fbm(p.xy*34.)-.5);
        float low=.47+.22*(fbm(p.xy*5.+9.)-.5)+.07*(vn(p.xy*70.)-.5);
        float a=mix(high,low,m*.92);
        for(int k=0;k<3;k++){ float s=k==0?14.:(k==1?27.:52.); vec2 q=p.xy/(.55+.45*p.z)*s,i=floor(q);
          for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 g=i+vec2(x,y); float h=h21(g+float(k)*19.); if(h<.62) continue;
            float R=.12+.3*fract(h*37.); float dd=length(q-g-.5-(vec2(h21(g+1.),h21(g+2.))-.5)*.7)/R;
            a+=(exp(-pow((dd-1.)*4.,2.))*.07-smoothstep(1.,.5,dd)*.05)*(1.-m*.6); } }
        a+=rays(p,-43.3,-11.2,.42,3.)*.26+rays(p,9.6,-20.,.17,8.)*.3+rays(p,8.1,-38.,.13,5.)*.3;
        a+=crater(p,-43.3,-11.2,48.)*.18-crater(p,-43.3,-11.2,24.)*.1+crater(p,9.6,-20.,60.)*.2+crater(p,8.1,-38.,40.)*.2+crater(p,23.7,-47.4,38.)*.35;
        a-=crater(p,51.6,-9.4,40.)*.25+crater(p,-5.5,-68.,75.)*.28;
        a*=mix(1.,.86,pow(r,6.));
        float edge=1.-smoothstep(.985,1.,r);
        gl_FragColor=vec4(vec3(clamp(a,0.,1.)),edge);
      }`,
  });
  const s = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  s.add(quad);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(s, new THREE.Camera());
  renderer.setRenderTarget(prev);
  mat.dispose();
  return rt.texture;
}

/** A bare, wind-leaned oak grown by recursion, then scaled to exactly TREE_H tall. */
function growTree(seed: number) {
  const R = rng(seed);
  const pos: number[] = [], idx: number[] = [];
  const X = new THREE.Vector3(), Y = new THREE.Vector3();
  const ring = (c: THREE.Vector3, dir: THREE.Vector3, r: number, n: number) => {
    X.set(Math.abs(dir.y) > 0.9 ? 1 : 0, Math.abs(dir.y) > 0.9 ? 0 : 1, 0).cross(dir).normalize();
    Y.crossVectors(dir, X);
    const base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      pos.push(c.x + (X.x * Math.cos(a) + Y.x * Math.sin(a)) * r, c.y + (X.y * Math.cos(a) + Y.y * Math.sin(a)) * r, c.z + (X.z * Math.cos(a) + Y.z * Math.sin(a)) * r);
    }
    return base;
  };
  const branch = (p0: THREE.Vector3, d0: THREE.Vector3, len: number, rad: number, lvl: number) => {
    const n = lvl < 3 ? 9 : lvl < 6 ? 5 : 3;
    const segs = lvl < 2 ? 5 : 3;
    const p = p0.clone(), d = d0.clone();
    let prev = ring(p, d, rad * (lvl === 0 ? 1.7 : 1), n);
    const end = Math.max(0.006, rad * 0.68);
    for (let s = 1; s <= segs; s++) {
      const wob = lvl === 0 ? 0.07 : 0.2;
      d.x += (R() - 0.5) * wob * 2 + 0.012;
      d.y += (R() - 0.5) * wob + (lvl > 1 ? 0.035 : 0);
      d.z += (R() - 0.5) * wob * 2;
      d.normalize();
      p.addScaledVector(d, len / segs);
      const cur = ring(p, d, lerp(rad, end, s / segs), n);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        idx.push(prev + i, prev + j, cur + i, prev + j, cur + j, cur + i);
      }
      prev = cur;
      // side shoots part-way along, for a full crown
      if (lvl >= 2 && lvl < 8 && s < segs && R() < 0.55) kid(p, d, len * 0.62, rad * 0.45, lvl + 2, 0.75 + R() * 0.4);
    }
    if (lvl >= 9) return;
    const kids = lvl === 0 ? 5 : R() < 0.35 && lvl < 6 ? 3 : 2;
    const spin = R() * 6.28;
    for (let k = 0; k < kids; k++) {
      const a = spin + (k / kids) * 6.28 + (R() - 0.5) * 0.7;
      kid(p, d, len * (lvl === 0 ? 0.95 : 0.7 + R() * 0.2), end * (kids > 2 ? 0.72 : 0.82), lvl + 1, lvl === 0 ? 0.55 + R() * 0.45 : 0.3 + R() * 0.42, a);
    }
  };
  const kid = (p: THREE.Vector3, d: THREE.Vector3, len: number, rad: number, lvl: number, tilt: number, a = R() * 6.28) => {
    const side = new THREE.Vector3(Math.cos(a), 0.12, Math.sin(a)).addScaledVector(d, -(Math.cos(a) * d.x + 0.12 * d.y + Math.sin(a) * d.z)).normalize();
    branch(p, d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).normalize(), len, rad, lvl);
  };
  branch(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 1, 0).normalize(), 2.3, 0.33, 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeBoundingBox();
  const k = TREE_H / g.boundingBox!.max.y;
  g.scale(k * 1.05, k, k * 1.05);
  g.computeVertexNormals();
  return g;
}

/**
 * Sideways gap between moon and tree, measured at the tree, before the visitor moves anything.
 * Close up we keep the moon clear of the branches; far back it sits square behind the crown.
 */
export const moonGap = (d: number) => TREE_H * 0.62 * (1 - smooth(120, 800, d));

export function makeMoonWorld(renderer: THREE.WebGLRenderer): World {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.fog = new THREE.FogExp2('#6f5f86', 1 / 9000);

  const sky = makeSky({
    stops: [[-1, '#5b4a7c'], [5, '#75507f'], [22, '#38386f'], [60, '#14173c']],
    stars: 0.9,
    glow: '#8a4a34',
  });
  scene.add(sky.mesh);
  scene.add(new THREE.HemisphereLight('#8f86c4', '#1a1626', 1.1));
  const rim = new THREE.DirectionalLight('#ffb27a', 0.25);
  rim.position.set(-3, 2, -6);
  scene.add(rim);

  const g1 = new THREE.Color('#1c2130'), g2 = new THREE.Color('#2f3240'), tmp = new THREE.Color();
  const lambert = new THREE.MeshLambertMaterial({ vertexColors: true });
  scene.add(new THREE.Mesh(warpedTerrain([16000, 16000], [240, 240], 3, ground, (x, z) => tmp.copy(g1).lerp(g2, fbm(x * 0.08, z * 0.08, 4))), lambert));

  const base = new THREE.Vector3(0, ground(0, 0), 0);
  const dark = new THREE.MeshLambertMaterial({ color: '#17131f' });
  const tree = new THREE.Mesh(growTree(23), dark);
  tree.position.set(0, base.y - 0.05, 0);
  scene.add(tree);

  // Somebody to give it scale: 1.75 m, looking up at the branches.
  const fx = 4.6, fz = 8;
  const person = new Kit()
    .limb([-0.1, 0.06, 0], [-0.07, 0.86, 0], 0.075, '#15111c', 0.1)
    .limb([0.14, 0.06, 0.05], [0.07, 0.86, 0], 0.075, '#15111c', 0.1)
    .limb([0, 0.9, 0], [0.0, 1.36, 0], 0.17, '#15111c', 0.19)
    .limb([-0.2, 1.36, 0], [-0.27, 0.88, 0.05], 0.062, '#15111c', 0.05)
    .limb([0.2, 1.36, 0], [0.25, 0.9, 0.08], 0.062, '#15111c', 0.05)
    .add(new THREE.SphereGeometry(0.115, 16, 12), '#15111c', [-0.02, 1.63, 0], [0, 0, 0], [0.95, 1.15, 1])
    .mesh(dark);
  person.position.set(fx, ground(fx, fz) - 0.03, fz);
  scene.add(person);

  const R = rng(5);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  // Rough grass, so the hill has a living edge against the moon.
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.018, 0, 0, 0.018, 0, 0, 0.05, 1, 0], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const grass = new THREE.InstancedMesh(blade, new THREE.MeshLambertMaterial({ color: '#1e2230', side: THREE.DoubleSide }), 26000);
  for (let i = 0; i < grass.count; i++) {
    const r = Math.sqrt(R()) * 46, a = R() * 6.28;
    const x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9 + 4;
    const h = 0.12 + R() * R() * 0.4 * (0.5 + fbm(x * 0.4, z * 0.4, 2));
    m.compose(new THREE.Vector3(x, ground(x, z) - 0.02, z), q.setFromEuler(e.set(0, (R() - 0.5) * 2, (R() - 0.5) * 0.5)), new THREE.Vector3(1, h, 1));
    grass.setMatrixAt(i, m);
  }
  scene.add(grass);

  // Hedgerow trees dotted across the middle distance.
  const copse = new THREE.InstancedMesh(blob(3), new THREE.MeshLambertMaterial({ color: '#1d2030' }), 420);
  for (let i = 0; i < copse.count; i++) {
    const row = i % 7;
    const x = (R() - 0.5) * (900 + row * 700), z = -260 - row * 330 - R() * 60 + x * 0.12 * (row % 2 ? 1 : -1);
    const s = 2.5 + R() * 4.5;
    m.compose(new THREE.Vector3(x, ground(x, z) - 1, z), q.setFromEuler(e.set(0, R() * 6, 0)), new THREE.Vector3(s * 1.2, s, s));
    copse.setMatrixAt(i, m);
  }
  copse.frustumCulled = false;
  scene.add(copse);

  // Distant ridges.
  [[-3000, 12, 0.0016], [-5500, 26, 0.0009], [-9500, 56, 0.0006]].forEach(([z, h, k], i) => {
    const pts: number[] = [], ix: number[] = [];
    const n = 260, w = 32000;
    for (let j = 0; j <= n; j++) {
      const x = (j / n - 0.5) * w;
      pts.push(x, -60, z, x, h * (0.35 + 1.1 * fbm(x * k + i * 40 + 200, i * 7, 5)), z);
      if (j < n) ix.push(j * 2, j * 2 + 2, j * 2 + 1, j * 2 + 1, j * 2 + 2, j * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setIndex(ix);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#23233a', side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    scene.add(mesh);
  });

  // The moon: a disc held at exactly its true angular size, wherever the camera goes.
  const moonR = 40000;
  const moonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: paintMoon(renderer) }, lo: { value: new THREE.Color('#ff9d5c') }, hi: { value: new THREE.Color('#fff0d2') } },
    vertexShader: `varying vec2 u; varying float el; void main(){ u=uv; el=uv.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 lo,hi; varying vec2 u; varying float el;
      void main(){ vec2 p=u-.5; float a=.62; vec2 q=mat2(cos(a),sin(a),-sin(a),cos(a))*p+.5;
        vec4 t=texture2D(map,q); float k=pow(t.r,2.3); vec3 c=mix(lo,hi,.3+el*.7)*(.07+k*1.42);
        gl_FragColor=vec4(c,t.a*step(length(p),.5));
        #include <colorspace_fragment>
      }`,
  });
  const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), moonMat);
  moon.scale.setScalar(2 * moonR * Math.tan(MOON_ANGLE / 2));
  moon.renderOrder = -5;
  moon.frustumCulled = false;
  scene.add(moon);

  const top = new THREE.Vector3(0, base.y + TREE_H, 0);
  const moonLo = new THREE.Vector3(), moonHi = new THREE.Vector3();
  const mid = new THREE.Vector3(0, base.y + TREE_H * 0.55, 0);
  const dir = new THREE.Vector3();

  return {
    scene,
    camera,
    measures: { tree: { bottom: base, top }, moon: { bottom: moonLo, top: moonHi } },
    update(s) {
      camera.position.set(0, ground(0, s.d) + 1.6, s.d);
      const portrait = s.aspect < 1;
      frameShot(camera, fovV(s.f, s.aspect), s.aspect, mid, lerp(0, portrait ? 0 : 0.36, s.full), lerp(-0.22, portrait ? -0.3 : -0.12, s.full), 1.6);
      // We have waited for the right minute: clear of the branches when we stand close,
      // square behind the crown once we are far enough back for it to fill the gap.
      const far = smooth(120, 800, s.d);
      const el = Math.atan((base.y + TREE_H * lerp(1.0, 0.62, far) - camera.position.y) / s.d) + s.moonY;
      const az = Math.atan(moonGap(s.d) / s.d) + s.moonX;
      dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
      moon.position.copy(camera.position).addScaledVector(dir, moonR);
      moon.lookAt(camera.position);
      const half = moon.scale.y / 2;
      moonLo.copy(moon.position).y -= half;
      moonHi.copy(moon.position).y += half;
      (sky.uniforms.glowDir.value as THREE.Vector3).copy(dir);
      sky.uniforms.time.value = s.t;
    },
  };
}
