// Checkout Simulator – Till 3 (fan-made, not affiliated with ALDI)
import * as THREE from './vendor/three.module.min.js';

// ---------- settings ----------
const LS = k => { try { return JSON.parse(localStorage.getItem('till3.' + k)); } catch { return null; } };
const SS = (k, v) => { try { localStorage.setItem('till3.' + k, JSON.stringify(v)); } catch {} };
const settings = Object.assign({ low: null, sound: true, tap: true }, LS('settings') || {});
if (settings.low === null) {
  const slow = (navigator.hardwareConcurrency || 8) <= 4 || /e-?ink|bigme|boox|onyx/i.test(navigator.userAgent);
  settings.low = slow;
}
const LOW = !!settings.low;
const saveSettings = () => SS('settings', settings);
const lifetime = Object.assign({ best: 0, served: 0, scanned: 0 }, LS('life') || {});
// progress: coins, upgrades, daily tasks + runtime switches
const X = Object.assign({ coins: 0, owned: {}, equip: { uniform: 'blue' }, day: '', prog: {}, claimed: {} }, LS('prog') || {});
Object.assign(X, { ready: false, signedOn: true, qty: 1, beltOn: true, estop: false, doorMode: 'auto', music: false, xmasLights: true, ringing: false, lost: null });
const saveProg = () => SS('prog', { coins: X.coins, owned: X.owned, equip: X.equip, day: X.day, prog: X.prog, claimed: X.claimed });

// ---------- helpers ----------
const $ = s => document.querySelector(s);
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const money = p => (p < 0 ? '-£' : '£') + (Math.abs(p) / 100).toFixed(2);
const now = () => performance.now();
const lerp = (a, b, k) => a + (b - a) * k;

// ---------- renderer / scene ----------
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: LOW ? 'low-power' : 'default' });
renderer.setPixelRatio(LOW ? 0.75 : Math.min(devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = !LOW;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9eef2);
if (!LOW) scene.fog = new THREE.Fog(0xe9eef2, 9, 22);
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 40);

const hemi = new THREE.HemisphereLight(0xffffff, 0x9aa3ad, 2.2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(1.5, 5, 1.5);
sun.target.position.set(-0.3, 0.8, -1.2);
scene.add(sun, sun.target);
if (!LOW) {
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -2.5; sc.right = 2.5; sc.top = 3; sc.bottom = -3; sc.near = 1; sc.far = 10;
  sun.shadow.bias = -0.0015;
}

const matCache = {};
const M = (color, opts = {}) => {
  const key = color + JSON.stringify(opts);
  if (matCache[key]) return matCache[key];
  return (matCache[key] = new THREE.MeshLambertMaterial(Object.assign({ color }, opts)));
};
const B = (color, opts = {}) => new THREE.MeshBasicMaterial(Object.assign({ color }, opts));

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LOW ? 1 : 4;
  t.userData.canvas = c; t.userData.g = g;
  return t;
}
function fitText(g, text, maxW, size, weight = 'bold', font = 'Arial, Helvetica, sans-serif') {
  let s = size;
  do { g.font = `${weight} ${s}px ${font}`; s -= 1; } while (g.measureText(text).width > maxW && s > 8);
}
function box(w, h, d, mat, x = 0, y = 0, z = 0, parent) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  if (!LOW) { m.castShadow = true; m.receiveShadow = true; }
  if (parent) parent.add(m);
  return m;
}
function cyl(rt, rb, h, mat, seg = 16, parent) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, LOW ? Math.max(8, seg >> 1) : seg), mat);
  if (!LOW) m.castShadow = true;
  if (parent) parent.add(m);
  return m;
}

// ---------- layout constants ----------
const DESK_Y = 0.80;
const BELT = { x: -0.46, w: 0.50, zStart: -4.25, zEnd: -1.02, y: 0.815 };
const SCAN = { x: -0.42, z: -0.70, r: 0.19 };
const PAY_SPOT = new THREE.Vector3(-1.08, 0, -1.25);
const LOAD_SPOT = new THREE.Vector3(-1.08, 0, -3.75);
const TILL_NO = 3;
const CEIL = 4.2;

// ---------- till number sign ----------
const signs = [];
function drawSign(g, w, h, n, open) {
  g.clearRect(0, 0, w, h);
  const c1 = open ? '#7dffb0' : '#ffa0b8', c2 = open ? '#14c45c' : '#ee3d6c';
  const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c1); gr.addColorStop(0.5, c2); gr.addColorStop(1, c1);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 6;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 200px Arial';
  g.strokeText(String(n), w / 2, h * 0.38); g.fillText(String(n), w / 2, h * 0.38);
  const ax = w / 2, ay = h * 0.70;
  g.beginPath(); g.moveTo(ax - 22, ay - 30); g.lineTo(ax + 22, ay - 30); g.lineTo(ax + 22, ay + 10); g.lineTo(ax + 50, ay + 10);
  g.lineTo(ax, ay + 62); g.lineTo(ax - 50, ay + 10); g.lineTo(ax - 22, ay + 10); g.closePath(); g.fill(); g.stroke();
}
function makeSign(n, open, pos) {
  const grp = new THREE.Group();
  const tex = canvasTex(256, 340, (g, w, h) => drawSign(g, w, h, n, open));
  const edge = B(0xdddddd, { transparent: true, opacity: 0.6 });
  const face = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.93 });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.53, 0.05), [edge, edge, edge, edge, face, face]);
  grp.add(panel);
  box(0.42, 0.03, 0.06, M(0x8d949c), 0, 0.28, 0, grp);
  const ph = CEIL - pos.y - 0.28;
  const pole = cyl(0.015, 0.015, ph, M(0x9ba2aa), 8, grp); pole.position.y = 0.28 + ph / 2;
  let glow = null;
  if (!LOW) {
    const gt = canvasTex(128, 128, (g, w, h) => { const r = g.createRadialGradient(64, 64, 10, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); });
    glow = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.1), new THREE.MeshBasicMaterial({ map: gt, color: open ? 0x30ff80 : 0xff4070, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.position.z = -0.04; grp.add(glow);
  }
  grp.position.copy(pos); scene.add(grp);
  const s = {
    n, open, tex, grp, glow, panel,
    set(o) { this.open = o; const c = tex.userData.canvas; drawSign(tex.userData.g, c.width, c.height, n, o); tex.needsUpdate = true; if (glow) glow.material.color.setHex(o ? 0x30ff80 : 0xff4070); },
  };
  signs.push(s);
  return s;
}

// ---------- our checkout ----------
let beltTex, scanGlow, scanLines, screenTex, termTex, mySign, cashierMesh, termGroup;
function buildCheckout() {
  const grey = M(0x3a3e45), silver = M(0xb9bfc6), lightGrey = M(0xcfd4d9);
  const bl = BELT.zEnd - BELT.zStart, bz = (BELT.zEnd + BELT.zStart) / 2;
  box(0.66, 0.78, bl, grey, BELT.x, 0.39, bz, scene);
  box(0.04, 0.06, bl, silver, BELT.x - 0.3, 0.81, bz, scene);
  box(0.04, 0.06, bl, silver, BELT.x + 0.3, 0.81, bz, scene);
  beltTex = canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#18191c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2a2c31'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 6);
  });
  beltTex.wrapS = beltTex.wrapT = THREE.RepeatWrapping; beltTex.repeat.set(1, bl * 3);
  const belt = new THREE.Mesh(new THREE.PlaneGeometry(BELT.w, bl), new THREE.MeshLambertMaterial({ map: beltTex }));
  belt.rotation.x = -Math.PI / 2; belt.position.set(BELT.x, BELT.y - 0.005, bz); belt.receiveShadow = !LOW; scene.add(belt);
  box(0.67, 0.12, 0.01, M(0x0b1f5c), BELT.x, 0.62, BELT.zStart - 0.005, scene);

  // cashier desk
  box(1.75, DESK_Y, 0.95, lightGrey, 0.05, DESK_Y / 2, -0.58, scene);
  box(1.77, 0.03, 0.97, silver, 0.05, DESK_Y + 0.015, -0.58, scene);
  const stripeTex = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h); ['#ff7a00', '#ffc20e', '#2ab4ea'].forEach((c, k) => { g.fillStyle = c; g.fillRect(0, 34 + k * 9, w, 7); }); });
  stripeTex.wrapS = THREE.RepeatWrapping; stripeTex.repeat.set(5, 1);
  const kick = new THREE.Mesh(new THREE.PlaneGeometry(bl, 0.78), new THREE.MeshLambertMaterial({ map: stripeTex }));
  kick.rotation.y = -Math.PI / 2; kick.position.set(BELT.x - 0.335, 0.39, bz); scene.add(kick);

  // scanner bed
  box(0.42, 0.012, 0.36, M(0x6d747c), SCAN.x, DESK_Y + 0.032, SCAN.z, scene);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.28), new THREE.MeshLambertMaterial({ color: 0x1a1d22, emissive: 0x220000 }));
  glass.rotation.x = -Math.PI / 2; glass.position.set(SCAN.x, DESK_Y + 0.0395, SCAN.z); scene.add(glass);
  const lineTex = canvasTex(128, 128, (g, w, h) => { g.strokeStyle = '#ff2020'; g.lineWidth = 3; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(0, h / 2 + k * 14); g.lineTo(w, h / 2 - k * 14); g.stroke(); } g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke(); });
  scanLines = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.24), new THREE.MeshBasicMaterial({ map: lineTex, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  scanLines.rotation.x = -Math.PI / 2; scanLines.position.set(SCAN.x, DESK_Y + 0.041, SCAN.z); scene.add(scanLines);
  box(0.06, 0.16, 0.34, M(0x2b2e33), SCAN.x - 0.24, DESK_Y + 0.11, SCAN.z, scene);
  scanGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), B(0xff2020, { transparent: true, opacity: 0 }));
  scanGlow.position.set(SCAN.x - 0.208, DESK_Y + 0.12, SCAN.z); scanGlow.rotation.y = Math.PI / 2; scene.add(scanGlow);
  const led = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.03), B(0xff3030, { transparent: true, opacity: 0.5 }));
  led.position.set(SCAN.x - 0.24, DESK_Y + 0.192, SCAN.z); led.rotation.x = -Math.PI / 2; led.rotation.z = Math.PI / 2; scene.add(led); scanGlow.userData.led = led;

  // packing shelf
  box(0.66, 0.70, 2.6, silver, 0.62, 0.35, -2.05, scene);
  box(0.64, 0.02, 2.58, M(0xdfe3e7), 0.62, 0.71, -2.05, scene);
  box(0.02, 0.1, 2.6, silver, 0.30, 0.76, -2.05, scene);
  box(0.5, 0.01, 0.34, M(0x9ea5ad), 0.0, DESK_Y + 0.03, SCAN.z, scene);

  // cashier monitor
  const mon = new THREE.Group();
  box(0.46, 0.33, 0.04, M(0x1b1d21), 0, 0, 0, mon);
  screenTex = canvasTex(LOW ? 384 : 640, LOW ? 288 : 480, () => {});
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.43, 0.30), new THREE.MeshBasicMaterial({ map: screenTex }));
  scr.position.z = 0.021; mon.add(scr);
  const st = cyl(0.02, 0.02, 0.2, M(0x2b2e33), 8, mon); st.position.set(0, -0.25, -0.02);
  box(0.16, 0.015, 0.12, M(0x2b2e33), 0, -0.35, -0.02, mon);
  mon.position.set(0.30, DESK_Y + 0.34, -0.40); mon.rotation.set(-0.15, -0.22, 0);
  scene.add(mon);

  // customer display
  const cd = new THREE.Group();
  box(0.26, 0.17, 0.03, M(0x1b1d21), 0, 0, 0, cd);
  const cds = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.15), new THREE.MeshBasicMaterial({ map: screenTex }));
  cds.position.z = 0.016; cd.add(cds);
  const cp = cyl(0.012, 0.012, 0.3, M(0x2b2e33), 8, cd); cp.position.y = -0.22;
  cd.position.set(-0.86, DESK_Y + 0.37, -0.72); cd.rotation.y = -Math.PI / 2 - 0.5; scene.add(cd);

  // card terminal on stand
  termGroup = new THREE.Group();
  box(0.09, 0.17, 0.035, M(0x22252a), 0, 0, 0, termGroup);
  termTex = canvasTex(160, 200, () => {});
  const ts = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.09), new THREE.MeshBasicMaterial({ map: termTex }));
  ts.position.set(0, 0.03, 0.0185); termGroup.add(ts);
  const kp = canvasTex(64, 64, (g) => { g.fillStyle = '#22252a'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#9aa'; for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) g.fillRect(6 + c * 19, 4 + r * 15, 14, 10); g.fillStyle = '#2c2'; g.fillRect(44, 49, 14, 10); g.fillStyle = '#c22'; g.fillRect(6, 49, 14, 10); });
  const kpm = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.055), new THREE.MeshBasicMaterial({ map: kp }));
  kpm.position.set(0, -0.045, 0.0185); termGroup.add(kpm);
  termGroup.rotation.set(-0.35, -Math.PI / 2 + 0.55, 0, 'YXZ');
  termGroup.position.set(-0.85, DESK_Y + 0.2, -0.38); scene.add(termGroup);
  const tp = cyl(0.012, 0.012, 0.16, M(0x9ba2aa), 8, scene); tp.position.set(-0.85, DESK_Y + 0.08, -0.38);
  box(0.1, 0.012, 0.1, M(0x9ba2aa), -0.85, DESK_Y + 0.006, -0.38, scene);
  termGroup.userData.screenPos = new THREE.Vector3(-0.9, DESK_Y + 0.22, -0.4);

  // water bottle on the desk
  const wbG = new THREE.Group();
  const wb = cyl(0.035, 0.035, 0.22, new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.55 }), 14, wbG); wb.position.y = 0.11;
  const wl = cyl(0.036, 0.036, 0.07, M(0x2ab4ea), 14, wbG); wl.position.y = 0.1;
  const wc = cyl(0.016, 0.016, 0.03, M(0x1f4fbf), 10, wbG); wc.position.y = 0.235;
  wbG.position.set(0.62, DESK_Y + 0.03, -0.75); scene.add(wbG);
  box(0.12, 0.08, 0.14, M(0x2b2e33), 0.72, DESK_Y + 0.07, -0.22, scene); // receipt printer

  mySign = makeSign(TILL_NO, true, new THREE.Vector3(BELT.x, 2.25, -2.3));

  // cashier (visible in overview) – blue fleece w/ orange+yellow trim, black chair
  cashierMesh = new THREE.Group();
  const blk = M(0x1a1a1a);
  box(0.48, 0.07, 0.46, blk, 0, 0.5, 0, cashierMesh);
  box(0.46, 0.55, 0.06, blk, 0, 0.85, 0.24, cashierMesh);
  const cpol = cyl(0.03, 0.03, 0.42, M(0x555555), 8, cashierMesh); cpol.position.y = 0.26;
  for (let k = 0; k < 5; k++) { const leg = box(0.32, 0.03, 0.04, blk, 0, 0.05, 0, cashierMesh); leg.rotation.y = k * Math.PI * 2 / 5; leg.translateX(0.15); }
  const cbody = new THREE.Group(); cashierMesh.add(cbody); cashierMesh.userData.body = cbody;
  const fleece = M(0x1f3f9a), trimO = M(0xff7a00), trimY = M(0xffc20e), trousers = M(0x22262e);
  box(0.42, 0.55, 0.26, fleece, 0, 0.84, -0.02, cbody);
  box(0.43, 0.05, 0.27, trimO, 0, 1.02, -0.02, cbody);
  box(0.43, 0.03, 0.27, trimY, 0, 0.98, -0.02, cbody);
  box(0.16, 0.06, 0.27, M(0x0b1f5c), 0, 1.12, -0.02, cbody);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 12), M(0xf1c7a3)); head.position.set(0, 1.28, -0.02); cbody.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(0x4a2f1b)); hair.position.set(0, 1.29, -0.02); cbody.add(hair);
  for (const sx of [-1, 1]) {
    const arm = box(0.09, 0.09, 0.42, fleece, sx * 0.2, 0.95, -0.25, cbody); arm.rotation.x = 0.35;
    box(0.095, 0.095, 0.03, trimO, sx * 0.2, 0.88, -0.44, cbody);
    box(0.13, 0.13, 0.42, trousers, sx * 0.1, 0.58, -0.2, cbody);
    box(0.12, 0.45, 0.12, trousers, sx * 0.1, 0.3, -0.4, cbody);
  }
  cashierMesh.position.set(0.05, 0, 0.35);
  scene.add(cashierMesh);
}

// ---------- products (80+) ----------
// [category, brand, product, size, pence, kind, colour, labelBg, dims, extra]
// dims: box-like [w,h,d]; round [r,h]
const RAW = [
  // Dairy & eggs
  ['dairy', 'Cowbelle', 'Semi-Skimmed Milk', '4 Pints', 145, 'jug', 0xffffff, '#1aa34a', [0.13, 0.25, 0.13]],
  ['dairy', 'Cowbelle', 'Whole Milk', '2 Pints', 95, 'jug', 0xffffff, '#1f4fbf', [0.1, 0.2, 0.1]],
  ['dairy', 'Cowbelle', 'Salted Butter', '250g', 199, 'box', 0xffe066, '#d4a017', [0.12, 0.05, 0.07], { top: 1 }],
  ['dairy', 'Emporium', 'Mature Cheddar', '400g', 239, 'box', 0xffd84d, '#5b2a86', [0.14, 0.06, 0.1], { top: 1 }],
  ['dairy', 'Emporium', 'Grated Mozzarella', '250g', 149, 'bag', 0xffffff, '#1aa34a', [0.15, 0.2, 0.04]],
  ['dairy', 'Brooklea', 'Greek Style Yogurt', '500g', 89, 'pot', 0xffffff, '#1f4fbf', [0.055, 0.1]],
  ['dairy', 'Brooklea', 'Strawberry Yogurts', '4x125g', 75, 'box', 0xf48fb1, '#e91e63', [0.15, 0.08, 0.1]],
  ['dairy', 'Woodside Farms', 'Free Range Eggs', '6 pack', 129, 'eggs', 0xb9a888, '#6b8e23', [0.16, 0.07, 0.1]],
  ['dairy', 'Woodside Farms', 'Large Eggs', '12 pack', 239, 'eggs', 0xb9a888, '#8b5a2b', [0.3, 0.07, 0.1]],
  ['dairy', 'Cowbelle', 'Double Cream', '300ml', 115, 'pot', 0xffffff, '#ffb300', [0.045, 0.08]],
  ['dairy', 'Brooklea', 'Fromage Frais Tubes', '9 pack', 135, 'box', 0x81d4fa, '#039be5', [0.18, 0.05, 0.12], { top: 1 }],
  // Bakery
  ['bakery', 'Village Bakery', 'Medium White Bread', '800g', 75, 'bread', 0xd9a35b, '#1f4fbf', [0.13, 0.13, 0.26]],
  ['bakery', 'Village Bakery', 'Wholemeal Bread', '800g', 85, 'bread', 0x8d5a2b, '#8b4513', [0.13, 0.13, 0.26]],
  ['bakery', 'Village Bakery', 'Crumpets', '6 pack', 45, 'bag', 0xe0b070, '#ff7a00', [0.12, 0.1, 0.1]],
  ['bakery', 'Village Bakery', 'Croissants', '4 pack', 129, 'bag', 0xd99a3a, '#c8102e', [0.2, 0.08, 0.14]],
  ['bakery', 'Specially Selected', 'Sourdough Loaf', '400g', 149, 'loaf', 0xc8955a, '#3e2723', [0.14, 0.1, 0.2]],
  ['bakery', 'Village Bakery', 'Hot Cross Buns', '6 pack', 79, 'bag', 0xb5773a, '#ff7a00', [0.18, 0.08, 0.13]],
  ['bakery', 'Village Bakery', 'Plain Bagels', '5 pack', 99, 'bag', 0xd8b07a, '#00838f', [0.13, 0.13, 0.08]],
  ['bakery', 'Village Bakery', 'Chocolate Muffins', '4 pack', 139, 'box', 0x5d4037, '#4e342e', [0.18, 0.09, 0.14], { top: 1 }],
  // Meat & fish
  ['meat', 'Ashfield Farm', 'Beef Mince 5% Fat', '500g', 349, 'tray', 0xb71c1c, '#c8102e', [0.2, 0.05, 0.14]],
  ['meat', 'Ashfield Farm', 'Chicken Breast Fillets', '650g', 449, 'tray', 0xf2b8a0, '#1aa34a', [0.22, 0.05, 0.16]],
  ['meat', 'Ashfield Farm', 'Pork Sausages', '8 pack', 129, 'tray', 0xd98c7a, '#0b1f5c', [0.2, 0.05, 0.12]],
  ['meat', 'Ashfield Farm', 'Smoked Back Bacon', '300g', 189, 'tray', 0xe57373, '#6d4c41', [0.18, 0.03, 0.12]],
  ['meat', 'The Fishmonger', 'Salmon Fillets', '2 pack', 349, 'tray', 0xff8a65, '#039be5', [0.18, 0.04, 0.12]],
  ['meat', 'Ashfield Farm', 'Whole Chicken', '1.5kg', 399, 'tray', 0xf5d0b0, '#2e7d32', [0.24, 0.12, 0.18]],
  ['meat', 'Ashfield Farm', 'Sliced Ham', '400g', 199, 'tray', 0xf8bbd0, '#ad1457', [0.16, 0.03, 0.12]],
  // Fruit & veg (packed)
  ['fruit', "Nature's Pick", 'Cherry Tomatoes', '250g', 69, 'punnet', 0xe3203a, null, [0.12, 0.06, 0.1]],
  ['fruit', "Nature's Pick", 'Strawberries', '400g', 199, 'punnet', 0xd50000, null, [0.15, 0.07, 0.11]],
  ['fruit', "Nature's Pick", 'Blueberries', '150g', 149, 'punnet', 0x283593, null, [0.1, 0.05, 0.1]],
  ['fruit', "Nature's Pick", 'Easy Peelers', '600g', 99, 'net', 0xff9800, null, [0.05, 6]],
  ['fruit', "Nature's Pick", 'Avocados', '2 pack', 89, 'net', 0x33691e, null, [0.045, 2]],
  ['fruit', "Nature's Pick", 'Cucumber', 'each', 59, 'long', 0x2e7d32, null, [0.03, 0.3]],
  ['fruit', "Nature's Pick", 'Broccoli', 'each', 59, 'broccoli', 0x2e7d32, null, [0.07, 0.12]],
  ['fruit', "Nature's Pick", 'Iceberg Lettuce', 'each', 59, 'ball', 0x9ccc65, null, [0.08, 1]],
  ['fruit', "Nature's Pick", 'Sweet Peppers', '3 pack', 99, 'net', 0xe53935, null, [0.045, 3], { mix: [0xe53935, 0xfdd835, 0x43a047] }],
  ['fruit', "Nature's Pick", 'Washed Potatoes', '2kg', 99, 'sack', 0xc8a165, '#6d4c41', [0.2, 0.22, 0.12]],
  ['fruit', "Nature's Pick", 'Mushrooms', '250g', 69, 'punnet', 0xd7ccc8, null, [0.12, 0.06, 0.1]],
  ['fruit', "Nature's Pick", 'Grapes', '500g', 149, 'punnet', 0x7cb342, null, [0.14, 0.07, 0.1]],
  // Frozen
  ['frozen', 'Italiamo', 'Margherita Pizza', 'stonebaked', 139, 'box', 0x1aa34a, '#1aa34a', [0.27, 0.04, 0.27], { top: 1 }],
  ['frozen', 'Four Seasons', 'Garden Peas', '1kg', 115, 'bag', 0x43a047, '#2e7d32', [0.18, 0.26, 0.05]],
  ['frozen', 'Four Seasons', 'Oven Chips', '1.5kg', 149, 'bag', 0xffca28, '#c8102e', [0.2, 0.3, 0.06]],
  ['frozen', 'The Fishmonger', 'Fish Fingers', '10 pack', 135, 'box', 0x1565c0, '#1565c0', [0.2, 0.04, 0.13], { top: 1 }],
  ['frozen', 'Gianni\'s', 'Vanilla Ice Cream', '2L', 159, 'tub', 0xfff8e1, '#8d6e63', [0.1, 0.12]],
  ['frozen', 'Gianni\'s', 'Choc Ice Lollies', '6 pack', 129, 'box', 0x4e342e, '#3e2723', [0.18, 0.06, 0.13], { top: 1 }],
  ['frozen', 'Ashfield Farm', 'Chicken Nuggets', '600g', 199, 'bag', 0xffb300, '#e65100', [0.2, 0.25, 0.05]],
  ['frozen', 'Four Seasons', 'Yorkshire Puddings', '12 pack', 89, 'box', 0xffcc80, '#c8102e', [0.2, 0.05, 0.16], { top: 1 }],
  // Snacks & sweets
  ['snacks', 'Snackrite', 'Ready Salted Crisps', '6 pack', 89, 'bag', 0xd0101e, '#d0101e', [0.2, 0.25, 0.06]],
  ['snacks', 'Snackrite', 'Cheese & Onion Crisps', '6 pack', 89, 'bag', 0x1565c0, '#1565c0', [0.2, 0.25, 0.06]],
  ['snacks', 'Snackrite', 'Sour Cream Stackers', '200g', 109, 'tube', 0x2e7d32, '#2e7d32', [0.04, 0.24]],
  ['snacks', 'Dairyfine', 'Milk Chocolate', '200g', 129, 'box', 0x5b2a86, '#5b2a86', [0.18, 0.02, 0.08], { top: 1 }],
  ['snacks', 'Moser Roth', 'Dark Chocolate 70%', '5x25g', 169, 'box', 0x263238, '#263238', [0.16, 0.02, 0.09], { top: 1 }],
  ['snacks', 'Sweet Like', 'Jelly Babies', '190g', 65, 'bag', 0xff4081, '#ff4081', [0.14, 0.18, 0.04]],
  ['snacks', 'Belmont', 'Chocolate Digestives', '400g', 99, 'roll', 0x6d4c41, '#4e342e', [0.035, 0.2]],
  ['snacks', 'Belmont', 'Custard Creams', '400g', 45, 'roll', 0xffe082, '#f9a825', [0.035, 0.2]],
  ['snacks', 'Snackrite', 'Salted Popcorn', '100g', 79, 'bag', 0xfff176, '#c8102e', [0.15, 0.2, 0.05]],
  ['snacks', 'Harvest Morn', 'Choc Chip Cereal Bars', '6 pack', 89, 'box', 0xff8f00, '#ff8f00', [0.18, 0.05, 0.08]],
  // Drinks
  ['drinks', 'Vive', 'Cola Can', '330ml', 45, 'can', 0xd0101e, '#d0101e', [0.033, 0.115]],
  ['drinks', 'Vive', 'Cola Zero', '2L', 99, 'bottle', 0x212121, '#212121', [0.05, 0.32], { tint: 0x4e342e }],
  ['drinks', 'Glen Avon', 'Still Water', '2L', 42, 'bottle', 0x9ad8ff, '#2ab4ea', [0.05, 0.32]],
  ['drinks', 'Glen Avon', 'Sparkling Water', '1.5L', 39, 'bottle', 0x9ad8ff, '#43a047', [0.045, 0.29]],
  ['drinks', 'The Juice Co.', 'Orange Juice', '1L', 99, 'carton', 0xff8c1a, '#ff8c1a', [0.09, 0.22, 0.07]],
  ['drinks', 'The Juice Co.', 'Apple Juice', '1L', 89, 'carton', 0x9ccc65, '#558b2f', [0.09, 0.22, 0.07]],
  ['drinks', 'Sun Pop', 'Orange Fizz Cans', '330ml', 35, 'can', 0xff9800, '#ff9800', [0.033, 0.115]],
  ['drinks', 'Red Thunder', 'Energy Drink', '250ml', 49, 'can', 0x1565c0, '#1565c0', [0.028, 0.13]],
  ['drinks', 'Westcliff', 'Tea Bags', '240 pack', 249, 'box', 0xc8102e, '#c8102e', [0.15, 0.13, 0.13]],
  ['drinks', 'Alcafé', 'Instant Coffee', '200g', 349, 'jar', 0x3e2723, '#3e2723', [0.045, 0.14]],
  ['drinks', 'Vitafit', 'Blackcurrant Squash', '1L', 89, 'bottle', 0x6a1b9a, '#6a1b9a', [0.045, 0.27], { tint: 0x6a1b9a }],
  // Cupboard
  ['cupboard', 'Bramwells', 'Baked Beans', '410g', 39, 'can', 0x1f8fd6, '#1f8fd6', [0.037, 0.11]],
  ['cupboard', 'Bramwells', 'Tomato Soup', '400g', 49, 'can', 0xe53935, '#e53935', [0.037, 0.11]],
  ['cupboard', 'The Fishmonger', 'Tuna Chunks', '145g', 79, 'can', 0x0277bd, '#0277bd', [0.042, 0.04]],
  ['cupboard', 'Cucina', 'Fusilli Pasta', '500g', 49, 'bag', 0xf5d76e, '#1aa34a', [0.13, 0.2, 0.05]],
  ['cupboard', 'Cucina', 'Spaghetti', '500g', 39, 'bag', 0xf5d76e, '#0b1f5c', [0.08, 0.3, 0.03]],
  ['cupboard', 'Cucina', 'Tomato Pasta Sauce', '500g', 79, 'jar', 0xc62828, '#c62828', [0.045, 0.13]],
  ['cupboard', 'Harvest Morn', 'Corn Flakes', '500g', 79, 'box', 0xffc20e, '#ffc20e', [0.2, 0.28, 0.07], { fg: '#c8102e' }],
  ['cupboard', 'Harvest Morn', 'Choco Hoops', '375g', 99, 'box', 0x6d4c41, '#ffb300', [0.19, 0.26, 0.07]],
  ['cupboard', 'Harvest Morn', 'Porridge Oats', '1kg', 85, 'bag', 0xd7ccc8, '#1f4fbf', [0.16, 0.24, 0.07]],
  ['cupboard', 'Bramwells', 'Strawberry Jam', '454g', 79, 'jar', 0xad1457, '#ad1457', [0.04, 0.11]],
  ['cupboard', 'Nutoka', 'Hazelnut Spread', '400g', 129, 'jar', 0x4e342e, '#e65100', [0.045, 0.11]],
  ['cupboard', 'Everyday Essentials', 'Long Grain Rice', '1kg', 65, 'bag', 0xffffff, '#1f4fbf', [0.14, 0.22, 0.06]],
  ['cupboard', 'Everyday Essentials', 'Plain Flour', '1.5kg', 75, 'bag', 0xfafafa, '#6d4c41', [0.15, 0.24, 0.08]],
  ['cupboard', 'Bramwells', 'Tomato Ketchup', '460g', 69, 'squeezy', 0xd32f2f, '#d32f2f', [0.04, 0.2]],
  ['cupboard', 'Stonemill', 'Mixed Herbs', '14g', 49, 'jar', 0x558b2f, '#33691e', [0.025, 0.08]],
  // Household
  ['house', 'Saxon', 'Toilet Tissue', '9 rolls', 399, 'rolls', 0xffffff, '#2ab4ea', [0.3, 0.22, 0.3]],
  ['house', 'Saxon', 'Kitchen Towel', '2 rolls', 189, 'rolls2', 0xffffff, '#43a047', [0.24, 0.24, 0.12]],
  ['house', 'Magnum', 'Washing Up Liquid', '500ml', 49, 'squeezy', 0x66bb6a, '#2e7d32', [0.035, 0.22]],
  ['house', 'Almat', 'Bio Laundry Pods', '24 pack', 349, 'tub', 0xff7043, '#ff7043', [0.09, 0.14]],
  ['house', 'Magnum', 'Bin Bags', '20 pack', 149, 'roll', 0x212121, '#212121', [0.05, 0.14]],
  ['house', 'Lacura', 'Shampoo', '400ml', 99, 'squeezy', 0x7e57c2, '#5e35b1', [0.035, 0.22]],
  ['house', 'Lacura', 'Toothpaste', '100ml', 45, 'box', 0xffffff, '#1565c0', [0.18, 0.04, 0.04]],
  ['house', 'Mamia', 'Baby Wipes', '64 pack', 59, 'bag', 0xe3f2fd, '#42a5f5', [0.2, 0.06, 0.11], { top: 1 }],
  ['house', 'Magnum', 'Kitchen Sponges', '10 pack', 89, 'box', 0xffeb3b, '#43a047', [0.15, 0.06, 0.1], { top: 1 }],
  // Christmas
  ['xmas', 'Specially Selected', 'Mince Pies', '6 pack', 149, 'box', 0x8b0000, '#8b0000', [0.2, 0.06, 0.14], { top: 1, fg: '#ffd54a' }],
  ['xmas', 'Holly Lane', 'Christmas Crackers', '6 pack', 299, 'box', 0x0d6b3a, '#0d6b3a', [0.34, 0.08, 0.1], { fg: '#ffd54a' }],
  ['xmas', 'Specially Selected', 'Christmas Pudding', '454g', 249, 'pudding', 0x4e2a12, '#8b0000', [0.07, 0.08]],
  ['xmas', 'Dairyfine', 'Chocolate Selection Box', 'kids', 199, 'box', 0x1565c0, '#c8102e', [0.25, 0.04, 0.2], { top: 1 }],
  ['xmas', 'Dairyfine', 'Chocolate Advent Calendar', '24 doors', 129, 'box', 0x0d47a1, '#0d47a1', [0.24, 0.3, 0.03], { fg: '#ffd54a' }],
  ['xmas', 'Specially Selected', 'Panettone', '750g', 499, 'tub', 0xf9a825, '#5d4037', [0.08, 0.14]],
  ['xmas', 'Festive', 'Carrot Plush Toy', 'cuddly', 499, 'plush', 0xff7a00, null, [0.1, 0.1, 0.3]],
  ['xmas', 'Ashfield Farm', 'Pigs in Blankets', '12 pack', 299, 'tray', 0xc0785a, '#8b0000', [0.2, 0.05, 0.14]],
  ['xmas', 'Holly Lane', 'Wrapping Paper', '10m roll', 199, 'long', 0xc8102e, null, [0.035, 0.5], { stripes: 1 }],
  ['xmas', 'Holly Lane', 'Tub of Chocolate Tins', '600g', 449, 'tub', 0x6a1b9a, '#6a1b9a', [0.1, 0.12]],
  // Specialbuys (middle aisle)
  ['special', 'Ambiano', 'Air Fryer 4.2L', 'Specialbuy', 3499, 'bigbox', 0x263238, '#ff7a00', [0.32, 0.32, 0.3]],
  ['special', 'Ambiano', 'Electric Kettle', '1.7L', 1299, 'bigbox', 0xeceff1, '#1f4fbf', [0.24, 0.26, 0.18]],
  ['special', 'Workzone', 'Cordless Drill', '18V', 2499, 'bigbox', 0x2e7d32, '#2e7d32', [0.3, 0.1, 0.25], { top: 1 }],
  ['special', 'Crane', 'Football', 'size 5', 399, 'ball', 0xffffff, null, [0.11, 1], { pattern: 1 }],
  ['special', 'Avenue', 'Fluffy Slippers', 'size 5-6', 599, 'box', 0xf8bbd0, '#ec407a', [0.28, 0.1, 0.14], { top: 1 }],
  ['special', 'Kirkton House', 'Memory Foam Pillow', 'each', 999, 'bigbox', 0xffffff, '#7e57c2', [0.4, 0.12, 0.3], { top: 1 }],
  ['special', 'Holly Lane', 'LED Fairy Lights', '200 bulbs', 799, 'box', 0x0d6b3a, '#0d6b3a', [0.22, 0.08, 0.16], { top: 1, fg: '#ffd54a' }],
  ['special', 'Crane', 'Yoga Mat', 'each', 699, 'long', 0x26a69a, null, [0.07, 0.5]],
  ['special', 'Lightway', 'Kids Torch', 'LED', 299, 'box', 0xffeb3b, '#f57f17', [0.2, 0.06, 0.06]],
  ['special', 'Bauhaus Gaming', 'Wireless Controller', 'PC & TV', 1499, 'box', 0x111111, '#c8102e', [0.2, 0.08, 0.16], { top: 1 }],
];
const LOOSE = [
  { id: 'bananas', name: 'Bananas Loose', perKg: 89, kind: 'bananas', kg: [0.7, 1.3] },
  { id: 'apples', name: 'Red Apples Loose', perKg: 199, kind: 'fruitbag', c: 0xc81d25, n: 5, r: 0.038, kg: [0.5, 1.1] },
  { id: 'onions', name: 'Brown Onions Loose', perKg: 79, kind: 'fruitbag', c: 0xa0622d, n: 4, r: 0.04, kg: [0.4, 1.0] },
  { id: 'carrots', name: 'Carrots Loose', perKg: 59, kind: 'carrots', kg: [0.3, 0.9] },
  { id: 'potatoes', name: 'Baking Potatoes Loose', perKg: 89, kind: 'fruitbag', c: 0xc8a165, n: 3, r: 0.05, kg: [0.6, 1.4] },
  { id: 'lemons', name: 'Lemons Loose', perKg: 249, kind: 'fruitbag', c: 0xfdd835, n: 3, r: 0.032, kg: [0.2, 0.5] },
];
const PLU_CHOICES = [
  { id: 'bananas', label: 'Bananas', emoji: '🍌' }, { id: 'apples', label: 'Apples', emoji: '🍎' }, { id: 'onions', label: 'Onions', emoji: '🧅' },
  { id: 'carrots', label: 'Carrots', emoji: '🥕' }, { id: 'potatoes', label: 'Potatoes', emoji: '🥔' }, { id: 'lemons', label: 'Lemons', emoji: '🍋' },
];
const PRODUCTS = RAW.map(([cat, brand, prod, size, p, kind, c, lc, dims, x = {}], i) => ({
  id: 'p' + i, cat, name: `${brand} ${prod} ${size}`, p, kind, c, lab: lc ? [brand.toUpperCase(), prod, size] : null,
  lc: lc ? [lc, x.fg || '#fff'] : null, dims, x,
})).concat(LOOSE.map(l => Object.assign({ loose: true, cat: 'loose', x: {} }, l)));
const CATS = [...new Set(PRODUCTS.map(p => p.cat))];

