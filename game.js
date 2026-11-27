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
Object.assign(X, { kbBuf: '', kbMsg: '', kbMsgT: 0, keyIn: false, ready: false, signedOn: false, qty: 1, beltOn: true, estop: false, doorMode: 'auto', music: false, xmasLights: true, ringing: false, lost: null });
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
const CEIL = 5.4;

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
  // Specialbuys themes (rotate weekly in the middle aisle)
  ['special', 'Workzone', 'Socket Set 40pc', 'Specialbuy', 1299, 'box', 0xc62828, '#c62828', [0.3, 0.07, 0.2], { top: 1, theme: 'tools' }],
  ['special', 'Workzone', 'Tool Box', '19 inch', 1999, 'bigbox', 0x212121, '#ffc20e', [0.4, 0.2, 0.2], { theme: 'tools', fg: '#111' }],
  ['special', 'Workzone', 'Spirit Level', '60cm', 499, 'long', 0xffc20e, null, [0.03, 0.6], { theme: 'tools' }],
  ['special', 'Ferrex', 'Mitre Saw', '1500W', 5999, 'bigbox', 0x1565c0, '#1565c0', [0.42, 0.3, 0.34], { theme: 'tools' }],
  ['special', 'Gardenline', 'Bird Feeder Station', 'each', 599, 'bigbox', 0x6d4c41, '#2e7d32', [0.2, 0.36, 0.2], { theme: 'garden' }],
  ['special', 'Gardenline', 'Hose Reel 20m', 'each', 1499, 'bigbox', 0x2e7d32, '#2e7d32', [0.34, 0.32, 0.2], { theme: 'garden' }],
  ['special', 'Gardenline', 'Solar Stake Lights', '4 pack', 799, 'box', 0x263238, '#ffd54a', [0.26, 0.08, 0.18], { top: 1, theme: 'garden', fg: '#111' }],
  ['special', 'Ferrex', 'Pressure Washer', '1800W', 6999, 'bigbox', 0x2e7d32, '#c8102e', [0.36, 0.42, 0.3], { theme: 'garden' }],
  ['special', 'Ambiano', 'Stand Mixer', '5L', 7999, 'bigbox', 0xc62828, '#c62828', [0.36, 0.36, 0.26], { theme: 'kitchen' }],
  ['special', 'Ambiano', 'Milk Frother', 'each', 1299, 'box', 0x111111, '#0b1f5c', [0.16, 0.22, 0.16], { theme: 'kitchen' }],
  ['special', 'Ambiano', 'Toastie Maker', '2 slice', 1499, 'bigbox', 0xeceff1, '#ff7a00', [0.28, 0.12, 0.26], { top: 1, theme: 'kitchen' }],
  ['special', 'Crofton', 'Knife Block Set', '6pc', 1999, 'bigbox', 0x3e2723, '#3e2723', [0.18, 0.34, 0.16], { theme: 'kitchen' }],
  ['special', 'Snuggles', 'Highland Cow Plush', 'large', 799, 'ball', 0x8d5a2b, null, [0.14, 1], { theme: 'toys' }],
  ['special', 'Crane', 'Dartboard Set', 'bristle', 1499, 'bigbox', 0x111111, '#c8102e', [0.42, 0.42, 0.06], { theme: 'toys' }],
  ['special', 'Little Town', 'Science Kit', '8+', 999, 'bigbox', 0x1e88e5, '#1e88e5', [0.34, 0.24, 0.1], { theme: 'toys' }],
  ['special', 'Little Town', 'Baby Doll', 'with bottle', 999, 'bigbox', 0xf8bbd0, '#ec407a', [0.2, 0.34, 0.1], { theme: 'toys' }],
  ['special', 'Little Town', 'Race Track Set', '5m', 1999, 'bigbox', 0xff7a00, '#ff7a00', [0.44, 0.3, 0.1], { theme: 'toys' }],
  ['special', 'Avenue', 'Cosy Knitted Jumper', 'M', 1299, 'box', 0x0d6b3a, '#c8102e', [0.32, 0.06, 0.26], { top: 1, theme: 'winter' }],
  ['special', 'Avenue', 'Knitted Scarf', 'one size', 499, 'long', 0xc8102e, null, [0.04, 0.45], { stripes: 1, theme: 'winter' }],
  ['special', 'Avenue', 'Thermal Socks', '3 pack', 399, 'box', 0x5d4037, '#5d4037', [0.18, 0.04, 0.12], { top: 1, theme: 'winter' }],
  ['special', 'Kirkton House', 'Heated Throw', 'double', 2999, 'bigbox', 0x7e57c2, '#7e57c2', [0.4, 0.14, 0.32], { top: 1, theme: 'winter' }],
  // Super 6 (In store 3 - 18 Dec)
  ['fruit', "Nature's Pick", 'British Apples', '6 pack', 69, 'net', 0xc81d25, null, [0.038, 6], { super6: 139 }],
  ['fruit', "Nature's Pick", 'Conference Pears', '610g', 99, 'net', 0x9ccc65, null, [0.04, 4], { super6: 149 }],
  ['fruit', "Nature's Pick", 'Ginger', '125g', 59, 'punnet', 0xc8a165, null, [0.1, 0.05, 0.08], { super6: 99 }],
  ['fruit', "Nature's Pick", 'Large Brown Onions', '3 pack', 59, 'net', 0xa0622d, null, [0.045, 3], { super6: 99 }],
  ['fruit', "Nature's Pick", 'White Garlic', '4 pack', 59, 'net', 0xf5f5f0, null, [0.03, 4], { super6: 87 }],
  ['fruit', "Nature's Pick", 'Sweet Potatoes', '1kg', 89, 'sack', 0xd2691e, '#ff7a00', [0.18, 0.2, 0.1], { super6: 119 }],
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
  const st = new THREE.Group();
  box(0.38, 0.6, 0.22, shirtMat, 0, 1.1, 0, st);
  const A1 = box(0.09, 0.55, 0.11, shirtMat, -0.24, 1.38, 0, g), A2 = box(0.09, 0.55, 0.11, shirtMat, 0.24, 1.38, 0, g);
  A1.geometry.translate(0, -0.27, 0); A2.geometry = A1.geometry;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, LOW ? 10 : 16, LOW ? 8 : 12), M(pick(SKINS))); head.position.y = 1.55; st.add(head);
  const hr = Math.random();
  if (hr < 0.25) {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 12), M(0xd50000)); hat.position.y = 1.72; hat.rotation.z = 0.25; st.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0xffffff)); pom.position.set(-0.05, 1.82, 0); st.add(pom);
    const rim = cyl(0.125, 0.125, 0.04, M(0xffffff), 14, st); rim.position.y = 1.63;
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.128, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(hr < 0.85 ? pick(HAIR) : pick([0x1565c0, 0x2e7d32, 0xf9a825]))); hair.position.y = 1.57; st.add(hair);
  }
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 6), M(0x111111)); e.position.set(sx * 0.045, 1.57, 0.11); st.add(e); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 4, 10, Math.PI), M(0x7a2b2b)); smile.position.set(0, 1.51, 0.112); smile.rotation.z = Math.PI; st.add(smile);
  const mg = mergeGroup(st); while (mg.children.length) g.add(mg.children[0]);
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
  started: false, paused: false, open: false, mode: 'till',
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
  if (X.bagsReady) packBagAt(it);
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
  if (!tillSignedOn()) { sfx.buzz(); say(tillBlockMsg()); returnToBelt(it); return; }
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
  if (ALCO.test(name) && !c.ageOk) { c.ageOk = true; X.ageLock = true; setTimeout(() => { say('🔞 Challenge 25! Tap 🔑 staff key → Approve age check', 3500); speak('Approval needed.'); }, 300); }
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
  if (X.ready2) { setScale(kg); setTimeout(() => setScale(0), 4000); }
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
  else { say(pick(CASH_LINES)); if (typeof openDrawer === 'function' && X.ready2) openDrawer(); setTimeout(() => openCash(c), 600); }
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
  S.packSlots = 0; if (X.bagsReady) handBagsTo(c);
  c.path = [new THREE.Vector3(-1.2, 0, -0.2), new THREE.Vector3(-1.8, 0, 2.2), new THREE.Vector3(-8.8, 0, 3.6), new THREE.Vector3(-8.8, 0, 9), new THREE.Vector3(-14, 0, 14)];
  S.customers.shift();
  S.leaving.push(c);
  setTimeout(() => { drawTerm('idle'); drawScreen(); }, 1200);
  drawScreen(); updateHUD();
}

// ---------- screens ----------
function drawScreen() {
  if (X.ready2) return drawTillUI();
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
  if (X.kbBuf || X.qty > 1 || (X.kbMsg && now() - X.kbMsgT < 6000) || X.keyIn) {
    g.fillStyle = '#111'; g.fillRect(0, H - 118 * u, W, 46 * u); g.fillStyle = '#5dff9a'; g.textAlign = 'left'; g.font = `bold ${26 * u}px monospace`;
    const t = (X.keyIn ? '🔑 ' : '') + (X.kbBuf ? '> ' + X.kbBuf : (X.kbMsg && now() - X.kbMsgT < 6000 ? X.kbMsg : '>')) + (X.qty > 1 ? `   QTY ${X.qty}×` : '');
    fitText(g, t, W - 24 * u, 26 * u, 'bold'); g.font = g.font.replace(/Arial/, 'monospace'); g.fillText(t, 12 * u, H - 95 * u);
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
const STORE = { x0: -38, x1: 38, z0: -42, z1: 5 };
const SHOP_Z0 = -30; // partition between shop floor and back-of-house
const DOCK = { x: -8, w: 3.2, h: 3.4 };
const world = { trolleys: [] };
const aisleInst = {};
const DOOR = { x: -8.8, z: 5, w: 2.4 };
const DOOR2 = { x: -2.4, z: 5, w: 2.4 };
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
  if (!LOW) { const back = mesh.clone(); back.rotation.y = ry + Math.PI; back.position.copy(mesh.position); scene.add(back); }
  const w = mesh.geometry.parameters.width, h = mesh.geometry.parameters.height;
  for (const s of [-1, 1]) { const wire = box(0.008, top - y - h / 2, 0.008, M(0x555555), 0, 0, 0, scene); wire.castShadow = false; wire.position.set(x + Math.cos(ry) * s * w * 0.4, (top + y + h / 2) / 2, z - Math.sin(ry) * s * w * 0.4); }
}

function buildWorld() {
  const n0 = scene.children.length;
  // ---- floors ----
  const terr = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e6dccb'; g.fillRect(0, 0, w, h);
    const cols = ['#b8a990', '#9c8f7a', '#d4c7b0', '#7d7466', '#f3ede2', '#a7a39c'];
    for (let i = 0; i < 1400; i++) { g.fillStyle = pick(cols); g.fillRect(Math.random() * w, Math.random() * h, rand(1, 3.5), rand(1, 3.5)); }
    g.strokeStyle = 'rgba(120,110,95,0.25)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
  terr.wrapS = terr.wrapT = THREE.RepeatWrapping; terr.repeat.set(38, 24);
  const floorMat = new THREE.MeshLambertMaterial({ map: terr }); if (!LOW) { floorMat.bumpMap = terr; floorMat.bumpScale = 0.6; }
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(76, 47), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.002, -18.5);
  const conc = new THREE.Mesh(new THREE.PlaneGeometry(28, 12), M(0xa9adb1)); conc.rotation.x = -Math.PI / 2; conc.position.set(0, 0.005, -36); conc.receiveShadow = !LOW; scene.add(conc); floor.receiveShadow = !LOW; scene.add(floor);
  const tarmacT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#4b4e53'; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { g.fillStyle = pick(['#3e4146', '#575a60', '#45484d']); g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
  tarmacT.wrapS = tarmacT.wrapT = THREE.RepeatWrapping; tarmacT.repeat.set(40, 40);
  const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshLambertMaterial({ map: tarmacT }));
  tarmac.rotation.x = -Math.PI / 2; tarmac.position.set(0, -0.01, 10); scene.add(tarmac); world.tarmac = tarmac;
  const pave = box(84, 0.12, 5.6, M(0xbfc2c4), 0, 0.0, 7.8, scene); pave.receiveShadow = !LOW;

  // ---- ceiling: white tiles + long strip lights ----
  const tileT = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f7f8f9'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d5d9dd'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.04)'; for (let i = 0; i < 80; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 2); });
  tileT.wrapS = tileT.wrapT = THREE.RepeatWrapping; tileT.repeat.set(63, 39);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(76, 47), new THREE.MeshBasicMaterial({ map: tileT, color: 0xe8eaec }));
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CEIL, -18.5); world.ceil = ceil; scene.add(ceil);
  const lightsArr = [];
  for (let x = -36; x <= 36.1; x += LOW ? 6 : 3) for (let z = -39.5; z < 3; z += 6.5) { if (Math.abs(x) < 14 && z < -30) continue; lightsArr.push([x, z]); }
  for (const x of [-10, -5, 0, 7, 11]) for (const z of [-33, -39]) lightsArr.push([x, z]);
  const strip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.06, 5.6), B(0xffffff), lightsArr.length);
  const housing = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.08, 5.8), M(0xc9ced3), lightsArr.length);
  lightsArr.forEach(([x, z], i) => { mtx.makeTranslation(x, CEIL - 0.01, z); housing.setMatrixAt(i, mtx); }); housing.userData.housing = true; scene.add(housing); world.strip = strip;
  lightsArr.forEach(([x, z], i) => { mtx.makeTranslation(x, CEIL - 0.03, z); strip.setMatrixAt(i, mtx); });
  scene.add(strip);

  // ---- building shell (walls inside light, outside light-grey cladding) ----
  const clad = canvasTex(256, 256, (g, w, h) => { g.fillStyle = '#d3d6d9'; g.fillRect(0, 0, w, h); g.fillStyle = '#c2c6ca'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h); });
  clad.wrapS = clad.wrapT = THREE.RepeatWrapping; clad.repeat.set(8, 1);
  const wallM = new THREE.MeshLambertMaterial({ map: clad });
  const WH = CEIL + 0.5, T = 0.3;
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
  world.glassM = glassM; const gl = box(gx1 - gx0, 3.0, 0.05, glassM, (gx0 + gx1) / 2, 1.5, STORE.z1, scene); gl.castShadow = false; addCol((gx0 + gx1) / 2, STORE.z1, gx1 - gx0, 0.2);
  for (let x = gx0; x <= gx1; x += 1.3) box(0.08, 3.0, 0.1, M(0x2f3338), x, 1.5, STORE.z1, scene);
  box(gx1 - gx0, WH - 3.0, T, wallM, (gx0 + gx1) / 2, 3.0 + (WH - 3.0) / 2, STORE.z1, scene);
  const dx1 = DOOR.x + DOOR.w / 2 + 0.15;
  box(dx1 - (gx1), WH - 2.6, T, wallM, (gx1 + dx1) / 2, 2.6 + (WH - 2.6) / 2, STORE.z1, scene);   // over the door
  box(0.15, 2.6, 0.25, M(0x2f3338), gx1 + 0.07, 1.3, STORE.z1, scene); box(0.15, 2.6, 0.25, M(0x2f3338), dx1 - 0.07, 1.3, STORE.z1, scene);
  // second glazed section + second sliding door set (photo: two door sets, logo panel on the glass between)
  const d2a = DOOR2.x - DOOR2.w / 2 - 0.15, d2b = DOOR2.x + DOOR2.w / 2 + 0.15;
  const gl2 = box(d2a - dx1, 3.0, 0.05, glassM, (dx1 + d2a) / 2, 1.5, STORE.z1, scene); gl2.castShadow = false; addCol((dx1 + d2a) / 2, STORE.z1, d2a - dx1, 0.2);
  box(d2a - dx1, WH - 3.0, T, wallM, (dx1 + d2a) / 2, 3.0 + (WH - 3.0) / 2, STORE.z1, scene);
  box(d2b - d2a, WH - 2.6, T, wallM, DOOR2.x, 2.6 + (WH - 2.6) / 2, STORE.z1, scene);
  box(0.15, 2.6, 0.25, M(0x2f3338), d2a + 0.07, 1.3, STORE.z1, scene); box(0.15, 2.6, 0.25, M(0x2f3338), d2b - 0.07, 1.3, STORE.z1, scene);
  wall((d2b + STORE.x1 + T) / 2, STORE.z1, STORE.x1 + T - d2b, T);
  // sliding doors
  const doorM = new THREE.MeshLambertMaterial({ color: 0xa9d2e6, transparent: true, opacity: 0.4, depthWrite: false });
  for (const s of ['L', 'R']) {
    const d = new THREE.Group();
    const pane = new THREE.Mesh(new THREE.BoxGeometry(DOOR.w / 2, 2.5, 0.04), doorM); pane.position.y = 1.25; d.add(pane);
    box(DOOR.w / 2, 0.08, 0.06, M(0x2f3338), 0, 2.5, 0, d); box(0.06, 2.5, 0.06, M(0x2f3338), s === 'L' ? -DOOR.w / 4 : DOOR.w / 4, 1.25, 0, d);
    d.position.set(DOOR.x + (s === 'L' ? -1 : 1) * DOOR.w / 4, 0, STORE.z1); scene.add(d); doors[s] = d;
  }
  for (const s of ['L', 'R']) { const d = doors[s].clone(); d.position.x = DOOR2.x + (s === 'L' ? -1 : 1) * DOOR2.w / 4; scene.add(d); doors[s + '2'] = d; }
  // roof
  world.roof = box(STORE.x1 - STORE.x0 + 0.8, 0.4, 47.8, M(0x5a5f66), 0, WH + 0.0, -18.5, scene);
  // wavy dark grey roof edge along the front
  const sh = new THREE.Shape(); const X0 = STORE.x0 - 0.6, X1 = STORE.x1 + 0.6;
  sh.moveTo(X0, 0);
  for (let x = X0; x <= X1 + 0.01; x += 0.5) sh.lineTo(x, 1.2 + Math.sin((x + 3) * 0.32) * 0.45);
  sh.lineTo(X1, 0); sh.lineTo(X0, 0);
  const wave = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }), M(0x3b4047));
  wave.position.set(0, WH - 0.4, STORE.z1 - 0.1); scene.add(wave);
  const wave2 = wave.clone(); wave2.rotation.y = Math.PI / 2; wave2.position.set(STORE.x1 + 0.2, WH - 0.4, -18.5); wave2.scale.x = 47.8 / (X1 - X0); scene.add(wave2);
  const wave3 = wave2.clone(); wave3.position.x = STORE.x0 - 0.8; scene.add(wave3);
  // square logo panel (recreated with shapes)
  const logoT = canvasTex(256, 256, (g, w, h) => drawAldiLogo(g, 0, 0, w));
  const logo = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: logoT }));
  logo.position.set(6, 4.95, STORE.z1 + 0.75); logo.scale.setScalar(0.5); scene.add(logo);
  const logoSide = logo.clone(); logoSide.scale.setScalar(1); logoSide.position.set(STORE.x0 - T / 2 - 0.03, 3.6, 1); logoSide.rotation.y = -Math.PI / 2; scene.add(logoSide);
  // high windows on the left wall (inside)
  const winM = B(0xd6ecff);
  for (let z = -39; z < -2; z += 3) { const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.7), winM); w.position.set(STORE.x0 + 0.01, CEIL - 0.65, z); w.rotation.y = Math.PI / 2; scene.add(w); }

  buildTills();
  buildAisles();
  buildWings();
  buildFruitVeg();
  buildFrozen();
  buildHangingSigns();
  buildOutside();
  // merge the static plain-coloured shell / shelving / sign wires into one draw call
  world.roof.userData.dyn = true;
  const sg = new THREE.Group();
  for (const o of scene.children.slice(n0)) if (o.isMesh && !o.isInstancedMesh && !o.userData.dyn && !Array.isArray(o.material) && o.material.isMeshLambertMaterial && !o.material.map && !o.material.transparent) sg.add(o);
  scene.add(mergeGroup(sg));
  buildBackOfHouse();
}

function buildTills() {
  // our till (desk, belt, packing) colliders
  addCol(BELT.x, (BELT.zStart + BELT.zEnd) / 2, 0.66, BELT.zEnd - BELT.zStart);
  addCol(0.05, -0.58, 1.75, 0.95); addCol(0.62, -2.05, 0.66, 2.6);
  const others = [[-5.2, 1, true], [-2.85, 2, false], [2.45, 4, true], [4.8, 5, false], [7.15, 6, true], [9.5, 7, false], [11.85, 8, true], [14.2, 9, true], [16.55, 10, false]];
  const tg = new THREE.Group();
  for (const [x, n, open] of others) {
    if (!LOW || Math.abs(x) < 3) {
      box(0.62, 0.78, 3.3, M(0x3a3e45), x - 0.46, 0.39, -2.65, tg);
      box(0.5, 0.01, 3.25, M(0x15171a), x - 0.46, 0.785, -2.65, tg);
      box(1.5, 0.8, 0.85, M(0xb9bfc6), x, 0.4, -0.55, tg);
      box(0.6, 0.7, 2.4, M(0xb9bfc6), x + 0.55, 0.35, -2.1, tg);
    }
    addCol(x - 0.46, -2.65, 0.62, 3.3); addCol(x, -0.55, 1.5, 0.85); addCol(x + 0.55, -2.1, 0.6, 2.4);
    const sg = makeSign(n, open, V(x - 0.46, 2.25, -2.3)); sg.x = x;
  }
  scene.add(mergeGroup(tg));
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

// ---------- big-store wings: long aisles left & right, chillers, posters, pallets ----------
function packTextures() {
  if (aisleInst.packs) return aisleInst.packs;
  const mk = (kind) => canvasTex(64, 96, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.28)'; g.fillRect(0, 0, w, kind === 1 ? 18 : 12); g.fillRect(0, h - 8, w, 8);
    if (kind === 0) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(w / 2, h * 0.5, w * 0.36, h * 0.22, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(14, h * 0.45, w - 28, 5); g.fillRect(18, h * 0.53, w - 36, 3); }
    if (kind === 1) { g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(6, 26, w - 12, 34); g.fillStyle = 'rgba(0,0,0,0.6)'; g.font = 'bold 13px Arial'; g.fillText('BRAND', 9, 40); g.fillRect(9, 47, w - 18, 3); g.fillRect(9, 53, w - 30, 3); }
    if (kind === 2) { for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,0.75)' : 'rgba(0,0,0,0.12)'; g.fillRect(0, 18 + k * 13, w, 13); } g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(10, 72, w - 20, 4); }
    if (kind === 3) { g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.arc(w / 2, h * 0.45, 18, 0, 7); g.fill(); g.fillStyle = 'rgba(200,0,0,0.75)'; g.beginPath(); g.arc(w / 2, h * 0.45, 9, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(8, h * 0.72, w - 16, 4); }
  });
  aisleInst.packs = [0, 1, 2, 3].map(mk);
  return aisleInst.packs;
}
function stockRun(list, x0, Z0, Z1, side, levels, opts = {}) {
  // fills one shelf face with product boxes; list collects [x,y,z,w,h,d,c,variant]
  const pal = opts.pal || [0xe3203a, 0xff7a00, 0xffc20e, 0x2ab4ea, 0x18b85a, 0xffffff, 0x7b3fa0, 0x8b5a2b, 0x0b1f5c, 0xf06292, 0xd7ccc8, 0x00897b];
  for (const y of levels) {
    let z = Z0 + 0.05;
    while (z < Z1 - 0.3) {
      const w = LOW ? rand(0.4, 0.7) : rand(0.12, 0.3), hh = rand(0.15, 0.3), dd = rand(0.2, 0.3), c = pick(pal), v = randi(0, 3);
      const rep = LOW ? 1 : randi(2, 5);
      for (let k = 0; k < rep && z + w < Z1 - 0.05; k++, z += w + 0.008) list.push([x0 + side * (0.25 + dd / 2), y + hh / 2 + 0.03, z + w / 2, w, hh, dd, c, v]);
      z += LOW ? 0.05 : 0.015;
    }
  }
}
function flushStock(list) {
  const packs = packTextures();
  for (let v = 0; v < 4; v++) {
    const items = list.filter(b => b[7] === v); if (!items.length) continue;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ map: packs[v] }), items.length);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
    items.forEach(([x, y, z, w, h, d, c], i) => { mtx.compose(V(x, y, z), q, V(w, h, d)); m.setMatrixAt(i, mtx); m.setColorAt(i, tmpC.setHex(c)); });
    scene.add(m);
  }
}
function buildWings() {
  const levels = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54];
  const SEG = [[-40, -29.6], [-26.8, -8]];
  const frameM = M(0x7a8087), list = [], plates = [], strips = [], over = [];
  const W = [
    { x: -17.5, b: ['FREE FROM', 'Gluten free · Vegan'], n: 6, h: 'HOUSEHOLD', sub: 'Cleaning · Laundry', cats: ['house'] },
    { x: -21.5, b: ['BABY', 'Nappies · Wipes · Food'], n: 7, h: 'HEALTH & BEAUTY', sub: 'Toiletries · Baby', cats: ['house'] },
    { x: -25.5, b: ['PAPER', 'Kitchen roll · Toilet roll'], n: 8, h: 'PET', sub: 'Dog · Cat · Bird', cats: ['house', 'snacks'] },
    { x: -29.5, b: ['SOFT DRINKS', 'Cola · Squash · Juice'], n: 9, h: 'CRISPS & SNACKS', sub: 'Nuts · Popcorn', cats: ['snacks'] },
    { x: -33.5, b: ['CHOCOLATE', 'Bars · Boxes · Selection packs'], n: 10, h: 'BISCUITS', sub: 'Chocolate · Sweets', cats: ['snacks', 'xmas'] },
    { x: 17.5, b: ['BREAKFAST', 'Cereal · Porridge · Jam'], n: 11, h: 'TEA & COFFEE', sub: 'Hot drinks', cats: ['cupboard', 'drinks'] },
    { x: 21.5, b: ['WORLD FOODS', 'Indian · Chinese · Mexican'], n: 12, h: 'BAKING', sub: 'Flour · Sugar · Spreads', cats: ['cupboard', 'bakery'] },
    { x: 25.5, b: ['WINE', 'Red · White · Rosé · Fizz'], n: 13, h: 'BEER & SPIRITS', sub: 'Lager · Gin · Cider', cats: ['drinks'] },
    { x: 29.5, b: ['TOYS & GIFTS', 'Specialbuys'], n: 14, h: 'CHRISTMAS', sub: 'Gifts · Crackers · Treats', cats: ['xmas', 'special'], special: true },
  ];
  for (const gd of W) for (const [Z0, Z1] of SEG) {
    const LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
    box(0.5, 1.95, LEN, frameM, gd.x, 0.975, ZC, scene); addCol(gd.x, ZC, 0.95, LEN + 0.1);
    for (const side of [-1, 1]) {
      stockRun(list, gd.x, Z0, Z1, side, levels, gd.special ? { pal: [0xc8102e, 0x0d6b3a, 0xffc20e, 0xffffff, 0x2ab4ea] } : {});
      for (const y of levels) { plates.push([gd.x + side * 0.46, y, ZC, LEN]); strips.push([gd.x + side * 0.675, y - 0.01, ZC, LEN, side]); }
      if (!LOW || side > 0) for (let z = Z0 + 1; z < Z1 - 0.5; z += 2.4) addPickPoint(V(gd.x + side * 0.72, 1.0, z), gd.cats, side);
    }
    // overstock boxes on top
    if (!LOW) for (let z = Z0 + 0.6; z < Z1 - 0.5; z += rand(0.7, 1.4)) { const h = rand(0.25, 0.45); over.push([gd.x, 1.95 + h / 2, z, h]); }
    // header on the aisle end facing the front
    if (Z1 === -8 || Z1 === -29.6) {
      const end = textPanel(0.95, 0.4, Z1 === -8 ? gd.h : gd.b[0], { bg: '#2f3338', fg: gd.special ? '#5cc8f5' : '#ffffff' }, 256); end.position.set(gd.x, 2.2, Z1 + 0.01); scene.add(end);
      box(0.95, 0.42, 0.02, M(0x2f3338), gd.x, 2.2, Z1 - 0.005, scene);
    }
  }
  // aisle number signs hanging over the walkways
  for (const gd of W) {
    const ax = gd.x + (gd.x < 0 ? 2 : -2);
    hang(textPanel(1.9, 0.75, `${gd.n}  ${gd.h}`, { bg: gd.special ? '#5cc8f5' : '#0b1f5c', fg: '#fff', sub: gd.sub, px: 0.55 }), ax, CEIL - 1.3, -12, 0);
    hang(textPanel(1.9, 0.75, `${gd.n + 9}  ${gd.b[0]}`, { bg: '#0b1f5c', fg: '#fff', sub: gd.b[1], px: 0.55 }), ax, CEIL - 1.3, -34, 0);
  }
  // wall shelving (left wall) – one-sided bays
  for (const [Z0, Z1] of [[-40, -8]]) {
    box(0.6, 2.3, Z1 - Z0, frameM, STORE.x0 + 0.35, 1.15, (Z0 + Z1) / 2, scene); addCol(STORE.x0 + 0.4, (Z0 + Z1) / 2, 0.9, Z1 - Z0);
    stockRun(list, STORE.x0 + 0.4, Z0, Z1, 1, levels.concat(LOW ? [] : [1.9]));
    for (const y of levels) { plates.push([STORE.x0 + 0.86, y, (Z0 + Z1) / 2, Z1 - Z0]); strips.push([STORE.x0 + 1.075, y - 0.01, (Z0 + Z1) / 2, Z1 - Z0, 1]); }
  }
  flushStock(list);
  if (over.length) { const om = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 1, 0.55), new THREE.MeshLambertMaterial({ map: packTextures()[2], color: 0xb08a5a }), over.length); over.forEach(([x, y, z, h], i) => { mtx.compose(V(x, y, z), qI, V(1, h, 1)); om.setMatrixAt(i, mtx); }); scene.add(om); }
  // shelf plates + yellow price strips
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.025, 1), M(0xb7bcc2), plates.length);
  plates.forEach(([x, y, z, l], i) => { mtx.compose(V(x, y, z), qI, V(1, 1, l)); pm.setMatrixAt(i, mtx); }); scene.add(pm);
  const labT = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#ffe000'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = 'bold 20px Arial'; for (let i = 0; i < 4; i++) { g.fillText('£' + (Math.random() * 3 + 0.3).toFixed(2), 6 + i * 64, 23); g.fillRect(i * 64, 0, 2, h); } });
  labT.wrapS = THREE.RepeatWrapping; labT.repeat.set(16, 1);
  const sm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.05), new THREE.MeshBasicMaterial({ map: labT }), strips.length);
  const q = new THREE.Quaternion();
  strips.forEach(([x, y, z, l, side], i) => { q.setFromEuler(new THREE.Euler(0, side * Math.PI / 2, 0)); mtx.compose(V(x, y, z), q, V(l, 1, 1)); sm.setMatrixAt(i, mtx); }); scene.add(sm);

  // ---- right wall: lit multideck chillers; island of glass-door fridges ----
  buildChillers();
  // ---- posters high on the walls ----
  const posters = [
    ['FRESH BREAD', 'Baked in store daily', '#8b5a2b'], ['FESTIVE FEAST', 'Everything for Christmas dinner', '#c8102e'], ['SPECIALBUYS', 'Every Thursday & Sunday', '#2ab4ea'],
    ['SUPER 6', 'Fresh offers every fortnight', '#ff7a00'], ['AWARD WINNING', 'Wines from £4.99', '#4a0d0d'], ['PRICE MATCH', 'Big brands, matched prices', '#d7141a'],
    ['MINCE PIES', '6 for 39p', '#0d6b3a'], ['BRITISH MEAT', '100% from British farms', '#0b1f5c'],
  ];
  const n = LOW ? 3 : 8;
  for (let k = 0; k < n; k++) {
    const [a, b, c] = posters[k % posters.length];
    const p = textPanel(3.4, 1.5, a, { bg: c, sub: b, subFg: '#fff', px: 0.6 });
    const left = k % 2 === 0, z = -38 + Math.floor(k / 2) * 8;
    p.position.set(left ? STORE.x0 + 0.02 : STORE.x1 - 0.02, CEIL - 1.4, z); p.rotation.y = left ? Math.PI / 2 : -Math.PI / 2; scene.add(p);
  }
  // ---- promo pallets at the front of the wings ----
  const pc = (x, z, c, t) => {
    box(1.2, 0.14, 1.0, M(0xc19a6b), x, 0.07, z, scene);
    for (let k = 0; k < 6; k++) box(0.56, 0.36, 0.46, M(c), x - 0.29 + (k % 2) * 0.58, 0.32 + Math.floor(k / 2) * 0.37, z - 0.0, scene);
    const card = textPanel(0.7, 0.45, t, { bg: '#ffe000', fg: '#c8102e', px: 0.6 }, 256); card.position.set(x, 1.6, z + 0.51); scene.add(card);
    addCol(x, z, 1.25, 1.05);
  };
  const promos = [[-19.5, -5.5, 0xc8102e, '£1.99'], [-27.5, -5.5, 0x2ab4ea, '£3.49'], [-35, -5.5, 0x18b85a, '89p'], [35.5, -5.2, 0xffc20e, '£5.99'], [35.5, -2.2, 0x7b3fa0, '£2.49']];
  for (const p of LOW ? promos.slice(0, 2) : promos) pc(...p);
}
function buildChillers() {
  const X = STORE.x1 - 0.6, Z0 = -40, Z1 = -8, LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
  const levels = LOW ? [0.5, 1.2] : [0.45, 0.8, 1.15, 1.5];
  // cabinet body, lit interior back, canopy light, glass edges
  box(1.2, 2.2, LEN, M(0x2b2f35), X + 0.1, 1.1, ZC, scene); addCol(X, ZC, 1.3, LEN);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 1.7), B(0xeaf6ff)); inner.position.set(X + 0.05, 1.15, ZC); inner.rotation.y = -Math.PI / 2; scene.add(inner);
  box(0.9, 0.12, LEN, B(0xffffff), X - 0.3, 2.05, ZC, scene);
  const hdr = textPanel(LEN, 0.32, 'DAIRY  ·  CHEESE  ·  YOGURTS  ·  FRESH MEAT  ·  READY MEALS  ·  SANDWICHES', { bg: '#2f3338', px: 0.6 }, 2048);
  hdr.position.set(X - 0.75, 2.28, ZC); hdr.rotation.y = -Math.PI / 2; scene.add(hdr);
  box(0.9, 0.32, LEN, M(0x2f3338), X - 0.3, 2.28, ZC, scene);
  box(0.06, 0.25, LEN, M(0x1f3f9b), X - 0.7, 0.15, ZC, scene);
  const list = [], dairyPal = [0xffffff, 0x2ab4ea, 0xe3f2fd, 0xffe082, 0xd32f2f, 0x43a047, 0xf48fb1, 0xffcc80];
  for (const y of levels) {
    box(0.75, 0.02, LEN, M(0xd0d6dc), X - 0.25, y, ZC, scene);
    for (let z = Z0 + 0.1; z < Z1 - 0.2;) { const w = LOW ? 0.45 : rand(0.1, 0.22), hh = rand(0.1, 0.22); list.push([X - 0.65, y + hh / 2 + 0.02, z + w / 2, w, hh, 0.22, pick(dairyPal), randi(0, 3)]); if (!LOW) list.push([X - 0.4, y + hh / 2 + 0.02, z + w / 2, w, hh, 0.22, pick(dairyPal), randi(0, 3)]); z += w + 0.01; }
  }
  flushStock(list);
  addPickPoint(V(X - 1.2, 1.0, -30), ['dairy', 'meat'], -1); addPickPoint(V(X - 1.2, 1.0, -20), ['dairy', 'meat'], -1); addPickPoint(V(X - 1.2, 1.0, -12), ['dairy', 'meat'], -1);
  // island of glass-door fridges (both sides) at x 33.5
  const fx = 33.6;
  for (const [a, b] of [[-40, -29.6], [-26.8, -8]]) {
    const L = b - a, C = (a + b) / 2;
    box(1.6, 2.1, L, M(0x2b2f35), fx, 1.05, C, scene); addCol(fx, C, 1.7, L);
    const dt = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#eaf6ff'; g.fillRect(0, 0, w, h);
      for (let s = 0; s < 4; s++) { g.fillStyle = '#b0bec5'; g.fillRect(0, 100 + s * 100, w, 6); for (let i = 0; i < 7; i++) { g.fillStyle = pick(['#ffffff', '#2ab4ea', '#ffe082', '#d32f2f', '#43a047', '#ff7a00', '#0b1f5c']); g.fillRect(10 + i * 34, 40 + s * 100, 28, 58); } }
      g.fillStyle = 'rgba(210,235,255,0.25)'; g.fillRect(0, 0, w, h); g.strokeStyle = '#90a4ae'; g.lineWidth = 12; g.strokeRect(0, 0, w, h); g.fillStyle = '#cfd8dc'; g.fillRect(w - 34, h * 0.35, 10, h * 0.3);
    });
    dt.wrapS = THREE.RepeatWrapping; dt.repeat.set(L / 0.8, 1);
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.85), new THREE.MeshBasicMaterial({ map: dt })); f.position.set(fx + s * 0.81, 1.0, C); f.rotation.y = s * Math.PI / 2; scene.add(f); }
    const tx = textPanel(L, 0.3, 'CHILLED  ·  DRINKS  ·  DESSERTS  ·  PIZZA  ·  CHILLED  ·  DRINKS', { bg: '#2f3338', px: 0.6 }, 2048);
    for (const s of [-1, 1]) { const m = tx.clone(); m.position.set(fx + s * 0.81, 2.15, C); m.rotation.y = s * Math.PI / 2; scene.add(m); }
    addPickPoint(V(fx - 1.2, 1.0, C), ['dairy', 'frozen', 'drinks'], -1); addPickPoint(V(fx + 1.2, 1.0, C), ['dairy', 'frozen'], 1);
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
    for (const s of r.sides) for (let z = -25.4; z < -8.6; z += 0.62) for (let row = 0; row < (LOW ? 1 : 2); row++) {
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

// merge a group of plain-coloured meshes into one draw call (textured / see-through parts kept separate)
let _mergedMat = null;
function mergeGroup(g) {
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  const pos = [], nor = [], col = [], keep = [];
  g.traverse(o => {
    if (o === g) return;
    if (!o.isMesh) { if (o.isLine) keep.push(o); return; }
    const m = o.material;
    if (Array.isArray(m) || m.map || m.transparent) { keep.push(o); return; }
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const p = geo.attributes.position, n = geo.attributes.normal, c = m.color;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
  });
  const out = new THREE.Group(); out.position.copy(g.position); out.quaternion.copy(g.quaternion); out.scale.copy(g.scale);
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    _mergedMat = _mergedMat || new THREE.MeshLambertMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, _mergedMat); mesh.castShadow = !LOW; mesh.receiveShadow = !LOW; out.add(mesh);
  }
  for (const o of keep) { const mm = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); o.parent.remove(o); mm.decompose(o.position, o.quaternion, o.scale); out.add(o); }
  return out;
}
function buildCar(color) {
  const g = new THREE.Group();
  box(1.8, 0.65, 4.2, M(color), 0, 0.6, 0, g);
  box(1.6, 0.55, 2.2, new THREE.MeshLambertMaterial({ color: 0x223040 }), 0, 1.2, -0.2, g);
  box(1.62, 0.08, 2.0, M(color), 0, 1.5, -0.2, g);
  const wg = new THREE.CylinderGeometry(0.33, 0.33, 0.22, LOW ? 8 : 14); const wm = M(0x111111);
  for (const [x, z] of [[-0.85, 1.3], [0.85, 1.3], [-0.85, -1.3], [0.85, -1.3]]) { const w = new THREE.Mesh(wg, wm); w.rotation.z = Math.PI / 2; w.position.set(x, 0.33, z); g.add(w); }
  box(1.5, 0.1, 0.05, B(0xfff3c4), 0, 0.72, 2.11, g); box(1.5, 0.1, 0.05, B(0xb71c1c), 0, 0.72, -2.11, g);
  return mergeGroup(g);
}
function buildTrolley() {
  const g = new THREE.Group(); const s = M(0xc0c6cc);
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.42, 0.85), new THREE.MeshLambertMaterial({ color: 0xcfd6dc, transparent: true, opacity: 0.45, depthWrite: false }));
  basket.position.set(0, 0.75, 0); g.add(basket);
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(basket.geometry), new THREE.LineBasicMaterial({ color: 0x8a939b })); e.position.copy(basket.position); g.add(e);
  box(0.5, 0.03, 0.8, s, 0, 0.25, 0, g);
  box(0.6, 0.04, 0.04, M(0x1f4fbf), 0, 1.0, -0.47, g);
  for (const [x, z] of [[-0.22, 0.35], [0.22, 0.35], [-0.22, -0.35], [0.22, -0.35]]) { box(0.03, 0.5, 0.03, s, x, 0.3, z, g); box(0.04, 0.07, 0.07, M(0x222222), x, 0.04, z, g); }
  return mergeGroup(g);
}
function buildOutside() {
  const og = new THREE.Group();
  // sky dome with clouds
  const skyT = canvasTex(1024, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#2f7fd8'); gr.addColorStop(0.5, '#8cc4f0'); gr.addColorStop(0.62, '#e3f1fb'); gr.addColorStop(1, '#e3f1fb');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let c = 0; c < 40; c++) { const cx = Math.random() * w, cy = rand(h * 0.3, h * 0.47), s = rand(8, 20); g.fillStyle = 'rgba(255,255,255,0.85)'; for (let k = 0; k < 6; k++) { g.beginPath(); g.ellipse(cx + rand(-2, 2) * s, cy + rand(-0.4, 0.4) * s, s * rand(0.8, 1.4), s * 0.6, 0, 0, 7); g.fill(); } }
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(LOW ? 60 : 180, 24, 12), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false }));
  scene.add(sky); world.sky = sky;
  // parking bay lines
  const lines = [];
  const ROWS = [14, 27, 40, 53];
  for (const zr of ROWS) for (let x = -49.4; x <= 50; x += 2.6) { if (Math.abs(x - 28) < 2.4) continue; lines.push([x, zr - 2.6]); lines.push([x, zr + 2.6]); }
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 4.8), B(0xf2f2f2), lines.length);
  lines.forEach(([x, z], i) => { mtx.makeTranslation(x, 0.0, z); lm.setMatrixAt(i, mtx); });
  scene.add(lm);
  // parked cars
  const carCols = [0xc62828, 0x1565c0, 0xeeeeee, 0x212121, 0x9e9e9e, 0x2e7d32, 0xf9a825, 0x5d4037];
  const nCars = LOW ? 10 : 46;
  const slots = []; for (const zr of ROWS) for (let x = -48.1; x <= 48.1; x += 2.6) { if (Math.abs(x - 28) < 2.6) continue; for (const s of [-1, 1]) slots.push([x, zr + s * 2.6]); }
  for (let i = 0; i < nCars; i++) {
    const k = randi(0, slots.length - 1); const [x, z] = slots.splice(k, 1)[0];
    const car = buildCar(pick(carCols)); car.position.set(x, 0, z); if (Math.random() < 0.5) car.rotation.y = Math.PI; scene.add(car); addCol(x, z, 1.9, 4.3);
  }
  // lamp posts
  const lamps = world.lamps = [[-16, 10.5], [16, 10.5], [-30, 10.5], [30, 10.5]]; for (const zr of [20.5, 33.5, 46.5]) for (const x of [-42, -24, -8, 8, 22, 40]) lamps.push([x, zr + (zr === 20.5 ? 0.9 : 0)]);
  for (const [x, z] of lamps) {
    const p = cyl(0.08, 0.1, 7, M(0x6b7075), 8, og); p.position.set(x, 3.5, z); addCol(x, z, 0.3, 0.3);
    box(0.9, 0.12, 0.3, M(0x4a4f55), x + 0.35, 7, z, og); box(0.7, 0.03, 0.22, B(0xfffbe0), x + 0.4, 6.93, z, og);
  }
  // small white bollards with signs
  const signT = canvasTex(64, 64, (g) => { g.fillStyle = '#1f4fbf'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#fff'; g.font = 'bold 46px Arial'; g.textAlign = 'center'; g.fillText('P', 32, 50); });
  for (const x of [-12.5, -5.5, -3, 0.5, 4, 8]) {
    const b = cyl(0.09, 0.09, 0.8, M(0xf5f5f5), 10, og); b.position.set(x, 0.4, 9.4); addCol(x, 9.4, 0.25, 0.25);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: signT })); s.position.set(x, 0.95, 9.45); scene.add(s);
    const pole = cyl(0.02, 0.02, 0.2, M(0x9e9e9e), 6, og); pole.position.set(x, 0.8, 9.4);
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
  for (const [x, z] of [[-44, 7], [44, 7], [-54, 20], [54, 20], [-54, 40], [54, 40], [-40, 60], [-20, 60], [0, 60], [40, 60], [-54, 58], [54, 58]]) {
    const tr = cyl(0.15, 0.2, 2, M(0x6d4c41), 8, og); tr.position.set(x, 1, z);
    const top = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), M(0x388e3c)); top.position.set(x, 3, z); og.add(top); addCol(x, z, 0.5, 0.5);
  }
  scene.add(mergeGroup(og));
}

