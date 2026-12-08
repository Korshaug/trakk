// Landskapsvisning: en endeløs vei langs en fjord i skumringen. Farten kommer fra wattene dine.
// Lavpolygonal og tåkete, så den tåler AirPlay-speiling og ikke stjeler oppmerksomhet fra tallene.
import * as THREE from '../../vendor/three.module.min.js';
import { devices } from '../devices.js';

const CHUNK = 160; // meter per bit
const N = 7;
const ROAD_W = 7;

function hash(n) { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); }
function noise1(x) { const i = Math.floor(x); const f = x - i; const u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }
function ridge(x, z, seed) {
  let h = 0, a = 1, f = 0.012;
  for (let o = 0; o < 4; o++) { h += a * noise1(x * f + seed * 13.7 + o * 7.1) * noise1(z * f + seed * 3.3 + o * 2.9); a *= 0.5; f *= 2.1; }
  return h;
}

export function createScene(container, player) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const fogColor = new THREE.Color('#2c4058');
  scene.fog = new THREE.Fog(fogColor, 60, CHUNK * (N - 1.6));
  scene.background = fogColor;

  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.5, CHUNK * N);
  camera.position.set(-0.8, 1.7, 6);
  camera.lookAt(-0.8, 1.2, -60);

  // Himmel: gradient fra kveldsblått til lys horisont
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(CHUNK * N * 0.9, 24, 12),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#0a1422') }, mid: { value: new THREE.Color('#203652') }, hor: { value: new THREE.Color('#5d7c9c') } }, // blåtime, ingen farge utenfor sonene
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 hor; varying vec3 vP; void main(){ float h = vP.y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.7, h)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  scene.add(sky);

  scene.add(new THREE.HemisphereLight('#9fb6d6', '#1b2420', 1.1));
  const sun = new THREE.DirectionalLight('#dfe8f3', 1.0);
  sun.position.set(-60, 45, 30); // fra siden, litt forfra: trærne får farge, ikke bare silhuett
  const rim = new THREE.DirectionalLight('#9fb6d6', 0.5);
  rim.position.set(-20, 10, -150);
  scene.add(rim);
  scene.add(sun);

  // Felles materialer
  const roadMat = new THREE.MeshStandardMaterial({ color: '#2a2e33', roughness: 0.95 });
  const lineMat = new THREE.MeshStandardMaterial({ color: '#d9dde2', roughness: 0.6, emissive: '#2a2a2a' });
  const shoulderMat = new THREE.MeshStandardMaterial({ color: '#3f4a3a', roughness: 1, flatShading: true });
  const hillMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const waterMat = new THREE.MeshStandardMaterial({ color: '#1b3550', roughness: 0.25, metalness: 0.35 });
  const treeMat = new THREE.MeshStandardMaterial({ color: '#2f5a40', roughness: 1, flatShading: true });
  const groundMat = new THREE.MeshStandardMaterial({ color: '#2c3a2c', roughness: 1 });
  const groundGeo = new THREE.PlaneGeometry(322, CHUNK + 2).rotateX(-Math.PI / 2); // fra fjorden (venstre) og 300 m til høyre
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#3b2f27', roughness: 1 });

  const roadGeo = new THREE.PlaneGeometry(ROAD_W, CHUNK).rotateX(-Math.PI / 2);
  const dashGeo = new THREE.BoxGeometry(0.15, 0.02, 3);
  const waterGeo = new THREE.PlaneGeometry(260, CHUNK).rotateX(-Math.PI / 2);
  const treeGeo = new THREE.ConeGeometry(1.4, 6, 6);
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.22, 1.2, 5);
  const dashesPer = Math.floor(CHUNK / 12);
  const treesPer = 26;

  const tmp = new THREE.Object3D();
  const low = new THREE.Color('#2b3b2c');
  const rock = new THREE.Color('#5a6168');
  const snow = new THREE.Color('#aeb9c6');

  function hillGeometry(side) {
    // Fjell langs veien: bredde 220 m, lav kant mot veien
    const g = new THREE.PlaneGeometry(220, CHUNK, 22, 16).rotateX(-Math.PI / 2);
    g.translate(side * (ROAD_W / 2 + 4 + 110), 0, 0);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  }

  function shapeHills(geo, side, seed, zOffset) {
    const pos = geo.attributes.position;
    const col = geo.attributes.color;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i) + zOffset;
      const d = Math.abs(x) - ROAD_W / 2 - 4; // avstand fra veikanten
      const rise = Math.min(1, Math.max(0, (d - 14) / 80));
      const scale = side < 0 ? 0.55 : 0.85; // venstre side er lavere (fjorden)
      const h = (rise * rise) * (50 + 70 * ridge(x, z, seed)) * scale + ridge(x * 3, z * 3, seed + 1) * 3 * rise;
      pos.setY(i, side < 0 && d > 18 && d < 120 ? -2 : Math.max(0, h));
      const t = h / 70;
      if (t > 0.72) c.copy(snow); else if (t > 0.35) c.copy(rock).lerp(snow, (t - 0.35) / 0.37 * 0.4); else c.copy(low).lerp(rock, t / 0.35);
      col.setXYZ(i, c.r, c.g, c.b);
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    geo.computeVertexNormals();
  }

  const chunks = [];
  for (let k = 0; k < N; k++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(roadGeo, roadMat));
    const ground = new THREE.Mesh(groundGeo, groundMat); ground.position.set(139, -0.06, 0); g.add(ground);
    const shL = new THREE.Mesh(new THREE.PlaneGeometry(4, CHUNK).rotateX(-Math.PI / 2), shoulderMat); shL.position.set(-ROAD_W / 2 - 2, -0.02, 0); g.add(shL);
    const shR = shL.clone(); shR.position.x = ROAD_W / 2 + 2; g.add(shR);
    const dashes = new THREE.InstancedMesh(dashGeo, lineMat, dashesPer);
    for (let i = 0; i < dashesPer; i++) { tmp.position.set(0, 0.01, -CHUNK / 2 + i * 12 + 6); tmp.updateMatrix(); dashes.setMatrixAt(i, tmp.matrix); }
    g.add(dashes);
    const water = new THREE.Mesh(waterGeo, waterMat); water.position.set(-(ROAD_W / 2 + 4 + 130), -1.2, 0); g.add(water);
    const left = new THREE.Mesh(hillGeometry(-1), hillMat);
    const right = new THREE.Mesh(hillGeometry(1), hillMat);
    g.add(left, right);
    const trees = new THREE.InstancedMesh(treeGeo, treeMat, treesPer);
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treesPer);
    g.add(trees, trunks);
    g.position.z = -k * CHUNK + CHUNK / 2;
    const ch = { g, left, right, trees, trunks, seed: k };
    regen(ch);
    scene.add(g);
    chunks.push(ch);
  }

  function regen(ch) {
    const zOff = -ch.seed * CHUNK;
    shapeHills(ch.left.geometry, -1, 0.37, zOff);
    shapeHills(ch.right.geometry, 1, 5.37, zOff);
    for (let i = 0; i < treesPer; i++) {
      const r = hash(ch.seed * 91 + i * 7.3);
      const side = r < 0.25 ? -1 : 1;
      const x = side * (ROAD_W / 2 + 5 + hash(i * 3.1 + ch.seed) * (side < 0 ? 10 : 40));
      const z = -CHUNK / 2 + hash(i * 5.7 + ch.seed * 2.2) * CHUNK;
      const s = 0.7 + hash(i * 1.9 + ch.seed) * 0.9;
      tmp.position.set(x, 3 * s + 0.6, z); tmp.scale.set(s, s, s); tmp.rotation.set(0, r * 6, 0); tmp.updateMatrix();
      ch.trees.setMatrixAt(i, tmp.matrix);
      tmp.position.set(x, 0.6 * s, z); tmp.updateMatrix();
      ch.trunks.setMatrixAt(i, tmp.matrix);
    }
    ch.trees.instanceMatrix.needsUpdate = true;
    ch.trunks.instanceMatrix.needsUpdate = true;
  }

  let nextSeed = N;
  let raf = 0;
  let running = false;
  let last = performance.now();
  let speed = 0; // m/s, glattet
  let dist = 0;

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

  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (t - last) / 1000);
    last = t;
    const running_ = player.state === 'kjører';
    const kmh = running_ ? devices.speedNow() || 0 : 0;
    speed += (kmh / 3.6 - speed) * Math.min(1, dt * 1.5);
    const dz = speed * dt * (player.timeScale || 1);
    dist += dz;
    for (const ch of chunks) {
      ch.g.position.z += dz;
      if (ch.g.position.z - CHUNK / 2 > 10) {
        ch.g.position.z -= N * CHUNK;
        ch.seed = nextSeed++;
        regen(ch);
      }
    }
    if (!reduce) {
      camera.position.y = 1.7 + Math.sin(dist * 0.9) * 0.025 * Math.min(1, speed / 8);
      camera.position.x = -0.8 + Math.sin(dist * 0.011) * 0.25;
    }
    renderer.render(scene, camera);
  };

  return {
    start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() {
      this.stop();
      ro.disconnect();
      scene.traverse((o) => { o.geometry?.dispose?.(); });
      [roadMat, lineMat, shoulderMat, hillMat, waterMat, treeMat, trunkMat, groundMat, sky.material].forEach((m) => m.dispose());
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