function labelTex(def) {
  if (def._tex) return def._tex;
  const [bg, fg] = def.lc;
  const W = LOW ? 128 : 256;
  def._tex = canvasTex(W, W, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, h * 0.74, w, h * 0.08);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    def.lab.forEach((t, k) => { fitText(g, t, w * 0.9, w * (k === 0 ? 0.17 : 0.15)); g.fillText(t, w / 2, h * (0.2 + k * 0.2)); });
    g.fillStyle = '#fff'; g.fillRect(w * 0.6, h * 0.84, w * 0.34, h * 0.13); g.fillStyle = '#000';
    for (let x = 0; x < 24; x++) if (Math.random() > 0.4) g.fillRect(w * 0.62 + x * w * 0.0125, h * 0.855, Math.random() > 0.5 ? 2 : 1, h * 0.1);
  });
  return def._tex;
}
const clearMat = (c = 0xffffff, o = 0.3) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });

function buildProduct(def) {
  const g = new THREE.Group();
  const col = M(def.c ?? 0xffffff);
  const lab = def.lab ? new THREE.MeshLambertMaterial({ map: labelTex(def) }) : col;
  const D = def.dims || [], x = def.x || {};
  const boxy = (w, h, d, top) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), top ? [col, col, lab, col, col, col] : [col, col, col, col, lab, col]); m.position.y = h / 2; if (!LOW) m.castShadow = true; g.add(m); return m; };
  const round = (rt, rb, h, side = lab, capC = 0xc0c4c8) => { const m = cyl(rt, rb, h, [side, M(capC), M(capC)], 18, g); m.position.y = h / 2; m.rotation.y = Math.PI; return m; };
  switch (def.kind) {
    case 'box': case 'bigbox': boxy(D[0], D[1], D[2], x.top);
      if (def.kind === 'bigbox') { box(D[0] * 0.3, 0.012, D[2] * 0.9, M(0xc8a165), 0, D[1] + 0.006, 0, g); }
      break;
    case 'bag': { const m = boxy(D[0], D[1], D[2], x.top); box(D[0] * 1.02, 0.015, D[2] * 0.4, col, 0, D[1] + 0.005, 0, g); m.scale.z = 1; break; }
    case 'tray': {
      box(D[0], D[1] * 0.5, D[2], M(0x222222), 0, D[1] * 0.25, 0, g);
      const meat = box(D[0] * 0.85, D[1] * 0.6, D[2] * 0.8, col, 0, D[1] * 0.55, 0); g.add(meat);
      const film = new THREE.Mesh(new THREE.BoxGeometry(D[0], 0.004, D[2]), [col, col, lab, col, col, col]); film.position.y = D[1] * 0.9; g.add(film);
      film.material = [clearMat(), clearMat(), lab, clearMat(), clearMat(), clearMat()]; film.scale.set(0.6, 1, 0.6); film.position.x = D[0] * 0.15;
      break;
    }
    case 'carton': boxy(D[0], D[1], D[2]); { const t = box(D[0], 0.03, D[2] * 0.6, M(0xffffff), 0, D[1] + 0.015, 0, g); const cap = cyl(0.012, 0.012, 0.015, M(0xff7a00), 8, g); cap.position.set(0.02, D[1] + 0.035, 0.01); } break;
    case 'can': round(D[0], D[0], D[1]); break;
    case 'pot': round(D[0], D[0] * 0.8, D[1], lab, 0xe0e0e0); break;
    case 'tub': round(D[0], D[0] * 0.92, D[1], lab, def.c); break;
    case 'jar': { round(D[0], D[0], D[1] * 0.82, lab, 0x888888); const lid = cyl(D[0] * 0.9, D[0] * 0.9, D[1] * 0.18, M(0xd4af37), 14, g); lid.position.y = D[1] * 0.91; break; }
    case 'tube': { round(D[0], D[0], D[1], lab, 0xbdbdbd); break; }
    case 'roll': { const m = cyl(D[0], D[0], D[1], [lab, col, col], 14, g); m.rotation.set(0, 0, Math.PI / 2); m.position.y = D[0]; break; }
    case 'squeezy': { round(D[0], D[0] * 1.1, D[1] * 0.85); const cap = cyl(D[0] * 0.5, D[0] * 0.7, D[1] * 0.15, M(0xffffff), 10, g); cap.position.y = D[1] * 0.92; break; }
    case 'bottle': {
      const tint = x.tint ?? 0xcdeeff;
      const body = cyl(D[0], D[0], D[1] * 0.75, clearMat(tint, 0.6), 16, g); body.position.y = D[1] * 0.375;
      const neck = cyl(0.018, D[0], D[1] * 0.18, clearMat(tint, 0.6), 12, g); neck.position.y = D[1] * 0.84;
      const band = cyl(D[0] * 1.03, D[0] * 1.03, D[1] * 0.25, [lab, col, col], 16, g); band.position.y = D[1] * 0.4; band.rotation.y = Math.PI;
      const cap = cyl(0.02, 0.02, 0.03, M(0x1f4fbf), 10, g); cap.position.y = D[1] * 0.95;
      break;
    }
    case 'jug': {
      const m = new THREE.Mesh(new THREE.BoxGeometry(D[0], D[1] * 0.82, D[2]), [col, col, col, col, lab, col]); m.position.y = D[1] * 0.41; g.add(m);
      const sh = cyl(0.03, D[0] * 0.5, D[1] * 0.12, col, 10, g); sh.position.y = D[1] * 0.88;
      const cap = cyl(0.025, 0.025, 0.03, M(def.lc[0] === '#1aa34a' ? 0x1aa34a : 0x1f4fbf), 10, g); cap.position.y = D[1] - 0.01;
      box(0.025, D[1] * 0.45, 0.04, col, D[0] / 2 + 0.015, D[1] * 0.55, 0, g);
      break;
    }
    case 'bread': case 'loaf': {
      const loaf = col;
      const m = new THREE.Mesh(new THREE.BoxGeometry(D[0], D[1] * 0.7, D[2]), [loaf, loaf, loaf, loaf, lab, loaf]); m.position.y = D[1] * 0.35; g.add(m);
      const top = new THREE.Mesh(new THREE.CylinderGeometry(D[0] / 2, D[0] / 2, D[2], 12, 1, false, -Math.PI / 2, Math.PI), M(0xb8742f));
      top.rotation.set(Math.PI / 2, Math.PI / 2, 0); top.position.y = D[1] * 0.7; g.add(top);
      if (def.kind === 'bread') { const bag = new THREE.Mesh(new THREE.BoxGeometry(D[0] * 1.08, D[1] * 1.2, D[2] * 1.15), clearMat(0xffffff, 0.18)); bag.position.y = D[1] * 0.58; g.add(bag); }
      break;
    }
    case 'eggs': {
      box(D[0], D[1] * 0.55, D[2], M(0xb9a888), 0, D[1] * 0.275, 0, g);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(D[0], 0.012, D[2] * 0.95), [col, col, lab, col, col, col]); lid.position.y = D[1] * 0.75; g.add(lid);
      break;
    }
    case 'rolls': case 'rolls2': {
      const n = def.kind === 'rolls' ? 2 : 1, r = def.kind === 'rolls' ? 0.068 : 0.06;
      for (let a = 0; a < 2; a++) for (let b = 0; b < n; b++) { const m = cyl(r, r, D[1], M(0xfafafa), 14, g); m.position.set(-0.07 + a * 0.14 * (def.kind === 'rolls' ? 1 : 0.85), D[1] / 2, n > 1 ? -0.07 + b * 0.14 : 0); }
      const band = new THREE.Mesh(new THREE.BoxGeometry(D[0] * 0.95, 0.09, D[2] * 0.95), [lab, lab, col, col, lab, lab]); band.position.y = D[1] * 0.55; g.add(band);
      break;
    }
    case 'punnet': {
      box(D[0], D[1] * 0.6, D[2], clearMat(0xffffff, 0.35), 0, D[1] * 0.3, 0, g);
      const sg = new THREE.SphereGeometry(0.02, 8, 6);
      for (let k = 0; k < 6; k++) { const t = new THREE.Mesh(sg, col); t.position.set(-D[0] / 3 + (k % 3) * D[0] / 3, D[1] * 0.55, -D[2] / 4 + Math.floor(k / 3) * D[2] / 2); g.add(t); }
      break;
    }
    case 'net': {
      const sg = new THREE.SphereGeometry(D[0], 10, 8);
      for (let k = 0; k < D[1]; k++) { const s = new THREE.Mesh(sg, x.mix ? M(x.mix[k % x.mix.length]) : col); s.position.set(((k % 3) - 1) * D[0] * 1.8, D[0] + Math.floor(k / 3) * D[0] * 1.5, (k % 2) * D[0] * 0.8); g.add(s); }
      break;
    }
    case 'long': {
      const m = cyl(D[0], D[0], D[1], x.stripes ? new THREE.MeshLambertMaterial({ map: stripeTexture() }) : col, 12, g); m.rotation.x = Math.PI / 2; m.position.y = D[0]; break;
    }
    case 'broccoli': {
      const st = cyl(0.025, 0.03, D[1] * 0.5, M(0x7cb342), 8, g); st.position.y = D[1] * 0.25;
      const hd = new THREE.Mesh(new THREE.SphereGeometry(D[0], 10, 8), col); hd.position.y = D[1] * 0.65; hd.scale.y = 0.75; g.add(hd);
      break;
    }
    case 'ball': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(D[0], 16, 12), x.pattern ? new THREE.MeshLambertMaterial({ map: ballTexture() }) : col); m.position.y = D[0]; g.add(m); break;
    }
    case 'sack': { const m = boxy(D[0], D[1], D[2]); const t = box(D[0] * 0.6, 0.03, D[2] * 0.5, col, 0, D[1] + 0.01, 0, g); break; }
    case 'pudding': {
      const m = new THREE.Mesh(new THREE.SphereGeometry(D[0], 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), col); g.add(m);
      const top = new THREE.Mesh(new THREE.SphereGeometry(D[0] * 0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(0xfffde7)); top.position.y = D[0] * 0.75; top.scale.y = 0.4; g.add(top);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), M(0xc8102e)); h.position.y = D[0] + 0.005; g.add(h);
      break;
    }
    case 'plush': {
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.05, D[2], 12), col); body.rotation.x = -Math.PI / 2; body.position.y = 0.05; g.add(body);
      for (let k = -1; k <= 1; k++) { const lf = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.09, 6), M(0x18b85a)); lf.rotation.x = Math.PI / 2 + k * 0.4; lf.position.set(k * 0.015, 0.05, -D[2] / 2 - 0.03); g.add(lf); }
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), M(0x111111)); e.position.set(sx * 0.018, 0.085, 0.0); g.add(e); }
      break;
    }
    case 'bananas': {
      const y = M(0xffd21f);
      for (let k = 0; k < 5; k++) {
        const b = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.019, 6, LOW ? 8 : 14, Math.PI / 2.2), y);
        b.rotation.set(Math.PI / 2, 0, -Math.PI * 0.55); b.position.set(0.06, 0.025 + k * 0.006, -0.03 + k * 0.018); g.add(b);
      }
      box(0.03, 0.03, 0.04, M(0x4a3b1c), -0.04, 0.03, 0.01, g);
      break;
    }
    case 'carrots': {
      for (let k = 0; k < 5; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.18, 8), M(0xff7a00)); c.rotation.x = Math.PI / 2; c.position.set(-0.05 + k * 0.025, 0.02 + (k % 2) * 0.02, 0); g.add(c); }
      box(0.14, 0.07, 0.22, clearMat(0xffffff, 0.2), 0, 0.035, 0, g);
      break;
    }
    case 'fruitbag': {
      const sg = new THREE.SphereGeometry(def.r, 10, 8);
      for (let k = 0; k < def.n; k++) { const s = new THREE.Mesh(sg, M(def.c)); s.scale.y = 0.9; s.position.set(-def.r * 1.2 + (k % 3) * def.r * 1.2, def.r + Math.floor(k / 3) * def.r * 1.5, (k % 2) * def.r); g.add(s); }
      box(def.r * 4.5, def.r * 3.4, def.r * 3, clearMat(0xffffff, 0.2), 0, def.r * 1.7, 0, g);
      break;
    }
  }
  const bb = new THREE.Box3().setFromObject(g); const sz = bb.getSize(new THREE.Vector3());
  const hb = new THREE.Mesh(new THREE.BoxGeometry(Math.max(sz.x, 0.16) + 0.05, Math.max(sz.y, 0.12) + 0.06, Math.max(sz.z, 0.16) + 0.05), new THREE.MeshBasicMaterial({ visible: false }));
  hb.position.y = sz.y / 2; g.add(hb);
  g.userData.hit = hb; g.userData.depth = sz.z; g.userData.height = sz.y;
  return g;
}
let _stripeT, _ballT;
function stripeTexture() { return _stripeT || (_stripeT = canvasTex(64, 64, (g) => { g.fillStyle = '#c8102e'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#ffd54a'; for (let i = 0; i < 64; i += 16) g.fillRect(i, 0, 6, 64); g.fillStyle = '#fff'; g.fillRect(0, 28, 64, 4); })); }
function ballTexture() { return _ballT || (_ballT = canvasTex(128, 64, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#111'; for (let i = 0; i < 6; i++) { g.beginPath(); const cx = 10 + i * 22, cy = i % 2 ? 20 : 44; for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.lineTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8); } g.fill(); } })); }

function buildDivider() {
  const g = new THREE.Group();
  const t = canvasTex(256, 32, (gg, w, h) => { gg.fillStyle = '#ffc20e'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#0b1f5c'; gg.font = 'bold 22px Arial'; gg.textAlign = 'center'; gg.fillText('NEXT CUSTOMER', w / 2, 24); });
  const lm = new THREE.MeshLambertMaterial({ map: t }), y = M(0xffc20e);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.04, 0.05), [y, y, y, y, lm, lm]);
  m.position.y = 0.02; g.add(m); g.userData.depth = 0.05;
  return g;
}

// ---------- people ----------
const SHIRTS = [0xc8102e, 0x2e7d32, 0x283593, 0x6d4c41, 0x455a64, 0x8e24aa, 0xef6c00, 0x00838f, 0x212121];
const SKINS = [0xf1c7a3, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
const HAIR = [0x2b1b0e, 0x4a2f1b, 0xb8860b, 0x111111, 0x9e9e9e, 0xa0522d];
const HELLOS = ['Hiya!', 'Hello! 😊', 'Alright?', 'Merry Christmas! 🎄', 'Morning!', 'Busy today, innit?', 'Hi there!'];
const CARD_LINES = ['Card please 💳', "I'll tap my card", 'Contactless, yeah?'];
const CASH_LINES = ["I'll pay cash 💷", 'Cash okay?', 'Got cash here'];
const BYES = ['Cheers, bye!', 'Thanks, have a good one!', 'Merry Christmas! 🎅', 'Wow, that was fast!', 'Ta-ra!'];
const WAIT_LINES = ['Hello? Anyone on this till? 👀', 'Is this till open?', "Where's the cashier gone?"];
let _jumperT;
function buildPerson() {
  const g = new THREE.Group();
  let shirtMat = M(pick(SHIRTS));
  if (Math.random() < 0.3) {
    _jumperT = _jumperT || canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#b71c1c'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (let y = 20; y < h; y += 40) { c.fillRect(0, y, w, 6); for (let x = 8; x < w; x += 22) { c.beginPath(); c.moveTo(x, y + 26); c.lineTo(x + 8, y + 12); c.lineTo(x + 16, y + 26); c.fill(); } } c.fillStyle = '#2e7d32'; c.fillRect(0, h - 14, w, 14); });
    shirtMat = new THREE.MeshLambertMaterial({ map: _jumperT });
  }
  const legs = M(pick([0x1b2a49, 0x333333, 0x5d4037, 0x37474f]));
  const L1 = box(0.12, 0.8, 0.14, legs, -0.08, 0.4, 0, g), L2 = box(0.12, 0.8, 0.14, legs, 0.08, 0.4, 0, g);
  L1.geometry.translate(0, -0.4, 0); L1.position.y = 0.8; L2.geometry = L1.geometry; L2.position.y = 0.8;
  box(0.38, 0.6, 0.22, shirtMat, 0, 1.1, 0, g);
  const A1 = box(0.09, 0.55, 0.11, shirtMat, -0.24, 1.38, 0, g), A2 = box(0.09, 0.55, 0.11, shirtMat, 0.24, 1.38, 0, g);
  A1.geometry.translate(0, -0.27, 0); A2.geometry = A1.geometry;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, LOW ? 10 : 16, LOW ? 8 : 12), M(pick(SKINS))); head.position.y = 1.55; g.add(head);
  const hr = Math.random();
  if (hr < 0.25) {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 12), M(0xd50000)); hat.position.y = 1.72; hat.rotation.z = 0.25; g.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0xffffff)); pom.position.set(-0.05, 1.82, 0); g.add(pom);
    const rim = cyl(0.125, 0.125, 0.04, M(0xffffff), 14, g); rim.position.y = 1.63;
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(hr < 0.85 ? pick(HAIR) : pick([0x1565c0, 0x2e7d32, 0xf9a825]))); hair.position.y = 1.57; g.add(hair);
  }
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), M(0x111111)); e.position.set(sx * 0.045, 1.57, 0.11); g.add(e); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 4, 10, Math.PI), M(0x7a2b2b)); smile.position.set(0, 1.51, 0.112); smile.rotation.z = Math.PI; g.add(smile);
  g.userData.limbs = { L1, L2, A1, A2 };
  g.scale.setScalar(rand(0.92, 1.05));
  return g;
}
function animLimbs(m, walking) {
  const L = m.userData.limbs, sw = walking ? Math.sin(now() / 120 + (m.userData.ph || 0)) * 0.5 : 0;
  L.L1.rotation.x = sw; L.L2.rotation.x = -sw;
  if (!m.userData.pushing) { L.A1.rotation.x = -sw * 0.6; L.A2.rotation.x = sw * 0.6; }
}