// ---------- shoppers wandering the aisles ----------
const shoppers = [];
const LANES = [-12.35, -9.4, -6, -2.2, 2, 6, 9.0, 12.1, -15.5, -19.5, -23.5, -27.5, -31.5, -35.6, 15.5, 19.5, 23.5, 27.5, 31.4, 35.6];
function spawnShoppers() {
  const n = LOW ? 4 : 30;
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
  s.path = [V(p.x, 0, cross), V(nx, 0, cross), V(nx, 0, Math.abs(nx) > 14 && Math.random() < 0.5 ? rand(-39.5, -29) : rand(-25.5, -8.8))];
}
function updateShoppers(dt) {
  for (const s of shoppers) {
    if (s.evac && !s.path.length) continue;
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
  camera.far = LOW ? 65 : 300;
  const body = cashierMesh.userData.body;
  if (S.mode === 'walk') {
    camera.fov = clamp(2 * Math.atan(Math.tan(70 * Math.PI / 360) / a) * 180 / Math.PI, 50, 90);
    cashierMesh.visible = true; body.visible = false;
  } else if (view === 'kb' && typeof KB !== 'undefined' && KB.group) {
    const vf = 55; camera.fov = vf; const hf = 2 * Math.atan(Math.tan(vf * Math.PI / 360) * a);
    const d = Math.max(0.175 / Math.tan(hf / 2), 0.12 / Math.tan(vf * Math.PI / 360));
    KB.group.updateMatrixWorld(true); const kp = KB.group.position; camera.position.copy(KB.group.localToWorld(V(0, d, d * 0.18))); camTarget.copy(kp);
    cashierMesh.visible = false; camera.lookAt(camTarget);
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
  if (typeof KB !== 'undefined' && kbHit(ray)) return;
  if (world.tillScreen) { const h = ray.intersectObject(world.tillScreen, false); if (h.length && h[0].uv && tillUITap(h[0].uv)) return; }
  if (ray.intersectObject(mySign.panel, false).length) { cardHint(); return; }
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

// ALDI-style square logo, drawn with simple shapes (fan recreation, not a copied asset)
function drawAldiLogo(g, x, y, sz) {
  const u = sz / 100; g.save(); g.translate(x, y);
  g.fillStyle = '#e2231a'; g.fillRect(0, 0, sz, sz);             // red outer
  g.fillStyle = '#ffc20e'; g.fillRect(2.5 * u, 2.5 * u, 95 * u, 95 * u); // yellow
  g.fillStyle = '#ff7a00'; g.fillRect(5 * u, 5 * u, 90 * u, 90 * u);     // thin orange
  g.fillStyle = '#1f5fbf'; g.fillRect(7 * u, 7 * u, 86 * u, 86 * u);     // medium blue
  // stylised 'A': five diagonal stripes (white with a light teal tint) + right leg
  const cols = ['#ffffff', '#e6f7fb', '#c9eef6', '#aee4f0', '#93dbea'];
  for (let k = 0; k < 5; k++) {
    g.fillStyle = cols[k]; g.beginPath();
    const bx = 20 + k * 7.2, top = 18 + k * 3.2;
    g.moveTo((bx) * u, 66 * u); g.lineTo((bx + 4.6) * u, 66 * u); g.lineTo((bx + 4.6 + 16 - k * 1.6) * u, top * u); g.lineTo((bx + 16 - k * 1.6) * u, top * u); g.closePath(); g.fill();
  }
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(52 * u, 18 * u); g.lineTo(58 * u, 18 * u); g.lineTo(80 * u, 66 * u); g.lineTo(73 * u, 66 * u); g.closePath(); g.fill();
  g.fillStyle = '#fff'; g.font = `bold ${22 * u}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText('ALDI', 50 * u, 88 * u); g.restore();
}

// ---------- doors ----------
function updateDoors(dt) {
  const near = p => Math.hypot(p.x - DOOR.x, p.z - DOOR.z) < 3.2 || Math.hypot(p.x - DOOR2.x, p.z - DOOR2.z) < 3.2;
  let want = S.mode === 'walk' && near(player.pos);
  for (const c of S.customers.concat(S.leaving)) if (near(c.mesh.position)) want = true;
  if (X.doorMode === 'open') want = true; if (X.doorMode === 'locked') want = false;
  const prev = doors.open;
  doors.open = clamp(doors.open + (want ? 1.6 : -1.0) * dt, 0, 1);
  if (prev === 0 && doors.open > 0 && S.mode === 'walk') sfx.door();
  const o = doors.open * DOOR.w / 2 * 0.95;
  doors.L.position.x = DOOR.x - DOOR.w / 4 - o; doors.R.position.x = DOOR.x + DOOR.w / 4 + o;
  if (doors.L2) { doors.L2.position.x = DOOR2.x - DOOR2.w / 4 - o; doors.R2.position.x = DOOR2.x + DOOR2.w / 4 + o; }
  if (S.mode === 'walk' && doors.open < 0.5 && Math.abs(player.pos.z - DOOR2.z) < 0.35 && Math.abs(player.pos.x - DOOR2.x) < DOOR2.w / 2) player.pos.z = player.pos.z < DOOR2.z ? DOOR2.z - 0.35 : DOOR2.z + 0.35;
  // closed doors block
  if (S.mode === 'walk' && doors.open < 0.5 && Math.abs(player.pos.z - DOOR.z) < 0.35 && Math.abs(player.pos.x - DOOR.x) < DOOR.w / 2) player.pos.z = player.pos.z < DOOR.z ? DOOR.z - 0.35 : DOOR.z + 0.35;
}

// ---------- buttons ----------
$('#bTotal').onclick = () => { ac(); pressTotal(); };
$('#bOpen').onclick = () => { ac(); cardHint(); };
$('#bVoid').onclick = () => voidLast();
$('#bView').onclick = () => { view = view === 'pov' ? 'over' : 'pov'; layout(); if (typeof KB !== 'undefined') $('#bMore').textContent = '⌨️'; };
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
  applyDrone(dt);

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
function palletStock() { const l = inv.carry === 'pallettruck' && inv.carryObj && inv.carryObj.userData.load; return l && l.stock > 0 ? l : null; }
function usePalletStock(pl) {
  pl.stock--; const f = Math.max(0.08, pl.stock / pl.max) * (pl.vis || 1); pl.stackM.scale.y = f; pl.wrap.scale.y = f; pl.stackM.position.y = pl.wrap.position.y = 0.14 + pl.stackH * f / 2;
  tone(300, 0.08, 'square', 0.04); X.shelvesFilled = (X.shelvesFilled || 0) + 1;
  if (!pl.stock) say('Pallet empty! Take the truck back to the warehouse for another 🚜');
}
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
  addI({ pos: g.pos, r: 1.4, prio: () => inv.stock > 0 || palletStock() ? 0.6 : -0.6,
    label: () => g.filled ? null : palletStock() ? `Restock from pallet (📦 ${palletStock().stock})` : inv.stock > 0 ? `Restock shelf gap (📦 ${inv.stock})` : 'Empty shelf gap – get stock from a roll cage or a pallet',
    use: () => {
      const pal = palletStock();
      if (!pal && inv.stock <= 0) { say('Get stock from the roll cages, or wheel a pallet out with the pallet truck 🚜📦'); return; }
      if (pal) usePalletStock(pal); else inv.stock--; inv.cardboard++; inv.restocked++; task('restock');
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
    const prev = d.open; d.open = clamp(d.open + (d.target ? (d.sp || 3) : -(d.sp || 2.2)) * dt, 0, 1);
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
  iw(-14.1, -36, 0.2, 12); iw(14.1, -36, 0.2, 12);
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
    const stackM = box(1.15, stackH, 0.95, M(pick([0xb08a5a, 0xa47a4a, 0x9c7448])), 0, 0.14 + stackH / 2, 0, g);
    const wrap = new THREE.Mesh(new THREE.BoxGeometry(1.17, stackH, 0.97), clearMat(0xffffff, 0.25)); wrap.position.y = 0.14 + stackH / 2; g.add(wrap);
    g.position.set(x, 0, z); scene.add(g);
    const pl = { g, held: false, stock: 24, max: 24, stackM, wrap, stackH };
    const col = { x0: 0, x1: 0, z0: 0, z1: 0, active: () => !pl.held };
    const sync = () => { col.x0 = g.position.x - 0.6; col.x1 = g.position.x + 0.6; col.z0 = g.position.z - 0.5; col.z1 = g.position.z + 0.5; };
    sync(); pl.sync = sync; colliders.push(col);
    addI({ posFn: () => g.getWorldPosition(new THREE.Vector3()), r: 1.8,
      label: () => pl.held ? null : inv.carry === 'pallettruck' && !inv.carryObj.userData.load ? `Lift this pallet with the truck (📦 ${pl.stock})` : `Pallet of stock 📦 ${pl.stock} (grab the pallet truck to move it)`,
      use: () => {
        if (inv.carry !== 'pallettruck' || inv.carryObj.userData.load) { say('Grab the yellow pallet truck first 🚜'); return; }
        pl.held = true; inv.carryObj.userData.load = pl; inv.carryObj.add(g); g.position.set(0, 0.08, 1.0); g.rotation.set(0, 0, 0); { const f = Math.min(1, 0.75 / pl.stackH) * Math.max(0.08, pl.stock / pl.max); pl.stackM.scale.y = pl.wrap.scale.y = f; pl.stackM.position.y = pl.wrap.position.y = 0.14 + pl.stackH * f / 2; pl.vis = Math.min(1, 0.75 / pl.stackH); }
        tone(180, 0.4, 'sawtooth', 0.05); say(`Pallet lifted (📦 ${pl.stock}) – wheel it out to the shop floor and tap shelf gaps to refill them!`); updateCarryUI();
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
  const dock = { open: 0, target: 0, t: 0, stay: true, sp: 0.3 }; world.dock = dock; world.dockShutter = shutter;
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
  addI({ pos: V(-0.8, 1.2, -0.2), r: 1.1, label: () => S.open ? 'Close Till 3 (scan staff card)' : 'Open Till 3 (scan staff card)', use: () => { setMode('till'); cardHint(); } });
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
if (!LOW) scene.fog = new THREE.Fog(0xe6edf3, 40, 170); else scene.fog = new THREE.Fog(0xe6edf3, 25, 62);
if (!LOW) for (const [x, z] of [[-24, -20], [0, -16], [24, -20]]) { const sl = new THREE.SpotLight(0xfff4e0, 60, 26, 0.9, 0.6, 1.2); sl.position.set(x, CEIL - 0.2, z); sl.target.position.set(x, 0, z); scene.add(sl, sl.target); }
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
window.__game = { renderer, scene, S, player, inv, gaps, interactables, useTarget, findTarget, getTarget: () => target, dropCarry, setMode, layout, setOpen, pressTotal, camera, colliders, PRODUCTS,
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
function tillSignedOn() { return X.signedOn && !X.ageLock && !X.suspended; }
function tillBlockMsg() { return X.ageLock ? '🔞 Age check needed – tap 🔑 staff key → Approve age check' : X.suspended ? '⏸ Transaction suspended – 🔑 staff key → Suspend/resume' : 'Till is signed off – press SIGN ON on the keypad ⌨️'; }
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
    row('⌨️ Till keyboard (3D)', `<button data-c="keypad">ZOOM</button>`) +
    row('🔥 Fire alarm', `<button data-c="fire">${X.evac ? 'RESET' : 'TEST'}</button>`) +
    row('🌙 Store', `<button data-c="store">${X.closed ? 'OPEN STORE' : 'CLOSE FOR NIGHT'}</button>`) +
    row('🚁 Drone view (whole store)', `<button data-c="drone">${X.drone ? 'LAND' : 'FLY'}</button>`) + (X.ready4 ? extraCtrlRows(row) : '');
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
  if (c === 'till') { closeModal(); cardHint(); }
  if (c === 'pedal') togglePedal();
  if (c === 'estop') toggleEstop();
  if (c === 'bell') callSupervisor();
  if (c === 'tannoy') tannoy();
  if (c === 'keypad') { closeModal(); openKeypad(); return; }
  if (c === 'fire') { X.evac ? resetAlarm() : fireAlarm(); closeModal(); return; }
  if (c === 'store') { X.closed ? openStore() : closeStore(); closeModal(); return; }
  if (c === 'drone') { setDrone(!X.drone); closeModal(); return; }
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
function kpShow(t) { X.kbMsg = t; X.kbMsgT = now(); drawScreen(); }
function openKeypad() { return zoomKb(true); $('#keypad').classList.remove('hidden'); kpShow(X.signedOn ? 'TILL 3 READY' : 'SIGNED OFF – press SIGN ON'); updSignBtn(); }
function updSignBtn() { return; const b = document.querySelector('[data-k="sign"]'); if (b) b.textContent = X.signedOn ? 'SIGN OFF' : 'SIGN ON'; }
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
function kpPress(k) {
  ac();
  if (/^\d+$/.test(k)) { X.kbBuf = (X.kbBuf + k).slice(0, 6); kpShow(X.kbBuf); return; }
  const code = X.kbBuf; X.kbBuf = '';
  switch (k) {
    case 'clear': kpShow('CLEARED'); X.qty = 1; break;
    case 'plu': case 'enter': {
      const id = PLU[code];
      if (!code) { kpShow('ENTER A CODE FIRST'); break; }
      if (!id && +code >= 100 && PRODUCTS[+code - 100]) { const d = PRODUCTS[+code - 100]; addManualLine(d.name, d.p); break; }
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
    case 'nosale': kpShow('NO SALE – DRAWER OPEN 💷'); sfx.till(); noise(0.3, 0.1); openDrawer(); break;
    case 'refund':
      if (!S.lastSale) { sfx.buzz(); kpShow('NO SALE TO REFUND'); break; }
      if (X.keyIn) { kpShow(`REFUND -${money(S.lastSale)} ✔`); S.lastSale = 0; sfx.till(); break; }
      kpShow('REFUND – NEEDS MANAGER KEY 🔑 or supervisor 🔔'); X.pendingRefund = S.lastSale; callSupervisor(); break;
    case 'void': voidLast(); kpShow('VOID LAST ITEM'); break;
    case 'sign': if (!X.signedOn) { kpShow('SCAN STAFF BARCODE TO SIGN ON 🪪'); cardHint(); break; } if (S.open) { staffCardScan(true); break; } X.signedOn = !X.signedOn; updSignBtn(); kpShow(X.signedOn ? 'SIGNED ON – HELLO! 👋' : 'SIGNED OFF'); say(X.signedOn ? 'Signed on to Till 3' : 'Signed off – scanning is locked'); drawScreen(); break;
    case 'total': pressTotal(); kpShow('TOTAL'); break;
    case 'bag': { const cu = current(); const last = cu && cu.lines[cu.lines.length - 1]; if (last && last.name === 'Carrier bag' && cu.phase !== 'paying') { last.name = 'Bag for life'; last.price = 65; kpShow('BAG FOR LIFE 65p'); say('🛍 Upgraded to a Bag for Life (65p)'); drawScreen(); break; } if (addManualLine('Carrier bag', 10)) { task('bag'); say('Customer: “Yes please, a bag!” 🛍 (press BAG again = Bag for Life 65p)'); } break; }
    case 'round': {
      const c = current(); if (!c || !c.lines.length) { sfx.buzz(); kpShow('NOTHING TO ROUND UP'); break; }
      const r = (100 - (custTotal(c) % 100)) % 100; if (!r) { kpShow('ALREADY A ROUND POUND'); break; }
      if (addManualLine('Charity round-up 💝', r)) say('Customer: “Happy to round up for charity!” 💝');
      break;
    }
    case 'receipt': printReceipt(); break;
  }
}

function printReceipt() {
  kpShow(S.lastSale ? `RECEIPT PRINTED ${money(S.lastSale)} 🧾` : 'RECEIPT PRINTED 🧾'); noise(0.5, 0.08);
  const pp = world.printerPos || V(0.72, DESK_Y + 0.07, -0.22);
  const r = box(0.06, 0.002, 0.12, M(0xffffff), pp.x, pp.y + 0.05, pp.z + 0.05, scene);
  tween(0.6, q => { r.scale.z = 1 + q * 2; r.position.y = pp.y + 0.05 + q * 0.05; }, () => setTimeout(() => scene.remove(r), 1500));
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
$('#bMore').onclick = () => { ac(); zoomKb(view !== 'kb'); };
$('#drawer').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; ac();
  const q = b.dataset.q;
  if (q === 'key') openStaff();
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
  const CX = 20.5, CZ = 2.6;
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
  mop.position.set(23.6, 0, 3.6); scene.add(mop); world.mopHome = mop; addCol(23.6, 3.6, 0.45, 0.45);
  addI({ pos: V(23.6, 0.6, 3.6), r: 1.4, label: () => inv.carry === 'mop' ? 'Put the mop back' : inv.carry ? null : 'Take the mop & bucket 🧽', use: () => {
    if (inv.carry === 'mop') return dropCarry();
    mop.visible = false; takeCarry('mop', camTool('mop')); say('🧽 Mop in hand – find the spills (look for the yellow signs)');
  } });

  // ---- ride-on floor scrubber ----
  const sc = new THREE.Group();
  box(0.75, 0.6, 1.1, M(0xffc20e), 0, 0.42, 0, sc); box(0.77, 0.12, 1.12, M(0x333333), 0, 0.1, 0, sc);
  box(0.4, 0.1, 0.35, M(0x222222), 0, 0.78, 0.25, sc); box(0.4, 0.35, 0.06, M(0x222222), 0, 0.95, 0.42, sc);
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 6, 14), M(0x222222)); sw.position.set(0, 1.05, -0.3); sw.rotation.x = -1.0; sc.add(sw);
  const brush = cyl(0.3, 0.3, 0.06, M(0x1565c0), 14, sc); brush.position.set(0, 0.05, -0.4); sc.userData.brush = brush;
  sc.position.set(36, 0, 2.6); scene.add(sc); world.scrubber = sc;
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
  for (const z of [-3.5, -9, -15, -21, -27]) for (let x = -37; x <= 37; x += vol) pts.push([x, CEIL - 0.7 - 0.35 * Math.cos((x / 37) * Math.PI / 2) ** 0 * (1 - Math.pow(((x % 4.5) + 4.5) % 4.5 / 2.25 - 1, 2)), z]);
  const XC = [0xff1744, 0x00e676, 0xffea00, 0x2979ff, 0xff9100, 0xffffff];
  const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }), pts.length);
  pts.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); lm.setMatrixAt(i, mtx); lm.setColorAt(i, tmpC.setHex(XC[i % XC.length])); });
  lm.userData.n = pts.length; scene.add(lm);
  const xs = new THREE.Group(); xs.add(lm); scene.add(xs); world.xmas = xs; world.xmasM = lm; X.twinkle = 0;
  const swb = box(0.14, 0.2, 0.04, M(0xffffff), STORE.x1 - 0.1, 1.4, 1.0, scene); swb.rotation.y = -Math.PI / 2;
  const swl = textPanel(0.3, 0.08, '🎄 XMAS LIGHTS', { bg: '#0d6b3a' }, 256); swl.position.set(STORE.x1 - 0.12, 1.62, 1.0); swl.rotation.y = -Math.PI / 2; scene.add(swl);
  addI({ pos: V(STORE.x1 - 0.8, 1.4, 1.0), r: 1.3, label: () => X.xmasLights ? 'Switch Christmas lights off 🎄' : 'Switch Christmas lights on 🎄', use: () => setXmas(!X.xmasLights) });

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
  const BX = 26.0, BZ = 62;
  box(0.3, 1.1, 0.3, M(0xffc20e), BX, 0.55, BZ, scene); addCol(BX, BZ, 0.35, 0.35);
  const armT = canvasTex(256, 16, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#d50000' : '#ffffff'; g.fillRect(i * 32, 0, 32, h); } });
  const arm = new THREE.Group(); const armM = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.1, 0.08), new THREE.MeshLambertMaterial({ map: armT })); armM.position.x = 2.1; arm.add(armM);
  arm.position.set(BX + 0.15, 1.0, BZ); scene.add(arm); world.barrier = { arm, open: 0, want: false, closeT: 0 };
  const btn = new THREE.Group(); box(0.12, 1.1, 0.12, M(0x555555), 0, 0.55, 0, btn); box(0.2, 0.2, 0.1, M(0x37474f), 0, 1.15, 0, btn); box(0.08, 0.08, 0.03, B(0x00e676), 0, 1.15, -0.06, btn);
  btn.position.set(BX - 1.0, 0, BZ - 0.8); scene.add(btn);
  addI({ pos: V(BX - 1.0, 1, BZ - 0.8), r: 1.6, label: () => world.barrier.want ? 'Lower the car park barrier' : 'Raise the car park barrier 🚧', use: () => { world.barrier.want = !world.barrier.want; world.barrier.closeT = 12; tone(800, 0.1, 'square', 0.06); say(world.barrier.want ? '🚧 Barrier going up – cars can come in' : '🚧 Barrier lowered'); } });
  const car = buildCar(pick([0x1565c0, 0xc62828, 0x2e7d32, 0xeeeeee, 0x37474f])); car.position.set(BX + 2, 0, 90); car.rotation.y = Math.PI; scene.add(car);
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
  if (typeof updateCrowdSafe === 'function') updateCrowdSafe(dt);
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
      if (X.ringBeep <= 0) { X.ringBeep = 2.4; const d = S.mode === 'walk' ? Math.hypot(player.pos.x - 19.6, player.pos.z - 2.6) : 11; const v = clamp(0.1 - d * 0.004, 0.015, 0.1); tone(1300, 0.35, 'sine', v); tone(1100, 0.35, 'sine', v, 0.4); }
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
    if (a.st === 'in') { c.position.z -= sp; if (c.position.z <= 64.6) { a.st = 'wait'; a.honkT = 4; } }
    else if (a.st === 'wait') {
      if (br.open > 0.9) a.st = 'pass';
      else { a.honkT -= dt; if (a.honkT <= 0) { a.honkT = 6; if (S.mode === 'walk' && Math.hypot(player.pos.x - 26, player.pos.z - 62) < 30) { tone(380, 0.3, 'square', 0.05); tone(470, 0.3, 'square', 0.05); say('🚗 Beep beep! A car is waiting at the barrier'); } } }
    } else if (a.st === 'pass') { c.position.z -= sp; if (c.position.z <= 19.0) { a.st = 'turn'; c.rotation.y = -Math.PI / 2; } }
    else if (a.st === 'turn') { c.position.x -= sp; if (c.position.x < -45) { a.st = 'gone'; a.wait = rand(15, 30); } }
    else if (a.st === 'gone') { a.wait -= dt; if (a.wait <= 0) { c.position.set(28, 0, 90); c.rotation.y = Math.PI; a.st = 'in'; } }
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

// ---------- drone view (see the whole store from above, roof off) ----------
function setDrone(on) {
  X.drone = on ? { a: 0.6 } : null;
  if (world.roof) world.roof.visible = !on; if (world.ceil) world.ceil.visible = !on; if (world.strip) world.strip.visible = !on;
  scene.traverse(o => { if (o.userData.housing) o.visible = !on; });
  camera.far = on ? 400 : (LOW ? 65 : 300); if (scene.fog) scene.fog.far = on ? 600 : (LOW ? 62 : 170); camera.updateProjectionMatrix();
  if (!on) layout();
  say(on ? '🚁 Drone view – the whole store from above. Tap 🚁 again to land.' : '🚁 Drone landed');
}
function applyDrone(dt) {
  if (!X.drone) return;
  const d = X.drone; if (!d.hold) d.a += dt * 0.08;
  const r = d.r || 62;
  camera.position.set(Math.sin(d.a) * r, d.h || 48, -16 + Math.cos(d.a) * r);
  camera.lookAt(0, 0, -14);
}
window.__game.setDrone = setDrone;

// =====================================================================
// ---------- busy store: clutter, banners, ceiling, queues, traffic ----------
// =====================================================================
function buildClutter() {
  const cg = new THREE.Group();
  const P = [0xe3203a, 0xff7a00, 0xffc20e, 0x2ab4ea, 0x18b85a, 0xffffff, 0x7b3fa0, 0x0b1f5c, 0xf06292, 0x00897b];
  const card = [0xb08a5a, 0xa47a4a, 0xc19a6b, 0x9c7448];
  const pallet = (x, z, h = 1.2, cols = card) => {
    box(1.2, 0.14, 1.0, M(0xc19a6b), x, 0.07, z, cg);
    for (let y = 0.14; y < h; y += 0.36) for (let k = 0; k < 4; k++) box(0.56, 0.34, 0.46, M(pick(cols)), x - 0.29 + (k % 2) * 0.58, y + 0.17, z - 0.24 + Math.floor(k / 2) * 0.48, cg);
    addCol(x, z, 1.25, 1.05);
  };
  const rollCage = (x, z, ry = 0) => {
    const g = new THREE.Group(); const m = M(0x9aa1a8);
    box(0.7, 0.04, 0.8, m, 0, 0.12, 0, g);
    for (const [a, b] of [[-0.35, -0.4], [0.35, -0.4], [-0.35, 0.4], [0.35, 0.4]]) box(0.03, 1.7, 0.03, m, a, 0.95, b, g);
    for (const y of [0.6, 1.1, 1.6]) { box(0.03, 0.03, 0.8, m, -0.35, y, 0, g); box(0.03, 0.03, 0.8, m, 0.35, y, 0, g); box(0.7, 0.03, 0.03, m, 0, y, -0.4, g); }
    for (let k = 0; k < 6; k++) box(0.3, 0.28, 0.35, M(pick(card.concat(P))), -0.16 + (k % 2) * 0.32, 0.29 + Math.floor(k / 2) * 0.3, rand(-0.2, 0.2), g);
    g.position.set(x, 0, z); g.rotation.y = ry; cg.add(g); addCol(x, z, 0.8, 0.9);
  };
  const bin = (x, z, cols = P) => {   // wire promo bin, heaped with products
    box(1.4, 0.06, 0.9, M(0x8d949c), x, 0.35, z, cg);
    for (const [a, b, w, d] of [[0, -0.45, 1.4, 0.03], [0, 0.45, 1.4, 0.03], [-0.7, 0, 0.03, 0.9], [0.7, 0, 0.03, 0.9]]) box(w, 0.5, d, M(0x9aa1a8), x + a, 0.6, z + b, cg);
    for (let k = 0; k < (LOW ? 6 : 18); k++) box(rand(0.15, 0.35), rand(0.1, 0.25), rand(0.15, 0.3), M(pick(cols)), x + rand(-0.55, 0.55), rand(0.45, 0.85), z + rand(-0.33, 0.33), cg).rotation.y = rand(0, 3);
    for (const [a, b] of [[-0.65, -0.4], [0.65, -0.4], [-0.65, 0.4], [0.65, 0.4]]) box(0.04, 0.35, 0.04, M(0x777777), x + a, 0.17, z + b, cg);
    addCol(x, z, 1.45, 0.95);
  };
  const crates = (x, z) => {   // stacked fruit crates
    for (let k = 0; k < 6; k++) { const cx = x + (k % 2) * 0.55, cy = 0.1 + Math.floor(k / 2) * 0.24, c = pick([0xffd21f, 0xe53935, 0xff9800, 0x7cb342, 0xfdd835]);
      box(0.5, 0.2, 0.4, M(0x2e9a4a), cx, cy, z, cg); for (let j = 0; j < 3; j++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), M(c)); f.position.set(cx - 0.14 + j * 0.14, cy + 0.12, z); cg.add(f); } }
    addCol(x + 0.27, z, 1.1, 0.5);
  };
  const wine = (x, z) => { for (let k = 0; k < 9; k++) box(0.36, 0.3, 0.26, M(pick([0x5d1a1a, 0x8b5a2b, 0xd7ccc8, 0x4a0d0d])), x + (k % 3) * 0.38, 0.15 + Math.floor(k / 3) * 0.31, z, cg); addCol(x + 0.38, z, 1.2, 0.4); };
  const flowers = (x, z) => {
    for (let k = 0; k < 6; k++) { const bx = x + (k % 3) * 0.4, bz = z + Math.floor(k / 3) * 0.4; const b = cyl(0.15, 0.12, 0.35, M(0x37474f), 8, cg); b.position.set(bx, 0.42, bz);
      for (let j = 0; j < 5; j++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 4), M(pick([0xe91e63, 0xffeb3b, 0xffffff, 0xff5722, 0x9c27b0, 0xf44336]))); f.position.set(bx + rand(-0.1, 0.1), 0.8 + rand(0, 0.15), bz + rand(-0.1, 0.1)); cg.add(f); }
      const st = box(0.2, 0.25, 0.2, M(0x2e7d32), bx, 0.68, bz, cg); }
    box(1.3, 0.25, 0.9, M(0x5d4037), x + 0.4, 0.12, z + 0.2, cg); addCol(x + 0.4, z + 0.2, 1.3, 0.9);
  };
  const tree = (x, z) => {
    const t = cyl(0.12, 0.15, 0.6, M(0x5d4037), 8, cg); t.position.set(x, 0.3, z);
    for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.3 - k * 0.28, 1.0, 12), M(0x1b5e20)); c.position.set(x, 0.9 + k * 0.62, z); cg.add(c); }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), M(0xffd600)); star.position.set(x, 3.4, z); cg.add(star);
    for (let k = 0; k < (LOW ? 10 : 40); k++) { const a = rand(0, 6.28), h = rand(0.6, 3), r = (1.35 - (h - 0.5) * 0.38); const b = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), M(pick([0xff1744, 0xffd600, 0x2979ff, 0xffffff, 0xc0c0c0]))); b.position.set(x + Math.cos(a) * r, h, z + Math.sin(a) * r); cg.add(b); }
    for (let k = 0; k < 8; k++) { const a = k * 0.8, r = 1.5; const s = rand(0.25, 0.45); box(s, s * 0.8, s, M(pick([0xc8102e, 0x0d6b3a, 0x1565c0, 0xffd600, 0xffffff])), x + Math.cos(a) * r, s * 0.4, z + Math.sin(a) * r, cg); }
    addCol(x, z, 2.4, 2.4);
  };
  // gondola-end displays on every wing aisle end (front + both sides of the cross aisle)
  for (const gx of [-17.5, -21.5, -25.5, -29.5, -33.5, 17.5, 21.5, 25.5, 29.5]) for (const [z, dz] of [[-8, 1], [-26.8, 1], [-29.6, -1]]) {
    const zz = z + dz * 0.3; box(0.95, 0.3, 0.55, M(0x7a8087), gx, 0.15, zz, cg);
    for (let k = 0; k < (LOW ? 4 : 12); k++) box(0.2, rand(0.18, 0.3), 0.2, M(pick(P)), gx - 0.33 + (k % 4) * 0.22, 0.42 + Math.floor(k / 4) * 0.32, zz, cg);
    addCol(gx, zz, 0.95, 0.55);
  }
  // left wing front: promo bins, Christmas tree, wine, flowers, pallets
  for (let x = -35; x <= -17; x += 3.6) bin(x, -2.6);
  tree(-26, 1.6);
  wine(-31.5, 1.5); wine(-21.5, 1.5);
  flowers(-15.8, 3.6); flowers(-35.5, 3.4);
  pallet(-36.6, 0.2, 1.3, P); pallet(-18.6, 3.9, 0.9);
  crates(-15.5, -1.4); crates(-15.5, -5.2);
  // front of store along the windows
  for (const x of [3, 6.5, 10]) pallet(x, 4.1, 0.9, [0xc8102e, 0x0d6b3a, 0xffd600, 0xffffff]);
  // right wing: Specialbuys bins + pallets, roll cages being worked
  for (const [x, z] of [[33, -5.4], [33, -2.6], [33, 0.2]]) bin(x, z, [0x5cc8f5, 0x263238, 0xff7a00, 0xffffff, 0x8d6e63]);
  pallet(37, -0.8, 1.6, [0x263238, 0x5cc8f5, 0xffffff]);
  for (const [x, z] of STACK_SPOTS) rollCage(x + 0.9, z, 0);
  scene.add(mergeGroup(cg));
  // cardboard cut-out promo stands (textured)
  const cut = (x, z, ry, t, sub, bg) => { const p = textPanel(0.9, 1.5, t, { bg, sub, subFg: '#fff', px: 0.45 }, 256); p.position.set(x, 0.85, z); p.rotation.y = ry; scene.add(p); const b = p.clone(); b.rotation.y = ry + Math.PI; scene.add(b); addCol(x, z, 0.6, 0.3); };
  cut(-23.6, 3.8, 0, 'FESTIVE', 'Party food from 99p', '#c8102e'); cut(-12.6, -6.2, 0, 'SUPER 6', 'This fortnight', '#ff7a00'); cut(31, 1.8, 0, 'SPECIALBUYS', 'Thursday', '#2ab4ea');
  if (!LOW) { cut(-30.5, -6.2, 0, 'MINCE PIES', '6 for 39p', '#0d6b3a'); cut(37.4, -7.2, -Math.PI / 2, 'BEER', '4 for £4', '#8b5a2b'); }
}

// instanced hanging promo banners + ceiling ducts, sprinkler pipes, detectors
function buildCeilingDetail() {
  const types = [['CHRISTMAS', 'for less', '#c8102e'], ['SWAP & SAVE', 'over 35%', '#0b1f5c'], ['SPECIALBUYS', 'every Thu & Sun', '#2ab4ea'], ['FRESH', 'Super 6 deals', '#ff7a00']];
  const spots = [];
  const lanes = [-35.6, -31.5, -27.5, -23.5, -19.5, -15.5, 15.5, 19.5, 23.5, 27.5, 31.4, 35.6, -6, -2.2, 2, 6];
  for (const x of lanes) for (let z = -38; z <= -10; z += LOW ? 12 : 6) { if (Math.abs(z + 28.2) < 1.2 || (Math.abs(x) < 14 && z < -27)) continue; spots.push([x, z]); }
  const per = types.map(() => []);
  spots.forEach((p, i) => per[i % types.length].push(p));
  const wireM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.01, 1, 0.01), M(0x555555), spots.length * 2);
  let wi = 0; const q = new THREE.Quaternion(), qb = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, 0));
  const y = CEIL - 1.0, wl = CEIL - y - 0.35;
  per.forEach((list, t) => {
    if (!list.length) return;
    const [a, b, c] = types[t];
    const tex = textPanel(1.4, 0.7, a, { bg: c, sub: b, subFg: '#ffe000', px: 0.55 }, 256).material;
    const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.4, 0.7), tex, list.length * 2);
    list.forEach(([x, z], i) => {
      mtx.compose(V(x, y, z), q, V(1, 1, 1)); im.setMatrixAt(i * 2, mtx);
      mtx.compose(V(x, y, z), qb, V(1, 1, 1)); im.setMatrixAt(i * 2 + 1, mtx);
      for (const s of [-0.55, 0.55]) { mtx.compose(V(x + s, y + 0.35 + wl / 2, z), qI, V(1, wl, 1)); wireM.setMatrixAt(wi++, mtx); }
    });
    im.userData.housing = true; scene.add(im);
  });
  wireM.userData.housing = true; scene.add(wireM);
  // ducts along the store, red sprinkler pipes across, small detectors
  const ducts = [], pipes = [], dets = [];
  for (const x of [-30, -20, -8, 8, 20, 30]) ducts.push([x, -18.5]);
  for (let z = -40; z <= 3; z += 5) pipes.push(z);
  for (let x = -36; x <= 36; x += 6) for (let z = -38; z <= 2; z += 8) dets.push([x, z]);
  const dm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.28, 47, LOW ? 8 : 14), M(0xc7ccd1), ducts.length);
  const rq = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  ducts.forEach(([x, z], i) => { mtx.compose(V(x, CEIL - 0.4, z), rq, V(1, 1, 1)); dm.setMatrixAt(i, mtx); });
  const pm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 76, 6), M(0xc62828), pipes.length);
  const rz = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  pipes.forEach((z, i) => { mtx.compose(V(0, CEIL - 0.15, z), rz, V(1, 1, 1)); pm.setMatrixAt(i, mtx); });
  const em = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.07, 0.05, 10), M(0xf5f5f5), dets.length);
  dets.forEach(([x, z], i) => { mtx.makeTranslation(x + 1.5, CEIL - 0.03, z + 3.25); em.setMatrixAt(i, mtx); });
  for (const m of [dm, pm, em]) { m.userData.housing = true; scene.add(m); }
}

// queues at the other open tills
const queuers = [];
function buildQueues() {
  for (const sg of signs) {
    if (sg.x === undefined || !sg.open) continue;
    const n = LOW ? 1 : randi(2, 3);
    for (let k = 0; k < n; k++) {
      const p = buildPerson(); p.userData.ph = Math.random() * 100;
      if (k > 0 && Math.random() < 0.6) { const t = buildTrolley(); t.position.set(0, 0, 0.75); p.add(t); p.userData.pushing = true; const L = p.userData.limbs; L.A1.rotation.x = L.A2.rotation.x = -1.1; }
      else { const b = makeBasketMesh(); b.position.set(0.28, 0.62, 0.05); p.add(b); }
      p.position.set(sg.x - 1.05, 0, -2.6 - k * 1.7); scene.add(p);
      queuers.push({ mesh: p, sg, home: p.position.clone() });
    }
  }
}
// staff stacking shelves next to roll cages
const stackers = [];
const STACK_SPOTS = [[-19.5, -18, 'Tom'], [23.5, -20, 'Priya'], [-2.2, -20, 'Kev'], [31.4, -36, 'Sue'], [-27.5, -34, 'Jo'], [6, -14, 'Tom']];
function buildStackers() {
  for (const [x, z, name] of STACK_SPOTS.slice(0, LOW ? 2 : 6)) { const st = buildStaff(name, x + 0.9, z - 0.85, Math.PI / 2); stackers.push(st); }
}
// car park traffic + people walking to the doors
const traffic = [], walkers = [];
function buildTraffic() {
  const loops = [[[-46, 31.3], [46, 31.3], [46, 35.7], [-46, 35.7]], [[46, 44.4], [-46, 44.4], [-46, 48.6], [46, 48.6]]];
  const n = LOW ? 1 : 4;
  for (let i = 0; i < n; i++) {
    const loop = loops[i % 2]; const car = buildCar(pick([0xc62828, 0x1565c0, 0xeeeeee, 0x212121, 0xf9a825, 0x2e7d32])); scene.add(car);
    const k = i < 2 ? 0 : 2; car.position.set(loop[k][0], 0, loop[k][1]);
    traffic.push({ car, loop, i: (k + 1) % 4, sp: rand(4, 6) });
  }
  for (let i = 0; i < (LOW ? 2 : 8); i++) { const p = buildPerson(); p.userData.ph = Math.random() * 100; scene.add(p); const w = { mesh: p, path: [] }; walkers.push(w); planWalker(w, true); }
}
function planWalker(w, first) {
  const zr = pick([14, 27, 40, 53]), x = -48.1 + randi(0, 37) * 2.6, side = pick([-1, 1]);
  const laneZ = zr + side * 6.5 > 9 ? zr + side * 6.5 : zr + 6.5;
  const start = V(x + 1.3, 0, zr + side * 2.6);
  const toDoor = [V(x + 1.3, 0, laneZ), V(-8.6, 0, laneZ), V(-8.6, 0, 7), V(-8.6, 0, 5.6)];
  w.mesh.visible = true;
  if (Math.random() < 0.5) { w.mesh.position.copy(start); w.path = toDoor; }          // arriving
  else { w.mesh.position.set(-8.6, 0, 6); w.path = toDoor.slice(0, 2).reverse().concat([start]); }   // leaving
  if (first) { const k = randi(0, w.path.length - 1); w.mesh.position.copy(w.path[k]); w.path = w.path.slice(k + 1); }
}
function updateCrowd(dt) {
  const t = now() / 1000;
  for (const q of queuers) { if (q.walk) { stepQueuer(q, dt); continue; } animLimbs(q.mesh, false); q.mesh.visible = q.sg.open && !X.evac; q.mesh.rotation.y = Math.sin(t * 0.5 + q.mesh.userData.ph) * 0.25; }
  for (const s of stackers) { const L = s.mesh.userData.limbs; const k = Math.sin(t * 3 + s.mesh.position.x); L.A1.rotation.x = -1.3 + k * 0.4; L.A2.rotation.x = -1.3 - k * 0.4; }
  for (const c of traffic) {
    const tg = c.loop[c.i], p = c.car.position, dx = tg[0] - p.x, dz = tg[1] - p.z, d = Math.hypot(dx, dz), sp = c.sp * dt;
    if (d < sp) { c.i = (c.i + 1) % c.loop.length; } else { p.x += dx / d * sp; p.z += dz / d * sp; c.car.rotation.y = Math.atan2(dx, dz); }
  }
  for (const w of walkers) {
    if (!w.path.length) { planWalker(w); continue; }
    const m = w.mesh, tg = w.path[0], dx = tg.x - m.position.x, dz = tg.z - m.position.z, d = Math.hypot(dx, dz), sp = 1.1 * dt;
    if (d < sp) { w.path.shift(); } else { m.position.x += dx / d * sp; m.position.z += dz / d * sp; m.rotation.y = Math.atan2(dx, dz); }
    animLimbs(m, true);
  }
}

// =====================================================================
// ---------- self-checkouts, staff key, faults ----------
// =====================================================================
const ALCO = /wine|beer|lager|gin\b|prosecco|cider|vodka|whisky|rum\b|ale\b|fizz|merlot|rioja|sauvignon|malbec|champagne|port\b/i;
const FAULTS = {
  frozen: { label: 'Kiosk frozen – reboot it', fix: 'reboot', scr: 'SYSTEM ERROR\nPlease wait…' },
  card: { label: 'Card reader error', fix: 'card', scr: 'CARD READER\nERROR' },
  paper: { label: 'Printer out of paper', fix: 'paper', scr: 'RECEIPT PRINTER\nOUT OF PAPER' },
  age: { label: 'Age check (Challenge 25)', fix: 'age', scr: 'APPROVAL NEEDED\nAge restricted item' },
  unexpected: { label: 'Unexpected item in bagging area', fix: 'unexpected', scr: 'UNEXPECTED ITEM\nIN BAGGING AREA' },
  weight: { label: 'Weight mismatch', fix: 'weight', scr: 'PLEASE WAIT\nAssistance is on the way' },
  price: { label: 'Price query – needs override', fix: 'price', scr: 'PRICE CHECK\nAssistance needed' },
  void: { label: 'Cashier needs a void authorised', fix: 'void', scr: '' },
  refund: { label: 'Customer return / refund', fix: 'refund', scr: '' },
};
const stations = [];
let scoPool = [];
TASKS.push(['sco', 'Help customers at the self-checkouts 3 times', 3, 20], ['selfpay', 'Pay for your shopping at a self-checkout', 1, 10], ['fault', 'Fix 2 broken kiosks or tills with your staff key', 2, 15]);

function speak(text) {
  if (!settings.sound) return;
  try { if ('speechSynthesis' in window) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; u.rate = 1.05; u.volume = Math.min(1, (settings.vol ?? 0.8) + 0.2); speechSynthesis.speak(u); } } catch {}
}
function kioskBeep() { tone(1760, 0.07, 'square', 0.002 + 0.08 * (settings.vol ?? 0.8)); }

function drawKiosk(st) {
  if (!st.tex) return;
  const g = st.tex.image.getContext('2d'), w = 256, h = 192;
  const f = st.fault && FAULTS[st.fault];
  g.fillStyle = st.oos ? '#455a64' : f ? '#b71c1c' : '#eaf3ff'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, 34); g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.fillText(`Self Checkout ${st.n}`, 10, 23);
  g.fillStyle = '#ffc20e'; g.fillRect(0, 34, w, 4);
  g.textAlign = 'center'; g.fillStyle = st.oos || f ? '#fff' : '#0b1f5c';
  const lines = st.oos ? ['CLOSED', 'Please use another till'] : f ? f.scr.split('\n') : st.cust || st.player ? ['Scanning…', st.player ? 'You are using this kiosk' : 'Customer in progress'] : ['Touch the screen', 'to start'];
  g.font = 'bold 24px Arial'; g.fillText(lines[0], w / 2, 95); g.font = '16px Arial'; g.fillText(lines[1] || '', w / 2, 125);
  if (!f && !st.oos) { g.fillStyle = '#18b85a'; g.fillRect(w / 2 - 60, 145, 120, 30); g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.fillText(st.cust || st.player ? 'PAY' : 'START', w / 2, 166); }
  g.textAlign = 'left'; st.tex.needsUpdate = true;
}
function buildSCO() {
  const xs = [19.2, 21.6, 24.0, 26.4, 28.8], zs = [-6.2, -3.4, -0.6];
  const kg = new THREE.Group();
  const dark = M(0x3a3f45), white = M(0xe6e9ec), blk = M(0x15171a);
  let n = 1;
  for (const z of zs) for (const x of xs) {
    // cabinet, scanner bed, screen post, bagging scale, basket shelf, pole
    box(0.6, 0.9, 0.5, dark, x, 0.45, z, kg); box(0.62, 0.04, 0.52, M(0x2b2f35), x, 0.92, z, kg);
    box(0.36, 0.015, 0.28, blk, x, 0.945, z + 0.05, kg); box(0.3, 0.01, 0.02, M(0xd50000), x, 0.955, z + 0.05, kg);
    box(0.05, 0.42, 0.05, M(0x777777), x, 1.15, z - 0.18, kg); box(0.4, 0.3, 0.04, blk, x, 1.4, z - 0.15, kg);
    box(0.55, 0.78, 0.45, white, x + 0.62, 0.39, z, kg); box(0.5, 0.02, 0.4, M(0x9aa1a8), x + 0.62, 0.8, z, kg);
    box(0.04, 0.55, 0.04, M(0x9aa1a8), x + 0.88, 1.08, z - 0.15, kg); box(0.5, 0.03, 0.03, M(0x9aa1a8), x + 0.62, 1.34, z - 0.15, kg);
    box(0.4, 0.35, 0.4, white, x - 0.55, 0.18, z, kg);
    box(0.08, 0.14, 0.03, M(0x222222), x + 0.33, 1.05, z + 0.18, kg);
    const pole = cyl(0.025, 0.025, 1.4, M(0x9aa1a8), 6, kg); pole.position.set(x - 0.3, 1.6, z - 0.22);
    addCol(x + 0.05, z, 1.55, 0.55);
    const tex = canvasTex(256, 192, () => {});
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.27), new THREE.MeshBasicMaterial({ map: tex })); scr.position.set(x, 1.4, z - 0.125); scr.rotation.x = -0.25; scene.add(scr);
    const light = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 10), B(0x1b5e20)); light.position.set(x - 0.3, 2.35, z - 0.22); scene.add(light);
    if (!LOW) { const num = textPanel(0.22, 0.22, String(n), { bg: '#0b1f5c' }, 64); num.position.set(x - 0.3, 2.12, z - 0.19); scene.add(num); }
    const st = { kind: 'sco', n, x, z, fault: null, cust: null, custT: 0, oos: false, susp: false, tex, light, player: false };
    stations.push(st); drawKiosk(st);
    addI({ pos: V(x, 1, z + 0.8), r: 1.25, prio: () => st.fault ? 1.5 : 0.3,
      label: () => st.fault ? `🔑 Fix SCO ${st.n}: ${FAULTS[st.fault].label}` : st.oos ? `🔑 SCO ${st.n} is out of service (staff menu)` : inv.bag.length && !st.cust ? `Use self-checkout ${st.n} (${inv.bag.length} items) 🛒` : `🔑 Staff menu – SCO ${st.n}`,
      use: () => (st.fault || st.oos || !inv.bag.length || st.cust) ? openStaff(st) : openSCO(st) });
    n++;
  }
  scene.add(mergeGroup(kg));
  // attendant podium
  const pg = new THREE.Group(); box(0.6, 1.05, 0.45, M(0x0b1f5c), 31.2, 0.52, -3.4, pg); box(0.7, 0.05, 0.55, M(0x2f3338), 31.2, 1.07, -3.4, pg); scene.add(mergeGroup(pg)); addCol(31.2, -3.4, 0.7, 0.55);
  const pt = canvasTex(256, 160, () => {}); world.podTex = pt;
  const ps = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.31), new THREE.MeshBasicMaterial({ map: pt })); ps.position.set(31.2, 1.25, -3.25); ps.rotation.x = -0.6; scene.add(ps);
  hang(textPanel(3.2, 0.6, 'SELF CHECKOUT', { bg: '#2ab4ea', fg: '#0b1f5c', px: 0.6 }), 24, CEIL - 1.6, -7.6);
  addI({ pos: V(31.2, 1, -2.6), r: 1.4, label: () => 'Check the self-checkout podium 🖥', use: () => {
    const need = stations.filter(s => s.fault); say(need.length ? '🖥 Needs help: ' + need.map(s => `${s.kind === 'sco' ? 'SCO' : 'Till'} ${s.n} (${FAULTS[s.fault].label})`).join(' · ') : '🖥 All self-checkouts running fine ✔', 4000);
  } });
  // staffed tills as stations too (faults: paper, card, void, refund)
  for (const sg of signs) if (sg.x !== undefined) {
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), B(0x553300)); light.position.set(sg.x - 0.46, 2.62, -2.3); scene.add(light);
    const st = { kind: 'till', n: sg.n, x: sg.x, z: -0.55, sg, fault: null, light, oos: false, susp: false };
    stations.push(st);
    addI({ pos: V(sg.x + 0.5, 1, 0.5), r: 1.1, prio: () => st.fault ? 1.5 : -0.4, label: () => st.fault ? `🔑 Fix Till ${st.n}: ${FAULTS[st.fault].label}` : `🔑 Staff menu – Till ${st.n}`, use: () => openStaff(st) });
  }
  stations.push({ kind: 'mytill', n: TILL_NO, x: 0, z: -0.5, fault: null });
  // a pool of AI shoppers for the kiosks
  for (let i = 0; i < (LOW ? 3 : 10); i++) { const p = buildPerson(); const b = makeBasketMesh(); b.position.set(0.3, 0.62, 0.1); p.add(b); p.visible = false; scene.add(p); scoPool.push(p); }
  X.scoSpawnT = 3; X.faultT = rand(25, 45);
  drawPodium();
}
function drawPodium() {
  if (!world.podTex) return; const g = world.podTex.image.getContext('2d');
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, 256, 160); g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.fillText('SCO ATTENDANT', 8, 18);
  stations.filter(s => s.kind === 'sco').forEach((s, i) => { const x = 8 + (i % 5) * 49, y = 30 + Math.floor(i / 5) * 42; g.fillStyle = s.oos ? '#607d8b' : s.fault ? '#ff7a00' : s.cust ? '#18b85a' : '#cfd8dc'; g.fillRect(x, y, 44, 36); g.fillStyle = '#0b1f5c'; g.font = 'bold 16px Arial'; g.fillText(String(s.n), x + 14, y + 24); });
  world.podTex.needsUpdate = true;
}
function setFault(st, f, silent) {
  st.fault = f; drawKiosk(st); drawPodium();
  if (f && !silent) { tone(1046, 0.12, 'sine', 0.08); tone(784, 0.18, 'sine', 0.08, 0.14); say(`🔔 ${st.kind === 'sco' ? 'Self-checkout' : 'Till'} ${st.n}: ${FAULTS[f].label} – walk over and use your 🔑 staff key`, 3500); }
}
// ---- AI customers + random faults ----
function updateSCO(dt) {
  const t = now() / 1000;
  for (const st of stations) {
    if (st.light) {
      const c = st.oos ? 0x8b0000 : st.fault ? (Math.floor(t * 3) % 2 ? (st.kind === 'sco' ? 0xff9100 : 0xffb300) : 0x332200) : st.kind === 'sco' ? (st.cust || st.player ? 0x00e676 : 0x1b5e20) : 0x553300;
      st.light.material.color.setHex(c);
    }
    if (st.kind !== 'sco' || !st.cust) continue;
    st.custT -= dt; animLimbs(st.cust, false);
    if (!st.fault && !st.evented && st.custT < st.evAt) { st.evented = true; if (Math.random() < 0.45) setFault(st, pick(['age', 'unexpected', 'weight', 'age', 'price'])); }
    if (st.fault && ['age', 'unexpected', 'weight', 'price'].includes(st.fault)) { st.wait = (st.wait || 0) + dt; if (st.wait > 45) { say(`😠 Customer at SCO ${st.n} gave up waiting`); setFault(st, null); releaseCust(st); continue; } }
    else if (st.custT <= 0 && !st.fault) { kioskBeep(); releaseCust(st); }
  }
  if (X.evac || X.closed) return;
  X.scoSpawnT -= dt;
  if (X.scoSpawnT <= 0) {
    X.scoSpawnT = LOW ? rand(8, 14) : rand(3, 7);
    const free = stations.filter(s => s.kind === 'sco' && !s.cust && !s.player && !s.oos && !s.fault);
    const p = scoPool.find(p => !p.visible);
    if (free.length && p) { const st = pick(free); p.visible = true; p.position.set(st.x, 0, st.z + 0.75); p.rotation.y = Math.PI; st.cust = p; st.custT = rand(14, 26); st.evAt = rand(4, st.custT - 3); st.evented = false; st.wait = 0; drawKiosk(st); drawPodium(); }
  }
  X.faultT -= dt;
  if (X.faultT <= 0) {
    X.faultT = rand(35, 70);
    const cand = stations.filter(s => (s.kind === 'sco' || (s.kind === 'till' && s.sg.open)) && !s.fault && !s.oos && !s.player);
    if (cand.length) { const st = pick(cand); setFault(st, st.kind === 'sco' ? pick(['frozen', 'card', 'paper']) : pick(['paper', 'card', 'void', 'refund'])); }
  }
}
function releaseCust(st) { if (st.cust) st.cust.visible = false; st.cust = null; st.wait = 0; drawKiosk(st); drawPodium(); }

// ---- staff key menu ----
let staffSt = null;
function openStaff(st) {
  staffSt = st || stations.find(s => s.kind === 'mytill');
  const s = staffSt, name = s.kind === 'sco' ? `Self-checkout ${s.n}` : `Till ${s.n}${s.kind === 'mytill' ? ' (yours)' : ''}`;
  $('#stTitle').textContent = '🔑 Staff menu – ' + name;
  const need = s.fault ? FAULTS[s.fault] : s.kind === 'mytill' && X.ageLock ? { label: 'Age check needed', fix: 'age' } : null;
  const el = $('#stStatus'); el.className = 'stStatus' + (need ? ' need' : '');
  el.textContent = need ? `⚠️ ${need.label}` : s.oos ? '🚫 Out of service' : s.susp ? '⏸ Transaction suspended' : s.cust ? '🙂 Customer scanning – all OK' : '✔ No problems';
  document.querySelectorAll('#stGrid button').forEach(b => b.classList.toggle('hot', !!need && b.dataset.a === need.fix));
  $('#stCard').classList.toggle('hidden', s.kind === 'mytill' || !!X.scoSigned); if (s.kind !== 'mytill' && !X.scoSigned) { el.textContent = '🪪 Staff mode locked – scan your staff barcode'; el.className = 'stStatus need'; }
  tone(2200, 0.05, 'square', 0.05); openModal('staff');
}
$('#keyChip').onclick = () => { ac(); if (S.mode === 'walk') { let best = null, bd = 3; for (const s of stations) { if (s.kind === 'mytill') continue; const d = Math.hypot(s.x - player.pos.x, s.z - player.pos.z); if (d < bd) { bd = d; best = s; } } if (!best) return say('🔑 Your staff key works at any till or self-checkout – walk up to one'); openStaff(best); } else openStaff(); };
$('#stClose').onclick = () => { closeModal(); if (scoSt && staffSt === scoSt && !scoS.paid) { scoRefresh(); openModal('sco'); } };
function fixed(st, msg) {
  setFault(st, null, true); st.wait = 0; sfx.coin(); addCoins(3); task('fault'); if (st.kind === 'sco') task('sco');
  say(`✔ ${msg}`); $('#stStatus').textContent = '✔ ' + msg; $('#stStatus').className = 'stStatus';
  document.querySelectorAll('#stGrid button').forEach(b => b.classList.remove('hot'));
  if (st.kind === 'sco') speak('Thank you. Please continue.');
  if (st === scoSt) scoRefresh();
}
$('#stGrid').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !staffSt) return; ac();
  const a = b.dataset.a, st = staffSt; if (st.kind !== 'mytill' && !X.scoSigned) { sfx.buzz(); $('#stStatus').textContent = '🪪 Scan your staff barcode first'; $('#stStatus').className = 'stStatus need'; return; } tone(1500, 0.04, 'square', 0.05);
  const want = st.fault && FAULTS[st.fault].fix;
  if (a === 'oos') { st.oos = !st.oos; if (st.oos) releaseCust(st); drawKiosk(st); drawPodium(); if (st.kind === 'till') setOtherTill(st.sg, !st.oos && st.sg.open); if (st.kind === 'mytill') setOpen(!st.oos); say(st.oos ? `🚫 ${st.kind === 'sco' ? 'SCO' : 'Till'} ${st.n} signed out of service` : `✔ Back in service`); return openStaff(st); }
  if (want && a === want) {
    if (a === 'reboot') { say(`🔄 Rebooting SCO ${st.n}…`); tone(300, 0.4, 'sine', 0.06); setTimeout(() => fixed(st, `SCO ${st.n} rebooted and working`), 2500); return; }
    if (a === 'paper') { noise(0.6, 0.06); return fixed(st, 'New paper roll fitted 🧻'); }
    return fixed(st, { card: 'Card reader reset 💳', age: 'Age check approved 🔞✔', unexpected: 'Unexpected item cleared 🛍', weight: 'Weight override done ⚖️', price: 'Price overridden 🏷', void: 'Void authorised ❌', refund: 'Refund processed ↩️' }[a]);
  }
  // our own till: real actions
  if (st.kind === 'mytill') {
    const c = current();
    if (a === 'age' && X.ageLock) { X.ageLock = false; sfx.coin(); say('🔞 Age check approved – carry on scanning'); return openStaff(st); }
    if (a === 'void') { voidLast(); return say('❌ Last item voided'); }
    if (a === 'voidall') { if (!c || !c.lines.some(l => !l.void && !l.voided)) return say('Nothing to void'); for (let k = 0; k < 40 && c.lines.some(l => !l.void && !l.voided); k++) voidLast(); return say('🗑 Whole basket voided'); }
    if (a === 'refund') { if (!S.lastSale) return say('No recent sale to refund'); say(`↩️ Refunded ${money(S.lastSale)}`); S.lastSale = 0; sfx.till(); return; }
    if (a === 'nosale') { sfx.till(); noise(0.3, 0.1); return say('💷 No sale – drawer open'); }
    if (a === 'suspend') { X.suspended = !X.suspended; return say(X.suspended ? '⏸ Transaction suspended – scanning paused' : '▶ Transaction resumed'); }
    if (a === 'price') { const l = c && [...c.lines].reverse().find(l => !l.void && !l.voided); if (!l) return say('Nothing to override'); const np = Math.round(l.price * 0.8); c.lines.push({ name: 'PRICE OVR ' + l.name, price: np - l.price, void: true }); drawScreen(); updateHUD(); return say(`🏷 Price override: ${l.name} now ${money(np)}`); }
    return say('Not needed on a staffed till 🙂');
  }
  if (a === 'nosale') { sfx.till(); return say(st.kind === 'sco' ? '💷 Cash unit opened for a check' : `💷 Till ${st.n} drawer opened`); }
  if (a === 'suspend') { st.susp = !st.susp; return say(st.susp ? '⏸ Transaction suspended' : '▶ Transaction resumed'); }
  if (a === 'voidall' && st.cust) { releaseCust(st); return say(`🗑 Basket voided – customer at SCO ${st.n} starts again`); }
  if (st.fault) { sfx.buzz(); return say(`That won't fix it – the problem is: ${FAULTS[st.fault].label}`); }
  say(st === scoSt ? 'Done 👍' : 'Nothing to do here – everything is fine ✔');
});

// ---- the player using a self-checkout ----
let scoSt = null; const scoS = { queue: [], lines: [], block: null, paid: false };
function openSCO(st) {
  if (scoSt === st && !scoS.paid) { scoRefresh(); openModal('sco'); return; }
  if (scoSt && scoSt !== st) { scoSt.player = false; drawKiosk(scoSt); }
  scoSt = st; st.player = true; drawKiosk(st); drawPodium();
  scoS.queue = inv.bag.slice(); scoS.lines = []; scoS.block = null; scoS.paid = false;
  $('#scoTitle').textContent = `Self Checkout ${st.n}`; scoMsg('Please scan your first item', ''); scoRefresh(); openModal('sco');
  speak('Please scan your first item, or press start.');
}
function scoMsg(t, cls) { const m = $('#scoMsg'); m.textContent = t; m.className = 'scoMsg ' + (cls || ''); }
function scoRefresh() {
  const tot = scoS.lines.reduce((s, l) => s + l.price, 0);
  $('#scoTotal').textContent = money(tot);
  $('#scoList').innerHTML = scoS.lines.map(l => `<li><span>${l.name}</span><b>${money(l.price)}</b></li>`).join('') || '<li><span>No items yet</span></li>';
  if (scoSt && scoSt.fault) { scoS.block = scoSt.fault; scoMsg(FAULTS[scoSt.fault].scr.replace('\n', ' – ') + ' (use 🔑)', 'warn'); }
  else if (scoS.block && scoS.block !== 'paying') { scoS.block = null; scoMsg('Thank you – please continue', 'ok'); }
  $('#scoScan').disabled = !scoS.queue.length || !!scoS.block || scoS.paid;
  $('#scoPay').disabled = !scoS.lines.length || !!scoS.block || scoS.paid;
}
$('#scoScan').onclick = () => {
  ac(); if (scoS.block || !scoS.queue.length) return;
  const d = scoS.queue.shift(); kioskBeep();
  scoS.lines.push({ name: d.name, price: d.p || 0 }); task('scan');
  if (ALCO.test(d.name)) { setFault(scoSt, 'age', true); speak('Approval needed. Please wait for a member of staff.'); }
  else if (Math.random() < 0.1) { setFault(scoSt, 'unexpected', true); speak('Unexpected item in the bagging area.'); }
  else { scoMsg(`${d.name} – ${money(d.p || 0)}  · Please place the item in the bagging area`, ''); if (Math.random() < 0.3) speak('Please place the item in the bagging area.'); }
  scoRefresh();
};
$('#scoRemove').onclick = () => { if (scoSt && scoSt.fault === 'unexpected') { setFault(scoSt, null, true); speak('Thank you.'); scoMsg('Item removed – please continue', 'ok'); } else scoMsg('Nothing to remove', ''); scoRefresh(); };
$('#scoHelp').onclick = () => { closeModal(); openStaff(scoSt); };
$('#scoPay').onclick = () => {
  ac(); if (scoS.block || !scoS.lines.length) return;
  if (scoS.queue.length) { scoMsg(`You still have ${scoS.queue.length} item(s) to scan!`, 'warn'); speak('Please scan all of your items.'); return; }
  scoS.block = 'paying'; scoMsg('💳 Insert, tap or swipe your card…', ''); speak('Please insert, tap or swipe your card.');
  $('#scoPay').disabled = $('#scoScan').disabled = true;
  setTimeout(() => {
    if (Math.random() < 0.12) { scoS.block = null; setFault(scoSt, 'card', true); speak('Card reader error. Assistance is on the way.'); scoRefresh(); return; }
    tone(1318, 0.08, 'sine', 0.1); tone(1760, 0.12, 'sine', 0.1, 0.1);
    const tot = scoS.lines.reduce((s, l) => s + l.price, 0);
    scoMsg(`✔ Approved ${money(tot)} – printing receipt 🧾`, 'ok'); noise(0.5, 0.05); speak('Thank you for shopping with us. Please take your receipt.');
    scoS.paid = true; inv.bag = []; if (inv.carryObj && inv.carryObj.userData.fill) {} updateInvHUD(); task('selfpay'); addCoins(5);
    scoS.block = null; $('#scoPay').disabled = $('#scoScan').disabled = true;
  }, 1600);
};
$('#scoClose').onclick = () => { if (scoSt) { scoSt.player = false; drawKiosk(scoSt); drawPodium(); } scoSt = null; closeModal(); };

// walking lanyard key on the camera
function buildLanyard() {
  const g = new THREE.Group(); const strap = box(0.008, 0.1, 0.003, M(0x0b1f5c), 0, 0.04, 0, g);
  const key = box(0.03, 0.05, 0.004, M(0xffc20e), 0, -0.04, 0, g); const card = box(0.05, 0.035, 0.003, M(0xffffff), 0.03, -0.01, 0.002, g);
  g.position.set(-0.2, -0.36, -0.55); g.rotation.z = 0.2; camera.add(g); world.lanyard = g;
}

// =====================================================================
// ---------- fire alarm, closing time, sound unlock, version ----------
// =====================================================================
const VERSION = 'v7.2 · Run, Free mode, Customer mode, staff SCO · 27 Nov 2026';
function buildFireAlarm() {
  const pts = [[-10.2, 4.85, Math.PI], [STORE.x1 - 0.05, -6, -Math.PI / 2], [STORE.x0 + 0.05, -6, Math.PI / 2], [-2.6, SHOP_Z0 + 0.12, 0]];
  for (const [x, z, ry] of pts) {
    const cp = box(0.14, 0.14, 0.05, M(0xd50000), x, 1.4, z, scene); cp.rotation.y = ry;
    const gl = box(0.09, 0.09, 0.01, B(0xffffff), x + Math.sin(ry) * 0.03, 1.4, z + Math.cos(ry) * 0.03, scene); gl.rotation.y = ry;
    addI({ pos: V(x + Math.sin(ry) * 0.7, 1.4, z + Math.cos(ry) * 0.7), r: 1.3, label: () => X.evac ? 'Fire panel: SILENCE & RESET alarm 🔕' : 'Break glass – FIRE ALARM 🔥', use: () => X.evac ? resetAlarm() : fireAlarm() });
  }
  // strobes
  const sp = []; for (let x = -34; x <= 34; x += LOW ? 17 : 8.5) for (const z of [-30, -12, 2]) sp.push([x, z]);
  const st = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0x550000 }), sp.length);
  sp.forEach(([x, z], i) => { mtx.makeTranslation(x, CEIL - 0.6, z); st.setMatrixAt(i, mtx); }); scene.add(st); world.strobes = st;
}
let sirenT = null;
function fireAlarm() {
  if (X.evac) return; ac(); X.evac = true; X.evacT = 0;
  const bn = $('#banner'); bn.textContent = '🔥 FIRE ALARM – evacuate! Reset it at any red call point'; bn.classList.remove('hidden');
  clearInterval(sirenT); let k = 0; sirenT = setInterval(() => { if (!document.hidden) tone(k++ % 2 ? 880 : 660, 0.45, 'square', 0.04 * (settings.vol ?? 0.8) + 0.01); }, 500);
  setTimeout(() => speak('Attention please. An emergency has been reported. Please leave the building by the nearest exit.'), 600);
  if (S.open) setOpen(false);
  for (const s of shoppers) { s.path = [V(s.mesh.position.x, 0, -6.8), V(-8.8, 0, -6.8), V(-8.8, 0, 3), V(-8.8, 0, 9)]; s.evac = true; }
  for (const st of stations) if (st.cust) releaseCust(st);
  say('🔥 Fire alarm! Everyone heads for the exit…', 3000);
}
function resetAlarm() {
  if (!X.evac) return; X.evac = false; clearInterval(sirenT); sirenT = null;
  $('#banner').classList.add('hidden'); tone(1200, 0.15, 'sine', 0.1);
  for (const s of shoppers) { s.evac = false; s.mesh.visible = true; s.path = []; s.mesh.position.set(pick(LANES), 0, rand(-25, -9)); }
  if (world.strobes) world.strobes.material.color.setHex(0x550000);
  say('🔕 Alarm silenced and reset – false alarm! Customers are coming back in.'); task('fire');
}
TASKS.push(['fire', 'Deal with a fire alarm (reset it)', 1, 10], ['close', 'Close the store for the night', 1, 10]);
function closeStore() {
  if (X.closed || X.closing) return; X.closing = true; ac();
  tone(659, 0.35, 'sine', 0.15); tone(523, 0.5, 'sine', 0.15, 0.38);
  setTimeout(() => speak('Customer announcement. The store will be closing in five minutes. Please make your way to the checkouts.'), 900);
  say('📢 “The store will be closing in 5 minutes…”', 4000);
  setTimeout(() => {
    X.closing = false; X.closed = true; X.doorMode = 'locked';
    if (S.open) setOpen(false);
    for (const s of shoppers) { s.path = [V(s.mesh.position.x, 0, -6.8), V(-8.8, 0, -6.8), V(-8.8, 0, 3), V(-8.8, 0, 9)]; s.evac = true; }
    for (const st of stations) { if (st.cust) releaseCust(st); }
    hemi.intensity = 1.1; world.strip.material.color.setHex(0x9a9a9a); if (X.ready6) setTimeout(() => setShutters(true), 4000);
    const bn = $('#banner'); bn.textContent = '🌙 Store closed for the night – 🧰 Controls → Open store'; bn.classList.remove('hidden');
    say('🌙 Doors locked – goodnight! Open again from 🧰 → Controls.', 4000); task('close');
  }, 12000);
}
function openStore() {
  if (X.ready6) setShutters(false); X.closed = false; X.doorMode = 'auto'; hemi.intensity = world.lightsOn ? 2.2 : 0.35; world.strip.material.color.setHex(0xffffff);
  for (const s of shoppers) { s.evac = false; s.mesh.visible = true; s.path = []; s.mesh.position.set(pick(LANES), 0, rand(-25, -9)); }
  $('#banner').classList.add('hidden'); say('☀️ Good morning! The store is open – scan your staff card to open Till 3 🪪');
}
function updateMisc(dt) {
  UI.t -= dt; if (UI.t <= 0) { UI.t = LOW ? 1.2 : 0.5; if (S.mode === 'till' && X.ready2) drawScreen(); }
  if (X.evac && world.strobes) world.strobes.material.color.setHex(Math.floor(now() / 180) % 2 ? 0xff1744 : 0x550000);
  // evacuating / closing shoppers disappear once outside
  for (const s of shoppers) if (s.evac && s.mesh.position.z > 8) s.mesh.visible = false;
  if (world.lanyard) world.lanyard.visible = S.mode === 'walk' && !X.drone;
}
// iPhone sound: unlock on every gesture, play through the silent switch, resume after interruptions
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  const a = ac(); if (!a) return;
  if (a.state !== 'running') a.resume().catch(() => {});
  if (!SND.unlocked) { SND.unlocked = true; const b = a.createBuffer(1, 1, 22050), s = a.createBufferSource(); s.buffer = b; s.connect(a.destination); s.start(0); }
}
for (const ev of ['pointerdown', 'touchend', 'keydown', 'click']) addEventListener(ev, unlockAudio, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden && SND.ac && SND.ac.state !== 'running') SND.ac.resume().catch(() => {}); });
for (const id of ['#verLabel', '#verLabel2']) { const el = $(id); if (el) el.textContent = VERSION; }
buildClutter(); buildCeilingDetail(); buildQueues(); buildStackers(); buildTraffic(); buildSCO(); buildLanyard(); buildFireAlarm();
Object.assign(window.__game, { stations, openStaff, openSCO, fireAlarm, resetAlarm, closeStore, openStore, setFault, shoppers });

