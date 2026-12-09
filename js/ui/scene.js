// Landskapsvisning: en endeløs fjordvei i blåtimen, med rytteren din sett bakfra.
// Modellene (rytter, sykkel, gran, bjørk, naust, hus, stein, stolper, autovern) er laget i Blender
// (blender/bygg_modeller.py) og lastes fra modeller/fjord.glb. Farten kommer fra treneren,
// tråkkingen fra kadensen din. Lavpolygonal og tåkete, så tallene alltid står tydelig foran.
import * as THREE from 'three';
import { GLTFLoader } from '../../vendor/addons/loaders/GLTFLoader.js';
import { devices } from '../devices.js';

const CHUNK = 160; // meter per bit
const N = 7;
const ROAD_W = 7;
const LANE_X = 1.75; // høyre kjørefelt
const WHEEL_R = 0.34;
const CRANK = 0.17;
const L1 = 0.44; // lår
const L2 = 0.46; // legg + fot

function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x); const f = x - i; const u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }
function ridge(x, z, seed) {
  let h = 0, a = 1, f = 0.012;
  for (let o = 0; o < 4; o++) { h += a * noise1(x * f + seed * 13.7 + o * 7.1) * noise1(z * f + seed * 3.3 + o * 2.9); a *= 0.5; f *= 2.1; }
  return h;
}

let gltfPromise = null;
function loadModels() {
  if (!gltfPromise) gltfPromise = new GLTFLoader().loadAsync(new URL('../../modeller/fjord.glb', import.meta.url).href);
  return gltfPromise;
}