// basket "personalities" so every shop feels different
const SHOPPER_TYPES = [
  { name: 'big family shop', n: [10, 18], w: { dairy: 3, bakery: 2, meat: 2, fruit: 2, frozen: 2, snacks: 2, drinks: 2, cupboard: 3, house: 2, loose: 2, xmas: 1, special: 0.3 } },
  { name: 'snack attack', n: [3, 8], w: { snacks: 6, drinks: 4, xmas: 1, frozen: 1 } },
  { name: 'Christmas shopper', n: [5, 12], w: { xmas: 6, snacks: 2, bakery: 1, meat: 1, drinks: 1, special: 1 } },
  { name: 'middle-aisle hunter', n: [1, 4], w: { special: 6, snacks: 1, house: 1 } },
  { name: 'healthy', n: [4, 9], w: { fruit: 5, loose: 4, dairy: 2, meat: 1, drinks: 1 } },
  { name: 'student', n: [3, 8], w: { frozen: 4, cupboard: 4, drinks: 2, snacks: 2 } },
  { name: 'quick top-up', n: [1, 4], w: { dairy: 4, bakery: 3, loose: 1, drinks: 1 } },
  { name: 'cleaning day', n: [3, 7], w: { house: 6, cupboard: 1, drinks: 1 } },
];
const BY_CAT = {}; for (const p of PRODUCTS) (BY_CAT[p.cat] = BY_CAT[p.cat] || []).push(p);
function makeBasket() {
  const t = pick(SHOPPER_TYPES); const n = randi(t.n[0], t.n[1]);
  const cats = Object.entries(t.w); const tot = cats.reduce((s, [, w]) => s + w, 0);
  const out = [];
  for (let i = 0; i < n; i++) {
    let r = Math.random() * tot, cat = cats[0][0];
    for (const [c, w] of cats) { r -= w; if (r <= 0) { cat = c; break; } }
    const d = pick(BY_CAT[cat]);
    out.push(d);
    if (!d.loose && Math.random() < 0.12 && out.length < n) { out.push(d); i++; } // multiples
  }
  return out;
}

// ---------- game state ----------
const S = {
  started: false, paused: false, open: true, mode: 'till',
  items: [], customers: [], leaving: [], tweens: [],
  packSlots: 0,
  stats: { scanned: 0, served: 0, scans: [] },
  spawnT: 1.2, flash: 0, modal: null, hintShown: true, lastSale: 0,
};
let custId = 0;
const current = () => S.customers[0] || null;

function spawnCustomer() {
  const mesh = buildPerson(); mesh.userData.ph = Math.random() * 100;
  mesh.position.set(-1.1 + rand(-0.1, 0.1), 0, -16);
  scene.add(mesh);
  const list = makeBasket();
  S.customers.push({ id: ++custId, mesh, toLoad: list, phase: 'walkIn', path: [LOAD_SPOT.clone()], loadT: 0.8, lines: [], firstScan: null, lastScan: null, dividerPlaced: false, pay: Math.random() < 0.68 ? 'card' : 'cash', said: false, waitT: 0 });
}

function say(text, ms = 2200) {
  const el = $('#say'); el.textContent = text; el.classList.add('on');
  clearTimeout(say.t); say.t = setTimeout(() => el.classList.remove('on'), ms);
}
function beltItems() { return S.items.filter(i => i.state === 'belt').sort((a, b) => b.z - a.z); }
function tween(dur, update, done) { const t = { t: 0, dur, update, done }; S.tweens.push(t); update(0); return t; }

function loadItem(c) {
  const its = S.items.filter(i => i.state === 'belt' || i.state === 'landing');
  let minZ = BELT.zEnd; for (const i of its) minZ = Math.min(minZ, i.z - i.depth / 2);
  const needDivider = !c.dividerPlaced && S.items.some(i => i.cust !== c && !i.divider && i.state !== 'packed');
  const def = needDivider ? null : c.toLoad[0];
  const mesh = needDivider ? buildDivider() : buildProduct(def);
  const depth = mesh.userData.depth;
  const spawnZ = BELT.zStart + 0.12 + depth / 2;
  if (spawnZ + depth / 2 + 0.04 > minZ) return false;
  if (needDivider) c.dividerPlaced = true; else c.toLoad.shift();
  const it = { def, mesh, cust: c, state: 'landing', z: spawnZ, x: BELT.x + (needDivider ? 0 : clamp(rand(-0.08, 0.08), -0.2 + 0.0, 0.2)), depth, divider: needDivider };
  mesh.rotation.y = needDivider ? 0 : rand(-0.15, 0.15);
  const from = c.mesh.position.clone().add(new THREE.Vector3(0.3, 1.0, 0));
  mesh.position.copy(from); scene.add(mesh);
  S.items.push(it);
  tween(0.35, k => { mesh.position.set(lerp(from.x, it.x, k), lerp(from.y, BELT.y, k) + Math.sin(k * Math.PI) * 0.15, lerp(from.z, it.z, k)); }, () => { it.state = 'belt'; });
  return true;
}
function packItem(it) {
  it.state = 'packed';
  const k = S.packSlots++;
  const col = k % 3, row = Math.floor(k / 3) % 8, layer = Math.floor(k / 24);
  const to = new THREE.Vector3(0.42 + col * 0.2, 0.72 + layer * 0.15, -1.15 - row * 0.28);
  const from = it.mesh.position.clone();
  tween(0.32, q => { it.mesh.position.set(lerp(from.x, to.x, q), lerp(from.y, to.y, q) + Math.sin(q * Math.PI) * 0.12, lerp(from.z, to.z, q)); });
}

// ---------- sound ----------
const SND = { ac: null };
function ac() {
  if (!settings.sound) return null;
  if (!SND.ac) { try { SND.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (SND.ac.state === 'suspended') SND.ac.resume();
  return SND.ac;
}
function tone(f, dur, type = 'square', vol = 0.12, delay = 0) {
  const a = ac(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(); const t0 = a.currentTime + delay;
  o.type = type; o.frequency.setValueAtTime(f, t0);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005); g.gain.setValueAtTime(vol, t0 + dur - 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}
const sfx = {
  beep: () => tone(2100, 0.09, 'square', 0.002 + 0.1 * (settings.vol ?? 0.8)),
  buzz: () => tone(140, 0.28, 'sawtooth', 0.12),
  ok: () => { tone(880, 0.1, 'sine', 0.2); tone(1320, 0.18, 'sine', 0.2, 0.1); },
  till: () => { tone(1568, 0.08, 'triangle', 0.15); tone(2093, 0.3, 'triangle', 0.15, 0.08); },
  coin: () => tone(rand(2600, 3200), 0.06, 'triangle', 0.08),
  door: () => { tone(220, 0.25, 'sine', 0.05); },
};
const vib = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch {} };

// ---------- scanning ----------
function canScan(it) {
  if (it.divider) return 'div';
  const c = current();
  if (!c || it.cust !== c || c.phase === 'paying' || c.phase === 'leaving') return 'next';
  return true;
}
function doScan(it) {
  if (!tillSignedOn()) { sfx.buzz(); say('Till is signed off – press SIGN ON on the keypad ⌨️'); returnToBelt(it); return; }
  const ok = canScan(it);
  if (ok !== true) {
    sfx.buzz(); vib(80);
    say(ok === 'next' ? 'Finish this customer first – press TOTAL!' : "That's the divider!");
    returnToBelt(it); return;
  }
  if (it.def.loose) { it.state = 'weigh'; moveTo(it, SCAN.x, DESK_Y + 0.05, SCAN.z, 0.12); openPLU(it); return; }
  finishScan(it, it.def.name, it.def.p);
}
function finishScan(it, name, price) {
  const c = current();
  const q = takeQty(); if (q > 1) { name = `${q} x ${name}`; price *= q; }
  task('scan', q);
  sfx.beep(); vib(15);
  S.flash = 1;
  const t = now();
  c.lines.push({ name, price, it });
  if (!c.firstScan) c.firstScan = t; c.lastScan = t;
  S.stats.scanned++; lifetime.scanned++;
  S.stats.scans.push(t);
  drawScreen();
  it.state = 'scanning';
  moveTo(it, SCAN.x, DESK_Y + 0.06, SCAN.z, 0.08, () => packItem(it));
  updateHUD();
  if (S.hintShown) { S.hintShown = false; $('#hint').classList.add('off'); }
}
function moveTo(it, x, y, z, dur, done) {
  const from = it.mesh.position.clone();
  tween(dur, k => it.mesh.position.set(lerp(from.x, x, k), lerp(from.y, y, k), lerp(from.z, z, k)), done);
}
function returnToBelt(it) {
  it.state = 'returning';
  const from = it.mesh.position.clone();
  tween(0.25, k => it.mesh.position.set(lerp(from.x, it.x, k), lerp(from.y, BELT.y, k) + Math.sin(k * Math.PI) * 0.08, lerp(from.z, it.z, k)), () => { it.state = 'belt'; });
}
function voidLast() {
  const c = current();
  const idx = c ? c.lines.map(l => !l.void && !l.voided).lastIndexOf(true) : -1;
  if (!c || idx < 0 || c.phase === 'paying' || c.phase === 'leaving') { sfx.buzz(); return; }
  const l = c.lines[idx]; l.voided = true;
  c.lines.push({ name: 'VOID ' + l.name, price: -l.price, void: true });
  const it = l.it;
  if (it && it.state === 'packed') {
    // send it back to the front of the belt to scan again
    const bis = beltItems(); const front = bis[0];
    it.z = front ? Math.min(BELT.zEnd - it.depth / 2, front.z - front.depth / 2 - it.depth / 2 - 0.03) : BELT.zEnd - it.depth / 2;
    if (front && it.z < BELT.zStart + 0.2) it.z = BELT.zEnd - it.depth / 2; // belt full: just drop it at the end
    it.x = BELT.x; returnToBelt(it);
  }
  tone(600, 0.15, 'square', 0.08); drawScreen(); updateHUD();
}

// ---------- loose produce ----------
function openPLU(it) {
  const kg = Math.round(rand(it.def.kg[0], it.def.kg[1]) * 1000) / 1000;
  $('#pluWeight').textContent = `On the scale: ${kg.toFixed(3)} kg`;
  const grid = $('#pluGrid'); grid.innerHTML = '';
  for (const ch of PLU_CHOICES) {
    const b = document.createElement('button');
    b.innerHTML = `<span>${ch.emoji}</span>${ch.label}`;
    b.onclick = () => {
      if (ch.id === it.def.id) {
        closeModal();
        finishScan(it, `${it.def.name} ${kg.toFixed(3)}kg @ ${money(it.def.perKg)}/kg`, Math.max(1, Math.round(kg * it.def.perKg)));
      } else { b.classList.remove('bad'); void b.offsetWidth; b.classList.add('bad'); sfx.buzz(); }
    };
    grid.appendChild(b);
  }
  openModal('plu');
}

// ---------- payment ----------
const custTotal = c => c.lines.reduce((s, l) => s + l.price, 0);
const custCount = c => c.lines.filter(l => !l.void && !l.voided).length;
function readyForTotal() {
  const c = current();
  if (!c || c.phase === 'paying' || c.phase === 'leaving' || c.toLoad.length) return false;
  if (S.items.some(i => i.cust === c && !i.divider && i.state !== 'packed')) return false;
  return custCount(c) > 0;
}
function pressTotal() {
  if (!readyForTotal()) { sfx.buzz(); return; }
  const c = current();
  c.phase = 'paying'; c.total$ = custTotal(c);
  sfx.till(); drawScreen();
  if (c.pay === 'card') { say(pick(CARD_LINES)); drawTerm('pay', c.total$); setTimeout(() => cardAnim(c), 700); }
  else { say(pick(CASH_LINES)); setTimeout(() => openCash(c), 600); }
  updateHUD();
}
let cardMesh;
function cardAnim(c) {
  if (!cardMesh) {
    const t = canvasTex(128, 80, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1f4fbf'); gr.addColorStop(1, '#0b1f5c'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc20e'; g.fillRect(14, 28, 22, 16); g.fillStyle = '#fff'; g.font = 'bold 12px Arial'; g.fillText('•••• 1234', 14, 66); });
    const d = M(0x0b1f5c);
    cardMesh = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.054, 0.004), [d, d, d, d, new THREE.MeshBasicMaterial({ map: t }), d]);
    scene.add(cardMesh);
  }
  const from = c.mesh.position.clone().add(new THREE.Vector3(0.25, 1.05, 0.1));
  const to = termGroup.userData.screenPos.clone().add(new THREE.Vector3(-0.07, 0, 0));
  cardMesh.visible = true; cardMesh.rotation.set(0, -Math.PI / 2 + 0.55, 0);
  tween(0.6, k => cardMesh.position.lerpVectors(from, to, k), () => {
    drawTerm('wait', c.total$); tone(1000, 0.07, 'square', 0.06);
    setTimeout(() => {
      drawTerm('ok', c.total$); sfx.ok();
      tween(0.5, k => cardMesh.position.lerpVectors(to, from, k), () => { cardMesh.visible = false; });
      setTimeout(() => completeSale(c), 700);
    }, 900);
  });
}
const DENOMS = [2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
let cashState = null;
function openCash(c) {
  const tot = c.total$;
  const notes = [500, 1000, 2000, 5000].filter(n => n >= tot);
  let given = notes.length ? (Math.random() < 0.7 ? notes[0] : notes[Math.min(1, notes.length - 1)]) : Math.ceil(tot / 1000) * 1000;
  if (Math.random() < 0.2 && tot % 100 !== 0) given = Math.ceil(tot / 100) * 100;
  if (given === tot) given += 500;
  cashState = { c, tot, given, due: given - tot, mine: [] };
  $('#cTotal').textContent = money(tot); $('#cGiven').textContent = money(given); $('#cDue').textContent = money(given - tot);
  const wrap = $('#cDenoms'); wrap.innerHTML = '';
  for (const d of DENOMS) {
    const b = document.createElement('button');
    b.textContent = d >= 100 ? '£' + d / 100 : d + 'p';
    b.className = d >= 500 ? 'note n' + d / 100 : 'coin ' + (d <= 2 ? 'cu' : d < 100 ? 'ag' : '');
    b.onclick = () => { cashState.mine.push(d); sfx.coin(); updCash(); };
    wrap.appendChild(b);
  }
  updCash(); openModal('cash'); drawTerm('cash', tot);
}
function updCash() {
  const s = cashState; const mine = s.mine.reduce((a, b) => a + b, 0);
  $('#cMine').textContent = money(mine);
  $('#cMine').style.color = mine > s.due ? '#e3203a' : mine === s.due ? '#18b85a' : '';
  $('#cDone').disabled = mine !== s.due;
  $('#cDone').textContent = mine > s.due ? 'Too much! (Undo)' : mine === s.due ? 'Give change ✓' : `Need ${money(s.due - mine)} more`;
}
$('#cUndo').onclick = () => { if (cashState) { cashState.mine.pop(); updCash(); } };
$('#cDone').onclick = () => { if (!cashState) return; closeModal(); sfx.till(); const c = cashState.c; cashState = null; setTimeout(() => completeSale(c), 300); };

function completeSale(c) {
  c.phase = 'leaving';
  const n = custCount(c);
  const secs = c.firstScan && c.lastScan ? (c.lastScan - c.firstScan) / 1000 : 0;
  const spm = n > 1 && secs > 0 ? Math.round((n - 1) / secs * 60) : 30;
  S.stats.served++; lifetime.served++; S.lastSale = c.total$; task('serve'); addCoins(2);
  if (spm > lifetime.best && n >= 3) lifetime.best = spm;
  SS('life', lifetime);
  const stars = spm >= 40 ? '⭐⭐⭐' : spm >= 22 ? '⭐⭐' : '⭐';
  const r = $('#result');
  r.innerHTML = `<div class="stars">${stars}</div><b>${money(c.total$)} · ${n} item${n === 1 ? '' : 's'}</b><p>Scan speed: <b>${spm}</b> items/min</p><p>${spm >= 40 ? 'Proper fast cashier! 🚀' : spm >= 22 ? 'Nice and quick!' : 'Speed up – customers are waiting!'}</p>`;
  r.classList.add('on'); clearTimeout(r.t); r.t = setTimeout(() => r.classList.remove('on'), 2600);
  say(pick(BYES));
  for (const it of S.items.filter(i => i.cust === c && !i.divider)) {
    const from = it.mesh.position.clone(), to = c.mesh.position.clone().add(new THREE.Vector3(0.2, 0.9, 0));
    tween(0.45 + Math.random() * 0.3, k => { it.mesh.position.lerpVectors(from, to, k); it.mesh.scale.setScalar(1 - k * 0.9); }, () => scene.remove(it.mesh));
  }
  const div = S.items.find(i => i.divider);
  S.items = S.items.filter(i => i.cust !== c && i !== div);
  if (div) { const f = div.mesh.position.clone(); tween(0.3, k => div.mesh.position.set(f.x + k * 0.3, f.y + k * 0.1, f.z), () => scene.remove(div.mesh)); }
  for (const c2 of S.customers) if (c2 !== c) c2.dividerPlaced = true;
  S.packSlots = 0;
  c.path = [new THREE.Vector3(-1.2, 0, -0.2), new THREE.Vector3(-1.8, 0, 2.2), new THREE.Vector3(-8.8, 0, 3.6), new THREE.Vector3(-8.8, 0, 9), new THREE.Vector3(-14, 0, 14)];
  S.customers.shift();
  S.leaving.push(c);
  setTimeout(() => { drawTerm('idle'); drawScreen(); }, 1200);
  drawScreen(); updateHUD();
}

// ---------- screens ----------
function drawScreen() {
  const c = screenTex.userData.canvas, g = screenTex.userData.g, W = c.width, H = c.height, u = W / 640;
  g.fillStyle = '#f4f6fb'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, W, 54 * u);
  ['#ff7a00', '#ffc20e', '#2ab4ea'].forEach((col, k) => { g.fillStyle = col; g.fillRect(0, 54 * u + k * 5 * u, W, 4 * u); });
  g.fillStyle = '#fff'; g.font = `bold ${30 * u}px Arial`; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.fillText('TILL ' + TILL_NO, 14 * u, 28 * u);
  g.textAlign = 'right'; g.fillStyle = S.open ? '#5dff9a' : '#ff7a9a'; g.fillText(S.open ? '● OPEN' : '● CLOSED', W - 14 * u, 28 * u);
  const cu = current();
  const top = 72 * u;
  if (cu && cu.phase === 'paying') {
    g.fillStyle = '#0b1f5c'; g.textAlign = 'center'; g.font = `bold ${40 * u}px Arial`; g.fillText('TOTAL TO PAY', W / 2, top + 70 * u);
    g.fillStyle = '#e3203a'; g.font = `bold ${92 * u}px Arial`; g.fillText(money(cu.total$), W / 2, top + 170 * u);
    g.fillStyle = '#333'; g.font = `bold ${30 * u}px Arial`;
    g.fillText(cu.pay === 'card' ? 'Card – customer tapping…' : 'Cash – give the right change', W / 2, top + 260 * u);
    g.fillText(`${custCount(cu)} items`, W / 2, top + 310 * u);
  } else if (!cu || !cu.lines.length) {
    g.textAlign = 'center'; g.fillStyle = '#0b1f5c'; g.font = `bold ${44 * u}px Arial`;
    g.fillText(S.open ? 'Welcome!' : 'Till closed', W / 2, top + 110 * u);
    g.fillStyle = '#445'; g.font = `${28 * u}px Arial`;
    g.fillText(S.open ? (cu ? 'Scan the first item' : 'Waiting for customers…') : 'Please use another till', W / 2, top + 170 * u);
    if (S.lastSale) g.fillText('Last sale ' + money(S.lastSale), W / 2, top + 230 * u);
  } else {
    const ls = cu.lines[cu.lines.length - 1];
    g.fillStyle = ls.void ? '#ffd5dc' : '#fff3c4'; g.fillRect(8 * u, top, W - 16 * u, 86 * u);
    g.fillStyle = '#111'; g.textAlign = 'left';
    fitText(g, ls.name, W * 0.64, 30 * u); g.fillText(ls.name, 18 * u, top + 43 * u);
    g.textAlign = 'right'; g.font = `bold ${46 * u}px Arial`; g.fillStyle = ls.void ? '#e3203a' : '#0b1f5c';
    g.fillText(money(ls.price), W - 18 * u, top + 45 * u);
    const rows = cu.lines.slice(-7, -1).reverse();
    rows.forEach((l, k) => {
      const y = top + 112 * u + k * 31 * u;
      g.fillStyle = k % 2 ? '#e9edf5' : '#f4f6fb'; g.fillRect(8 * u, y - 15 * u, W - 16 * u, 31 * u);
      g.fillStyle = l.void || l.voided ? '#e3203a' : '#222'; g.textAlign = 'left'; fitText(g, l.name, W * 0.72, 22 * u, 'normal'); g.fillText(l.name, 18 * u, y);
      g.textAlign = 'right'; g.font = `bold ${22 * u}px Arial`; g.fillText(money(l.price), W - 18 * u, y);
    });
    g.fillStyle = '#0b1f5c'; g.fillRect(0, H - 70 * u, W, 70 * u);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `bold ${26 * u}px Arial`;
    g.fillText(`${custCount(cu)} items`, 16 * u, H - 35 * u);
    g.textAlign = 'right'; g.font = `bold ${40 * u}px Arial`; g.fillStyle = '#ffc20e';
    g.fillText('TOTAL ' + money(custTotal(cu)), W - 16 * u, H - 35 * u);
  }
  screenTex.needsUpdate = true;
}
function drawTerm(mode, amt) {
  const c = termTex.userData.canvas, g = termTex.userData.g, W = c.width, H = c.height;
  g.fillStyle = mode === 'ok' ? '#d8ffe4' : '#e9f1ff'; g.fillRect(0, 0, W, H);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#0b1f5c';
  if (mode === 'pay' || mode === 'wait') {
    g.font = 'bold 40px Arial'; g.fillText(money(amt), W / 2, 60);
    g.font = 'bold 22px Arial'; g.fillText(mode === 'wait' ? 'Processing…' : 'Tap / Insert', W / 2, 115);
    g.strokeStyle = '#1f4fbf'; g.lineWidth = 5; for (let k = 1; k <= 3; k++) { g.beginPath(); g.arc(W / 2 - 20, 160, k * 10, -0.7, 0.7); g.stroke(); }
  } else if (mode === 'ok') {
    g.fillStyle = '#18b85a'; g.font = 'bold 70px Arial'; g.fillText('✓', W / 2, 70);
    g.font = 'bold 28px Arial'; g.fillText('APPROVED', W / 2, 140);
  } else if (mode === 'cash') {
    g.font = 'bold 34px Arial'; g.fillText(money(amt), W / 2, 70); g.font = 'bold 24px Arial'; g.fillText('CASH', W / 2, 130);
  } else {
    g.font = 'bold 26px Arial'; g.fillText('Welcome', W / 2, 80); g.font = '18px Arial'; g.fillText('Contactless', W / 2, 120); g.fillText('accepted', W / 2, 145);
  }
  termTex.needsUpdate = true;
}
function setOpen(o) {
  S.open = o; mySign.set(o);
  const b = $('#bOpen'); b.textContent = o ? 'OPEN' : 'CLOSED'; b.className = o ? 'open' : 'closed';
  drawScreen();
  if (!o) say('Till closed – no new customers 🚫'); else { say('Till 3 open! 🟢'); S.spawnT = Math.min(S.spawnT, 1.5); }
}
function spmNow() {
  const t = now(); S.stats.scans = S.stats.scans.filter(x => t - x < 60000);
  const a = S.stats.scans; if (a.length < 2) return null;
  return Math.round(a.length / Math.max(10000, t - a[0]) * 60000);
}
function updateHUD() {
  $('#sItems').textContent = S.stats.scanned;
  $('#sCust').textContent = S.stats.served;
  const s = spmNow(); $('#sSpm').textContent = s == null ? '–' : s;
  const tb = $('#bTotal'); const r = readyForTotal(); const c = current();
  tb.disabled = !r;
  tb.textContent = r ? 'TOTAL ' + money(custTotal(c)) : c && c.phase === 'paying' ? 'PAYING…' : c && c.lines.length ? 'SCANNING… ' + money(custTotal(c)) : 'TOTAL';
  tb.classList.toggle('pulse', r);
}
function openModal(id) { S.modal = id; document.querySelectorAll('.modal').forEach(m => m.classList.toggle('show', m.id === id)); }
function closeModal() { S.modal = null; document.querySelectorAll('.modal').forEach(m => m.classList.remove('show')); }

// =====================================================================
// ---------- the walkable world: store interior + car park ----------
// =====================================================================
const colliders = [];
const addCol = (cx, cz, w, d) => colliders.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2 });
const STORE = { x0: -14, x1: 14, z0: -42, z1: 5 };
const SHOP_Z0 = -30; // partition between shop floor and back-of-house
const DOCK = { x: -8, w: 3.2, h: 3.4 };
const world = { trolleys: [] };
const aisleInst = {};
const DOOR = { x: -8.8, z: 5, w: 2.4 };
const doors = { L: null, R: null, open: 0 };
const mtx = new THREE.Matrix4(), qI = new THREE.Quaternion(), V = (x, y, z) => new THREE.Vector3(x, y, z);
const tmpC = new THREE.Color();

function textPanel(w, h, text, { bg = '#2f3338', fg = '#fff', font = 'bold', px = 0.62, sub = null, subFg = '#ffd54a' } = {}, W = 512) {
  const H = Math.round(W * h / w);
  const t = canvasTex(W, H, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    fitText(g, text, W * 0.92, H * (sub ? px * 0.7 : px), font); g.fillText(text, W / 2, sub ? H * 0.38 : H / 2);
    if (sub) { g.fillStyle = subFg; fitText(g, sub, W * 0.92, H * 0.28, font); g.fillText(sub, W / 2, H * 0.76); }
  });
  const m = new THREE.MeshBasicMaterial({ map: t });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
}
function hang(mesh, x, y, z, ry = 0, top = CEIL) {
  mesh.position.set(x, y, z); mesh.rotation.y = ry; scene.add(mesh);
  const back = mesh.clone(); back.rotation.y = ry + Math.PI; back.position.copy(mesh.position); scene.add(back);
  const w = mesh.geometry.parameters.width, h = mesh.geometry.parameters.height;
  for (const s of [-1, 1]) { const wire = box(0.008, top - y - h / 2, 0.008, M(0x555555), 0, 0, 0, scene); wire.castShadow = false; wire.position.set(x + Math.cos(ry) * s * w * 0.4, (top + y + h / 2) / 2, z - Math.sin(ry) * s * w * 0.4); }
}