function updateCrowdSafe(dt) { updateCrowd(dt); updateSCO(dt); updateMisc(dt); if (X.ready3) updateCard(dt); if (X.ready4) { updateDayNight(dt); updateWeather(dt); } if (X.ready5) updateMore(dt); }

// =====================================================================
// ---------- physical 3D till keyboard (PrehKeyTec-style POS keyboard) ----------
// =====================================================================
const KB = { u: 0.024, keys: [], group: null, base: null, lock: null, keyMesh: null, pos: new THREE.Vector3(0.37, DESK_Y + 0.012, -0.21) };
// [col, row, w, h, label, colour, action, manager?]
const KB_LAYOUT = (() => {
  const K = [], blk = 'k', org = 'o', red = 'r', grey = 'g', lb = 'b', grn = 'n', wht = 'w';
  K.push([0, 0, 1, 1, 'RECEIPT\nFEED', blk, 'feed'], [1, 0, 2, 1, 'CANCEL', org, 'cancel'], [3, 0, 1, 1, 'CARD /\nCASHBACK', blk, 'cashback'], [4, 0, 1, 1, 'GIFT\nCARD', blk, 'gift']);
  [['VOID', 'void'], ['ERROR\nCORRECT', 'errcorr'], ['REFUND', 'refund', 1], ['PRICE\nCHECK', 'price'], ['SUSPEND', 'suspend']].forEach(([l, a, m], i) => K.push([5 + i, 0, 1, 1, l, red, a, m]));
  K.push([0, 1, 1, 1, 'CARD\nPAYMENT', blk, 'card'], [0, 2, 1, 1, 'CODE', blk, 'code'], [0, 3, 1, 1, 'STAFF\nSALE', blk, 'staffsale'], [0, 4, 1, 1, 'NO\nSALE', blk, 'nosale'], [0, 5, 1, 1, 'LOGOFF', blk, 'sign']);
  K.push([1, 1, 1, 2, 'CASH', lb, 'cash'], [1, 3, 1, 1, 'ITEM\nZERO VAT', grn, 'zerovat'], [1, 4, 1, 1, 'ITEM\nSTD VAT', grn, 'stdvat'], [1, 5, 1, 1, 'SUB\nTOTAL', lb, 'subtotal']);
  K.push([2, 1, 1, 1, 'BAG\n10p', blk, 'bag'], [2, 2, 1, 1, 'ROUND\nUP', blk, 'round'], [2, 3, 1, 1, '', blk, 'blank'], [2, 4, 1, 1, '', blk, 'blank'], [2, 5, 1, 1, '', blk, 'blank']);
  K.push([3, 1, 2, 1, 'QUANTITY', blk, 'qty'], [5, 1, 1, 1, 'CLEAR', org, 'clear']);
  ['7', '8', '9', '4', '5', '6', '1', '2', '3'].forEach((d, i) => K.push([3 + (i % 3), 2 + Math.floor(i / 3), 1, 1, d, grey, d]));
  K.push([3, 5, 2, 1, '0', grey, '0'], [5, 5, 1, 1, '00', grey, '00']);
  K.push([6, 1, 2, 1, '', blk, 'blank'], [6, 2, 2, 1, '', blk, 'blank'], [6, 3, 2, 2, 'ENTER\n/\nTOTAL', wht, 'enter'], [6, 5, 2, 1, '', blk, 'blank']);
  K.push([8, 1, 1, 1, 'AGE\nOK 🔒', blk, 'ageok', 1], [8, 2, 1, 1, 'VOID\nALL 🔒', blk, 'voidall', 1], [8, 3, 1, 1, 'PRICE\nOVR 🔒', blk, 'priceovr', 1], [8, 4, 1, 1, '', blk, 'blank'], [8, 5, 1, 1, '', blk, 'blank']);
  K.push([9, 1, 1, 1, 'MANA-\nGER 🔒', blk, 'manager', 1], [9, 2, 1, 1, '', blk, 'blank'], [9, 3, 1, 1, '', blk, 'blank'], [9, 4, 1, 1, '', blk, 'blank'], [9, 5, 1, 1, '', blk, 'blank']);
  return K;
})();
const KB_COL = { k: ['#1c1c1e', '#ffffff'], o: ['#ff7a00', '#111111'], r: ['#d32f2f', '#ffffff'], g: ['#a7acb1', '#111111'], b: ['#7ec8f0', '#0b1f5c'], n: ['#43a047', '#ffffff'], w: ['#f5f5f5', '#111111'] };
function buildKeyboard() {
  const u = KB.u, G = new THREE.Group(); KB.group = G;
  const cols = 10, rows = 6, W = cols * u + 0.05, D = rows * u + 0.03;
  // base, card swipe slot, key lock, brand text
  const base = box(W, 0.022, D, M(0x121214), 0, 0, 0, G); KB.base = base;
  box(0.012, 0.03, D - 0.02, M(0x26262a), W / 2 - 0.018, 0.016, 0.0, G);
  box(0.003, 0.031, D - 0.03, M(0x000000), W / 2 - 0.018, 0.017, 0.0, G);
  const lock = cyl(0.008, 0.008, 0.01, M(0xb0b4b8), 14, G); lock.position.set(W / 2 - 0.018, 0.035, -D / 2 + 0.002); KB.lock = lock;
  const km = new THREE.Group(); box(0.004, 0.02, 0.003, M(0xffc20e), 0, 0.012, 0, km); box(0.014, 0.012, 0.003, M(0x0b1f5c), 0, 0.027, 0, km); km.position.copy(lock.position); km.visible = false; G.add(km); KB.keyMesh = km;
  const brand = textPanel(0.07, 0.012, 'PrehKeyTec', { bg: '#121214', fg: '#c8c8c8', font: 'italic bold' }, 256); brand.rotation.x = -Math.PI / 2; brand.position.set(-W / 2 + 0.045, 0.0115, -D / 2 + 0.008); G.add(brand);
  // key-top atlas
  const CELL = 96, atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = 1024; const g = atlas.getContext('2d');
  let ax = 0, ay = 0, rowH = 0; const cells = [];
  for (const k of KB_LAYOUT) {
    const pw = k[2] * CELL, ph = k[3] * CELL;
    if (ax + pw > 1024) { ax = 0; ay += rowH; rowH = 0; }
    cells.push([ax, ay, pw, ph]);
    const [bg, fg] = KB_COL[k[5]];
    g.fillStyle = bg; g.fillRect(ax, ay, pw, ph);
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(ax + 6, ay + 6, pw - 12, 4);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = k[4].split('\n'); const big = /^\d+$/.test(k[4]);
    const fs = big ? 52 : lines.length > 2 ? 17 : 19; g.font = `bold ${fs}px Arial`;
    lines.forEach((l, i) => g.fillText(l, ax + pw / 2, ay + ph / 2 + (i - (lines.length - 1) / 2) * (fs + 3)));
    ax += pw; rowH = Math.max(rowH, ph);
  }
  const tex = new THREE.CanvasTexture(atlas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = LOW ? 1 : 4;
  const mat = new THREE.MeshLambertMaterial({ map: tex });
  const x0 = -W / 2 + 0.012, z0 = -D / 2 + 0.018;
  KB_LAYOUT.forEach((k, i) => {
    const [c, r, w, h] = k, [cx, cy, cw, ch] = cells[i];
    const geo = new THREE.BoxGeometry(w * u - 0.003, 0.012, h * u - 0.003);
    const uv = geo.attributes.uv;
    for (let v = 0; v < uv.count; v++) {
      if (v >= 8 && v < 12) { uv.setXY(v, (cx + uv.getX(v) * cw) / 1024, 1 - (cy + (1 - uv.getY(v)) * ch) / 1024); }
      else uv.setXY(v, (cx + 3) / 1024, 1 - (cy + 3) / 1024);
    }
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x0 + (c + w / 2) * u, 0.016, z0 + (r + h / 2) * u); m.userData.key = k; m.userData.y0 = 0.016;
    G.add(m); KB.keys.push(m);
  });
  G.position.copy(KB.pos); G.rotation.x = 0.1; scene.add(G);
}
function kbClick() { tone(2600, 0.012, 'square', 0.03 + 0.04 * (settings.vol ?? 0.8)); tone(900, 0.02, 'triangle', 0.03); }
function pressKey(m) {
  const k = m.userData.key; kbClick(); vib(8);
  m.position.y = m.userData.y0 - 0.006; setTimeout(() => { m.position.y = m.userData.y0; }, 120);
  if (k[7] && !X.keyIn) { sfx.buzz(); kpShow('MANAGER KEY REQUIRED 🔑'); say('🔒 Turn the staff key in the lock (top right of the keyboard) first'); return; }
  kbAction(k[6]);
}
function kbAction(a) {
  const c = current();
  if (/^\d+$/.test(a)) return kpPress(a);
  switch (a) {
    case 'clear': return kpPress('clear');
    case 'code': return kpPress('plu');
    case 'qty': return kpPress('qty');
    case 'void': case 'errcorr': return kpPress('void');
    case 'price': return kpPress('price');
    case 'nosale': return kpPress('nosale');
    case 'refund': return kpPress('refund');
    case 'bag': return kpPress('bag');
    case 'round': return kpPress('round');
    case 'feed': return kpPress('receipt');
    case 'sign': return kpPress('sign');
    case 'enter': return kpPress(X.kbBuf ? 'enter' : 'total');
    case 'blank': return;
    case 'cancel': X.kbBuf = ''; X.qty = 1; return kpShow('ENTRY CANCELLED');
    case 'suspend': X.suspended = !X.suspended; return kpShow(X.suspended ? 'TRANSACTION SUSPENDED ⏸' : 'TRANSACTION RESUMED ▶');
    case 'subtotal': if (!c || !c.lines.length) return kpShow('NO ITEMS'); kpShow(`SUBTOTAL ${money(custTotal(c))} · ${custCount(c)} ITEMS`); return say(`Subtotal ${money(custTotal(c))}`);
    case 'cash': case 'card': case 'cashback': case 'gift': {
      if (!c || !readyForTotal()) { sfx.buzz(); return kpShow(c && c.toLoad.length ? 'WAIT – CUSTOMER STILL UNLOADING' : 'NOTHING TO PAY'); }
      c.pay = a === 'cash' ? 'cash' : 'card';
      if (a === 'cashback') say('💳 Card + £10 cashback – hand over a £10 note 💷');
      if (a === 'gift') say('🎁 Gift card – balance covers it!');
      kpShow({ cash: 'CASH PAYMENT', card: 'CARD PAYMENT', cashback: 'CARD + CASHBACK £10', gift: 'GIFT CARD' }[a]);
      return pressTotal();
    }
    case 'zerovat': case 'stdvat': {
      const p = parseInt(X.kbBuf, 10); X.kbBuf = '';
      if (!p) return kpShow('TYPE A PRICE IN PENCE FIRST');
      return addManualLine(a === 'zerovat' ? 'Misc item (0% VAT)' : 'Misc item (20% VAT)', p);
    }
    case 'staffsale': {
      if (!c || !c.lines.length) return kpShow('NO ITEMS');
      if (c.staffSale) return kpShow('STAFF DISCOUNT ALREADY ON');
      c.staffSale = true; const d = -Math.round(custTotal(c) * 0.1); c.lines.push({ name: 'STAFF DISCOUNT 10%', price: d, void: true });
      drawScreen(); updateHUD(); return kpShow(`STAFF SALE ${money(d)}`);
    }
    case 'ageok': if (!X.ageLock) return kpShow('NO AGE CHECK PENDING'); X.ageLock = false; sfx.coin(); return kpShow('AGE CHECK APPROVED 🔞✔');
    case 'voidall': { if (!c || !c.lines.some(l => !l.void && !l.voided)) return kpShow('NOTHING TO VOID'); for (let k = 0; k < 40 && c.lines.some(l => !l.void && !l.voided); k++) voidLast(); return kpShow('WHOLE BASKET VOIDED'); }
    case 'priceovr': { const l = c && [...c.lines].reverse().find(l => !l.void && !l.voided); if (!l) return kpShow('NOTHING TO OVERRIDE'); const np = X.kbBuf ? parseInt(X.kbBuf, 10) : Math.round(l.price * 0.8); X.kbBuf = ''; c.lines.push({ name: 'PRICE OVR ' + l.name, price: np - l.price, void: true }); drawScreen(); updateHUD(); return kpShow(`PRICE OVERRIDE → ${money(np)}`); }
    case 'manager': return openStaff();
  }
}
function toggleLock() {
  X.keyIn = !X.keyIn; KB.keyMesh.rotation.y = X.keyIn ? Math.PI / 2 : 0;
  tone(X.keyIn ? 700 : 500, 0.05, 'square', 0.06); tone(X.keyIn ? 1000 : 400, 0.05, 'square', 0.06, 0.06);
  kpShow(X.keyIn ? 'MANAGER MODE 🔑' : 'MANAGER KEY REMOVED');
}
function kbHit(ray) {
  if (!KB.group) return false;
  const hits = ray.intersectObjects(KB.keys.concat([KB.base, KB.lock, KB.keyMesh]), true);
  if (view !== 'kb') { if (hits.length) { zoomKb(true); return true; } return false; }
  if (!hits.length) return true; // swallow taps in keyboard view
  const o = hits[0].object;
  let lk = o; while (lk && lk !== KB.keyMesh && lk !== KB.group) lk = lk.parent;
  if (o === KB.lock || lk === KB.keyMesh) toggleLock(); else if (o.userData.key) pressKey(o);
  return true;
}
function zoomKb(on) {
  view = on ? 'kb' : 'pov'; layout();
  $('#bMore').textContent = on ? '✖' : '⌨️';
  if (on && !X.kbHinted) { X.kbHinted = true; say('⌨️ Codes: 4011 🍌 4015 🍎 4093 🧅 4562 🥕 4072 🥔 4053 🍋 – or 100+ for any product, then CODE', 5000); }
}
buildKeyboard(); Object.assign(window.__game, { KB, kbAction, zoomKb, toggleLock });