export function createScene(container, player) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#2c4058');
  scene.fog = new THREE.Fog(fogColor, 70, CHUNK * (N - 1.6));
  scene.background = fogColor;

  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.3, CHUNK * N);
  // Lavt følgekamera litt til venstre for rytteren: rytteren står i høyre del av bildet,
  // over talløftene nederst, og veien løper inn mot midten.
  const CAM_BASE = new THREE.Vector3(LANE_X - 1.0, 1.25, 4.6);
  const LOOK = new THREE.Vector3(LANE_X - 1.0, 1.25 - 24.6 * Math.tan(THREE.MathUtils.degToRad(12.6)), -20);
  camera.position.copy(CAM_BASE);
  camera.lookAt(LOOK);

  // Himmel: blåtime, ingen farge utenfor sonene
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(CHUNK * N * 0.9, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#0a1422') }, mid: { value: new THREE.Color('#203652') }, hor: { value: new THREE.Color('#5d7c9c') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  scene.add(sky);

  scene.add(new THREE.HemisphereLight('#a9bfdc', '#1b2420', 1.25));
  const sun = new THREE.DirectionalLight('#e4ecf6', 1.35);
  sun.position.set(LANE_X - 6, 9, 6);
  sun.target.position.set(LANE_X, 0, -1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  sun.shadow.radius = 3;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight('#9fb6d6', 0.55);
  rim.position.set(-20, 10, -150);
  scene.add(rim);

  // Felles materialer
  const roadMat = new THREE.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.95 });
  const lineMat = new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.6, emissive: '#2a2a2a' });
  const shoulderMat = new THREE.MeshStandardMaterial({ color: '#3f4a3a', roughness: 1, flatShading: true });
  const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const waterMat = new THREE.MeshStandardMaterial({ color: '#1b3550', roughness: 0.25, metalness: 0.35 });
  const groundMat = new THREE.MeshStandardMaterial({ color: '#2c3a2c', roughness: 1 });

  const roadGeo = new THREE.PlaneGeometry(ROAD_W, CHUNK).rotateX(-Math.PI / 2);
  const dashGeo = new THREE.BoxGeometry(0.15, 0.02, 3);
  const edgeGeo = new THREE.BoxGeometry(0.12, 0.02, CHUNK);
  const waterGeo = new THREE.PlaneGeometry(260, CHUNK).rotateX(-Math.PI / 2);
  const groundGeo = new THREE.PlaneGeometry(322, CHUNK + 2).rotateX(-Math.PI / 2);
  const dashesPer = Math.floor(CHUNK / 12);

  const tmp = new THREE.Object3D();
  const low = new THREE.Color('#2b3b2c');
  const rock = new THREE.Color('#5a6168');
  const snow = new THREE.Color('#aeb9c6');

  function hillGeometry(side) {
    const g = new THREE.PlaneGeometry(220, CHUNK, 22, 16).rotateX(-Math.PI / 2);
    g.translate(side * (ROAD_W / 2 + 4 + 110), 0, 0);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  }

  function shapeHills(geo, side, seed, zOffset) {
    const pos = geo.attributes.position;
    const colA = geo.attributes.color;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + zOffset;
      const d = Math.abs(x) - ROAD_W / 2 - 4;
      const rise = Math.min(1, Math.max(0, (d - 14) / 80));
      const scale = side < 0 ? 0.55 : 0.85;
      const h = (rise * rise) * (50 + 70 * ridge(x, z, seed)) * scale + ridge(x * 3, z * 3, seed + 1) * 3 * rise;
      pos.setY(i, side < 0 && d > 18 && d < 120 ? -2 : Math.max(0, h));
      const t = h / 70;
      if (t > 0.72) c.copy(snow); else if (t > 0.35) c.copy(rock).lerp(snow, (t - 0.35) / 0.37 * 0.4); else c.copy(low).lerp(rock, t / 0.35);
      colA.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true; colA.needsUpdate = true;
    geo.computeVertexNormals();
  }

  // ---------- veibitene ----------
  const chunks = [];
  for (let k = 0; k < N; k++) {
    const g = new THREE.Group();
    const road = new THREE.Mesh(roadGeo, roadMat); road.receiveShadow = true; g.add(road);
    const ground = new THREE.Mesh(groundGeo, groundMat); ground.position.set(139, -0.06, 0); ground.receiveShadow = true; g.add(ground);
    const shL = new THREE.Mesh(new THREE.PlaneGeometry(4, CHUNK).rotateX(-Math.PI / 2), shoulderMat); shL.position.set(-ROAD_W / 2 - 2, -0.02, 0); g.add(shL);
    const shR = shL.clone(); shR.position.x = ROAD_W / 2 + 2; g.add(shR);
    const dashes = new THREE.InstancedMesh(dashGeo, lineMat, dashesPer);
    for (let i = 0; i < dashesPer; i++) { tmp.position.set(0, 0.01, -CHUNK / 2 + i * 12 + 6); tmp.updateMatrix(); dashes.setMatrixAt(i, tmp.matrix); }
    g.add(dashes);
    for (const ex of [-ROAD_W / 2 + 0.25, ROAD_W / 2 - 0.25]) { const e = new THREE.Mesh(edgeGeo, lineMat); e.position.set(ex, 0.01, 0); g.add(e); }
    const water = new THREE.Mesh(waterGeo, waterMat); water.position.set(-(ROAD_W / 2 + 4 + 130), -1.2, 0); g.add(water);
    const left = new THREE.Mesh(hillGeometry(-1), hillMat);
    const right = new THREE.Mesh(hillGeometry(1), hillMat);
    g.add(left, right);
    g.position.z = -k * CHUNK + CHUNK / 2;
    const ch = { g, left, right, seed: k, props: null };
    shapeChunk(ch);
    scene.add(g);
    chunks.push(ch);
  }

  function shapeChunk(ch) {
    const zOff = -ch.seed * CHUNK;
    shapeHills(ch.left.geometry, -1, 0.37, zOff);
    shapeHills(ch.right.geometry, 1, 5.37, zOff);
    if (ch.props) placeProps(ch);
  }

  // ---------- modeller fra Blender ----------
  let rider = null;
  const P = {};
  const kit = {};
  const PER = { Gran: 30, Bjork: 14, Stein: 8, Stolpe: Math.floor(CHUNK / 25) * 2, Autovern: Math.floor(CHUNK / 4) };

  function placeProps(ch) {
    const s = ch.seed;
    const r = (i) => hash(s * 91.7 + i * 13.3);
    const put = (im, i, x, z, sc, rotY, y = 0) => { tmp.position.set(x, y, z); tmp.scale.setScalar(sc); tmp.rotation.set(0, rotY, 0); tmp.updateMatrix(); im.setMatrixAt(i, tmp.matrix); };
    // granskog, mest på høyre side, litt mellom vei og fjord
    for (let i = 0; i < PER.Gran; i++) {
      const sideL = r(i) < 0.22;
      const x = sideL ? -(ROAD_W / 2 + 5 + r(i + 50) * 10) : ROAD_W / 2 + 6 + r(i + 50) * 60;
      put(ch.props.Gran, i, x, -CHUNK / 2 + r(i + 100) * CHUNK, 0.7 + r(i + 150) * 0.9, r(i + 200) * 6.28);
    }
    for (let i = 0; i < PER.Bjork; i++) {
      const sideL = r(i + 300) < 0.4;
      const x = sideL ? -(ROAD_W / 2 + 5 + r(i + 350) * 9) : ROAD_W / 2 + 5 + r(i + 350) * 20;
      put(ch.props.Bjork, i, x, -CHUNK / 2 + r(i + 400) * CHUNK, 0.8 + r(i + 450) * 0.6, r(i + 500) * 6.28);
    }
    for (let i = 0; i < PER.Stein; i++) {
      const x = (r(i + 600) < 0.5 ? -1 : 1) * (ROAD_W / 2 + 5 + r(i + 650) * 16);
      put(ch.props.Stein, i, x, -CHUNK / 2 + r(i + 700) * CHUNK, 0.4 + r(i + 750) * 1.1, r(i + 800) * 6.28, -0.2);
    }
    // refleksstolper hver 25. meter på begge sider
    let n = 0;
    for (let z = -CHUNK / 2 + 5; z < CHUNK / 2 && n < PER.Stolpe; z += 25) {
      put(ch.props.Stolpe, n++, -(ROAD_W / 2 + 0.6), z, 1, 0);
      put(ch.props.Stolpe, n++, ROAD_W / 2 + 0.6, z + 12, 1, 0);
    }
    // autovern mot fjorden i annenhver bit
    const rail = s % 2 === 0;
    for (let i = 0; i < PER.Autovern; i++) {
      if (rail) put(ch.props.Autovern, i, -(ROAD_W / 2 + 1.1), -CHUNK / 2 + i * 4 + 2, 1, 0);
      else put(ch.props.Autovern, i, 0, -9999, 0.001, 0);
    }
    for (const k of Object.keys(PER)) ch.props[k].instanceMatrix.needsUpdate = true;
    // naust ved fjorden og et hus i lia, ikke i hver bit
    const showNaust = r(900) < 0.55;
    ch.props.naust.visible = showNaust;
    ch.props.naust.position.set(-(ROAD_W / 2 + 13 + r(901) * 4), 0, -CHUNK / 2 + 30 + r(902) * 100);
    ch.props.naust.rotation.y = Math.PI / 2 + (r(903) - 0.5) * 0.4;
    const showHus = r(910) < 0.45;
    ch.props.hus.visible = showHus;
    ch.props.hus.position.set(ROAD_W / 2 + 14 + r(911) * 10, 0, -CHUNK / 2 + 20 + r(912) * 120);
    ch.props.hus.rotation.y = -Math.PI / 2 + (r(913) - 0.5) * 0.5;
  }

  const ready = loadModels().then((gltf) => {
    if (disposed) return;
    const byName = {};
    gltf.scene.traverse((o) => { byName[o.name] = o; });
    // landskapselementer som instanser i hver veibit
    for (const name of Object.keys(PER)) {
      const src = byName[name];
      if (!src?.isMesh) continue;
      kit[name] = { geo: src.geometry, mat: src.material };
    }
    const glow = new THREE.MeshBasicMaterial({ color: '#f2c46b' });
    for (const ch of chunks) {
      ch.props = {};
      for (const name of Object.keys(PER)) {
        if (!kit[name]) continue;
        const im = new THREE.InstancedMesh(kit[name].geo, kit[name].mat, PER[name]);
        im.frustumCulled = false;
        ch.props[name] = im;
        ch.g.add(im);
      }
      const naust = byName.Naust.clone(); naust.position.set(0, 0, 0);
      const hus = new THREE.Group();
      const husBody = byName.Hus.clone(); husBody.position.set(0, 0, 0);
      const lys = byName.HusLys.clone(); lys.position.set(0, 0, 0); lys.material = glow;
      hus.add(husBody, lys);
      ch.props.naust = naust; ch.props.hus = hus;
      ch.g.add(naust, hus);
      placeProps(ch);
    }
    // rytteren
    rider = byName.Rytter;
    rider.removeFromParent();
    rider.position.set(LANE_X, 0, 0);
    rider.traverse((o) => { if (o.isMesh) { o.castShadow = true; P[o.name] = o; } });
    rider.userData.hip = { H: P.LaarH.position.clone(), V: P.LaarV.position.clone() };
    rider.userData.bb = P.Krank.position.clone();
    scene.add(rider);
  });
  ready.catch((err) => { console.warn('Fant ikke modellene:', err); gltfPromise = null; });

  let disposed = false;
  let raf = 0;
  let running = false;
  let last = performance.now();
  let speed = 0;  // m/s, glattet
  let cad = 0;    // rpm, glattet
  let dist = 0;
  let crank = 0;

  const resize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const v = new THREE.Vector3();
  function poseRider(dt) {
    if (!rider) return;
    crank -= (cad / 60) * Math.PI * 2 * dt; // framover-tråkk
    P.Krank.rotation.x = crank;
    const roll = (speed / WHEEL_R) * dt;
    P.HjulFram.rotation.x -= roll;
    P.HjulBak.rotation.x -= roll;
    const bb = rider.userData.bb;
    for (const side of ['H', 'V']) {
      const a = crank + (side === 'H' ? 0 : Math.PI);
      const ped = new THREE.Vector3(side === 'H' ? 0.0855 : -0.0855, bb.y - CRANK * Math.cos(a), bb.z - CRANK * Math.sin(a));
      P['Pedal' + side].position.copy(ped);
      const hip = rider.userData.hip[side];
      v.subVectors(ped, hip);
      const d = Math.min(v.length(), L1 + L2 - 1e-3);
      const base = Math.atan2(-v.z, -v.y);
      const a1 = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
      const thigh = base + a1; // kneet framover
      P['Laar' + side].rotation.x = thigh;
      const knee = new THREE.Vector3(hip.x, hip.y - L1 * Math.cos(thigh), hip.z - L1 * Math.sin(thigh));
      const shin = P['Legg' + side];
      shin.position.copy(knee);
      v.subVectors(ped, knee);
      shin.rotation.x = Math.atan2(-v.z, -v.y);
    }
    // litt vugging i takt med tråkket når det går tungt
    const effort = Math.min(1, (devices.power(3) || 0) / 350);
    rider.rotation.z = reduce ? 0 : Math.sin(crank * 2) * 0.012 * (0.4 + effort);
  }

  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    const moving = player.state === 'kjører';
    const kmh = moving ? (player.rute ? player.v * 3.6 : devices.speedNow() || 0) : 0;
    const rpm = moving ? devices.cadenceNow() || 0 : 0;
    speed += (kmh / 3.6 - speed) * Math.min(1, dt * 1.5);
    cad += (rpm - cad) * Math.min(1, dt * 3);
    const scale = player.timeScale || 1;
    const dz = speed * dt * scale;
    dist += dz;
    for (const ch of chunks) {
      ch.g.position.z += dz;
      if (ch.g.position.z - CHUNK / 2 > 10) {
        ch.g.position.z -= N * CHUNK;
        ch.seed += N;
        shapeChunk(ch);
      }
    }
    poseRider(dt);
    if (!reduce) {
      camera.position.x = CAM_BASE.x + Math.sin(dist * 0.011) * 0.18;
      camera.position.y = CAM_BASE.y + Math.sin(dist * 0.9) * 0.012 * Math.min(1, speed / 8);
      camera.lookAt(LOOK);
    }
    renderer.render(scene, camera);
  };

  return {
    ready,
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() {
      disposed = true;
      this.stop();
      ro.disconnect();
      scene.traverse((o) => { if (o.isMesh && o.geometry && !Object.values(kit).some((k) => k.geo === o.geometry)) o.geometry.dispose?.(); });
      [roadMat, lineMat, shoulderMat, hillMat, waterMat, groundMat, sky.material].forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