function buildWorld() {
  // ---- floors ----
  const terr = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6dccb'; g.fillRect(0, 0, w, h);
    const cols = ['#b8a990', '#9c8f7a', '#d4c7b0', '#7d7466', '#f3ede2', '#a7a39c'];
    for (let i = 0; i < 1400; i++) { g.fillStyle = pick(cols); g.fillRect(Math.random() * w, Math.random() * h, rand(1, 3.5), rand(1, 3.5)); }
    g.strokeStyle = 'rgba(120,110,95,0.25)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
  terr.wrapS = terr.wrapT = THREE.RepeatWrapping; terr.repeat.set(14, 15);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(28, 30), new THREE.MeshLambertMaterial({ map: terr }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.002, -10);
  const conc = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), M(0xa9adb1)); conc.rotation.x = -Math.PI / 2; conc.position.set(0, 0.002, -36); conc.receiveShadow = !LOW; scene.add(conc); floor.receiveShadow = !LOW; scene.add(floor);
  const tarmacT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#4b4e53'; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { g.fillStyle = pick(['#3e4146', '#575a60', '#45484d']); g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  tarmacT.wrapS = tarmacT.wrapT = THREE.RepeatWrapping; tarmacT.repeat.set(40, 40);
  const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshLambertMaterial({ map: tarmacT }));
  tarmac.rotation.x = -Math.PI / 2; tarmac.position.set(0, -0.01, 10); scene.add(tarmac);
  const pave = box(44, 0.12, 4, M(0xbfc2c4), 0, 0.0, 7, scene); pave.receiveShadow = !LOW;

  // ---- ceiling: white tiles + long strip lights ----
  const tileT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d5d9dd'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.04)'; for (let i = 0; i < 80; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2); });
  tileT.wrapS = tileT.wrapT = THREE.RepeatWrapping; tileT.repeat.set(23, 39);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(28, 47), new THREE.MeshBasicMaterial({ map: tileT, color: 0xe8eaec }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, -18.5); world.ceil = ceil; scene.add(ceil);
  const lx = LOW ? [-10, -2, 6] : [-11.5, -6, -2, 2, 6, 10, 12.5];
  const lightsArr = [];
  for (const x of lx) for (let z = -28; z < 3; z += 6.5) lightsArr.push([x, z]);
  for (const x of [-10, -5, 0, 7, 11]) for (const z of [-33, -39]) lightsArr.push([x, z]);
  const strip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.05, 5.6), B(0xffffff), lightsArr.length); world.strip = strip;
  lightsArr.forEach(([x, z], i) => { mtx.makeTranslation(x, CEIL - 0.03, z); strip.setMatrixAt(i, mtx); });
  scene.add(strip);

  // ---- building shell (walls inside light, outside light-grey cladding) ----
  const clad = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#d3d6d9'; g.fillRect(0, 0, w, h); g.fillStyle = '#c2c6ca'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h); });
  clad.wrapS = clad.wrapT = THREE.RepeatWrapping; clad.repeat.set(8, 1);
  const wallM = new THREE.MeshLambertMaterial({ map: clad });
  const WH = 4.6, T = 0.3;
  const wall = (cx, cz, w, d, h = WH, y = h / 2) => { box(w, h, d, wallM, cx, y, cz, scene); addCol(cx, cz, w, d); };
  // back wall with the delivery dock opening
  const DK = DOCK; const bz = STORE.z0 - T / 2;
  wall((STORE.x0 - T + DK.x - DK.w / 2) / 2, bz, DK.x - DK.w / 2 - STORE.x0 + T, T);
  wall((DK.x + DK.w / 2 + STORE.x1 + T) / 2, bz, STORE.x1 + T - DK.x - DK.w / 2, T);
  box(DK.w, WH - DK.h, T, wallM, DK.x, DK.h + (WH - DK.h) / 2, bz, scene);
  world.wallM = wallM;
  wall(STORE.x0 - T / 2, -18.5, T, 47.6);             // left
  wall(STORE.x1 + T / 2, -18.5, T, 47.6);             // right
  // front: glass left of door, door gap, solid right
  const gx0 = STORE.x0, gx1 = DOOR.x - DOOR.w / 2 - 0.15;
  const glassM = new THREE.MeshLambertMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.35, depthWrite: false });
  const gl = box(gx1 - gx0, 3.0, 0.05, glassM, (gx0 + gx1) / 2, 1.5, STORE.z1, scene); gl.castShadow = false; addCol((gx0 + gx1) / 2, STORE.z1, gx1 - gx0, 0.2);
  for (let x = gx0; x <= gx1; x += 1.3) box(0.08, 3.0, 0.1, M(0x2f3338), x, 1.5, STORE.z1, scene);
  box(gx1 - gx0, WH - 3.0, T, wallM, (gx0 + gx1) / 2, 3.0 + (WH - 3.0) / 2, STORE.z1, scene);
  const dx1 = DOOR.x + DOOR.w / 2 + 0.15;
  box(dx1 - (gx1), WH - 2.6, T, wallM, (gx1 + dx1) / 2, 2.6 + (WH - 2.6) / 2, STORE.z1, scene);   // over the door
  box(0.15, 2.6, 0.25, M(0x2f3338), gx1 + 0.07, 1.3, STORE.z1, scene); box(0.15, 2.6, 0.25, M(0x2f3338), dx1 - 0.07, 1.3, STORE.z1, scene);
  wall((dx1 + STORE.x1 + T) / 2, STORE.z1, STORE.x1 + T - dx1, T);
  // sliding doors
  const doorM = new THREE.MeshLambertMaterial({ color: 0xa9d2e6, transparent: true, opacity: 0.4, depthWrite: false });
  for (const s of ['L', 'R']) {
    const d = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(DOOR.w / 2, 2.5, 0.04), doorM); pane.position.y = 1.25; d.add(pane);
    box(DOOR.w / 2, 0.08, 0.06, M(0x2f3338), 0, 2.5, 0, d); box(0.06, 2.5, 0.06, M(0x2f3338), s === 'L' ? -DOOR.w / 4 : DOOR.w / 4, 1.25, 0, d);
    d.position.set(DOOR.x + (s === 'L' ? -1 : 1) * DOOR.w / 4, 0, STORE.z1); scene.add(d); doors[s] = d;
  }
  // roof
  box(28.8, 0.4, 47.8, M(0x5a5f66), 0, WH + 0.0, -18.5, scene);
  // wavy dark grey roof edge along the front
  const sh = new THREE.Shape(); const X0 = -14.6, X1 = 14.6;
  sh.moveTo(X0, 0);
  for (let x = X0; x <= X1 + 0.01; x += 0.5) sh.lineTo(x, 1.2 + Math.sin((x + 3) * 0.32) * 0.45);
  sh.lineTo(X1, 0); sh.lineTo(X0, 0);
  const wave = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }), M(0x3b4047));
  wave.position.set(0, WH - 0.4, STORE.z1 - 0.1); scene.add(wave);
  const wave2 = wave.clone(); wave2.rotation.y = Math.PI / 2; wave2.position.set(STORE.x1 + 0.2, WH - 0.4, -18.5); wave2.scale.x = 47.8 / 29.2; scene.add(wave2);
  const wave3 = wave2.clone(); wave3.position.x = STORE.x0 - 0.8; scene.add(wave3);
  // square logo panel (recreated with shapes)
  const logoT = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#ff7a00'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc20e'; g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#2ab4ea'; g.fillRect(20, 20, w - 40, h - 40);
    g.fillStyle = '#0b1f5c'; g.fillRect(30, 30, w - 60, h - 60);
    g.fillStyle = '#fff'; g.font = 'italic bold 78px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ALDI', w / 2, h * 0.52);
    g.fillStyle = '#ff7a00'; g.fillRect(48, 70, w - 96, 7); g.fillStyle = '#ffc20e'; g.fillRect(48, 82, w - 96, 7);
  });
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: logoT }));
  logo.position.set(2.5, 3.1, STORE.z1 + T / 2 + 0.03); scene.add(logo);
  const logoSide = logo.clone(); logoSide.position.set(STORE.x0 - T / 2 - 0.03, 3.1, 1); logoSide.rotation.y = -Math.PI / 2; scene.add(logoSide);
  // high windows on the left wall (inside)
  const winM = B(0xd6ecff);
  for (let z = -27; z < -2; z += 3) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.7), winM); w.position.set(STORE.x0 + 0.01, 3.55, z); w.rotation.y = Math.PI / 2; scene.add(w); }

  buildTills();
  buildAisles();
  buildFruitVeg();
  buildFrozen();
  buildHangingSigns();
  buildOutside();
  buildBackOfHouse();
}

function buildTills() {
  // our till (desk, belt, packing) colliders
  addCol(BELT.x, (BELT.zStart + BELT.zEnd) / 2, 0.66, BELT.zEnd - BELT.zStart);
  addCol(0.05, -0.58, 1.75, 0.95); addCol(0.62, -2.05, 0.66, 2.6);
  const others = [[-5.2, 1, true], [-2.85, 2, false], [2.45, 4, true], [4.8, 5, false]];
  for (const [x, n, open] of others) {
    if (!LOW || Math.abs(x) < 3) {
      box(0.62, 0.78, 3.3, M(0x3a3e45), x - 0.46, 0.39, -2.65, scene);
      box(0.5, 0.01, 3.25, M(0x15171a), x - 0.46, 0.785, -2.65, scene);
      box(1.5, 0.8, 0.85, M(0xb9bfc6), x, 0.4, -0.55, scene);
      box(0.6, 0.7, 2.4, M(0xb9bfc6), x + 0.55, 0.35, -2.1, scene);
    }
    addCol(x - 0.46, -2.65, 0.62, 3.3); addCol(x, -0.55, 1.5, 0.85); addCol(x + 0.55, -2.1, 0.6, 2.4);
    const sg = makeSign(n, open, V(x - 0.46, 2.25, -2.3)); sg.x = x;
  }
}

// shelving gondolas with colourful stock + yellow price labels + dark category headers
function buildAisles() {
  const Z0 = -26, Z1 = -8, LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
  const G = [
    { x: -8, h: ['VEGETABLES', 'READY TO COOK', 'TINS'], cats: ['cupboard'] },
    { x: -4, h: ['PASTA', 'RICE', 'WORLD FOODS'], cats: ['cupboard', 'snacks'] },
    { x: 0, h: ['MORNING', 'CEREAL', 'BAKERY'], cats: ['bakery', 'dairy', 'cupboard'] },
    { x: 4, h: ['WINE', 'SOFT DRINKS', 'WATER'], wine: true, cats: ['drinks'] },
    { x: 8, h: ['SPECIALBUYS', 'SPECIALBUYS', 'SPECIALBUYS'], special: true, cats: ['special', 'xmas', 'house'] },
  ];
  const levels = LOW ? [0.12, 0.72, 1.32] : [0.1, 0.48, 0.86, 1.24, 1.62];
  const frameM = M(0x7a8087);
  const boxes = [], bottles = [], trays = [];
  const pal = [0xe3203a, 0xff7a00, 0xffc20e, 0x2ab4ea, 0x18b85a, 0xffffff, 0x7b3fa0, 0x8b5a2b, 0x0b1f5c, 0xf06292, 0xd7ccc8, 0x00897b];
  for (const gd of G) {
    box(0.5, 1.95, LEN, frameM, gd.x, 0.975, ZC, scene); addCol(gd.x, ZC, 0.95, LEN + 0.1);
    for (const side of [-1, 1]) {
      for (const y of levels) {
        // shelf plate
        let z = Z0 + 0.05;
        while (z < Z1 - 0.3) {
          if (gd.wine && !LOW) {
            const n = randi(6, 14), c = pick([0x1b5e20, 0x4a0d0d, 0xe8f5e9, 0x33691e, 0x880e4f, 0x2ab4ea]);
            for (let k = 0; k < n && z < Z1 - 0.1; k++, z += 0.095) bottles.push([gd.x + side * 0.4, y, z, c]);
          } else {
            const w = gd.special ? rand(0.4, 0.8) : LOW ? rand(0.35, 0.6) : rand(0.14, 0.34);
            const hh = gd.special ? rand(0.2, 0.34) : rand(0.14, 0.32), dd = gd.special ? 0.4 : rand(0.18, 0.3);
            const c = pick(pal); const rep = gd.special ? 1 : randi(1, 4);
            const zs = z; let cnt = 0;
            for (let k = 0; k < rep && z + w < Z1 - 0.05; k++, z += w + 0.01) { boxes.push([gd.x + side * (0.25 + dd / 2), y + hh / 2 + 0.03, z + w / 2, w, hh, dd, c, gd.x, side]); cnt++; }
            if (cnt && !gd.special) trays.push([gd.x + side * (0.25 + dd / 2), y + 0.045, (zs + z) / 2, z - zs, dd + 0.03]);
          }
          z += 0.02;
        }
      }
    }
    // header signs on top (dark grey; Specialbuys light blue)
    gd.h.forEach((txt, k) => {
      const zz = Z1 - 2.5 - k * 6.5;
      const p = textPanel(2.2, 0.42, txt, { bg: '#2f3338', fg: gd.special ? '#5cc8f5' : '#ffffff' });
      for (const side of [-1, 1]) { const m = p.clone(); m.position.set(gd.x + side * 0.27, 2.2, zz); m.rotation.y = side * Math.PI / 2; scene.add(m); }
      box(0.5, 0.44, 2.2, M(0x2f3338), gd.x, 2.2, zz, scene);
    });
    // end cap header facing the tills
    const end = textPanel(0.95, 0.4, gd.h[0], { bg: '#2f3338', fg: gd.special ? '#5cc8f5' : '#ffffff' }, 256); end.position.set(gd.x, 2.2, Z1 + 0.01); scene.add(end);
    box(0.95, 0.42, 0.02, M(0x2f3338), gd.x, 2.2, Z1 - 0.005, scene);
  }
  // shelf plates & yellow price strips (instanced)
  const plates = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.025, LEN), M(0xb7bcc2), G.length * 2 * levels.length);
  const labT = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#ffe000'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = 'bold 20px Arial'; for (let i = 0; i < 4; i++) { g.fillText('£' + (Math.random() * 3 + 0.3).toFixed(2), 6 + i * 64, 23); g.fillRect(i * 64, 0, 2, h); } });
  labT.wrapS = THREE.RepeatWrapping; labT.repeat.set(LEN / 1.2, 1);
  const strips = new THREE.InstancedMesh(new THREE.PlaneGeometry(LEN, 0.05), new THREE.MeshBasicMaterial({ map: labT }), G.length * 2 * levels.length);
  let pi = 0; const q = new THREE.Quaternion();
  for (const gd of G) for (const side of [-1, 1]) for (const y of levels) {
    mtx.compose(V(gd.x + side * 0.46, y, ZC), qI, V(1, 1, 1)); plates.setMatrixAt(pi, mtx);
    q.setFromEuler(new THREE.Euler(0, side * Math.PI / 2, 0)); mtx.compose(V(gd.x + side * 0.675, y - 0.01, ZC), q, V(1, 1, 1)); strips.setMatrixAt(pi, mtx); pi++;
  }
  scene.add(plates, strips);
  const bm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M(0xffffff), boxes.length);
  boxes.forEach(([x, y, z, w, h, d, c], i) => { mtx.compose(V(x, y, z), qI, V(d, h, w)); bm.setMatrixAt(i, mtx); bm.setColorAt(i, tmpC.setHex(c)); });
  scene.add(bm);
  const tr = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), M(0xa47a4a), Math.max(1, trays.length));
  trays.forEach(([x, y, z, l, d], i) => { mtx.compose(V(x, y, z), qI, V(d, 0.07, l)); tr.setMatrixAt(i, mtx); });
  tr.count = trays.length; scene.add(tr);
  aisleInst.bm = bm; aisleInst.boxes = boxes; aisleInst.G = G;
  for (const gd of G) for (const side of [-1, 1]) for (let z = Z0 + 1; z < Z1 - 0.5; z += 1.6) addPickPoint(V(gd.x + side * 0.72, 1.0, z), gd.cats, side);
  if (bottles.length) {
    const bt = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.036, 0.036, 0.3, 8), M(0xffffff), bottles.length);
    bottles.forEach(([x, y, z, c], i) => { mtx.makeTranslation(x, y + 0.17, z); bt.setMatrixAt(i, mtx); bt.setColorAt(i, tmpC.setHex(c)); });
    scene.add(bt);
  }
}

function buildFruitVeg() {
  const wood = M(0xa0703c), green = M(0x2e9a4a), card = M(0xb08a5a);
  const crates = [], heaps = [];
  const produce = [0xffd21f, 0xe53935, 0x8bc34a, 0xff9800, 0xfdd835, 0x6d4c41, 0x7cb342, 0xc62828, 0xf5deb3, 0x2e7d32, 0xffeb3b, 0x9c27b0];
  // wall display (angled) along left wall + central island (angled both sides)
  const runs = [{ x: -13.3, sides: [1] }, { x: -11.2, sides: [-1, 1] }];
  for (const r of runs) {
    const w = r.sides.length === 2 ? 1.3 : 0.9;
    box(w, 0.7, 17.5, wood, r.x, 0.35, -17, scene); addCol(r.x, -17, w + 0.1, 17.6);
    box(w + 0.02, 0.05, 17.5, M(0x6d4c2a), r.x, 0.55, -17, scene);
    for (const s of r.sides) for (let z = -25.4; z < -8.6; z += 0.62) for (let row = 0; row < 2; row++) {
      const cx = r.x + s * (row === 0 ? w / 2 - 0.25 : (r.sides.length === 2 ? 0.0 : -0.2)) , cy = 0.78 + row * 0.22;
      const isBox = Math.random() < 0.3;
      crates.push([cx, cy, z, isBox]);
      heaps.push([cx, cy + 0.08, z, pick(produce)]);
    }
  }
  const crG = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.16, 0.58), M(0xffffff), crates.length);
  crates.forEach(([x, y, z, isBox], i) => { mtx.makeTranslation(x, y, z); crG.setMatrixAt(i, mtx); crG.setColorAt(i, tmpC.setHex(isBox ? 0xb08a5a : 0x2e9a4a)); });
  scene.add(crG);
  const hp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, LOW ? 6 : 10, LOW ? 4 : 6), M(0xffffff), heaps.length);
  heaps.forEach(([x, y, z, c], i) => { mtx.compose(V(x, y, z), qI, V(0.9, 0.28, 1.0)); hp.setMatrixAt(i, mtx); hp.setColorAt(i, tmpC.setHex(c)); });
  scene.add(hp);
  // banana boxes + melons on the floor at the front of the aisle
  for (let k = 0; k < 4; k++) {
    box(0.55, 0.3, 0.4, card, -10.9 + (k % 2) * 0.6, 0.15, -7.4 - Math.floor(k / 2) * 0.5, scene);
    const b = box(0.5, 0.06, 0.36, M(k < 2 ? 0xffd21f : 0x9ccc65), -10.9 + (k % 2) * 0.6, 0.32, -7.4 - Math.floor(k / 2) * 0.5, scene);
  }
  addCol(-10.6, -7.65, 1.2, 1.0);
  for (let k = 0; k < (LOW ? 3 : 7); k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), M(k % 2 ? 0xc5e1a5 : 0xffe082)); m.position.set(-13.6 + (k % 4) * 0.28, 0.12 + Math.floor(k / 4) * 0.2, -7.6); scene.add(m); }
}

function buildFrozen() {
  const Z0 = -27, Z1 = -8, LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
  // upright glass-door freezers on the right wall
  const doorT = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#20262c'; g.fillRect(0, 0, w, h);
    for (let s = 0; s < 5; s++) for (let i = 0; i < 6; i++) { g.fillStyle = pick(['#1e88e5', '#e53935', '#fdd835', '#43a047', '#fb8c00', '#ffffff', '#8e24aa']); g.fillRect(20 + i * 36, 50 + s * 92, 30, 60); }
    g.fillStyle = 'rgba(200,230,255,0.25)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9aa3ab'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
    g.fillStyle = '#c8ced4'; g.fillRect(w - 40, h * 0.35, 10, h * 0.3);
  });
  doorT.wrapS = THREE.RepeatWrapping; doorT.repeat.set(LEN / 0.75, 1);
  box(0.9, 2.15, LEN, M(0x3a3f45), 13.5, 1.075, ZC, scene); addCol(13.4, ZC, 1.2, LEN);
  const df = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 1.9), new THREE.MeshBasicMaterial({ map: doorT }));
  df.position.set(13.04, 1.05, ZC); df.rotation.y = -Math.PI / 2; scene.add(df);
  const band = textPanel(LEN, 0.45, 'FROZEN  ·  FROZEN  ·  FROZEN  ·  FROZEN', { bg: '#2f3338', fg: '#ffffff', px: 0.55 }, 1024);
  band.position.set(13.04, 2.45, ZC); band.rotation.y = -Math.PI / 2; scene.add(band);
  box(0.9, 0.5, LEN, M(0x2f3338), 13.5, 2.45, ZC, scene);
  // chest freezers with sliding glass lids
  const lidT = canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#e8eef3'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { g.fillStyle = pick(['#1e88e5', '#e53935', '#fdd835', '#43a047', '#fb8c00', '#ffffff']); g.fillRect(Math.random() * (w - 30), Math.random() * (h - 30), 30, 22); }
    g.fillStyle = 'rgba(180,220,255,0.35)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f99a3'; g.lineWidth = 6; g.strokeRect(0, 0, w, h); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
  lidT.wrapS = THREE.RepeatWrapping; lidT.repeat.set(LEN / 1.6, 1);
  box(1.6, 0.85, LEN - 2, M(0xf0f2f4), 10.4, 0.425, ZC, scene); addCol(10.4, ZC, 1.7, LEN - 2);
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(LEN - 2, 1.5), new THREE.MeshBasicMaterial({ map: lidT }));
  lid.rotation.set(-Math.PI / 2, 0, Math.PI / 2); lid.position.set(10.4, 0.8, ZC); scene.add(lid);
  box(1.62, 0.12, LEN - 2, M(0x1f4fbf), 10.4, 0.1, ZC, scene);
  buildFreezerParts(Z0, Z1);
}

function arrowSign(text, sub) {
  const W = 512, H = 160;
  const t = canvasTex(W, H, (g) => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#e3203a'; g.beginPath(); g.moveTo(0, 20); g.lineTo(W - 90, 20); g.lineTo(W - 90, 0); g.lineTo(W, H / 2); g.lineTo(W - 90, H); g.lineTo(W - 90, H - 20); g.lineTo(0, H - 20); g.closePath(); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = 'italic bold 58px Arial'; g.fillText(text, 22, H * 0.4);
    g.font = 'bold 24px Arial'; g.fillText(sub, 22, H * 0.74);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.75), new THREE.MeshBasicMaterial({ map: t, transparent: true }));
}
function buildHangingSigns() {
  // big blue welcome banner with red circle
  const bt = canvasTex(1024, 300, (g, w, h) => {
    g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h);
    ['#ff7a00', '#ffc20e', '#2ab4ea'].forEach((c, k) => { g.fillStyle = c; g.fillRect(0, h - 26 + k * 8, w, 6); });
    g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.font = 'bold 46px Arial'; g.fillText('Welcome to the home', 40, 80); g.fillText('of low prices.', 40, 140);
    g.font = 'bold 40px Arial'; g.fillStyle = '#ffc20e'; g.fillText('Swap & Save', 40, 215);
    g.fillStyle = '#e3203a'; g.beginPath(); g.arc(w - 170, h / 2 - 8, 120, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 34px Arial'; g.fillText('over', w - 170, h / 2 - 60);
    g.font = 'bold 84px Arial'; g.fillText('35%', w - 170, h / 2 + 4); g.font = 'bold 26px Arial'; g.fillText('on branded', w - 170, h / 2 + 62);
  });
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.46), new THREE.MeshBasicMaterial({ map: bt }));
  hang(ban, 1.5, 3.2, -6.4);
  // red arrow 'LIKE' signs
  for (const [x, z] of [[-6, -14], [2, -19], [6, -12]]) hang(arrowSign('LIKE', "award winning quality. You'll like ALDI."), x, 3.15, z, Math.PI / 2);
  // fruit & veg signs
  hang(textPanel(2.6, 0.6, 'FRUIT & VEG', { bg: '#2f3338' }), -11.2, 3.2, -9.5);
  hang(textPanel(3.0, 0.8, 'SUPER 6', { bg: '#e8501a', sub: 'FRESH OFFERS EVERY FORTNIGHT', subFg: '#fff', px: 0.6 }), -11.2, 3.1, -16);
  hang(textPanel(2.6, 0.75, 'PRICE MATCH', { bg: '#d7141a', sub: 'Big brands at matched prices', subFg: '#ffe0a0', px: 0.6 }), -2, 3.15, -11.5, Math.PI / 2);
  hang(textPanel(2.6, 0.75, 'PRICE MATCH', { bg: '#d7141a', sub: 'Big brands at matched prices', subFg: '#ffe0a0', px: 0.6 }), 2, 3.15, -23, Math.PI / 2);
  hang(textPanel(2.4, 0.7, 'SUPER 6', { bg: '#ff7a00', sub: 'Fresh fruit & veg deals', subFg: '#fff', px: 0.6 }), -11.2, 3.1, -23);
  hang(textPanel(2.2, 0.55, 'FROZEN', { bg: '#2f3338' }), 11.6, 3.2, -9.5);
  hang(textPanel(2.4, 0.55, 'SPECIALBUYS', { bg: '#2f3338', fg: '#5cc8f5' }), 6, 3.2, -7.2);
  // Christmas banners near the tills
  const xb = textPanel(2.6, 0.8, 'Merry Christmas', { bg: '#c8102e', sub: 'Festive Specialbuys in store!', px: 0.6 });
  hang(xb, -3.2, 3.2, -6.4);
  if (!LOW) hang(textPanel(2.4, 0.75, 'Christmas Treats', { bg: '#0d6b3a', sub: 'Mince pies · Crackers · Gifts', px: 0.6 }), 6.5, 3.2, -6.4);
}