// =====================================================================
// ---------- Till 3 rebuild: steel desk, pole-mounted Aldi-style UI, scale, printer, drawer ----------
// =====================================================================
const UI = { tab: 'Transaction', screen: 'lanes', sel: 0, regions: [], scroll: 0, t: 0 };
function steelTex(rep = 1) {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#c3c8cd'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(0, y, w, 1); }
    for (let y = 6; y < h; y += 12) for (let x = (y / 12) % 2 ? 6 : 0; x < w; x += 12) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x - 1, y - 1, 1.2, 0, 7); g.fill(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t;
}
function rebuildTill() {
  const steel = new THREE.MeshLambertMaterial({ map: steelTex(4) });
  if (!LOW) { steel.bumpMap = steel.map; steel.bumpScale = 0.8; }
  // dimpled stainless desk top + belt end + packing shelf top
  box(1.78, 0.012, 0.98, steel, 0.05, DESK_Y + 0.034, -0.58, scene).receiveShadow = !LOW;
  box(0.62, 0.012, 2.6, steel, 0.62, 0.725, -2.05, scene);
  // remove the old monitor + printer (found by position) and rebuild on a pole
  scene.children.filter(o => (o.isGroup && Math.abs(o.position.x - 0.30) < 0.01 && Math.abs(o.position.z + 0.40) < 0.01) || (o.isMesh && Math.abs(o.position.x - 0.72) < 0.01 && Math.abs(o.position.z + 0.22) < 0.01)).forEach(o => scene.remove(o));
  const px = 0.24, pz = -0.5, rot = -0.2;
  const pole = cyl(0.022, 0.022, 0.78, M(0x2b2e33), 10, scene); pole.position.set(px, DESK_Y + 0.39, pz - 0.05);
  box(0.18, 0.02, 0.14, M(0x2b2e33), px, DESK_Y + 0.045, pz - 0.05, scene);
  const mon = new THREE.Group();
  box(0.47, 0.36, 0.045, M(0x0d0e10), 0, 0, 0, mon);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.33), new THREE.MeshBasicMaterial({ map: screenTex })); scr.position.z = 0.024; mon.add(scr);
  box(0.06, 0.06, 0.04, M(0x2b2e33), 0, 0, -0.04, mon);
  mon.position.set(px, DESK_Y + 0.36, pz); mon.rotation.set(-0.12, rot, 0); scene.add(mon); world.tillScreen = scr;
  // scale / weight display on top of the pole
  const sc = new THREE.Group(); box(0.2, 0.075, 0.06, M(0x8f969d), 0, 0, 0, sc);
  const sT = canvasTex(256, 80, () => {}); world.scaleTex = sT;
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.05), new THREE.MeshBasicMaterial({ map: sT })); sm.position.z = 0.031; sc.add(sm);
  sc.position.set(px, DESK_Y + 0.72, pz - 0.02); sc.rotation.y = rot; scene.add(sc); setScale(0);
  // beige receipt printer under the screen + black cash drawer to the right
  const pr = new THREE.Group(); box(0.15, 0.1, 0.17, M(0xe9e2cf), 0, 0, 0, pr); box(0.1, 0.004, 0.01, M(0x222222), 0, 0.03, 0.086, pr);
  pr.position.set(px - 0.05, DESK_Y + 0.09, pz + 0.17); pr.rotation.y = rot; scene.add(pr); world.printerPos = pr.position.clone();
  const dr = new THREE.Group(); box(0.42, 0.11, 0.4, M(0x151618), 0, 0, 0, dr);
  const tray = new THREE.Group(); box(0.38, 0.07, 0.34, M(0x222428), 0, 0, 0, tray); for (let k = 0; k < 4; k++) box(0.07, 0.04, 0.12, M([0xd4af37, 0xc0c0c0, 0xb87333, 0x8bc34a][k]), -0.13 + k * 0.087, 0.03, -0.06, tray); for (let k = 0; k < 4; k++) box(0.08, 0.02, 0.16, M(0x81c784), -0.13 + k * 0.087, 0.03, 0.1, tray);
  tray.position.set(0, 0.0, 0.035); dr.add(tray); box(0.4, 0.04, 0.012, M(0x151618), 0, -0.02, 0.21, tray);
  dr.position.set(0.78, DESK_Y + 0.095, -0.36); dr.rotation.y = -0.35; scene.add(dr); world.drawer = tray;
  // keyboard on an angled stand to the right of the screen
  const kbg = KB.group; kbg.rotation.set(0.42, -0.55, 0, 'YXZ'); kbg.position.set(0.66, DESK_Y + 0.2, -0.12);
  const stand = box(0.06, 0.16, 0.06, M(0x2b2e33), 0.66, DESK_Y + 0.1, -0.16, scene);
  // lanyard + red key fob hanging from the key lock
  const ly = new THREE.Group();
  box(0.012, 0.16, 0.004, M(0x1f4fbf), 0.0, -0.08, 0.004, ly); box(0.012, 0.16, 0.004, M(0x1f4fbf), 0.02, -0.08, -0.004, ly);
  box(0.02, 0.035, 0.012, M(0xd50000), 0.01, -0.175, 0, ly); box(0.006, 0.025, 0.003, M(0xc0c0c0), 0.016, -0.2, 0, ly);
  KB.keyMesh.add(ly); KB.keyMesh.visible = true; KB.lanyard = ly;
  // other lanes get dark screens; green exit signs
  const oT = canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#0b2a6b'; g.fillRect(0, 0, w, 14); g.fillStyle = '#e8eef6'; g.fillRect(0, 14, w, h); g.fillStyle = '#cfe9fb'; g.fillRect(4, 18, 58, 50); for (let i = 0; i < 6; i++) { g.fillStyle = '#0b1f5c'; g.fillRect(68, 18 + i * 12, 56, 9); g.fillStyle = '#18b85a'; g.fillRect(70, 20 + i * 12, 5, 5); } });
  const oM = new THREE.MeshBasicMaterial({ map: oT });
  for (const sg of signs) if (sg.x !== undefined && (!LOW || Math.abs(sg.x) < 3)) {
    const g = new THREE.Group(); box(0.4, 0.3, 0.04, M(0x0d0e10), 0, 0, 0, g); const s = new THREE.Mesh(new THREE.PlaneGeometry(0.37, 0.27), oM); s.position.z = 0.022; g.add(s);
    const pl = cyl(0.02, 0.02, 0.4, M(0x2b2e33), 8, g); pl.position.set(0, -0.3, -0.04);
    g.position.set(sg.x + 0.25, DESK_Y + 0.36, -0.5); g.rotation.set(-0.12, -0.2, 0); scene.add(g);
  }
  const exitT = textPanel(0.9, 0.3, '🏃 EXIT ➜', { bg: '#0a8f3c', fg: '#ffffff', px: 0.7 }, 256);
  for (const [x, z, ry] of [[-8.8, 4.6, 0], [-8.8, -6.5, 0], [0, -28, 0], [-20, 4.6, 0], [20, 4.6, 0]]) { const e = exitT.clone(); e.position.set(x, CEIL - 0.9, z); e.rotation.y = ry; scene.add(e); const b = exitT.clone(); b.position.copy(e.position); b.rotation.y = ry + Math.PI; scene.add(b); }
  X.ready2 = true; drawScreen();
}
function setScale(kg) {
  const g = world.scaleTex.image.getContext('2d'); g.fillStyle = '#1b2016'; g.fillRect(0, 0, 256, 80);
  g.fillStyle = '#9cff57'; g.font = 'bold 50px monospace'; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText(kg.toFixed(3), 200, 42);
  g.font = 'bold 24px monospace'; g.fillText('kg', 246, 50); world.scaleTex.needsUpdate = true;
}
function openDrawer() { const t = world.drawer; if (!t) return; tween(0.25, k => t.position.z = 0.035 + k * 0.22, () => setTimeout(() => tween(0.4, k => t.position.z = 0.255 - k * 0.22), 2200)); }
function laneStatus(n) {
  if (n === TILL_NO) { if (!S.open) return ['Closed', 0]; const c = current(); if (X.suspended) return ['Suspended', 2]; return !c ? ['Waiting', 1] : c.phase === 'paying' ? ['Paying', 1] : c.lines.length ? ['Scanning', 1] : ['Waiting', 1]; }
  const sg = signs.find(s => s.n === n); if (!sg || !sg.open) return ['Closed', 0];
  const st = typeof stations !== 'undefined' && stations.find(s => s.kind === 'till' && s.n === n); if (st && st.fault) return ['Help needed', 2];
  const k = (now() / 1000 + n * 7.3) % 30; return [k < 18 ? 'Scanning' : k < 24 ? 'Paying' : 'Waiting', 1];
}
function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = fill; g.fill(); }
const UI_TABS = { Transaction: ['#f8bbd0', [['Item Enquiry', 'enq'], ['Spot Check', 'spot'], ['Suspend Sale', 'susp']]], Lane: ['#fff59d', [['Open Lane', 'open'], ['Close Lane', 'close'], ['Call Help', 'help']]], Admin: ['#bbdefb', [['No Sale', 'nosale'], ['Sign Off / On', 'sign'], ['Reprint Receipt', 'reprint']]], Status: ['#d1c4e9', [['Scans / min', 'spm'], ['Customers', 'served'], ['Fault Log', 'faults']]] };
function drawTillUI() {
  const c = screenTex.userData.canvas, g = screenTex.userData.g, W = c.width, H = c.height, u = W / 640; const R = UI.regions = [];
  g.save(); g.scale(u, u); g.textBaseline = 'middle';
  g.fillStyle = '#e8eef6'; g.fillRect(0, 0, 640, 480);
  // top bar
  g.fillStyle = '#0b2a6b'; g.fillRect(0, 0, 640, 40);
  drawAldiLogo(g, 8, 6, 28);
  g.textAlign = 'left'; g.font = 'bold 16px Arial'; g.fillText(`Lane ${TILL_NO} · ${S.open ? 'Signed on: Dominik' : 'Closed'}${X.keyIn ? ' · 🔑 Mgr' : ''}`, 44, 20);
  for (const [lab, x, w, act] of [['Change Screen', 392, 120, 'chg'], ['Unselect Lane', 518, 116, 'unsel']]) { rr(g, x, 7, w, 26, 6, '#dfe6ef'); g.fillStyle = '#0b1f5c'; g.font = 'bold 13px Arial'; g.textAlign = 'center'; g.fillText(lab, x + w / 2, 21); R.push({ x, y: 7, w, h: 26, act }); }
  // left panel: Your Shopping
  g.textAlign = 'left'; g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.fillText('Your Shopping', 10, 54);
  rr(g, 8, 64, 314, 170, 6, '#cfe9fb');
  const cu = current();
  if (cu && cu.phase === 'paying') {
    g.textAlign = 'center'; g.fillStyle = '#0b1f5c'; g.font = 'bold 22px Arial'; g.fillText('TOTAL TO PAY', 160, 110);
    g.fillStyle = '#d50000'; g.font = 'bold 46px Arial'; g.fillText(money(cu.total$), 160, 160); g.fillStyle = '#333'; g.font = 'bold 15px Arial'; g.fillText(cu.pay === 'card' ? 'Card – customer tapping…' : 'Cash – give change', 160, 205);
  } else if (cu && cu.lines.length) {
    const rows = cu.lines.slice(-8).reverse();
    rows.forEach((l, k) => { const y = 76 + k * 20; if (k === 0) rr(g, 12, y - 9, 274, 19, 4, '#fff3c4'); g.fillStyle = l.void || l.voided ? '#d50000' : '#111'; g.textAlign = 'left'; g.font = (k === 0 ? 'bold ' : '') + '12px Arial'; let n = l.name; if (n.length > 30) n = n.slice(0, 29) + '…'; g.fillText(n, 16, y); g.textAlign = 'right'; g.fillText(money(l.price), 282, y); });
  } else {
    g.textAlign = 'center'; g.fillStyle = '#0b1f5c'; g.font = 'bold 20px Arial'; g.fillText(S.open ? (cu ? 'Scan the first item' : 'Waiting for customers…') : 'Scan staff barcode to sign on', 150, 140);
    if (S.lastSale) { g.font = '14px Arial'; g.fillText('Last sale ' + money(S.lastSale), 150, 170); }
  }
  rr(g, 292, 70, 24, 70, 4, '#9cc9e8'); rr(g, 292, 156, 24, 70, 4, '#9cc9e8'); g.fillStyle = '#0b1f5c'; g.textAlign = 'center'; g.font = 'bold 14px Arial'; g.fillText('▲', 304, 105); g.fillText('▼', 304, 191);
  rr(g, 8, 240, 314, 34, 6, '#ffffff'); g.fillStyle = '#0b1f5c'; g.textAlign = 'left'; g.font = 'bold 16px Arial'; g.fillText('Total', 18, 257);
  g.textAlign = 'right'; g.font = 'bold 22px Arial'; g.fillText(cu ? money(cu.phase === 'paying' ? cu.total$ : custTotal(cu)) : '£0.00', 314, 257);
  // entry line (typed numbers / messages)
  rr(g, 8, 280, 314, 26, 4, '#111'); g.fillStyle = '#5dff9a'; g.textAlign = 'left'; g.font = 'bold 15px monospace';
  const msg = X.kbBuf ? '> ' + X.kbBuf : (X.kbMsg && now() - X.kbMsgT < 6000 ? X.kbMsg : '> _'); g.fillText((msg.length > 34 ? msg.slice(0, 34) : msg) + (X.qty > 1 ? `  QTY ${X.qty}×` : ''), 14, 293);
  // tabs
  Object.keys(UI_TABS).forEach((t, i) => { const x = 8 + i * 79; rr(g, x, 312, 75, 28, 6, UI_TABS[t][0]); if (UI.tab === t) { g.strokeStyle = '#0b1f5c'; g.lineWidth = 2; g.stroke(); } g.fillStyle = '#222'; g.textAlign = 'center'; g.font = 'bold 12px Arial'; g.fillText(t, x + 37, 326); R.push({ x, y: 312, w: 75, h: 28, act: 'tab:' + t }); });
  const [tc, btns] = UI_TABS[UI.tab];
  btns.forEach(([lab, act], i) => { const x = 8 + (i % 3) * 105, y = 348; rr(g, x, y, 100, 56, 8, tc); g.fillStyle = '#222'; g.textAlign = 'center'; g.font = 'bold 13px Arial'; const parts = lab.split(' '); g.fillText(parts.slice(0, 2).join(' '), x + 50, y + 22); if (parts.length > 2) g.fillText(parts.slice(2).join(' '), x + 50, y + 38); R.push({ x, y, w: 100, h: 56, act: 'btn:' + act }); });
  g.fillStyle = '#556'; g.font = '12px Arial'; g.textAlign = 'left'; g.fillText(UI.sel ? `Selected: ${UI.screen === 'lanes' ? 'Lane' : 'SCO'} ${UI.sel}` : 'Tap a lane to select it', 10, 420);
  // right panel: lanes / self-checkouts
  g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.fillText(UI.screen === 'lanes' ? 'Lanes' : 'Self Checkouts', 332, 54);
  const list = UI.screen === 'lanes' ? Array.from({ length: 10 }, (_, i) => [i + 1, ...laneStatus(i + 1)]) : (typeof stations !== 'undefined' ? stations.filter(s => s.kind === 'sco').map(s => [s.n, s.oos ? 'Closed' : s.fault ? 'Help: ' + s.fault : s.cust || s.player ? 'Scanning' : 'Waiting', s.oos ? 0 : s.fault ? 2 : 1]) : []);
  const rh = UI.screen === 'lanes' ? 40 : 27;
  list.forEach(([n, txt, st], i) => {
    const y = 64 + i * rh, h = rh - 5; rr(g, 330, y, 302, h, h / 2, '#0b1f5c');
    if (UI.sel === n) { g.strokeStyle = '#ffc20e'; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = st === 0 ? '#9e9e9e' : st === 2 ? (Math.floor(now() / 400) % 2 ? '#ff9100' : '#ffd180') : '#18e05a'; g.beginPath(); g.arc(348, y + h / 2, 6, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = 'bold 14px Arial'; g.fillText(`${UI.screen === 'lanes' ? 'Lane' : 'SCO'} ${n}`, 362, y + h / 2);
    g.textAlign = 'right'; g.font = '13px Arial'; g.fillText(txt, 622, y + h / 2); R.push({ x: 330, y, w: 302, h, act: 'sel:' + n });
  });
  g.restore(); screenTex.needsUpdate = true;
}
function tillUITap(uv) {
  const x = uv.x * 640, y = (1 - uv.y) * 480; const r = UI.regions.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (!r) return false; kbClick();
  const [kind, v] = r.act.split(':');
  if (r.act === 'chg') UI.screen = UI.screen === 'lanes' ? 'sco' : 'lanes', UI.sel = 0;
  else if (r.act === 'unsel') UI.sel = 0;
  else if (kind === 'tab') UI.tab = v;
  else if (kind === 'sel') { UI.sel = +v; const s = UI.screen === 'lanes' ? laneStatus(+v)[0] : (stations.find(s => s.kind === 'sco' && s.n === +v) || {}).fault || 'OK'; say(`${UI.screen === 'lanes' ? 'Lane' : 'SCO'} ${v}: ${s}`); }
  else if (kind === 'btn') uiAction(v);
  drawScreen(); return true;
}
function uiAction(a) {
  const n = UI.sel || TILL_NO, sg = signs.find(s => s.n === n);
  switch (a) {
    case 'enq': return kpPress('price');
    case 'spot': { const c = current(); if (!c || !c.lines.length) return say('Spot check: nobody to check right now'); return say(Math.random() < 0.8 ? '🔍 Spot check done – basket matches the receipt ✔' : '🔍 Spot check: one item missed! Scan it again 😬'); }
    case 'susp': X.suspended = !X.suspended; return kpShow(X.suspended ? 'SALE SUSPENDED ⏸' : 'SALE RESUMED ▶');
    case 'open': case 'close': if (UI.screen !== 'lanes' || n === TILL_NO) return setOpen(a === 'open'); if (sg) { setOtherTill(sg, a === 'open'); return say(`Lane ${n} ${a === 'open' ? 'opened' : 'closed'}`); } return;
    case 'help': return callSupervisor();
    case 'nosale': return kpPress('nosale');
    case 'sign': return kpPress('sign');
    case 'reprint': return printReceipt();
    case 'spm': { const v = spmNow(); return say(`⚡ ${v ? v.toFixed(0) : '–'} scans per minute`); }
    case 'served': return say(`🙂 ${S.stats.served} customers served this shift`);
    case 'faults': { const f = typeof stations !== 'undefined' ? stations.filter(s => s.fault) : []; return say(f.length ? '⚠️ ' + f.map(s => `${s.kind === 'sco' ? 'SCO' : 'Lane'} ${s.n}: ${FAULTS[s.fault].label}`).join(' · ') : '✔ No faults'); }
  }
}
rebuildTill(); Object.assign(window.__game, { UI, tillUITap, laneStatus, setScale });

// ===================== ENTRANCE (Dominik's photo): canopy, clerestory, white wall, posters, trolley bay, totems =====================
function buildEntrance() {
  const eg = new THREE.Group(); const Z = STORE.z1 + 0.17; const dummy = new THREE.Object3D();
  const logoMat = new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w) => drawAldiLogo(g, 0, 0, w)), side: THREE.DoubleSide });
  // block paving walkway
  const paveT = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#9a9690'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) { g.fillStyle = pick(['#b7b2aa', '#aaa59d', '#c2bdb4', '#a39e96']); const o = (r % 2) * 16; g.fillRect(c * 32 + o - 16 + 1, r * 16 + 1, 30, 14); g.fillRect(c * 32 + o + 16 + 1, r * 16 + 1, 30, 14); }
  });
  paveT.wrapS = paveT.wrapT = THREE.RepeatWrapping; paveT.repeat.set(80, 5.5);
  const pv = new THREE.Mesh(new THREE.PlaneGeometry(80, 5.4), new THREE.MeshLambertMaterial({ map: paveT }));
  pv.rotation.x = -Math.PI / 2; pv.position.set(0, 0.062, 7.85); pv.receiveShadow = !LOW; scene.add(pv); world.pave = pv;
  // zebra crossings from the doors into the car park
  for (const cx of [DOOR.x, DOOR2.x]) for (let k = 0; k < 5; k++) box(2.2, 0.01, 0.4, M(0xf2f2f2), cx, 0.0, 11.2 + k * 0.8, eg);
  // deep overhanging canopy with light slatted soffit and downlights
  const CX0 = STORE.x0 - 0.3, CX1 = 14, cw = CX1 - CX0, ccx = (CX0 + CX1) / 2, CZ0 = STORE.z1 + 0.15, CZ1 = 9.7, cd = CZ1 - CZ0, ccz = (CZ0 + CZ1) / 2;
  const CY = 3.7;
  box(cw, 0.45, cd, M(0x3b4047), ccx, CY + 0.25, ccz, eg);
  box(cw, 0.75, 0.12, M(0x2b2f35), ccx, CY + 0.2, CZ1, eg);           // fascia
  box(cw, 0.05, 0.13, M(0xd9dde2), ccx, CY - 0.12, CZ1 + 0.005, eg);   // light trim
  const slatT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#e9e1d2'; g.fillRect(0, 0, w, h); g.fillStyle = '#c9bfae'; for (let x = 0; x < w; x += 8) g.fillRect(x, 0, 2, h); });
  slatT.wrapS = slatT.wrapT = THREE.RepeatWrapping; slatT.repeat.set(cw / 0.5, 1);
  const sof = new THREE.Mesh(new THREE.PlaneGeometry(cw, cd), new THREE.MeshLambertMaterial({ map: slatT, emissive: 0x6a6252 }));
  sof.rotation.x = Math.PI / 2; sof.position.set(ccx, CY + 0.02, ccz); scene.add(sof);
  const dl = []; for (let x = CX0 + 1.2; x < CX1 - 0.5; x += LOW ? 4.4 : 2.2) for (const z of [CZ0 + 1.2, CZ1 - 1.2]) dl.push([x, z]);
  const dli = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.03, 10), B(0xfffbe8), dl.length);
  dl.forEach(([x, z], i) => { dummy.position.set(x, CY, z); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); dli.setMatrixAt(i, dummy.matrix); }); scene.add(dli);
  for (let x = CX0 + 2; x < CX1; x += 7.5) { if (Math.abs(x - DOOR.x) < 2 || Math.abs(x - DOOR2.x) < 2) continue; const c = cyl(0.11, 0.11, CY, M(0x5a5f66), 10, eg); c.position.set(x, CY / 2, CZ1 - 0.3); addCol(x, CZ1 - 0.3, 0.3, 0.3); }
  // clerestory window row above the canopy
  const clT = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#86aec6'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,0.45)'; for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x + 6, h); g.lineTo(x + 14, h); g.lineTo(x + 26, 0); g.lineTo(x + 18, 0); g.fill(); } g.fillStyle = '#2b2f35'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 3, h); g.fillRect(0, 0, w, 2); g.fillRect(0, h - 2, w, 2); });
  clT.wrapS = THREE.RepeatWrapping; const clW = DOOR2.x + 1.3 - STORE.x0; clT.repeat.set(clW / 8, 1);
  const cl = new THREE.Mesh(new THREE.PlaneGeometry(clW, 0.9), new THREE.MeshLambertMaterial({ map: clT })); cl.position.set(STORE.x0 + clW / 2, 4.75, Z); scene.add(cl); world.clMat = cl.material;
  // long white wall right of the doors
  const ww0 = DOOR2.x + 1.35, wwW = STORE.x1 + 0.3 - ww0;
  const wwT = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#f4f5f6'; g.fillRect(0, 0, w, h); g.fillStyle = '#dfe2e5'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 1, h); });
  wwT.wrapS = THREE.RepeatWrapping; wwT.repeat.set(wwW / 8, 1);
  const wwm = new THREE.Mesh(new THREE.PlaneGeometry(wwW, 5.4), new THREE.MeshLambertMaterial({ map: wwT })); wwm.position.set(ww0 + wwW / 2, 2.7, Z - 0.005); scene.add(wwm); world.whiteWall = wwm;
  // 'Championing Great British Quality' poster: Union Jack + countryside
  const banT = canvasTex(512, 192, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#8fc9f0'); sky.addColorStop(1, '#d9eefb'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6fae4a'; g.beginPath(); g.moveTo(180, h); for (let x = 180; x <= w; x += 20) g.lineTo(x, 120 + Math.sin(x * 0.02) * 18); g.lineTo(w, h); g.fill();
    g.fillStyle = '#4c8a34'; g.beginPath(); g.moveTo(180, h); for (let x = 180; x <= w; x += 20) g.lineTo(x, 150 + Math.cos(x * 0.03) * 12); g.lineTo(w, h); g.fill();
    g.strokeStyle = '#3b6e28'; g.lineWidth = 2; for (let x = 200; x < w; x += 26) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 30, 150); g.stroke(); }
    for (const [x, y] of [[300, 128], [360, 140], [430, 125]]) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, 9, 6, 0, 0, 7); g.fill(); g.fillStyle = '#222'; g.fillRect(x + 7, y - 6, 5, 5); }
    // union flag (simplified)
    const fx = 14, fy = 22, fw = 170, fh = 100;
    g.save(); g.beginPath(); g.rect(fx, fy, fw, fh); g.clip();
    g.fillStyle = '#012169'; g.fillRect(fx, fy, fw, fh);
    g.strokeStyle = '#fff'; g.lineWidth = 20; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + fw, fy + fh); g.moveTo(fx + fw, fy); g.lineTo(fx, fy + fh); g.stroke();
    g.strokeStyle = '#c8102e'; g.lineWidth = 7; g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + fw, fy + fh); g.moveTo(fx + fw, fy); g.lineTo(fx, fy + fh); g.stroke();
    g.fillStyle = '#fff'; g.fillRect(fx + fw / 2 - 17, fy, 34, fh); g.fillRect(fx, fy + fh / 2 - 17, fw, 34);
    g.fillStyle = '#c8102e'; g.fillRect(fx + fw / 2 - 10, fy, 20, fh); g.fillRect(fx, fy + fh / 2 - 10, fw, 20); g.restore();
    g.fillStyle = '#0b1f5c'; g.font = 'bold 29px Arial'; g.textAlign = 'left'; g.fillText('Championing', 205, 48); g.fillText('Great British Quality', 205, 84);
    g.fillStyle = '#fff'; g.fillRect(14, 134, 170, 46); g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('100% British fresh meat,', 99, 153); g.fillText('milk, eggs & more', 99, 172);
    g.strokeStyle = '#0b1f5c'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  });
  const ban = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.7), new THREE.MeshLambertMaterial({ map: banT, emissive: 0x222222 })); ban.position.set(19.6, 2.1, Z + 0.01); scene.add(ban);
  // light blue info poster beside it
  const infoT = canvasTex(128, 192, (g, w, h) => {
    g.fillStyle = '#9fd8f2'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, 34);
    g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('STORE INFO', w / 2, 23);
    g.fillStyle = '#0b1f5c'; g.font = 'bold 13px Arial'; g.fillText('Opening hours', w / 2, 56);
    g.font = '11px Arial'; ['Mon–Sat 8am–10pm', 'Sunday 10am–4pm', '', 'Free parking', '90 minutes max', '', 'Trolleys £1 coin', 'Baby change inside'].forEach((t, i) => g.fillText(t, w / 2, 76 + i * 14));
    drawAldiLogo(g, w / 2 - 14, h - 34, 28);
  });
  const info = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.25), new THREE.MeshLambertMaterial({ map: infoT, emissive: 0x222222 })); info.position.set(24.4, 1.85, Z + 0.01); scene.add(info);
  // logo panel on the glass between the two door sets (double sided)
  const lpm = new THREE.MeshBasicMaterial({ map: logoMat.map }); const lp = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), lpm); lp.position.set((DOOR.x + DOOR2.x) / 2, 1.75, STORE.z1 + 0.06); scene.add(lp); const lpb = lp.clone(); lpb.rotation.y = Math.PI; lpb.position.z = STORE.z1 + 0.04; scene.add(lpb);
  box(0.04, 1.5, 0.04, M(0x2f3338), (DOOR.x + DOOR2.x) / 2, 0.75, STORE.z1 + 0.05, eg);
  // roof sign + roadside pylon sign in the same style
  const rs = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 0.25), [M(0x2b2f35), M(0x2b2f35), M(0x2b2f35), M(0x2b2f35), logoMat, logoMat]);
  rs.position.set(-22, CEIL + 0.5 + 1.75, STORE.z1 - 0.6); scene.add(rs); box(0.15, 0.6, 0.15, M(0x5a5f66), -22, CEIL + 0.75, STORE.z1 - 0.6, eg);
  const py = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 0.35), [M(0x2b2f35), M(0x2b2f35), M(0x2b2f35), M(0x2b2f35), logoMat, logoMat]);
  py.position.set(33, 6.2, 58); py.rotation.y = -0.5; scene.add(py); { const pp = box(0.4, 4.7, 0.4, M(0x5a5f66), 33, 2.35, 58, eg); addCol(33, 58, 0.6, 0.6); }
  // long trolley bay row with guard rails, in front of the white wall
  const tb0 = 0.6, tb1 = 14.4, tz = 6.1;
  const tm = mergeGroup((() => { const t = buildTrolley(); t.updateMatrixWorld(true); const g = new THREE.Group(); g.add(t); return g; })());
  const n = LOW ? 8 : 24; for (let k = 0; k < n; k++) { const t = tm.clone(); t.position.set(tb0 + 0.5 + k * ((tb1 - tb0 - 1) / (n - 1)), 0, tz); t.rotation.y = Math.PI / 2; scene.add(t); }
  for (const z of [tz - 0.55, tz + 0.55]) { box(tb1 - tb0, 0.06, 0.06, M(0xb0b5ba), (tb0 + tb1) / 2, 0.85, z, eg); box(tb1 - tb0, 0.06, 0.06, M(0xb0b5ba), (tb0 + tb1) / 2, 0.45, z, eg); }
  for (let x = tb0; x <= tb1 + 0.01; x += 1.4) for (const z of [tz - 0.55, tz + 0.55]) box(0.08, 0.9, 0.08, M(x === tb0 || x > tb1 - 0.1 ? 0xffc20e : 0x8d9399), x, 0.45, z, eg);
  box(0.08, 0.06, 1.1, M(0xb0b5ba), tb1, 0.85, tz, eg);
  const tsT = canvasTex(128, 48, (g, w, h) => { g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'center'; g.fillText('TROLLEY BAY', w / 2, 21); g.font = '11px Arial'; g.fillText('£1 coin or token', w / 2, 38); });
  const tsg = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.38), new THREE.MeshBasicMaterial({ map: tsT })); tsg.position.set(tb1 + 0.02, 1.15, tz); tsg.rotation.y = Math.PI / 2; scene.add(tsg); box(0.05, 1.3, 0.05, M(0x8d9399), tb1, 0.65, tz + 0.3, eg);
  addCol((tb0 + tb1) / 2, tz, tb1 - tb0, 1.2);
  // teal 'Have an amazing Christmas together' carrot totems on the pavement
  const totT = canvasTex(128, 320, (g, w, h) => {
    g.fillStyle = '#0f8f8c'; g.fillRect(0, 0, w, h); g.fillStyle = '#12a9a5'; g.fillRect(6, 6, w - 12, h - 12);
    g.fillStyle = 'rgba(255,255,255,0.75)'; for (let i = 0; i < 26; i++) { const x = (i * 53) % w, y = (i * 97) % (h - 120); g.fillRect(x, y, 3, 3); }
    g.fillStyle = '#fff'; g.font = 'bold 21px Arial'; g.textAlign = 'center';
    ['Have an', 'amazing', 'Christmas', 'together'].forEach((t, i) => g.fillText(t, w / 2, 40 + i * 25));
    // carrot character
    g.fillStyle = '#2e9e3e'; for (const a of [-0.5, 0, 0.5]) { g.save(); g.translate(64, 160); g.rotate(a); g.beginPath(); g.ellipse(0, -14, 6, 18, 0, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#ff8a1c'; g.beginPath(); g.moveTo(40, 165); g.lineTo(88, 165); g.lineTo(66, 268); g.closePath(); g.fill();
    g.strokeStyle = '#d96b0a'; g.lineWidth = 2; for (const y of [190, 212, 234]) { g.beginPath(); g.moveTo(52 + (y - 190) * 0.15, y); g.lineTo(62, y); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.arc(56, 180, 6, 0, 7); g.arc(72, 180, 6, 0, 7); g.fill(); g.fillStyle = '#222'; g.beginPath(); g.arc(57, 181, 3, 0, 7); g.arc(73, 181, 3, 0, 7); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 2; g.beginPath(); g.arc(64, 192, 7, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = '#c8102e'; g.fillRect(44, 200, 40, 7);   // scarf
    drawAldiLogo(g, w / 2 - 16, h - 44, 32);
  });
  const totM = new THREE.MeshLambertMaterial({ map: totT, emissive: 0x1a1a1a });
  for (const x of LOW ? [-12.4, 15.6] : [-12.4, 0, 15.6]) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.85, 2.1, 0.22), [M(0x0f8f8c), M(0x0f8f8c), M(0x0f8f8c), M(0x0f8f8c), totM, totM]);
    t.position.set(x, 1.1, 10.15); scene.add(t); box(1.0, 0.08, 0.4, M(0x2b2f35), x, 0.04, 10.15, eg); addCol(x, 10.15, 0.95, 0.4);
  }
  scene.add(mergeGroup(eg));
}
buildEntrance();

// ===================== STAFF ID CARD (scan to open/close the till) + till-open announcements =====================
function cardHint() {
  const c = $('#idCard'); c.classList.remove('pulse'); void c.offsetWidth; c.classList.add('pulse');
  sfx.buzz && tone(660, 0.08, 'sine', 0.06);
  say(S.open ? '🪪 Scan your staff barcode again (or SIGN OFF) to close Till 3' : '🪪 Scan your staff barcode to open – drag the card on your lanyard over the red scanner', 3500);
}
function staffCardScan(forceClose) {
  if (X.evac) return say('🔥 Not during the fire alarm!');
  sfx.beep(); if (scanGlow) { scanGlow.material.opacity = 0.9; setTimeout(() => scanGlow.material.opacity = 0, 250); }
  if (!S.open && !forceClose) {
    if (X.closed) return say('🌙 Store is closed – open the store first (🧰 Controls)');
    X.signedOn = true; X.cashier = 'Dominik'; setOpen(true); kpShow('SIGNED ON: DOMINIK');
    say('🪪 Signed on: Dominik – Till 3 open 🟢'); announceTill(TILL_NO);
  } else {
    setOpen(false); X.signedOn = false; kpShow('SIGNED OFF – SCAN BARCODE TO SIGN ON'); say('🪪 Signed off – Till 3 closed 🔴');
  }
  drawScreen();
}
let annQ = Promise.resolve();
function announceTill(n) {
  const msg = `Till number ${n} is now open. Please proceed to unload your shopping.`;
  const bn = $('#annBanner'); bn.textContent = `📢 Till ${n} is now open – please proceed to unload your shopping`; bn.classList.remove('hidden');
  clearTimeout(announceTill.t); announceTill.t = setTimeout(() => bn.classList.add('hidden'), 6500);
  if (!settings.sound) return;
  // tannoy chime (ding-dong-ding) then the spoken message
  const v = 0.08 + 0.17 * (settings.vol ?? 0.8);
  tone(784, 0.45, 'sine', v); tone(659, 0.45, 'sine', v, 0.42); tone(523, 0.7, 'sine', v, 0.84);
  try {
    if ('speechSynthesis' in window) setTimeout(() => {
      const u = new SpeechSynthesisUtterance(msg); u.lang = 'en-GB'; u.rate = 0.95; u.volume = 1; u.pitch = 1;
      const vs = speechSynthesis.getVoices(); const gb = vs.find(x => /en[-_]GB/i.test(x.lang) && /female|serena|kate|libby|sonia|martha/i.test(x.name)) || vs.find(x => /en[-_]GB/i.test(x.lang));
      if (gb) u.voice = gb; speechSynthesis.cancel(); speechSynthesis.speak(u);
    }, 1550);
  } catch {}
}
// queuing customers walk over to a newly opened till
function moveQueuers(sg) {
  const busy = {}; for (const q of queuers) if (q.sg.open && q.sg !== sg && !q.walk) (busy[q.sg.n] = busy[q.sg.n] || []).push(q);
  const lists = Object.values(busy).filter(l => l.length > 1).sort((a, b) => Math.abs(a[0].sg.x - sg.x) - Math.abs(b[0].sg.x - sg.x));
  let k = queuers.filter(q => q.sg === sg).length, moved = 0;
  for (const l of lists) { if (moved >= 2) break; l.sort((a, b) => a.home.z - b.home.z); const q = l[0]; q.sg = sg; const tgt = V(sg.x - 1.05, 0, -2.6 - k * 1.7); k++; moved++; const p = q.mesh.position; q.walk = [V(p.x, 0, -7.2), V(tgt.x, 0, -7.2), tgt]; q.mesh.visible = true; }
  return moved;
}
function stepQueuer(q, dt) {
  const p = q.mesh.position, t = q.walk[0]; const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
  animLimbs(q.mesh, true); q.mesh.visible = !X.evac;
  if (d < 0.08) { q.walk.shift(); if (!q.walk.length) { q.walk = null; q.home = p.clone(); q.mesh.rotation.y = 0; } return; }
  const s = Math.min(d, 1.3 * dt); p.x += dx / d * s; p.z += dz / d * s; q.mesh.rotation.y = Math.atan2(dx, dz) + Math.PI;
}
// any till opening (AI colleague or via the staff menu/tannoy) gets the chime + announcement
{
  const _sot = setOtherTill;
  setOtherTill = function (sg, open) { const was = sg.open; _sot(sg, open); if (open && !was && X.ready3) { announceTill(sg.n); setTimeout(() => moveQueuers(sg), 2500); } };
}
function updateCard(dt) {
  const c = $('#idCard'), show = S.started && S.mode === 'till' && !X.drone && view !== 'kb' && !document.querySelector('.modal.show');
  if (show === c.classList.contains('hidden')) c.classList.toggle('hidden', !show);
  // AI colleagues open/close tills now and then
  X.aiTillT = (X.aiTillT ?? rand(45, 80)) - dt;
  if (X.aiTillT <= 0) {
    X.aiTillT = rand(60, 120);
    if (X.evac || X.closed) return;
    const others = signs.filter(s => s.x !== undefined && s.n !== TILL_NO), open = others.filter(s => s.open), shut = others.filter(s => !s.open && !stations.find(t => t.sg === s && t.oos));
    if (open.length >= 7 && Math.random() < 0.5) { const s = pick(open.filter(s => s.n !== 2) || open); if (s) { setOtherTill(s, false); for (const q of queuers) if (q.sg === s) q.mesh.visible = false; } }
    else if (shut.length) { const s = pick(shut); setOtherTill(s, true); say(`👋 A colleague signed on to Till ${s.n}`); }
  }
}
// drag the card over the scanner (or just tap it)
{
  const c = $('#idCard'); let drag = null;
  const scanXY = () => { const v = new THREE.Vector3(); scanGlow.getWorldPosition(v); v.project(camera); const r = renderer.domElement.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; };
  const home = () => { c.classList.remove('drag'); c.style.left = ''; c.style.top = ''; c.style.bottom = ''; };
  c.addEventListener('pointerdown', e => { ac(); e.preventDefault(); e.stopPropagation(); c.setPointerCapture(e.pointerId); const r = c.getBoundingClientRect(); drag = { ox: e.clientX - r.left, oy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, moved: 0, beeped: false }; c.classList.add('drag'); c.classList.remove('fly'); });
  c.addEventListener('pointermove', e => {
    if (!drag) return; drag.moved = Math.max(drag.moved, Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy));
    c.style.left = (e.clientX - drag.ox) + 'px'; c.style.top = (e.clientY - drag.oy) + 'px'; c.style.bottom = 'auto';
    const [sx, sy] = scanXY(); if (!drag.beeped && Math.hypot(e.clientX - sx, e.clientY - sy) < 70) { drag.beeped = true; staffCardScan(); setTimeout(home, 350); drag = null; }
  });
  const up = () => {
    if (!drag) return; const d = drag; drag = null;
    if (d.moved < 10) { // tap: the card flies to the scanner by itself
      const [sx, sy] = scanXY(); c.classList.remove('drag'); c.classList.add('fly'); c.style.bottom = 'auto'; c.style.left = (sx - 52) + 'px'; c.style.top = (sy - 33) + 'px';
      setTimeout(() => { staffCardScan(); setTimeout(() => { c.classList.remove('fly'); home(); }, 300); }, 470);
    } else home();
  };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  $('#stCard').onclick = () => { ac(); kioskBeep(); X.scoSigned = true; say('🪪 Staff barcode scanned – staff mode: Signed on – Dominik'); speak('Staff mode.'); openStaff(staffSt); };
  $('#bStart').addEventListener('click', () => setTimeout(() => { if (!S.open) cardHint(); }, 1200));
}
// the card on the lanyard in 3D (till lock + walking lanyard)
function buildIdCard3D() {
  const t = canvasTex(128, 80, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); ['#e2231a', '#ff7a00', '#ffc20e', '#1f5fbf'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * w / 4, 0, w / 4, 9); });
    drawAldiLogo(g, 6, 14, 22); g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.fillText('DOMINIK', 34, 28); g.fillStyle = '#444'; g.font = '10px Arial'; g.fillText('Store Colleague', 34, 41);
    for (let x = 10, i = 0; x < w - 10; i++) { const bw = 1 + (i * 7 % 3); g.fillStyle = '#000'; g.fillRect(x, 48, bw, 22); x += bw + 1 + (i * 5 % 2); }
  });
  const m = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide });
  const mk = s => { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.054 * s, 0.034 * s), m); return p; };
  if (KB.lanyard) { const p = mk(1); p.position.set(-0.012, -0.19, 0.008); p.rotation.z = 0.1; KB.lanyard.add(p); }
  if (world.lanyard) { const p = mk(1.4); p.position.set(0.09, -0.02, 0.01); p.rotation.z = -0.25; world.lanyard.add(p); }
}
buildIdCard3D(); S.open = false; mySign.set(false); { const b = $('#bOpen'); b.textContent = 'CLOSED'; b.className = 'closed'; } X.ready3 = true;
Object.assign(window.__game, { staffCardScan, announceTill, moveQueuers, cardHint, queuers, signs, setOtherTill: (a, b) => setOtherTill(a, b) });

// ===================== BASKETS & BAGS =====================
const BAGV = { basket: [], bag: [] };
function makeBagMesh(life) {
  const g = new THREE.Group(); const c = life ? 0x1f4fbf : 0xf2f4f7;
  box(0.3, 0.32, 0.14, M(c), 0, 0.16, 0, g);
  if (life) { box(0.302, 0.06, 0.142, M(0xff7a00), 0, 0.22, 0, g); box(0.302, 0.03, 0.142, M(0xffc20e), 0, 0.27, 0, g); }
  else box(0.302, 0.08, 0.142, M(0x1f5fbf), 0, 0.15, 0, g);
  const hc = M(life ? 0x0b1f5c : 0xdfe3e7);
  box(0.03, 0.12, 0.02, hc, -0.08, 0.38, 0, g); box(0.03, 0.12, 0.02, hc, 0.08, 0.38, 0, g); box(0.19, 0.025, 0.02, hc, 0, 0.44, 0, g);
  for (let k = 0; k < 3; k++) box(0.08, 0.1, 0.07, M(pick([0xe3203a, 0xffc20e, 0x18b85a, 0x2ab4ea, 0xff7a00])), -0.08 + k * 0.08, 0.33, 0, g);
  return mergeGroup(g);
}
function makeBasketV(red, n) {
  const g = new THREE.Group(); const cm = M(red ? 0xd32f2f : 0x1f4fbf);
  box(0.42, 0.02, 0.3, cm, 0, -0.1, 0, g); for (const z of [-0.15, 0.15]) box(0.42, 0.22, 0.015, cm, 0, 0, z, g); for (const x of [-0.21, 0.21]) box(0.015, 0.22, 0.3, cm, x, 0, 0, g);
  box(0.43, 0.03, 0.31, M(red ? 0xb71c1c : 0x153a8f), 0, 0.1, 0, g);
  box(0.03, 0.18, 0.03, M(0x222222), -0.12, 0.18, 0, g); box(0.03, 0.18, 0.03, M(0x222222), 0.12, 0.18, 0, g); box(0.27, 0.03, 0.03, M(0x222222), 0, 0.27, 0, g);
  for (let k = 0; k < n; k++) box(0.08, 0.1 + (k % 3) * 0.03, 0.08, M(pick([0xe3203a, 0xffc20e, 0x18b85a, 0x2ab4ea, 0xff7a00, 0xffffff, 0x8d6e63])), -0.15 + (k % 4) * 0.1, (k % 3) * 0.015, k < 4 ? -0.07 : 0.07, g);
  return mergeGroup(g);
}
function bagClone(life) { return BAGV.bag[life ? 1 : 0].clone(); }
function basketClone() { return pick(BAGV.basket).clone(); }
function buildBaskets() {
  BAGV.bag = [makeBagMesh(false), makeBagMesh(true)];
  BAGV.basket = [makeBasketV(false, 5), makeBasketV(true, 6), makeBasketV(false, 8), makeBasketV(true, 3)];
  const spots = [[-11.0, 3.9], [-11.5, 3.9], [-6.6, 3.9], [-6.1, 3.9], [DOOR2.x - 1.6, 3.9], [DOOR2.x + 1.6, 3.9]];
  for (const sg of signs) if (sg.x !== undefined) spots.push([sg.x + 1.28, -4.75]);
  spots.push([BELT.x + 1.28, -4.75]);
  const per = LOW ? 6 : 12; const n = spots.length * per;
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.2, 0.3), M(0xffffff), n), rim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.44, 0.025, 0.32), M(0xffffff), n);
  const d = new THREE.Object3D(), cb = new THREE.Color(0x1f4fbf), cr = new THREE.Color(0xd32f2f), cb2 = new THREE.Color(0x153a8f), cr2 = new THREE.Color(0xa31616);
  let i = 0; spots.forEach(([x, z], si) => { const red = si % 2 === 1; for (let k = 0; k < per; k++, i++) { d.position.set(x, 0.1 + k * 0.055, z); d.rotation.set(0, si >= 6 ? Math.PI / 2 : 0, 0); d.updateMatrix(); im.setMatrixAt(i, d.matrix); im.setColorAt(i, red ? cr : cb); d.position.y += 0.1; d.updateMatrix(); rim.setMatrixAt(i, d.matrix); rim.setColorAt(i, red ? cr2 : cb2); } addCol(x, z, 0.45, 0.45); });
  scene.add(im, rim);
  const rg = new THREE.Group(); const racks = [];
  for (const sg of signs) if (sg.x !== undefined) racks.push([sg.x + 1.15, -0.45]);
  racks.push([BELT.x + 1.45, -0.45]);
  for (const st of stations) if (st.kind === 'sco') racks.push([st.x + 0.72, st.z + 0.15]);
  for (const [x, z] of racks) {
    box(0.03, 1.25, 0.03, M(0x8d9399), x, 0.62, z, rg); box(0.36, 0.025, 0.025, M(0x8d9399), x, 1.22, z, rg); box(0.3, 0.04, 0.3, M(0x5a5f66), x, 0.02, z, rg);
    for (let k = 0; k < (LOW ? 2 : 4); k++) { const life = k % 2 === 1; box(0.07, 0.34, 0.24, M(life ? 0x1f4fbf : 0xf2f4f7), x - 0.13 + k * 0.085, 0.98, z, rg); if (life) box(0.072, 0.05, 0.242, M(0xff7a00), x - 0.13 + k * 0.085, 1.04, z, rg); }
  }
  scene.add(mergeGroup(rg));
  for (const s of shoppers) { const m = s.mesh; if (m.userData.pushing) continue; for (const ch of [...m.children]) if (ch.geometry && ch.geometry.parameters && ch.geometry.parameters.width === 0.35) m.remove(ch); const b = basketClone(); b.position.set(0.3, 0.72, 0); m.add(b); }
  for (const q of queuers) if (!q.mesh.userData.pushing) { for (const ch of [...q.mesh.children]) if (ch.userData.fill) q.mesh.remove(ch); const b = basketClone(); b.position.set(0.28, 0.72, 0.05); q.mesh.add(b); }
  walkers.forEach((w, i) => { const b = bagClone(i % 2 === 0); b.position.set(0.3, 0.38, 0); w.mesh.add(b); if (i % 3 === 0) { const b2 = bagClone(true); b2.position.set(-0.3, 0.38, 0); w.mesh.add(b2); } });
  X.bagsReady = true;
}
function packBagAt() {
  if (!X.bagsReady) return;
  if (!S.packBag) S.packBag = [];
  const n = S.items.filter(i => i.state === 'packed' && !i.divider).length;
  if (S.packBag.length < Math.min(3, Math.ceil(n / 6))) { const b = bagClone(Math.random() < 0.5); b.position.set(0.5 + S.packBag.length * 0.22, 0.72, -0.95); b.rotation.y = Math.PI / 2; scene.add(b); S.packBag.push(b); }
}
function handBagsTo(c) {
  if (!S.packBag) return; const bs = S.packBag; S.packBag = null;
  bs.forEach((b, k) => { const from = b.position.clone(); tween(0.4, q => b.position.lerpVectors(from, c.mesh.position.clone().add(V(0, 0.5, 0)), q), () => { scene.remove(b); b.position.set(k % 2 ? -0.3 : 0.3, 0.38, k > 1 ? 0.1 : 0); b.rotation.y = 0; c.mesh.add(b); }); });
}
buildBaskets();
$('#scoBag').onclick = () => { ac(); if (scoS.block || scoS.paid) return; kioskBeep(); scoS.lines.push({ name: 'Bag for life', price: 65 }); task('bag'); scoMsg('Bag for life – 65p · Please place it in the bagging area', ''); speak('Please place the bag in the bagging area.'); scoRefresh(); };