function buildCar(color) {
  const g = new THREE.Group();
  box(1.8, 0.65, 4.2, M(color), 0, 0.6, 0, g);
  box(1.6, 0.55, 2.2, new THREE.MeshLambertMaterial({ color: 0x223040 }), 0, 1.2, -0.2, g);
  box(1.62, 0.08, 2.0, M(color), 0, 1.5, -0.2, g);
  const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.22, LOW ? 8 : 14); const wm = M(0x111111);
  for (const [x, z] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) { const w = new THREE.Mesh(wg, wm); w.rotation.z = Math.PI / 2; w.position.set(x, 0.33, z); g.add(w); }
  box(1.5, 0.1, 0.05, B(0xfff3c4), 0, 0.72, 2.11, g); box(1.5, 0.1, 0.05, B(0xb71c1c), 0, 0.72, -2.11, g);
  return g;
}
function buildTrolley() {
  const g = new THREE.Group(); const s = M(0xc0c6cc);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.85), new THREE.MeshLambertMaterial({ color: 0xcfd6dc, transparent: true, opacity: 0.45, depthWrite: false }));
  basket.position.set(0, 0.75, 0); g.add(basket);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(basket.geometry), new THREE.LineBasicMaterial({ color: 0x8a939b })); e.position.copy(basket.position); g.add(e);
  box(0.5, 0.03, 0.8, s, 0, 0.25, 0, g);
  box(0.6, 0.04, 0.04, M(0x1f4fbf), 0, 1.0, -0.47, g);
  for (const [x, z] of [[-0.22, 0.35], [0.22, 0.35], [-0.22, -0.35], [0.22, -0.35]]) { box(0.03, 0.5, 0.03, s, x, 0.3, z, g); box(0.04, 0.07, 0.07, M(0x222222), x, 0.04, z, g); }
  return g;
}
function buildOutside() {
  // sky dome with clouds
  const skyT = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2f7fd8'); gr.addColorStop(0.5, '#8cc4f0'); gr.addColorStop(0.62, '#e3f1fb'); gr.addColorStop(1, '#e3f1fb');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 40; c++) { const cx = Math.random() * w, cy = rand(h * 0.3, h * 0.47), s = rand(8, 20); g.fillStyle = 'rgba(255,255,255,0.85)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(cx + rand(-2, 2) * s, cy + rand(-0.4, 0.4) * s, s * rand(0.8, 1.4), s * 0.6, 0, 0, 7); g.fill(); } }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 24, 12), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false }));
  scene.add(sky);
  // parking bay lines
  const lines = [];
  for (const zr of [14, 27]) for (let x = -26; x <= 26; x += 2.6) { lines.push([x, zr - 2.6]); lines.push([x, zr + 2.6]); }
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 4.8), B(0xf2f2f2), lines.length);
  lines.forEach(([x, z], i) => { mtx.makeTranslation(x, 0.0, z); lm.setMatrixAt(i, mtx); });
  scene.add(lm);
  // parked cars
  const carCols = [0xc62828, 0x1565c0, 0xeeeeee, 0x212121, 0x9e9e9e, 0x2e7d32, 0xf9a825, 0x5d4037];
  const nCars = LOW ? 5 : 14;
  const slots = []; for (const zr of [14, 27]) for (let x = -24.7; x <= 24.7; x += 2.6) for (const s of [-1, 1]) slots.push([x, zr + s * 2.6]);
  for (let i = 0; i < nCars; i++) {
    const k = randi(0, slots.length - 1); const [x, z] = slots.splice(k, 1)[0];
    const car = buildCar(pick(carCols)); car.position.set(x, 0, z); if (Math.random() < 0.5) car.rotation.y = Math.PI; scene.add(car); addCol(x, z, 1.9, 4.3);
  }
  // lamp posts
  for (const [x, z] of [[-18, 20.5], [-6, 20.5], [6, 20.5], [18, 20.5], [-12, 9.5], [12, 9.5]]) {
    const p = cyl(0.08, 0.1, 7, M(0x6b7075), 8, scene); p.position.set(x, 3.5, z); addCol(x, z, 0.3, 0.3);
    box(0.9, 0.12, 0.3, M(0x4a4f55), x + 0.35, 7, z, scene); box(0.7, 0.03, 0.22, B(0xfffbe0), x + 0.4, 6.93, z, scene);
  }
  // small white bollards with signs
  const signT = canvasTex(64, 64, (g) => { g.fillStyle = '#1f4fbf'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText('P', 32, 50); });
  for (const x of [-12.5, -5.5, -3, 0.5, 4, 8]) {
    const b = cyl(0.09, 0.09, 0.8, M(0xf5f5f5), 10, scene); b.position.set(x, 0.4, 9.4); addCol(x, 9.4, 0.25, 0.25);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: signT })); s.position.set(x, 0.95, 9.45); scene.add(s);
    const pole = cyl(0.02, 0.02, 0.2, M(0x9e9e9e), 6, scene); pole.position.set(x, 0.8, 9.4);
  }
  // trolley shelter with silver trolleys
  const sx = -17.5, sz = 10;
  for (const [dx, dz] of [[-2, -1.2], [2, -1.2], [-2, 1.2], [2, 1.2]]) { const p = box(0.08, 2.3, 0.08, M(0x5a5f66), sx + dx, 1.15, sz + dz, scene); }
  const roof = box(4.4, 0.06, 2.8, new THREE.MeshLambertMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.5 }), sx, 2.32, sz, scene); roof.castShadow = false;
  box(4.4, 0.25, 0.1, M(0x0b1f5c), sx, 2.2, sz + 1.4, scene);
  addCol(sx, sz, 4.3, 2.6);
  for (let k = 0; k < (LOW ? 3 : 7); k++) { const t = buildTrolley(); t.position.set(sx - 1.5 + k * 0.42, 0, sz); t.rotation.y = Math.PI / 2; scene.add(t); world.trolleys.push(t); }
  // trolleys in a line by the entrance too
  for (let k = 0; k < (LOW ? 2 : 4); k++) { const t = buildTrolley(); t.position.set(-12.5 + k * 0.6, 0, 7.5); t.rotation.y = Math.PI / 2; scene.add(t); world.trolleys.push(t); }
  // a few trees / hedges
  for (const [x, z] of [[-24, 6], [22, 6], [-24, 33], [24, 33]]) {
    const tr = cyl(0.15, 0.2, 2, M(0x6d4c41), 8, scene); tr.position.set(x, 1, z);
    const top = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), M(0x388e3c)); top.position.set(x, 3, z); scene.add(top); addCol(x, z, 0.5, 0.5);
  }
}

// ---------- shoppers wandering the aisles ----------
const shoppers = [];
const LANES = [-12.35, -9.4, -6, -2.2, 2, 6, 9.0, 12.1];
function spawnShoppers() {
  const n = LOW ? 2 : 6;
  for (let i = 0; i < n; i++) {
    const p = buildPerson(); p.userData.ph = Math.random() * 100;
    const withTrolley = Math.random() < 0.6;
    if (withTrolley) { const t = buildTrolley(); t.position.set(0, 0, 0.75); p.add(t); p.userData.pushing = true; const L = p.userData.limbs; L.A1.rotation.x = L.A2.rotation.x = -1.1; }
    else { const b = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 0.25), M(0x1f4fbf)); b.position.set(0.3, 0.75, 0); p.add(b); }
    const x = pick(LANES); p.position.set(x, 0, rand(-25, -9));
    scene.add(p);
    shoppers.push({ mesh: p, path: [], pause: rand(0, 3) });
  }
}
function planShopper(s) {
  const p = s.mesh.position; const cross = Math.random() < 0.5 ? -6.8 : -28.2;
  const nx = pick(LANES);
  s.path = [V(p.x, 0, cross), V(nx, 0, cross), V(nx, 0, rand(-25.5, -8.8))];
}
function updateShoppers(dt) {
  for (const s of shoppers) {
    if (s.pause > 0) { s.pause -= dt; animLimbs(s.mesh, false); continue; }
    if (!s.path.length) { planShopper(s); s.pause = rand(1, 4); continue; }
    const m = s.mesh, t = s.path[0]; const dx = t.x - m.position.x, dz = t.z - m.position.z, d = Math.hypot(dx, dz);
    const sp = 0.9 * dt;
    if (d < sp) { m.position.x = t.x; m.position.z = t.z; s.path.shift(); if (Math.random() < 0.4) s.pause = rand(0.5, 2.5); }
    else { m.position.x += dx / d * sp; m.position.z += dz / d * sp; m.rotation.y = Math.atan2(dx, dz); }
    animLimbs(m, d >= sp);
  }
}

// ---------- camera / views ----------
let view = 'pov';
const camTarget = new THREE.Vector3();
const player = { pos: V(0.05, 0, 1.1), yaw: 0, pitch: -0.05, joy: { x: 0, y: 0 }, keys: {} };
function layout() {
  const w = innerWidth, h = innerHeight, a = w / h;
  renderer.setSize(w, h, false);
  camera.aspect = a;
  camera.far = 300;
  const body = cashierMesh.userData.body;
  if (S.mode === 'walk') {
    camera.fov = clamp(2 * Math.atan(Math.tan(70 * Math.PI / 360) / a) * 180 / Math.PI, 50, 90);
    cashierMesh.visible = true; body.visible = false;
  } else if (view === 'pov') {
    if (a < 1) {
      camera.fov = clamp(2 * Math.atan(Math.tan(62 * Math.PI / 360) / a) * 180 / Math.PI, 50, 96);
      camera.position.set(-0.04, 1.85, 0.8); camTarget.set(-0.16, 0.85, -1.35);
    } else {
      camera.fov = a > 1.6 ? 58 : 64;
      camera.position.set(-0.05, 1.7, 0.65); camTarget.set(-0.2, 0.9, -1.5);
    }
    cashierMesh.visible = false;
    camera.lookAt(camTarget);
  } else {
    camera.fov = a < 1 ? 80 : 55;
    camera.position.set(-2.4, 2.1, -2.5); camTarget.set(0.0, 0.9, -0.6);
    cashierMesh.visible = true; body.visible = true;
    camera.lookAt(camTarget);
  }
  camera.updateProjectionMatrix();
}
addEventListener('resize', layout);
addEventListener('orientationchange', () => setTimeout(layout, 300));

function setMode(m) {
  S.mode = m;
  $('#hud').classList.toggle('walk', m === 'walk');
  if (m === 'walk') {
    player.pos.set(0.05, 0, 1.15); player.yaw = 0; player.pitch = -0.1;
    camera.rotation.order = 'YXZ';
    $('#lookHint').classList.remove('off'); setTimeout(() => $('#lookHint').classList.add('off'), 5000);
    say('Off for a wander! 🚶 Tap 🪑 to get back to Till 3');
  } else {
    player.joy.x = player.joy.y = 0;
    camera.rotation.order = 'XYZ';
  }
  layout();
}