// ===================== SPECIALBUYS MIDDLE AISLE (weekly themes) =====================
const SB_THEMES = [
  { id: 'toys', title: 'Gift ideas galore', sub: 'Christmas gifts from £4.99', col: '#c8102e' },
  { id: 'winter', title: 'Cosy club', sub: 'Jumpers · slippers · throws', col: '#8d6e63' },
  { id: 'tools', title: 'Workshop week', sub: 'Tools & DIY', col: '#1565c0' },
  { id: 'garden', title: 'Garden ready', sub: 'Outdoor & garden', col: '#2e7d32' },
  { id: 'kitchen', title: 'Kitchen gadgets', sub: 'Cook, bake & brew', col: '#ff7a00' },
];
const SB_OLD = { 'Air Fryer': 'kitchen', 'Electric Kettle': 'kitchen', 'Cordless Drill': 'tools', 'Football': 'toys', 'Fluffy Slippers': 'winter', 'Memory Foam Pillow': 'winter', 'LED Fairy Lights': 'garden', 'Yoga Mat': 'garden', 'Kids Torch': 'toys', 'Wireless Controller': 'toys' };
for (const p of PRODUCTS) if (p.cat === 'special' && !p.x.theme) for (const k in SB_OLD) if (p.name.includes(k)) p.x.theme = SB_OLD[k];
const SB = { x: 12.3, tables: [], grp: null, themeTex: null, week: 0 };
function sbItems() { const t = SB_THEMES[SB.week % SB_THEMES.length].id; return PRODUCTS.filter(p => p.cat === 'special' && p.x.theme === t); }
function buildSpecialAisle() {
  const i = LANES.indexOf(12.1); if (i >= 0) LANES[i] = 10.2;
  const g = new THREE.Group(), x = SB.x; const n = LOW ? 4 : 6;
  for (let k = 0; k < n; k++) {
    const z = -23.6 + k * (LOW ? 4 : 2.7); SB.tables.push(z);
    box(1.05, 0.05, 1.9, M(0xf5f5f5), x, 0.74, z, g); box(1.07, 0.1, 1.92, M(0x1f5fbf), x, 0.67, z, g);
    for (const [dx, dz] of [[-0.48, -0.88], [0.48, -0.88], [-0.48, 0.88], [0.48, 0.88]]) box(0.04, 0.62, 0.04, M(0x8d9399), x + dx, 0.31, z + dz, g);
    addCol(x, z, 1.1, 1.95);
  }
  // wire cages and dump bins full of stock
  const cage = (cx, cz) => { box(0.8, 0.06, 0.7, M(0xb0b6bc), cx, 0.12, cz, g); for (const [a, b] of [[-0.38, -0.33], [0.38, -0.33], [-0.38, 0.33], [0.38, 0.33]]) box(0.03, 1.5, 0.03, M(0xb0b6bc), cx + a, 0.85, cz + b, g); for (let y = 0.4; y < 1.6; y += 0.35) { box(0.8, 0.02, 0.02, M(0xb0b6bc), cx, y, cz - 0.34, g); box(0.8, 0.02, 0.02, M(0xb0b6bc), cx, y, cz + 0.34, g); } addCol(cx, cz, 0.85, 0.75); };
  const bin = (cx, cz) => { box(1.0, 0.6, 0.8, M(0x8d9399), cx, 0.3, cz, g); box(1.02, 0.04, 0.82, M(0xffc20e), cx, 0.62, cz, g); for (let k = 0; k < 10; k++) box(0.16, 0.12, 0.16, M(pick([0xc8102e, 0x1f5fbf, 0xffc20e, 0x2e7d32, 0xffffff])), cx + rand(-0.38, 0.38), 0.66 + rand(0, 0.08), cz + rand(-0.3, 0.3), g); addCol(cx, cz, 1.05, 0.85); };
  cage(14.6, -21.5); cage(14.6, -12.5); bin(SB.x, -26.3); bin(14.6, -17);
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 8, 6), M(0xffffff), LOW ? 12 : 30); const d = new THREE.Object3D(); const cols = [0xc8102e, 0xffc20e, 0x1f5fbf, 0x8d5a2b, 0xf8bbd0, 0x2e7d32];
  for (let k = 0; k < balls.count; k++) { const cz = k % 2 ? -21.5 : -12.5; d.position.set(14.6 + rand(-0.28, 0.28), 0.3 + rand(0, 1.0), cz + rand(-0.22, 0.22)); d.updateMatrix(); balls.setMatrixAt(k, d.matrix); balls.setColorAt(k, new THREE.Color(pick(cols))); }
  scene.add(balls, mergeGroup(g));
  // yellow & blue Specialbuys hanging signs
  const sT = canvasTex(256, 96, (c, w, h) => { c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f5fbf'; c.fillRect(6, 6, w - 12, h - 12); c.fillStyle = '#ffd400'; c.font = 'bold 40px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Specialbuys', w / 2, h / 2 - 6); c.fillStyle = '#fff'; c.font = 'bold 15px Arial'; c.fillText('Every Thursday & Sunday', w / 2, h - 20); });
  const sm = new THREE.MeshBasicMaterial({ map: sT, side: THREE.DoubleSide });
  for (const z of LOW ? [-17] : [-24, -17, -10]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.98), sm); p.position.set(SB.x, CEIL - 1.3, z); p.rotation.y = 0; scene.add(p); const w = box(0.01, 0.8, 0.01, M(0x555555), SB.x, CEIL - 0.4, z, scene); }
  // week theme board at the front end of the aisle
  SB.themeTex = canvasTex(256, 320, () => {});
  const tb = new THREE.Group(); box(0.06, 1.0, 0.06, M(0x555555), 0, 0.5, 0, tb);
  const pan = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.12, 0.05), [M(0x1f5fbf), M(0x1f5fbf), M(0x1f5fbf), M(0x1f5fbf), new THREE.MeshBasicMaterial({ map: SB.themeTex }), new THREE.MeshBasicMaterial({ map: SB.themeTex })]); pan.position.y = 1.5; tb.add(pan);
  tb.position.set(SB.x, 0, -8.7); scene.add(tb); addCol(SB.x, -8.7, 0.9, 0.3); SB.board = pan;
  addI({ pos: V(SB.x, 1.3, -8.7), r: 1.6, label: () => `📅 Specialbuys: “${SB_THEMES[SB.week % 5].title}” – next week's theme`, use: () => rotateSB(true) });
  for (const z of SB.tables) addI({ pos: V(SB.x, 1.0, z), r: 1.5, label: () => { const it = sbItems(); const d = it[(Math.floor(z) + 99) % it.length]; return d ? `Pick up ${d.name} – ${money(d.p)}` : null; }, use: () => { if (!containerOK()) return needContainer(); const it = sbItems(); const d = it[(Math.floor(z) + 99) % it.length]; if (d) { addToBag(d); say(`🧺 ${d.name}`); } } });
  SB.week = (X.sbWeek || 0); fillSB();
}
function drawThemeBoard() {
  const th = SB_THEMES[SB.week % 5], c = SB.themeTex.userData.g, w = 256, h = 320;
  c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f5fbf'; c.fillRect(8, 8, w - 16, h - 16);
  drawAldiLogo(c, 18, 18, 46); c.fillStyle = '#ffd400'; c.font = 'bold 30px Arial'; c.textAlign = 'left'; c.fillText('Specialbuys', 72, 52);
  c.fillStyle = '#fff'; c.font = 'bold 16px Arial'; c.fillText('THIS WEEK', 20, 98);
  c.fillStyle = th.col; c.fillRect(16, 110, w - 32, 82); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 26px Arial'; c.fillText(th.title, w / 2, 146); c.font = '15px Arial'; c.fillText(th.sub, w / 2, 176);
  c.font = 'bold 15px Arial'; c.textAlign = 'left'; sbItems().slice(0, 5).forEach((p, i) => { c.fillStyle = '#fff'; c.fillText('• ' + p.name.split(' ').slice(1, 4).join(' '), 20, 220 + i * 19); c.fillStyle = '#ffd400'; c.textAlign = 'right'; c.fillText(money(p.p), w - 20, 220 + i * 19); c.textAlign = 'left'; });
  c.fillStyle = '#ffd400'; c.font = 'bold 12px Arial'; c.textAlign = 'center'; c.fillText(`Week ${SB.week + 1} · when it's gone, it's gone!`, w / 2, h - 14);
  SB.themeTex.needsUpdate = true;
}
function fillSB() {
  if (SB.grp) { scene.remove(SB.grp); }
  const g = new THREE.Group(); const items = sbItems(); const per = LOW ? 1 : 4;
  SB.tables.forEach((z, ti) => {
    for (let k = 0; k < per; k++) {
      const d = items[(ti * per + k) % items.length]; if (!d) continue;
      const m = buildProduct(d); const sc = d.kind === 'ball' ? 1.6 : 1.25; m.scale.setScalar(sc);
      m.position.set(SB.x + (k % 2 ? 0.25 : -0.25), 0.77, z + (k < 2 ? -0.45 : 0.45)); m.rotation.y = rand(-0.3, 0.3) + (k % 2 ? Math.PI : 0); g.add(m);
    }
    const pc = canvasTex(128, 64, (c, w, h) => { const d = items[(ti * per) % items.length]; c.fillStyle = '#ffd400'; c.fillRect(0, 0, w, h); c.fillStyle = '#1f5fbf'; c.fillRect(3, 3, w - 6, 18); c.fillStyle = '#fff'; c.font = 'bold 12px Arial'; c.textAlign = 'center'; c.fillText('SPECIALBUY', w / 2, 16); c.fillStyle = '#111'; c.font = 'bold 26px Arial'; c.fillText(d ? money(d.p) : '', w / 2, 50); });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.15), new THREE.MeshBasicMaterial({ map: pc, side: THREE.DoubleSide })); card.position.set(SB.x, 0.9, z + 0.95); g.add(card);
  });
  scene.add(g); SB.grp = g; drawThemeBoard();
}
function rotateSB(manual) {
  SB.week++; X.sbWeek = SB.week; fillSB(); tone(880, 0.1, 'sine', 0.06); tone(1320, 0.12, 'sine', 0.06, 0.12);
  say(`📅 New Specialbuys week: “${SB_THEMES[SB.week % 5].title}” – the middle aisle has been restocked!`, 3500);
}

// ===================== DAY / NIGHT CYCLE =====================
Object.assign(X, { tod: 14, day: 1, timeSpeed: 1, timeMode: 'auto' });
const DN = { stars: null, halos: null, pools: null, glowTex: null };
function glowTex() { return DN.glowTex || (DN.glowTex = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.35, 'rgba(255,220,150,0.5)'); r.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); })); }
function buildDayNight() {
  // stars
  const N = LOW ? 120 : 500, pos = new Float32Array(N * 3), R = LOW ? 55 : 170;
  for (let i = 0; i < N; i++) { const a = Math.random() * Math.PI * 2, e = rand(0.15, 1.4); pos.set([Math.cos(a) * Math.cos(e) * R, Math.sin(e) * R, Math.sin(a) * Math.cos(e) * R], i * 3); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  DN.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: LOW ? 1.5 : 1.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); scene.add(DN.stars);
  // lamp halos (sprites) + light pools on the ground
  const L = world.lamps || []; const hp = [], pp = [];
  for (const [x, z] of L) { hp.push(x + 0.4, 6.85, z); pp.push([x + 0.4, z]); }
  const signs3 = [[6, 4.95, STORE.z1 + 0.6, 4], [-22, CEIL + 2.25, STORE.z1 - 0.35, 5], [33, 6.2, 58.4, 6], [-6.0, 5.0, STORE.z1 + 0.2, 0]];
  const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(hp), 3));
  DN.halos = new THREE.Points(hg, new THREE.PointsMaterial({ map: glowTex(), size: 3.2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); scene.add(DN.halos);
  DN.signHalo = []; for (const [x, y, z, s] of signs3) if (s) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, color: 0x6fb6ff, fog: false })); m.position.set(x, y, z - 0.25); if (x === 33) m.rotation.y = -0.5; scene.add(m); DN.signHalo.push(m); }
  const pg = new THREE.InstancedMesh(new THREE.CircleGeometry(4, 16), new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), pp.length);
  const d = new THREE.Object3D(); pp.forEach(([x, z], i) => { d.position.set(x, 0.07, z); d.rotation.set(-Math.PI / 2, 0, 0); d.updateMatrix(); pg.setMatrixAt(i, d.matrix); }); scene.add(pg); DN.pools = pg;
  // window glow strip on the shop front (warm light spilling out)
  const wg = new THREE.Mesh(new THREE.PlaneGeometry(DOOR2.x + 1.2 - STORE.x0, 3.0), new THREE.MeshBasicMaterial({ color: 0xffe9b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  wg.position.set((STORE.x0 + DOOR2.x + 1.2) / 2, 1.5, STORE.z1 + 0.05); scene.add(wg); DN.win = wg;
  // clock chip
  const ck = document.createElement('div'); ck.id = 'clock'; ck.className = 'clock'; $('#hud').appendChild(ck); DN.clock = ck;
}
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
function dnState(h) {
  // returns night factor n (0 day..1 night) and sunset s
  const sm = (a, b, x) => clamp((x - a) / (b - a), 0, 1);
  const n = h < 12 ? 1 - sm(5.5, 7.8, h) : sm(17.2, 19.6, h);
  const s = h < 12 ? Math.max(0, 1 - Math.abs(h - 6.8) / 1.2) * 0.7 : Math.max(0, 1 - Math.abs(h - 17.8) / 1.4);
  return { n, s };
}
function applyEnv() {
  let h = X.tod; if (X.timeMode === 'day') h = 13; if (X.timeMode === 'sunset') h = 17.9; if (X.timeMode === 'night') h = 22.5;
  const { n, s } = dnState(h); const W = WX.cur;
  const wet = W.rain, sn = W.snow, grey = Math.max(wet, sn * 0.7);
  // sky tint
  _c1.setRGB(1, 1, 1).lerp(_c2.setRGB(1.0, 0.62, 0.48), s).lerp(_c2.setRGB(0.07, 0.09, 0.2), n).lerp(_c2.setRGB(0.5 - n * 0.4, 0.52 - n * 0.42, 0.56 - n * 0.42), grey);
  if (world.sky) world.sky.material.color.copy(_c1);
  // fog / background
  _c1.setHex(0xe6edf3).lerp(_c2.setHex(0xe9b48f), s * 0.6).lerp(_c2.setHex(0x0c1226), n).lerp(_c2.setHex(n > 0.5 ? 0x1a1e28 : 0xa7adb5), grey * 0.6);
  if (scene.fog) { scene.fog.color.copy(_c1); if (!X.drone) scene.fog.far = (LOW ? 62 : 170) * (1 - grey * 0.45); } scene.background && scene.background.copy(_c1);
  if (!X.closed && world.lightsOn !== false) { hemi.intensity = 2.2 - n * 0.95 - grey * 0.35; }
  sun.intensity = (1.6 - grey) * (1 - n) * (1 - s * 0.4);
  sun.color.setRGB(1, 1 - s * 0.3, 1 - s * 0.5);
  // ground: dusk darkening + wet/snow
  const dk = 1 - n * 0.55;
  if (world.tarmac) world.tarmac.material.color.setRGB(dk, dk, dk * (1 + n * 0.12)).lerp(_c2.setRGB(0.55 * dk, 0.57 * dk, 0.62 * dk), wet * 0.8).lerp(_c2.setRGB(2.6 * dk, 2.6 * dk, 2.75 * dk), sn);
  if (world.pave) world.pave.material.color.setRGB(dk, dk, dk).lerp(_c2.setRGB(0.6 * dk, 0.6 * dk, 0.65 * dk), wet * 0.7).lerp(_c2.setRGB(1.8 * dk, 1.8 * dk, 1.9 * dk), sn * 0.8);
  if (world.whiteWall) world.whiteWall.material.color.setScalar(1 - n * 0.4);
  if (world.roof) world.roof.material.color.setHex(0x5a5f66).lerp(_c2.setHex(0xf2f5f8), sn);
  if (world.clMat) world.clMat.emissive.setHex(0xffd27a).multiplyScalar(n * 0.8);
  if (world.glassM) { world.glassM.color.setHex(0x9fc4d6).lerp(_c2.setHex(0xfff0c8), n); world.glassM.opacity = 0.35 + n * 0.25; }
  if (DN.stars) DN.stars.material.opacity = n * (1 - grey) * 0.9;
  if (DN.halos) DN.halos.material.opacity = n * 0.95; if (DN.pools) DN.pools.material.opacity = n * 0.22 * (1 + wet);
  if (DN.signHalo) for (const m of DN.signHalo) m.material.opacity = n * 0.75;
  if (DN.win) DN.win.material.opacity = n * (X.closed ? 0.05 : 0.35);
  WX.puddles && (WX.puddles.material.opacity = wet * 0.55 * (1 - sn)); if (WX.overcast) { const o = Math.max(wet, sn * 0.75) * 0.82; WX.overcast.material.opacity = o; WX.overcast.visible = o > 0.02; WX.overcast.material.color.setHex(0x8d949c).multiplyScalar(1 - n * 0.85); }
  if (WX.snowCover) { WX.snowCover.material.opacity = sn * 0.85; WX.snowCover.visible = sn > 0.02; }
}
function fmtTime(h) { const hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`; }
function updateDayNight(dt) {
  if (X.timeMode === 'auto' && X.timeSpeed > 0) {
    const prev = X.tod; X.tod += dt * X.timeSpeed / 60;
    if (X.tod >= 24) { X.tod -= 24; X.day++; if ((X.day - 1) % 7 === 0) rotateSB(); }
    if (prev < 22 && X.tod >= 22 && !X.closed && !X.evac) { say('🌙 22:00 – closing time!'); closeStore(); }
    if (prev < 8 && X.tod >= 8 && X.closed) openStore();
    if (prev < 21.75 && X.tod >= 21.75 && !X.closed) speak('Attention customers. The store will be closing in fifteen minutes. Please make your way to the checkouts.');
  }
  DN.acc = (DN.acc || 0) + dt; if (DN.acc > (LOW ? 0.5 : 0.15)) { DN.acc = 0; applyEnv(); }
  if (DN.clock) { const ic = WX.mode !== 'clear' && WX.target ? { rain: '🌧', snow: '❄️', clear: '' }[WX.target] : ''; const h = X.timeMode === 'auto' ? X.tod : { day: 13, sunset: 17.9, night: 22.5 }[X.timeMode]; const t = `${dnState(h).n > 0.5 ? '🌙' : '☀️'} ${fmtTime(h)} · Day ${X.day} ${ic}`; if (DN.clock.textContent !== t) DN.clock.textContent = t; }
}

// ===================== WEATHER =====================
const WX = { mode: 'auto', target: 'clear', cur: { rain: 0, snow: 0 }, pts: null, vel: null, autoT: 0, puddles: null };
function buildWeather() {
  const N = LOW ? 260 : 1800; const pos = new Float32Array(N * 3); WX.N = N;
  for (let i = 0; i < N; i++) pos.set([rand(-25, 25), rand(0, 16), rand(-25, 25)], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  WX.rainTex = canvasTex(16, 64, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(200,215,235,0)'); gr.addColorStop(1, 'rgba(200,215,235,0.9)'); c.fillStyle = gr; c.fillRect(7, 0, 2, h); });
  WX.snowTex = canvasTex(32, 32, (c, w) => { const r = c.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.6, 'rgba(255,255,255,0.6)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(0, 0, w, w); });
  WX.pts = new THREE.Points(g, new THREE.PointsMaterial({ map: WX.rainTex, size: 0.35, transparent: true, depthWrite: false, opacity: 0 })); WX.pts.frustumCulled = false; scene.add(WX.pts);
  // puddles in the car park
  const P = LOW ? 10 : 34; const pm = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 14), new THREE.MeshBasicMaterial({ color: 0x5d6b80, transparent: true, opacity: 0, depthWrite: false }), P); const d = new THREE.Object3D();
  for (let i = 0; i < P; i++) { d.position.set(rand(-46, 46), 0.02, rand(11, 56)); d.rotation.set(-Math.PI / 2, 0, rand(0, 3)); d.scale.set(rand(0.6, 2.2), rand(0.4, 1.1), 1); d.updateMatrix(); pm.setMatrixAt(i, d.matrix); }
  scene.add(pm); WX.puddles = pm;
  const ov = new THREE.Mesh(new THREE.SphereGeometry((LOW ? 60 : 180) * 0.97, 16, 8), new THREE.MeshBasicMaterial({ color: 0x8d949c, transparent: true, opacity: 0, side: THREE.BackSide, fog: false, depthWrite: false })); ov.visible = false; scene.add(ov); WX.overcast = ov;
  const sT = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 300; i++) { c.fillStyle = pick(['#e8eef5', '#dfe7f0', '#f7f9fc']); c.beginPath(); c.arc(Math.random() * w, Math.random() * h, rand(2, 6), 0, 7); c.fill(); } });
  sT.wrapS = sT.wrapT = THREE.RepeatWrapping; sT.repeat.set(30, 15);
  const sc = new THREE.Mesh(new THREE.PlaneGeometry(130, 64), new THREE.MeshLambertMaterial({ map: sT, transparent: true, opacity: 0, depthWrite: false })); sc.rotation.x = -Math.PI / 2; sc.position.set(0, 0.075, 42.5); sc.visible = false; scene.add(sc); WX.snowCover = sc;
}
function setWeather(m) { WX.mode = m; if (m !== 'auto') WX.target = m; else WX.autoT = 0; say({ clear: '☀️ Weather: clear', rain: '🌧 Weather: rain', snow: '❄️ Weather: snow', auto: '🌦 Weather: automatic' }[m]); }
function updateWeather(dt) {
  if (WX.mode === 'auto') { WX.autoT -= dt * Math.max(1, X.timeSpeed); if (WX.autoT <= 0) { WX.autoT = rand(120, 300); const r = Math.random(); WX.target = r < 0.5 ? 'clear' : r < 0.8 ? 'rain' : 'snow'; } }
  const c = WX.cur, k = Math.min(1, dt * 0.25);
  c.rain += ((WX.target === 'rain' ? 1 : 0) - c.rain) * k; c.snow += ((WX.target === 'snow' ? 1 : 0) - c.snow) * k * 0.6;
  const amt = Math.max(c.rain, c.snow); const m = WX.pts.material;
  WX.pts.visible = amt > 0.02 && !X.drone;
  if (!WX.pts.visible) return;
  const snow = c.snow > c.rain; if (m.map !== (snow ? WX.snowTex : WX.rainTex)) { m.map = snow ? WX.snowTex : WX.rainTex; m.size = snow ? 0.12 : 0.35; m.needsUpdate = true; }
  m.opacity = amt * (snow ? 0.95 : 0.6);
  const p = WX.pts.geometry.attributes.position.array, cp = camera.getWorldPosition(_v3w), t = now() / 1000;
  const vy = snow ? 1.4 : 14, N = Math.floor(WX.N * amt);
  for (let i = 0; i < WX.N; i++) {
    let x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (i >= N) { p[i * 3 + 1] = -50; continue; }
    y -= vy * dt; if (snow) x += Math.sin(t + i) * 0.4 * dt;
    if (y < 0 || Math.abs(x - cp.x) > 25 || Math.abs(z - cp.z) > 25) { x = cp.x + rand(-25, 25); z = cp.z + rand(-25, 25); y = y < 0 || p[i * 3 + 1] < -10 ? rand(10, 16) : rand(0, 16); }
    // keep it outside (not under the roof or the canopy)
    if (x > STORE.x0 - 0.5 && x < STORE.x1 + 0.5 && z < 9.8 && y < CEIL + 1) { p[i * 3] = x; p[i * 3 + 1] = -50; p[i * 3 + 2] = z; continue; }
    p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z;
  }
  WX.pts.geometry.attributes.position.needsUpdate = true;
}
const _v3w = new THREE.Vector3();
// controls rows
$('#tabCtrl').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const c = b.dataset.c; let hit = true;
  if (c === 'tmode') { const o = ['auto', 'day', 'sunset', 'night']; X.timeMode = o[(o.indexOf(X.timeMode) + 1) % 4]; applyEnv(); }
  else if (c === 'tspeed') { const o = [0, 1, 10, 60]; X.timeSpeed = o[(o.indexOf(X.timeSpeed) + 1) % 4]; }
  else if (c === 'wx') { const o = ['auto', 'clear', 'rain', 'snow']; setWeather(o[(o.indexOf(WX.mode) + 1) % 4]); }
  else if (c === 'sbweek') rotateSB(true);
  else if (c === 'skip') { X.tod = (X.tod + 3) % 24; applyEnv(); }
  else hit = false;
  if (hit) renderCtrl();
});
function extraCtrlRows(row) {
  return row('🌗 Time of day', `<button data-c="tmode">${X.timeMode.toUpperCase()}</button>`) +
    row('⏩ Time speed', `<button data-c="tspeed">${X.timeSpeed ? '×' + X.timeSpeed : 'PAUSED'}</button>`) +
    row(`🕒 ${fmtTime(X.tod)} – skip 3 hours`, `<button data-c="skip">+3h</button>`) +
    row('🌦 Weather', `<button data-c="wx">${WX.mode.toUpperCase()}</button>`) +
    row('📅 Specialbuys week', `<button data-c="sbweek">NEXT</button>`);
}
buildSpecialAisle(); buildDayNight(); buildWeather(); applyEnv(); X.ready4 = true;
Object.assign(window.__game, { SB, rotateSB, X, WX, setWeather, applyEnv, updateDayNight, updateWeather });

// ===================== SHIFT MODE (timed shift + report card) =====================
const SHIFT = { on: false, len: 300, t: 0, st: null, chip: null };
function shiftZero() { return { scanned: 0, served: 0, restock: 0, spills: 0, mistakes: 0, wait: 0, takings: 0, bags: 0, baked: 0, sco: 0, fastest: 0 }; }
{
  const _task = task;
  task = function (id, n = 1) {
    _task(id, n);
    if (!SHIFT.on) return; const s = SHIFT.st;
    if (id === 'scan') s.scanned += n; else if (id === 'serve') { s.served++; s.takings += S.lastSale || 0; } else if (id === 'restock') s.restock += n; else if (id === 'spill') s.spills++; else if (id === 'bag') s.bags++; else if (id === 'bake') s.baked++; else if (id === 'sco') s.sco++;
  };
  const _buzz = sfx.buzz; sfx.buzz = (...a) => { if (SHIFT.on) SHIFT.st.mistakes++; return _buzz(...a); };
}
function shiftScore(s) { const spm = s.scanned / Math.max(1, (SHIFT.len - Math.max(0, SHIFT.t)) / 60); return Math.max(0, Math.round(s.scanned * 10 + s.served * 50 + s.restock * 30 + s.spills * 40 + s.bags * 5 + s.baked * 40 + s.sco * 25 + Math.min(60, spm) * 5 - s.mistakes * 25 - s.wait * 1)); }
function startShift(mins = 5) {
  SHIFT.on = true; SHIFT.len = mins * 60; SHIFT.t = SHIFT.len; SHIFT.st = shiftZero();
  if (!SHIFT.chip) { const c = document.createElement('div'); c.className = 'shiftChip'; $('#hud').appendChild(c); SHIFT.chip = c; }
  SHIFT.chip.classList.remove('hidden');
  if (!S.open) say('⏱ Shift started! Scan your staff card to open Till 3 🪪', 3500); else say('⏱ Shift started – go go go! 🚀', 2500);
  tone(523, 0.12, 'sine', 0.08); tone(784, 0.18, 'sine', 0.08, 0.14);
}
function endShift() {
  if (!SHIFT.on) return; SHIFT.on = false; SHIFT.chip && SHIFT.chip.classList.add('hidden');
  const s = SHIFT.st, score = shiftScore(s), mins = (SHIFT.len - Math.max(0, SHIFT.t)) / 60, spm = Math.round(s.scanned / Math.max(0.5, mins));
  const stars = score >= 2500 ? 5 : score >= 1700 ? 4 : score >= 1000 ? 3 : score >= 450 ? 2 : 1;
  let best = 0; try { best = +localStorage.getItem('till3.bestShift') || 0; } catch {}
  const isBest = score > best; if (isBest) try { localStorage.setItem('till3.bestShift', String(score)); } catch {}
  let m = $('#shiftReport'); if (!m) { m = document.createElement('div'); m.id = 'shiftReport'; m.className = 'modal'; document.body.appendChild(m); }
  const row = (k, v) => `<div class="rcRow"><span>${k}</span><b>${v}</b></div>`;
  m.innerHTML = `<div class="card reportCard"><div class="rcHead"><div class="rcLogo"></div><div><h2>End of day report</h2><small>Till 3 · Dominik · Day ${X.day || 1}</small></div></div>
  <div class="rcStars">${'★'.repeat(stars)}<span>${'★'.repeat(5 - stars)}</span></div>
  <div class="rcScore">${score.toLocaleString()} pts ${isBest ? '<em>🏆 NEW BEST!</em>' : `<small>Best: ${Math.max(best, score).toLocaleString()}</small>`}</div>
  ${row('💷 Takings', money(s.takings))}${row('🛒 Items scanned', s.scanned)}${row('⚡ Scan speed', spm + ' / min')}${row('🙂 Customers served', s.served)}
  ${row('⏳ Queue wait (customer-secs)', Math.round(s.wait))}${row('❌ Mistakes', s.mistakes)}${row('📦 Shelves filled', s.restock)}${row('🧽 Spills cleaned', s.spills)}
  ${row('🥐 Bakery trays baked', s.baked)}${row('🛍 Bags sold', s.bags)}${row('🖥 Self-checkout helps', s.sco)}
  <p class="rcNote">${stars >= 4 ? 'Outstanding shift – the area manager is impressed! 🌟' : stars === 3 ? 'Solid shift. Keep that scan speed up!' : 'Every pro started somewhere – try again! 💪'}</p>
  <div class="rcBtns"><button id="rcAgain" class="big">⏱ New shift</button><button id="rcClose">Close</button></div></div>`;
  openModal('shiftReport');
  $('#rcAgain').onclick = () => { closeModal(); startShift(SHIFT.len / 60); }; $('#rcClose').onclick = () => closeModal();
  sfx.ok && sfx.ok(); if (settings.sound) speak(`Shift complete. ${stars} stars.`);
}
function updateShift(dt) {
  if (!SHIFT.on) return; SHIFT.t -= dt; const s = SHIFT.st;
  s.wait += dt * Math.max(0, S.customers.filter(c => c.phase === 'waiting' || c.phase === 'walkIn').length - 0) * 0.5;
  if (SHIFT.chip) { const t = Math.max(0, SHIFT.t), txt = `⏱ ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')} · ${shiftScore(s)} pts · 🛒${s.scanned} 🙂${s.served} ❌${s.mistakes}`; if (SHIFT.chip.textContent !== txt) SHIFT.chip.textContent = txt; }
  if (SHIFT.t <= 0) endShift();
}

// ===================== BAKERY (bake-off oven, bays, tongs & paper bags) =====================
const BAKE_TYPES = [
  { id: 'croissant', name: 'Butter Croissant', p: 39, col: 0xd9953f },
  { id: 'baguette', name: 'French Baguette', p: 75, col: 0xd8a35a },
  { id: 'painchoc', name: 'Pain au Chocolat', p: 45, col: 0xc98a3c },
  { id: 'donut', name: 'Iced Ring Doughnut', p: 49, col: 0xf48fb1 },
  { id: 'cookie', name: 'Triple Choc Cookie', p: 45, col: 0x6d4c41 },
  { id: 'muffin', name: 'Blueberry Muffin', p: 65, col: 0x8d6e63 },
];
const BK = { x: -13.95, z: 3.55, bays: [], oven: null, state: 'idle', type: null, t: 0, carry: null, max: LOW ? 6 : 10 };
for (const b of BAKE_TYPES) { const d = { id: 'bk_' + b.id, cat: 'bakery', name: `Bakery ${b.name}`, p: b.p, kind: 'bag', c: 0xd7b98e, lab: ['IN-STORE BAKERY', b.name, 'paper bag'], lc: ['#c49a6c', '#3e2723'], dims: [0.14, 0.2, 0.07], x: {} }; PRODUCTS.push(d); b.def = d; }
function bakeGeo(id) {
  switch (id) {
    case 'croissant': return new THREE.TorusGeometry(0.045, 0.022, 6, 10, Math.PI * 1.2);
    case 'baguette': return new THREE.CapsuleGeometry ? new THREE.CapsuleGeometry(0.028, 0.32, 3, 8) : new THREE.CylinderGeometry(0.028, 0.028, 0.36, 8);
    case 'painchoc': return new THREE.BoxGeometry(0.1, 0.035, 0.07);
    case 'donut': return new THREE.TorusGeometry(0.04, 0.02, 6, 12);
    case 'cookie': return new THREE.CylinderGeometry(0.045, 0.045, 0.012, 12);
    default: return new THREE.CylinderGeometry(0.045, 0.035, 0.07, 10);
  }
}
function buildBakery() {
  const g = new THREE.Group(), x0 = BK.x, z0 = BK.z, W = 2.7;
  // unit: light wood frame + glass flaps, 2 rows x 3 bays, facing into the store (-z)
  box(W, 1.65, 0.08, M(0xe9dcc6), x0, 0.825, z0 + 0.38, g); box(W, 0.3, 0.75, M(0xc8a77a), x0, 0.15, z0 + 0.05, g); for (const sx of [-1, 1]) box(0.05, 1.65, 0.75, M(0xc8a77a), x0 + sx * W / 2, 0.825, z0 + 0.05, g); box(W + 0.06, 0.08, 0.8, M(0x6d4c41), x0, 1.69, z0 + 0.05, g);
  box(W, 0.32, 0.04, M(0x1f5fbf), x0, 1.95, z0 + 0.4, g);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) {
    const bx = x0 - W / 2 + 0.45 + c * 0.9, by = 0.55 + r * 0.55;
    box(0.86, 0.02, 0.62, M(0x5d4037), bx, by, z0 + 0.04, g); box(0.86, 0.06, 0.02, M(0xc8a77a), bx, by + 0.03, z0 - 0.27, g);
    const type = BAKE_TYPES[r * 3 + c];
    const im = new THREE.InstancedMesh(bakeGeo(type.id), M(type.col), BK.max); im.count = 0; scene.add(im);
    BK.bays.push({ type, im, n: 0, x: bx, y: by, z: z0 + 0.1 });
  }
  const glass = new THREE.Mesh(new THREE.BoxGeometry(W, 1.2, 0.02), clearMat(0xddeeff, 0.18)); glass.position.set(x0, 0.95, z0 - 0.36); glass.rotation.x = 0.12; scene.add(glass);
  // tongs + paper bag dispenser
  box(0.02, 0.22, 0.02, M(0xb0b6bc), x0 + W / 2 + 0.08, 1.2, z0 - 0.2, g); box(0.02, 0.22, 0.02, M(0xb0b6bc), x0 + W / 2 + 0.11, 1.2, z0 - 0.2, g);
  box(0.25, 0.32, 0.14, M(0xc49a6c), x0 - W / 2 - 0.16, 1.15, z0 - 0.15, g);
  // bake-off oven (stainless, glowing window) + dough freezer
  const ox = x0 - W / 2 - 0.85;
  box(0.8, 0.9, 0.75, M(0x9ea5ad), ox, 0.45, z0, g); box(0.84, 0.95, 0.78, M(0xb8bec4), ox, 1.37, z0, g); box(0.6, 0.05, 0.05, M(0x2b2f35), ox, 1.7, z0 - 0.4, g);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.42), new THREE.MeshBasicMaterial({ color: 0x221a14 })); win.position.set(ox, 1.33, z0 - 0.395); win.rotation.y = Math.PI; scene.add(win); BK.win = win;
  const lcd = canvasTex(128, 48, () => {}); BK.lcd = lcd; const lp = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.11), new THREE.MeshBasicMaterial({ map: lcd })); lp.position.set(ox, 1.68, z0 - 0.42); lp.rotation.y = Math.PI; scene.add(lp);
  const fx = ox - 0.85; box(0.72, 1.85, 0.7, M(0xf4f6f8), fx, 0.925, z0, g); box(0.04, 0.5, 0.04, M(0x8d9399), fx + 0.28, 1.1, z0 - 0.37, g);
  const fl = textPanel(0.6, 0.18, 'FROZEN DOUGH', { bg: '#2ab4ea', fg: '#fff' }, 256); fl.position.set(fx, 1.6, z0 - 0.36); fl.rotation.y = Math.PI; scene.add(fl);
  const sign = textPanel(W, 0.3, 'IN-STORE BAKERY · Baked fresh all day', { bg: '#1f5fbf', fg: '#ffd400' }, 512); sign.position.set(x0, 1.95, z0 - 0.0 + 0.38); sign.rotation.y = Math.PI; scene.add(sign);
  addCol(x0 - 0.85, z0, W + 1.9, 0.8);
  scene.add(mergeGroup(g));
  BK.oven = { x: ox, z: z0 - 0.4 }; BK.fz = { x: fx, z: z0 - 0.4 };
  drawOvenLcd();
  // interactions
  addI({ pos: V(fx, 1.1, z0 - 0.5), r: 1.4, label: () => BK.carry ? `Holding: ${BK.carry.baked ? 'baked' : 'frozen'} ${BK.carry.type.name}s` : `Take a frozen dough tray (${nextBake().name}s) ❄️`, use: () => { if (BK.carry) return say('You are already holding a tray'); BK.carry = { type: nextBake(), baked: false }; tone(300, 0.08, 'sine', 0.05); say(`❄️ Frozen ${BK.carry.type.name} tray – put it in the bake-off oven`); } });
  addI({ pos: V(ox, 1.2, z0 - 0.5), r: 1.4, label: () => BK.state === 'baking' ? `🔥 Baking ${BK.type.name}s… ${Math.ceil(BK.t)}s` : BK.state === 'done' ? `✅ Take out the baked ${BK.type.name}s` : BK.carry && !BK.carry.baked ? `Bake the ${BK.carry.type.name}s (oven)` : 'Bake-off oven – bring a frozen dough tray', use: ovenUse });
  BK.bays.forEach(b => addI({ pos: V(b.x, b.y + 0.2, b.z - 0.4), r: 1.0, prio: () => BK.carry && BK.carry.baked ? 0.7 : 0, label: () => BK.carry && BK.carry.baked ? `Fill the bay with ${BK.carry.type.name}s` : b.n ? `Use tongs: ${b.type.name} into a paper bag – ${money(b.type.p)}` : `Empty bay (${b.type.name}) – bake some!`, use: () => bayUse(b) }));
  // start with some stock
  BK.bays.forEach((b, i) => setBay(b, i % 2 ? 3 : BK.max - 2));
}
function nextBake() { let best = BK.bays[0]; for (const b of BK.bays) if (b.n < best.n) best = b; return best.type; }
function setBay(b, n) {
  b.n = clamp(n, 0, BK.max); const d = new THREE.Object3D(); b.im.count = b.n;
  for (let i = 0; i < b.n; i++) { const c = i % 5, r = Math.floor(i / 5); d.position.set(b.x - 0.32 + c * 0.16, b.y + 0.04 + r * 0.035, b.z - 0.15 + r * 0.14); d.rotation.set(b.type.id === 'croissant' || b.type.id === 'donut' ? -Math.PI / 2 : 0, b.type.id === 'baguette' ? 0 : i, b.type.id === 'baguette' ? Math.PI / 2 : 0); d.updateMatrix(); b.im.setMatrixAt(i, d.matrix); }
  b.im.instanceMatrix.needsUpdate = true;
}
function drawOvenLcd() { const c = BK.lcd.userData.g; c.fillStyle = '#071a0f'; c.fillRect(0, 0, 128, 48); c.fillStyle = BK.state === 'baking' ? '#ff9a3c' : '#43e07a'; c.font = 'bold 20px monospace'; c.textAlign = 'center'; c.fillText(BK.state === 'baking' ? `${Math.ceil(BK.t)}s 190°` : BK.state === 'done' ? 'READY' : '190° IDLE', 64, 31); BK.lcd.needsUpdate = true; }
function ovenUse() {
  if (BK.state === 'baking') return say(`🔥 Still baking – ${Math.ceil(BK.t)}s to go`);
  if (BK.state === 'done') { if (BK.carry) return say('Put down what you are holding first'); BK.carry = { type: BK.type, baked: true }; BK.state = 'idle'; BK.win.material.color.setHex(0x221a14); drawOvenLcd(); tone(600, 0.1, 'sine', 0.05); return say(`🥐 Hot tray of ${BK.type.name}s – fill the bakery bay (mind, it's hot!)`); }
  if (!BK.carry || BK.carry.baked) return say('Bring a frozen dough tray from the white freezer ❄️');
  BK.type = BK.carry.type; BK.carry = null; BK.state = 'baking'; BK.t = LOW ? 15 : 18; tone(200, 0.3, 'sawtooth', 0.04); say(`🔥 ${BK.type.name}s in the oven – ${BK.t}s timer started`); drawOvenLcd();
}
function bayUse(b) {
  if (BK.carry && BK.carry.baked) {
    if (BK.carry.type !== b.type) return say(`That's the ${b.type.name} bay – find the ${BK.carry.type.name} bay`);
    setBay(b, BK.max); BK.carry = null; task('bake'); sfx.coin(); addCoins(2); return say(`✔ ${b.type.name} bay full – smells amazing! 🥐`);
  }
  if (!b.n) return say(`Empty – bake more ${b.type.name}s (freezer → oven → bay)`);
  if (!containerOK()) return needContainer();
  setBay(b, b.n - 1); addToBag(b.type.def); say(`🥢 Tongs → paper bag: ${b.type.name} (${money(b.type.p)})`);
}
function updateBakery(dt) {
  if (BK.state === 'baking') {
    BK.t -= dt; const k = 0.5 + Math.sin(now() / 160) * 0.15; BK.win.material.color.setRGB(1 * k + 0.3, 0.45 * k, 0.1);
    BK.lcdT = (BK.lcdT || 0) + dt; if (BK.lcdT > 0.5) { BK.lcdT = 0; drawOvenLcd(); }
    if (BK.t <= 0) { BK.state = 'done'; BK.win.material.color.setHex(0xff9a3c); drawOvenLcd(); tone(1046, 0.25, 'sine', 0.1); tone(1318, 0.35, 'sine', 0.1, 0.28); say(`🔔 Ding! ${BK.type.name}s are baked`); }
  }
  // shoppers buy bakery items now and then
  BK.buyT = (BK.buyT ?? 15) - dt; if (BK.buyT <= 0) { BK.buyT = rand(10, 25); const b = pick(BK.bays.filter(b => b.n)); if (b) setBay(b, b.n - 1); }
}

// ===================== LEAFLETS & MAGAZINES =====================
const LF = { pages: {}, cur: null, idx: 0 };
function rr2(g, x, y, w, h, r, fill) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fillStyle = fill; g.fill(); }
function priceTag(g, x, y, w, h, was, now, size, save, red) {
  rr2(g, x, y, w, h, 6, '#ffd400'); if (red) rr2(g, x + 4, y + 4, w - 8, h - 8, 4, '#d0021b');
  g.fillStyle = red ? '#fff' : '#111'; g.textAlign = 'left'; g.font = `bold ${h * 0.16}px Arial`; if (was) g.fillText(was, x + 8, y + h * 0.24);
  g.font = `bold ${h * 0.12}px Arial`; if (was) g.fillText('now', x + 8, y + h * 0.42);
  g.font = `bold ${h * 0.4}px Arial Black, Arial`; g.fillText(now, x + 8, y + h * 0.8);
  g.font = `bold ${h * 0.12}px Arial`; g.fillText(size, x + 8, y + h * 0.95);
  if (save) { g.fillStyle = '#d0021b'; g.beginPath(); g.arc(x + w - h * 0.2, y + h * 0.2, h * 0.19, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold ${h * 0.08}px Arial`; g.fillText('SAVE', x + w - h * 0.2, y + h * 0.16); g.font = `bold ${h * 0.12}px Arial`; g.fillText(save, x + w - h * 0.2, y + h * 0.29); }
}
function super6Badge(g, x, y, r) { g.fillStyle = '#ff7a00'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.fill(); g.fillStyle = '#d0021b'; g.beginPath(); g.arc(x, y, r * 0.78, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `bold ${r * 0.42}px Arial Black, Arial`; g.fillText('SUPER', x, y - r * 0.02); g.font = `bold ${r * 0.62}px Arial Black, Arial`; g.fillText('6', x, y + r * 0.56); }
function drawCover(g, w, h) {
  g.fillStyle = '#0d4a47'; g.fillRect(0, 0, w, h);
  const gr = g.createRadialGradient(w * 0.5, h * 0.42, 20, w * 0.5, h * 0.42, w * 0.7); gr.addColorStop(0, 'rgba(40,140,130,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  drawAldiLogo(g, 24, 24, 92);
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = 'bold 74px Arial Black, Arial'; g.fillText('Specialbuys', 132, 96);
  g.font = 'bold 19px Arial'; g.fillText("Aldi. Officially Britain's Cheapest Supermarket", 134, 128);
  rr2(g, 24, 140, 210, 40, 8, '#1f5fbf'); g.fillStyle = '#fff'; g.font = 'bold 22px Arial'; g.fillText('In store Thur 3 Dec', 38, 168);
  g.font = 'bold 40px Arial'; g.fillText('Gift ideas galore.', 24, 232);
  // highland cow plush
  const cx = 170, cy = 420; g.fillStyle = '#8d5a2b'; for (let i = 0; i < 70; i++) { const a = Math.random() * 7, r = Math.random() * 95; g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 22, 0, 7); g.fill(); }
  g.fillStyle = '#a86b34'; for (let i = 0; i < 40; i++) { const a = Math.random() * 7, r = Math.random() * 80; g.beginPath(); g.arc(cx + Math.cos(a) * r, cy - 20 + Math.sin(a) * r * 0.7, 14, 0, 7); g.fill(); }
  g.fillStyle = '#e8dcc0'; g.beginPath(); g.ellipse(cx - 70, cy - 70, 34, 10, -0.6, 0, 7); g.ellipse(cx + 70, cy - 70, 34, 10, 0.6, 0, 7); g.fill();
  g.fillStyle = '#d9a07a'; g.beginPath(); g.ellipse(cx, cy + 30, 42, 30, 0, 0, 7); g.fill(); g.fillStyle = '#5d3a1a'; g.beginPath(); g.arc(cx - 14, cy + 32, 6, 0, 7); g.arc(cx + 14, cy + 32, 6, 0, 7); g.fill();
  // dartboard
  const dx = 470, dy = 330; [['#111', 80], ['#e8e0c8', 70], ['#c8102e', 50], ['#e8e0c8', 44], ['#1a7a3a', 22], ['#c8102e', 9]].forEach(([c, r]) => { g.fillStyle = c; g.beginPath(); g.arc(dx, dy, r, 0, 7); g.fill(); });
  g.strokeStyle = '#111'; g.lineWidth = 2; for (let k = 0; k < 20; k++) { g.beginPath(); g.moveTo(dx, dy); g.lineTo(dx + Math.cos(k * Math.PI / 10) * 70, dy + Math.sin(k * Math.PI / 10) * 70); g.stroke(); }
  // science kit box
  rr2(g, 370, 440, 170, 120, 6, '#1e88e5'); g.fillStyle = '#fff'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.fillText('SCIENCE KIT', 455, 474); g.fillStyle = '#7cff6b'; g.beginPath(); g.moveTo(430, 545); g.lineTo(450, 495); g.lineTo(462, 495); g.lineTo(482, 545); g.fill(); g.fillStyle = '#ffd400'; g.beginPath(); g.arc(510, 520, 14, 0, 7); g.fill();
  // baby doll
  g.fillStyle = '#f8bbd0'; rr2(g, 270, 470, 80, 110, 30, '#f8bbd0'); g.fillStyle = '#f2c9a0'; g.beginPath(); g.arc(310, 455, 30, 0, 7); g.fill(); g.fillStyle = '#6d4c41'; g.beginPath(); g.arc(310, 440, 28, Math.PI, 0); g.fill(); g.fillStyle = '#333'; g.beginPath(); g.arc(300, 458, 3, 0, 7); g.arc(320, 458, 3, 0, 7); g.fill();
  // race track box
  rr2(g, 40, 560, 230, 110, 6, '#ff7a00'); g.strokeStyle = '#333'; g.lineWidth = 14; g.beginPath(); g.ellipse(155, 625, 85, 30, 0, 0, 7); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([8, 8]); g.stroke(); g.setLineDash([]);
  g.fillStyle = '#c8102e'; g.fillRect(200, 590, 30, 14); g.fillStyle = '#1f5fbf'; g.fillRect(90, 646, 30, 14); g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.textAlign = 'left'; g.fillText('RACE TRACK', 52, 584);
  // price tag
  rr2(g, 340, 590, 220, 100, 8, '#ffd400'); rr2(g, 347, 597, 206, 86, 6, '#d0021b'); g.fillStyle = '#fff'; g.font = 'bold 15px Arial'; g.textAlign = 'left'; g.fillText('Christmas Gifts, from', 358, 620); g.font = 'bold 50px Arial Black, Arial'; g.fillText('£4.99', 358, 672);
  // bottom strip
  const by = 710, bh = h - by - 14, bw = (w - 48) / 3;
  rr2(g, 12, by, bw, bh, 6, '#d0021b'); rr2(g, 24 + bw, by, bw, bh, 6, '#d0021b'); rr2(g, 36 + bw * 2, by, bw, bh, 6, '#efe3cf');
  g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.fillText('SAVE 50%', 22, by + 24); g.font = 'bold 14px Arial'; g.fillText('British Apples', 22, by + 46); g.fillText('£1.39 now', 22, by + 66); g.font = 'bold 30px Arial Black, Arial'; g.fillText('69p', 22, by + 100); g.font = '12px Arial'; g.fillText('6 pack', 22, by + 118);
  super6Badge(g, 12 + bw - 28, by + 34, 22); g.textAlign = 'left'; g.fillStyle = '#c81d25'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(120 + k * 22, by + 105, 12, 0, 7); g.fill(); }
  const x2 = 34 + bw; g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.fillText('SAVE over £65', x2, by + 24); g.font = '12px Arial'; g.fillText('Nespresso Aeroccino £79', x2, by + 46); g.fillText('vs', x2, by + 62); g.font = 'bold 14px Arial'; g.fillText('Aldi Milk Frother', x2, by + 80); g.font = 'bold 30px Arial Black, Arial'; g.fillText('£12.99', x2, by + 114);
  rr2(g, x2 + bw - 46, by + 84, 22, 44, 5, '#222'); g.fillStyle = '#ccc'; g.fillRect(x2 + bw - 42, by + 79, 14, 6);
  const x3 = 46 + bw * 2; g.fillStyle = '#5d4037'; g.font = 'bold 14px Arial'; g.fillText('In store Sun 6 Dec', x3, by + 24); g.font = 'bold 26px Arial'; g.fillText('Cosy club.', x3, by + 56);
  g.fillStyle = '#0d6b3a'; g.fillRect(x3, by + 70, 46, 40); g.fillStyle = '#c8102e'; g.fillRect(x3 + 50, by + 74, 40, 36); g.fillStyle = '#8d6e63'; g.beginPath(); g.ellipse(x3 + 115, by + 100, 22, 10, 0, 0, 7); g.fill(); g.fillStyle = '#c8102e'; g.fillRect(x3 + 140, by + 66, 10, 50); g.fillStyle = '#9e9e9e'; g.fillRect(x3 + 156, by + 80, 14, 34);
}
function drawSuper6(g, w, h) {
  g.fillStyle = '#d0021b'; g.fillRect(0, 0, w, h);
  super6Badge(g, 120, 120, 96);
  g.fillStyle = '#e8b41a'; g.beginPath(); g.arc(320, 110, 70, 0, 7); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 20px Arial'; g.fillText('SAVE', 320, 88); g.font = 'bold 26px Arial'; g.fillText('UP TO', 320, 116); g.font = 'bold 34px Arial Black, Arial'; g.fillText('50%', 320, 152);
  g.textAlign = 'left'; g.font = 'bold 28px Arial'; g.fillText('In store', 410, 96); g.font = 'bold 40px Arial Black, Arial'; g.fillText('3 - 18 Dec', 410, 142);
  const tags = [['British Apples', '£1.39', '69p', '6 pack', '50%', '#c81d25'], ['Conference Pears', '£1.49', '99p', '610g', '33%', '#9ccc65'], ['Ginger', '99p', '59p', '125g', '40%', '#c8a165'], ['Large Brown Onions', '99p', '59p', '3 pack', '40%', '#a0622d'], ['White Garlic', '87p', '59p', '4 pack', '32%', '#f5f5f0'], ['Sweet Potatoes', '£1.19', '89p', '1kg', '25%', '#d2691e']];
  tags.forEach(([n, was, nw, sz, sv, col], i) => {
    const c = i % 2, r = Math.floor(i / 2), x = 20 + c * (w / 2), y = 240 + r * 210;
    g.fillStyle = col; for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x + 200 + (k % 2) * 40, y + 50 + Math.floor(k / 2) * 40, n.includes('Ginger') ? 30 : 24, n.includes('Sweet') ? 14 : n.includes('Ginger') ? 12 : 22, k, 0, 7); g.fill(); }
    g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.fillText(n, x, y + 14);
    priceTag(g, x, y + 26, 170, 150, was, nw, sz, sv, false);
  });
  drawAldiLogo(g, w - 96, h - 96, 80);
}
function drawBack(g, w, h) {
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h); drawAldiLogo(g, w / 2 - 70, 60, 140);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 34px Arial'; g.fillText('Your local store', w / 2, 260); g.font = '22px Arial';
  ['Mon–Sat 8am – 10pm', 'Sunday 10am – 4pm', '', 'Free parking · Bakery · Specialbuys', 'Super 6 fruit & veg every fortnight', '', 'Scan your staff card at Till 3 😉'].forEach((t, i) => g.fillText(t, w / 2, 320 + i * 36));
  g.fillStyle = '#ffd400'; g.font = 'bold 26px Arial'; g.fillText('When it\u2019s gone, it\u2019s gone!', w / 2, h - 60);
}
function drawMag(g, w, h, k) {
  const M2 = [['THE DAILY CHRONICLE', '#f5f5f0', '#111', 'Shoppers flock to Big Store'], ['GARDEN LIFE', '#2e7d32', '#fff', 'Winter bulbs to plant now'], ['PUZZLE TIME', '#ffd400', '#0b1f5c', '200 crosswords & sudokus'], ['TASTY KITCHEN', '#c8102e', '#fff', 'Christmas dinner for less']][k];
  g.fillStyle = M2[1]; g.fillRect(0, 0, w, h); g.fillStyle = M2[2]; g.textAlign = 'center'; g.font = `bold ${k ? 54 : 42}px Georgia, serif`; g.fillText(M2[0], w / 2, 80);
  g.fillRect(30, 100, w - 60, 4); g.font = 'bold 34px Arial'; g.fillText(M2[3], w / 2, 170);
  for (let i = 0; i < 8; i++) { g.globalAlpha = 0.25; g.fillRect(40, 220 + i * 70, w - 80, 40); } g.globalAlpha = 1; g.font = 'bold 30px Arial'; g.fillText(k === 0 ? '£1.20' : '£2.99', w - 80, h - 40);
}
function pageTex(key, fn) { if (LF.pages[key]) return LF.pages[key]; const c = document.createElement('canvas'); c.width = 600; c.height = 850; fn(c.getContext('2d'), 600, 850); return (LF.pages[key] = c); }
const LEAFLETS = { aldi: [['cover', drawCover], ['super6', drawSuper6], ['back', drawBack]] };
for (let k = 0; k < 4; k++) LEAFLETS['mag' + k] = [['mag' + k, (g, w, h) => drawMag(g, w, h, k)]];
function openLeaflet(id) {
  LF.cur = id; LF.idx = 0; let m = $('#leaflet');
  if (!m) { m = document.createElement('div'); m.id = 'leaflet'; m.className = 'modal'; m.innerHTML = `<div class="lfWrap"><div class="lfBook"><img id="lfImg"><div id="lfFlip" class="lfFlip"></div></div><div class="lfBar"><button id="lfPrev">◀</button><span id="lfNum"></span><button id="lfNext">▶</button><button id="lfClose">✖</button></div></div>`; document.body.appendChild(m);
    $('#lfPrev').onclick = () => flipLeaflet(-1); $('#lfNext').onclick = () => flipLeaflet(1); $('#lfClose').onclick = () => closeModal();
    let sx = null; const bk = m.querySelector('.lfBook'); bk.addEventListener('pointerdown', e => sx = e.clientX); bk.addEventListener('pointerup', e => { if (sx === null) return; const d = e.clientX - sx; sx = null; if (Math.abs(d) > 30) flipLeaflet(d < 0 ? 1 : -1); else flipLeaflet(e.clientX > innerWidth / 2 ? 1 : -1); }); }
  showLeafletPage(); openModal('leaflet'); tone(900, 0.04, 'sine', 0.04);
}
function showLeafletPage() { const pg = LEAFLETS[LF.cur][LF.idx]; $('#lfImg').src = pageTex(pg[0], pg[1]).toDataURL('image/jpeg', 0.85); $('#lfNum').textContent = `${LF.idx + 1} / ${LEAFLETS[LF.cur].length}`; }
function flipLeaflet(d) {
  const n = LEAFLETS[LF.cur].length, ni = LF.idx + d; if (ni < 0 || ni >= n) return;
  const f = $('#lfFlip'); f.style.backgroundImage = `url(${$('#lfImg').src})`; f.className = 'lfFlip ' + (d > 0 ? 'fwd' : 'back'); void f.offsetWidth; f.classList.add('go');
  LF.idx = ni; showLeafletPage(); tone(1400, 0.03, 'triangle', 0.03); setTimeout(() => f.className = 'lfFlip', 600);
}
function buildLeafletStands() {
  const cov = new THREE.CanvasTexture(pageTex('cover', drawCover)), s6 = new THREE.CanvasTexture(pageTex('super6', drawSuper6));
  for (const t of [cov, s6]) t.colorSpace = THREE.SRGBColorSpace;
  const cm = new THREE.MeshBasicMaterial({ map: cov }), sm = new THREE.MeshBasicMaterial({ map: s6 });
  const g = new THREE.Group();
  const stand = (x, z, ry, label) => {
    const s = new THREE.Group(), sg0 = new THREE.Group(); box(0.5, 1.25, 0.06, M(0x1f5fbf), 0, 0.62, 0, sg0); box(0.55, 0.05, 0.3, M(0x2b2f35), 0, 0.02, 0, sg0); s.add(mergeGroup(sg0));
    for (let k = LOW ? 1 : 0; k < (LOW ? 2 : 3); k++) { if (!LOW) box(0.46, 0.02, 0.07, clearMat(0xffffff, 0.5), 0, 0.42 + k * 0.32, 0.06, s); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.28), k === 1 ? sm : cm); p.position.set(-0.11, 0.55 + k * 0.32, 0.07); p.rotation.x = -0.15; s.add(p); const p2 = p.clone(); p2.material = k === 1 ? cm : sm; p2.position.x = 0.11; s.add(p2); }
    const hd = textPanel(0.5, 0.12, 'FREE · Take one', { bg: '#ffd400', fg: '#0b1f5c' }, 256); hd.position.set(0, 1.32, 0.04); s.add(hd);
    s.position.set(x, 0, z); s.rotation.y = ry; scene.add(s); addCol(x, z, 0.5, 0.35);
    addI({ pos: V(x, 1.0, z), r: 1.4, label: () => `📰 Read the ${label} leaflet`, use: () => openLeaflet('aldi') });
  };
  stand(-7.3, 2.9, 0, 'Specialbuys'); stand(-3.4, 2.9, 0, 'Specialbuys'); stand(1.6, 1.2, Math.PI, 'Super 6'); stand(-3.0, 1.2, Math.PI, 'Specialbuys');
  // magazine / newspaper rack
  const mx = 22.6, mz = 1.0, r = new THREE.Group(); box(1.6, 1.3, 0.35, M(0x6d4c41), 0, 0.65, 0, r);
  for (let k = 0; k < 4; k++) { const t = new THREE.CanvasTexture(pageTex('mag' + k, (gg, w, h) => drawMag(gg, w, h, k))); t.colorSpace = THREE.SRGBColorSpace; const mm = new THREE.MeshBasicMaterial({ map: t }); for (let row = 0; row < 2; row++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.42), mm); p.position.set(-0.57 + k * 0.38, 0.45 + row * 0.55, -0.19); p.rotation.set(0.2, Math.PI, 0); r.add(p); } }
  const mh = textPanel(1.6, 0.18, 'NEWSPAPERS & MAGAZINES', { bg: '#0b1f5c', fg: '#fff' }, 512); mh.position.set(0, 1.42, -0.18); mh.rotation.y = Math.PI; r.add(mh);
  r.position.set(mx, 0, mz); scene.add(r); addCol(mx, mz, 1.65, 0.4);
  addI({ pos: V(mx, 1.0, mz - 0.4), r: 1.5, label: () => '📰 Browse the newspapers & magazines', use: () => openLeaflet('mag' + randi(0, 3)) });
  // Super 6 shelf signs in fruit & veg
  const s6T = canvasTex(256, 160, (c, w, h) => { c.fillStyle = '#d0021b'; c.fillRect(0, 0, w, h); super6Badge(c, 60, 72, 52); c.fillStyle = '#fff'; c.textAlign = 'left'; c.font = 'bold 26px Arial'; c.fillText('Super 6', 122, 56); c.font = 'bold 16px Arial'; c.fillText('Save up to 50%', 122, 82); c.fillText('In store 3-18 Dec', 122, 106); c.font = 'bold 13px Arial'; c.fillText('Apples · Pears · Ginger · Onions', 12, 146); });
  const s6m = new THREE.MeshBasicMaterial({ map: s6T, side: THREE.DoubleSide });
  for (const z of LOW ? [-14] : [-10.5, -16, -21.5]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8), s6m); p.position.set(-12.25, 2.55, z); p.rotation.y = Math.PI / 2; scene.add(p); box(0.01, 0.6, 0.01, M(0x555555), -12.25, 3.2, z, scene); }
  // Super 6 price cards on the island
  const s6p = PRODUCTS.filter(p => p.x && p.x.super6);
  s6p.forEach((d, i) => { const t = canvasTex(128, 96, (c, w, h) => priceTag(c, 2, 2, w - 4, h - 4, money(d.x.super6), money(d.p), d.name.split(' ').pop(), Math.round((1 - d.p / d.x.super6) * 100) + '%', false)); const p = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.24), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide })); p.position.set(-11.2 + (i % 2 ? 0.52 : -0.52), 1.12, -9.3 - Math.floor(i / 2) * 1.6); p.rotation.y = i % 2 ? -Math.PI / 2 : Math.PI / 2; scene.add(p);
    addI({ pos: V(p.position.x, 1.0, p.position.z), r: 0.9, label: () => `Pick up ${d.name} – Super 6 ${money(d.p)} (was ${money(d.x.super6)})`, use: () => { if (!containerOK()) return needContainer(); addToBag(d); say(`🧺 ${d.name} – Super 6!`); } }); });
}
function updateMore(dt) { updateShift(dt); updateBakery(dt); }
$('#tabCtrl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const c = b.dataset.c; if (c === 'shift') { closeModal(); SHIFT.on ? endShift() : startShift(+b.dataset.m || 5); } if (c === 'leaflet') { openLeaflet('aldi'); } });
{
  const _x = extraCtrlRows; extraCtrlRows = row => (SHIFT.on ? row('⏱ Shift in progress', `<button data-c="shift">END NOW</button>`) : row('⏱ Shift mode', `<button data-c="shift" data-m="3">3 MIN</button> <button data-c="shift" data-m="5">5 MIN</button> <button data-c="shift" data-m="10">10</button>`)) + row('📰 Aldi leaflet', `<button data-c="leaflet">READ</button>`) + _x(row);
}
buildBakery(); buildLeafletStands(); X.ready5 = true;
Object.assign(window.__game, { SHIFT, startShift, endShift, BK, ovenUse, bayUse, openLeaflet, flipLeaflet, LF });

// ===================== ROLLER SHUTTERS (entrance/exit + dock) =====================
const SH = { list: [], k: 0, target: 0, rattleT: 0 };
function ribTex() { return canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#a7aeb5'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 16) { g.fillStyle = '#c3c9cf'; g.fillRect(0, y, w, 4); g.fillStyle = '#7f868d'; g.fillRect(0, y + 11, w, 4); g.fillStyle = '#6b7178'; g.fillRect(0, y + 15, w, 1); } g.fillStyle = 'rgba(0,0,0,0.15)'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1, h); }); }
function buildShutters() {
  const g = new THREE.Group(), H = 2.62, Z = STORE.z1 + 0.24;
  for (const D of [DOOR, DOOR2]) {
    const W = D.w + 0.4;
    const t = ribTex(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(W / 0.5, H / 0.25);
    const m = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.04), new THREE.MeshLambertMaterial({ map: t })); m.position.set(D.x, H, Z); scene.add(m);
    const bar = box(W, 0.06, 0.07, M(0x5a5f66), D.x, H, Z, scene);
    box(W + 0.2, 0.36, 0.36, M(0x8d9399), D.x, H + 0.18, Z + 0.06, g); box(W + 0.22, 0.04, 0.38, M(0x6b7178), D.x, H + 0.37, Z + 0.06, g);
    for (const sx of [-1, 1]) box(0.08, H, 0.1, M(0x6b7178), D.x + sx * (W / 2 + 0.04), H / 2, Z, g);
    const sh = { m, bar, t, W, H, x: D.x, z: Z, rep: H / 0.25 };
    SH.list.push(sh);
    colliders.push({ x0: D.x - W / 2, x1: D.x + W / 2, z0: Z - 0.1, z1: Z + 0.1, active: () => SH.k > 0.55 });
  }
  // key switches by the doors (outside on the pier between the doors, and inside)
  const ksT = canvasTex(64, 96, (c, w, h) => { c.fillStyle = '#d6dade'; c.fillRect(0, 0, w, h); c.fillStyle = '#222'; c.font = 'bold 11px Arial'; c.textAlign = 'center'; c.fillText('SHUTTER', w / 2, 14); c.fillStyle = '#1b5e20'; c.fillRect(10, 22, 18, 14); c.fillStyle = '#b71c1c'; c.fillRect(36, 22, 18, 14); c.fillStyle = '#fff'; c.font = 'bold 9px Arial'; c.fillText('UP', 19, 32); c.fillText('DN', 45, 32); c.fillStyle = '#ffc20e'; c.beginPath(); c.arc(w / 2, 62, 14, 0, 7); c.fill(); c.fillStyle = '#333'; c.fillRect(w / 2 - 2, 52, 4, 20); });
  const ksm = new THREE.MeshLambertMaterial({ map: ksT });
  for (const [x, z, ry] of [[-7.35, STORE.z1 + 0.32, 0], [-10.6, STORE.z1 - 0.18, Math.PI]]) {
    const k = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.05), [M(0x8d9399), M(0x8d9399), M(0x8d9399), M(0x8d9399), ksm, ksm]); k.position.set(x, 1.35, z); k.rotation.y = ry; scene.add(k);
    addI({ pos: V(x, 1.3, z + Math.cos(ry) * 0.6), r: 1.3, label: () => `🔑 Shutter key switch – ${SH.target ? 'RAISE' : 'LOWER'} the shutters`, use: () => setShutters(!SH.target) });
  }
  // dock: shutter box + guide rails
  if (world.dockShutter) { const d = world.dockShutter.position; box(DOCK.w + 0.3, 0.45, 0.45, M(0x8d9399), DOCK.x, DOCK.h + 0.22, d.z + 0.05, g); for (const sx of [-1, 1]) box(0.1, DOCK.h, 0.14, M(0x6b7178), DOCK.x + sx * (DOCK.w / 2 + 0.05), DOCK.h / 2, d.z, g); }
  scene.add(mergeGroup(g));
  applyShutters();
}
function setShutters(down) {
  SH.target = down ? 1 : 0; ac();
  say(down ? '🔻 Shutters coming down…' : '🔺 Shutters going up…'); tone(down ? 300 : 420, 0.12, 'square', 0.04);
  if (down && world.dock) world.dock.target = 0;
  if (!down && !X.closed) setTimeout(() => { if (!SH.target) X.doorMode = 'auto'; }, 4500);
}
function applyShutters() {
  for (const s of SH.list) { const h = Math.max(0.02, SH.k) * s.H; s.m.scale.y = h / s.H; s.m.position.y = s.H - h / 2; s.t.repeat.y = s.rep * (h / s.H); s.bar.position.y = s.H - h; s.m.visible = SH.k > 0.01; }
}
function updateShutters(dt) {
  let moving = false;
  if (Math.abs(SH.k - SH.target) > 0.001) { SH.k += clamp(SH.target - SH.k, -dt * 0.22, dt * 0.22); applyShutters(); moving = true; if (Math.abs(SH.k - SH.target) <= 0.001) { SH.k = SH.target; tone(120, 0.18, 'square', 0.05); say(SH.k ? '🔒 Shutters down' : '🔓 Shutters up'); } }
  const dk = world.dock; if (dk) { const d = Math.abs((dk.open || 0) - (SH.lastDock ?? 0)); SH.lastDock = dk.open || 0; if (d > 0.0005) moving = true; }
  if (moving && settings.sound) { SH.rattleT -= dt; if (SH.rattleT <= 0) { SH.rattleT = 0.055; const v = 0.012 + 0.03 * (settings.vol ?? 0.8); tone(rand(70, 150), 0.04, 'square', v); if (Math.random() < 0.3) tone(rand(900, 1400), 0.02, 'triangle', v * 0.4); } }
  if (SH.k > 0.5 && X.doorMode !== 'locked') X.doorMode = 'locked';
}
{
  const _x = extraCtrlRows; extraCtrlRows = row => row('🪟 Roller shutters', `<button data-c="shut">${SH.target ? 'RAISE' : 'LOWER'}</button>`) + row('🚚 Dock shutter', `<button data-c="dockshut">${world.dock && world.dock.target ? 'CLOSE' : 'OPEN'}</button>`) + _x(row);
  $('#tabCtrl').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const c = b.dataset.c; if (c === 'shut') { setShutters(!SH.target); renderCtrl(); } if (c === 'dockshut' && world.dock) { world.dock.target = world.dock.target ? 0 : 1; world.dock.t = 999; renderCtrl(); } });
  const _um = updateMore; updateMore = dt => { _um(dt); updateShutters(dt); };
}
buildShutters(); X.ready6 = true;
Object.assign(window.__game, { SH, setShutters, applyShutters });
Object.assign(window.__game, { world });

// =====================================================================
// ---------- v7.2: running, free mode (sandbox), customer mode, staff SCO ----------
// =====================================================================
const RUN = { on: false, auto: false, edgeT: 0, k: 0, stepT: 0 };
const FREE = { cust: true, noclip: false, fly: false, cam: null, vy: 0, look: null };
X.free = false; X.cmode = false;
try { const rc = localStorage.getItem('till3.realCoins'); if (rc != null) { X.coins = +rc || 0; localStorage.removeItem('till3.realCoins'); saveProg(); $('#sCoins').textContent = X.coins; } } catch {}

// ---- running ----
function runUI() { const b = $('#bRun'); const on = RUN.on || RUN.auto; b.classList.toggle('on', on); b.classList.toggle('auto', RUN.auto && !RUN.on); b.textContent = on ? '🏃 RUNNING' : '🏃 RUN'; }
$('#bRun').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); ac(); RUN.on = !RUN.on; tone(RUN.on ? 880 : 520, 0.05, 'triangle', 0.05); runUI(); say(RUN.on ? '🏃 Running! (tap again to walk)' : '🚶 Walking', 1200); });
function footstep(run) {
  if (!settings.sound) return; const v = (run ? 0.06 : 0.04) * (settings.vol ?? 0.8);
  tone(rand(70, 100), 0.05, 'triangle', v); if (!LOW) tone(rand(180, 240), 0.025, 'sine', v * 0.35, 0.01);
}
const _layout72 = layout; layout = function () { _layout72(); player.baseFov = camera.fov; };
player.baseFov = camera.fov;
updateWalk = function (dt) {
  if (X.drone) return;
  const k = player.keys;
  let fx = -player.joy.y, sx = player.joy.x;
  const jm = Math.hypot(player.joy.x, player.joy.y);
  if (jm > 0.95) { RUN.edgeT += dt; if (RUN.edgeT > 0.6 && !RUN.auto) { RUN.auto = true; runUI(); } }
  else { RUN.edgeT = 0; if (RUN.auto && jm < 0.7) { RUN.auto = false; runUI(); } }
  if (k.KeyW || k.ArrowUp) fx += 1; if (k.KeyS || k.ArrowDown) fx -= 1;
  if (k.KeyD) sx += 1; if (k.KeyA) sx -= 1;
  if (k.ArrowLeft) player.yaw += 1.8 * dt; if (k.ArrowRight) player.yaw -= 1.8 * dt;
  const mag = Math.min(1, Math.hypot(fx, sx));
  const running = (RUN.on || RUN.auto || k.ShiftLeft || k.ShiftRight) && mag > 0.05;
  RUN.k += ((running ? 1 : 0) - RUN.k) * Math.min(1, dt * 6);
  if (mag > 0.05) {
    const dist = 2.4 * walkMul() * (1 + RUN.k) * dt;               // up to 2× walk speed
    const fwd = V(-Math.sin(player.yaw), 0, -Math.cos(player.yaw)), right = V(Math.cos(player.yaw), 0, -Math.sin(player.yaw));
    const mv = fwd.multiplyScalar(fx).add(right.multiplyScalar(sx)); if (mv.length() > 1) mv.normalize();
    const n = Math.max(1, Math.ceil(dist * mv.length() / 0.08));    // sub-steps: never tunnel through walls/shelves
    for (let i = 0; i < n; i++) {
      player.pos.addScaledVector(mv, dist / n);
      if (X.free && FREE.noclip) { player.pos.x = clamp(player.pos.x, -40, 40); player.pos.z = clamp(player.pos.z, -40, 45); } else collide(player.pos);
    }
    RUN.stepT -= dt * (running ? 1.75 : 1) * Math.max(0.5, mag);
    if (RUN.stepT <= 0) { RUN.stepT = 0.5; footstep(running); }
  } else RUN.stepT = Math.min(RUN.stepT, 0.12);
  const amp = 0.025 + 0.025 * RUN.k, per = 140 - 55 * RUN.k;
  const bob = mag > 0.05 ? Math.sin(now() / per) * amp : 0, sway = mag > 0.05 ? Math.sin(now() / (per * 2)) * 0.012 * RUN.k : 0;
  camera.position.set(player.pos.x, 1.62 + bob + (inv.carry === 'scrubber' ? 0.4 : 0), player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, sway, 'YXZ');
  const fov = (player.baseFov || camera.fov) + 7 * RUN.k;            // little FOV kick when sprinting
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
};

// ---- free mode ----
function setFree(on) {
  X.free = on; X.freeT = now();
  $('#freeBadge').classList.toggle('hidden', !on); $('#hud').classList.toggle('free', on);
  $('#mFree').textContent = '🧪 Free mode: ' + (on ? 'ON' : 'OFF'); $('#mFreeTools').classList.toggle('hidden', !on);
  if (on) {
    try { if (localStorage.getItem('till3.realCoins') == null) localStorage.setItem('till3.realCoins', X.coins); } catch {}
    X.coins = 999999; $('#sCoins').textContent = '∞';
    if (SHIFT.on) { SHIFT.on = false; SHIFT.chip && SHIFT.chip.classList.add('hidden'); }
    unlockAll(true);
    say('🧪 FREE MODE – sandbox! No timer, no pressure, everything unlocked, unlimited 🪙. Tools: ☰ → Free mode tools', 4000);
  } else {
    try { const rc = localStorage.getItem('till3.realCoins'); if (rc != null) { X.coins = +rc || 0; localStorage.removeItem('till3.realCoins'); } } catch {}
    saveProg(); $('#sCoins').textContent = X.coins;
    X.spillT = rand(40, 75); X.faultT = rand(35, 70); FREE.noclip = false; if (FREE.fly) { FREE.fly = false; $('#hud').classList.remove('fly'); }
    if (!FREE.cust) setCustomers(true);
    say('Free mode off – back to a normal shift 🙂');
  }
}
function unlockAll(quiet) {
  X.scoSigned = true;
  if (!X.keyIn && KB.keyMesh) { X.keyIn = true; KB.keyMesh.rotation.y = Math.PI / 2; }
  if (X.closed) openStore();
  if (X.doorMode === 'locked') X.doorMode = 'auto';
  if (SH.k > 0 || SH.target) setShutters(false);
  if (world.dock) world.dock.target = 1;
  if (!quiet) say('🔓 Everything unlocked – doors, shutters, dock, staff areas, SCO staff mode & manager keys');
}
function setCustomers(on) {
  FREE.cust = on;
  if (!on) { for (const st of stations) if (st.kind === 'sco' && st.cust) releaseCust(st); S.spawnT = 1e9; X.scoSpawnT = 1e9; }
  else { S.spawnT = 2; X.scoSpawnT = 2; }
  say(on ? '👥 Customers ON' : '👥 Customers OFF – the store is all yours');
}
// hide crowds while rendering when customers are off (no state is changed)
const _render72 = renderer.render.bind(renderer);
renderer.render = (sc, cam) => {
  if (!(X.free && !FREE.cust)) return _render72(sc, cam);
  const hid = []; for (const a of [shoppers, queuers, walkers]) for (const s of a) if (s.mesh.visible) { s.mesh.visible = false; hid.push(s.mesh); }
  _render72(sc, cam); for (const m of hid) m.visible = true;
};
const _cardHint72 = cardHint; cardHint = function () { if (X.free) { if (now() - (X.freeT || 0) < 3000) return; return staffCardScan(); } return _cardHint72(); };
const _startShift72 = startShift; startShift = function (m) { if (X.free) return say('⏱ No shifts in Free mode – turn it off in ☰ to play a timed shift'); return _startShift72(m); };
const _openStaff72 = openStaff;
openStaff = function (st) {
  if (X.cmode && !X.free) { if (st && st.fault && st === scoSt) custHelp(); else say('🙂 That’s for staff only – you’re a customer today'); return; }
  _openStaff72(st);
  $('#stServe').classList.toggle('hidden', !(staffSt && staffSt.kind === 'sco' && staffSt.cust));
};
// free panel
function frRender() {
  $('#frTime').value = X.timeMode === 'auto' ? X.tod : { day: 13, sunset: 17.9, night: 22.5 }[X.timeMode];
  $('#frTimeL').textContent = fmtTime(+$('#frTime').value);
  document.querySelector('[data-f="cust"]').textContent = '👥 Customers: ' + (FREE.cust ? 'ON' : 'OFF');
  document.querySelector('[data-f="noclip"]').textContent = '👻 Noclip: ' + (FREE.noclip ? 'ON' : 'OFF');
  document.querySelector('[data-f="fly"]').textContent = X.drone && FREE.fly ? '🛬 Land drone' : '🚁 Fly drone';
  const q = $('#frQ').value.trim().toLowerCase();
  const list = PRODUCTS.filter(p => !['bale', 'spill', 'tasks', 'temp', 'serve', 'kettle'].includes(p.cat) && (!q || p.name.toLowerCase().includes(q) || p.cat.includes(q))).slice(0, 80);
  $('#frList').innerHTML = list.map(p => `<button data-id="${p.id}"><span>${p.name}</span><b>${money(p.p || p.perKg || 0)}${p.loose ? '/kg' : ''} ＋</b></button>`).join('') || '<p class="fine">Nothing found</p>';
}
function openFreeTools() { S.paused = true; frRender(); openModal('freeP'); }
$('#mFreeTools').onclick = openFreeTools;
$('#mFree').onclick = () => { ac(); setFree(!X.free); };
$('#frClose').onclick = () => { closeModal(); S.paused = false; };
$('#frQ').addEventListener('input', frRender);
$('#frTime').addEventListener('input', e => { X.timeMode = 'auto'; X.tod = +e.target.value; X.timeSpeed = 0; applyEnv(); $('#frTimeL').textContent = fmtTime(X.tod) + ' (frozen)'; });
$('#frList').addEventListener('click', e => {
  const b = e.target.closest('button[data-id]'); if (!b) return; const d = PRODUCTS.find(p => p.id === b.dataset.id); if (!d) return;
  addToBag(d.loose ? Object.assign({}, d, { p: Math.round((d.perKg || 100) * 0.5) }) : d); say(`🧺 Took ${d.name}`); b.classList.add('got');
});
$('#freeP').addEventListener('click', e => {
  const b = e.target.closest('button[data-f]'); if (!b) return; ac(); const f = b.dataset.f;
  if (f === 'cust') setCustomers(!FREE.cust);
  if (f === 'spawn') { if (!S.open) staffCardScan(); S.spawnT = 0; if (S.customers.length >= 2) say('Two customers already on the way 🙂'); else { spawnCustomer(); say('➕ Customer coming to Till 3'); } }
  if (f === 'noclip') { FREE.noclip = !FREE.noclip; say(FREE.noclip ? '👻 Noclip ON – walk through walls & shelves' : '🧱 Noclip OFF'); }
  if (f === 'fly') { closeModal(); S.paused = false; if (X.drone && FREE.fly) return landFly(); FREE.fly = true; if (!X.drone) setDrone(true); else startFly(); return; }
  if (f === 'w') setWeather(b.dataset.w);
  if (f === 'fire') { closeModal(); S.paused = false; return X.evac ? resetAlarm() : fireAlarm(); }
  if (f === 'spill') { const n = X.spillT; spawnSpill(); X.spillT = n; say('🫗 Spill spawned in the aisles'); }
  if (f === 'doors') unlockAll(false);
  frRender();
});
// fly / noclip drone
function startFly() {
  FREE.cam = { x: 0, y: 16, z: 22, yaw: 0, pitch: -0.5 };
  $('#hud').classList.add('fly'); camera.rotation.order = 'YXZ';
  say('🚁 Fly mode – stick: fly · drag: look · ⬆️⬇️ up/down · 🛬 land (noclip)', 3500);
}
function landFly() { FREE.fly = false; $('#hud').classList.remove('fly'); if (X.drone) setDrone(false); }
const _setDrone72 = setDrone;
setDrone = function (on) { _setDrone72(on); if (on && X.free && FREE.fly) startFly(); if (!on) { $('#hud').classList.remove('fly'); FREE.fly = false; } };
const _applyDrone72 = applyDrone;
applyDrone = function (dt) {
  if (!(X.drone && X.free && FREE.fly && FREE.cam)) return _applyDrone72(dt);
  const c = FREE.cam, k = player.keys;
  let fx = -player.joy.y, sx = player.joy.x; if (k.KeyW || k.ArrowUp) fx += 1; if (k.KeyS || k.ArrowDown) fx -= 1; if (k.KeyD) sx += 1; if (k.KeyA) sx -= 1;
  let vy = FREE.vy; if (k.KeyR || k.PageUp) vy = 1; if (k.KeyF || k.PageDown) vy = -1;
  if (k.ArrowLeft) c.yaw += 1.6 * dt; if (k.ArrowRight) c.yaw -= 1.6 * dt;
  const sp = (RUN.on || k.ShiftLeft ? 16 : 8) * dt;
  const cp = Math.cos(c.pitch);
  c.x += (-Math.sin(c.yaw) * cp * fx + Math.cos(c.yaw) * sx) * sp; c.z += (-Math.cos(c.yaw) * cp * fx - Math.sin(c.yaw) * sx) * sp; c.y += (Math.sin(c.pitch) * fx + vy) * sp;
  c.x = clamp(c.x, -120, 120); c.z = clamp(c.z, -120, 140); c.y = clamp(c.y, 0.4, 90);
  camera.position.set(c.x, c.y, c.z); camera.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
};
addEventListener('pointerdown', e => {
  if (!(X.drone && X.free && FREE.fly && FREE.cam) || e.target !== canvas) return;
  e.stopImmediatePropagation(); e.preventDefault(); FREE.look = { id: e.pointerId, x: e.clientX, y: e.clientY };
}, true);
addEventListener('pointermove', e => { const l = FREE.look; if (!l || e.pointerId !== l.id) return; e.stopImmediatePropagation(); FREE.cam.yaw -= (e.clientX - l.x) * 0.005; FREE.cam.pitch = clamp(FREE.cam.pitch - (e.clientY - l.y) * 0.005, -1.5, 1.2); l.x = e.clientX; l.y = e.clientY; }, true);
addEventListener('pointerup', e => { if (FREE.look && e.pointerId === FREE.look.id) { FREE.look = null; e.stopImmediatePropagation(); } }, true);
for (const [id, v] of [['#bUp', 1], ['#bDown', -1]]) { const b = $(id); b.addEventListener('pointerdown', e => { e.preventDefault(); FREE.vy = v; }); for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, () => { FREE.vy = 0; }); }
$('#bLand').onclick = landFly;

// ---- customer mode ----
const CUST = { wallet: 4000, list: [], bought: [], spent: 0, receipts: 0, byeShown: false, alarmT: 0, listOn: true, lastR: null };
const CAT_NAME = { bakery: '🥖 Bread / bakery', cupboard: '🥫 Cupboard staple', dairy: '🥛 Milk / dairy', drinks: '🧃 Drinks', fruit: '🍎 Fruit & veg', snacks: '🍫 Snacks', meat: '🥩 Meat', house: '🧻 Household', frozen: '❄️ Frozen', xmas: '🎄 Christmas treat' };
function custUI() {
  const tot = inv.bag.reduce((s, d) => s + (d.p || 0), 0);
  $('#cWallet').textContent = `👛 ${money(CUST.wallet)} cash`; $('#cRun').textContent = `${inv.carry === 'trolley' ? '🛒' : '🧺'} ${inv.bag.length} · ${money(tot)}${CUST.bought.length ? ` · 🛍 ${CUST.bought.length} paid` : ''}`;
  const sl = $('#shopList'); sl.innerHTML = '<b>📝 Shopping list</b>' + CUST.list.map(l => `<div class="${l.done ? 'done' : ''}">${l.done ? '☑' : '☐'} ${CAT_NAME[l.cat]}</div>`).join('');
  sl.classList.toggle('hidden', !(X.cmode && CUST.listOn));
}
$('#bList').onclick = () => { CUST.listOn = !CUST.listOn; custUI(); };
function startCustomer() {
  ac(); if (!S.started) { S.started = true; $('#hud').classList.remove('hidden'); }
  closeModal(); S.paused = false;
  if (S.open) staffCardScan(true);
  X.cmode = true; $('#hud').classList.add('cust'); $('#custBar').classList.remove('hidden');
  if (S.mode !== 'walk') setMode('walk');
  if (inv.carry) dropCarry(); if (inv.carry) dropCarry(); inv.bag = []; updateInvHUD();
  CUST.wallet = 4000; CUST.bought = []; CUST.spent = 0; CUST.byeShown = false; CUST.listOn = true;
  const cats = Object.keys(CAT_NAME).filter(c => BY_CAT[c] && BY_CAT[c].length).sort(() => Math.random() - 0.5);
  CUST.list = cats.slice(0, 5).map(c => ({ cat: c, done: false }));
  player.pos.set(-4.6, 0, 12.4); player.yaw = 0.05; player.pitch = -0.02;
  for (const sg of signs) if (sg.x !== undefined && sg.n <= 2 && !sg.open) setOtherTill(sg, true);
  if (X.closed) openStore(); if (X.doorMode === 'locked') X.doorMode = 'auto'; if (SH.k > 0 || SH.target) setShutters(false);
  custUI(); setTimeout(() => say('🛒 You’re a customer! Grab a trolley from the bay (£1 coin) or a 🧺 basket inside the door, then tick off your list.', 5000), 300);
}
function exitCustomer() {
  X.cmode = false; $('#hud').classList.remove('cust'); $('#custBar').classList.add('hidden'); $('#shopList').classList.add('hidden');
  if (inv.carry) dropCarry(); if (inv.carry) dropCarry(); inv.bag = []; updateInvHUD(); closeModal(); S.paused = false; setMode('till'); say('🧑‍💼 Back to work at Till 3 – scan your staff card to open');
}
$('#bCust').onclick = () => { $('#bStart').click(); setTimeout(startCustomer, 50); };
$('#bFree').onclick = () => { X.freeT = now(); $('#bStart').click(); setFree(true); };
$('#mCust').onclick = () => { X.cmode ? exitCustomer() : startCustomer(); };
$('#bMenu').addEventListener('click', () => { $('#mCust').textContent = X.cmode ? '🧑‍💼 Back to work (play as staff)' : '🛒 Play as customer'; $('#mFree').textContent = '🧪 Free mode: ' + (X.free ? 'ON' : 'OFF'); $('#mFreeTools').classList.toggle('hidden', !X.free); });
const _takeCarry72 = takeCarry;
takeCarry = function (kind, obj) {
  const had = inv.carry;
  if (X.cmode && kind === 'trolley' && !had && !obj.userData.coinIn) {
    if (CUST.wallet < 100) { say('No £1 coin left – grab a 🧺 basket instead'); sfx.buzz(); return; }
    CUST.wallet -= 100; obj.userData.coinIn = true;
  }
  _takeCarry72(kind, obj);
  if (X.cmode && kind === 'trolley' && !had && inv.carry === 'trolley') { tone(1300, 0.04, 'triangle', 0.07); tone(600, 0.08, 'square', 0.05, 0.09); setTimeout(() => say('🪙 £1 coin in the slot – clunk! Trolley unlocked. Pick things off the shelves ✋', 3000), 50); }
  if (X.cmode) custUI();
};
const _dropCarry72 = dropCarry;
dropCarry = function () {
  const o = inv.carryObj, c = inv.carry; _dropCarry72();
  if (X.cmode && c === 'trolley' && o && o.userData.coinIn && !inv.carry && player.pos.z > 4.5 && player.pos.z < 8.5 && player.pos.x > 0 && player.pos.x < 15) { o.userData.coinIn = false; CUST.wallet += 100; sfx.coin(); say('🪙 Trolley back in the bay – £1 coin returned'); }
  if (X.cmode) custUI();
};
const _addToBag72 = addToBag;
addToBag = function (def) { _addToBag72(def); if (X.cmode) { const l = CUST.list.find(l => !l.done && l.cat === def.cat); if (l) { l.done = true; setTimeout(() => say(`☑ Ticked off: ${CAT_NAME[l.cat]}${CUST.list.every(l => l.done) ? ' – list complete! Head to a till 🧾' : ''}`), 900); } custUI(); } };
// staffed till as a customer
const CT = { sg: null, items: [], lines: [], timer: null, paid: false };
const ctTot = () => CT.lines.reduce((s, l) => s + l.price, 0);
function ctRender() { $('#ctTotal').textContent = money(ctTot()); $('#ctList').innerHTML = CT.lines.map(l => `<li><span>${l.name}</span><b>${money(l.price)}</b></li>`).join('') || '<li><span>Waiting for the cashier…</span></li>'; const ul = $('#ctList'); ul.scrollTop = ul.scrollHeight; }
function ctMsg(t, cls) { const m = $('#ctMsg'); m.textContent = t; m.className = 'scoMsg ' + (cls || ''); }
function custTill(sg) {
  if (!inv.bag.length) return say('Pick some shopping first 🛒');
  CT.sg = sg; CT.items = inv.bag.slice(); CT.lines = []; CT.paid = false; clearInterval(CT.timer);
  const who = (sg.staff && sg.staff.name) || 'Jo';
  $('#ctTitle').textContent = `Till ${sg.n} · cashier ${who}`;
  for (const id of ['#ctCard', '#ctCash']) { $(id).disabled = true; $(id).classList.remove('hidden'); }
  $('#ctNotes').classList.add('hidden'); $('#ctRcpt').classList.add('hidden'); $('#ctBag').classList.add('hidden');
  ctMsg(`You unload ${CT.items.length} items onto the belt… ${who}: “Hiya, you alright?” 🙂`); ctRender(); openModal('ctill'); noise(0.3, 0.03);
  setTimeout(() => {
    CT.timer = setInterval(() => {
      if (S.modal !== 'ctill') return;
      const d = CT.items[CT.lines.length];
      if (!d) { clearInterval(CT.timer); CT.timer = null; ctMsg(`${who}: “That’s ${money(ctTot())} please – card or cash?”`, 'ok'); speak(`That's ${(ctTot() / 100).toFixed(2)} please.`); $('#ctCard').disabled = $('#ctCash').disabled = false; return; }
      sfx.beep(); const pr = itemPrice(d); CT.lines.push({ name: d.loose ? `${d.name} (weighed)` : d.name, price: pr }); ctRender();
      ctMsg(ALCO.test(d.name) ? `${who}: “Are you over 25? Lovely, thanks.” 🔞✔` : `Beep! ${d.name} – ${money(pr)}`);
    }, 520);
  }, 900);
}
for (const sg of signs) if (sg.x !== undefined) addI({ pos: V(sg.x - 1.05, 1, -2.7), r: 1.6, prio: 2,
  label: () => X.cmode && inv.bag.length && !CT.paid ? (sg.open ? `Put your shopping on the belt at Till ${sg.n} 🛒` : `Till ${sg.n} is closed – try an open till 🟢`) : null,
  use: () => sg.open ? custTill(sg) : say(`Till ${sg.n} is closed – look for a green number 🟢`) });