// ---------- input: till mode (scan) ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(DESK_Y + 0.08));
const beltPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BELT.y);
let drag = null, look = null;
function setNDC(e) { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }
canvas.addEventListener('pointerdown', e => {
  if (!S.started || S.paused || S.modal) return;
  e.preventDefault(); ac();
  if (S.mode === 'walk') { if (!look) { look = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: now() }; canvas.setPointerCapture(e.pointerId); } return; }
  setNDC(e);
  if (ray.intersectObject(mySign.panel, false).length) { setOpen(!S.open); return; }
  if (world.estop && ray.intersectObject(world.estop, true).length) { toggleEstop(); return; }
  const cands = S.items.filter(i => i.state === 'belt' && !i.divider);
  const hits = ray.intersectObjects(cands.map(i => i.mesh.userData.hit), false);
  let it = hits.length ? cands.find(i => i.mesh.userData.hit === hits[0].object) : null;
  if (!it) {
    const p = new THREE.Vector3();
    if (ray.ray.intersectPlane(beltPlane, p)) { let best = 0.22; for (const c of cands) { const d = Math.hypot(c.mesh.position.x - p.x, c.mesh.position.z - p.z); if (d < best) { best = d; it = c; } } }
  }
  if (!it) return;
  canvas.setPointerCapture(e.pointerId);
  it.state = 'drag';
  drag = { it, id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: now(), moved: 0 };
  it.mesh.position.y = BELT.y + 0.06;
});
canvas.addEventListener('pointermove', e => {
  if (look && e.pointerId === look.id) {
    const k = 0.005;
    player.yaw -= (e.clientX - look.x) * k; player.pitch = clamp(player.pitch - (e.clientY - look.y) * k, -1.2, 1.2);
    look.x = e.clientX; look.y = e.clientY; return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0));
  setNDC(e);
  const p = new THREE.Vector3();
  if (ray.ray.intersectPlane(dragPlane, p)) {
    const it = drag.it;
    it.mesh.position.set(clamp(p.x, -1.0, 1.0), DESK_Y + 0.06, clamp(p.z, -4.2, -0.2));
    if (Math.hypot(p.x - SCAN.x, p.z - SCAN.z) < SCAN.r) { drag = null; doScan(it); }
  }
});
const endPointer = e => {
  if (look && e.pointerId === look.id) { const tap = Math.hypot(e.clientX - look.x0, e.clientY - look.y0) < 10 && now() - look.t0 < 350; look = null; if (tap) useTarget(); return; }
  if (!drag || e.pointerId !== drag.id) return;
  const it = drag.it; const tap = drag.moved < 12 && now() - drag.t0 < 450; drag = null;
  if (tap && settings.tap) {
    if (canScan(it) !== true) { doScan(it); return; }
    it.state = 'flying';
    const from = it.mesh.position.clone();
    tween(0.16, k => it.mesh.position.set(lerp(from.x, SCAN.x, k), DESK_Y + 0.06 + Math.sin(k * Math.PI) * 0.06, lerp(from.z, SCAN.z, k)), () => doScan(it));
  } else returnToBelt(it);
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// ---------- input: walk mode (joystick + keys) ----------
const joy = $('#joy'), knob = joy.querySelector('.knob');
let joyId = null;
const joyMove = e => {
  const r = joy.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy), max = r.width / 2 - 10;
  if (d > max) { dx *= max / d; dy *= max / d; }
  knob.style.transform = `translate(${dx}px,${dy}px)`;
  player.joy.x = dx / max; player.joy.y = dy / max;
};
joy.addEventListener('pointerdown', e => { e.preventDefault(); joyId = e.pointerId; joy.setPointerCapture(e.pointerId); joyMove(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === joyId) joyMove(e); });
const joyEnd = e => { if (e.pointerId !== joyId) return; joyId = null; player.joy.x = player.joy.y = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
addEventListener('keydown', e => { player.keys[e.code] = true; if (e.code === 'Space' && S.mode === 'till') pressTotal(); if (S.mode === 'walk' && e.code === 'KeyE') useTarget(); if (S.mode === 'walk' && e.code === 'KeyQ') dropCarry(); });
addEventListener('keyup', e => { player.keys[e.code] = false; });
addEventListener('blur', () => { player.keys = {}; });

function collide(p, r = 0.3) {
  for (const c of colliders) {
    if (c.active && !c.active()) continue;
    const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1);
    const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; }
      else { // inside: push out the shortest way
        const opts = [[c.x0 - r - p.x, 0], [c.x1 + r - p.x, 0], [0, c.z0 - r - p.z], [0, c.z1 + r - p.z]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1])); p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
  }
  p.x = clamp(p.x, -40, 40); p.z = clamp(p.z, -40, 45);
}
function updateWalk(dt) {
  const k = player.keys;
  let fx = -player.joy.y, sx = player.joy.x;
  if (k.KeyW || k.ArrowUp) fx += 1; if (k.KeyS || k.ArrowDown) fx -= 1;
  if (k.KeyD) sx += 1; if (k.KeyA) sx -= 1;
  if (k.ArrowLeft) player.yaw += 1.8 * dt; if (k.ArrowRight) player.yaw -= 1.8 * dt;
  const mag = Math.min(1, Math.hypot(fx, sx));
  if (mag > 0.05) {
    const sp = (k.ShiftLeft ? 4 : 2.4) * walkMul() * dt;
    const fwd = V(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = V(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const mv = fwd.multiplyScalar(fx).add(right.multiplyScalar(sx)); if (mv.length() > 1) mv.normalize();
    player.pos.addScaledVector(mv, sp);
    collide(player.pos);
  }
  const bob = mag > 0.05 ? Math.sin(now() / 140) * 0.025 : 0;
  camera.position.set(player.pos.x, 1.62 + bob + (inv.carry === 'scrubber' ? 0.4 : 0), player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
}

// ---------- doors ----------
function updateDoors(dt) {
  const near = p => Math.hypot(p.x - DOOR.x, p.z - DOOR.z) < 3.2;
  let want = S.mode === 'walk' && near(player.pos);
  for (const c of S.customers.concat(S.leaving)) if (near(c.mesh.position)) want = true;
  if (X.doorMode === 'open') want = true; if (X.doorMode === 'locked') want = false;
  const prev = doors.open;
  doors.open = clamp(doors.open + (want ? 1.6 : -1.0) * dt, 0, 1);
  if (prev === 0 && doors.open > 0 && S.mode === 'walk') sfx.door();
  const o = doors.open * DOOR.w / 2 * 0.95;
  doors.L.position.x = DOOR.x - DOOR.w / 4 - o; doors.R.position.x = DOOR.x + DOOR.w / 4 + o;
  // closed doors block
  if (S.mode === 'walk' && doors.open < 0.5 && Math.abs(player.pos.z - DOOR.z) < 0.35 && Math.abs(player.pos.x - DOOR.x) < DOOR.w / 2) player.pos.z = player.pos.z < DOOR.z ? DOOR.z - 0.35 : DOOR.z + 0.35;
}

// ---------- buttons ----------
$('#bTotal').onclick = () => { ac(); pressTotal(); };
$('#bOpen').onclick = () => { ac(); setOpen(!S.open); };
$('#bVoid').onclick = () => voidLast();
$('#bView').onclick = () => { view = view === 'pov' ? 'over' : 'pov'; layout(); };
$('#bWalk').onclick = () => { ac(); if (drag) { returnToBelt(drag.it); drag = null; } setMode('walk'); };
$('#bSit').onclick = () => sitDown();
$('#bMenu').onclick = () => { S.paused = true; $('#mLow').checked = LOW; $('#mSound').checked = settings.sound; $('#mTap').checked = settings.tap; openModal('menu'); };
$('#mResume').onclick = () => { S.paused = false; closeModal(); };
$('#mLow').onchange = e => { settings.low = e.target.checked; saveSettings(); location.reload(); };
$('#mSound').onchange = e => { settings.sound = e.target.checked; saveSettings(); };
$('#mTap').onchange = e => { settings.tap = e.target.checked; saveSettings(); };
$('#mReset').onclick = () => { lifetime.best = 0; lifetime.served = 0; lifetime.scanned = 0; SS('life', lifetime); $('#mReset').textContent = 'Stats reset ✓'; };
$('#optLow').checked = LOW; $('#optSound').checked = settings.sound;
$('#optLow').onchange = e => { settings.low = e.target.checked; saveSettings(); location.reload(); };
$('#optSound').onchange = e => { settings.sound = e.target.checked; saveSettings(); };
if (lifetime.served) $('#best').textContent = `Best speed: ${lifetime.best} items/min · ${lifetime.served} customers served`;
$('#bStart').onclick = () => { ac(); sfx.beep(); S.started = true; closeModal(); $('#hud').classList.remove('hidden'); };
document.addEventListener('visibilitychange', () => { if (document.hidden && S.started && !S.modal) { S.paused = true; openModal('menu'); } });

// ---------- update loop ----------
let beltOffset = 0, hudT = 0, waitSayT = 10;
function update(dt) {
  for (let i = S.tweens.length - 1; i >= 0; i--) {
    const t = S.tweens[i]; t.t += dt; const k = Math.min(1, t.t / t.dur);
    t.update(k < 1 ? (1 - Math.cos(k * Math.PI)) / 2 : 1);
    if (k >= 1) { S.tweens.splice(i, 1); t.done && t.done(); }
  }
  updateShoppers(dt);
  updateDoors(dt);
  updateWorld(dt);
  updateExtras(dt);
  if (!S.started || S.paused) return;
  if (S.mode === 'walk') updateWalk(dt);

  S.spawnT -= dt;
  if (S.open && S.spawnT <= 0 && S.customers.length < 2) {
    const last = S.customers[S.customers.length - 1];
    if (!last || (last.toLoad.length === 0 && last.phase !== 'walkIn')) { spawnCustomer(); S.spawnT = rand(3, 7); }
  }
  for (const c of S.customers.concat(S.leaving)) {
    const m = c.mesh;
    if (c.path.length) {
      const tgt = c.path[0]; const dx = tgt.x - m.position.x, dz = tgt.z - m.position.z; const d = Math.hypot(dx, dz);
      const sp = 1.3 * dt;
      if (d < sp) { m.position.x = tgt.x; m.position.z = tgt.z; c.path.shift(); }
      else { m.position.x += dx / d * sp; m.position.z += dz / d * sp; m.rotation.y = Math.atan2(dx, dz); }
      animLimbs(m, true);
    } else {
      animLimbs(m, false);
      if (c.phase !== 'leaving') m.rotation.y = lerp(m.rotation.y, Math.PI / 2, 0.1);
      if (c.phase === 'walkIn') { c.phase = 'loading'; if (!c.said && c === S.customers[0] && S.mode === 'till') { say(pick(HELLOS)); c.said = true; } }
    }
    if (c.phase === 'loading' && !c.path.length) {
      c.loadT -= dt;
      if (c.loadT <= 0 && c.toLoad.length) c.loadT = loadItem(c) ? rand(0.35, 0.7) : 0.3;
      if (!c.toLoad.length) c.phase = 'waiting';
    }
    if (c.phase === 'waiting' && c === S.customers[0] && !c.atPay) {
      c.atPay = true; c.path.push(PAY_SPOT.clone());
      if (!c.said && S.mode === 'till') { say(pick(HELLOS)); c.said = true; }
    }
    if (c.phase === 'leaving' && !c.path.length) { scene.remove(m); S.leaving.splice(S.leaving.indexOf(c), 1); }
  }
  if (S.mode === 'walk' && current()) { waitSayT -= dt; if (waitSayT <= 0) { waitSayT = 14; if (Math.hypot(player.pos.x, player.pos.z) < 12) say('Customer: ' + pick(WAIT_LINES)); } }

  const bis = beltItems(); const run = beltRunning(); let moving = run && bis.length === 0, limit = BELT.zEnd;
  for (const it of bis) {
    const maxZ = limit - it.depth / 2;
    if (run && it.z < maxZ - 0.001) { it.z = Math.min(maxZ, it.z + 0.45 * beltMul() * dt); moving = true; }
    it.mesh.position.set(it.x, BELT.y, it.z);
    limit = it.z - it.depth / 2 - 0.03;
  }
  if (moving) { beltOffset -= dt * 1.35; beltTex.offset.y = beltOffset; }

  S.flash = Math.max(0, S.flash - dt * 5);
  scanGlow.material.opacity = S.flash;
  scanLines.material.opacity = 0.35 + S.flash * 0.65 + Math.sin(now() / 60) * 0.05;
  scanGlow.userData.led.material.opacity = 0.4 + S.flash * 0.6;
  scanGlow.userData.led.material.color.setHex(S.flash > 0.1 ? 0x30ff60 : 0xff3030);
  if (mySign.glow) mySign.glow.material.opacity = 0.38 + Math.sin(now() / 500) * 0.06;
  hudT -= dt; if (hudT <= 0) { hudT = 0.5; updateHUD(); }
}

let last = now(), acc = 0;
const FRAME = LOW ? 1 / 24 : 0;
function loop() {
  requestAnimationFrame(loop);
  const t = now(); acc += Math.min((t - last) / 1000, 0.1); last = t;
  if (FRAME && acc < FRAME) return;
  const step = Math.min(acc, 0.1); acc = 0;
  update(step);
  renderer.render(scene, camera);
}


// =====================================================================
// ---------- interaction system (walk mode) ----------
// =====================================================================
// each: { pos: Vector3 | posFn(), r, label(): string|null, use() }
const interactables = [];
const addI = o => { o.r = o.r || 1.5; interactables.push(o); return o; };
const inv = { carry: null, carryObj: null, bag: [], stock: 0, cardboard: 0, bales: 0, restocked: 0, gapsMade: 0 };
const needContainer = () => { say('Grab a 🧺 basket or 🛒 trolley by the entrance first!'); sfx.buzz(); };
function addToBag(def) {
  inv.bag.push(def); sfx.coin(); vib(10);
  if (inv.carryObj && inv.carryObj.userData.fill) inv.carryObj.userData.fill(inv.bag.length);
  updateInvHUD();
}
const containerOK = () => inv.carry === 'basket' || inv.carry === 'trolley';

// ---- shelf gaps + restocking ----
const gaps = [];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function makeGap(idx, silent) {
  const bm = aisleInst.bm; if (!bm) return;
  if (gaps.some(g => g.idx === idx && !g.filled)) return;
  const m = new THREE.Matrix4(); bm.getMatrixAt(idx, m);
  bm.setMatrixAt(idx, ZERO); bm.instanceMatrix.needsUpdate = true;
  const b = aisleInst.boxes[idx];
  const g = { idx, m, filled: false, pos: V(b[7] + b[8] * 0.72, b[1], b[2]) };
  gaps.push(g);
  addI({ pos: g.pos, r: 1.4, prio: () => inv.stock > 0 ? 0.6 : -0.6,
    label: () => g.filled ? null : inv.stock > 0 ? `Restock shelf gap (📦 ${inv.stock})` : 'Empty shelf gap – get stock from a roll cage',
    use: () => {
      if (inv.stock <= 0) { say('Get stock from the roll cages in the warehouse (through STAFF ONLY doors at the back) 📦'); return; }
      inv.stock--; inv.cardboard++; inv.restocked++; task('restock');
      bm.setMatrixAt(g.idx, g.m); bm.instanceMatrix.needsUpdate = true; g.filled = true;
      sfx.coin(); vib(15);
      const left = gaps.filter(x => !x.filled).length;
      say(left ? `Shelf restocked ✔ (${left} gaps left) – flatten the cardboard in the baler!` : 'All shelves full! Great job 🌟');
      updateInvHUD();
    } });
}
function nearestBoxIdx(x, y, z, side) {
  const bx = aisleInst.boxes; let best = -1, bd = 1e9;
  for (let i = 0; i < bx.length; i++) { const b = bx[i]; if (b[8] !== side || Math.abs(b[7] + side * 0.7 - x) > 0.4) continue; const d = Math.abs(b[2] - z) + Math.abs(b[1] - y) * 1.5; if (d < bd && !gaps.some(g => g.idx === i && !g.filled)) { bd = d; best = i; } }
  return best;
}
function addPickPoint(pos, cats, side) {
  const pool = cats.flatMap(c => BY_CAT[c] || []).filter(p => !p.loose);
  let def = pick(pool);
  addI({ pos, r: 1.3,
    label: () => inv.carry === 'pricegun' ? 'Print a new price label 🔫' : `Pick up ${def.name.replace(/ \S+$/, '')}`,
    use: () => {
      if (inv.carry === 'pricegun') return relabel(def);
      if (!containerOK()) return needContainer();
      addToBag(def); say(`🧺 ${def.name} – ${money(def.p)}`);
      const idx = nearestBoxIdx(pos.x, rand(0.3, 1.6), pos.z + rand(-0.6, 0.6), side);
      if (idx >= 0) makeGap(idx);
      def = pick(pool);
    } });
}
function seedGaps() {
  const bx = aisleInst.boxes; if (!bx) return;
  let n = 0, tries = 0;
  while (n < 10 && tries++ < 400) { const i = randi(0, bx.length - 1); if (bx[i][7] === 8) continue; makeGap(i, true); n++; }
}

// ---- freezer doors and chest freezer lids ----
const openers = []; // things that auto-close
function buildFreezerParts(Z0, Z1) {
  const frameT = canvasTex(128, 256, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(190,225,255,0.18)'; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa3ab'; g.lineWidth = 12; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#d5dbe0'; g.fillRect(w - 26, h * 0.35, 8, h * 0.3); });
  const doorMat = new THREE.MeshBasicMaterial({ map: frameT, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const DW = 0.76, geo = new THREE.PlaneGeometry(DW - 0.02, 1.85).translate((DW - 0.02) / 2, 0.925, 0);
  const frozen = BY_CAT.frozen;
  for (let z = Z0; z + DW <= Z1 + 0.01; z += DW) {
    const g = new THREE.Group(); const pane = new THREE.Mesh(geo, doorMat); g.add(pane);
    g.position.set(12.99, 0.12, z + 0.01); g.rotation.y = -Math.PI / 2; scene.add(g);
    const d = { g, open: 0, target: 0, t: 0 };
    openers.push({ o: d, apply: k => { g.rotation.y = -Math.PI / 2 - k * 1.45; } });
    addI({ pos: V(12.6, 1.1, z + DW / 2), r: 1.4,
      label: () => d.target ? (containerOK() ? 'Take something frozen ❄️' : 'Close freezer door') : 'Open freezer door',
      use: () => {
        if (!d.target) { d.target = 1; d.t = 6; tone(300, 0.15, 'sine', 0.05); return; }
        if (containerOK()) { const p = pick(frozen); addToBag(p); say(`❄️ ${p.name} – ${money(p.p)}`); d.t = 6; return; }
        d.target = 0;
      } });
  }
  // chest freezer sliding lids (two per section, one each aisle side)
  const lidT = canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = 'rgba(200,230,255,0.25)'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8f99a3'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#5b646d'; g.fillRect(w * 0.4, 10, w * 0.2, 8); });
  const lidMat = new THREE.MeshBasicMaterial({ map: lidT, transparent: true, depthWrite: false });
  const CZ0 = -26, CZ1 = -9, SEG = 1.7;
  for (let z = CZ0; z + SEG <= CZ1 + 0.01; z += SEG) for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.78, SEG - 0.04), lidMat);
    m.rotation.x = -Math.PI / 2; const baseZ = z + SEG / 2, x = 10.4 + side * 0.4;
    m.position.set(x, 0.87 + (side > 0 ? 0.01 : 0), baseZ); scene.add(m);
    const d = { open: 0, target: 0, t: 0 };
    openers.push({ o: d, apply: k => { m.position.z = baseZ + k * (SEG * 0.55); } });
    addI({ pos: V(10.4 + side * 1.0, 0.9, baseZ), r: 1.3,
      label: () => d.target ? (containerOK() ? 'Grab something from the chest freezer ❄️' : 'Slide lid shut') : 'Slide chest freezer lid open',
      use: () => {
        if (!d.target) { d.target = 1; d.t = 6; tone(500, 0.12, 'triangle', 0.04); return; }
        if (containerOK()) { const p = pick(frozen); addToBag(p); say(`❄️ ${p.name} – ${money(p.p)}`); d.t = 6; return; }
        d.target = 0;
      } });
  }
}
function updateOpeners(dt) {
  for (const op of openers) {
    const d = op.o;
    if (d.target && d.t > 0) { d.t -= dt; if (d.t <= 0 && !d.stay) d.target = 0; }
    const prev = d.open; d.open = clamp(d.open + (d.target ? 3 : -2.2) * dt, 0, 1);
    if (d.open !== prev) op.apply(d.open);
  }
}

// ---------- back of house: warehouse, staff room, toilet, office ----------
const staff = [];
const STAFF_LINES = {
  Kev: ["Mind the pallet truck, it's got a mind of its own!", 'Delivery lorry is out the back – press the green button for the shutter.', 'Baler needs emptying again… cardboard everywhere!'],
  Priya: ['Kettle\'s just boiled if you want a brew ☕', 'Only 10 minutes left of my break 😩', 'Have you tried the mince pies? Unreal.'],
  Tom: ['Gaps on the shelves – grab stock from the roll cages!', 'Specialbuys are flying off today.', 'Face-up the front row, it looks way neater.'],
  Sue: ['Great scanning today! Keep that speed up 🚀', 'CCTV is on the desk if you want a look.', "If the queue gets long, use the tannoy for another cashier."],
  Jo: ['Till 2 is open! 👋', 'Phew, busy one!', 'Race you – who scans faster?'],
};
function buildStaff(name, x, z, ry = 0) {
  const p = buildPerson();
  const fleece = M(0x1f3f9a);
  box(0.41, 0.62, 0.245, fleece, 0, 1.1, 0, p);
  box(0.415, 0.05, 0.25, M(0xff7a00), 0, 1.3, 0, p); box(0.415, 0.03, 0.25, M(0xffc20e), 0, 1.26, 0, p);
  const badge = box(0.08, 0.04, 0.01, M(0xffffff), 0.1, 1.2, 0.125, p);
  p.position.set(x, 0, z); p.rotation.y = ry; scene.add(p);
  const s = { name, mesh: p };
  staff.push(s);
  addI({ posFn: () => p.position, r: 1.8, label: () => p.visible ? `Talk to ${name} (staff)` : null, use: () => { say(`${name}: ${pick(STAFF_LINES[name] || STAFF_LINES.Tom)}`); tone(700, 0.06, 'sine', 0.05); } });
  return s;
}

function buildBackOfHouse() {
  const wallIn = M(0xe9ecef), WHI = CEIL;
  const iw = (cx, cz, w, d) => { box(w, WHI, d, wallIn, cx, WHI / 2, cz, scene); addCol(cx, cz, w, d); };
  // partition between shop & warehouse, gap = STAFF ONLY doors at x -3..-1
  iw((-14 + -3) / 2, SHOP_Z0, 11, 0.2); iw((-1 + 14) / 2, SHOP_Z0, 15, 0.2);
  box(2, WHI - 2.4, 0.2, wallIn, -2, 2.4 + (WHI - 2.4) / 2, SHOP_Z0, scene);
  for (const sd of [1, -1]) { const sp = textPanel(1.6, 0.35, 'STAFF ONLY', { bg: '#c8102e' }, 256); sp.position.set(-2, 2.7, SHOP_Z0 + sd * 0.11); sp.rotation.y = sd > 0 ? 0 : Math.PI; scene.add(sp); }
  // plastic swing flaps
  const flapM = new THREE.MeshLambertMaterial({ color: 0x8fa3b5, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
  world.flaps = [];
  for (const sd of [-1, 1]) {
    const g = new THREE.Group(); const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 2.3).translate(-sd * 0.49, 1.15, 0), flapM); g.add(pl);
    g.position.set(-2 + sd * 1.0, 0.05, SHOP_Z0); scene.add(g); world.flaps.push({ g, sd });
  }
  // warehouse / staff room / office walls
  iw(4, (-30 + -31.5) / 2, 0.2, 1.5); iw(4, (-32.7 + -42) / 2, 0.2, 9.3);
  iw((4 + 5) / 2, -36, 1, 0.2); iw((6.2 + 14) / 2, -36, 7.8, 0.2);
  // toilet cubicle
  iw(11.5, -31.3, 0.15, 2.6); iw((11.5 + 12.1) / 2, -32.6, 0.6, 0.15); iw((13.0 + 14) / 2, -32.6, 1.0, 0.15);
  for (const [txt, x, z, ry] of [['STAFF ROOM', 4.12, -32.1, Math.PI / 2], ['OFFICE', 5.6, -35.88, 0], ['TOILET', 12.55, -32.5, 0], ['WAREHOUSE', -2, -30.12, Math.PI]]) {
    const p = textPanel(1.2, 0.28, txt, { bg: '#2f3338' }, 256); p.position.set(x, 2.5, z); p.rotation.y = ry; scene.add(p);
  }

  // ----- warehouse -----
  const wood = M(0xc19a6b);
  const pallet = (x, z, h) => {
    const g = new THREE.Group();
    box(1.2, 0.14, 1.0, wood, 0, 0.07, 0, g);
    const stackH = h || rand(0.8, 1.5);
    box(1.15, stackH, 0.95, M(pick([0xb08a5a, 0xa47a4a, 0x9c7448])), 0, 0.14 + stackH / 2, 0, g);
    const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.17, stackH, 0.97), clearMat(0xffffff, 0.25)); wrap.position.y = 0.14 + stackH / 2; g.add(wrap);
    g.position.set(x, 0, z); scene.add(g);
    const pl = { g, held: false };
    const col = { x0: 0, x1: 0, z0: 0, z1: 0, active: () => !pl.held };
    const sync = () => { col.x0 = g.position.x - 0.6; col.x1 = g.position.x + 0.6; col.z0 = g.position.z - 0.5; col.z1 = g.position.z + 0.5; };
    sync(); pl.sync = sync; colliders.push(col);
    addI({ posFn: () => g.getWorldPosition(new THREE.Vector3()), r: 1.8,
      label: () => pl.held ? null : inv.carry === 'pallettruck' && !inv.carryObj.userData.load ? 'Lift this pallet with the truck' : 'Pallet of stock (grab the pallet truck to move it)',
      use: () => {
        if (inv.carry !== 'pallettruck' || inv.carryObj.userData.load) { say('Grab the yellow pallet truck first 🚜'); return; }
        pl.held = true; inv.carryObj.userData.load = pl; inv.carryObj.add(g); g.position.set(0, 0.08, 1.0); g.rotation.set(0, 0, 0);
        tone(180, 0.4, 'sawtooth', 0.05); say('Pallet lifted – push it around! Tap “Lower pallet” to put it down.'); updateCarryUI();
      } });
    return pl;
  };
  for (const [x, z] of [[-12.4, -32], [-12.4, -34], [-12.4, -36.2], [-12.4, -38.4], [-5, -40.8]]) pallet(x, z);
  // roll cages full of stock
  for (const [x, z] of [[-0.5, -32.2], [1.0, -32.2], [2.5, -32.2], [-0.5, -34]]) {
    const g = new THREE.Group(); const metal = M(0xb0b6bc);
    box(0.8, 0.06, 0.7, metal, 0, 0.12, 0, g);
    for (const [a, b] of [[-0.38, -0.33], [0.38, -0.33], [-0.38, 0.33], [0.38, 0.33]]) box(0.03, 1.7, 0.03, metal, a, 0.95, b, g);
    const grid = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.6, 0.68), new THREE.MeshBasicMaterial({ color: 0x8a9096, wireframe: true })); grid.position.y = 0.95; g.add(grid);
    for (let k = 0; k < 6; k++) box(0.34, 0.3, 0.3, M(pick([0xb08a5a, 0xe3203a, 0x1f8fd6, 0xffc20e, 0x18b85a])), (k % 2 ? 0.18 : -0.18), 0.32 + Math.floor(k / 2) * 0.32, 0, g);
    g.position.set(x, 0, z); scene.add(g); addCol(x, z, 0.85, 0.75);
    addI({ pos: V(x, 1, z), r: 1.6, label: () => inv.stock >= 6 ? 'Your arms are full of stock 📦' : `Grab stock from roll cage (📦 ${inv.stock}/6)`,
      use: () => { if (inv.stock >= 6) return say('You can only carry 6 boxes at once!'); inv.stock = 6; sfx.coin(); updateInvHUD(); const left = gaps.filter(g2 => !g2.filled).length; say(left ? `Got 6 boxes 📦 – ${left} shelf gaps need filling out front!` : 'Got stock 📦 (shelves look full right now)'); } });
  }
  // pallet truck
  const pt = new THREE.Group(); const yel = M(0xffc20e), blk = M(0x222222);
  box(0.16, 0.08, 1.15, yel, -0.2, 0.06, 0.65, pt); box(0.16, 0.08, 1.15, yel, 0.2, 0.06, 0.65, pt);
  box(0.6, 0.35, 0.22, yel, 0, 0.2, 0, pt);
  const handle = box(0.05, 1.0, 0.05, blk, 0, 0.75, -0.2, pt); handle.rotation.x = -0.35;
  box(0.32, 0.05, 0.05, blk, 0, 1.2, -0.37, pt);
  pt.position.set(-6.5, 0, -34.5); scene.add(pt); world.palletTruck = pt;
  addI({ posFn: () => pt.position, r: 1.6, label: () => inv.carry ? null : 'Grab the pallet truck', use: () => takeCarry('pallettruck', pt) });
  // cardboard baler
  const bal = new THREE.Group();
  box(1.6, 2.6, 1.1, M(0x2e7d32), 0, 1.3, 0, bal);
  box(1.3, 0.9, 0.04, M(0x1b1d21), 0, 1.0, 0.56, bal);
  const press = box(1.2, 0.12, 0.9, M(0x9e9e9e), 0, 2.2, 0, bal); world.balerPress = press;
  const bp = textPanel(1.2, 0.3, 'CARDBOARD BALER', { bg: '#ffc20e', fg: '#111' }, 256); bp.position.set(0, 2.3, 0.56); bal.add(bp);
  bal.position.set(2.9, 0, -40.8); scene.add(bal); addCol(2.9, -40.8, 1.7, 1.2);
  world.bales = 0;
  addI({ pos: V(2.9, 1.2, -40.1), r: 1.8, label: () => inv.cardboard ? `Put ${inv.cardboard} flattened box${inv.cardboard > 1 ? 'es' : ''} in the baler` : 'Run the cardboard baler',
    use: () => {
      if (world.balerBusy) return;
      world.balerBusy = true; const had = inv.cardboard; inv.cardboard = 0; updateInvHUD();
      for (let k = 0; k < 6; k++) tone(90 + k * 6, 0.25, 'sawtooth', 0.06, k * 0.25);
      tween(0.9, q => press.position.y = 2.2 - q * 1.4, () => tween(0.9, q => press.position.y = 0.8 + q * 1.4, () => {
        world.balerBusy = false;
        if (had) { inv.bales++; task('bale'); const b = box(0.9, 0.7, 0.7, M(0xa47a4a), 1.3 - ((inv.bales - 1) % 4) * 1.0, 0.35 + Math.floor((inv.bales - 1) / 4) * 0.7, -41.4, scene); say(`Cardboard bale made! 🧱 (${inv.bales} total)`); }
        else say('The baler crunched… nothing. Restock shelves to get cardboard!');
      }));
    } });
  // dock shutter + button + lorry
  const shT = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#9aa1a8'; g.fillRect(0, 0, w, h); g.fillStyle = '#7d848b'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 3); });
  shT.wrapT = THREE.RepeatWrapping; shT.repeat.set(1, 4);
  const shutter = new THREE.Mesh(new THREE.BoxGeometry(DOCK.w, DOCK.h, 0.08), new THREE.MeshLambertMaterial({ map: shT }));
  shutter.position.set(DOCK.x, DOCK.h / 2, STORE.z0 - 0.15); scene.add(shutter);
  const dock = { open: 0, target: 0, t: 0, stay: true };
  openers.push({ o: dock, apply: k => { shutter.scale.y = 1 - k * 0.92; shutter.position.y = DOCK.h / 2 + k * DOCK.h * 0.46; } });
  colliders.push({ x0: DOCK.x - DOCK.w / 2, x1: DOCK.x + DOCK.w / 2, z0: STORE.z0 - 0.3, z1: STORE.z0, active: () => dock.open < 0.8 });
  const btn = new THREE.Group(); box(0.25, 0.4, 0.08, M(0xffc20e), 0, 0, 0, btn);
  const gB = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.03, 10), B(0x18b85a)); gB.rotation.x = Math.PI / 2; gB.position.set(0, 0.08, 0.05); btn.add(gB);
  const rB = gB.clone(); rB.material = B(0xe3203a); rB.position.y = -0.08; btn.add(rB);
  btn.position.set(DOCK.x - DOCK.w / 2 - 0.5, 1.3, STORE.z0 + 0.05); scene.add(btn);
  addI({ pos: btn.position, r: 2.0, label: () => dock.target ? 'Press button: close the dock door' : 'Press button: open the delivery dock door',
    use: () => { dock.target = dock.target ? 0 : 1; for (let k = 0; k < 8; k++) tone(70, 0.3, 'square', 0.03, k * 0.28); say(dock.target ? 'Shutter going up… delivery’s here! 🚚' : 'Shutter coming down 🔒'); } });
  const lorry = new THREE.Group();
  box(2.5, 3.0, 10, M(0xf5f5f5), 0, 2.0, 0, lorry); box(2.52, 0.35, 10, M(0x0b1f5c), 0, 1.2, 0, lorry); box(2.52, 0.12, 10, M(0xff7a00), 0, 1.45, 0, lorry);
  box(2.4, 2.5, 2.2, M(0x0b1f5c), 0, 1.7, -6.2, lorry);
  const wg = new THREE.CylinderGeometry(0.5, 0.5, 0.3, 12);
  for (const [x, z] of [[-1.2, 3.5], [1.2, 3.5], [-1.2, 2.3], [1.2, 2.3], [-1.2, -6], [1.2, -6]]) { const w = new THREE.Mesh(wg, blk); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); lorry.add(w); }
  lorry.position.set(DOCK.x, 0, STORE.z0 - 5.6); scene.add(lorry); addCol(DOCK.x, STORE.z0 - 7.5, 2.6, 13);
  // warehouse light switch (on shop side by the staff doors)
  const sw = box(0.12, 0.18, 0.03, M(0xffffff), -3.4, 1.3, SHOP_Z0 + 0.12, scene);
  world.lightsOn = true;
  addI({ pos: V(-3.4, 1.3, SHOP_Z0 + 0.3), r: 1.4, label: () => world.lightsOn ? 'Turn the store lights OFF 💡' : 'Turn the store lights ON 💡', use: () => setLights(!world.lightsOn) });

  // ----- staff room -----
  box(4, 0.9, 0.6, M(0xd7ccc8), 6.6, 0.45, -30.45, scene); addCol(6.6, -30.45, 4, 0.6);
  box(4, 0.04, 0.62, M(0x6d4c41), 6.6, 0.92, -30.45, scene);
  const kettle = new THREE.Group(); const kb = cyl(0.08, 0.1, 0.22, M(0xf5f5f5), 14, kettle); kb.position.y = 0.11; const kh = box(0.03, 0.15, 0.1, M(0xf5f5f5), 0.1, 0.15, 0, kettle);
  const kl = box(0.04, 0.02, 0.02, B(0x333333), -0.06, 0.04, 0.09, kettle); world.kettleLight = kl;
  kettle.position.set(5.4, 0.94, -30.4); scene.add(kettle);
  addI({ pos: V(5.4, 1.1, -30.4), r: 1.5, label: () => world.boiling ? 'Kettle is boiling…' : 'Boil the kettle ☕', use: () => {
    if (world.boiling) return; world.boiling = true; kl.material.color.setHex(0x2196f3);
    for (let k = 0; k < 12; k++) tone(200 + k * 40, 0.25, 'sine', 0.025, k * 0.25);
    const puffs = setInterval(() => { const pf = new THREE.Mesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); pf.position.set(5.32, 1.2, -30.4); scene.add(pf); tween(1.2, q => { pf.position.y = 1.2 + q * 0.5; pf.scale.setScalar(1 + q * 2); pf.material.opacity = 0.7 * (1 - q); }, () => scene.remove(pf)); }, 250);
    setTimeout(() => { clearInterval(puffs); world.boiling = false; kl.material.color.setHex(0x333333); tone(1200, 0.2, 'triangle', 0.1); task('kettle'); say('Click! Kettle boiled – cup of tea made ☕'); if (!world.mug) { world.mug = cyl(0.04, 0.035, 0.09, M(0x1f4fbf), 10, scene); world.mug.position.set(5.75, 0.985, -30.35); } }, 3200);
  } });
  const mw = box(0.5, 0.3, 0.38, M(0x37474f), 7.9, 1.09, -30.5, scene);
  const mwd = box(0.32, 0.22, 0.01, B(0x111111), 7.85, 1.09, -30.3, scene);
  addI({ pos: V(7.9, 1.1, -30.1), r: 1.3, label: () => world.mw ? 'Microwave running…' : 'Use the microwave 🍝', use: () => {
    if (world.mw) return; world.mw = true; mwd.material.color.setHex(0xffcc66);
    for (let k = 0; k < 10; k++) tone(120, 0.3, 'sine', 0.03, k * 0.3);
    setTimeout(() => { world.mw = false; mwd.material.color.setHex(0x111111); tone(1500, 0.15, 'sine', 0.12); tone(1500, 0.15, 'sine', 0.12, 0.25); say('Ping! Lunch is ready 🍝'); }, 3000);
  } });
  box(1.6, 0.05, 0.9, M(0xeeeeee), 7.8, 0.75, -33.6, scene); box(0.08, 0.75, 0.08, M(0x777777), 7.8, 0.375, -33.6, scene); addCol(7.8, -33.6, 1.7, 1.0);
  for (const [x, z] of [[7.2, -32.9], [8.4, -32.9], [7.2, -34.3], [8.4, -34.3]]) { box(0.42, 0.05, 0.42, M(0x1f4fbf), x, 0.45, z, scene); box(0.42, 0.45, 0.05, M(0x1f4fbf), x, 0.7, z + (z > -33.6 ? 0.2 : -0.2), scene); }
  const nb = textPanel(1.4, 0.9, 'STAFF NOTICES', { bg: '#f5e6c8', fg: '#0b1f5c', sub: 'Christmas rota is up! 🎄', subFg: '#c8102e', px: 0.5 }, 256);
  nb.position.set(4.12, 1.6, -34.2); nb.rotation.y = Math.PI / 2; scene.add(nb);
  const notes = ['Christmas rota is up – check your shifts! 🎄', 'Fastest scanner this week wins a box of mince pies 🥧', 'Please wash your mugs!! – Sue', 'Reminder: Specialbuys delivery Thursday 6am 🚚', 'Lost: blue fleece, size M. Ask Kev.'];
  addI({ pos: V(4.5, 1.5, -34.2), r: 1.4, label: () => 'Read the notice board 📌', use: () => say('📌 ' + pick(notes), 3500) });
  // lockers
  const lockerDoorT = canvasTex(64, 256, (g, w, h) => { g.fillStyle = '#8e99a4'; g.fillRect(0, 0, w, h); g.fillStyle = '#6f7a85'; for (let y = 20; y < 60; y += 8) g.fillRect(10, y, w - 20, 3); g.fillStyle = '#333'; g.fillRect(w - 16, h * 0.45, 6, 24); });
  const ldGeo = new THREE.PlaneGeometry(0.42, 1.8).translate(0.21, 0.9, 0);
  const ldMat = new THREE.MeshLambertMaterial({ map: lockerDoorT, side: THREE.DoubleSide });
  const contents = ["Someone's lunch 🥪", 'A spare blue fleece', 'A Christmas jumper 🎄', '…empty', "A mug: WORLD'S FASTEST SCANNER", 'Phone charger 🔌', 'Car keys 🔑 – oops!'];
  box(0.5, 1.95, 2.8, M(0x6f7a85), 13.7, 0.975, -34.4, scene); addCol(13.7, -34.4, 0.55, 2.85);
  for (let k = 0; k < 6; k++) {
    const z0 = -33.05 - k * 0.45;
    const g = new THREE.Group(); g.add(new THREE.Mesh(ldGeo, ldMat)); g.position.set(13.44, 0.08, z0); g.rotation.y = Math.PI / 2; scene.add(g);
    const d = { open: 0, target: 0, t: 0, stay: true }; const what = pick(contents);
    openers.push({ o: d, apply: q => { g.rotation.y = Math.PI / 2 + q * 1.7; } });
    addI({ pos: V(13.1, 1.2, z0 - 0.22), r: 1.0, label: () => d.target ? `Close locker ${k + 1}` : `Open locker ${k + 1}`, use: () => { d.target = d.target ? 0 : 1; tone(d.target ? 400 : 250, 0.08, 'square', 0.05); if (d.target) say(`Locker ${k + 1}: ${what}`); } });
  }
  // toilet + sink
  box(0.4, 0.42, 0.6, M(0xffffff), 13.4, 0.21, -30.6, scene); box(0.42, 0.04, 0.55, M(0xffffff), 13.4, 0.44, -30.6, scene);
  box(0.45, 0.4, 0.18, M(0xffffff), 13.4, 0.75, -30.2, scene); addCol(13.4, -30.5, 0.5, 0.8);
  addI({ pos: V(13.4, 0.8, -30.6), r: 1.6, label: () => 'Flush the toilet 🚽', use: () => { noise(1.6, 0.25); say('*FWOOSH* 🚽'); task('loo'); } });
  box(0.5, 0.15, 0.4, M(0xffffff), 12.1, 0.85, -30.25, scene); box(0.08, 0.8, 0.08, M(0xdddddd), 12.1, 0.4, -30.25, scene);
  const mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), new THREE.MeshBasicMaterial({ color: 0xc9dbe6 })); mirror.position.set(12.1, 1.45, -30.09); scene.add(mirror);
  const water = cyl(0.012, 0.012, 0.25, new THREE.MeshBasicMaterial({ color: 0x9ad8ff, transparent: true, opacity: 0.8 }), 6, scene); water.position.set(12.1, 1.05, -30.2); water.visible = false;
  addI({ pos: V(12.1, 1.0, -30.3), r: 1.4, label: () => 'Wash your hands 🧼', use: () => { water.visible = true; noise(2, 0.06); setTimeout(() => { water.visible = false; say('Hands washed! 🧼✨'); }, 2000); } });

  // ----- office: CCTV -----
  box(2.2, 0.06, 0.8, M(0x8d6e63), 9, 0.75, -40.6, scene); box(0.1, 0.75, 0.7, M(0x6d4c41), 8.0, 0.375, -40.6, scene); box(0.1, 0.75, 0.7, M(0x6d4c41), 10, 0.375, -40.6, scene); addCol(9, -40.6, 2.3, 0.9);
  box(0.95, 0.65, 0.06, M(0x1b1d21), 9, 1.15, -40.85, scene);
  const RT = LOW ? [160, 120] : [320, 240];
  world.cctvRT = new THREE.WebGLRenderTarget(RT[0], RT[1]);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.58), new THREE.MeshBasicMaterial({ map: world.cctvRT.texture })); scr.position.set(9, 1.15, -40.81); scene.add(scr);
  world.cctvLabel = canvasTex(256, 32, () => {}); const lab = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.11), new THREE.MeshBasicMaterial({ map: world.cctvLabel })); lab.position.set(9, 0.86, -40.8); scene.add(lab);
  world.cctvCam = new THREE.PerspectiveCamera(70, RT[0] / RT[1], 0.1, 120);
  world.cctvViews = [['CAM 1 – TILLS', [-4, 3.8, 3.5], [0, 0.8, -2]], ['CAM 2 – AISLES', [-12, 3.8, -6.5], [2, 0.8, -22]], ['CAM 3 – FROZEN', [12.6, 3.8, -7], [10.5, 0.3, -26]], ['CAM 4 – CAR PARK', [-13, 6.5, 6], [6, 0, 24]], ['CAM 5 – WAREHOUSE', [3.5, 3.8, -30.6], [-10, 0.3, -40]], ['CAM 6 – STAFF ROOM', [13.5, 3.8, -30.4], [6, 0.5, -35]]];
  world.cctvIdx = 0; setCCTV(0);
  addI({ pos: V(9, 1.1, -40.0), r: 1.6, label: () => `Switch CCTV camera (now ${world.cctvViews[world.cctvIdx][0]})`, use: () => { setCCTV((world.cctvIdx + 1) % world.cctvViews.length); task('cctv'); tone(900, 0.05, 'square', 0.05); } });
  box(0.5, 0.45, 0.5, M(0x1f4fbf), 9, 0.45, -39.7, scene);
  box(0.7, 0.9, 0.6, M(0x455a64), 13.4, 0.45, -41.4, scene); addCol(13.4, -41.4, 0.75, 0.65);
  addI({ pos: V(13.4, 0.8, -40.9), r: 1.2, label: () => 'Try the safe 🔐', use: () => { sfx.buzz(); say('🔐 Locked! Only the manager knows the code.'); } });

  // staff members
  buildStaff('Kev', -7.5, -37.5, Math.PI / 2);
  buildStaff('Priya', 9.5, -31.8, -Math.PI / 2);
  buildStaff('Tom', -2.4, -17.5, -Math.PI / 2);
  buildStaff('Sue', 11.2, -38.6, -Math.PI / 2 - 0.4);
}
function setCCTV(i) {
  world.cctvIdx = i; const [name, p, t] = world.cctvViews[i];
  world.cctvCam.position.set(...p); world.cctvCam.lookAt(...t);
  const c = world.cctvLabel.userData.canvas, g = world.cctvLabel.userData.g;
  g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#5dff9a'; g.font = 'bold 20px monospace'; g.textBaseline = 'middle'; g.fillText('● REC  ' + name, 8, 17);
  world.cctvLabel.needsUpdate = true; world.cctvT = 0;
}
function setLights(on) {
  world.lightsOn = on;
  hemi.intensity = on ? 2.2 : 0.35; sun.intensity = on ? 1.6 : 0.15;
  world.strip.material.color.setHex(on ? 0xffffff : 0x555555);
  world.ceil.material.color.setHex(on ? 0xe8eaec : 0x55585c);
  tone(on ? 900 : 300, 0.05, 'square', 0.08);
  say(on ? 'Lights on! 💡' : 'Lights off! 😱 Customers: “Who turned the lights off?!”');
}
let _noiseBuf;
function noise(dur, vol) {
  const a = ac(); if (!a) return;
  if (!_noiseBuf) { _noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate); const d = _noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = a.createBufferSource(); s.buffer = _noiseBuf; const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  const g = a.createGain(); const t = a.currentTime; g.gain.setValueAtTime(vol, t); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(a.destination); s.start(t); s.stop(t + dur);
}