function custPaid(where, by, lines, method, tendered, change) {
  const tot = lines.reduce((s, l) => s + l.price, 0);
  CUST.lastR = { where, by, lines: lines.slice(), tot, method, tendered, change };
  CUST.spent += tot; CUST.receipts++; CUST.bought.push(...inv.bag); inv.bag = [];
  if (inv.carryObj && inv.carryObj.userData.fill) inv.carryObj.userData.fill(0);
  updateInvHUD(); custUI();
}
$('#ctCard').onclick = () => {
  if (CT.paid || CT.timer) return; ac(); $('#ctCard').disabled = $('#ctCash').disabled = true; ctMsg('💳 Tap your card on the terminal…'); tone(1200, 0.05, 'square', 0.04);
  setTimeout(() => { tone(1318, 0.08, 'sine', 0.1); tone(1760, 0.12, 'sine', 0.1, 0.1); CT.paid = true; ctMsg(`✔ Approved ${money(ctTot())} – contactless`, 'ok'); custPaid(`Till ${CT.sg.n}`, $('#ctTitle').textContent.split('cashier ')[1], CT.lines, 'CONTACTLESS VISA', ctTot(), 0); ctDone(); }, 1300);
};
$('#ctCash').onclick = () => { if (CT.paid || CT.timer) return; $('#ctNotes').classList.remove('hidden'); ctMsg(`👛 You have ${money(CUST.wallet)} – which note?`); };
$('#ctNotes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || CT.paid) return; const n = +b.dataset.n, tot = ctTot();
  if (n < tot) { sfx.buzz(); return ctMsg(`That’s not enough – it’s ${money(tot)}`, 'warn'); }
  if (CUST.wallet < tot) { sfx.buzz(); return ctMsg('You haven’t got enough cash – pay by card 💳', 'warn'); }
  if (n > CUST.wallet) { sfx.buzz(); return ctMsg(`You haven’t got a ${money(n)} note – you have ${money(CUST.wallet)}`, 'warn'); }
  CUST.wallet -= tot; sfx.till(); noise(0.3, 0.08); CT.paid = true; $('#ctNotes').classList.add('hidden');
  ctMsg(`✔ ${money(n)} given · change ${money(n - tot)} 🪙`, 'ok'); custPaid(`Till ${CT.sg.n}`, $('#ctTitle').textContent.split('cashier ')[1], CT.lines, 'CASH', n, n - tot); ctDone();
});
function ctDone() { $('#ctCard').classList.add('hidden'); $('#ctCash').classList.add('hidden'); $('#ctRcpt').classList.remove('hidden'); $('#ctBag').classList.remove('hidden'); speak('Thank you. Here is your receipt.'); }
$('#ctRcpt').onclick = () => showReceipt(CUST.lastR, 'ctill');
$('#ctBag').onclick = () => { CT.paid = false; closeModal(); noise(0.4, 0.04); say(`🛍 Shopping bagged (${CUST.bought.length} items) – head out through the doors 🚪`, 3500); custUI(); };
// receipt
const RC = { back: null };
const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function showReceipt(r, back) {
  if (!r) return;
  const L = r.lines.map(l => `<div class="r"><span>${esc(l.name)}</span><span>${money(l.price)}</span></div>`).join('');
  $('#rcptBody').innerHTML = `<div class="c"><b>ALDI</b> · fan game store<br>${esc(r.where)} · ${new Date().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</div><hr>${L}<hr>` +
    `<div class="r"><b>${r.lines.length} ITEMS · TOTAL</b><b>${money(r.tot)}</b></div><div class="r"><span>${esc(r.method)}</span><span>${money(r.tendered || r.tot)}</span></div>` +
    (r.change ? `<div class="r"><span>CHANGE</span><span>${money(r.change)}</span></div>` : '') + `<hr><div class="c">Served by ${esc(r.by || 'you')}<br>Thank you for shopping with us!<br>▌▌▍▌▍▍▌▌▍▌▍▌▌▍</div>`;
  RC.back = back; openModal('receipt'); noise(0.45, 0.04);
}
$('#rcptOk').onclick = () => { if (RC.back) { const b = RC.back; RC.back = null; openModal(b); } else { closeModal(); S.paused = false; } };
$('#cAgain').onclick = () => startCustomer();
$('#cStaff').onclick = () => exitCustomer();
function custBye() {
  CUST.byeShown = true; sfx.till();
  $('#cByeBody').innerHTML = `<p>🛍 <b>${CUST.bought.length}</b> items · spent <b>${money(CUST.spent)}</b> · 🧾 ${CUST.receipts} receipt${CUST.receipts === 1 ? '' : 's'}</p><p>📝 List: ${CUST.list.filter(l => l.done).length}/${CUST.list.length} ticked ${CUST.list.every(l => l.done) ? '⭐' : ''}</p><p>👛 Cash left: ${money(CUST.wallet)}</p>`;
  openModal('cBye'); speak('Thank you for shopping at Aldi. See you soon!');
}
// ---- self-checkout: full scan → bag → pay → receipt flow + staff mode ----
const scoBtns = document.querySelector('#sco .scoBtns');
scoBtns.insertAdjacentHTML('beforeend', `<button id="scoBagIt">🛍 Place item in bag</button><button id="scoVoid">↩︎ Void last item</button><button id="scoCash" class="big">💷 Pay cash</button><button id="scoRcpt" class="big hidden">🧾 Take receipt</button><div id="scoNotes" class="ctNotes hidden"><button data-n="500">£5</button><button data-n="1000">£10</button><button data-n="2000">£20</button><button data-n="5000">£50</button></div><div id="scoStaff" class="scoStaff"></div>`);
scoBtns.appendChild($('#scoClose'));
Object.assign(scoS, { needBag: false, staff: null, receipt: null });
const itemPrice = d => d.p || (d.loose ? Math.round((d.perKg || 200) * rand((d.kg && d.kg[0]) || 0.3, (d.kg && d.kg[1]) || 1)) : 0);
const scoTot = () => scoS.lines.reduce((s, l) => s + l.price, 0);
function custHelp() {
  if (!scoSt || !scoSt.fault) return; const st = scoSt; say('🙋 A colleague is on the way to help…', 2500);
  setTimeout(() => { if (st.fault) { setFault(st, null, true); speak('Thank you. Please continue.'); say('🧑‍💼 Colleague: “There you go, all sorted!”'); if (st === scoSt) scoRefresh(); } }, 3000);
}
const _openSCO72 = openSCO;
openSCO = function (st) { if (!(scoSt === st && !scoS.paid)) { scoS.staff = null; scoS.needBag = false; scoS.receipt = null; $('#scoNotes').classList.add('hidden'); } _openSCO72(st); scoRefresh(); };
function serveAtSCO(st) {
  if (scoSt && scoSt !== st) { scoSt.player = false; drawKiosk(scoSt); }
  scoSt = st; st.player = true; st.custT = 999; st.evented = true; drawKiosk(st); drawPodium();
  const items = makeBasket().slice(0, 7); if (Math.random() < 0.6) { const al = PRODUCTS.filter(p => ALCO.test(p.name)); if (al.length) items.splice(1, 0, pick(al)); }
  Object.assign(scoS, { queue: items, lines: [], block: null, paid: false, needBag: false, staff: st, receipt: null });
  $('#scoNotes').classList.add('hidden'); $('#scoTitle').textContent = `SCO ${st.n} · 🧑‍💼 Staff mode`;
  scoMsg(`Staff mode – scan the customer’s ${items.length} items for them`, 'ok'); scoRefresh(); openModal('sco'); speak('Staff mode.');
}
$('#stServe').onclick = () => { ac(); if (!X.scoSigned && !X.free) { sfx.buzz(); $('#stStatus').textContent = '🪪 Scan your staff barcode first'; $('#stStatus').className = 'stStatus need'; return; } serveAtSCO(staffSt); };
const _scoRefresh72 = scoRefresh;
scoRefresh = function () {
  _scoRefresh72();
  const blk = !!scoS.block, staffOK = X.scoSigned || X.free, staffUI = !X.cmode || X.free;
  if (scoS.needBag) $('#scoScan').disabled = true;
  $('#scoBagIt').disabled = !scoS.needBag || blk || scoS.paid;
  $('#scoPay').disabled = $('#scoCash').disabled = !scoS.lines.length || blk || scoS.paid || scoS.needBag || !!scoS.queue.length;
  $('#scoVoid').disabled = !scoS.lines.length || scoS.paid;
  $('#scoRcpt').classList.toggle('hidden', !scoS.paid);
  $('#scoBag').classList.toggle('hidden', !!scoS.staff);
  $('#scoPay').textContent = scoS.staff ? '💳 Customer pays by card' : '💳 Pay by card'; $('#scoCash').textContent = scoS.staff ? '💷 Customer pays cash' : '💷 Pay cash';
  $('#scoHelp').textContent = X.cmode && !X.free ? '🙋 Call a colleague' : '🔑 Staff key / help';
  $('#scoScan').textContent = scoS.queue.length ? `📷 Scan next item (${scoS.queue.length} left)` : '📷 All scanned';
  const sf = $('#scoStaff'); sf.classList.toggle('on', staffUI && !!scoSt);
  sf.innerHTML = !staffOK ? '<button data-s="card" style="grid-column:1/4">🪪 Scan DOMINIK staff card / 🔑 key → staff mode</button>'
    : `<button data-s="age" ${scoSt && scoSt.fault === 'age' ? 'class="hot"' : ''}>🔞 Approve age</button><button data-s="unexp" ${scoSt && ['unexpected', 'weight'].includes(scoSt.fault) ? 'class="hot"' : ''}>✔ Override bagging</button><button data-s="void">↩︎ Staff void</button>`;
};
$('#scoScan').onclick = () => {
  ac(); if (scoS.block || !scoS.queue.length || scoS.needBag || scoS.paid) return;
  const d = scoS.queue.shift(); kioskBeep(); const pr = itemPrice(d); scoS.lines.push({ name: d.loose ? `${d.name} (weighed)` : d.name, price: pr }); task('scan'); scoS.needBag = true;
  if (ALCO.test(d.name)) { setFault(scoSt, 'age', true); speak('Approval needed. Please wait for a member of staff.'); if (X.cmode && !X.free) custHelp(); }
  else { scoMsg(`${d.name} – ${money(pr)} · Please place the item in the bagging area`, ''); if (Math.random() < 0.35) speak('Please place the item in the bagging area.'); }
  scoRefresh();
};
$('#scoBagIt').onclick = () => {
  ac(); if (!scoS.needBag || scoS.block || scoS.paid) return; scoS.needBag = false; noise(0.15, 0.03); tone(300, 0.05, 'sine', 0.04);
  if (Math.random() < 0.14) { setFault(scoSt, 'unexpected', true); speak('Unexpected item in the bagging area.'); if (X.cmode && !X.free) custHelp(); }
  else scoMsg(scoS.queue.length ? 'Thank you – scan your next item' : `All scanned and bagged – ${money(scoTot())}. Card or cash?`, 'ok');
  scoRefresh();
};
function scoVoidLast(staff) {
  if (!scoS.lines.length || scoS.paid) return;
  if (!staff && !X.free && X.cmode) { speak('A colleague has been called to approve your request.'); scoMsg('Void needs a colleague to approve – please wait…', 'warn'); setTimeout(() => { if (!scoS.paid && scoS.lines.length) { scoVoidLast(true); say('🧑‍💼 Colleague approved the void'); } }, 2500); return; }
  if (!staff && !X.scoSigned && !X.free) { sfx.buzz(); return scoMsg('🪪 Void needs staff mode – scan the DOMINIK card', 'warn'); }
  const l = scoS.lines.pop(); scoS.needBag = false; tone(400, 0.1, 'square', 0.05); scoMsg(`↩︎ Voided: ${l.name} (−${money(l.price)}) – remove it from the bag`, 'ok'); scoRefresh();
}
$('#scoVoid').onclick = () => scoVoidLast(false);
$('#scoStaff').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !scoSt) return; ac(); const a = b.dataset.s;
  if (a === 'card') { X.scoSigned = true; kioskBeep(); speak('Staff mode.'); say('🪪 Staff mode: signed on – Dominik'); return scoRefresh(); }
  if (a === 'void') return scoVoidLast(true);
  if (a === 'age') { if (scoSt.fault !== 'age') { sfx.buzz(); return scoMsg('No age check waiting', ''); } return fixed(scoSt, 'Age check approved 🔞✔'); }
  if (a === 'unexp') { if (!['unexpected', 'weight'].includes(scoSt.fault)) { sfx.buzz(); return scoMsg('Nothing to override in the bagging area', ''); } scoS.needBag = false; return fixed(scoSt, 'Bagging area override done 🛍'); }
});
const _scoHelp72 = $('#scoHelp').onclick;
$('#scoHelp').onclick = () => { if (X.cmode && !X.free) { if (scoSt && scoSt.fault) custHelp(); else say('🙋 A colleague will pop over if anything goes wrong'); return; } _scoHelp72(); };
function scoFinish(method, tendered, change) {
  const tot = scoTot(); scoS.paid = true; scoS.block = null; $('#scoNotes').classList.add('hidden');
  tone(1318, 0.08, 'sine', 0.1); tone(1760, 0.12, 'sine', 0.1, 0.1); noise(0.5, 0.05);
  scoMsg(`✔ Paid ${money(tot)} by ${method === 'CASH' ? 'cash' : 'card'}${change ? ` · change ${money(change)} 🪙` : ''} – please take your receipt 🧾`, 'ok');
  speak('Thank you for shopping with us. Please take your receipt.');
  const st = scoSt, by = scoS.staff ? 'Dominik (staff mode)' : `Self-checkout ${st.n}`;
  scoS.receipt = { where: `Self-checkout ${st.n}`, by, lines: scoS.lines.slice(), tot, method, tendered, change };
  if (scoS.staff) { const s = scoS.staff; addCoins(4); task('sco'); setTimeout(() => { releaseCust(s); say(`✔ Customer at SCO ${s.n} served – “Thanks, love!” 🙂`); }, 1500); }
  else if (X.cmode) { custPaid(`Self-checkout ${st.n}`, 'you', scoS.lines, method, tendered, change); CUST.lastR = scoS.receipt; }
  else { inv.bag = []; if (inv.carryObj && inv.carryObj.userData.fill) inv.carryObj.userData.fill(0); updateInvHUD(); task('selfpay'); addCoins(5); }
  scoRefresh();
}
$('#scoPay').onclick = () => {
  ac(); if (scoS.block || !scoS.lines.length || scoS.paid || scoS.needBag) return;
  if (scoS.queue.length) { scoMsg(`Still ${scoS.queue.length} item(s) to scan!`, 'warn'); return; }
  scoS.block = 'paying'; scoMsg(scoS.staff ? '💳 Customer taps their card…' : '💳 Insert, tap or swipe your card…', ''); speak('Please insert, tap or swipe your card.');
  $('#scoPay').disabled = $('#scoCash').disabled = true;
  setTimeout(() => {
    if (!X.free && Math.random() < 0.08) { scoS.block = null; setFault(scoSt, 'card', true); speak('Card reader error. Assistance is on the way.'); if (X.cmode) custHelp(); scoRefresh(); return; }
    scoFinish('CONTACTLESS VISA', scoTot(), 0);
  }, 1500);
};
$('#scoCash').onclick = () => {
  ac(); if (scoS.block || !scoS.lines.length || scoS.paid || scoS.needBag || scoS.queue.length) return; const tot = scoTot();
  if (scoS.staff) { const n = [500, 1000, 2000, 5000].find(n => n >= tot) || 5000; noise(0.3, 0.05); return scoFinish('CASH', Math.max(n, tot), Math.max(0, n - tot)); }
  $('#scoNotes').classList.remove('hidden'); scoMsg(`Insert notes – ${money(tot)} to pay${X.cmode ? ` (you have ${money(CUST.wallet)})` : ''}`, '');
};
$('#scoNotes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || scoS.paid) return; const n = +b.dataset.n, tot = scoTot();
  if (n < tot) { sfx.buzz(); return scoMsg(`Not enough – ${money(tot)} to pay`, 'warn'); }
  if (X.cmode && CUST.wallet < tot) { sfx.buzz(); return scoMsg('Not enough cash in your purse – pay by card 💳', 'warn'); }
  if (X.cmode && n > CUST.wallet) { sfx.buzz(); return scoMsg(`You haven’t got a ${money(n)} note`, 'warn'); }
  if (X.cmode) CUST.wallet -= tot; noise(0.35, 0.05); scoFinish('CASH', n, n - tot);
});
$('#scoRcpt').onclick = () => showReceipt(scoS.receipt, 'sco');
const _scoClose72 = $('#scoClose').onclick;
$('#scoClose').onclick = () => {
  const s = scoS.staff, paid = scoS.paid; if (s && !paid) s.custT = 6; scoS.staff = null; _scoClose72();
  if (X.cmode && paid) say(`🛍 Shopping bagged (${CUST.bought.length} items) – head out through the doors 🚪`, 3500);
};
// ---- per-frame hooks ----
const _um72 = updateMore;
updateMore = dt => {
  _um72(dt);
  if (X.free) {
    X.spillT = Math.max(X.spillT, 999); X.faultT = Math.max(X.faultT, 999); X.coins = 999999;
    for (const st of stations) if (st.cust) st.evented = true;
    if (!FREE.cust) { S.spawnT = Math.max(S.spawnT, 999); X.scoSpawnT = Math.max(X.scoSpawnT, 999); }
  }
  if (X.cmode && world.lanyard) world.lanyard.visible = false;
  if (X.cmode && S.mode === 'walk') {
    CUST.alarmT -= dt;
    if (inv.bag.length && player.pos.z > STORE.z1 + 1.2 && player.pos.z < STORE.z1 + 6 && CUST.alarmT <= 0) {
      CUST.alarmT = 3; for (let k = 0; k < 6; k++) tone(k % 2 ? 1400 : 1000, 0.15, 'square', 0.07, k * 0.16);
      say('🚨 BEEP BEEP! You haven’t paid for those – head to a till or self-checkout 🧾', 3000); player.pos.z = STORE.z1 - 0.8;
    }
    if (CUST.bought.length && !inv.bag.length && !CUST.byeShown && player.pos.z > STORE.z1 + 4.5) custBye();
  }
};
X.ready72 = true;
Object.assign(window.__game, { RUN, FREE, setFree, setCustomers, unlockAll, startCustomer, exitCustomer, CUST, custTill, serveAtSCO, scoS, getScoSt: () => scoSt, stations, signs, startFly, landFly, showReceipt, STORE, interactables, addToBag, walkStep: dt => updateWalk(dt), openStaff, openSCO, setDrone, takeCarry, dropCarry });