// ---------- carrying (basket / trolley / pallet truck) ----------
function makeBasketMesh() {
  const g = new THREE.Group(); const blue = M(0x1f4fbf);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.3), new THREE.MeshLambertMaterial({ color: 0x1f4fbf, transparent: true, opacity: 0.85 })); g.add(b);
  box(0.03, 0.18, 0.03, blue, -0.12, 0.18, 0, g); box(0.03, 0.18, 0.03, blue, 0.12, 0.18, 0, g); box(0.27, 0.03, 0.03, blue, 0, 0.27, 0, g);
  const items = new THREE.Group(); g.add(items);
  g.userData.fill = n => { while (items.children.length < Math.min(n, 8)) { const k = items.children.length; const m = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.08), M(pick([0xe3203a, 0xffc20e, 0x18b85a, 0x2ab4ea, 0xff7a00]))); m.position.set(-0.13 + (k % 4) * 0.09, 0.08, k < 4 ? -0.06 : 0.06); items.add(m); } };
  return g;
}
function fillTrolley(t) {
  const items = new THREE.Group(); t.add(items);
  t.userData.fill = n => { while (items.children.length < Math.min(n, 18)) { const k = items.children.length; const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, rand(0.1, 0.22), 0.14), M(pick([0xe3203a, 0xffc20e, 0x18b85a, 0x2ab4ea, 0xff7a00, 0xffffff]))); m.position.set(-0.17 + (k % 3) * 0.17, 0.62 + Math.floor(k / 9) * 0.18, -0.3 + (Math.floor(k / 3) % 3) * 0.3); items.add(m); } };
}
let handBasket = null;
function takeCarry(kind, obj) {
  if (inv.carry) { say('Your hands are full – let go first!'); return; }
  inv.carry = kind; inv.carryObj = obj;
  if (kind === 'trolley' && !obj.userData.fill) fillTrolley(obj);
  if (obj.userData.fill) obj.userData.fill(inv.bag.length);
  tone(500, 0.06, 'triangle', 0.06);
  say(kind === 'basket' ? 'Got a basket 🧺 – tap products on the shelves to pick them up' : kind === 'trolley' ? 'Pushing a trolley 🛒 – walk to the shelves and pick things up' : 'Pallet truck 🚜 – walk up to a pallet to lift it');
  updateCarryUI();
}
function dropCarry() {
  const c = inv.carry; if (!c) return;
  if (dropExtra(c)) { inv.carry = null; inv.carryObj = null; updateCarryUI(); return; }
  if (c === 'pallettruck' && inv.carryObj.userData.load) {
    const pl = inv.carryObj.userData.load; const wp = pl.g.getWorldPosition(new THREE.Vector3());
    scene.add(pl.g); pl.g.position.set(wp.x, 0, wp.z); pl.g.rotation.y = inv.carryObj.rotation.y; pl.held = false; pl.sync();
    inv.carryObj.userData.load = null; tone(150, 0.4, 'sawtooth', 0.05); say('Pallet lowered ⬇️'); updateCarryUI(); return;
  }
  if (c === 'basket') { handBasket.visible = false; say('Basket put back 🧺'); }
  else say(c === 'trolley' ? 'Let go of the trolley 🛒' : 'Parked the pallet truck');
  inv.carry = null; inv.carryObj = null; updateCarryUI();
}
function updateCarryUI() {
  const b = $('#bDrop');
  if (!inv.carry) { b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  b.textContent = extraDropLabel() || (inv.carry === 'basket' ? '🧺 Put basket back' : inv.carry === 'trolley' ? '🛒 Let go' : inv.carryObj.userData.load ? '⬇️ Lower pallet' : '🚜 Let go');
}
function updateInvHUD() {
  const el = $('#invChip'); const parts = [];
  if (inv.bag.length) parts.push(`🧺 ${inv.bag.length} · ${money(inv.bag.reduce((s, d) => s + (d.p || 0), 0))}`);
  if (inv.stock) parts.push(`📦 ${inv.stock}`);
  if (inv.cardboard) parts.push(`♻️ ${inv.cardboard}`);
  const left = gaps.filter(g => !g.filled).length; if (inv.restocked || left) parts.push(`🧱 gaps ${left}`);
  el.innerHTML = parts.join(' &nbsp; '); el.classList.toggle('hidden', !parts.length);
}

// ---------- misc interactables ----------
function sitDown() {
  if (inv.carry) dropCarry();
  if (inv.carry) dropCarry();
  setMode('till'); say(inv.bag.length ? `Back at Till 3 💺 (your ${inv.bag.length} items are safe in your locker 😉)` : 'Back at Till 3 💺');
}
function tannoy() {
  ac(); task('tannoy'); tone(659, 0.35, 'sine', 0.15); tone(523, 0.5, 'sine', 0.15, 0.38);
  const msg = 'Can another cashier come to the tills please.';
  try { if ('speechSynthesis' in window && settings.sound) { const u = new SpeechSynthesisUtterance(msg); u.lang = 'en-GB'; u.rate = 0.95; setTimeout(() => speechSynthesis.speak(u), 900); } } catch {}
  say('📢 “' + msg + '”', 3500);
  const t2 = signs.find(s => s.n === 2);
  if (t2 && !t2.open) setTimeout(() => { setOtherTill(t2, true); say('Jo: “On my way! Till 2 is opening 👋”'); }, 4000);
}
function setOtherTill(sg, open) {
  sg.set(open);
  if (open && !sg.staff) sg.staff = buildStaff(sg.n === 2 ? 'Jo' : pick(['Jo', 'Ali', 'Beth', 'Mo']), sg.x + 0.05, 0.4, Math.PI);
  if (sg.staff) sg.staff.mesh.visible = open;
}
function buildInteractables() {
  // our chair
  addI({ pos: V(0.05, 1, 0.4), r: 1.3, label: () => 'Sit down at Till 3 💺', use: sitDown, prio: 1 });
  // our till open/close sign (via desk)
  addI({ pos: V(-0.8, 1.2, -0.2), r: 1.1, label: () => S.open ? 'Close Till 3' : 'Open Till 3', use: () => setOpen(!S.open) });
  // tannoy
  const tp = box(0.08, 0.16, 0.05, M(0x222222), 1.12, 1.25, -0.35, scene); const post = cyl(0.02, 0.02, 1.2, M(0x9ba2aa), 6, scene); post.position.set(1.12, 0.6, -0.4);
  addI({ pos: V(1.12, 1.2, -0.3), r: 1.3, label: () => 'Use the tannoy 📢', use: tannoy });
  // other tills
  for (const sg of signs) if (sg.x !== undefined) addI({ pos: V(sg.x, 1, 0.35), r: 1.4, label: () => sg.open ? `Close till ${sg.n}` : `Open till ${sg.n}`, use: () => { setOtherTill(sg, !sg.open); tone(sg.open ? 900 : 400, 0.08, 'square', 0.06); } });
  // basket stack by the entrance
  for (let k = 0; k < 6; k++) { const b = makeBasketMesh(); b.position.set(-11, 0.12 + k * 0.08, 3.6); scene.add(b); }
  addCol(-11, 3.6, 0.5, 0.4);
  addI({ pos: V(-11, 0.6, 3.6), r: 1.4, label: () => inv.carry === 'basket' ? 'Put basket back on the stack' : inv.carry ? null : 'Pick up a basket 🧺', use: () => { if (inv.carry === 'basket') return dropCarry(); handBasket.visible = true; takeCarry('basket', handBasket); } });
  // trolleys
  for (const t of world.trolleys) addI({ posFn: () => t.position, r: 1.4, label: () => inv.carry ? null : 'Push this trolley 🛒', use: () => takeCarry('trolley', t) });
  // fruit & veg
  const fv = BY_CAT.fruit.concat(BY_CAT.loose);
  for (let z = -25; z < -9; z += 1.8) for (const x of [-12.75, -11.75, -10.65]) {
    let def = pick(fv);
    addI({ pos: V(x, 0.9, z), r: 1.2, label: () => `Pick up ${def.name}`, use: () => { if (!containerOK()) return needContainer(); addToBag(def.loose ? Object.assign({}, def, { p: Math.round(def.perKg * rand(def.kg[0], def.kg[1])) }) : def); say(`🧺 ${def.name}`); def = pick(fv); } });
  }
  // customers + shoppers: chat
  const custLines = ['Lovely weather for Christmas shopping!', 'Do you sell batteries?', 'Where are the mince pies? 🥧', 'This queue is moving fast!', 'Have you got any more Specialbuys?', 'My kids want everything in the middle aisle 😂', 'Is it true you scan really fast?'];
  for (const sh of shoppers) addI({ posFn: () => sh.mesh.position, r: 1.8, label: () => 'Talk to shopper 💬', use: () => { sh.pause = 3; if (lostCheck()) return; say('Shopper: ' + pick(custLines)); } });
  for (const k of [0, 1]) addI({ posFn: () => (S.customers[k] ? S.customers[k].mesh.position : V(999, 0, 999)), r: 1.8, label: () => S.customers[k] ? 'Talk to customer 💬' : null, use: () => say('Customer: ' + pick(world.lightsOn ? custLines.concat(WAIT_LINES) : ['Who turned the lights off?!', "I can't see a thing! 😱"])) });
}

// ---------- per-frame world updates ----------
let target = null, targetT = 0;
const fwdV = new THREE.Vector3();
function findTarget() {
  fwdV.set(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  let best = null, bs = 1e9;
  for (const it of interactables) {
    const p = it.posFn ? it.posFn() : it.pos;
    const dx = p.x - player.pos.x, dz = p.z - player.pos.z, d = Math.hypot(dx, dz);
    if (d > it.r) continue;
    const dot = d < 0.01 ? 1 : (dx * fwdV.x + dz * fwdV.z) / d;
    if (dot < 0.35 && d > 0.6) continue;
    const lab = it.label(); if (!lab) continue;
    const sc = d * (1.6 - dot) - (typeof it.prio === 'function' ? it.prio() : it.prio || 0);
    if (sc < bs) { bs = sc; best = it; }
  }
  return best;
}
function useTarget() { if (S.mode !== 'walk' || !target) return; ac(); target.use(); targetT = 0; }
function updateWorld(dt) {
  updateOpeners(dt);
  // staff door flaps swing when someone's close
  if (world.flaps) {
    const near = S.mode === 'walk' && Math.hypot(player.pos.x + 2, player.pos.z - SHOP_Z0) < 1.8;
    for (const f of world.flaps) { const tgt = near ? f.sd * (player.pos.z < SHOP_Z0 ? 1.3 : -1.3) : 0; f.g.rotation.y = lerp(f.g.rotation.y, tgt, 0.15); }
  }
  if (S.mode !== 'walk') { if (handBasket) handBasket.visible = false; return; }
  // carried things
  if (inv.carry === 'basket') handBasket.visible = true;
  if (inv.carry === 'trolley' || inv.carry === 'pallettruck') {
    const o = inv.carryObj, d = inv.carry === 'trolley' ? 0.95 : (o.userData.load ? 1.1 : 0.8);
    o.position.set(player.pos.x - Math.sin(player.yaw) * d, 0, player.pos.z - Math.cos(player.yaw) * d);
    o.rotation.y = player.yaw + Math.PI;
  }
  // nearest interactable
  targetT -= dt;
  if (targetT <= 0) {
    targetT = 0.12; target = findTarget();
    const b = $('#bUse');
    if (target) { b.textContent = '✋ ' + target.label(); b.classList.remove('hidden'); } else b.classList.add('hidden');
  }
  // CCTV only renders when you're in the office
  if (world.cctvRT && Math.hypot(player.pos.x - 9, player.pos.z + 39.5) < 6) {
    world.cctvT -= dt;
    if (world.cctvT <= 0) {
      world.cctvT = LOW ? 0.6 : 0.25;
      const bv = handBasket.visible; handBasket.visible = false;
      renderer.setRenderTarget(world.cctvRT); renderer.render(scene, world.cctvCam); renderer.setRenderTarget(null);
      handBasket.visible = bv;
    }
  }
}
// ---------- boot ----------
if (!LOW) scene.fog = new THREE.Fog(0xdde8f1, 30, 150); else scene.fog = null;
buildCheckout();
buildWorld();
spawnShoppers();
scene.add(camera);
handBasket = makeBasketMesh(); handBasket.position.set(0.3, -0.55, -0.75); handBasket.rotation.set(0.25, -0.3, 0); handBasket.visible = false; camera.add(handBasket);
buildInteractables();
seedGaps();
updateInvHUD();
layout();
drawScreen(); drawTerm('idle');
updateHUD();
loop();
window.__game = { S, player, inv, gaps, interactables, useTarget, findTarget, getTarget: () => target, dropCarry, setMode, layout, setOpen, pressTotal, camera, colliders, PRODUCTS,
  scanFront: () => { const it = beltItems().find(i => !i.divider && canScan(i) === true); if (it) doScan(it); return !!it; },
  teleport: (x, z, yaw = 0, pitch = 0) => { player.pos.set(x, 0, z); player.yaw = yaw; player.pitch = pitch; } };
$('#bUse').onclick = () => useTarget();
$('#bDrop').onclick = () => dropCarry();

// =====================================================================
// ---------- extras: tasks, coins, shop, till keypad & more ----------
// =====================================================================
function beltRunning() { return X.beltOn && !X.estop; }
function beltMul() { return X.owned.belt && X.equip.belt !== false ? 1.6 : 1; }
function walkMul() { return (inv.carry === 'scrubber' ? 1.5 : 1) * (X.owned.shoes && X.equip.shoes !== false ? 1.4 : 1); }
function tillSignedOn() { return X.signedOn; }
function takeQty() { const q = X.qty; X.qty = 1; return q; }

// ---- daily tasks + coins ----
const TASKS = [
  ['serve', 'Serve 3 customers', 3, 20], ['scan', 'Scan 40 items', 40, 20], ['restock', 'Restock 5 shelf gaps', 5, 25],
  ['spill', 'Clean up 2 spills', 2, 15], ['trolley', 'Return 3 trolleys to the shelter', 3, 20], ['label', 'Relabel 5 prices with the price gun', 5, 15],
  ['temp', 'Check 2 freezer temperatures', 2, 10], ['phone', 'Answer the phone', 1, 10], ['lost', 'Return lost property to its owner', 1, 15],
  ['bale', 'Make a cardboard bale', 1, 10], ['bag', 'Sell a carrier bag', 1, 5], ['scrub', 'Ride the floor scrubber', 1, 10],
  ['kettle', 'Make a cup of tea', 1, 5], ['tannoy', 'Use the tannoy', 1, 5], ['cctv', 'Check the CCTV', 1, 5], ['loo', 'Flush the staff toilet', 1, 5],
];
function today() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
if (X.day !== today()) { X.day = today(); X.prog = {}; X.claimed = {}; if (!X.started) { X.started = 1; X.coins += 10; } saveProg(); }
function addCoins(n) { X.coins += n; saveProg(); const el = $('#sCoins'); if (el) el.textContent = X.coins; }
function task(id, n = 1) {
  const t = TASKS.find(t => t[0] === id); if (!t) return;
  X.prog[id] = Math.min(t[2], (X.prog[id] || 0) + n);
  if (X.prog[id] >= t[2] && !X.claimed[id]) {
    X.claimed[id] = 1; addCoins(t[3]);
    setTimeout(() => { say(`✅ Task done: ${t[1]}  +${t[3]} 🪙`, 3000); tone(1046, 0.1, 'triangle', 0.12); tone(1318, 0.1, 'triangle', 0.12, 0.1); tone(1568, 0.2, 'triangle', 0.12, 0.2); }, 400);
  }
  saveProg();
}
function renderTasks() {
  const done = TASKS.filter(t => X.claimed[t[0]]).length;
  $('#tabTasks').innerHTML = `<div class="coinsTop">🪙 ${X.coins} coins · ${done}/${TASKS.length} done today</div>` + TASKS.map(([id, label, goal, rew]) => {
    const p = X.prog[id] || 0, ok = !!X.claimed[id];
    return `<div class="task ${ok ? 'done' : ''}"><span>${ok ? '✅' : '⬜'}</span><span class="t">${label} <small>(${p}/${goal})</small></span><span class="bar"><i style="width:${p / goal * 100}%"></i></span><span class="r">+${rew}🪙</span></div>`;
  }).join('');
}

// ---- upgrades shop ----
const UPGRADES = [
  { id: 'u_blue', name: 'Blue uniform', sub: 'the classic', cost: 0, uniform: 0x1f3f9a },
  { id: 'u_green', name: 'Green uniform', sub: 'whole team', cost: 30, uniform: 0x1b7a3a },
  { id: 'u_red', name: 'Red uniform', sub: 'festive!', cost: 30, uniform: 0xb71c1c },
  { id: 'u_purple', name: 'Purple uniform', sub: 'fancy', cost: 30, uniform: 0x6a1b9a },
  { id: 'u_black', name: 'Black uniform', sub: 'ninja cashier', cost: 40, uniform: 0x222222 },
  { id: 'hat', name: 'Santa hat 🎅', sub: 'see it in 🎥 view', cost: 25, toggle: true },
  { id: 'belt', name: 'Turbo belt', sub: '+60% belt speed', cost: 60, toggle: true },
  { id: 'zone', name: 'Big scan zone', sub: 'easier drag-scans', cost: 50, toggle: true },
  { id: 'disco', name: 'Disco scanner', sub: 'rainbow scan lights', cost: 40, toggle: true },
  { id: 'shoes', name: 'Turbo trainers', sub: 'walk 40% faster', cost: 40, toggle: true },
];
X.owned.u_blue = 1;
function applyUpgrades() {
  const u = UPGRADES.find(u => u.id === X.equip.uniform) || UPGRADES[0];
  M(0x1f3f9a).color.setHex(u.uniform);
  if (world.santa) world.santa.visible = !!(X.owned.hat && X.equip.hat !== false);
  SCAN.r = X.owned.zone && X.equip.zone !== false ? 0.3 : 0.19;
}
function renderShop() {
  $('#tabShop').innerHTML = `<div class="coinsTop">🪙 ${X.coins} coins</div>` + UPGRADES.map(u => {
    const own = X.owned[u.id];
    let btn;
    if (!own) btn = `<button data-buy="${u.id}" ${X.coins < u.cost ? 'disabled' : ''}>🪙 ${u.cost}</button>`;
    else if (u.uniform) btn = X.equip.uniform === u.id ? `<button class="eq" disabled>Wearing</button>` : `<button class="own" data-eq="${u.id}">Wear</button>`;
    else btn = `<button class="${X.equip[u.id] === false ? 'own' : 'eq'}" data-tog="${u.id}">${X.equip[u.id] === false ? 'OFF' : 'ON'}</button>`;
    return `<div class="shopItem"><span class="t">${u.name}<small>${u.sub}</small></span>${btn}</div>`;
  }).join('') + '<p class="fine">Earn coins by doing the daily tasks ✅ and serving customers.</p>';
}
$('#tabShop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.buy) { const u = UPGRADES.find(u => u.id === b.dataset.buy); if (X.coins < u.cost) return; X.coins -= u.cost; X.owned[u.id] = 1; if (u.uniform) X.equip.uniform = u.id; else X.equip[u.id] = true; sfx.till(); say(`Bought: ${u.name} 🎉`); }
  if (b.dataset.eq) X.equip.uniform = b.dataset.eq;
  if (b.dataset.tog) X.equip[b.dataset.tog] = X.equip[b.dataset.tog] === false;
  saveProg(); applyUpgrades(); renderShop(); $('#sCoins').textContent = X.coins;
});

// ---- controls tab ----
function renderCtrl() {
  const row = (label, btn) => `<div class="ctrl"><span>${label}</span>${btn}</div>`;
  $('#tabCtrl').innerHTML =
    row('📻 Store radio', `<button data-c="music">${X.music ? 'ON' : 'OFF'}</button>`) +
    row('🎄 Christmas lights', `<button data-c="xmas">${X.xmasLights ? 'ON' : 'OFF'}</button>`) +
    row('💡 Store lights', `<button data-c="lights">${world.lightsOn ? 'ON' : 'OFF'}</button>`) +
    row('🚪 Entrance doors', `<button data-c="doors">${X.doorMode.toUpperCase()}</button>`) +
    row('🔊 Scanner volume', `<input type="range" min="0" max="100" value="${Math.round((settings.vol ?? 0.8) * 100)}" id="volR">`) +
    row('🟢 Till 3', `<button data-c="till">${S.open ? 'OPEN' : 'CLOSED'}</button>`) +
    row('🦶 Belt (foot pedal)', `<button data-c="pedal">${X.beltOn ? 'RUNNING' : 'STOPPED'}</button>`) +
    row('⛔ Emergency stop', `<button data-c="estop">${X.estop ? 'RESET' : 'PRESS'}</button>`) +
    row('🔔 Call supervisor', `<button data-c="bell">RING</button>`) +
    row('📢 Tannoy', `<button data-c="tannoy">ANNOUNCE</button>`) +
    row('⌨️ Till keypad', `<button data-c="keypad">OPEN</button>`);
  $('#volR').oninput = e => { settings.vol = e.target.value / 100; saveSettings(); };
  $('#volR').onchange = () => sfx.beep();
}
$('#tabCtrl').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; ac();
  const c = b.dataset.c;
  if (c === 'music') setMusic(!X.music);
  if (c === 'xmas') setXmas(!X.xmasLights);
  if (c === 'lights') setLights(!world.lightsOn);
  if (c === 'doors') cycleDoors();
  if (c === 'till') setOpen(!S.open);
  if (c === 'pedal') togglePedal();
  if (c === 'estop') toggleEstop();
  if (c === 'bell') callSupervisor();
  if (c === 'tannoy') tannoy();
  if (c === 'keypad') { closeModal(); openKeypad(); return; }
  renderCtrl();
});
function openTools(tab = 'tasks') {
  renderTasks(); renderShop(); renderCtrl();
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  ['tasks', 'shop', 'ctrl'].forEach(t => $('#tab' + t[0].toUpperCase() + t.slice(1)).classList.toggle('hidden', t !== tab));
  openModal('tools');
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => openTools(b.dataset.tab));
$('#bTools').onclick = () => { ac(); openTools(); };
$('#toolsClose').onclick = () => closeModal();

// ---- till keypad ----
const PLU = { '4011': 'bananas', '4015': 'apples', '4093': 'onions', '4562': 'carrots', '4072': 'potatoes', '4053': 'lemons' };
const kp = { buf: '' };
function kpShow(t) { $('#kpDisp').textContent = t; }
function openKeypad() { $('#keypad').classList.remove('hidden'); kpShow(X.signedOn ? 'TILL 3 READY' : 'SIGNED OFF – press SIGN ON'); updSignBtn(); }
function updSignBtn() { const b = document.querySelector('[data-k="sign"]'); if (b) b.textContent = X.signedOn ? 'SIGN OFF' : 'SIGN ON'; }
function addManualLine(name, price) {
  const c = current();
  if (!c || c.phase === 'paying' || c.phase === 'leaving' || c.phase === 'walkIn') { sfx.buzz(); kpShow('NO CUSTOMER AT TILL'); return false; }
  if (!X.signedOn) { sfx.buzz(); kpShow('SIGNED OFF'); return false; }
  const q = takeQty(); if (q > 1) { name = `${q} x ${name}`; price *= q; }
  sfx.beep(); S.flash = 1; const t = now();
  c.lines.push({ name, price }); if (!c.firstScan) c.firstScan = t; c.lastScan = t;
  S.stats.scanned++; lifetime.scanned++; S.stats.scans.push(t); task('scan', q);
  drawScreen(); updateHUD(); kpShow(`${name}  ${money(price)}`);
  return true;
}
function frontItem() { return beltItems().find(i => !i.divider); }
$('#keypad').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; ac();
  const k = b.dataset.k; tone(1500, 0.03, 'square', 0.04);
  if (/^\d+$/.test(k)) { kp.buf = (kp.buf + k).slice(0, 6); kpShow(kp.buf); return; }
  const code = kp.buf; kp.buf = '';
  switch (k) {
    case 'clear': kpShow('CLEARED'); X.qty = 1; break;
    case 'plu': case 'enter': {
      const id = PLU[code];
      if (!code) { kpShow('ENTER A CODE FIRST'); break; }
      if (!id) { sfx.buzz(); kpShow(`UNKNOWN CODE ${code}`); break; }
      const d = LOOSE.find(p => p.id === id); const kg = Math.round(rand(d.kg[0], d.kg[1]) * 1000) / 1000;
      addManualLine(`${d.name} ${kg.toFixed(3)}kg (PLU ${code})`, Math.max(1, Math.round(kg * d.perKg)));
      break;
    }
    case 'qty': { const n = parseInt(code, 10); if (!n || n < 2) { kpShow('TYPE A NUMBER, THEN QTY ×'); break; } X.qty = Math.min(n, 99); kpShow(`QTY ${X.qty} × – SCAN NEXT ITEM`); break; }
    case 'price': {
      const id = PLU[code];
      if (id) { const d = LOOSE.find(p => p.id === id); kpShow(`${d.name}: ${money(d.perKg)}/kg`); break; }
      const it = frontItem(); kpShow(it ? `${it.def.name}: ${it.def.loose ? money(it.def.perKg) + '/kg' : money(it.def.p)}` : 'NOTHING ON THE BELT');
      break;
    }
    case 'nosale': kpShow('NO SALE – DRAWER OPEN 💷'); sfx.till(); noise(0.3, 0.1); break;
    case 'refund':
      if (!S.lastSale) { sfx.buzz(); kpShow('NO SALE TO REFUND'); break; }
      kpShow('REFUND – NEEDS SUPERVISOR 🔔'); X.pendingRefund = S.lastSale; callSupervisor(); break;
    case 'void': voidLast(); kpShow('VOID LAST ITEM'); break;
    case 'sign': X.signedOn = !X.signedOn; updSignBtn(); kpShow(X.signedOn ? 'SIGNED ON – HELLO! 👋' : 'SIGNED OFF'); say(X.signedOn ? 'Signed on to Till 3' : 'Signed off – scanning is locked'); drawScreen(); break;
    case 'total': pressTotal(); kpShow('TOTAL'); break;
    case 'bag': if (addManualLine('Carrier bag', 10)) { task('bag'); say('Customer: “Yes please, a bag!” 🛍'); } break;
    case 'round': {
      const c = current(); if (!c || !c.lines.length) { sfx.buzz(); kpShow('NOTHING TO ROUND UP'); break; }
      const r = (100 - (custTotal(c) % 100)) % 100; if (!r) { kpShow('ALREADY A ROUND POUND'); break; }
      if (addManualLine('Charity round-up 💝', r)) say('Customer: “Happy to round up for charity!” 💝');
      break;
    }
    case 'receipt': printReceipt(); break;
  }
});
$('#kpClose').onclick = () => $('#keypad').classList.add('hidden');
function printReceipt() {
  kpShow(S.lastSale ? `RECEIPT PRINTED ${money(S.lastSale)} 🧾` : 'RECEIPT PRINTED 🧾'); noise(0.5, 0.08);
  const r = box(0.06, 0.002, 0.12, M(0xffffff), 0.72, DESK_Y + 0.12, -0.22, scene);
  tween(0.6, q => { r.scale.z = 1 + q * 2; r.position.y = DESK_Y + 0.12 + q * 0.05; }, () => setTimeout(() => scene.remove(r), 1500));
}

// ---- supervisor bell, pedal, e-stop ----
function callSupervisor() {
  if (X.bell) return; X.bell = true; ac();
  for (let k = 0; k < 3; k++) tone(1800, 0.12, 'sine', 0.12, k * 0.35);
  say('🔔 Till 3 light on – calling a supervisor…');
  setTimeout(() => say('Sue: “On my way to Till 3!”'), 2200);
  setTimeout(() => {
    X.bell = false;
    if (X.pendingRefund) { say(`Sue: “Refund approved ✔” (${money(X.pendingRefund)} back to the customer)`, 3000); kpShow(`REFUND APPROVED -${money(X.pendingRefund)}`); S.lastSale = 0; X.pendingRefund = 0; sfx.till(); }
    else say('Sue: “All sorted – carry on scanning! 👍”');
  }, 5000);
}
function togglePedal() { X.beltOn = !X.beltOn; $('#qPedal').classList.toggle('on', !X.beltOn); tone(X.beltOn ? 600 : 300, 0.08, 'square', 0.06); say(X.beltOn ? 'Belt running ▶' : 'Belt stopped with the foot pedal ⏸'); }
function toggleEstop() {
  X.estop = !X.estop; $('#qEstop').classList.toggle('on', X.estop);
  const bn = $('#banner'); bn.textContent = '⛔ EMERGENCY STOP – press ⛔ again to reset'; bn.classList.toggle('hidden', !X.estop);
  if (X.estop) { for (let k = 0; k < 4; k++) tone(k % 2 ? 700 : 500, 0.2, 'square', 0.08, k * 0.2); } else tone(900, 0.15, 'sine', 0.1);
  if (world.estop) world.estop.userData.cap.position.y = X.estop ? 0.035 : 0.06;
}
$('#bMore').onclick = () => { $('#drawer').classList.toggle('hidden'); $('#bMore').textContent = $('#drawer').classList.contains('hidden') ? '➕' : '✖'; };
$('#drawer').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; ac();
  const q = b.dataset.q;
  if (q === 'keypad') openKeypad(); if (q === 'bell') callSupervisor(); if (q === 'tannoy') tannoy(); if (q === 'pedal') togglePedal(); if (q === 'estop') toggleEstop();
});

// ---------- music (store radio) ----------
const TUNE = [64, 64, 64, 0, 64, 64, 64, 0, 64, 67, 60, 62, 64, 0, 0, 0, 65, 65, 65, 65, 65, 64, 64, 64, 64, 62, 62, 64, 62, 0, 67, 0];
let musicTimer = null, musicStep = 0;
function setMusic(on) {
  X.music = on; clearInterval(musicTimer); musicTimer = null;
  if (on) {
    ac();
    musicTimer = setInterval(() => {
      if (document.hidden) return;
      const n = TUNE[musicStep % TUNE.length], v = 0.03 * (settings.vol ?? 0.8);
      if (n) tone(440 * Math.pow(2, (n - 69) / 12), 0.2, 'triangle', v);
      if (musicStep % 4 === 0) tone(440 * Math.pow(2, ([48, 53, 55, 48][(musicStep >> 3) % 4] - 69) / 12), 0.3, 'sine', v * 1.4);
      musicStep++;
    }, 210);
    say('📻 Store radio on – festive tunes!');
  } else say('📻 Store radio off');
}

// ---------- Christmas lights ----------
function setXmas(on) {
  X.xmasLights = on; if (world.xmas) world.xmas.visible = on;
  tone(on ? 1000 : 350, 0.06, 'square', 0.06); say(on ? '🎄 Christmas lights on!' : 'Christmas lights off');
}
function cycleDoors() {
  X.doorMode = { auto: 'open', open: 'locked', locked: 'auto' }[X.doorMode];
  tone(700, 0.06, 'square', 0.07);
  say({ auto: '🚪 Doors on AUTO (sensor)', open: '🚪 Doors held OPEN', locked: '🔒 Doors LOCKED – nobody in or out!' }[X.doorMode]);
}

// ---------- carried tools (price gun, mop, box, scrubber) ----------
function camTool(kind) {
  const g = new THREE.Group();
  if (kind === 'pricegun') {
    box(0.07, 0.09, 0.2, M(0xffc20e), 0, 0, 0, g); box(0.05, 0.14, 0.05, M(0x333333), 0, -0.09, 0.06, g);
    box(0.06, 0.03, 0.06, B(0xfff59d), 0, 0.03, -0.11, g);
    g.position.set(0.25, -0.3, -0.5); g.rotation.set(0.15, -0.2, 0);
  } else if (kind === 'mop') {
    const st = cyl(0.015, 0.015, 1.3, M(0x1e88e5), 6, g); st.position.y = 0.4;
    box(0.35, 0.06, 0.1, M(0xeeeeee), 0, -0.25, 0, g);
    g.position.set(0.3, -0.5, -0.75); g.rotation.set(-0.6, 0, -0.3);
  }
  camera.add(g); return g;
}
function dropExtra(c) {
  const o = inv.carryObj;
  if (c === 'pricegun' || c === 'mop') {
    camera.remove(o);
    const home = c === 'pricegun' ? world.gunHome : world.mopHome; home.visible = true;
    say(c === 'pricegun' ? 'Price gun put back 🔫' : 'Mop back in the bucket 🪣'); return true;
  }
  if (c === 'box') {
    camera.remove(o); scene.add(o);
    o.position.set(player.pos.x - Math.sin(player.yaw) * 0.8, 0.2, player.pos.z - Math.cos(player.yaw) * 0.8);
    o.rotation.set(0, player.yaw + o.userData.rot, 0); tone(120, 0.15, 'sine', 0.1); say('Box put down 📦'); return true;
  }
  if (c === 'scrubber') { say('Got off the scrubber 🧽'); tone(200, 0.3, 'sawtooth', 0.04); return true; }
  if (c === 'trolley') {
    const d = Math.hypot(o.position.x + 17.5, o.position.z - 10);
    if (d < 4 && !o.userData.returned) {
      o.userData.returned = true; const n = world.returned = (world.returned || 0) + 1;
      o.position.set(-17.5 + 1.5 - (n % 8) * 0.42, 0, 10.9); o.rotation.y = Math.PI / 2;
      sfx.coin(); task('trolley'); say('Trolley returned to the shelter 🛒✔'); return true;
    }
    if (!o.userData.returned && o.position.z > 5.5) say('Push it into the trolley shelter by the car park 🛒');
    return false;
  }
  return false;
}
function extraDropLabel() {
  return { pricegun: '🔫 Put price gun back', mop: '🧽 Put mop back', box: '📦 Put box down', scrubber: '🧽 Get off scrubber' }[inv.carry] || null;
}
function relabel(def) {
  tone(2400, 0.04, 'square', 0.06); tone(2400, 0.04, 'square', 0.06, 0.08); noise(0.12, 0.05);
  say(`🔫 New label: ${def.name} – ${def.loose ? money(def.perKg) + '/kg' : money(def.p)}`); task('label');
}
const LOST = ['a blue umbrella ☂️', 'a set of car keys 🔑', 'a teddy bear 🧸', 'a pair of glasses 👓', 'a scarf 🧣', 'a phone 📱', 'a woolly hat 🧢'];
function lostCheck() {
  if (!X.lost) return false;
  if (Math.random() < 0.4) { say(`Shopper: “That's my ${X.lost.replace(/^an? /, '')}! Thank you so much!” 😊`, 3000); X.lost = null; sfx.coin(); task('lost'); }
  else say(`Shopper: “Not mine, sorry – maybe ask someone else?”`);
  return true;
}

// ---------- build the extra props ----------
function buildExtras() {
  const vol = LOW ? 0.9 : 0.5;
  // santa hat on the cashier (shop upgrade)
  const hat = new THREE.Group();
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 10), M(0xd32f2f)); cone.position.y = 0.12; cone.rotation.z = -0.3; hat.add(cone);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.03, 6, 14), M(0xffffff)); rim.rotation.x = Math.PI / 2; hat.add(rim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M(0xffffff)); pom.position.set(0.08, 0.23, 0); hat.add(pom);
  hat.position.set(0, 1.36, -0.02); cashierMesh.userData.body.add(hat); world.santa = hat;

  // belt emergency stop button on the desk
  const es = new THREE.Group(); box(0.08, 0.04, 0.08, M(0xffc20e), 0, 0.02, 0, es);
  const cap = cyl(0.03, 0.03, 0.03, M(0xd50000), 12, es); cap.position.y = 0.06; es.userData.cap = cap;
  es.position.set(-0.74, DESK_Y, -0.98); scene.add(es); world.estop = es;
  // till help light on our sign pole
  world.tillLight = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), B(0x553300)); world.tillLight.position.set(BELT.x, 2.62, -2.3); scene.add(world.tillLight);

  // ---- customer service desk (front right) ----
  const CX = 10.6, CZ = 3.1;
  box(2.6, 1.0, 0.75, M(0xd7dbe0), CX, 0.5, CZ, scene); box(2.62, 0.05, 0.8, M(0x2f3338), CX, 1.02, CZ, scene);
  box(2.62, 0.18, 0.01, M(0x1f3f9b), CX, 0.75, CZ - 0.38, scene); addCol(CX, CZ, 2.7, 0.85);
  hang(textPanel(2.4, 0.45, 'CUSTOMER SERVICE', { bg: '#1f3f9a', px: 0.55 }), CX, 2.9, CZ - 0.2);
  // phone
  const ph = new THREE.Group(); box(0.22, 0.06, 0.16, M(0x222222), 0, 0, 0, ph); world.handset = box(0.24, 0.04, 0.06, M(0x333333), 0, 0.05, -0.03, ph);
  ph.position.set(CX - 0.9, 1.07, CZ); scene.add(ph); world.phone = ph;
  X.ringT = rand(30, 60); X.ringFor = 0;
  addI({ pos: V(CX - 0.9, 1, CZ - 0.5), r: 1.4, prio: () => X.ringing ? 2 : 0, label: () => X.ringing ? 'Answer the phone ☎️' : 'Pick up the phone ☎️', use: answerPhone });
  // lost property box
  const lp = box(0.5, 0.35, 0.4, M(0xb58a55), CX + 0.9, 1.22, CZ + 0.05, scene);
  const lpl = textPanel(0.46, 0.12, 'LOST PROPERTY', { bg: '#fff', fg: '#222' }, 256); lpl.position.set(CX + 0.9, 1.25, CZ - 0.155); lpl.rotation.y = Math.PI; scene.add(lpl);
  addI({ pos: V(CX + 0.9, 1, CZ - 0.5), r: 1.4, label: () => X.lost ? `Holding ${X.lost} – talk to shoppers to find the owner` : 'Check the lost property box 📦', use: () => {
    if (X.lost) return say(`Ask shoppers if ${X.lost} is theirs!`);
    X.lost = pick(LOST); noise(0.3, 0.05); say(`📦 Found ${X.lost}. Talk to shoppers to find who lost it!`, 3200);
  } });
  // price gun
  const gun = new THREE.Group(); box(0.07, 0.09, 0.2, M(0xffc20e), 0, 0, 0, gun); box(0.05, 0.12, 0.05, M(0x333333), 0, -0.07, 0.06, gun);
  gun.position.set(CX, 1.13, CZ); gun.rotation.y = 0.6; scene.add(gun); world.gunHome = gun;
  addI({ pos: V(CX, 1, CZ - 0.5), r: 1.3, label: () => inv.carry === 'pricegun' ? 'Put the price gun back' : inv.carry ? null : 'Take the price gun 🔫', use: () => {
    if (inv.carry === 'pricegun') return dropCarry();
    gun.visible = false; takeCarry('pricegun', camTool('pricegun')); say('🔫 Price gun! Tap shelf products to print new labels');
  } });
  // mop + bucket
  const mop = new THREE.Group(); const bk = cyl(0.2, 0.17, 0.3, M(0xffc20e), 12, mop); bk.position.y = 0.15;
  const st = cyl(0.015, 0.015, 1.3, M(0x1e88e5), 6, mop); st.position.set(0, 0.75, 0); st.rotation.z = 0.15;
  mop.position.set(12.9, 0, 3.9); scene.add(mop); world.mopHome = mop; addCol(12.9, 3.9, 0.45, 0.45);
  addI({ pos: V(12.9, 0.6, 3.9), r: 1.4, label: () => inv.carry === 'mop' ? 'Put the mop back' : inv.carry ? null : 'Take the mop & bucket 🧽', use: () => {
    if (inv.carry === 'mop') return dropCarry();
    mop.visible = false; takeCarry('mop', camTool('mop')); say('🧽 Mop in hand – find the spills (look for the yellow signs)');
  } });

  // ---- ride-on floor scrubber ----
  const sc = new THREE.Group();
  box(0.75, 0.6, 1.1, M(0xffc20e), 0, 0.42, 0, sc); box(0.77, 0.12, 1.12, M(0x333333), 0, 0.1, 0, sc);
  box(0.4, 0.1, 0.35, M(0x222222), 0, 0.78, 0.25, sc); box(0.4, 0.35, 0.06, M(0x222222), 0, 0.95, 0.42, sc);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 14), M(0x222222)); sw.position.set(0, 1.05, -0.3); sw.rotation.x = -1.0; sc.add(sw);
  const brush = cyl(0.3, 0.3, 0.06, M(0x1565c0), 14, sc); brush.position.set(0, 0.05, -0.4); sc.userData.brush = brush;
  sc.position.set(12.0, 0, -3.2); scene.add(sc); world.scrubber = sc;
  addI({ posFn: () => sc.position, r: 1.6, label: () => inv.carry === 'scrubber' ? null : inv.carry ? null : 'Ride the floor scrubber 🧽', use: () => { takeCarry('scrubber', sc); task('scrub'); say('🧽 Vroom! Drive over spills to clean them (you move faster too)'); } });

  // ---- spills ----
  world.spills = []; X.spillT = 8;
  // ---- freezer temperature panels ----
  const tempPanel = (x, y, z, ry, label) => {
    const t = { val: -18 - Math.floor(Math.random() * 4), canvas: null };
    const tex = canvasTex(160, 72, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#4cff6a'; g.font = 'bold 44px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.val + '°C', w / 2, h / 2 + 2); });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.135), new THREE.MeshBasicMaterial({ map: tex })); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m);
    addI({ pos: V(x + Math.sin(ry) * 0.7, y, z + Math.cos(ry) * 0.7), r: 1.5, label: () => `Check ${label} temperature 🌡`, use: () => {
      t.val = -17 - Math.floor(Math.random() * 6); const g = tex.image.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 160, 72); g.fillStyle = '#4cff6a'; g.font = 'bold 44px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.val + '°C', 80, 38); tex.needsUpdate = true;
      tone(1200, 0.05, 'square', 0.05); say(`🌡 ${label}: ${t.val}°C – all good, logged ✔ (must be -18°C or colder)`.replace('all good', t.val > -18 ? 'a bit warm!' : 'all good')); task('temp');
    } });
  };
  for (const z of [-11, -17.5, -24]) tempPanel(13.03, 2.12, z, -Math.PI / 2, 'freezer');
  tempPanel(10.4, 0.6, -8.99, 0, 'chest freezer');

  // ---- Christmas lights: garlands across the store ----
  const pts = [];
  for (const z of [-3.5, -9, -15, -21, -27]) for (let x = -13.5; x <= 13.5; x += vol) pts.push([x, 3.75 - 0.35 * Math.cos((x / 13.5) * Math.PI / 2) ** 0 * (1 - Math.pow(((x % 4.5) + 4.5) % 4.5 / 2.25 - 1, 2)), z]);
  const XC = [0xff1744, 0x00e676, 0xffea00, 0x2979ff, 0xff9100, 0xffffff];
  const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), pts.length);
  pts.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); lm.setMatrixAt(i, mtx); lm.setColorAt(i, tmpC.setHex(XC[i % XC.length])); });
  lm.userData.n = pts.length; scene.add(lm);
  const xs = new THREE.Group(); xs.add(lm); scene.add(xs); world.xmas = xs; world.xmasM = lm; X.twinkle = 0;
  const swb = box(0.14, 0.2, 0.04, M(0xffffff), 13.9, 1.4, 1.0, scene); swb.rotation.y = -Math.PI / 2;
  const swl = textPanel(0.3, 0.08, '🎄 XMAS LIGHTS', { bg: '#0d6b3a' }, 256); swl.position.set(13.88, 1.62, 1.0); swl.rotation.y = -Math.PI / 2; scene.add(swl);
  addI({ pos: V(13.2, 1.4, 1.0), r: 1.3, label: () => X.xmasLights ? 'Switch Christmas lights off 🎄' : 'Switch Christmas lights on 🎄', use: () => setXmas(!X.xmasLights) });

  // ---- door manual override panel (inside, by the entrance) ----
  const dp = textPanel(0.3, 0.4, 'DOORS', { bg: '#37474f', sub: 'AUTO/OPEN/LOCK', px: 0.5 }, 256); dp.position.set(-10.6, 1.4, 4.93); dp.rotation.y = Math.PI; scene.add(dp);
  addI({ pos: V(-10.6, 1.4, 4.2), r: 1.4, label: () => `Door override: ${X.doorMode.toUpperCase()} → ${{ auto: 'OPEN', open: 'LOCKED', locked: 'AUTO' }[X.doorMode]}`, use: cycleDoors });

  // ---- store radio (on the customer service desk) ----
  const rad = new THREE.Group(); box(0.3, 0.16, 0.1, M(0xb71c1c), 0, 0, 0, rad); const spk = cyl(0.05, 0.05, 0.01, M(0x222222), 12, rad); spk.rotation.x = Math.PI / 2; spk.position.set(-0.07, 0, -0.055);
  rad.position.set(CX + 0.35, 1.13, CZ + 0.15); scene.add(rad); world.radio = rad;
  addI({ pos: V(CX + 0.35, 1, CZ - 0.5), r: 1.2, label: () => X.music ? 'Turn the store radio off 📻' : 'Turn the store radio on 📻', use: () => setMusic(!X.music) });

  // ---- cardboard boxes in the warehouse ----
  const cbT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#b58a55'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9a26f'; g.fillRect(0, h * 0.42, w, h * 0.16); g.fillStyle = '#5d4037'; g.font = 'bold 22px sans-serif'; g.fillText('THIS WAY UP ↑', 6, 26); });
  const cbM = new THREE.MeshLambertMaterial({ map: cbT });
  for (const [x, z] of [[-3, -37.6], [-3, -38.4], [-2.2, -38]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.45), cbM); b.position.set(x, 0.2, z); b.castShadow = !LOW; b.userData.rot = 0; scene.add(b);
    addI({ posFn: () => b.position, r: 1.3, label: () => inv.carry ? null : 'Lift the cardboard box 📦', use: () => {
      scene.remove(b); camera.add(b); b.position.set(0, -0.45, -0.85); b.rotation.set(0, b.userData.rot, 0); takeCarry('box', b); say('📦 Lifted! Use ✋ to rotate it, ⬇️ to put it down');
    } });
  }
  addI({ posFn: () => player.pos, r: 1, prio: 3, label: () => inv.carry === 'box' ? 'Rotate the box 🔄' : null, use: () => {
    const b = inv.carryObj; const r0 = b.userData.rot; b.userData.rot += Math.PI / 2; tween(0.25, k => b.rotation.y = lerp(r0, b.userData.rot, k)); tone(300, 0.05, 'sine', 0.06);
  } });

  // ---- car park barrier + arriving car ----
  const BX = 26.0, BZ = 38;
  box(0.3, 1.1, 0.3, M(0xffc20e), BX, 0.55, BZ, scene); addCol(BX, BZ, 0.35, 0.35);
  const armT = canvasTex(256, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#d50000' : '#ffffff'; g.fillRect(i * 32, 0, 32, h); } });
  const arm = new THREE.Group(); const armM = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 0.08), new THREE.MeshLambertMaterial({ map: armT })); armM.position.x = 2.1; arm.add(armM);
  arm.position.set(BX + 0.15, 1.0, BZ); scene.add(arm); world.barrier = { arm, open: 0, want: false, closeT: 0 };
  const btn = new THREE.Group(); box(0.12, 1.1, 0.12, M(0x555555), 0, 0.55, 0, btn); box(0.2, 0.2, 0.1, M(0x37474f), 0, 1.15, 0, btn); box(0.08, 0.08, 0.03, B(0x00e676), 0, 1.15, -0.06, btn);
  btn.position.set(BX - 1.0, 0, BZ - 0.8); scene.add(btn);
  addI({ pos: V(BX - 1.0, 1, BZ - 0.8), r: 1.6, label: () => world.barrier.want ? 'Lower the car park barrier' : 'Raise the car park barrier 🚧', use: () => { world.barrier.want = !world.barrier.want; world.barrier.closeT = 12; tone(800, 0.1, 'square', 0.06); say(world.barrier.want ? '🚧 Barrier going up – cars can come in' : '🚧 Barrier lowered'); } });
  const car = buildCar(pick([0x1565c0, 0xc62828, 0x2e7d32, 0xeeeeee, 0x37474f])); car.position.set(BX + 2, 0, 80); car.rotation.y = Math.PI; scene.add(car);
  world.arrive = { car, st: 'in', wait: 0, honkT: 0 };

  // ---- stray trolleys in the car park ----
  for (const t of world.trolleys) if (Math.hypot(t.position.x + 17.5, t.position.z - 10) < 4) t.userData.returned = true;
  for (const [x, z, r] of LOW ? [[-8, 19.5, 0.5], [10, 20.5, 2]] : [[-8, 19.5, 0.5], [10, 20.5, 2], [20, 19.0, -1], [-22, 21.0, 2.6]]) {
    const t = buildTrolley(); t.position.set(x, 0, z); t.rotation.y = r; scene.add(t); world.trolleys.push(t);
    addI({ posFn: () => t.position, r: 1.4, label: () => inv.carry ? null : 'Collect this stray trolley 🛒', use: () => takeCarry('trolley', t) });
  }
}

function answerPhone() {
  if (!X.ringing) { tone(425, 0.6, 'sine', 0.05); say('☎️ Just the dial tone…'); return; }
  X.ringing = false; X.ringT = rand(60, 110);
  if (world.handset) world.handset.position.y = 0.12;
  setTimeout(() => world.handset && (world.handset.position.y = 0.05), 4000);
  say('☎️ ' + pick(['Manager: “Hi, it\'s Sandra. Is Till 3 keeping the queue down? Great work!”', 'Customer: “Do you have any of the Specialbuy air fryers left?” – “Yes, aisle 5!”', 'Head office: “Reminder – price changes go live tomorrow.”', 'Delivery driver: “Running 10 minutes late, sorry!”', 'Customer: “What time do you close?” – “10pm tonight!”']), 4500);
  task('phone'); sfx.coin();
}
function spawnSpill() {
  if (!world.spills || world.spills.filter(s => !s.done).length >= 3) return;
  const lanes = [-6, -2.2, 2, 6, 9.0];
  const x = pick(lanes) + rand(-0.4, 0.4), z = rand(-24, -7);
  const g = new THREE.Group();
  const puddle = new THREE.Mesh(new THREE.CircleGeometry(0.5, 16), new THREE.MeshBasicMaterial({ color: pick([0xbfe3ff, 0xfff1a8, 0xffd0d8]), transparent: true, opacity: 0.75, depthWrite: false }));
  puddle.rotation.x = -Math.PI / 2; puddle.position.y = 0.006; g.add(puddle);
  const sign = new THREE.Group(); const sm = M(0xffd600);
  const a = box(0.32, 0.6, 0.02, sm, 0, 0.3, 0.1, sign); a.rotation.x = 0.25; const b2 = box(0.32, 0.6, 0.02, sm, 0, 0.3, -0.1, sign); b2.rotation.x = -0.25;
  const wl = textPanel(0.26, 0.12, 'WET FLOOR', { bg: '#ffd600', fg: '#111' }, 256); wl.position.set(0, 0.42, 0.18); wl.rotation.x = 0.25; sign.add(wl);
  sign.position.set(0.55, 0, 0.3); g.add(sign);
  g.position.set(x, 0, z); scene.add(g);
  const sp = { g, puddle, done: false };
  world.spills.push(sp);
  addI({ pos: V(x, 0.5, z), r: 1.6, prio: 1, label: () => sp.done ? null : inv.carry === 'mop' ? 'Mop up the spill 🧽' : inv.carry === 'scrubber' ? null : 'Spill! Get the mop from by Customer Service 🧽', use: () => {
    if (inv.carry !== 'mop') return say('🧽 You need the mop (front right, next to Customer Service) or the floor scrubber');
    cleanSpill(sp);
  } });
  if (S.mode === 'walk') say('🫗 Uh-oh, a spill in the aisles! Grab the mop 🧽');
}
function cleanSpill(sp) {
  if (sp.done) return; sp.done = true; noise(0.6, 0.06);
  tween(0.8, k => { sp.puddle.material.opacity = 0.75 * (1 - k); sp.g.scale.setScalar(1 - k * 0.3); }, () => scene.remove(sp.g));
  task('spill'); say('✨ Spill cleaned up!');
}

function updateExtras(dt) {
  if (!X.ready) return;
  const t = now() / 1000;
  // till help light
  if (world.tillLight) world.tillLight.material.color.setHex(X.bell ? (Math.floor(t * 4) % 2 ? 0xffb300 : 0x553300) : X.estop ? 0xd50000 : 0x553300);
  // disco scanner upgrade
  if (X.owned.disco && X.equip.disco !== false) scanLines.material.color.setHSL((t * 0.5) % 1, 1, 0.6); else scanLines.material.color.setHex(0xffffff);
  // Christmas light twinkle
  if (world.xmas && X.xmasLights) {
    X.twinkle -= dt;
    if (X.twinkle <= 0) { X.twinkle = LOW ? 1.2 : 0.4; const m = world.xmasM, n = m.userData.n; const XC = [0xff1744, 0x00e676, 0xffea00, 0x2979ff, 0xff9100, 0xffffff, 0x333333]; for (let i = 0; i < n; i += 1 + Math.floor(Math.random() * 3)) m.setColorAt(i, tmpC.setHex(pick(XC))); m.instanceColor.needsUpdate = true; }
  }
  // phone
  if (world.phone) {
    if (!X.ringing) { X.ringT -= dt; if (X.ringT <= 0) { X.ringing = true; X.ringFor = 0; X.ringBeep = 0; if (S.mode === 'walk') say('☎️ The phone is ringing at Customer Service!'); } }
    else {
      X.ringFor += dt; X.ringBeep -= dt;
      if (X.ringBeep <= 0) { X.ringBeep = 2.4; const d = S.mode === 'walk' ? Math.hypot(player.pos.x - 9.7, player.pos.z - 3.1) : 11; const v = clamp(0.1 - d * 0.004, 0.015, 0.1); tone(1300, 0.35, 'sine', v); tone(1100, 0.35, 'sine', v, 0.4); }
      world.phone.rotation.z = Math.sin(t * 40) * 0.04;
      if (X.ringFor > 25) { X.ringing = false; X.ringT = rand(50, 90); world.phone.rotation.z = 0; if (S.mode === 'walk') say('☎️ Missed call…'); }
    }
  }
  // spills
  if (world.spills) { X.spillT -= dt; if (X.spillT <= 0) { X.spillT = rand(40, 75); spawnSpill(); } }
  // barrier + arriving car
  const br = world.barrier;
  if (br) {
    if (br.want) { br.closeT -= dt; if (br.closeT <= 0 && world.arrive.st !== 'pass') br.want = false; }
    br.open = clamp(br.open + (br.want ? dt : -dt) * 1.2, 0, 1); br.arm.rotation.z = br.open * 1.45;
    const a = world.arrive, c = a.car, sp = 6 * dt;
    if (a.st === 'in') { c.position.z -= sp; if (c.position.z <= 40.6) { a.st = 'wait'; a.honkT = 4; } }
    else if (a.st === 'wait') {
      if (br.open > 0.9) a.st = 'pass';
      else { a.honkT -= dt; if (a.honkT <= 0) { a.honkT = 6; if (S.mode === 'walk' && Math.hypot(player.pos.x - 26, player.pos.z - 38) < 30) { tone(380, 0.3, 'square', 0.05); tone(470, 0.3, 'square', 0.05); say('🚗 Beep beep! A car is waiting at the barrier'); } } }
    } else if (a.st === 'pass') { c.position.z -= sp; if (c.position.z <= 19.3) { a.st = 'turn'; c.rotation.y = -Math.PI / 2; } }
    else if (a.st === 'turn') { c.position.x -= sp; if (c.position.x < -45) { a.st = 'gone'; a.wait = rand(15, 30); } }
    else if (a.st === 'gone') { a.wait -= dt; if (a.wait <= 0) { c.position.set(28, 0, 80); c.rotation.y = Math.PI; a.st = 'in'; } }
  }
  if (S.mode !== 'walk') return;
  // scrubber riding
  if (inv.carry === 'scrubber') {
    const sc = inv.carryObj; sc.position.set(player.pos.x - Math.sin(player.yaw) * 0.35, 0, player.pos.z - Math.cos(player.yaw) * 0.35); sc.rotation.y = player.yaw + Math.PI;
    sc.userData.brush.rotation.y += dt * 20;
    X.humT = (X.humT || 0) - dt; if (X.humT <= 0) { X.humT = 0.5; tone(90, 0.5, 'sawtooth', 0.015); }
    for (const s of world.spills) if (!s.done && Math.hypot(s.g.position.x - sc.position.x, s.g.position.z - sc.position.z) < 1.0) cleanSpill(s);
  }
}
buildExtras();
applyUpgrades();
$('#sCoins').textContent = X.coins;
X.ready = true;
window.__game.X = X; window.__game.task = task; window.__game.spawnSpill = spawnSpill; window.__game.openTools = openTools;
