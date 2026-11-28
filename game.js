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

// ---- v7.3: more own-brand products for the new aisles (world foods, baby, pet, health & beauty, beer, wine, seasonal) ----
const RAW73 = (() => {
  const out = [], add = (cat, rows) => { for (const [b, n, sz, p, k, c, d, x] of rows) out.push([cat, b, n, sz, p, k, c, '#' + c.toString(16).padStart(6, '0'), d, x || {}]); };
  add('world', [
    ['Asia Specialities', 'Soy Sauce', '150ml', 85, 'bottle', 0x3e2723, [0.03, 0.17], { tint: 0x3e2723 }], ['Asia Specialities', 'Egg Noodles', '250g', 69, 'bag', 0xfbc02d, [0.16, 0.05, 0.11]],
    ['Asia Specialities', 'Coconut Milk', '400ml', 79, 'can', 0x2e7d32, [0.037, 0.11]], ['Asia Specialities', 'Sweet Chilli Sauce', '275g', 99, 'bottle', 0xd32f2f, [0.03, 0.18], { tint: 0xff7043 }],
    ['Asia Specialities', 'Jasmine Rice', '1kg', 165, 'bag', 0xf5f5f5, [0.17, 0.22, 0.07]], ['Asia Specialities', 'Prawn Crackers', '60g', 59, 'bag', 0xff8a65, [0.18, 0.24, 0.06]],
    ['El Tequito', 'Tortilla Wraps', '8 pack', 89, 'bag', 0x8d6e63, [0.22, 0.03, 0.22]], ['El Tequito', 'Fajita Kit', '510g', 199, 'box', 0xe53935, [0.22, 0.14, 0.06]],
    ['El Tequito', 'Tortilla Chips', '200g', 79, 'bag', 0xffb300, [0.2, 0.28, 0.07]], ['El Tequito', 'Salsa Dip', '300g', 99, 'jar', 0xc62828, [0.04, 0.1]],
    ['El Tequito', 'Refried Beans', '435g', 89, 'can', 0x6d4c41, [0.037, 0.11]], ['Taste of India', 'Tikka Masala Paste', '283g', 99, 'jar', 0xef6c00, [0.04, 0.1]],
    ['Taste of India', 'Mini Poppadoms', '80g', 69, 'bag', 0xffe082, [0.18, 0.24, 0.06]], ['Taste of India', 'Naan Breads', '2 pack', 75, 'bag', 0xd7ccc8, [0.24, 0.03, 0.15]],
    ['Taste of India', 'Mango Chutney', '340g', 89, 'jar', 0xffa000, [0.04, 0.1]], ['Polski Smak', 'Pickled Gherkins', '900g', 135, 'jar', 0x558b2f, [0.05, 0.16]],
    ['Polski Smak', 'Kabanos Sausages', '200g', 199, 'bag', 0xb71c1c, [0.2, 0.03, 0.1]], ['Cucina', 'Risotto Rice', '500g', 109, 'box', 0x1565c0, [0.12, 0.18, 0.05]],
  ]);
  add('baby', [
    ['Mamia', 'Nappies Size 4', '44 pack', 449, 'bigbox', 0x29b6f6, [0.3, 0.3, 0.16]], ['Mamia', 'Nappies Size 2', '50 pack', 449, 'bigbox', 0x81d4fa, [0.3, 0.3, 0.16]],
    ['Mamia', 'Sensitive Baby Wipes', '64 pack', 59, 'bag', 0xe1f5fe, [0.2, 0.06, 0.11]], ['Mamia', 'Baby Wipes 12 Pack', '768 wipes', 545, 'bigbox', 0xb3e5fc, [0.32, 0.18, 0.22]],
    ['Mamia', 'Apple & Banana Puree', '120g', 55, 'tub', 0xffe082, [0.035, 0.06]], ['Mamia', 'Organic Baby Rice', '100g', 129, 'box', 0xfff8e1, [0.12, 0.16, 0.05]],
    ['Mamia', 'Veggie Pasta Bake', '190g', 89, 'jar', 0xff8a65, [0.035, 0.08]], ['Mamia', 'Baby Lotion', '500ml', 129, 'squeezy', 0xf8bbd0, [0.035, 0.18]],
    ['Mamia', 'Baby Shampoo', '500ml', 119, 'squeezy', 0xfff59d, [0.035, 0.18]], ['Mamia', 'Toddler Milk', '800g', 899, 'tub', 0x90caf9, [0.06, 0.16]],
    ['Mamia', 'Melty Puffs', '20g', 79, 'tub', 0xa5d6a7, [0.04, 0.12]], ['Mamia', 'Nappy Bags', '200 pack', 69, 'box', 0xce93d8, [0.12, 0.08, 0.06]],
  ]);
  add('pet', [
    ['Pets Pantry', 'Dog Food Chunks', '12 x 400g', 499, 'bigbox', 0xe53935, [0.3, 0.12, 0.2]], ['Pets Pantry', 'Cat Food Pouches', '12 x 100g', 299, 'box', 0x7e57c2, [0.2, 0.12, 0.12]],
    ['Pets Pantry', 'Dry Dog Complete', '3kg', 399, 'bag', 0xffa726, [0.3, 0.4, 0.1]], ['Pets Pantry', 'Cat Biscuits Salmon', '2kg', 349, 'bag', 0x26c6da, [0.25, 0.35, 0.09]],
    ['Pets Pantry', 'Dog Gravy Bones', '400g', 99, 'box', 0x8d6e63, [0.16, 0.2, 0.06]], ['Pets Pantry', 'Cat Litter', '10L', 299, 'bag', 0x9e9e9e, [0.3, 0.4, 0.12]],
    ['Pets Pantry', 'Dental Chews', '7 pack', 179, 'bag', 0x43a047, [0.16, 0.22, 0.04]], ['Pets Pantry', 'Wild Bird Seed', '2kg', 249, 'bag', 0x9ccc65, [0.24, 0.32, 0.08]],
    ['Pets Pantry', 'Puppy Pads', '30 pack', 349, 'bag', 0x80deea, [0.26, 0.3, 0.08]], ['Pets Pantry', 'Christmas Dog Stocking', 'each', 399, 'box', 0xc8102e, [0.2, 0.3, 0.06]],
    ['Pets Pantry', 'Cat Treats Chicken', '60g', 69, 'bag', 0xffd54f, [0.12, 0.15, 0.03]], ['Pets Pantry', 'Fish Flakes', '50g', 149, 'tub', 0x1e88e5, [0.035, 0.1]],
  ]);
  add('health', [
    ['Lacura', 'Shower Gel', '250ml', 59, 'squeezy', 0x4fc3f7, [0.03, 0.18]], ['Lacura', 'Shampoo Repair', '400ml', 99, 'squeezy', 0xf06292, [0.035, 0.2]],
    ['Lacura', 'Conditioner', '400ml', 99, 'squeezy', 0xba68c8, [0.035, 0.2]], ['Lacura', 'Q10 Day Cream', '50ml', 349, 'tub', 0xeceff1, [0.035, 0.05]],
    ['Lacura', 'Hand Cream', '100ml', 99, 'tube', 0xffccbc, [0.02, 0.15]], ['Lacura', 'Anti-Perspirant', '250ml', 99, 'can', 0x37474f, [0.026, 0.17]],
    ['Dentitex', 'Whitening Toothpaste', '100ml', 59, 'tube', 0x29b6f6, [0.02, 0.17]], ['Dentitex', 'Toothbrushes', '4 pack', 99, 'box', 0x0288d1, [0.12, 0.22, 0.03]],
    ['Dentitex', 'Mouthwash', '500ml', 129, 'bottle', 0x00acc1, [0.035, 0.2], { tint: 0x26c6da }], ['Lacura', 'Cotton Pads', '100 pack', 59, 'bag', 0xffffff, [0.1, 0.12, 0.06]],
    ['Activ', 'Ibuprofen 200mg', '16 tablets', 39, 'box', 0xe53935, [0.1, 0.05, 0.03]], ['Activ', 'Paracetamol 500mg', '16 tablets', 29, 'box', 0x1e88e5, [0.1, 0.05, 0.03]],
    ['Activ', 'Vitamin C Tablets', '20 pack', 99, 'tube', 0xffa000, [0.025, 0.13]], ['Activ', 'Cold & Flu Capsules', '16 pack', 149, 'box', 0x43a047, [0.1, 0.06, 0.03]],
    ['Ombra', 'Sun Cream SPF30', '200ml', 299, 'squeezy', 0xffb300, [0.035, 0.18]], ['Lacura', 'Lip Balm', '4.8g', 49, 'tube', 0xec407a, [0.01, 0.07]],
  ]);
  add('beer', [
    ['Hatherwood', 'Golden Ale', '500ml', 169, 'bottle', 0xffb300, [0.035, 0.24], { tint: 0x6d4c41 }], ['Hatherwood', 'Ruby Ale', '500ml', 169, 'bottle', 0xb71c1c, [0.035, 0.24], { tint: 0x4e342e }],
    ['Galahad', 'Premium Lager', '4 x 440ml', 349, 'box', 0x1565c0, [0.15, 0.17, 0.08]], ['Galahad', 'Pilsner', '10 x 330ml', 699, 'bigbox', 0x2e7d32, [0.3, 0.13, 0.13]],
    ['Galahad', 'Cider Apple', '4 x 500ml', 399, 'box', 0xfdd835, [0.15, 0.2, 0.08]], ['Galahad', 'IPA', '4 x 330ml', 499, 'box', 0xef6c00, [0.15, 0.14, 0.08]],
    ['Galahad', 'Stout', '4 x 440ml', 449, 'box', 0x212121, [0.15, 0.17, 0.08]], ['Hatherwood', 'Christmas Ale', '500ml', 199, 'bottle', 0xc8102e, [0.035, 0.24], { tint: 0x4e342e }],
    ['Galahad', 'Alcohol Free Lager', '4 x 330ml', 249, 'box', 0x4fc3f7, [0.15, 0.14, 0.08]], ['Oakbridge', 'London Dry Gin', '70cl', 1399, 'bottle', 0x80cbc4, [0.04, 0.27], { tint: 0xe0f2f1 }],
    ['Oakbridge', 'Blended Scotch Whisky', '70cl', 1499, 'bottle', 0xa1887f, [0.04, 0.27], { tint: 0xffb74d }], ['Oakbridge', 'Spiced Rum', '70cl', 1499, 'bottle', 0x6d4c41, [0.04, 0.27], { tint: 0x8d6e63 }],
  ]);
  add('wine', [
    ['Castellore', 'Pinot Grigio', '75cl', 499, 'bottle', 0xfff59d, [0.037, 0.3], { tint: 0xe8f5e9 }], ['Castellore', 'Prosecco DOC', '75cl', 699, 'bottle', 0xffd54f, [0.04, 0.3], { tint: 0x33691e }],
    ['Specially Selected', 'Rioja Reserva', '75cl', 699, 'bottle', 0xb71c1c, [0.037, 0.3], { tint: 0x4a0d0d }], ['Specially Selected', 'Malbec', '75cl', 699, 'bottle', 0x6a1b9a, [0.037, 0.3], { tint: 0x4a0d0d }],
    ['Specially Selected', 'Sauvignon Blanc', '75cl', 649, 'bottle', 0xc5e1a5, [0.037, 0.3], { tint: 0xf1f8e9 }], ['Exquisite', 'Côtes de Provence Rosé', '75cl', 699, 'bottle', 0xf8bbd0, [0.037, 0.3], { tint: 0xfce4ec }],
    ['Exquisite', 'Champagne Brut', '75cl', 1299, 'bottle', 0xffe082, [0.042, 0.31], { tint: 0x1b5e20 }], ['Exquisite', 'Ruby Port', '75cl', 799, 'bottle', 0x880e4f, [0.037, 0.3], { tint: 0x3e0b14 }],
    ['Castellore', 'Merlot', '75cl', 449, 'bottle', 0x4a148c, [0.037, 0.3], { tint: 0x4a0d0d }], ['Castellore', 'Chardonnay', '75cl', 449, 'bottle', 0xfff176, [0.037, 0.3], { tint: 0xf9fbe7 }],
    ['Specially Selected', 'Mulled Wine', '75cl', 399, 'bottle', 0xc62828, [0.037, 0.3], { tint: 0x4a0d0d }], ['Castellore', 'Box of Red', '2.25L', 1299, 'bigbox', 0x7b1fa2, [0.2, 0.22, 0.12]],
  ]);
  add('seasonal', [
    ['Specially Selected', 'Christmas Pudding', '907g', 599, 'tub', 0x4e342e, [0.07, 0.1]], ['Holly Lane', 'Mince Pies', '6 pack', 39, 'box', 0x0d6b3a, [0.2, 0.05, 0.14], { top: 1 }],
    ['Holly Lane', 'Selection Box', 'each', 199, 'box', 0x1565c0, [0.28, 0.2, 0.03]], ['Holly Lane', 'Chocolate Advent Calendar', 'each', 99, 'box', 0xc8102e, [0.3, 0.2, 0.02]],
    ['Holly Lane', 'Christmas Crackers', '12 pack', 499, 'bigbox', 0xb71c1c, [0.36, 0.08, 0.14]], ['Specially Selected', 'Stollen Bites', '240g', 179, 'bag', 0xfff3e0, [0.18, 0.2, 0.06]],
    ['Holly Lane', 'Wrapping Paper', '4m', 199, 'roll', 0xe53935, [0.04, 0.6]], ['Holly Lane', 'Gift Tags', '30 pack', 99, 'box', 0x2e7d32, [0.12, 0.08, 0.02]],
    ['Specially Selected', 'Luxury Chocolate Log', '500g', 449, 'box', 0x5d4037, [0.26, 0.09, 0.1]], ['Holly Lane', 'Candy Canes', '12 pack', 79, 'box', 0xffffff, [0.2, 0.15, 0.03]],
    ['Specially Selected', 'Brandy Butter', '200g', 199, 'tub', 0xffe082, [0.045, 0.06]], ['Holly Lane', 'Gingerbread House Kit', 'each', 499, 'bigbox', 0x8d6e63, [0.28, 0.2, 0.12]],
  ]);
  add('cupboard', [
    ['Bramwells', 'Peanut Butter Smooth', '340g', 79, 'jar', 0x8d6e63, [0.04, 0.1]], ['Bramwells', 'Raspberry Jam', '454g', 45, 'jar', 0xad1457, [0.04, 0.11]],
    ['Cucina', 'Penne Pasta', '500g', 39, 'bag', 0x1565c0, [0.14, 0.22, 0.06]], ['Cucina', 'Pesto Genovese', '190g', 99, 'jar', 0x558b2f, [0.035, 0.09]],
  ]);
  return out;
})();
RAW.push(...RAW73);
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
  wall((STORE.x0 - T - 36.2) / 2, bz, -36.2 - (STORE.x0 - T), T); wall((-23.2 + DK.x - DK.w / 2) / 2, bz, (DK.x - DK.w / 2) - (-23.2), T); box(13.0, WH - 3.4, T, wallM, -29.7, 3.4 + (WH - 3.4) / 2, bz, scene);
  wall((DK.x + DK.w / 2 + STORE.x1 + T) / 2, bz, STORE.x1 + T - DK.x - DK.w / 2, T);
  box(DK.w, WH - DK.h, T, wallM, DK.x, DK.h + (WH - DK.h) / 2, bz, scene);
  world.wallM = wallM;
  // left wall with a wide archway into the megastore hall (z -7.2 … -1.2)
  wall(STORE.x0 - T / 2, (-42.3 - 7.2) / 2, T, 42.3 - 7.2); wall(STORE.x0 - T / 2, (-1.2 + 5.3) / 2, T, 6.5);
  box(T, WH - 3.2, 6.0, wallM, STORE.x0 - T / 2, 3.2 + (WH - 3.2) / 2, -4.2, scene);
  // right wall with a wide archway into the v7.3 extension hall (z -5.6 … -1.6)
  wall(STORE.x1 + T / 2, (-42.3 - 5.6) / 2, T, 42.3 - 5.6); wall(STORE.x1 + T / 2, (-1.6 + 5.3) / 2, T, 6.9);
  box(T, WH - 2.9, 4.0, wallM, STORE.x1 + T / 2, 2.9 + (WH - 2.9) / 2, -3.6, scene);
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
    if (c.lvl !== undefined && c.lvl !== (p.lvl || 0)) continue;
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
  p.x = clamp(p.x, -205, 205); p.z = clamp(p.z, -66, 100);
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
  iw(-14.1, -31.2, 0.2, 2.4); iw(-14.1, -40.4, 0.2, 3.2); box(0.2, WHI - 3.2, 5.6, wallIn, -14.1, 3.2 + (WHI - 3.2) / 2, -35.8, scene); iw(14.1, -36, 0.2, 12);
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
  lorry.position.set(DOCK.x, 0, STORE.z0 - 5.6); scene.add(lorry); world.lorry = lorry;
  world.lorryCol = { x0: DOCK.x - 1.3, x1: DOCK.x + 1.3, z0: STORE.z0 - 14, z1: STORE.z0 - 1 }; colliders.push(world.lorryCol);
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
    if (it.lvl !== undefined && it.lvl !== (player.lvl || 0)) continue;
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
  const r = d.r || 118, cx = d.cx ?? -48;
  camera.position.set(cx + Math.sin(d.a) * r, d.h || 92, -16 + Math.cos(d.a) * r);
  camera.lookAt(cx, 0, -14);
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
    if (!w.path.length) { if (X.evac) { animLimbs(w.mesh, false); continue; } planWalker(w); continue; }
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
const VERSION = 'v8.4 · Manchester City Centre, live receipts, smoother Aldi look · 28 Nov 2026';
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
  for (const s of shoppers) if (s.evac && s.mesh.position.z > 8 && !(X.assembly && s.mesh.position.z < X.assembly.z + 8)) s.mesh.visible = true;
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
    if (((x > STORE.x0 - 0.5 && x < STORE.x1 + 0.5 && z < 9.8) || (x > 38 && x < 64.5 && z < 4.5 && z > -36.5)) && y < CEIL + 1 || (x > -140.5 && x < -38 && z < 5.5 && z > -84.5 && y < 10.5)) { p[i * 3] = x; p[i * 3 + 1] = -50; p[i * 3 + 2] = z; continue; }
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
      if (X.free && FREE.noclip) { player.pos.x = clamp(player.pos.x, -205, 205); player.pos.z = clamp(player.pos.z, -66, 100); } else collide(player.pos);
    }
    if ((inv.carry === 'trolley' || inv.carry === 'pallettruck') && typeof probeFront === 'function') probeFront();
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

// =====================================================================
// ---------- v7.3: bigger store (extension hall), more detail, coffee, lorry, outside, fixes ----------
// =====================================================================
const EX = { x0: 38.3, x1: 64, z0: -36, z1: 4 };
Object.assign(CAT_NAME, { world: '🌶 World foods', baby: '🍼 Baby & toddler', pet: '🐾 Pet food', health: '🧴 Health & beauty', beer: '🍺 Beer or cider', wine: '🍷 Wine', seasonal: '🎁 Christmas extras' });
SHOPPER_TYPES.push(
  { name: 'world foodie', n: [3, 8], w: { world: 5, fruit: 1, drinks: 1, cupboard: 1 } },
  { name: 'new parent', n: [3, 8], w: { baby: 5, dairy: 1, health: 1, bakery: 1 } },
  { name: 'pet owner', n: [2, 6], w: { pet: 5, snacks: 1, house: 1 } },
  { name: 'party planner', n: [4, 10], w: { beer: 4, wine: 4, snacks: 3, seasonal: 1 } },
  { name: 'pamper night', n: [2, 6], w: { health: 5, wine: 1, snacks: 1 } });
for (const t of SHOPPER_TYPES) if (t.w.xmas) t.w.seasonal = t.w.seasonal || 1;
const LABT73 = canvasTex(256, 32, (g, w, h) => { g.fillStyle = '#ffe000'; g.fillRect(0, 0, w, h); g.fillStyle = '#222'; g.font = 'bold 20px Arial'; for (let i = 0; i < 4; i++) { g.fillText('£' + (Math.random() * 6 + 0.3).toFixed(2), 6 + i * 64, 23); g.fillRect(i * 64, 0, 2, h); } });
LABT73.wrapS = THREE.RepeatWrapping; LABT73.repeat.set(16, 1);
function plateStrips(plates, strips) {
  if (plates.length) { const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.025, 1), M(0xb7bcc2), plates.length); plates.forEach(([x, y, z, l], i) => { mtx.compose(V(x, y, z), qI, V(1, 1, l)); pm.setMatrixAt(i, mtx); }); scene.add(pm); }
  if (strips.length) {
    const sm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.05), new THREE.MeshBasicMaterial({ map: LABT73 }), strips.length); const q = new THREE.Quaternion();
    strips.forEach(([x, y, z, l, side], i) => { q.setFromEuler(new THREE.Euler(0, side * Math.PI / 2, 0)); mtx.compose(V(x, y, z), q, V(l, 1, 1)); sm.setMatrixAt(i, mtx); }); scene.add(sm);
  }
}
function hangSign(mesh, x, y, z, ry, grp) {
  mesh.position.set(x, y, z); mesh.rotation.y = ry; scene.add(mesh);
  if (!LOW) { const b = mesh.clone(); b.rotation.y = ry + Math.PI; scene.add(b); }
  const w = mesh.geometry.parameters.width, h = mesh.geometry.parameters.height;
  for (const s of [-1, 1]) box(0.01, CEIL - y - h / 2, 0.01, M(0x555555), x + Math.cos(ry) * s * w * 0.4, (CEIL + y + h / 2) / 2, z - Math.sin(ry) * s * w * 0.4, grp);
}
const ROOMS = [];
function buildExtension() {
  const eg = new THREE.Group(), wallM = world.wallM, WH = CEIL + 0.5, T = 0.3;
  const W = EX.x1 - EX.x0, D = EX.z1 - EX.z0, CX = (EX.x0 + EX.x1) / 2, CZ = (EX.z0 + EX.z1) / 2;
  // floor + ceiling + roof
  const ft = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#e8e0d2'; g.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { g.fillStyle = pick(['#b8a990', '#d4c7b0', '#9c8f7a', '#f3ede2']); g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.strokeStyle = 'rgba(120,110,95,.25)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); });
  ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.repeat.set(W / 2, D / 2);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: ft })); fl.rotation.x = -Math.PI / 2; fl.position.set(CX, 0.003, CZ); fl.receiveShadow = !LOW; scene.add(fl);
  const ceil = world.ceil.clone(); ceil.geometry = new THREE.PlaneGeometry(W, D); ceil.position.set(CX, CEIL, CZ); ceil.userData.housing = true; scene.add(ceil);
  const roof = box(W + 0.6, 0.4, D + 0.6, M(0x5a5f66), CX, WH, CZ, scene); roof.userData.housing = true;
  // shell walls
  const wall = (cx, cz, w, d, h = WH) => { box(w, h, d, wallM, cx, h / 2, cz, scene); addCol(cx, cz, w, d); };
  wall(EX.x1 + T / 2, CZ, T, D + 0.6); wall(CX, EX.z0 - T / 2, W + 0.6, T);
  // front wall with a fire exit door gap at x 44.4–46
  wall((EX.x0 + 44.4) / 2, EX.z1 + T / 2, 44.4 - EX.x0, T); wall((46 + EX.x1 + T) / 2, EX.z1 + T / 2, EX.x1 + T - 46, T);
  box(1.6, WH - 2.2, T, wallM, 45.2, 2.2 + (WH - 2.2) / 2, EX.z1 + T / 2, scene);
  const fd = box(1.5, 2.15, 0.06, M(0x1b5e20), 45.2, 1.08, EX.z1 + 0.05, eg); addCol(45.2, EX.z1 + 0.05, 1.6, 0.25);
  box(1.3, 0.06, 0.08, M(0xd0d0d0), 45.2, 1.05, EX.z1 - 0.02, eg); box(0.04, 2.1, 0.08, M(0x0f3d14), 45.2, 1.08, EX.z1 - 0.01, eg);
  // lights
  const la = []; for (let x = EX.x0 + 2; x < EX.x1 - 1; x += LOW ? 6 : 3) for (let z = EX.z0 + 3; z < EX.z1 - 1; z += 6.5) la.push([x, z]);
  const st = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 0.06, 5.6), B(0xffffff), la.length), ho = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.08, 5.8), M(0xc9ced3), la.length);
  la.forEach(([x, z], i) => { mtx.makeTranslation(x, CEIL - 0.03, z); st.setMatrixAt(i, mtx); mtx.makeTranslation(x, CEIL - 0.01, z); ho.setMatrixAt(i, mtx); }); ho.userData.housing = st.userData.housing = true; scene.add(st, ho);
  // gondolas: aisles 24–28
  const levels = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54], frameM = M(0x7a8087), list = [], plates = [], strips = [];
  const Z0 = -30, Z1 = -10, LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
  const G = [
    { x: 41.5, n: 24, h: 'WORLD FOODS', sub: 'Asian · Mexican · Indian · Polish', cats: ['world'], pal: [0xd32f2f, 0xfbc02d, 0x2e7d32, 0xef6c00, 0x6d4c41] },
    { x: 45.0, n: 25, h: 'BABY & TODDLER', sub: 'Nappies · Wipes · Baby food', cats: ['baby'], pal: [0x29b6f6, 0x81d4fa, 0xffffff, 0xf8bbd0, 0xfff59d] },
    { x: 48.5, n: 26, h: 'PET CARE', sub: 'Dog · Cat · Bird · Fish', cats: ['pet'], pal: [0xe53935, 0x7e57c2, 0xffa726, 0x26c6da, 0x8d6e63] },
    { x: 52.0, n: 27, h: 'HEALTH & BEAUTY', sub: 'Toiletries · Medicines', cats: ['health'], pal: [0x4fc3f7, 0xf06292, 0xba68c8, 0xeceff1, 0x00acc1] },
    { x: 55.5, n: 28, h: 'CHRISTMAS SHOP', sub: 'Seasonal · Gifts · Treats', cats: ['seasonal', 'xmas'], pal: [0xc8102e, 0x0d6b3a, 0xffc20e, 0xffffff, 0x5d4037], special: true },
  ];
  for (const gd of G) {
    box(0.5, 1.95, LEN, frameM, gd.x, 0.975, ZC, eg); addCol(gd.x, ZC, 0.95, LEN + 0.1);
    for (const side of [-1, 1]) {
      stockRun(list, gd.x, Z0, Z1, side, levels, { pal: gd.pal });
      for (const y of levels) { plates.push([gd.x + side * 0.46, y, ZC, LEN]); strips.push([gd.x + side * 0.675, y - 0.01, ZC, LEN, side]); }
      if (!LOW || side > 0) for (let z = Z0 + 1; z < Z1 - 0.5; z += 2.4) addPickPoint(V(gd.x + side * 0.72, 1.0, z), gd.cats, side);
    }
    for (const zEnd of [Z1, Z0]) { const end = textPanel(0.95, 0.4, gd.h, { bg: '#2f3338', fg: gd.special ? '#ff8a80' : '#fff' }, 256); end.position.set(gd.x, 2.2, zEnd + (zEnd === Z1 ? 0.01 : -0.01)); if (zEnd === Z0) end.rotation.y = Math.PI; scene.add(end); }
    hangSign(textPanel(1.9, 0.75, `${gd.n}  ${gd.h}`, { bg: gd.special ? '#c8102e' : '#0b1f5c', fg: '#fff', sub: gd.sub, px: 0.55 }), gd.x + 1.75, CEIL - 1.3, -12, 0, eg);
  }
  // multideck chillers on the right wall
  const CXr = EX.x1 - 0.6, cz0 = -33, cz1 = -7, CL = cz1 - cz0, CZc = (cz0 + cz1) / 2;
  box(1.2, 2.2, CL, M(0x2b2f35), CXr + 0.1, 1.1, CZc, eg); addCol(CXr, CZc, 1.3, CL);
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(CL, 1.7), B(0xeaf6ff)); inner.position.set(CXr + 0.05, 1.15, CZc); inner.rotation.y = -Math.PI / 2; scene.add(inner);
  const hdr = textPanel(CL, 0.32, 'FRESH  ·  CHILLED  ·  DELI  ·  DESSERTS  ·  FREE FROM  ·  PARTY FOOD', { bg: '#2f3338', px: 0.6 }, 2048); hdr.position.set(CXr - 0.62, 2.28, CZc); hdr.rotation.y = -Math.PI / 2; scene.add(hdr);
  stockRun(list, CXr - 0.25, cz0, cz1, -1, LOW ? [0.5, 1.2] : [0.45, 0.8, 1.15, 1.5], { pal: [0xffffff, 0x2ab4ea, 0xffe082, 0xd32f2f, 0x43a047, 0xf48fb1] });
  for (let z = cz0 + 1.5; z < cz1; z += LOW ? 5 : 2.6) addPickPoint(V(CXr - 1.1, 1.0, z), ['dairy', 'meat'], -1);
  // chest freezer island
  const FX = 59.0, fz0 = -30, fz1 = -12, FL = fz1 - fz0;
  box(1.6, 0.8, FL, M(0xeceff1), FX, 0.4, (fz0 + fz1) / 2, eg); box(1.64, 0.06, FL, M(0x1f4fbf), FX, 0.83, (fz0 + fz1) / 2, eg); addCol(FX, (fz0 + fz1) / 2, 1.7, FL + 0.1);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.02, FL), clearMat(0xcfefff, 0.3)); lid.position.set(FX, 0.9, (fz0 + fz1) / 2); scene.add(lid);
  for (let z = fz0 + 0.2; z < fz1 - 0.2; z += LOW ? 0.6 : 0.3) for (const sx of [-0.4, 0, 0.4]) list.push([FX + sx, 0.72, z, 0.25, 0.14, 0.3, pick([0x1e88e5, 0xe53935, 0xfdd835, 0x43a047, 0xffffff]), randi(0, 3)]);
  for (let z = fz0 + 1.5; z < fz1; z += LOW ? 6 : 3) { addPickPoint(V(FX - 1.0, 1.0, z), ['frozen'], -1); if (!LOW) addPickPoint(V(FX + 1.0, 1.0, z), ['frozen'], 1); }
  hangSign(textPanel(1.9, 0.6, 'FROZEN', { bg: '#1e88e5', fg: '#fff', sub: 'Ice cream · Party food', px: 0.55 }), FX, CEIL - 1.3, -21, Math.PI / 2, eg);
  // wine & beer wall along the back (aisle 29)
  const bw0 = EX.x0 + 0.6, bw1 = EX.x1 - 1.6, BZ = EX.z0 + 0.45, wl = LOW ? [0.3, 0.9, 1.5] : [0.15, 0.5, 0.85, 1.2, 1.55];
  box(bw1 - bw0, 2.3, 0.6, frameM, (bw0 + bw1) / 2, 1.15, EX.z0 + 0.3, eg); addCol((bw0 + bw1) / 2, EX.z0 + 0.4, bw1 - bw0, 0.9);
  const bottles = [];
  for (const y of wl) { plates.push([(bw0 + bw1) / 2, y, BZ + 0.1, 1]); for (let x = bw0 + 0.1; x < bw1 - 0.1; x += LOW ? 0.16 : 0.09) { const beer = x > (bw0 + bw1) / 2 + 3; if (beer && Math.random() < 0.5) continue; bottles.push([x, y + 0.16, BZ + 0.15 + (Math.random() < 0.5 ? 0 : 0.1), beer ? pick([0x6d4c41, 0x4e342e, 0x33691e]) : pick([0x1b5e20, 0x4a0d0d, 0xe8f5e9, 0x33691e, 0x880e4f, 0xfce4ec])]); } }
  for (let x = (bw0 + bw1) / 2 + 3; x < bw1 - 0.5; x += 1.2) for (const y of wl.slice(0, 2)) list.push([x, y + 0.12, BZ + 0.25, 0.9, 0.2, 0.32, pick([0x1565c0, 0x2e7d32, 0xef6c00, 0x212121, 0xfdd835]), randi(0, 3)]);
  const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.037, 0.3, LOW ? 5 : 8), new THREE.MeshLambertMaterial(), bottles.length);
  bottles.forEach(([x, y, z, c], i) => { mtx.makeTranslation(x, y, z); bm.setMatrixAt(i, mtx); bm.setColorAt(i, tmpC.setHex(c)); }); scene.add(bm);
  // wall strip labels (one-sided; plane faces +z)
  const ws = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.05), new THREE.MeshBasicMaterial({ map: LABT73 }), wl.length);
  wl.forEach((y, i) => { mtx.compose(V((bw0 + bw1) / 2, y - 0.01, BZ + 0.33), qI, V(bw1 - bw0, 1, 1)); ws.setMatrixAt(i, mtx); }); scene.add(ws);
  for (let x = bw0 + 1; x < bw1; x += LOW ? 5 : 2.4) addPickPoint(V(x, 1.0, BZ + 1.0), x > (bw0 + bw1) / 2 + 3 ? ['beer'] : ['wine'], 1);
  const wh = textPanel(bw1 - bw0, 0.34, 'AWARD-WINNING WINES  ·  FIZZ  ·  ROSÉ  ·  CRAFT BEER  ·  LAGER  ·  CIDER  ·  SPIRITS', { bg: '#4a0d0d', px: 0.6 }, 2048);
  wh.position.set((bw0 + bw1) / 2, 2.45, EX.z0 + 0.62); scene.add(wh);
  hangSign(textPanel(1.9, 0.75, '29  WINE & BEER', { bg: '#4a0d0d', fg: '#fff', sub: 'Wine · Beer · Spirits', px: 0.55 }), (bw0 + bw1) / 2, CEIL - 1.3, -33, 0, eg);
  // Christmas display tables by the archway
  for (const [x, z] of [[45, -4.5], [49.5, -4.5]]) {
    box(2.6, 0.75, 1.4, M(0x8d6e63), x, 0.375, z, eg); addCol(x, z, 2.7, 1.5);
    for (let k = 0; k < (LOW ? 6 : 16); k++) list.push([x + rand(-1.1, 1.1), 0.85, z + rand(-0.55, 0.55), rand(0.15, 0.35), rand(0.1, 0.22), rand(0.15, 0.3), pick([0xc8102e, 0x0d6b3a, 0xffc20e, 0xffffff]), randi(0, 3)]);
    addPickPoint(V(x, 1.0, z - 1.0), ['seasonal'], -1);
  }
  hangSign(textPanel(3.2, 0.8, 'CHRISTMAS SHOP', { bg: '#c8102e', fg: '#fff', sub: 'Aisles 24–29 · Wine · Beer · Pets · Baby', px: 0.55 }), 47.2, CEIL - 1.3, -4.5, 0, eg);
  // archway signs
  const a1 = textPanel(3.6, 0.6, 'MORE AISLES 24–29 →', { bg: '#0b1f5c', sub: 'World foods · Baby · Pet · Health & beauty · Wine & beer · Christmas', px: 0.55 }); a1.position.set(STORE.x1 - 0.03, 3.4, -3.6); a1.rotation.y = -Math.PI / 2; scene.add(a1);
  const a2 = textPanel(2.8, 0.5, '← TILLS · EXIT', { bg: '#0b1f5c', px: 0.6 }); a2.position.set(STORE.x1 + 0.33, 3.4, -3.6); a2.rotation.y = Math.PI / 2; scene.add(a2);
  // customer rooms along the front (toilet, baby change, cash office, cleaning cupboard)
  const RZ0 = 0, RZ1 = EX.z1 - 0.05, RH = 2.7, xs = [52.2, 55.1, 58.0, 60.9, EX.x1];
  const pw = M(0xe9ecef);
  for (let i = 0; i < 4; i++) {
    const x0 = xs[i], x1 = xs[i + 1], cx = (x0 + x1) / 2, dw = 0.95;
    box(0.12, RH, RZ1 - RZ0, pw, x0, RH / 2, (RZ0 + RZ1) / 2, eg); addCol(x0, (RZ0 + RZ1) / 2, 0.14, RZ1 - RZ0);
    box((cx - dw / 2) - x0, RH, 0.12, pw, (x0 + cx - dw / 2) / 2, RH / 2, RZ0, eg); addCol((x0 + cx - dw / 2) / 2, RZ0, (cx - dw / 2) - x0, 0.14);
    box(x1 - (cx + dw / 2), RH, 0.12, pw, (cx + dw / 2 + x1) / 2, RH / 2, RZ0, eg); addCol((cx + dw / 2 + x1) / 2, RZ0, x1 - (cx + dw / 2), 0.14);
    box(dw, RH - 2.15, 0.12, pw, cx, 2.15 + (RH - 2.15) / 2, RZ0, eg);
    box(x1 - x0, 0.08, RZ1 - RZ0, pw, cx, RH, (RZ0 + RZ1) / 2, eg);
    const r = { i, x0, x1, cx, open: 0, target: 0, staff: i === 2 };
    const pivot = new THREE.Group(); pivot.position.set(cx - dw / 2, 0, RZ0);
    const leaf = box(dw - 0.04, 2.1, 0.05, M([0x90a4ae, 0x90a4ae, 0x37474f, 0xffd54f][i]), dw / 2, 1.05, 0, pivot); const hd = box(0.12, 0.03, 0.06, M(0xcfd8dc), dw - 0.15, 1.0, -0.05, pivot);
    scene.add(pivot); r.pivot = pivot;
    r.col = { x0: cx - dw / 2, x1: cx + dw / 2, z0: RZ0 - 0.06, z1: RZ0 + 0.06, active: () => r.open < 0.5 }; colliders.push(r.col);
    const names = [['CUSTOMER TOILET', '🚻'], ['BABY CHANGE', '🚼'], ['CASH OFFICE', 'STAFF ONLY'], ['CLEANING CUPBOARD', 'STAFF ONLY']][i];
    const lab = textPanel(1.6, 0.4, names[0], { bg: i >= 2 ? '#37474f' : '#1565c0', sub: names[1], px: 0.5 }, 256); lab.position.set(cx, 2.42, RZ0 - 0.07); lab.rotation.y = Math.PI; scene.add(lab);
    addI({ pos: V(cx, 1.2, RZ0 - 0.6), r: 1.3, label: () => (r.target ? 'Close the door: ' : 'Open the door: ') + names[0].toLowerCase(),
      use: () => { if (r.staff && X.cmode && !X.free) return say('🔒 Cash office – staff only (needs a staff code)'); r.target = r.target ? 0 : 1; tone(r.target ? 300 : 200, 0.08, 'triangle', 0.05); } });
    ROOMS.push(r);
  }
  // room props
  const wht = M(0xffffff), steel = M(0xb0bec5);
  { const x = 53.65; box(0.4, 0.42, 0.6, wht, x - 0.6, 0.21, 3.35, eg); box(0.45, 0.35, 0.18, wht, x - 0.6, 0.6, 3.75, eg); box(0.5, 0.15, 0.35, wht, x + 0.7, 0.85, 3.7, eg); box(0.3, 0.3, 0.15, steel, x + 0.7, 1.4, 3.8, eg); box(0.6, 0.6, 0.02, M(0x9fc4d6), x + 0.7, 1.6, 3.85, eg); addCol(x - 0.6, 3.4, 0.5, 0.8);
    addI({ pos: V(x - 0.4, 1, 2.6), r: 1.1, label: () => 'Flush the toilet 🚽', use: () => { noise(1.4, 0.06); say('🚽 Whoosh! (Now wash your hands 🧼)'); } });
    addI({ pos: V(x + 0.7, 1.2, 2.9), r: 1.0, label: () => 'Wash & dry your hands 🧼', use: () => { noise(2.2, 0.05); say('🧼 Squeaky clean – the hand dryer roars 💨'); } }); }
  { const x = 56.55; box(1.0, 0.08, 0.6, M(0xf8bbd0), x, 0.95, 3.5, eg); box(1.0, 0.9, 0.1, M(0xeceff1), x, 0.55, 3.8, eg); box(0.4, 0.6, 0.4, M(0x90a4ae), x + 1.0, 0.3, 3.5, eg); addCol(x, 3.55, 1.1, 0.7);
    addI({ pos: V(x, 1, 2.6), r: 1.1, label: () => 'Fold down the baby change table 🚼', use: () => say('🚼 Baby change table folded down – wipes and a nappy bin are here') }); }
  { const x = 59.45; box(1.2, 0.75, 0.6, M(0x6d4c41), x - 0.4, 0.375, 3.4, eg); box(0.5, 0.35, 0.05, M(0x222222), x - 0.4, 1.0, 3.6, eg); box(0.7, 1.0, 0.6, M(0x37474f), x + 0.9, 0.5, 3.45, eg); box(0.12, 0.12, 0.02, M(0xb0bec5), x + 0.9, 0.7, 3.14, eg); addCol(x + 0.3, 3.45, 2.0, 0.7);
    addI({ pos: V(x + 0.6, 1, 2.6), r: 1.1, label: () => 'Open the safe & count the float 💷', use: () => { if (X.cmode && !X.free) return say('🔒 Staff only'); sfx.till(); noise(0.6, 0.06); say('💷 Safe counted: £2,450.00 in floats & bags – all correct ✔'); task('close'); } }); }
  { const x = 62.4; box(0.4, 1.8, 0.4, steel, x - 0.8, 0.9, 3.6, eg); for (let k = 0; k < 4; k++) box(0.08, 0.2, 0.08, M(pick([0x2ab4ea, 0x43a047, 0xfdd835, 0xe53935])), x - 0.9 + (k % 2) * 0.15, 0.55 + Math.floor(k / 2) * 0.6, 3.5, eg);
    box(0.5, 0.35, 0.4, M(0xfdd835), x + 0.3, 0.18, 3.3, eg); box(0.6, 0.3, 0.45, wht, x + 0.4, 0.55, 3.7, eg); addCol(x, 3.5, 1.9, 0.8);
    addI({ pos: V(x, 1, 2.6), r: 1.1, label: () => 'Grab cleaning spray & cloths 🧴', use: () => { if (X.cmode && !X.free) return say('🔒 Staff only'); say('🧴 Cleaning kit restocked – spills don’t stand a chance'); tone(600, 0.05, 'triangle', 0.05); } }); }
  // a few shoppers browsing the new aisles
  for (let k = 0; k < (LOW ? 1 : 4); k++) { const p = buildPerson(); const bb = basketClone(); bb.position.set(0.3, 0.62, 0.1); p.add(bb); p.position.set([43.2, 46.7, 50.2, 53.7][k], 0, rand(-26, -14)); p.rotation.y = pick([Math.PI / 2, -Math.PI / 2]); scene.add(p); world.extPeople = (world.extPeople || []).concat(p); }
  flushStock(list); plateStrips(plates, strips);
  // exterior: logo + banner on the front of the new hall
  const lT = canvasTex(256, 256, (g, w) => drawAldiLogo(g, 0, 0, w)); const lg = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), new THREE.MeshBasicMaterial({ map: lT })); lg.position.set(50, 4.2, EX.z1 + 0.33); scene.add(lg);
  const bn = textPanel(9, 1.1, 'MORE TO EXPLORE', { bg: '#0b1f5c', sub: 'Wine & beer · Baby · Pet · Health & beauty · Christmas shop', px: 0.55 }); bn.position.set(57.5, 4.1, EX.z1 + 0.33); scene.add(bn);
  scene.add(mergeGroup(eg));
}

// ---------- extra detail: ducts, CCTV, fire exits, floor stickers, noticeboard ----------
function buildDetail73() {
  const dg = new THREE.Group();
  const runs = [[-37, 37, -14, 0.38], [-37, 37, -26, 0.38], [EX.x0 + 0.3, EX.x1 - 0.3, -20, 0.32], [-37, 37, -1.5, 0.22]];
  const dm = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, LOW ? 6 : 12), M(0xb0b6bc), runs.length + (LOW ? 0 : 20));
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2)); let di = 0;
  for (const [x0, x1, z, r] of runs) { mtx.compose(V((x0 + x1) / 2, CEIL - 0.55, z), q, V(r, x1 - x0, r)); dm.setMatrixAt(di++, mtx); }
  if (!LOW) for (let k = 0; k < 20; k++) { const x = -34 + k * 3.6; mtx.compose(V(x, CEIL - 0.3, -14), qI, V(0.12, 0.5, 0.12)); dm.setMatrixAt(di++, mtx); }
  dm.count = di; dm.userData.housing = true; scene.add(dm);
  // CCTV domes
  const cams = []; for (let x = -34; x <= 34; x += 8.5) for (const z of [-6, -20, -34]) cams.push([x, z]); for (const [x, z] of [[44, -8], [56, -8], [44, -24], [56, -24], [-0.5, 2.5], [-8.8, 3.8], [24, -4]]) cams.push([x, z]);
  const cm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, LOW ? 6 : 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x263238 }), cams.length);
  const flip = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
  cams.forEach(([x, z], i) => { mtx.compose(V(x, CEIL - 0.02, z), flip, V(1, 1, 1)); cm.setMatrixAt(i, mtx); }); cm.userData.housing = true; scene.add(cm);
  // fire exit signs (green running man) + extra fire exit door on the left wall
  const feT = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#00a651'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(10, 12, 60, 72); g.fillStyle = '#00a651'; g.beginPath(); g.arc(44, 26, 7, 0, 7); g.fill(); g.fillRect(30, 36, 16, 24); g.fillRect(22, 58, 10, 22); g.fillRect(44, 56, 10, 24); g.fillStyle = '#fff'; g.font = 'bold 34px Arial'; g.fillText('FIRE EXIT', 82, 46); g.font = 'bold 34px Arial'; g.fillText('→', 190, 84); });
  const fe = [[-8.8, 3.2, 4.8, Math.PI], [STORE.x0 + 0.05, 2.75, -20, Math.PI / 2], [45.2, 2.6, EX.z1 - 0.05, Math.PI], [-2.4, 3.2, 4.8, Math.PI], [STORE.x0 + 6, CEIL - 1.0, -8, 0], [30, CEIL - 1.0, -8, 0], [50, CEIL - 1.0, -8, 0]];
  const fm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.75, 0.28), new THREE.MeshBasicMaterial({ map: feT, side: THREE.DoubleSide }), fe.length);
  fe.forEach(([x, y, z, ry], i) => { mtx.compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(1, 1, 1)); fm.setMatrixAt(i, mtx); }); scene.add(fm);
  box(0.06, 2.15, 1.5, M(0x1b5e20), STORE.x0 + 0.03, 1.08, -20, dg); box(0.08, 0.06, 1.3, M(0xd0d0d0), STORE.x0 + 0.08, 1.05, -20, dg);
  // floor stickers: queue footprints at the tills + Specialbuys arrows
  const fpT = canvasTex(128, 128, (g) => { g.fillStyle = '#ffc20e'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill(); g.fillStyle = '#0b1f5c'; g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.fillText('PLEASE', 64, 40); g.fillText('QUEUE', 64, 60); g.fillText('HERE', 64, 80); g.beginPath(); g.ellipse(50, 102, 7, 12, 0, 0, 7); g.ellipse(78, 102, 7, 12, 0, 0, 7); g.fill(); });
  const arT = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#2ab4ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.fillText('SPECIALBUYS', 12, 42); g.fillText('THIS WAY  ➜', 12, 82); });
  const fps = []; for (const sg of signs) if (sg.x !== undefined || sg.n === TILL_NO) { const x = sg.x !== undefined ? sg.x - 1.05 : -1.1; fps.push([x, -5.6], [x, -7.0]); }
  const sm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55, 0.55), new THREE.MeshBasicMaterial({ map: fpT, transparent: true, depthWrite: false }), fps.length);
  const flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  fps.forEach(([x, z], i) => { mtx.compose(V(x, 0.012, z), flat, V(1, 1, 1)); sm.setMatrixAt(i, mtx); }); scene.add(sm);
  const ars = [[-20, -7], [-4, -7], [20, -7], [40.5, -3.6]];
  const am = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.45), new THREE.MeshBasicMaterial({ map: arT }), ars.length);
  ars.forEach(([x, z], i) => { mtx.compose(V(x, 0.013, z), flat, V(1, 1, 1)); am.setMatrixAt(i, mtx); }); scene.add(am);
  // staff noticeboard (warehouse side of the partition)
  const nbT = canvasTex(512, 320, (g, w, h) => {
    g.fillStyle = '#b5835a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5d4037'; g.lineWidth = 14; g.strokeRect(0, 0, w, h);
    const note = (x, y, ww, hh, c, lines) => { g.fillStyle = c; g.fillRect(x, y, ww, hh); g.fillStyle = '#d32f2f'; g.beginPath(); g.arc(x + ww / 2, y + 8, 6, 0, 7); g.fill(); g.fillStyle = '#222'; g.font = 'bold 15px Arial'; lines.forEach((l, i) => g.fillText(l, x + 8, y + 30 + i * 19)); };
    note(18, 18, 200, 150, '#fff', ['ROTA – WEEK 48', 'Mon  Dominik  Till 3', 'Tue  Jo  Bakery', 'Wed  Kev  Delivery', 'Thu  Priya  Specialbuys', 'Fri  Dominik  Close']);
    note(236, 18, 120, 110, '#fff59d', ['CHRISTMAS', 'PARTY!', '18 Dec', 'Bowling 🎳']);
    note(370, 18, 125, 130, '#c8e6c9', ['SAFETY', 'Fire drill', 'Thursday', '10:00']);
    note(236, 150, 260, 150, '#bbdefb', ['STAR OF THE MONTH ⭐', 'DOMINIK – fastest', 'scanner in the store!', 'Well done 🎉']);
    note(18, 186, 200, 116, '#ffccbc', ['DATE CHECKS', 'Dairy 7am & 2pm', 'Bakery every 2h']);
  });
  const nb = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ map: nbT })); nb.position.set(-6.0, 1.6, SHOP_Z0 - 0.2); nb.rotation.y = Math.PI; scene.add(nb);
  addI({ pos: V(-6.0, 1.4, SHOP_Z0 - 1.0), r: 1.5, label: () => 'Read the staff noticeboard 📌', use: () => showInfo('📌 Staff noticeboard', '<p><b>Rota – week 48</b><br>Mon Dominik (Till 3) · Tue Jo (bakery) · Wed Kev (delivery) · Thu Priya (Specialbuys) · Fri Dominik (close)</p><p>🎄 Christmas party 18 Dec – bowling!</p><p>🔥 Fire drill Thursday 10:00</p><p>⭐ Star of the month: <b>DOMINIK</b> – fastest scanner in the store</p><p>📅 Date checks: dairy 7am & 2pm, bakery every 2 hours</p>') });
  scene.add(mergeGroup(dg));
}

// ---------- generic info modal ----------
document.body.insertAdjacentHTML('beforeend', '<div id="info" class="modal"><div class="card infoCard"><h2 id="infoT"></h2><div id="infoB"></div><button id="infoOk" class="big">OK ✔</button></div></div>');
function showInfo(t, html, okText = 'OK ✔') { $('#infoT').textContent = t; $('#infoB').innerHTML = html; $('#infoOk').textContent = okText; S.paused = true; openModal('info'); }
$('#infoOk').onclick = () => { closeModal(); S.paused = false; };

// ---------- coffee machine by the entrance ----------
const COF = { busy: false, ready: null, t: 0, cup: null, hand: null, handT: 0, steam: [] };
const DRINKS = [['Latte', 149, 0xd7b899], ['Cappuccino', 149, 0xc8a27a], ['Flat white', 159, 0xb88a5a], ['Americano', 119, 0x4e342e], ['Hot chocolate', 129, 0x6d4c41], ['Tea', 99, 0x8d6e63], ['Gingerbread latte', 179, 0xc68642]];
function buildCoffee() {
  const x = -16.4, z = STORE.z1 + 0.55, g = new THREE.Group();
  box(0.9, 1.85, 0.6, M(0x212121), 0, 0.925, 0, g); box(0.92, 0.3, 0.62, M(0xc8102e), 0, 1.75, 0, g); box(0.5, 0.42, 0.2, M(0x111111), 0, 0.62, 0.22, g); box(0.4, 0.04, 0.2, M(0x9e9e9e), 0, 0.42, 0.25, g);
  box(0.7, 0.06, 0.4, M(0x5d4037), 0.75, 0.9, 0.05, g); box(0.05, 0.9, 0.05, M(0x5d4037), 0.75, 0.45, 0.05, g);
  g.position.set(x, 0, z); scene.add(mergeGroup(g)); addCol(x + 0.3, z, 1.6, 0.7);
  const scrT = canvasTex(256, 200, (gg, w, h) => { gg.fillStyle = '#1b1b1b'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#ffc20e'; gg.font = 'bold 26px Arial'; gg.fillText('☕ HOT DRINKS', 14, 34); gg.font = '17px Arial'; gg.fillStyle = '#fff'; DRINKS.slice(0, 6).forEach(([n, p], i) => gg.fillText(`${n}  ${money(p)}`, 16, 66 + i * 22)); });
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.43), new THREE.MeshBasicMaterial({ map: scrT })); scr.position.set(x, 1.3, z + 0.31); scene.add(scr);
  const sign = textPanel(0.9, 0.24, 'COFFEE TO GO', { bg: '#c8102e', px: 0.6 }, 256); sign.position.set(x, 1.75, z + 0.32); scene.add(sign);
  const cup = new THREE.Group(); const c1 = cyl(0.045, 0.035, 0.12, M(0xffffff), 12, cup); c1.position.y = 0.06; const lidm = cyl(0.047, 0.047, 0.015, M(0x212121), 12, cup); lidm.position.y = 0.125; const sl = cyl(0.047, 0.047, 0.04, M(0xc8102e), 12, cup); sl.position.y = 0.06;
  cup.position.set(x, 0.44, z + 0.25); cup.visible = false; scene.add(cup); COF.cup = cup;
  const stT = canvasTex(64, 64, (gg) => { const r = gg.createRadialGradient(32, 32, 2, 32, 32, 30); r.addColorStop(0, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)'); gg.fillStyle = r; gg.fillRect(0, 0, 64, 64); });
  for (let k = 0; k < (LOW ? 2 : 5); k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: stT, transparent: true, depthWrite: false, opacity: 0 })); s.scale.setScalar(0.15); s.position.set(x, 0.6, z + 0.25); s.userData.ph = k / 5; scene.add(s); COF.steam.push(s); }
  const hand = cup.clone(); hand.visible = false; hand.position.set(0.22, -0.3, -0.45); hand.scale.setScalar(1.1); camera.add(hand); COF.hand = hand;
  addI({ pos: V(x, 1.1, z + 0.9), r: 1.5, label: () => COF.ready ? `Take your ${COF.ready[0].toLowerCase()} ☕` : COF.busy ? 'Brewing… ☕' : 'Coffee machine – get a hot drink ☕ (from 99p)', use: coffeeUse });
}
function coffeeUse() {
  if (COF.busy) return say('☕ Brewing… nearly there');
  if (COF.ready) { const d = COF.ready; COF.ready = null; COF.cup.visible = false; COF.hand.visible = true; COF.handT = 90; say(`☕ Mmm, ${d[0].toLowerCase()} – lovely and warm`); task('kettle'); return; }
  showInfo('☕ Coffee to go', '<p>Freshly ground beans – tap your card to pay.</p><div class="drinkGrid">' + DRINKS.map((d, i) => `<button data-dr="${i}">${d[0]}<b>${money(d[1])}</b></button>`).join('') + '</div>', 'Not now');
}
$('#infoB').addEventListener('click', e => {
  const b = e.target.closest('button[data-dr]'); if (!b) return; const d = DRINKS[+b.dataset.dr]; closeModal(); S.paused = false;
  if (X.cmode && CUST.wallet < d[1] && false) return;
  COF.busy = true; COF.t = 5; tone(1200, 0.05, 'square', 0.05); say(`💳 Paid ${money(d[1])} – grinding beans for your ${d[0].toLowerCase()}…`, 3000);
  if (settings.sound) { for (let k = 0; k < 10; k++) tone(rand(90, 140), 0.18, 'sawtooth', 0.03, k * 0.2); noise(1.2, 0.03); }
  COF.pending = d;
});
function updateCoffee(dt) {
  if (COF.busy) { COF.t -= dt; if (COF.t <= 0) { COF.busy = false; COF.ready = COF.pending; COF.cup.visible = true; tone(1568, 0.1, 'sine', 0.08); tone(2093, 0.15, 'sine', 0.08, 0.12); say(`☕ Your ${COF.ready[0].toLowerCase()} is ready!`); } }
  const on = COF.busy || COF.ready, t = now() / 1000;
  for (const s of COF.steam) { const k = (t * 0.6 + s.userData.ph) % 1; s.material.opacity = on ? 0.55 * (1 - k) : 0; s.position.y = (COF.ready ? 0.6 : 0.55) + k * 0.35; s.scale.setScalar(0.1 + k * 0.2); }
  if (COF.handT > 0) { COF.handT -= dt; COF.hand.visible = S.mode === 'walk' && !X.drone && COF.handT > 0; }
}

// ---------- delivery lorry: drives in, reverses to the dock, unloads pallets, leaves ----------
const LOR = { st: 'away', t: 25, s: 0, path: null, beepT: 0, pals: [], k: 0, unT: 0 };
function bez(a, c, b, t) { const u = 1 - t; return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]; }
function buildLorryPallets() {
  for (let k = 0; k < 4; k++) {
    const g = new THREE.Group(); box(1.2, 0.14, 1.0, M(0xc19a6b), 0, 0.07, 0, g); box(1.15, 1.2, 0.95, M(pick([0xb08a5a, 0xa47a4a, 0x9c7448])), 0, 0.74, 0, g);
    const m = mergeGroup(g); m.visible = false; scene.add(m); LOR.pals.push(m);
  }
  const lz = STORE.z0 - 5.6;
  LOR.A = [70, STORE.z0 - 18]; LOR.B = [DOCK.x - 14, STORE.z0 - 18]; LOR.C = [DOCK.x, STORE.z0 - 18]; LOR.D = [DOCK.x, STORE.z0 - 11]; LOR.E = [DOCK.x, lz]; LOR.F = [-70, STORE.z0 - 18];
  world.lorry.position.set(LOR.A[0], 0, LOR.A[1]); world.lorry.rotation.y = Math.PI / 2; world.lorry.visible = false; lorryCol();
}
function lorryCol() {
  const L = world.lorry, th = L.rotation.y, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
  const hx = c * 1.3 + s * 6.2, hz = s * 1.3 + c * 6.2, cx = L.position.x - Math.sin(th) * -1.1 * -1, cz = L.position.z - Math.cos(th) * 1.1;
  Object.assign(world.lorryCol, { x0: L.position.x + Math.sin(th) * -1.1 - hx, x1: L.position.x + Math.sin(th) * -1.1 + hx, z0: L.position.z + Math.cos(th) * -1.1 - hz, z1: L.position.z + Math.cos(th) * -1.1 + hz });
  world.lorryCol.active = () => world.lorry.visible;
}
function callLorry() { if (LOR.st !== 'away') return say('🚚 The lorry is already on its way / at the dock'); LOR.t = 0; say('🚚 Delivery booked – the lorry is coming round the back'); }
function updateLorry(dt) {
  const L = world.lorry; if (!L) return;
  const near = Math.hypot(player.pos.x - L.position.x, player.pos.z - L.position.z) < 40 || X.drone;
  const go = (from, to, sp, rev) => { const d = Math.hypot(to[0] - from[0], to[1] - from[1]); LOR.s = Math.min(1, LOR.s + sp * dt / d); const x = from[0] + (to[0] - from[0]) * LOR.s, z = from[1] + (to[1] - from[1]) * LOR.s; const mx = to[0] - from[0], mz = to[1] - from[1]; L.position.set(x, 0, z); L.rotation.y = rev ? Math.atan2(mx, mz) : Math.atan2(-mx, -mz); return LOR.s >= 1; };
  const curve = (a, c, b, sp, rev) => { const len = 14; LOR.s = Math.min(1, LOR.s + sp * dt / len); const p = bez(a, c, b, LOR.s), p2 = bez(a, c, b, Math.min(1, LOR.s + 0.01)), p1 = bez(a, c, b, Math.max(0, LOR.s - 0.01)); const mx = p2[0] - p1[0], mz = p2[1] - p1[1]; L.position.set(p[0], 0, p[1]); L.rotation.y = rev ? Math.atan2(mx, mz) : Math.atan2(-mx, -mz); return LOR.s >= 1; };
  const next = st => { LOR.st = st; LOR.s = 0; };
  const reversing = LOR.st === 'rev1' || LOR.st === 'rev2';
  if (reversing && near && settings.sound) { LOR.beepT -= dt; if (LOR.beepT <= 0) { LOR.beepT = 0.9; tone(1050, 0.35, 'square', 0.03); } }
  switch (LOR.st) {
    case 'away': LOR.t -= dt; if (LOR.t <= 0 && !X.evac) { L.visible = true; for (const p of LOR.pals) p.visible = false; next('drive'); if (S.mode === 'walk') say('🚚 Delivery lorry arriving at the back dock!'); } break;
    case 'drive': if (go(LOR.A, LOR.B, 7)) next('rev1'); break;
    case 'rev1': if (curve(LOR.B, LOR.C, LOR.D, 2.2, true)) next('rev2'); break;
    case 'rev2': if (go(LOR.D, LOR.E, 1.6, true)) { next('docked'); world.dock && (world.dock.target = 1); LOR.k = 0; LOR.unT = 3; tone(200, 0.4, 'sawtooth', 0.04); if (S.mode === 'walk') say('🚚 Lorry on the dock – shutter going up, pallets coming off'); } break;
    case 'docked': {
      if (world.dock && world.dock.open < 0.85) break;
      LOR.unT -= dt;
      const p = LOR.pals[LOR.k];
      if (p && LOR.unT <= 0) {
        if (!p.visible) { p.visible = true; p.userData.u = 0; p.position.set(DOCK.x, 1.2, STORE.z0 - 2.5); }
        p.userData.u = Math.min(1, p.userData.u + dt * 0.35); const u = p.userData.u, tx = DOCK.x - 2.4 + LOR.k * 1.6, tz = STORE.z0 + 2.4;
        p.position.set(DOCK.x + (tx - DOCK.x) * u, 1.2 * (1 - Math.min(1, u * 2)), STORE.z0 - 2.5 + (tz - STORE.z0 + 2.5) * u);
        if (u >= 1) { LOR.k++; LOR.unT = 1.2; noise(0.3, 0.04); }
      }
      if (LOR.k >= LOR.pals.length) { next('leave1'); addCoins(2); world.dock && (world.dock.target = 0); if (S.mode === 'walk') say('📦 4 pallets delivered – stock for the shelf gaps! The lorry is heading off 👋'); }
      break;
    }
    case 'leave1': if (go(LOR.E, LOR.D, 2.5)) next('leave2'); break;
    case 'leave2': if (curve(LOR.D, LOR.C, LOR.B, 3)) next('leave3'); break;
    case 'leave3': if (go(LOR.B, LOR.F, 7)) { L.visible = false; next('away'); LOR.t = rand(240, 420); L.position.set(LOR.A[0], 0, LOR.A[1]); for (const p of LOR.pals) p.visible = false; } break;
  }
  lorryCol();
}

// ---------- outside: recycling bank, Christmas tree sellers, more parking + traffic ----------
function buildOutside73() {
  const og = new THREE.Group();
  // recycling bank
  const RB = [[44.2, 'GLASS', '#2e7d32', 0x2e7d32], [46.0, 'PAPER & CARD', '#1565c0', 0x1565c0], [47.8, 'CLOTHES & SHOES', '#6a1b9a', 0x6a1b9a]];
  for (const [x, t, hex, c] of RB) { box(1.6, 1.6, 1.3, M(c), x, 0.8, 7.6, og); box(1.65, 0.12, 1.35, M(0x37474f), x, 1.66, 7.6, og); const p = textPanel(1.2, 0.5, t, { bg: hex, sub: 'RECYCLE ♻', px: 0.45 }, 256); p.position.set(x, 1.1, 8.27); scene.add(p); }
  addCol(46, 7.6, 5.4, 1.4);
  addI({ pos: V(46, 1, 8.9), r: 1.6, label: () => 'Recycle bottles & cardboard ♻', use: () => { noise(0.8, 0.07); tone(400, 0.08, 'triangle', 0.05); say(inv.cardboard ? `♻ Recycled ${inv.cardboard} flattened boxes – great job` : '♻ Clink clank! Glass recycled'); if (inv.cardboard) { inv.cardboard = 0; updateInvHUD(); } } });
  // Christmas tree sellers in front of the new hall
  const hx = 60.5, hz = 8.4;
  box(2.4, 2.2, 1.8, M(0x8d6e63), hx, 1.1, hz, og); box(2.8, 0.15, 2.2, M(0xc8102e), hx, 2.3, hz, og); box(1.2, 0.08, 0.5, M(0x6d4c41), hx, 1.0, hz + 0.95, og); addCol(hx, hz, 2.5, 1.9);
  const ts = textPanel(3.2, 0.6, 'CHRISTMAS TREES', { bg: '#0d6b3a', sub: 'Nordmann Fir from £24.99', px: 0.55 }, 512); ts.position.set(hx, 2.75, hz + 1.12); scene.add(ts);
  const trees = []; for (let k = 0; k < (LOW ? 5 : 14); k++) trees.push([52.5 + (k % 7) * 0.95, 7.0 + Math.floor(k / 7) * 1.5, rand(1.4, 2.1)]);
  const tm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.45, 1, LOW ? 6 : 9), M(0x1b5e20), trees.length);
  trees.forEach(([x, z, h], i) => { mtx.compose(V(x, h / 2 + 0.15, z), qI, V(1, h, 1)); tm.setMatrixAt(i, mtx); tm.setColorAt(i, tmpC.setHex(pick([0x1b5e20, 0x2e7d32, 0x255d2a]))); }); scene.add(tm);
  box(7, 0.08, 0.08, M(0x6d4c41), 55.4, 0.9, 6.5, og); addCol(55.4, 7.7, 7.2, 3.2);
  addI({ pos: V(56, 1, 9.9), r: 2.0, label: () => 'Pick a Christmas tree 🎄 (£24.99)', use: () => { noise(1.0, 0.05); say(X.cmode ? '🎄 Tree netted and paid – Merry Christmas! (It’ll be delivered 😉)' : '🎄 Sold a Nordmann Fir to a happy customer – they tip you 🪙'); if (!X.cmode) addCoins(3); } });
  // extra parking bays + parked cars by the new hall
  const lines = []; for (const zr of [14, 27]) for (let x = 52.2; x <= 70; x += 2.6) { lines.push([x, zr - 2.6]); lines.push([x, zr + 2.6]); }
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 4.8), B(0xf2f2f2), lines.length); lines.forEach(([x, z], i) => { mtx.makeTranslation(x, 0, z); lm.setMatrixAt(i, mtx); }); scene.add(lm);
  const slots = []; for (const zr of [14, 27]) for (let x = 53.5; x <= 69; x += 2.6) for (const s of [-1, 1]) slots.push([x, zr + s * 2.6]);
  for (let i = 0; i < (LOW ? 3 : 12); i++) { const [x, z] = slots.splice(randi(0, slots.length - 1), 1)[0]; const car = buildCar(pick([0xc62828, 0x1565c0, 0xeeeeee, 0x212121, 0x9e9e9e, 0xf9a825, 0x00838f])); car.position.set(x, 0, z); if (Math.random() < 0.5) car.rotation.y = Math.PI; scene.add(car); addCol(x, z, 1.9, 4.3); }
  // more moving cars
  if (!LOW) for (const [lp, k] of [[[[-46, 18.4], [66, 18.4], [66, 22.6], [-46, 22.6]], 0], [[[66, 22.6], [-46, 22.6], [-46, 18.4], [66, 18.4]], 0]]) { const car = buildCar(pick([0x1565c0, 0xeeeeee, 0x212121, 0xf9a825])); scene.add(car); car.position.set(lp[k][0] + rand(0, 30), 0, lp[k][1]); traffic.push({ car, loop: lp, i: 1, sp: rand(3.5, 5) }); }
  scene.add(mergeGroup(og));
}

// ---------- trolley train (collect stray trolleys) ----------
const TRAIN = [];
for (const t of world.trolleys) addI({ posFn: () => t.position, r: 1.5, prio: 0.5,
  label: () => inv.carry === 'trolley' && t !== inv.carryObj && !t.userData.nested && TRAIN.length < 9 ? `Nest this trolley onto your train 🛒➕ (${TRAIN.length + 2})` : null,
  use: () => { t.userData.nested = true; TRAIN.push(t); tone(900, 0.05, 'square', 0.05); tone(700, 0.05, 'square', 0.05, 0.06); say(`🛒➕ Trolley train: ${TRAIN.length + 1} trolleys – push them back to a trolley bay`); } });
function updateTrain() {
  if (!TRAIN.length) return;
  if (inv.carry !== 'trolley') return;
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  TRAIN.forEach((t, k) => { const d = 0.95 + 0.38 * (k + 1); t.position.set(player.pos.x + fx * d, 0, player.pos.z + fz * d); t.rotation.y = player.yaw + Math.PI; });
}
function probeFront() {
  if (X.free && FREE.noclip) return;
  const L = (inv.carry === 'trolley' ? 1.35 + TRAIN.length * 0.38 : inv.carryObj && inv.carryObj.userData.load ? 1.75 : 1.25);
  const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  for (const f of [0.55, 1]) {
    const q = V(player.pos.x + fx * L * f, 0, player.pos.z + fz * L * f), q2 = q.clone(); q2.lvl = player.pos.lvl; collide(q2, 0.3);
    player.pos.x += q2.x - q.x; player.pos.z += q2.z - q.z;
  }
  collide(player.pos);
}
const _dropCarry73 = dropCarry;
dropCarry = function () {
  const had = inv.carry === 'trolley' && TRAIN.length;
  const nearBay = Math.hypot(player.pos.x + 17.5, player.pos.z - 10) < 5 || (player.pos.x > 0 && player.pos.x < 15 && player.pos.z > 4.5 && player.pos.z < 8.5);
  _dropCarry73();
  if (had) {
    const n = TRAIN.length + 1;
    if (nearBay) { TRAIN.forEach((t, k) => { t.userData.returned = true; t.position.set(-16.1 + (k % 7) * 0.42, 0, 10.0 - 0.9 * Math.floor(k / 7) + 0.9); t.rotation.y = Math.PI / 2; }); task('trolley', n); addCoins(n); sfx.coin(); say(`🛒 ${n} trolleys returned to the bay – nice train! +${n} 🪙`); }
    else say(`🛒 Trolley train parked (${n})`);
    for (const t of TRAIN) t.userData.nested = false; TRAIN.length = 0;
  }
};

// ---------- fixes: bags in hand, customer till view + 3D belt items, say position ----------
const HB = new THREE.Group(); { const a = makeBagMesh(true), b = makeBagMesh(false); a.position.set(0.3, -0.75, -0.55); b.position.set(-0.32, -0.75, -0.6); a.rotation.y = 0.3; b.rotation.y = -0.3; HB.add(a, b); HB.visible = false; camera.add(HB); }
const BELT73 = [];
const _custTill73 = custTill;
custTill = function (sg) {
  if (!inv.bag.length) return _custTill73(sg);
  // stand by the end of the belt, looking at the belt and scanner (the cashier sits beyond it)
  player.pos.set(sg.x - 1.35, 0, -3.3); player.yaw = Math.atan2(-(sg.x - 0.46 - (sg.x - 1.35)), -(-1.6 + 3.3)); player.pitch = -0.62;
  for (const m of BELT73) scene.remove(m); BELT73.length = 0;
  inv.bag.slice(0, 14).forEach((d, k) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12 + (k % 3) * 0.04, 0.14), M(d.c ?? 0xffffff)); m.position.set(sg.x - 0.46 + ((k % 2) - 0.5) * 0.18, 0.815 + 0.08, -3.9 + Math.floor(k / 2) * 0.22); scene.add(m); BELT73.push(m); });
  _custTill73(sg);
};
function updateBelt73(dt) {
  if (!BELT73.length) return;
  const scanned = CT.lines.length;
  BELT73.forEach((m, k) => { if (k < scanned) { m.visible = false; return; } const tz = -1.55 - (k - scanned) * 0.2; m.position.z += Math.sign(tz - m.position.z) * Math.min(Math.abs(tz - m.position.z), dt * 0.6); });
  if (S.modal !== 'ctill' && !CT.timer) { for (const m of BELT73) scene.remove(m); BELT73.length = 0; }
}

// ---------- controls rows + per-frame hooks ----------
const _xcr73 = extraCtrlRows;
extraCtrlRows = function (row) { return _xcr73(row) + row('🚚 Delivery lorry', `<button data-c="lorry">${LOR.st === 'away' ? 'CALL' : LOR.st.toUpperCase()}</button>`); };
$('#tabCtrl').addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.c === 'lorry') { closeModal(); S.paused = false; callLorry(); } });
const _um73 = updateMore;
updateMore = dt => {
  _um73(dt); updateCoffee(dt); updateLorry(dt); updateTrain(); updateBelt73(dt);
  for (const r of ROOMS) { if (Math.abs(r.open - r.target) > 0.001) { r.open += clamp(r.target - r.open, -dt * 2.5, dt * 2.5); r.pivot.rotation.y = r.open * 1.6; } }
  HB.visible = !!(X.cmode && CUST.bought.length && S.mode === 'walk' && !X.drone);
};
buildExtension(); buildDetail73(); buildCoffee(); buildLorryPallets(); buildOutside73();
X.ready73 = true;
Object.assign(window.__game, { EX, LOR, callLorry, COF, coffeeUse, TRAIN, ROOMS, showInfo, custTill, world, CT, PRODUCTS, probeFront, dropCarry, takeCarry });

// =====================================================================
// ---------- v7.3 MEGASTORE: west hall, mezzanine (travelator + lift), zones, more tills, car park, petrol, neighbours, map ----------
// =====================================================================
const MG = { x0: -140, x1: -38.3, z0: -62, z1: 5, H: 9.5 };
const MZ = { x0: -140, x1: -38.3, z0: -62, z1: -38, y: 4.6 };
const TRV = { z0: -38, z1: -20, lanes: [{ x0: -55.4, x1: -53.4, dir: 1 }, { x0: -52.6, x1: -50.6, dir: -1 }] };
const MEGA = { zones: [], dest: [], doors: [], balls: [], areas: [], hubs: [], tvT: null, tvTick: 0, cullT: 0, liftBusy: false, liftCar: null, liftY: 0, liftTo: 0, walkers: [], belts: [], ftNear: false, mapT: 0 };
player.lvl = 0; player.y = 0; player.pos.lvl = 0;
const addColL = (cx, cz, w, d, lvl) => colliders.push({ x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, lvl });
function mzone(name, cx, cz, rad, lvl = 0) {
  const z = { name, g: new THREE.Group(), m: new THREE.Group(), list: [], plates: [], strips: [], cx, cz, rad, lvl };
  if (lvl === 1) z.g.position.y = MZ.y;
  scene.add(z.g); MEGA.zones.push(z); return z;
}
function zoneDone(z) {
  z.g.add(mergeGroup(z.m));
  const packs = packTextures(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
  for (let v = 0; v < 4; v++) {
    const items = z.list.filter(b => b[7] === v); if (!items.length) continue;
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ map: packs[v] }), items.length);
    items.forEach(([x, y, zz, w, h, d, c], i) => { mtx.compose(V(x, y, zz), q, V(w, h, d)); m.setMatrixAt(i, mtx); m.setColorAt(i, tmpC.setHex(c)); });
    z.g.add(m);
  }
  if (z.plates.length) { const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.025, 1), M(0xb7bcc2), z.plates.length); z.plates.forEach(([x, y, zz, l], i) => { mtx.compose(V(x, y, zz), qI, V(1, 1, l)); pm.setMatrixAt(i, mtx); }); z.g.add(pm); }
  if (z.strips.length) {
    const sm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.05), new THREE.MeshBasicMaterial({ map: LABT73 }), z.strips.length); const q2 = new THREE.Quaternion();
    z.strips.forEach(([x, y, zz, l, side], i) => { q2.setFromEuler(new THREE.Euler(0, side * Math.PI / 2, 0)); mtx.compose(V(x, y, zz), q2, V(l, 1, 1)); sm.setMatrixAt(i, mtx); }); z.g.add(sm);
  }
}
const pickL = (pos, cats, side, lvl) => { addPickPoint(pos, cats, side); interactables[interactables.length - 1].lvl = lvl; };
const addIL = (o, lvl) => { const it = addI(o); it.lvl = lvl; return it; };
function msign(z, t, sub, bg, x, y, zz, ry, top, w = 2.4) {
  const p = textPanel(w, 0.9, t, { bg, fg: '#fff', sub, px: 0.55 }); p.position.set(x, y, zz); p.rotation.y = ry; z.g.add(p);
  if (!LOW) { const b = p.clone(); b.rotation.y = ry + Math.PI; z.g.add(b); }
  for (const s of [-1, 1]) box(0.012, top - y - 0.45, 0.012, M(0x555555), x + Math.cos(ry) * s * w * 0.4, (top + y + 0.45) / 2, zz - Math.sin(ry) * s * w * 0.4, z.m);
  return p;
}
const dest = (n, x, z, lvl = 0, yaw = 0, grp = 'Zones') => MEGA.dest.push({ n, x, z, lvl, yaw, grp });
const area = (n, x0, z0, x1, z1, col, lvl = 0) => MEGA.areas.push({ n, x0, z0, x1, z1, col, lvl });
// extra own-brand fresh products (counters / flowers) cloned from existing ones so every till & SCO can handle them
function mkProd(baseCat, cat, name, p, c) {
  const base = (BY_CAT[baseCat] || []).find(d => !d.loose) || PRODUCTS[0];
  const d = Object.assign({}, base, { id: 'pm' + PRODUCTS.length, cat, name, p, c: c ?? base.c, lab: null, lc: null, x: {} });
  PRODUCTS.push(d); (BY_CAT[cat] = BY_CAT[cat] || []).push(d); return d;
}
Object.assign(CAT_NAME, { butcher: '🥩 Butcher counter', fish: '🐟 Fish counter', instore: '🥐 In-store bakery', flowers: '💐 Flowers', toys: '🧸 Toys', tech: '📺 Electronics', clothes: '👕 Clothing', home: '🏠 Homeware', garden: '🌱 Garden centre' });
[['meat', 'butcher', 'Butcher’s Choice 28-Day Sirloin Steak 227g', 499, 0xb71c1c], ['meat', 'butcher', 'Butcher’s Choice Pork Sausages 6pk', 249, 0xe57373], ['meat', 'butcher', 'Butcher’s Choice Lamb Chops 400g', 450, 0xc62828], ['meat', 'butcher', 'Butcher’s Choice Free Range Turkey Crown 1.5kg', 1599, 0xffcc80],
 ['meat', 'fish', 'The Fishmonger Scottish Salmon Fillets 240g', 399, 0xff8a65], ['meat', 'fish', 'The Fishmonger Cod Loins 280g', 449, 0xeceff1], ['meat', 'fish', 'The Fishmonger King Prawns 150g', 299, 0xffab91], ['meat', 'fish', 'The Fishmonger Smoked Haddock 300g', 349, 0xffe082],
 ['bakery', 'instore', 'Bake Shop All Butter Croissant', 45, 0xd7a25a], ['bakery', 'instore', 'Bake Shop Sourdough Loaf', 129, 0xc49a6c], ['bakery', 'instore', 'Bake Shop Pain au Chocolat', 55, 0x8d5a2b], ['bakery', 'instore', 'Bake Shop Cinnamon Swirl', 79, 0xb07a3c], ['bakery', 'instore', 'Bake Shop Glazed Ring Doughnut', 49, 0xf48fb1],
 ['house', 'flowers', 'Holly Lane Red Rose Bouquet', 499, 0xd81b60], ['house', 'flowers', 'Holly Lane Mixed Tulips', 299, 0xffb300], ['house', 'flowers', 'Holly Lane Christmas Wreath', 999, 0x1b5e20], ['house', 'flowers', 'Holly Lane Poinsettia', 399, 0xc62828],
 ['xmas', 'toys', 'Playland Remote Control Car', 1499, 0xe53935], ['xmas', 'toys', 'Playland Bouncy Ball 3pk', 299, 0x2196f3], ['xmas', 'toys', 'Playland Building Bricks 500pc', 999, 0xffc107], ['xmas', 'toys', 'Playland Plush Reindeer', 699, 0x8d6e63],
 ['special', 'tech', 'Ambiano 50in 4K Smart TV', 29999, 0x212121], ['special', 'tech', 'Ambiano Wireless Earbuds', 1999, 0xfafafa], ['special', 'tech', 'Ambiano Bluetooth Speaker', 1499, 0x1565c0],
 ['special', 'clothes', 'Avenue Christmas Jumper', 899, 0xc62828], ['special', 'clothes', 'Crane Thermal Socks 3pk', 399, 0x37474f], ['special', 'clothes', 'Avenue Fleece Pyjamas', 999, 0x5c6bc0],
 ['house', 'home', 'Kirkton House Fluffy Cushion', 599, 0xb0bec5], ['house', 'home', 'Kirkton House Throw Blanket', 999, 0x8d6e63], ['house', 'home', 'Crofton Non-Stick Frying Pan', 799, 0x37474f], ['house', 'home', 'Kirkton House Scented Candle', 349, 0xf8bbd0],
 ['house', 'garden', 'Gardenline Potted Christmas Tree', 1999, 0x2e7d32], ['house', 'garden', 'Gardenline Multi-Purpose Compost 50L', 499, 0x5d4037], ['house', 'garden', 'Gardenline Bird Feeder', 599, 0x6d4c41]].forEach(([b, c, n, p, col]) => mkProd(b, c, n, p, col));

function buildMega() {
  const sh = { g: new THREE.Group(), m: new THREE.Group() }; scene.add(sh.g);
  const wallM = world.wallM, WH = MG.H + 0.5, T = 0.3, W = MG.x1 - MG.x0, D = MG.z1 - MG.z0, CX = (MG.x0 + MG.x1) / 2, CZ = (MG.z0 + MG.z1) / 2;
  const terr = (base, cols, rep) => { const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); for (let i = 0; i < 600; i++) { g.fillStyle = pick(cols); g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.strokeStyle = 'rgba(100,95,85,.25)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); return t; };
  const plane = (w, d, mat, x, y, z, grp = scene) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); p.receiveShadow = !LOW; grp.add(p); return p; };
  plane(W, D, new THREE.MeshLambertMaterial({ map: terr('#ece4d6', ['#b8a990', '#d4c7b0', '#9c8f7a', '#f6f0e6'], [W / 2, D / 2]) }), CX, 0.004, CZ);
  const wkT = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#c9ced4'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc20e'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillStyle = 'rgba(255,255,255,.5)'; for (let x = 10; x < w; x += 64) { g.beginPath(); g.moveTo(x, 22); g.lineTo(x + 18, 32); g.lineTo(x, 42); g.fill(); } }); wkT.wrapS = THREE.RepeatWrapping; wkT.repeat.set(W / 6, 1);
  plane(W, 7, new THREE.MeshLambertMaterial({ map: wkT }), CX, 0.008, -10.5);
  const wkT2 = wkT.clone(); wkT2.needsUpdate = true; wkT2.repeat.set(5, 1); const wv = plane(30, 5, new THREE.MeshLambertMaterial({ map: wkT2 }), -61, 0.009, -26); wv.rotation.z = Math.PI / 2;
  const ceil = world.ceil.clone(); ceil.geometry = new THREE.PlaneGeometry(W, D); ceil.position.set(CX, MG.H, CZ); ceil.userData.housing = true; scene.add(ceil);
  const roof = box(W + 0.6, 0.4, D + 0.6, M(0x5a5f66), CX, WH, CZ, scene); roof.userData.housing = true;
  const la = [], lb = [];
  for (let x = MG.x0 + 3; x < MG.x1 - 1; x += LOW ? 9 : 4.5) { for (let z = -35; z < 3; z += 6.5) la.push([x, MG.H - 0.03, z]); for (let z = -59; z < -39; z += 6.5) lb.push([x, MZ.y - 0.4, z]); }
  const all = la.concat(lb);
  const st = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.06, 5.6), B(0xffffff), all.length), ho = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.08, 5.8), M(0xc9ced3), la.length);
  all.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); st.setMatrixAt(i, mtx); if (i < la.length) { mtx.makeTranslation(x, y + 0.02, z); ho.setMatrixAt(i, mtx); } }); ho.userData.housing = true; scene.add(st, ho);
  const wall = (cx, cz, w, d, h = WH, y = h / 2) => { box(w, h, d, wallM, cx, y, cz, scene); addCol(cx, cz, w, d); };
  wall((MG.x0 - 108) / 2, MG.z0 - T / 2, -108 - MG.x0, T); wall((-90 + MG.x1) / 2, MG.z0 - T / 2, MG.x1 + 90, T); box(W + 0.6, WH - 3.2, T, wallM, CX, 3.2 + (WH - 3.2) / 2, MG.z0 - T / 2, scene);
  wall(MG.x0 - T / 2, (MG.z0 - 24) / 2, T, -24 - MG.z0 + 0.3); wall(MG.x0 - T / 2, (-20 + MG.z1 + 0.3) / 2, T, MG.z1 + 0.3 + 20);
  box(T, WH - 3.2, 4, wallM, MG.x0 - T / 2, 3.2 + (WH - 3.2) / 2, -22, scene);
  wall(MG.x1 + 0.15, (MG.z0 + STORE.z0 - 0.3) / 2, T, STORE.z0 - 0.3 - MG.z0);
  box(T, WH - (CEIL + 0.5), STORE.z1 - STORE.z0 + 0.6, wallM, MG.x1 - 0.15, CEIL + 0.5 + (WH - CEIL - 0.5) / 2, (STORE.z0 + STORE.z1) / 2, scene);
  const glassM = world.glassM, GAPS = [[-136, -132], [-66, -62]], fz = MG.z1;
  let gx = MG.x0;
  for (const [a, b] of GAPS.concat([[MG.x1, MG.x1]])) {
    if (a - gx > 0.1) { const gl = box(a - gx, 3.0, 0.05, glassM, (gx + a) / 2, 1.5, fz, scene); gl.castShadow = false; addCol((gx + a) / 2, fz, a - gx, 0.2); for (let x = gx; x <= a; x += 1.6) box(0.08, 3.0, 0.1, M(0x2f3338), x, 1.5, fz, sh.m); }
    gx = b;
  }
  box(W, WH - 3.0, T, wallM, CX, 3.0 + (WH - 3.0) / 2, fz, scene);
  for (const [a, b] of GAPS) {
    const cx = (a + b) / 2, d = { cx, open: 0, L: [], gap: b - a };
    for (const s of [-1, 1]) { const leaf = box(d.gap / 2, 2.6, 0.06, glassM, cx + s * d.gap / 4, 1.3, fz - 0.15, scene); leaf.castShadow = false; d.L.push([leaf, s]); }
    colliders.push({ x0: a, x1: b, z0: fz - 0.3, z1: fz, active: () => d.open < 0.45 });
    const en = textPanel(3.6, 0.55, 'ENTRANCE · EXIT', { bg: '#0b1f5c', px: 0.6 }); en.position.set(cx, 2.95, fz + 0.17); scene.add(en);
    MEGA.doors.push(d);
  }
  const lT = canvasTex(256, 256, (g, w) => drawAldiLogo(g, 0, 0, w));
  for (const x of [-100, -48]) { const lg = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ map: lT })); lg.position.set(x, 6.8, fz + 0.18); scene.add(lg); }
  const ban = textPanel(26, 2.2, 'MEGASTORE', { bg: '#0b1f5c', sub: 'Food hall · Fresh market · Bakery · Butcher & fish · Wine cellar · Toys · TVs · Clothing · Garden centre · Café upstairs', px: 0.62 }, 2048); ban.position.set(-76, 6.8, fz + 0.18); scene.add(ban);
  box(W, 0.12, 5.6, M(0xbfc2c4), CX, 0, fz + 2.9, scene).receiveShadow = !LOW;
  // mezzanine
  const MW = MZ.x1 - MZ.x0, MD = MZ.z1 - MZ.z0, MCX = (MZ.x0 + MZ.x1) / 2, MCZ = (MZ.z0 + MZ.z1) / 2;
  box(MW, 0.36, MD, M(0xdfe3e6), MCX, MZ.y - 0.18, MCZ, scene);
  plane(MW, MD, new THREE.MeshLambertMaterial({ map: terr('#d9d2c4', ['#bfb39c', '#e8e1d3', '#a89c86'], [MW / 2, MD / 2]) }), MCX, MZ.y + 0.003, MCZ);
  const fas = textPanel(MW, 0.5, 'UPSTAIRS  ↑  HOMEWARE  ·  SPECIALBUYS: TVs & BIKES  ·  CAFÉ  ·  TOILETS  ·  TRAVELATOR & LIFT  →', { bg: '#0b1f5c', px: 0.62 }, 4096); fas.position.set(MCX, MZ.y - 0.2, MZ.z1 + 0.01); scene.add(fas);
  for (let x = MZ.x0 + 8; x < MZ.x1 - 2; x += 12) for (const z of [MZ.z1 - 0.4, -50]) { if (Math.abs(x + 48) < 3 || Math.abs(x + 53) < 3) continue; box(0.5, MZ.y - 0.36, 0.5, M(0xb0b6bc), x, (MZ.y - 0.36) / 2, z, sh.m); addColL(x, z, 0.6, 0.6, 0); }
  const RG = [[MZ.x0, -55.6], [-50.4, -47.6], [-44.4, MZ.x1]];
  for (const [a, b] of RG) {
    const gl = box(b - a, 1.05, 0.04, glassM, (a + b) / 2, MZ.y + 0.53, MZ.z1 - 0.05, scene); gl.castShadow = false;
    box(b - a, 0.06, 0.08, M(0x9aa1a8), (a + b) / 2, MZ.y + 1.08, MZ.z1 - 0.05, sh.m);
    addColL((a + b) / 2, MZ.z1 - 0.15, b - a, 0.3, 1);
  }
  // travelators
  const len = Math.hypot(TRV.z1 - TRV.z0, MZ.y), ang = Math.atan2(MZ.y, TRV.z1 - TRV.z0), tcz = (TRV.z0 + TRV.z1) / 2;
  const beltT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#1d2024'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3f46'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 3); }); beltT.wrapS = beltT.wrapT = THREE.RepeatWrapping;
  for (const L of TRV.lanes) {
    const cx = (L.x0 + L.x1) / 2, bw = L.x1 - L.x0;
    const t = beltT.clone(); t.needsUpdate = true; t.repeat.set(1, 30);
    const gm = M(0x2f3338), belt = new THREE.Mesh(new THREE.BoxGeometry(bw, 0.08, len), [gm, gm, new THREE.MeshLambertMaterial({ map: t }), gm, gm, gm]);
    belt.position.set(cx, MZ.y / 2, tcz); belt.rotation.x = ang; scene.add(belt); MEGA.belts.push({ t, dir: L.dir });
    for (const sx of [L.x0 - 0.1, L.x1 + 0.1]) {
      const side = box(0.12, 1.0, len, glassM, sx, MZ.y / 2 + 0.55, tcz, scene); side.rotation.x = ang; side.castShadow = false;
      const rail = box(0.1, 0.08, len, M(0x111111), sx, MZ.y / 2 + 1.07, tcz, sh.g); rail.rotation.x = ang;
    }
    const under = box(bw + 0.3, 0.6, len, M(0xb0b6bc), cx, MZ.y / 2 - 0.36, tcz, sh.g); under.rotation.x = ang;
    const sg = textPanel(1.9, 0.42, L.dir > 0 ? '⬆ UP · Homeware · Café' : '⬇ DOWN · Tills · Exit', { bg: L.dir > 0 ? '#1aa34a' : '#c8102e', px: 0.55 }, 256);
    if (L.dir > 0) sg.position.set(cx, 2.4, TRV.z1 + 0.5); else { sg.position.set(cx, MZ.y + 2.3, TRV.z0 - 0.4); sg.rotation.y = Math.PI; }
    scene.add(sg);
  }
  for (const x of [-55.65, -53.0, -50.35]) colliders.push({ x0: x - 0.2, x1: x + 0.2, z0: TRV.z0, z1: TRV.z1 - 0.4 });
  addColL(-53, -33.5, 5.4, 9, 0);
  // lift
  const lx = -46, lz0 = -38, lz1 = -35;
  const shaft = box(3, MG.H, 3, new THREE.MeshLambertMaterial({ color: 0xa9d6ea, transparent: true, opacity: 0.25, depthWrite: false }), lx, MG.H / 2, (lz0 + lz1) / 2, scene); shaft.castShadow = false;
  for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) box(0.12, MG.H, 0.12, M(0x3a3f45), lx + dx, MG.H / 2, (lz0 + lz1) / 2 + dz, sh.m);
  const car = new THREE.Group(); box(2.6, 0.12, 2.6, M(0x9aa1a8), 0, 0.06, 0, car); box(2.6, 0.1, 2.6, M(0x9aa1a8), 0, 2.4, 0, car); box(0.06, 2.3, 2.6, M(0xcfd6dc), -1.27, 1.2, 0, car); box(0.06, 2.3, 2.6, M(0xcfd6dc), 1.27, 1.2, 0, car);
  car.position.set(lx, 0, (lz0 + lz1) / 2); scene.add(car); MEGA.liftCar = car;
  addCol(lx, (lz0 + lz1) / 2, 3.1, 3.1);
  const lsg = textPanel(1.6, 0.45, '🛗 LIFT · all floors', { bg: '#0b1f5c', px: 0.55 }, 256); lsg.position.set(lx, 3.0, lz1 + 0.03); scene.add(lsg);
  const lsg2 = lsg.clone(); lsg2.position.set(lx, MZ.y + 2.7, lz0 - 0.03); lsg2.rotation.y = Math.PI; scene.add(lsg2);
  const useLift = (up) => {
    if (MEGA.liftBusy) return; MEGA.liftBusy = true; ac(); tone(880, 0.12, 'sine', 0.06); tone(660, 0.18, 'sine', 0.06, 0.15);
    say(up ? '🛗 Doors closing… going up to Homeware, Specialbuys & the Café' : '🛗 Doors closing… going down to the ground floor');
    MEGA.liftY = up ? 0 : MZ.y; MEGA.liftTo = up ? MZ.y : 0;
    player.pos.set(lx, 0, (lz0 + lz1) / 2); player.lvl = 3; player.pos.lvl = 3;
    setTimeout(() => { player.lvl = up ? 1 : 0; player.pos.lvl = player.lvl; player.pos.set(lx, 0, up ? lz0 - 1.1 : lz1 + 1.1); player.yaw = up ? 0 : Math.PI; MEGA.liftBusy = false; tone(1046, 0.25, 'sine', 0.07); say(up ? '🛗 Ding! First floor – Homeware · Specialbuys · Café · Toilets' : '🛗 Ding! Ground floor – food hall, tills & exit'); }, 2600);
  };
  MEGA.useLift = useLift;
  addIL({ pos: V(lx, 1, lz1 + 0.8), r: 1.7, prio: 1, label: () => MEGA.liftBusy ? null : '🛗 Take the lift UP – Homeware · Café · Specialbuys', use: () => useLift(true) }, 0);
  addIL({ pos: V(lx, 1, lz0 - 0.8), r: 1.7, prio: 1, label: () => MEGA.liftBusy ? null : '🛗 Take the lift DOWN – tills & exit', use: () => useLift(false) }, 1);
  const a1 = textPanel(4.4, 0.7, '← MEGASTORE: AISLES 30–49', { bg: '#0b1f5c', sub: 'Food hall · Fresh market · Bakery · Butcher · Wine cellar · Toys · TVs · Café upstairs', px: 0.55 }); a1.position.set(STORE.x0 + 0.03, 3.6, -4.2); a1.rotation.y = Math.PI / 2; scene.add(a1);
  const a2 = textPanel(3.4, 0.6, 'MAIN STORE · AISLES 1–29 →', { bg: '#0b1f5c', px: 0.6 }); a2.position.set(STORE.x0 - 0.33, 3.6, -4.2); a2.rotation.y = -Math.PI / 2; scene.add(a2);
  area('MAIN STORE', STORE.x0, SHOP_Z0, STORE.x1, STORE.z1, '#efe9dc'); area('WAREHOUSE', STORE.x0, STORE.z0, STORE.x1, SHOP_Z0, '#d6d0c4'); area('AISLES 24–29', EX.x0, EX.z0, EX.x1, EX.z1, '#e8e0f0');
  dest('Main store tills', -6, -7, 0, Math.PI, 'Hubs'); dest('Main entrance', -8.8, 3.2, 0, 0, 'Hubs'); dest('Middle aisle Specialbuys', 0, -10, 0, 0, 'Hubs'); dest('Aisles 6–10 (left wing)', -25, -6.5, 0, 0, 'Aisles 1–29'); dest('Aisles 11–14 (right wing)', 25, -6.5, 0, 0, 'Aisles 1–29');
  dest('Aisles 15–23 (back of the wings)', -25, -28.2, 0, 0, 'Aisles 1–29'); dest('Warehouse & delivery dock', -4, -34, 0, Math.PI, 'Hubs'); dest('Aisles 24–28 (extension)', 47, -8, 0, 0, 'Aisles 1–29'); dest('Aisle 29 · Wine & beer wall', 50, -32, 0, 0, 'Aisles 1–29');
  dest('Coffee to go machine', -16.4, 6.6, 0, Math.PI, 'Hubs'); dest('Car park', -4.6, 12.4, 0, 0, 'Outside'); dest('Megastore entrance', -64, -6, 0, Math.PI, 'Hubs'); dest('Megastore tills 7–15', -112, -7, 0, Math.PI, 'Hubs'); dest('Self-checkouts 21–32', -83, -7, 0, Math.PI, 'Hubs');
  dest('Travelator (bottom)', -54.4, -18.6, 0, 0, 'Hubs'); dest('First floor landing', -50, -40.5, 1, Math.PI / 2, 'Upstairs');
  const ftT = canvasTex(128, 160, (g, w, h) => { g.fillStyle = '#ffc20e'; g.fillRect(0, 0, w, h); g.fillStyle = '#0b1f5c'; g.font = 'bold 64px Arial'; g.textAlign = 'center'; g.fillText('⚡', w / 2, 70); g.font = 'bold 22px Arial'; g.fillText('FAST', w / 2, 110); g.fillText('TRAVEL', w / 2, 136); });
  const hubs = [[-8.8, 2.6, 0], [3, -6.6, 0], [40, -6.0, 0], [-60, -7.2, 0], [-110, -8.6, 0], [-128, -13.6, 0], [-50, -42.5, 1], [-96, 12.4, 0], [-185, 18, 0], [-152, -6, 0], [-100, -36.8, 0]];
  const ftm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.62, 0.78), new THREE.MeshBasicMaterial({ map: ftT, side: THREE.DoubleSide }), hubs.length);
  hubs.forEach(([x, z, l], i) => {
    const y0 = l ? MZ.y : 0; box(0.08, 2.0, 0.08, M(0x0b1f5c), x, y0 + 1.0, z, sh.m); mtx.makeTranslation(x, y0 + 2.2, z); ftm.setMatrixAt(i, mtx);
    addIL({ pos: V(x, 1, z), r: 1.6, prio: 0.5, label: () => '⚡ Fast travel – open the store map', use: () => openMap(true) }, l); MEGA.hubs.push({ x, z, l });
  });
  scene.add(ftm);
  sh.g.add(mergeGroup(sh.m));
  buildMegaFront(); buildMegaFood(); buildMegaUnder(); buildMegaUp(); buildGardenCentre(); buildMegaOutside();
}

function buildMegaFront() {
  const z = mzone('front', -95, -2, 45);
  const names = ['Priya', 'Gary', 'Megan', 'Tomasz', 'Aisha', 'Dave', 'Chloe', 'Rob', 'Sophie'];
  for (let i = 0; i < 9; i++) {
    const sx = -124 + i * 3, n = 7 + i, sg = { x: sx, n, open: true, mega: true, staff: { name: names[i] } };
    box(0.62, 0.8, 3.3, M(0x2f3338), sx - 0.46, 0.4, -2.65, z.m); box(0.5, 0.03, 3.25, M(0x111111), sx - 0.46, 0.815, -2.65, z.m);
    box(0.95, 0.85, 1.5, M(0x3a3f45), sx + 0.12, 0.425, 0.15, z.m); box(0.62, 0.75, 1.7, M(0xb0b6bc), sx - 0.46, 0.375, -0.15, z.m);
    box(0.3, 0.25, 0.2, M(0x111111), sx + 0.2, 1.0, -0.4, z.m); box(0.04, 2.4, 0.04, M(0x555555), sx + 0.45, 1.2, -1.3, z.m);
    const np = textPanel(0.55, 0.42, String(n), { bg: '#1aa34a', px: 0.8 }, 128); np.position.set(sx + 0.45, 2.6, -1.3); z.g.add(np);
    addColL(sx - 0.075, -1.75, 1.45, 5.35, 0);
    if (!LOW || i % 3 === 0) { const p = buildPerson(); p.position.set(sx + 0.15, 0, 0.55); p.rotation.y = -Math.PI / 2; z.g.add(p); }
    if (!LOW && i % 2 === 0) { const q = buildPerson(); const bb = basketClone(); bb.position.set(0.3, 0.62, 0.1); q.add(bb); q.position.set(sx - 1.05, 0, -5.4); q.rotation.y = Math.PI; z.g.add(q); }
    addIL({ pos: V(sx - 1.05, 1, -2.7), r: 1.6, prio: 2,
      label: () => X.cmode && inv.bag.length && !CT.paid ? `Put your shopping on the belt at Till ${n} 🛒` : !X.cmode ? `Till ${n} – say hi to ${sg.staff.name} 👋` : null,
      use: () => X.cmode && inv.bag.length ? custTill(sg) : say(`${sg.staff.name} (Till ${n}): “${pick(['Busy one today!', 'Mega store, mega queues 😅', 'Have you tried the café upstairs?', 'The travelator is my favourite bit.', 'Shout if you need change!'])}”`) }, 0);
  }
  msign(z, 'TILLS 7–15', 'Card · Cash · Contactless', '#1aa34a', -112, 4.4, -4.6, 0, MG.H, 3.2);
  const scrT = canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.textAlign = 'center'; g.fillText('Welcome!', w / 2, 34); g.fillStyle = '#2ab4ea'; g.fillRect(24, 50, 80, 28); g.fillStyle = '#fff'; g.fillText('START', w / 2, 70); });
  const units = []; for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) units.push([-95 + i * 3.4, r ? -0.6 : -4.2, r]);
  const scm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.32), new THREE.MeshBasicMaterial({ map: scrT }), units.length);
  units.forEach(([x, zz], k) => {
    box(0.6, 1.0, 0.55, M(0xeceff1), x, 0.5, zz, z.m); box(0.1, 0.5, 0.1, M(0x3a3f45), x, 1.25, zz, z.m); box(0.9, 0.78, 0.6, M(0xb0b6bc), x + 0.8, 0.39, zz, z.m); box(0.7, 0.05, 0.5, M(0x1aa34a), x + 0.8, 0.8, zz, z.m);
    mtx.compose(V(x, 1.45, zz + 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.3, 0, 0)), V(1, 1, 1)); scm.setMatrixAt(k, mtx);
    addColL(x + 0.4, zz, 1.7, 0.7, 0); const n = 21 + k;
    addIL({ pos: V(x, 1, zz + 0.9), r: 1.2, prio: 1.5, label: () => X.cmode ? (inv.bag.length ? `Scan your shopping at self-checkout ${n} 📟` : null) : `Self-checkout ${n} – help a customer 🙋`,
      use: () => { if (X.cmode) { if (!stations.length) return; openSCO(stations[k % stations.length]); $('#scoTitle').textContent = `Self Checkout ${n}`; } else { sfx.coin(); say(pick(['🙋 “Unexpected item?” Sorted ✔', '🔞 Age check approved ✔', '🧾 Customer helped – receipt printed ✔'])); } } }, 0);
  });
  z.g.add(scm);
  box(0.9, 1.1, 0.6, M(0x0b1f5c), -76, 0.55, -2.4, z.m); addColL(-76, -2.4, 1, 0.7, 0); if (!LOW) { const att = buildPerson(); att.position.set(-76, 0, -1.6); att.rotation.y = Math.PI; z.g.add(att); }
  msign(z, 'SELF CHECKOUT 21–32', 'Scan · Bag · Pay', '#2ab4ea', -86.5, 4.4, -6.0, 0, MG.H, 3.4);
  const fx0 = -58, fz0 = -5.5;
  for (let s = 0; s < 3; s++) box(8, 0.35, 0.8, M(0x6d4c41), fx0 + 4, 0.18 + s * 0.35, fz0 + 1.6 - s * 0.8, z.m);
  addColL(fx0 + 4, fz0 + 0.8, 8.2, 2.6, 0);
  const bk = [], fl = []; for (let s = 0; s < 3; s++) for (let x = fx0 + 0.4; x < fx0 + 7.8; x += LOW ? 1.0 : 0.5) { bk.push([x, 0.36 + s * 0.35 + 0.15, fz0 + 1.6 - s * 0.8]); fl.push([x, 0.36 + s * 0.35 + 0.52, fz0 + 1.6 - s * 0.8, pick([0xd81b60, 0xffb300, 0xffffff, 0xc62828, 0x8e24aa, 0xff7043])]); }
  const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.12, 0.3, 8), M(0x37474f), bk.length); bk.forEach(([x, y, zz], i) => { mtx.makeTranslation(x, y, zz); bm.setMatrixAt(i, mtx); }); z.g.add(bm);
  const fm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, LOW ? 5 : 8, LOW ? 4 : 6), new THREE.MeshLambertMaterial(), fl.length); fl.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); fm.setMatrixAt(i, mtx); fm.setColorAt(i, tmpC.setHex(c)); }); z.g.add(fm);
  for (let x = fx0 + 1; x < fx0 + 8; x += LOW ? 6 : 2.4) pickL(V(x, 1, fz0 - 0.6), ['flowers'], -1, 0);
  msign(z, 'FLOWERS & PLANTS', 'Bouquets · Wreaths · Poinsettias', '#d81b60', fx0 + 4, 4.0, fz0 + 0.8, 0, MG.H);
  area('TILLS 7–15', -126, -5, -98, 1.5, '#cfe8d4'); area('SELF CHECKOUT', -97, -5, -72, 1.5, '#cdeaf7'); area('FLOWERS', fx0, fz0 - 0.2, fx0 + 8, fz0 + 2.2, '#f8c8dc');
  dest('Flowers & plants', fx0 + 4, fz0 - 1.8, 0, 0, 'Zones');
  zoneDone(z);
}

function buildMegaFood() {
  const mk = mzone('market', -128, -25, 16);
  const tileT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#e3ddd2'; g.fillRect(0, 0, w, h); g.strokeStyle = '#b9b0a0'; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }); tileT.wrapS = tileT.wrapT = THREE.RepeatWrapping; tileT.repeat.set(10, 10);
  { const p = new THREE.Mesh(new THREE.PlaneGeometry(21, 22), new THREE.MeshLambertMaterial({ map: tileT })); p.rotation.x = -Math.PI / 2; p.position.set(-128.5, 0.006, -25); mk.g.add(p); }
  const fruit = [];
  for (const sx of [-135, -128.5, -122]) for (const sz of [-32, -25, -18]) {
    box(3.6, 0.8, 1.8, M(0x8d6e63), sx, 0.4, sz, mk.m); box(3.7, 0.08, 1.9, M(0x5d4037), sx, 0.82, sz, mk.m); box(0.06, 1.6, 0.06, M(0x5d4037), sx - 1.8, 1.6, sz, mk.m); box(0.06, 1.6, 0.06, M(0x5d4037), sx + 1.8, 1.6, sz, mk.m);
    box(3.8, 0.06, 2.2, M(pick([0x2e7d32, 0xc62828, 0x1565c0])), sx, 2.4, sz, mk.m);
    addColL(sx, sz, 3.8, 2.0, 0);
    const cols = pick([[0xe53935, 0xc62828], [0xfdd835, 0xf9a825], [0x43a047, 0x7cb342], [0xff7043, 0xffa726], [0x8e24aa, 0x6a1b9a], [0xffee58, 0x9ccc65]]);
    for (let k = 0; k < (LOW ? 14 : 60); k++) fruit.push([sx + rand(-1.6, 1.6), 0.95 + rand(0, 0.12), sz + rand(-0.75, 0.75), pick(cols)]);
    pickL(V(sx, 1, sz + 1.5), ['fruit', 'loose'], 1, 0); if (!LOW) pickL(V(sx, 1, sz - 1.5), ['fruit', 'loose'], -1, 0);
  }
  const fm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.09, LOW ? 5 : 7, LOW ? 4 : 5), new THREE.MeshLambertMaterial(), fruit.length);
  fruit.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); fm.setMatrixAt(i, mtx); fm.setColorAt(i, tmpC.setHex(c)); }); mk.g.add(fm);
  msign(mk, 'FRESH MARKET', 'Fruit · Veg · Salad · Loose & local', '#2e7d32', -128.5, 4.6, -13.6, 0, MG.H, 3.4);
  area('FRESH MARKET', -138, -35, -119, -15, '#d4ecc4'); dest('Fresh market', -128.5, -12.5, 0, 0, 'Zones');
  zoneDone(mk);
  // bakery + butcher & fish
  const bk = mzone('bakery', -110, -27, 12);
  box(11, 2.6, 0.4, M(0xfafafa), -110, 1.3, -36.6, bk.m);
  for (let k = 0; k < 4; k++) box(10.4, 0.04, 0.5, M(0xb0b6bc), -110, 0.5 + k * 0.5, -36.2, bk.m);
  const loaves = []; for (let k = 0; k < 4; k++) for (let x = -115; x < -105; x += LOW ? 0.7 : 0.32) loaves.push([x, 0.6 + k * 0.5, -36.15, pick([0xc49a6c, 0xd7a25a, 0x8d5a2b, 0xe8c48c])]);
  box(10, 1.0, 1.0, M(0xeceff1), -110, 0.5, -33.6, bk.m); bk.g.add(box(10, 0.4, 0.9, clearMat(0xcfefff, 0.3), -110, 1.2, -33.6));
  for (let x = -114.6; x < -105.4; x += LOW ? 0.8 : 0.35) loaves.push([x, 1.06, -33.6 + rand(-0.3, 0.3), pick([0xd7a25a, 0xf48fb1, 0x8d5a2b, 0xb07a3c])]);
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.26, 0.12, 0.18), new THREE.MeshLambertMaterial(), loaves.length); loaves.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); lm.setMatrixAt(i, mtx); lm.setColorAt(i, tmpC.setHex(c)); }); bk.g.add(lm);
  box(2.2, 1.9, 1.0, M(0x546e7a), -103.4, 0.95, -35.8, bk.m); const ov = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.6), B(0xff9800)); ov.position.set(-103.4, 1.1, -35.29); bk.g.add(ov);
  addColL(-109.5, -35.2, 13, 3.4, 0);
  for (let x = -114; x <= -106; x += LOW ? 8 : 2.6) pickL(V(x, 1, -32.4), ['instore'], 1, 0);
  if (!LOW) { const bkr = buildPerson(); bkr.position.set(-108, 0, -34.9); bk.g.add(bkr); }
  msign(bk, 'IN-STORE BAKERY', 'Baked fresh all day 🥐', '#b07a3c', -110, 3.6, -30.4, 0, MG.H, 3.0);
  box(12, 2.6, 0.3, M(0xffffff), -110, 1.3, -23.2, bk.m);
  const tilesT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#90a4ae'; g.lineWidth = 2; for (let i = 0; i <= w; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); } }); tilesT.wrapS = tilesT.wrapT = THREE.RepeatWrapping; tilesT.repeat.set(24, 5);
  const tw = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.6), new THREE.MeshLambertMaterial({ map: tilesT })); tw.position.set(-110, 1.3, -23.04); bk.g.add(tw);
  box(12, 0.95, 1.0, M(0x37474f), -110, 0.475, -20.2, bk.m); box(5.8, 0.06, 0.9, M(0xffffff), -113, 0.98, -20.2, bk.m); box(5.8, 0.06, 0.9, M(0xe0f7fa), -107, 0.98, -20.2, bk.m);
  bk.g.add(box(12, 0.45, 0.06, clearMat(0xcfefff, 0.35), -110, 1.25, -19.75));
  const meat = []; for (let x = -115.6; x < -110.4; x += LOW ? 0.6 : 0.28) meat.push([x, 1.04, -20.2 + rand(-0.3, 0.3), pick([0xb71c1c, 0xc62828, 0xe57373, 0x8d1c1c])]);
  for (let x = -109.6; x < -104.4; x += LOW ? 0.6 : 0.28) meat.push([x, 1.03, -20.2 + rand(-0.3, 0.3), pick([0xb0bec5, 0xff8a65, 0xeceff1, 0xffab91])]);
  const mm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.05, 0.14), new THREE.MeshLambertMaterial(), meat.length); meat.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); mm.setMatrixAt(i, mtx); mm.setColorAt(i, tmpC.setHex(c)); }); bk.g.add(mm);
  addColL(-110, -21.6, 12.4, 3.6, 0);
  for (let x = -115; x <= -111; x += LOW ? 4 : 2) pickL(V(x, 1, -18.8), ['butcher'], 1, 0);
  for (let x = -109; x <= -105; x += LOW ? 4 : 2) pickL(V(x, 1, -18.8), ['fish'], 1, 0);
  for (const x of [-113, -107]) if (!LOW || x < -110) { const p = buildPerson(); p.position.set(x, 0, -21.5); bk.g.add(p); }
  msign(bk, 'BUTCHER & FISHMONGER', 'Cut to order · Fresh fish daily', '#8d1c1c', -110, 3.6, -19.0, 0, MG.H, 3.4);
  area('BAKERY', -116, -37, -102, -30, '#f3dfc1'); area('BUTCHER & FISH', -116, -23.5, -104, -19, '#f6c9c9');
  dest('In-store bakery', -110, -31.2, 0, 0, 'Zones'); dest('Butcher & fishmonger', -110, -17.6, 0, 0, 'Zones');
  zoneDone(bk);
  // food hall aisles 30–39
  const fh = mzone('foodhall', -82, -25, 20);
  const G = [['TINS & JARS', 'Beans · Soup · Veg', ['cupboard']], ['PASTA & RICE', 'Noodles · Sauces', ['cupboard', 'world']], ['BREAKFAST', 'Cereal · Spreads', ['cupboard', 'bakery']], ['CRISPS & NUTS', 'Big bags · Party', ['snacks']],
    ['SWEETS & CHOC', 'Selection boxes', ['snacks', 'xmas']], ['SOFT DRINKS', 'Fizzy · Juice · Water', ['drinks']], ['HOUSEHOLD', 'Cleaning · Laundry', ['house']], ['FREE FROM', 'Gluten free · Vegan', ['cupboard', 'health']],
    ['DAIRY & EGGS', 'Milk · Cheese · Yoghurt', ['dairy']], ['FROZEN', 'Ice cream · Party food', ['frozen']]];
  const pals = [[0xd32f2f, 0xef6c00, 0x2e7d32, 0xfbc02d], [0xfbc02d, 0xd32f2f, 0x8d6e63, 0x2e7d32], [0xffc107, 0x1565c0, 0xd84315, 0xffffff], [0xe53935, 0x1e88e5, 0xfdd835, 0x43a047], [0x6a1b9a, 0x4e342e, 0xc62828, 0xffc20e], [0xd32f2f, 0x1565c0, 0x43a047, 0xff7043], [0x29b6f6, 0x7e57c2, 0xffffff, 0x00897b], [0x8bc34a, 0xffffff, 0x4db6ac, 0xffb74d], [0xffffff, 0x2ab4ea, 0xffe082, 0x43a047], [0x1e88e5, 0xe53935, 0xfdd835, 0xffffff]];
  const lv = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54], Z0 = -34, Z1 = -16, LEN = Z1 - Z0, ZC = (Z0 + Z1) / 2;
  G.forEach(([h, sub, cats], i) => {
    const x = -98 + i * 3.5, n = 30 + i;
    box(0.5, 1.95, LEN, M(0x7a8087), x, 0.975, ZC, fh.m); addColL(x, ZC, 0.95, LEN + 0.1, 0);
    for (const side of [-1, 1]) {
      if (LOW && side < 0 && i % 2) continue;
      stockRun(fh.list, x, Z0, Z1, side, lv, { pal: pals[i] });
      for (const y of lv) { fh.plates.push([x + side * 0.46, y, ZC, LEN]); fh.strips.push([x + side * 0.675, y - 0.01, ZC, LEN, side]); }
      if (!LOW || side > 0) for (let q = Z0 + 1.2; q < Z1 - 0.5; q += LOW ? 6 : 3) pickL(V(x + side * 0.72, 1, q), cats, side, 0);
    }
    const end = textPanel(0.95, 0.4, h, { bg: '#2f3338' }, 256); end.position.set(x, 2.2, Z1 + 0.01); fh.g.add(end);
    if (!LOW) { const e2 = end.clone(); e2.position.z = Z0 - 0.01; e2.rotation.y = Math.PI; fh.g.add(e2); }
    msign(fh, `${n}  ${h}`, sub, '#0b1f5c', x + 1.75, 5.2, -15.0, 0, MG.H, 1.9);
    dest(`Aisle ${n} · ${h}`, x + 1.75, -14.6, 0, 0, 'Aisles 30–49');
  });
  msign(fh, 'FOOD HALL', 'Aisles 30–39 · Everyday low prices', '#0b1f5c', -82, 6.4, -25, Math.PI / 2, MG.H, 5);
  area('FOOD HALL 30–39', -99, -34.5, -64, -15.5, '#e2e6f3');
  for (const [x, zz] of [[-61.5, -32], [-61.5, -27], [-61.5, -22]]) { box(1.4, 0.14, 1.2, M(0xa1887f), x, 0.07, zz, fh.m); for (let k = 0; k < (LOW ? 4 : 12); k++) fh.list.push([x + rand(-0.5, 0.5), 0.3 + Math.floor(k / 4) * 0.34, zz + rand(-0.4, 0.4), 0.4, 0.32, 0.4, pick([0x2ab4ea, 0xffc20e, 0xe53935, 0xffffff]), randi(0, 3)]); addColL(x, zz, 1.5, 1.3, 0); pickL(V(x + 1.0, 1, zz), ['special'], 1, 0); }
  for (let k = 0; k < (LOW ? 2 : 6); k++) { const p = buildPerson(); p.userData.ph = Math.random() * 100; if (k % 2) { const bb = basketClone(); bb.position.set(0.3, 0.62, 0.1); p.add(bb); } p.position.set(rand(-130, -45), 0, rand(-12, -9)); scene.add(p); MEGA.walkers.push({ m: p, tx: rand(-130, -45), sp: rand(0.8, 1.3) }); }
  zoneDone(fh);
}

function buildMegaUnder() {
  const top = MZ.y - 0.36;
  const wc = mzone('cellar', -128, -50, 14);
  const brick = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#6d3b2a'; g.fillRect(0, 0, w, h); g.fillStyle = '#8a4b35'; for (let y = 0; y < h; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < w; x += 32) g.fillRect(x + 1, y + 1, 30, 14); }); brick.wrapS = brick.wrapT = THREE.RepeatWrapping; brick.repeat.set(6, 2);
  const woodT = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#6d4c41'; g.fillRect(0, 0, w, h); g.fillStyle = '#5d4037'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 2); }); woodT.wrapS = woodT.wrapT = THREE.RepeatWrapping; woodT.repeat.set(10, 10);
  { const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 22), new THREE.MeshLambertMaterial({ map: woodT })); p.rotation.x = -Math.PI / 2; p.position.set(-129, 0.006, -50); wc.g.add(p); }
  const bw = new THREE.Mesh(new THREE.PlaneGeometry(20, top), new THREE.MeshLambertMaterial({ map: brick })); bw.position.set(-129, top / 2, MZ.z0 + 0.02); wc.g.add(bw);
  { const pw = new THREE.Mesh(new THREE.PlaneGeometry(18, top), new THREE.MeshLambertMaterial({ map: brick, side: THREE.DoubleSide })); pw.position.set(-118.6, top / 2, -53); pw.rotation.y = Math.PI / 2; wc.g.add(pw); addColL(-118.6, -53, 0.3, 18, 0); }
  const bottles = [];
  for (const rx of [-137.6, -134, -130.4, -126.8, -123.2]) {
    const one = rx < -137; box(one ? 0.5 : 0.8, 2.3, 16, M(0x4e342e), rx, 1.15, -52, wc.m); addColL(rx, -52, one ? 0.6 : 0.95, 16.1, 0);
    for (const side of one ? [1] : [-1, 1]) for (const y of LOW ? [0.4, 1.2, 1.9] : [0.25, 0.6, 0.95, 1.3, 1.65, 2.0]) for (let q = -59.6; q < -44.4; q += LOW ? 0.22 : 0.1) bottles.push([rx + side * (one ? 0.3 : 0.45), y, q, pick([0x1b5e20, 0x4a0d0d, 0x880e4f, 0x33691e, 0xe8f5e9])]);
    for (const side of one ? [1] : [-1, 1]) for (let q = -58; q < -46; q += LOW ? 6 : 3) pickL(V(rx + side * 0.95, 1, q), ['wine'], side, 0);
  }
  const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.037, 0.3, LOW ? 5 : 7), new THREE.MeshLambertMaterial(), bottles.length);
  const qz = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
  bottles.forEach(([x, y, zz, c], i) => { mtx.compose(V(x, y, zz), qz, V(1, 1, 1)); bm.setMatrixAt(i, mtx); bm.setColorAt(i, tmpC.setHex(c)); }); wc.g.add(bm);
  for (const [x, zz] of [[-121, -41.5], [-121, -45]]) { box(0.7, 0.9, 0.7, M(0x5d4037), x, 0.45, zz, wc.m); addColL(x, zz, 0.8, 0.8, 0); }
  msign(wc, '40  WINE CELLAR', 'Fine wine · Fizz · Port · Spirits', '#4a0d0d', -128, 3.15, -40.2, 0, top, 3.2);
  area('WINE CELLAR 40', -138, -61, -119, -39, '#e6c8c0'); dest('Aisle 40 · Wine cellar', -128, -40.6, 0, Math.PI, 'Aisles 30–49');
  zoneDone(wc);
  const ty = mzone('toys', -107, -50, 12);
  const lvT = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54];
  [[-115, 41, 'TOYS & GAMES', 'Bricks · Board games · Plush'], [-111, 42, 'RC & OUTDOOR', 'Remote control cars · Balls']].forEach(([x, n, h, sub]) => {
    box(0.5, 1.95, 16, M(0x7a8087), x, 0.975, -52, ty.m); addColL(x, -52, 0.95, 16.1, 0);
    for (const side of [-1, 1]) { stockRun(ty.list, x, -60, -44, side, lvT, { pal: [0xe53935, 0xffc107, 0x1e88e5, 0x43a047, 0x8e24aa, 0xff7043] }); for (let q = -58; q < -45; q += LOW ? 6 : 3) pickL(V(x + side * 0.72, 1, q), ['toys', 'xmas'], side, 0); }
    msign(ty, `${n}  ${h}`, sub, '#e53935', x + 1.75, 3.15, -42.6, 0, top, 1.9); dest(`Aisle ${n} · ${h}`, x + 1.75, -41.6, 0, Math.PI, 'Aisles 30–49');
  });
  const mat = new THREE.Mesh(new THREE.PlaneGeometry(6, 8), new THREE.MeshLambertMaterial({ map: canvasTex(64, 64, (g) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = ['#e53935', '#ffc107', '#1e88e5', '#43a047'][(x + y) % 4]; g.fillRect(x * 16, y * 16, 16, 16); } }) }));
  mat.rotation.x = -Math.PI / 2; mat.position.set(-104, 0.01, -52); ty.g.add(mat);
  const nb = LOW ? 3 : 8, balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, LOW ? 8 : 12, LOW ? 6 : 8), new THREE.MeshLambertMaterial(), nb);
  for (let i = 0; i < nb; i++) { MEGA.balls.push({ x: -104 + rand(-2.4, 2.4), z: -52 + rand(-3.4, 3.4), y: rand(0.3, 1.5), vy: rand(-1, 2), vx: rand(-0.6, 0.6), vz: rand(-0.6, 0.6) }); balls.setColorAt(i, tmpC.setHex(pick([0xe53935, 0xffc107, 0x1e88e5, 0x43a047, 0xff4081]))); }
  ty.g.add(balls); MEGA.ballMesh = balls;
  addIL({ pos: V(-104, 1, -47.6), r: 2.2, label: () => '⚽ Bounce the balls on the play mat', use: () => { for (const b of MEGA.balls) { b.vy = rand(3, 5.5); b.vx = rand(-1.5, 1.5); b.vz = rand(-1.5, 1.5); } tone(300, 0.1, 'sine', 0.06); tone(420, 0.1, 'sine', 0.06, 0.12); say('⚽ Boing boing! Toys aisle play mat'); } }, 0);
  area('TOYS 41–42', -117, -61, -100, -39, '#fde2b8');
  zoneDone(ty);
  const el = mzone('tech', -89, -50, 12);
  MEGA.tvT = canvasTex(256, 144, () => {}); drawTV(0);
  const tvM = new THREE.MeshBasicMaterial({ map: MEGA.tvT }), tvs = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < (LOW ? 4 : 7); c++) tvs.push([-97.2 + c * (LOW ? 3.6 : 2.15), 0.9 + r * 1.05, MZ.z0 + 0.32]);
  box(16, top, 0.3, M(0x263238), -89, top / 2, MZ.z0 + 0.12, el.m);
  const tvm = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.9, 0.92), tvM, tvs.length); tvs.forEach(([x, y, zz], i) => { mtx.makeTranslation(x, y, zz + 0.04); tvm.setMatrixAt(i, mtx); box(2.0, 1.0, 0.06, M(0x111111), x, y, zz, el.m); }); el.g.add(tvm);
  for (const [x, zz] of [[-94, -52], [-88, -52], [-94, -46], [-88, -46]]) {
    box(3.2, 0.8, 1.2, M(0xeceff1), x, 0.4, zz, el.m); addColL(x, zz, 3.3, 1.3, 0);
    for (let k = 0; k < (LOW ? 3 : 8); k++) el.list.push([x + rand(-1.3, 1.3), 0.9, zz + rand(-0.4, 0.4), rand(0.15, 0.4), rand(0.08, 0.2), rand(0.15, 0.3), pick([0x212121, 0xfafafa, 0x1565c0, 0x90a4ae]), randi(0, 3)]);
    pickL(V(x, 1, zz + 1.1), ['tech', 'special'], 1, 0);
  }
  msign(el, '43  TVs & TECH', '4K TVs · Speakers · Gadgets', '#263238', -89, 3.15, -40.4, 0, top, 2.6); dest('Aisle 43 · TVs & tech', -89, -41.2, 0, Math.PI, 'Aisles 30–49');
  area('TVs & TECH 43', -98, -61, -80, -39, '#cfd8dc');
  zoneDone(el);
  const cl = mzone('clothes', -68, -50, 14), clothes = [];
  for (const [x0, zz] of [[-78, -58], [-78, -53], [-78, -48], [-70, -58], [-70, -53], [-70, -48]]) {
    const rl = cyl(0.03, 0.03, 6, M(0x9aa1a8), 8, cl.m); rl.rotation.z = Math.PI / 2; rl.position.set(x0 + 3, 1.5, zz);
    for (const dx of [0, 6]) box(0.05, 1.5, 0.05, M(0x9aa1a8), x0 + dx, 0.75, zz, cl.m);
    for (let x = x0 + 0.2; x < x0 + 5.8; x += LOW ? 0.45 : 0.16) clothes.push([x, 1.08, zz, pick([0xc62828, 0x1565c0, 0x2e7d32, 0x212121, 0xeceff1, 0x6a1b9a, 0x8d6e63])]);
    addColL(x0 + 3, zz, 6.1, 0.7, 0); pickL(V(x0 + 3, 1, zz + 1.0), ['clothes'], 1, 0);
  }
  const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.8, 0.5), new THREE.MeshLambertMaterial(), clothes.length); clothes.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); cm.setMatrixAt(i, mtx); cm.setColorAt(i, tmpC.setHex(c)); }); cl.g.add(cm);
  box(4, 1.0, 1.0, M(0x0b1f5c), -48, 0.5, -44, cl.m); addColL(-48, -44, 4.1, 1.1, 0); if (!LOW) { const cs = buildPerson(); cs.position.set(-48, 0, -45); cl.g.add(cs); }
  addIL({ pos: V(-48, 1, -42.8), r: 1.6, label: () => '💁 Customer services – ask a question', use: () => say(pick(['💁 “The café is upstairs – take the travelator or the lift!”', '💁 “Click & Collect parcels are ready at this desk 📦”', '💁 “Toilets and baby change are upstairs at the far end.”', '💁 “Lost something? We’ll put a call out for you.”'])) }, 0);
  msign(cl, '44  CLOTHING', 'Jumpers · PJs · Socks · Coats', '#6a1b9a', -70, 3.15, -40.4, 0, top, 2.6); dest('Aisle 44 · Clothing', -70, -41.2, 0, Math.PI, 'Aisles 30–49'); dest('Customer services', -48, -41.8, 0, Math.PI, 'Hubs');
  area('CLOTHING 44', -79, -61, -59, -39, '#e1cdee'); area('CUSTOMER SERVICES', -51, -46, -44, -42, '#c5cae9');
  zoneDone(cl);
}
function drawTV(t) {
  const c = MEGA.tvT.userData.canvas, g = MEGA.tvT.userData.g, w = c.width, h = c.height;
  const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, `hsl(${(t * 20) % 360},70%,55%)`); sky.addColorStop(1, '#0b1f5c'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
  g.fillStyle = '#ffeb3b'; g.beginPath(); g.arc(40 + (t * 18) % (w - 40), 40, 16, 0, 7); g.fill();
  g.fillStyle = '#2e7d32'; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, h - 30 - Math.sin(x / 30 + t) * 14); g.lineTo(w, h); g.fill();
  g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.fillText('4K ULTRA HD', 8, h - 8); MEGA.tvT.needsUpdate = true;
}

function buildMegaUp() {
  const up = mzone('upstairs', -90, -50, 52, 1), lv = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54], top = MG.H - MZ.y;
  [[-134, 45, 'COOKWARE', 'Pans · Knives · Utensils'], [-129, 46, 'BEDDING', 'Duvets · Throws · Cushions'], [-124, 47, 'HOME DECOR', 'Candles · Frames · Lights'], [-119, 48, 'STORAGE', 'Boxes · Baskets · Hooks']].forEach(([x, n, h, sub]) => {
    box(0.5, 1.95, 16, M(0x7a8087), x, 0.975, -52, up.m); addColL(x, -52, 0.95, 16.1, 1);
    for (const side of [-1, 1]) {
      if (LOW && side < 0) continue;
      stockRun(up.list, x, -60, -44, side, lv, { pal: [0xb0bec5, 0x8d6e63, 0xf8bbd0, 0x90caf9, 0xfff59d, 0x37474f] });
      for (const y of lv) { up.plates.push([x + side * 0.46, y, -52, 16]); up.strips.push([x + side * 0.675, y - 0.01, -52, 16, side]); }
      for (let q = -58; q < -45; q += LOW ? 6 : 3) pickL(V(x + side * 0.72, 1, q), ['home'], side, 1);
    }
    msign(up, `${n}  ${h}`, sub, '#00897b', x + 1.75, 3.2, -42.4, 0, top, 1.9); dest(`Aisle ${n} · ${h}`, x + 1.75, -41.0, 1, Math.PI, 'Upstairs');
  });
  for (let k = 0; k < (LOW ? 3 : 8); k++) {
    const b = new THREE.Group(), col = pick([0xe53935, 0x1e88e5, 0x212121, 0x43a047, 0xffc107]);
    for (const dz of [-0.5, 0.5]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 6, LOW ? 10 : 16), M(0x111111)); w.rotation.y = Math.PI / 2; w.position.set(0, 0.36, dz); b.add(w); }
    box(0.05, 0.05, 1.0, M(col), 0, 0.62, 0, b); box(0.05, 0.4, 0.05, M(col), 0, 0.5, -0.15, b); box(0.05, 0.4, 0.05, M(col), 0, 0.7, 0.45, b); box(0.5, 0.04, 0.04, M(0x333333), 0, 0.92, 0.45, b); box(0.12, 0.05, 0.22, M(0x111111), 0, 0.74, -0.2, b);
    b.position.set(-109 + (k % 4) * 1.4, 0, k < 4 ? -56 : -53); up.m.add(b);
  }
  addColL(-106.9, -54.5, 6, 4.2, 1); pickL(V(-106.9, 1, -51.6), ['special'], 1, 1);
  box(16, 2.6, 0.3, M(0x263238), -100, 1.3, MZ.z0 + 0.15, up.m);
  const tvm = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 1.2), new THREE.MeshBasicMaterial({ map: MEGA.tvT }), LOW ? 3 : 6); for (let i = 0; i < (LOW ? 3 : 6); i++) { mtx.makeTranslation(-106 + i * 2.4, 1.4, MZ.z0 + 0.32); tvm.setMatrixAt(i, mtx); } up.g.add(tvm);
  for (const [x, zz] of [[-98, -54], [-94, -54], [-98, -48], [-94, -48]]) { box(3, 0.75, 1.4, M(0x2ab4ea), x, 0.375, zz, up.m); for (let k = 0; k < (LOW ? 3 : 9); k++) up.list.push([x + rand(-1.2, 1.2), 0.75 + 0.16, zz + rand(-0.5, 0.5), rand(0.3, 0.6), rand(0.2, 0.4), rand(0.3, 0.5), pick([0xffffff, 0xffc20e, 0xe53935, 0x0b1f5c]), randi(0, 3)]); addColL(x, zz, 3.1, 1.5, 1); pickL(V(x, 1, zz + 1.2), ['special', 'tech'], 1, 1); }
  msign(up, '49  SPECIALBUYS', 'TVs · Bikes · Gadgets · When it’s gone, it’s gone!', '#2ab4ea', -101, 3.2, -42.4, 0, top, 3.2); dest('Aisle 49 · Specialbuys TVs & bikes', -101, -41.0, 1, Math.PI, 'Upstairs');
  box(8, 1.05, 1.0, M(0x6d4c41), -80, 0.53, -58.5, up.m); box(8, 0.06, 1.1, M(0xd7ccc8), -80, 1.08, -58.5, up.m); box(1.0, 0.7, 0.6, M(0x212121), -82.5, 1.45, -58.6, up.m); box(8, 2.6, 0.2, M(0x4e342e), -80, 1.3, MZ.z0 + 0.12, up.m);
  addColL(-80, -58.8, 8.2, 1.6, 1);
  const menu = textPanel(4.6, 1.3, 'MEGA CAFÉ', { bg: '#3e2723', fg: '#ffe0b2', sub: 'Latte £1.99 · Tea £0.99 · Bacon roll £2.49 · Cake £1.79', subFg: '#ffcc80', px: 0.6 }); menu.position.set(-80, 2.4, MZ.z0 + 0.24); up.g.add(menu);
  for (let k = 0; k < (LOW ? 4 : 10); k++) {
    const tx = -86 + (k % 5) * 3, tz = k < 5 ? -54.5 : -50;
    const tb = cyl(0.45, 0.45, 0.05, M(0xffffff), 16, up.m); tb.position.set(tx, 0.74, tz); const lg = cyl(0.05, 0.05, 0.72, M(0x555555), 8, up.m); lg.position.set(tx, 0.36, tz);
    for (const dx of [-0.7, 0.7]) { box(0.42, 0.06, 0.42, M(0xff7043), tx + dx, 0.45, tz, up.m); box(0.06, 0.45, 0.42, M(0xff7043), tx + dx * 1.27, 0.7, tz, up.m); }
    addColL(tx, tz, 1.9, 0.9, 1);
    if (!LOW && k % 3 === 0) { const p = buildPerson(); p.position.set(tx - 0.7, -0.35, tz); p.rotation.y = Math.PI / 2; up.g.add(p); }
  }
  if (!LOW) { const bar = buildPerson(); bar.position.set(-79, 0, -59.6); up.g.add(bar); }
  addIL({ pos: V(-80, 1, -57.3), r: 1.8, prio: 1, label: () => '☕ Order at the Mega Café', use: () => openCafe() }, 1);
  msign(up, 'MEGA CAFÉ', 'Hot drinks · Breakfast · Cakes', '#3e2723', -80, 3.2, -46, 0, top, 3);
  box(0.2, 2.8, 10, M(0xe9ecef), -66.2, 1.4, -57, up.m); box(8, 2.8, 0.2, M(0xe9ecef), -62.2, 1.4, -52.1, up.m); addColL(-66.2, -57, 0.3, 10, 1); addColL(-64.4, -52.1, 3.6, 0.3, 1); addColL(-59.4, -52.1, 2.4, 0.3, 1);
  const wcT = textPanel(2.4, 0.5, '🚻 TOILETS · 🚼 BABY CHANGE', { bg: '#0b1f5c', px: 0.55 }, 512); wcT.position.set(-62.2, 2.4, -51.98); up.g.add(wcT);
  for (let k = 0; k < 3; k++) { box(0.5, 0.45, 0.65, M(0xffffff), -64.6 + k * 1.6, 0.23, -60.8, up.m); box(0.06, 2.0, 1.6, M(0x90a4ae), -63.8 + k * 1.6, 1.0, -60.2, up.m); }
  addColL(-62.2, -60.6, 7.8, 2.4, 1);
  addIL({ pos: V(-62.2, 1, -55), r: 2, label: () => '🚻 Use the toilets & wash hands', use: () => { noise(0.8, 0.05); say('🚻 Flush… 🧼 hands washed. Lovely clean loos up here ✨'); } }, 1);
  area('HOMEWARE 45–48', -137, -61, -116, -42, '#c8e6e0', 1); area('SPECIALBUYS 49', -111, -61, -91, -42, '#cdeaf7', 1); area('MEGA CAFÉ', -88, -61, -72, -46, '#e6d3c6', 1); area('TOILETS', -66, -61, -58, -52, '#dde3ea', 1);
  dest('Mega Café (upstairs)', -80, -46.5, 1, 0, 'Upstairs'); dest('Toilets & baby change (upstairs)', -62.2, -50, 1, 0, 'Upstairs');
  zoneDone(up);
}
function openCafe() {
  const items = [['Latte', 199], ['Cappuccino', 199], ['Tea', 99], ['Hot chocolate', 179], ['Bacon roll', 249], ['Chocolate cake', 179], ['Mince pie', 99]];
  showInfo('☕ Mega Café', `<p>What can I get you?</p><div class="drinkGrid">${items.map(([n, p], i) => `<button data-cafe="${i}">${n}<br><b>${money(p)}</b></button>`).join('')}</div>`, 'No thanks');
  $('#infoB').querySelectorAll('[data-cafe]').forEach(b => b.onclick = () => buyTreat(...items[+b.dataset.cafe], '☕'));
}
function buyTreat(n, p, icon) {
  if (X.cmode && !X.free) { if (CUST.wallet < p) return say('💸 Not enough money in your wallet'); CUST.wallet -= p; if ($('#cWallet')) $('#cWallet').textContent = money(CUST.wallet); }
  closeModal(); S.paused = false; sfx.coin(); noise(0.5, 0.03); say(`${icon} ${n} – ${money(p)}. Yum, enjoy!`, 2800);
}

function buildGardenCentre() {
  const gc = mzone('garden', -152, -19, 16);
  const gx0 = -165, gx1 = MG.x0 - 0.3, gz0 = -40, gz1 = 2;
  { const p = new THREE.Mesh(new THREE.PlaneGeometry(gx1 - gx0, gz1 - gz0), M(0x8d8f84)); p.rotation.x = -Math.PI / 2; p.position.set((gx0 + gx1) / 2, 0.006, (gz0 + gz1) / 2); gc.g.add(p); }
  const fence = (cx, cz, w, d) => { box(w, 1.2, d, M(0x2e7d32), cx, 0.6, cz, gc.m); addColL(cx, cz, w, d); };
  fence(gx0, (gz0 + gz1) / 2, 0.12, gz1 - gz0); fence((gx0 + gx1) / 2, gz0, gx1 - gx0, 0.12); fence((gx0 - 151) / 2, gz1, -151 - gx0, 0.12); fence((-147 + gx1) / 2, gz1, gx1 + 147, 0.12);
  const roof = box(gx1 - gx0, 0.1, 14, new THREE.MeshLambertMaterial({ color: 0xcfefff, transparent: true, opacity: 0.35, depthWrite: false }), (gx0 + gx1) / 2, 4.2, -33); roof.userData.housing = true; gc.g.add(roof);
  for (let x = gx0 + 1; x < gx1; x += 6) for (const zz of [-39.6, -26.4]) box(0.12, 4.2, 0.12, M(0x2e7d32), x, 2.1, zz, gc.m);
  const plants = [];
  for (const [tx, tz] of [[-160, -34], [-154, -34], [-148, -34], [-160, -26], [-154, -26], [-148, -26], [-160, -16], [-154, -16]]) {
    box(4, 0.7, 1.6, M(0x795548), tx, 0.35, tz, gc.m); addColL(tx, tz, 4.1, 1.7, 0);
    for (let k = 0; k < (LOW ? 6 : 18); k++) plants.push([tx + rand(-1.8, 1.8), 0.7, tz + rand(-0.6, 0.6), pick([0x2e7d32, 0x388e3c, 0x1b5e20, 0xc62828, 0xffeb3b, 0x7b1fa2])]);
    pickL(V(tx, 1, tz + 1.3), ['garden'], 1, 0);
  }
  const pm = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.5, 6), new THREE.MeshLambertMaterial(), plants.length); plants.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y + 0.25, zz); pm.setMatrixAt(i, mtx); pm.setColorAt(i, tmpC.setHex(c)); }); gc.g.add(pm);
  for (const sx of [-160, -153]) { box(4, 2.4, 3, M(0x8d6e63), sx, 1.2, -6, gc.m); const rf = box(4.4, 0.12, 3.6, M(0x4e342e), sx, 2.6, -6, gc.m); rf.rotation.x = 0.15; addColL(sx, -6, 4.1, 3.1, 0); }
  for (let k = 0; k < (LOW ? 2 : 6); k++) box(0.9, 0.25, 0.6, M(0x5d4037), -146 + (k % 3) * 1.0, 0.12 + Math.floor(k / 3) * 0.25, -8, gc.m);
  addColL(-145, -8, 3.2, 0.8, 0);
  const sg = textPanel(6, 1.2, 'GARDEN CENTRE', { bg: '#2e7d32', sub: 'Plants · Trees · Sheds · Compost', px: 0.6 }); sg.position.set(-157, 2.2, gz1 + 0.1); gc.g.add(sg);
  const sg2 = textPanel(3, 0.6, 'GARDEN CENTRE →', { bg: '#2e7d32', px: 0.6 }); sg2.position.set(MG.x0 + 0.05, 3.6, -22); sg2.rotation.y = Math.PI / 2; scene.add(sg2);
  area('GARDEN CENTRE', gx0, gz0, gx1, gz1, '#c5e1a5'); dest('Garden centre', -152, -12, 0, Math.PI, 'Zones');
  zoneDone(gc);
}

function buildMegaOutside() {
  const tT = world.tarmac.material.map.clone(); tT.needsUpdate = true; tT.repeat.set(34, 40);
  const tm = new THREE.Mesh(new THREE.PlaneGeometry(135, 160), new THREE.MeshLambertMaterial({ map: tT })); tm.rotation.x = -Math.PI / 2; tm.position.set(-147.5, -0.011, 10); scene.add(tm);
  const ot = { g: new THREE.Group(), m: new THREE.Group() }; scene.add(ot.g);
  const lines = [], cars = [], lamps = [], ROWS = [18, 31, 44, 57, 70];
  for (const zr of ROWS) for (const side of [-1, 1]) for (let x = -146; x <= -50; x += 2.6) {
    lines.push([x, zr + side * 2.6]);
    if (x < -51 && Math.random() < (LOW ? 0.25 : 0.55)) cars.push([x + 1.3, zr + side * 2.6, side > 0 ? 0 : Math.PI, pick([0xc62828, 0x1565c0, 0xeeeeee, 0x212121, 0x9e9e9e, 0xf9a825, 0x2e7d32, 0x5d4037])]);
  }
  for (const zr of ROWS) for (let x = -140; x <= -50; x += 18) lamps.push([x, zr]);
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.02, 5), B(0xf2f2f2), lines.length); lines.forEach(([x, zz], i) => { mtx.makeTranslation(x, 0.01, zz); lm.setMatrixAt(i, mtx); }); ot.g.add(lm);
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.8, 0.75, 4.2), new THREE.MeshLambertMaterial(), cars.length), cab = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, 0.55, 2.2), M(0x223040), cars.length);
  const q = new THREE.Quaternion();
  cars.forEach(([x, zz, ry, c], i) => { q.setFromEuler(new THREE.Euler(0, ry, 0)); mtx.compose(V(x, 0.62, zz), q, V(1, 1, 1)); body.setMatrixAt(i, mtx); body.setColorAt(i, tmpC.setHex(c)); mtx.compose(V(x, 1.25, zz - Math.cos(ry) * 0.2), q, V(1, 1, 1)); cab.setMatrixAt(i, mtx); addCol(x, zz, 1.9, 4.3); });
  ot.g.add(body, cab);
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 6), M(0x6b7178), lamps.length), head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.15, 1.2), B(0xfff8e1), lamps.length);
  lamps.forEach(([x, zz], i) => { mtx.makeTranslation(x, 3.5, zz); pole.setMatrixAt(i, mtx); mtx.makeTranslation(x, 7, zz); head.setMatrixAt(i, mtx); addCol(x, zz, 0.3, 0.3); }); ot.g.add(pole, head);
  ROWS.forEach((zr, i) => { if (LOW && i > 1) return; const L = 'ABCDE'[i]; const s = textPanel(1.2, 1.2, L, { bg: '#2ab4ea', sub: `Car park ${L}`, px: 0.7 }, 128); s.position.set(-50, 5.2, zr + 0.12); ot.g.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; s2.position.z = zr - 0.12; ot.g.add(s2); });
  if (!LOW) for (const loop of [[[-150, 23.2], [-52, 23.2], [-52, 25.8], [-150, 25.8]], [[-52, 50.5], [-150, 50.5], [-150, 52.8], [-52, 52.8]]]) { const car = buildCar(pick([0xc62828, 0x1565c0, 0xeeeeee, 0xf9a825])); car.position.set(loop[0][0], 0, loop[0][1]); scene.add(car); traffic.push({ car, loop, i: 1, sp: rand(4, 6) }); }
  area('CAR PARK A–E', -147, 15, -49, 73, '#7a7e85'); dest('Car park A (megastore)', -96, 11.5, 0, 0, 'Outside');
  // petrol station
  const px = -188, pz = 28;
  box(18, 0.6, 12, M(0xffffff), px, 5.2, pz, ot.m); box(18.1, 0.3, 12.1, M(0x0b1f5c), px, 4.9, pz, ot.m);
  for (const [dx, dz] of [[-7, -4], [7, -4], [-7, 4], [7, 4]]) { box(0.4, 4.9, 0.4, M(0xb0b6bc), px + dx, 2.45, pz + dz, ot.m); addCol(px + dx, pz + dz, 0.5, 0.5); }
  for (const dx of [-5, 0, 5]) {
    box(1.2, 0.2, 4, M(0x9e9e9e), px + dx, 0.1, pz, ot.m); for (const dz of [-1, 1]) { box(0.6, 1.6, 0.5, M(0xeceff1), px + dx, 0.9, pz + dz, ot.m); box(0.62, 0.3, 0.52, M(0x1aa34a), px + dx, 1.6, pz + dz, ot.m); } addCol(px + dx, pz, 1.3, 4.1);
    addI({ pos: V(px + dx - 1.2, 1, pz), r: 1.6, label: () => '⛽ Fill up the car', use: () => { noise(1.2, 0.04); say(pick(['⛽ Unleaded… 45.2 litres = £63.24. Pay in the kiosk! 🧾', '⛽ Diesel topped up – screen wash too 🧽', '⛽ Fuelled up – grab a snack in the kiosk'])); } });
  }
  box(12, 3.2, 5, M(0xeceff1), px, 1.6, pz + 9.5, ot.m); addCol(px, pz + 9.5, 12.1, 5.1); const kg = box(8, 2.2, 0.05, world.glassM, px, 1.3, pz + 6.97, scene); kg.castShadow = false;
  const fs = textPanel(9, 1.0, 'FUEL STOP · SHOP · 24 HOURS', { bg: '#0b1f5c', px: 0.6 }); fs.position.set(px, 3.65, pz + 6.94); fs.rotation.y = Math.PI; ot.g.add(fs);
  const fs2 = textPanel(16, 0.55, 'FUEL STOP', { bg: '#0b1f5c', px: 0.7 }); fs2.position.set(px, 4.9, pz + 6.07); ot.g.add(fs2); const fs3 = fs2.clone(); fs3.rotation.y = Math.PI; fs3.position.z = pz - 6.07; ot.g.add(fs3);
  const tot = textPanel(1.6, 3.2, 'FUEL', { bg: '#0b1f5c', sub: 'Unleaded 139.9 · Diesel 145.9', px: 0.4 }, 256); tot.position.set(-165, 2.4, 16.06); ot.g.add(tot); const tot2 = tot.clone(); tot2.rotation.y = Math.PI; tot2.position.z = 15.94; ot.g.add(tot2); addCol(-165, 16, 1.7, 0.3);
  for (const [dx, c] of [[-5, 0xc62828], [5, 0x1565c0]]) { const car = buildCar(c); car.position.set(px + dx + 2.2, 0, pz - 0.5); scene.add(car); addCol(px + dx + 2.2, pz - 0.5, 1.9, 4.3); }
  area('PETROL STATION', -197, 22, -179, 34, '#bdbdbd'); dest('Petrol station', -188, 18.5, 0, Math.PI, 'Outside');
  // next-door units: Coffee House + Greggz (own-made names, lettering & logos)
  const unit = (x0, x1, name, sub, wallC, sT, awnC, icon, menu) => {
    const cx = (x0 + x1) / 2, w = x1 - x0, zb = -12, zf = 6;
    box(w, 5, 0.3, M(wallC), cx, 2.5, zb, ot.m); box(0.3, 5, zf - zb, M(wallC), x0, 2.5, (zb + zf) / 2, ot.m); box(0.3, 5, zf - zb, M(wallC), x1, 2.5, (zb + zf) / 2, ot.m); box(w, 0.3, zf - zb, M(0x5a5f66), cx, 5.1, (zb + zf) / 2, ot.m);
    addCol(cx, zb, w, 0.3); addCol(x0, (zb + zf) / 2, 0.3, zf - zb); addCol(x1, (zb + zf) / 2, 0.3, zf - zb); addCol(cx - 1.6, zf, w - 3.2, 0.3);
    const gl = box(w - 3.4, 3, 0.05, world.glassM, cx - 1.6, 1.5, zf, scene); gl.castShadow = false; box(w, 2, 0.3, M(wallC), cx, 4, zf, ot.m);
    const sgm = new THREE.Mesh(new THREE.PlaneGeometry(w - 1, 1.5), new THREE.MeshBasicMaterial({ map: sT })); sgm.position.set(cx, 4.1, zf + 0.17); ot.g.add(sgm);
    const awn = box(w - 0.6, 0.08, 1.4, M(awnC), cx, 3.1, zf + 0.7, ot.m); awn.rotation.x = -0.25;
    box(w - 3, 1.0, 0.8, M(awnC), cx, 0.5, zb + 2.5, ot.m); addCol(cx, zb + 2.5, w - 3, 0.9);
    for (let k = 0; k < 3; k++) { const t = cyl(0.4, 0.4, 0.05, M(0xffffff), 12, ot.m); t.position.set(x0 + 2 + k * (w - 4) / 2, 0.74, 1); }
    const open = () => { showInfo(`${icon} ${name}`, `<p>${sub}</p><div class="drinkGrid">${menu.map(([n, p], i) => `<button data-nb="${i}">${n}<br><b>${money(p)}</b></button>`).join('')}</div>`, 'Maybe later'); $('#infoB').querySelectorAll('[data-nb]').forEach(b => b.onclick = () => buyTreat(...menu[+b.dataset.nb], icon)); };
    addI({ pos: V(x1 - 1.6, 1, zf + 0.9), r: 1.8, label: () => `${icon} ${name} – order something`, use: open });
    addI({ pos: V(cx, 1, zb + 3.6), r: 1.8, label: () => `${icon} ${name} counter – order`, use: open });
    area(name.toUpperCase(), x0, zb, x1, zf, '#' + wallC.toString(16).padStart(6, '0')); dest(name, x1 - 1.6, zf + 2, 0, 0, 'Outside');
  };
  const coffeeT = canvasTex(512, 96, (g, W, H) => { g.fillStyle = '#3e2723'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffe0b2'; g.beginPath(); g.arc(48, 46, 26, 0, 7); g.fill(); g.fillStyle = '#3e2723'; g.fillRect(36, 34, 22, 24); g.fillStyle = '#ffe0b2'; g.font = 'bold 46px Georgia'; g.textBaseline = 'middle'; g.fillText('Coffee House', 92, 40); g.font = 'italic 18px Georgia'; g.fillText('freshly roasted · est. today', 94, 78); });
  const greggzT = canvasTex(512, 96, (g, W, H) => {
    g.fillStyle = '#0a4ea2'; g.fillRect(0, 0, W, H); g.fillStyle = '#ffd200'; g.fillRect(0, H - 10, W, 10);
    // own-made sausage-roll badge
    g.fillStyle = '#ffd200'; g.beginPath(); g.ellipse(52, 44, 38, 22, -0.2, 0, 7); g.fill(); g.fillStyle = '#e0a040'; g.beginPath(); g.ellipse(52, 44, 30, 14, -0.2, 0, 7); g.fill(); g.strokeStyle = '#b5651d'; g.lineWidth = 3; for (const dx of [-14, -2, 10]) { g.beginPath(); g.moveTo(52 + dx, 34); g.lineTo(46 + dx, 54); g.stroke(); }
    g.save(); g.translate(108, 58); g.transform(1, 0, -0.18, 1, 0, 0); g.font = '900 60px "Trebuchet MS", Verdana, sans-serif'; g.textBaseline = 'alphabetic'; g.lineWidth = 8; g.strokeStyle = '#06306a'; g.strokeText('Greggz', 0, 10); g.fillStyle = '#ffd200'; g.fillText('Greggz', 0, 10); g.restore();
    g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.fillText('BAKERS OF THE BEST BAKES', 330, 30); g.fillText('HOT · FRESH · CHEAP', 350, 56);
  });
  unit(-200, -185, 'Coffee House', 'Freshly roasted coffee · cakes · toasties', 0xd7ccc8, coffeeT, 0x6d4c41, '☕', [['Flat white', 295], ['Caramel latte', 345], ['Gingerbread latte', 365], ['Croissant', 225]]);
  unit(-184.6, -169.6, 'Greggz', 'Sausage rolls · Steak bakes · Doughnuts · Hot drinks', 0x0a4ea2, greggzT, 0xffd200, '🥐', [['Sausage roll', 125], ['Vegan sausage roll', 130], ['Steak bake', 215], ['Festive bake', 235], ['Glazed doughnut', 95], ['Pink iced doughnut', 105], ['Chicken bake', 210], ['Tea', 115]]);
  // Greggz interior: blue/yellow counter + display of bakes
  const bakes = []; for (let x = -181.6; x < -172.6; x += LOW ? 0.6 : 0.3) bakes.push([x, 1.08, -9.5 + rand(-0.2, 0.2), pick([0xe0a040, 0xd08a30, 0xf48fb1, 0xc8a060])]);
  const bkm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.08, 0.12), new THREE.MeshLambertMaterial(), bakes.length); bakes.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); bkm.setMatrixAt(i, mtx); bkm.setColorAt(i, tmpC.setHex(c)); }); ot.g.add(bkm);
  if (!LOW) { const s1 = buildPerson(); s1.position.set(-177, 0, -10.5); ot.g.add(s1); const c1 = buildPerson(); c1.position.set(-176, 0, 7.6); c1.rotation.y = Math.PI; ot.g.add(c1); }
  ot.g.add(mergeGroup(ot.m));
  MEGA.greggz = { x: -177.1, z: 6 };
}

// ---------- map: minimap with "you are here", full map, fast travel ----------
const MAP = { x0: -205, x1: 205, z0: -66, z1: 100, s: 3, cv: null };
function buildMapCanvas() {
  const s = MAP.s, W = (MAP.x1 - MAP.x0) * s, H = (MAP.z1 - MAP.z0) * s, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const X_ = x => (x - MAP.x0) * s, Z_ = z => (z - MAP.z0) * s;
  g.fillStyle = '#6b6f76'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#9aa0a6'; for (const [x0, x1] of [[STORE.x0, STORE.x1], [MG.x0, MG.x1]]) g.fillRect(X_(x0), Z_(5), (x1 - x0) * s, 5.6 * s);
  const rect = (a, col) => { g.fillStyle = col; g.fillRect(X_(a.x0), Z_(a.z0), (a.x1 - a.x0) * s, (a.z1 - a.z0) * s); };
  rect(STORE, '#efe9dc'); rect(EX, '#efe9dc'); rect(MG, '#efe9dc');
  for (const a of MEGA.areas) if (!a.lvl) rect(a, a.col);
  g.fillStyle = 'rgba(120,170,220,.35)'; g.fillRect(X_(MZ.x0), Z_(MZ.z0), (MZ.x1 - MZ.x0) * s, (MZ.z1 - MZ.z0) * s);
  g.fillStyle = 'rgba(40,46,56,.7)';
  for (const cl of colliders) { if (cl.lvl === 1 || cl.active) continue; const w = cl.x1 - cl.x0, d = cl.z1 - cl.z0; if (w * d > 600) continue; g.fillRect(X_(cl.x0), Z_(cl.z0), Math.max(1, w * s), Math.max(1, d * s)); }
  g.strokeStyle = '#0b1f5c'; g.lineWidth = 3; for (const a of [STORE, EX, MG]) g.strokeRect(X_(a.x0), Z_(a.z0), (a.x1 - a.x0) * s, (a.z1 - a.z0) * s);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const a of MEGA.areas) { const t = (a.lvl ? '⬆ ' : '') + a.n; g.font = `bold ${t.length > 14 ? 12 : 15}px Arial`; const tx = X_((a.x0 + a.x1) / 2), tz = Z_((a.z0 + a.z1) / 2) + (a.lvl ? 10 : 0); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, tx, tz); g.fillStyle = a.lvl ? '#0b4f8a' : '#1b2330'; g.fillText(t, tx, tz); }
  for (const h of MEGA.hubs) { g.fillStyle = '#ffc20e'; g.beginPath(); g.arc(X_(h.x), Z_(h.z), 7, 0, 7); g.fill(); g.fillStyle = '#0b1f5c'; g.font = 'bold 11px Arial'; g.fillText('⚡', X_(h.x), Z_(h.z) + 1); }
  MAP.cv = c;
}
$('#hud').insertAdjacentHTML('beforeend', '<canvas id="miniMap" class="miniMap hidden" width="224" height="224" aria-label="Store map"></canvas>');
const mini = $('#miniMap'), mctx = mini.getContext('2d');
mini.addEventListener('click', e => { e.stopPropagation(); openMap(false); });
function drawMini() {
  if (!MAP.cv) return;
  const s = MAP.s, R = 34, px = (player.pos.x - MAP.x0) * s, pz = (player.pos.z - MAP.z0) * s;
  mctx.fillStyle = '#6b6f76'; mctx.fillRect(0, 0, 224, 224);
  mctx.drawImage(MAP.cv, px - R * s, pz - R * s, 2 * R * s, 2 * R * s, 0, 0, 224, 224);
  mctx.save(); mctx.translate(112, 104); mctx.rotate(-player.yaw); mctx.fillStyle = '#e3203a'; mctx.strokeStyle = '#fff'; mctx.lineWidth = 3; mctx.beginPath(); mctx.moveTo(0, -16); mctx.lineTo(11, 12); mctx.lineTo(0, 6); mctx.lineTo(-11, 12); mctx.closePath(); mctx.stroke(); mctx.fill(); mctx.restore();
  mctx.fillStyle = 'rgba(11,31,92,.88)'; mctx.fillRect(0, 194, 224, 30); mctx.fillStyle = '#fff'; mctx.font = 'bold 17px Arial'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText((player.lvl === 1 ? '⬆ 1st floor · ' : '') + 'YOU ARE HERE', 112, 210);
}
function openMap(fromSign) {
  const canTP = X.free || fromSign;
  const groups = {}; for (const d of MEGA.dest) (groups[d.grp] = groups[d.grp] || []).push(d);
  const order = ['Hubs', 'Zones', 'Aisles 1–29', 'Aisles 30–49', 'Aisles 50–55', 'Upstairs', 'Outside'];
  showInfo('🗺️ Store map', `<canvas id="mapC" class="mapC"></canvas><p class="mapNote">${canTP ? '⚡ Tap a place on the map or in the list to <b>fast travel</b> there.' : '📍 Red pin = you are here. Find a yellow ⚡ <b>Fast travel</b> post (or use Free mode) to teleport.'}</p><div class="mapList">${order.filter(k => groups[k]).map(k => `<h4>${k}</h4><div>` + groups[k].map(d => `<button data-dest="${MEGA.dest.indexOf(d)}" ${canTP ? '' : 'disabled'}>${d.lvl === 1 ? '⬆ ' : ''}${d.n}</button>`).join('') + '</div>').join('')}</div>`, 'Close map');
  const c = $('#mapC'), W = Math.min(560, innerWidth - 60), H = Math.round(W * MAP.cv.height / MAP.cv.width); c.width = W * 2; c.height = H * 2; c.style.width = W + 'px'; c.style.height = H + 'px';
  const g = c.getContext('2d'); g.drawImage(MAP.cv, 0, 0, c.width, c.height);
  const k = c.width / MAP.cv.width, sx = (player.pos.x - MAP.x0) * MAP.s * k, sz = (player.pos.z - MAP.z0) * MAP.s * k;
  g.fillStyle = '#e3203a'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(sx, sz - 22, 12, 0, 7); g.moveTo(sx - 9, sz - 16); g.lineTo(sx, sz); g.lineTo(sx + 9, sz - 16); g.fill(); g.stroke();
  g.font = 'bold 24px Arial'; g.textAlign = 'center'; g.lineWidth = 6; g.strokeText('YOU ARE HERE', sx, sz - 46); g.fillText('YOU ARE HERE', sx, sz - 46);
  $('#infoB').querySelectorAll('[data-dest]').forEach(b => b.onclick = () => teleport(MEGA.dest[+b.dataset.dest]));
  c.onclick = canTP ? (e => { const r = c.getBoundingClientRect(); teleport({ n: 'there!', x: MAP.x0 + (e.clientX - r.left) / r.width * (MAP.x1 - MAP.x0), z: MAP.z0 + (e.clientY - r.top) / r.height * (MAP.z1 - MAP.z0), lvl: 0 }); }) : null;
}
function teleport(d) {
  const outside = d.z > STORE.z1 + 0.5 || d.x < MG.x0 || (d.x > STORE.x1 + 0.3 && d.x < EX.x0) || d.x > EX.x1;
  if (X.cmode && inv.bag.length && outside && !X.free) return say('🧾 Pay for your shopping before you leave the store!');
  closeModal(); S.paused = false;
  if (S.mode !== 'walk') setMode('walk');
  player.pos.set(d.x, 0, d.z); player.lvl = d.lvl || 0; player.pos.lvl = player.lvl; if (d.yaw !== undefined) player.yaw = d.yaw; player.pitch = 0;
  if (!(X.free && FREE.noclip)) for (let i = 0; i < 4; i++) collide(player.pos);
  tone(520, 0.08, 'sine', 0.05); tone(880, 0.12, 'sine', 0.05, 0.08); say(`⚡ Whoosh! ${d.n}`);
}

// ---------- per-frame: floors/travelator, lift, doors, balls, TVs, zone culling, minimap ----------
function megaLevel(dt) {
  const p = player.pos;
  if (player.lvl !== 3) {
    if (p.x > MG.x1 + 0.5 || p.z > MG.z1 + 0.5 || p.x < MG.x0 - 0.5) player.lvl = 0;
    const lane = TRV.lanes.find(l => p.x > l.x0 && p.x < l.x1 && p.z > TRV.z0 - 0.05 && p.z < TRV.z1 + (l.dir > 0 ? 0.8 : 0));
    if (lane && (player.lvl === 2 || (player.lvl === 0 && p.z > TRV.z1 - 1.2) || (player.lvl === 1 && p.z < TRV.z0 + 1.2))) {
      player.lvl = 2; p.z += (lane.dir > 0 ? -1 : 1) * (TRV.speed || 0.9) * dt; p.x = clamp(p.x, lane.x0 + 0.3, lane.x1 - 0.3);
    } else if (player.lvl === 2) player.lvl = p.z < (TRV.z0 + TRV.z1) / 2 ? 1 : 0;
    if (player.lvl === 1 && (p.z > MZ.z1 + 0.2 || p.x > MZ.x1)) player.lvl = 0;
  }
  p.lvl = player.lvl;
  player.y = player.lvl === 2 ? MZ.y * clamp((TRV.z1 - p.z) / (TRV.z1 - TRV.z0), 0, 1) : player.lvl === 1 ? MZ.y : player.lvl === 3 ? MEGA.liftY : 0;
}
const _uwMega = updateWalk;
updateWalk = function (dt) {
  _uwMega(dt);
  if (X.drone) return;
  megaLevel(dt);
  if (player.y) { camera.position.y += player.y; if (inv.carryObj && (inv.carry === 'trolley' || inv.carry === 'pallettruck')) inv.carryObj.position.y = player.y; }
};
const _umMega = updateMore;
updateMore = dt => {
  _umMega(dt);
  const t = now() / 1000, p = player.pos, walk = S.mode === 'walk';
  // sky dome + overcast follow the camera so the far ends of the megastore site (petrol, Greggz) are never outside the sky
  if (world.sky) world.sky.position.set(camera.position.x, 0, camera.position.z);
  if (WX.overcast) WX.overcast.position.set(camera.position.x, 0, camera.position.z);
  if (MEGA.liftCar) { MEGA.liftY += clamp(MEGA.liftTo - MEGA.liftY, -dt * 2.2, dt * 2.2); MEGA.liftCar.position.y = MEGA.liftY; }
  for (const b of MEGA.belts) b.t.offset.y = (b.t.offset.y + b.dir * dt * 0.95) % 1;
  for (const d of MEGA.doors) {
    let near = walk && player.lvl === 0 && Math.abs(p.x - d.cx) < 3 && Math.abs(p.z - MG.z1) < 3.2;
    for (const w of MEGA.walkers) if (Math.abs(w.m.position.x - d.cx) < 2.5 && Math.abs(w.m.position.z - MG.z1) < 3) near = true;
    d.open = clamp(d.open + (near ? dt * 2 : -dt * 1.2), 0, 1);
    for (const [leaf, s] of d.L) leaf.position.x = d.cx + s * (d.gap / 4 + d.open * d.gap * 0.45);
  }
  for (const w of MEGA.walkers) { const m = w.m, dx = w.tx - m.position.x; if (Math.abs(dx) < 0.3) w.tx = rand(-130, -45); else { m.position.x += Math.sign(dx) * Math.min(Math.abs(dx), w.sp * dt); m.rotation.y = Math.sign(dx) * Math.PI / 2; } animLimbs(m, true); }
  if (MEGA.ballMesh && MEGA.ballMesh.parent && MEGA.ballMesh.parent.visible) { MEGA.balls.forEach((b, i) => { const st = Math.min(dt, 0.05); b.vy -= 9.8 * st; b.y += b.vy * st; b.x += b.vx * st; b.z += b.vz * st; if (b.y < 0.22) { b.y = 0.22; b.vy = Math.abs(b.vy) * 0.82; if (b.vy < 1.2) b.vy = rand(2.5, 4.5); } if (Math.abs(b.x + 104) > 2.6) { b.vx *= -1; b.x = -104 + Math.sign(b.x + 104) * 2.6; } if (Math.abs(b.z + 52) > 3.6) { b.vz *= -1; b.z = -52 + Math.sign(b.z + 52) * 3.6; } mtx.makeTranslation(b.x, b.y, b.z); MEGA.ballMesh.setMatrixAt(i, mtx); }); MEGA.ballMesh.instanceMatrix.needsUpdate = true; }
  MEGA.tvTick -= dt; if (MEGA.tvTick <= 0 && MEGA.tvT) { MEGA.tvTick = LOW ? 0.6 : 0.25; drawTV(t); }
  MEGA.cullT -= dt;
  if (MEGA.cullT <= 0) { MEGA.cullT = 0.3; const R = LOW ? 34 : 75, cp = camera.position; for (const z of MEGA.zones) z.g.visible = !!X.drone || Math.hypot(cp.x - z.cx, cp.z - z.cz) - z.rad < R; }
  const show = walk && !X.drone && !S.modal;
  mini.classList.toggle('hidden', !show);
  if (show) { MEGA.mapT -= dt; if (MEGA.mapT <= 0) { MEGA.mapT = 0.12; drawMini(); } }
};
buildMega(); buildMapCanvas();
X.readyMega = true;
Object.assign(window.__game, { MG, MZ, MEGA, MAP, openMap, fastTravel: teleport, player, drawMini, camera, collide, colliders });

// ======================= v7.4 · coupons, vouchers, cash pickup =======================
const V74 = { coupons: 0 };
const COUPONS = [
  { name: '£1 off when you spend £10', off: 100, min: 1000 }, { name: '50p off when you spend £5', off: 50, min: 500 },
  { name: '£2 off when you spend £20', off: 200, min: 2000 }, { name: '£3 off when you spend £25', off: 300, min: 2500 }, { name: '10p off when you spend £1', off: 10, min: 100 }];
const couponDef = cp => ({ coupon: true, kind: 'coupon', cat: 'coupon', name: `COUPON ${cp.name}`, p: -cp.off, off: cp.off, min: cp.min, c: 0xffffff, dims: [0.15, 0.006, 0.09] });
let _cpTex = null;
function couponTex() {
  if (_cpTex) return _cpTex;
  _cpTex = canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.strokeStyle = '#0b1f5c'; g.setLineDash([8, 6]); g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#ffc20e'; g.fillRect(14, 14, w - 28, 48); g.fillStyle = '#0b1f5c'; g.font = '900 34px Arial'; g.textAlign = 'center'; g.fillText('MONEY OFF', w / 2, 50);
    g.fillStyle = '#e3203a'; g.font = '900 40px Arial'; g.fillText('COUPON', w / 2, 104);
    g.fillStyle = '#111'; for (let k = 0; k < 40; k++) g.fillRect(40 + k * 4.4, 116, k % 3 ? 2 : 3, 30);
  });
  return _cpTex;
}
const _buildProduct74 = buildProduct;
buildProduct = function (def) {
  if (!def || !def.coupon) return _buildProduct74(def);
  const g = new THREE.Group(), w = M(0xffffff);
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.006, 0.09), [w, w, new THREE.MeshBasicMaterial({ map: couponTex() }), w, w, w]); m.position.y = 0.003; m.rotation.y = Math.PI / 2; g.add(m);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.2), new THREE.MeshBasicMaterial({ visible: false })); hb.position.y = 0.06; g.add(hb);
  g.userData.hit = hb; g.userData.depth = 0.15; g.userData.height = 0.01; return g;
};
const _spawnCustomer74 = spawnCustomer;
spawnCustomer = function (...a) {
  const r = _spawnCustomer74(...a);
  const c = S.customers[S.customers.length - 1];
  if (c && c.toLoad && c.toLoad.length >= 1 && !c.coupon && Math.random() < (V74.forceCoupon ? 1 : 0.28)) { c.coupon = true; const sum = c.toLoad.reduce((a, d) => a + (d.p || 150), 0), ok = COUPONS.filter(q => q.min <= sum); c.toLoad.push(couponDef(ok.length && Math.random() < 0.8 ? pick(ok) : pick(COUPONS))); }
  return r;
};
const _finishScan74 = finishScan;
finishScan = function (it, name, price) {
  if (!it || !it.def || !it.def.coupon) return _finishScan74(it, name, price);
  const c = current(), sub = c ? custTotal(c) : 0, d = it.def;
  if (sub < d.min) { setTimeout(() => say(`🎟 Coupon not valid – they've only spent ${money(sub)} (needs ${money(d.min)}). Scanned as £0.00`, 3400), 50); tone(300, 0.2, 'square', 0.06); return _finishScan74(it, '🎟 COUPON – not valid', 0); }
  V74.coupons++; setTimeout(() => { say(`🎟 Coupon accepted: ${money(-d.off)} off! Pop it in the till drawer`, 3000); tone(1320, 0.08, 'sine', 0.1); tone(1760, 0.12, 'sine', 0.1, 0.09); }, 50);
  task('coupon'); return _finishScan74(it, `🎟 COUPON ${d.name.replace('COUPON ', '')}`, -d.off);
};
// customer-mode vouchers (wallet) usable at a till or SCO
const VOUCH = { list: [] };
function giveVouchers() { VOUCH.list = [{ ...COUPONS[0] }, { ...COUPONS[1] }]; }
const _startCustomer74 = startCustomer;
startCustomer = function (...a) { const r = _startCustomer74(...a); giveVouchers(); setTimeout(() => say('🎟 You have 2 money-off vouchers in your wallet – use them at the till or self-checkout!', 3200), 2600); return r; };
function useVoucher(lines, total, refresh, msgFn) {
  if (!VOUCH.list.length) return msgFn('No vouchers left in your wallet 🎟', 'warn');
  const best = VOUCH.list.filter(v => total >= v.min).sort((a, b) => b.off - a.off)[0];
  if (!best) return msgFn(`🎟 Spend at least ${money(Math.min(...VOUCH.list.map(v => v.min)))} to use a voucher (now ${money(total)})`, 'warn');
  VOUCH.list.splice(VOUCH.list.indexOf(best), 1);
  lines.push({ name: `🎟 Voucher: ${best.name}`, price: -best.off }); kioskBeep && kioskBeep(); tone(1500, 0.08, 'sine', 0.08);
  msgFn(`🎟 Voucher accepted – ${money(best.off)} off!`, 'ok'); refresh(); task('coupon');
}
{
  const sb = $('#scoBag'); if (sb) sb.insertAdjacentHTML('afterend', '<button id="scoVouch">🎟 Use voucher</button>');
  const cc = $('#ctCash'); if (cc) cc.insertAdjacentHTML('afterend', '<button id="ctVouch" class="big">🎟 Use voucher</button>');
  $('#scoVouch').onclick = () => { ac(); if (scoS.paid || scoS.queue.length || !scoS.lines.length) return scoMsg('Scan everything first, then use your voucher 🎟', 'warn'); useVoucher(scoS.lines, scoTot(), scoRefresh, scoMsg); };
  $('#ctVouch').onclick = () => { ac(); if (CT.paid || CT.lines.length < CT.items.length) return ctMsg('Wait until everything is scanned 🎟', 'warn'); if (CT.lines.some(l => /Voucher/.test(l.name))) return ctMsg('One voucher per shop, sorry 🎟', 'warn'); useVoucher(CT.lines, ctTot(), ctRender, ctMsg); };
  const _sr = scoRefresh; scoRefresh = function () { _sr(); const b = $('#scoVouch'); if (b) { b.classList.toggle('hidden', !X.cmode || !!scoS.staff); b.disabled = !VOUCH.list.length || scoS.paid; b.textContent = `🎟 Use voucher (${VOUCH.list.length})`; } };
  const _ct = custTill; custTill = function (sg) { _ct(sg); const b = $('#ctVouch'); if (b) { b.classList.remove('hidden'); b.textContent = `🎟 Use voucher (${VOUCH.list.length})`; b.disabled = !VOUCH.list.length; } };
}

// ---------- manager cash pickup ----------
const PICK = { t: 160, pending: false, mgr: null, chip: null, drawer: 9000, st: null };
const _completeSale74 = completeSale;
completeSale = function (c) { if (c && c.pay !== 'card') PICK.drawer += c.total$ || 0; return _completeSale74(c); };
function pickupRequest() {
  if (PICK.pending) return; PICK.pending = true;
  if (!PICK.mgr) {
    const m = buildPerson(); m.scale.setScalar(1.02);
    const tag = box(0.09, 0.05, 0.01, M(0xffffff), 0.1, 1.38, 0.17, m); tag.material = B(0xffffff);
    const bag = box(0.24, 0.3, 0.06, M(0x1565c0), 0.32, 0.9, 0.12, m);
    const nt = textPanel(0.7, 0.2, '💼 MANAGER', { bg: '#1565c0', px: 0.7 }, 256); nt.position.set(0, 2.05, 0); m.add(nt);
    scene.add(m); PICK.mgr = m;
  }
  PICK.mgr.visible = true; PICK.mgr.position.set(0.6, 0, -4.3); PICK.mgr.rotation.y = 0;
  if (!PICK.chip) { const ch = document.createElement('button'); ch.className = 'pickChip'; ch.textContent = '💼 Cash pickup!'; ch.onclick = () => { ac(); openPickup(); }; $('#hud').appendChild(ch); PICK.chip = ch; }
  PICK.chip.classList.remove('hidden');
  say('💼 Manager Sandra: “Cash pickup on Till 3 please – your drawer’s getting full!”', 3600); speak('Cash pickup on till three please.'); tone(660, 0.12, 'sine', 0.08); tone(880, 0.16, 'sine', 0.08, 0.14);
}
function openPickup() {
  if (!PICK.pending) pickupRequest();
  const D = Math.max(PICK.drawer, 15000);
  const target = Math.max(10000, Math.min(30000, Math.floor((D - 6000) / 2000) * 2000));
  const st = PICK.st = { target, bag: [], left: { 5000: 2 + Math.floor(D / 20000), 2000: 6 + Math.floor(D / 6000), 1000: 6, 500: 8 } };
  showInfo('💼 Cash pickup · Till 3', `<p>Manager <b>Sandra</b> needs <b>${money(target)}</b> in notes from your drawer. Tap the notes to put them in the cash bag.</p>
    <div class="pkDrawer">${[5000, 2000, 1000, 500].map(n => `<button class="note n${n / 100}" data-pk="${n}">£${n / 100}<small id="pk${n}"></small></button>`).join('')}</div>
    <p class="pkBag">💰 Cash bag: <b id="pkSum">£0.00</b> / ${money(target)} <button id="pkUndo">↶ Undo</button></p>
    <button id="pkSeal" class="big" disabled>🔒 Seal bag & print slip</button><div id="pkSlip"></div>`, 'Later');
  const upd = () => {
    const sum = st.bag.reduce((a, b) => a + b, 0);
    for (const n of [5000, 2000, 1000, 500]) { const e = $('#pk' + n); if (e) e.textContent = ` ×${st.left[n]}`; }
    $('#pkSum').textContent = money(sum); $('#pkSum').style.color = sum > target ? '#e3203a' : sum === target ? '#18b85a' : '';
    $('#pkSeal').disabled = sum !== target; $('#pkSeal').textContent = sum > target ? 'Too much – undo a note' : sum === target ? '🔒 Seal bag & print slip' : `Need ${money(target - sum)} more`;
  };
  $('#infoB').querySelectorAll('[data-pk]').forEach(b => b.onclick = () => { const n = +b.dataset.pk; if (!st.left[n]) return sfx.buzz(); st.left[n]--; st.bag.push(n); noise(0.08, 0.04); upd(); });
  $('#pkUndo').onclick = () => { const n = st.bag.pop(); if (n) st.left[n]++; upd(); };
  $('#pkSeal').onclick = () => {
    const cnt = {}; for (const n of st.bag) cnt[n] = (cnt[n] || 0) + 1; const tm = new Date();
    $('#pkSeal').classList.add('hidden'); tone(1800, 0.05, 'square', 0.04); noise(0.4, 0.03);
    $('#pkSlip').innerHTML = `<div class="pkSlipP"><b>CASH PICKUP SLIP</b><br>Store 0427 · Till 3 · ${tm.toLocaleDateString('en-GB')} ${tm.toTimeString().slice(0, 5)}<br>${Object.entries(cnt).sort((a, b) => b[0] - a[0]).map(([n, k]) => `${k} × £${n / 100} = ${money(n * k)}`).join('<br>')}<br><b>TOTAL ${money(target)}</b><br>Bag no. ${100000 + Math.floor(Math.random() * 899999)}<br>Cashier: <span id="pkSig">________</span> · Manager: <i>Sandra</i></div><button id="pkSign" class="big">✍ Sign the slip</button>`;
    $('#pkSign').onclick = () => {
      $('#pkSig').innerHTML = '<i style="font-family:cursive;color:#0b1f5c">Dominik</i>'; $('#pkSign').disabled = true; sfx.ok();
      PICK.drawer = 6000; PICK.pending = false; PICK.t = rand(200, 320); addCoins(4); task('pickup');
      if (PICK.chip) PICK.chip.classList.add('hidden');
      setTimeout(() => { closeModal(); S.paused = false; say('💼 Sandra: “Lovely, thanks – off to the safe it goes!” +4 🪙', 3000); if (PICK.mgr) tween(1.2, k => PICK.mgr.position.x = 0.6 + k * 3, () => PICK.mgr.visible = false); }, 900);
    };
  };
  upd();
}
function updatePickup(dt) {
  if (!S.open || X.cmode || S.paused || PICK.pending || S.mode === 'walk') return;
  PICK.t -= dt; if (PICK.t <= 0 || PICK.drawer > 30000) { PICK.t = 9999; pickupRequest(); }
}

// ---------- pick & mix wall (megastore front) ----------
const SWEETS = [['Fizzy cola bottles', '#6d3b1f', 0x6d3b1f], ['Jelly snakes', '#43a047', 0x43a047], ['Foam bananas', '#fdd835', 0xfdd835], ['Sour worms', '#ff7043', 0xff7043],
  ['Choc buttons', '#4e342e', 0x4e342e], ['Jelly beans', '#e91e63', 0xe91e63], ['Fried eggs', '#fff8e1', 0xfff8e1], ['Strawberry laces', '#d50000', 0xd50000]];
const PNM = { scoops: [] };
function buildPickMix() {
  const z = mzone('pickmix', -45, -2, 7), x0 = -49, cz = -0.7;
  box(8.4, 0.9, 1.2, M(0xe91e63), -45, 0.45, cz, z.m); box(8.4, 0.05, 1.3, M(0xffffff), -45, 0.92, cz, z.m);
  box(8.4, 2.6, 0.12, M(0x7b1fa2), -45, 1.3, -0.02, z.m); addColL(-45, -0.6, 8.6, 1.4, 0);
  const sg = canvasTex(1024, 160, (g, w, h) => {
    g.fillStyle = '#7b1fa2'; g.fillRect(0, 0, w, h); const cols = ['#ffeb3b', '#00e5ff', '#ff4081', '#76ff03', '#ff9100'];
    g.font = '900 112px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; const t = 'PICK & MIX';
    let x = w / 2 - g.measureText(t).width / 2, ci = 0; for (const ch of t) { g.fillStyle = cols[ci++ % 5]; const cw = g.measureText(ch).width; g.fillText(ch, x + cw / 2, h / 2); x += cw; }
  });
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.0), new THREE.MeshBasicMaterial({ map: sg })); sp.position.set(-45, 3.1, -0.1); sp.rotation.y = Math.PI; z.g.add(sp);
  const pr = textPanel(2.4, 0.4, '99p per 100g · Fill a bag!', { bg: '#ffeb3b', fg: '#7b1fa2', px: 0.6 }, 512); pr.position.set(-45, 2.35, -0.1); pr.rotation.y = Math.PI; z.g.add(pr);
  const glass = clearMat(0xffffff, 0.22), per = LOW ? 6 : 22, sweets = new THREE.InstancedMesh(new THREE.SphereGeometry(0.04, 6, 4), new THREE.MeshLambertMaterial(), 16 * per);
  let n = 0;
  for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) {
    const bx = x0 + 0.5 + i, by = r ? 1.55 : 1.08, bz = r ? -0.38 : -0.85;
    const bin = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.36, 0.5), glass); bin.position.set(bx, by, bz); z.g.add(bin);
    box(0.9, 0.02, 0.5, M(0xffffff), bx, by - 0.18, bz, z.m);
    if (r) box(0.9, 0.42, 0.08, M(0xffffff), bx, by - 0.4, bz + 0.05, z.m);
    for (let k = 0; k < per; k++) { mtx.makeTranslation(bx + rand(-0.38, 0.38), by - 0.14 + rand(0, 0.12), bz + rand(-0.2, 0.2)); sweets.setMatrixAt(n, mtx); sweets.setColorAt(n++, tmpC.setHex(SWEETS[(i + r * 3) % 8][2])); }
    const lt = textPanel(0.8, 0.12, SWEETS[(i + r * 3) % 8][0], { bg: '#fff', fg: '#7b1fa2', px: 0.7 }, 256); lt.position.set(bx, by - 0.2, bz - 0.26); lt.rotation.y = Math.PI; z.g.add(lt);
  }
  z.g.add(sweets);
  // scale + bag dispenser
  box(0.5, 0.25, 0.4, M(0xeceff1), -40.5, 1.05, cz, z.m); box(0.3, 0.12, 0.02, B(0x76ff03), -40.5, 1.12, cz - 0.21, z.m);
  box(0.5, 0.4, 0.3, M(0xffffff), -49.4, 1.1, cz, z.m);
  addIL({ pos: V(-45, 1, -2.4), r: 3.2, prio: 1, label: () => '🍬 Pick & mix – scoop some sweets', use: openPickMix }, 0);
  area('PICK & MIX', -49.5, -1.5, -40.5, 0.2, '#f8bbd0'); dest('Pick & mix sweets', -45, -3, 0, 0, 'Zones');
  zoneDone(z);
}
function openPickMix() {
  PNM.scoops = [];
  showInfo('🍬 Pick & mix', `<p>Tap a tub to add a scoop (99p / 100g).</p><div class="drinkGrid pnm">${SWEETS.map(([n, c], i) => `<button data-sw="${i}" style="border-bottom:6px solid ${c}">${n}</button>`).join('')}</div>
    <p id="pnmBag" class="pnmBag">🛍 Your bag is empty</p><button id="pnmGo" class="big" disabled>⚖️ Weigh & take the bag</button>${!X.cmode || X.free ? '<button id="pnmFill">🧑‍💼 Staff: top up the tubs</button>' : ''}`, 'Close');
  const upd = () => {
    const g = PNM.scoops.reduce((a, s) => a + s.g, 0), cnt = {}; for (const s of PNM.scoops) cnt[s.n] = (cnt[s.n] || 0) + 1;
    $('#pnmBag').innerHTML = g ? `🛍 <b>${g}g</b> · ${money(Math.round(g * 0.99))}<br><small>${Object.entries(cnt).map(([n, k]) => `${n} ×${k}`).join(' · ')}</small>` : '🛍 Your bag is empty';
    $('#pnmGo').disabled = !g;
  };
  $('#infoB').querySelectorAll('[data-sw]').forEach(b => b.onclick = () => { if (PNM.scoops.length >= 20) return say('That bag is stuffed! 🍬'); PNM.scoops.push({ n: SWEETS[+b.dataset.sw][0], g: randi(18, 32) }); noise(0.12, 0.05); tone(rand(900, 1300), 0.04, 'sine', 0.05); upd(); });
  $('#pnmGo').onclick = () => {
    const g = PNM.scoops.reduce((a, s) => a + s.g, 0); if (!g) return;
    if (X.cmode && !X.free && !containerOK()) { closeModal(); S.paused = false; return needContainer(); }
    const base = PRODUCTS.find(p => p.cat === 'snacks' && p.kind === 'bag') || PRODUCTS.find(p => p.cat === 'snacks') || PRODUCTS[0];
    const def = { ...base, name: `Pick & Mix Sweets ${g}g`, p: Math.round(g * 0.99), c: 0xffffff, loose: false };
    closeModal(); S.paused = false; tone(1800, 0.05, 'square', 0.05); tone(1800, 0.05, 'square', 0.05, 0.1);
    if (X.cmode) { addToBag(def); say(`🍬 ${g}g of pick & mix – ${money(def.p)}. Label printed!`, 2800); } else say(`🍬 Weighed ${g}g – ${money(def.p)}. (Staff: no snacking on the job! 😉)`, 2800);
  };
  const f = $('#pnmFill'); if (f) f.onclick = () => { closeModal(); S.paused = false; noise(1.2, 0.05); say('🍬 Tubs topped up and scoops cleaned ✨ +1 🪙', 2600); addCoins(1); task('restock'); };
  upd();
}

// ---------- Santa's grotto ----------
const GROT = { lights: [], t: 0, mats: null };
function buildSanta() {
  const g = new THREE.Group(), red = M(0xc62828), wht = M(0xfafafa), skin = M(0xf1c7a5);
  const body = cyl(0.3, 0.38, 0.75, red, 12, g); body.position.y = 0.85; box(0.62, 0.08, 0.5, M(0x111111), 0, 0.72, 0, g); box(0.12, 0.08, 0.02, M(0xffc107), 0, 0.72, 0.26, g);
  for (const s of [-1, 1]) { const l = cyl(0.1, 0.1, 0.5, red, 8, g); l.rotation.x = Math.PI / 2; l.position.set(s * 0.15, 0.5, 0.25); box(0.16, 0.14, 0.24, M(0x111111), s * 0.15, 0.1, 0.48, g); const lg = cyl(0.09, 0.09, 0.42, red, 8, g); lg.position.set(s * 0.15, 0.28, 0.5); }
  for (const s of [-1, 1]) { const a = cyl(0.08, 0.08, 0.5, red, 8, g); a.position.set(s * 0.38, 0.95, 0.12); a.rotation.x = 0.9; a.rotation.z = s * 0.25; const hnd = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), wht); hnd.position.set(s * 0.42, 0.78, 0.33); g.add(hnd); }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), skin); head.position.y = 1.42; g.add(head);
  const beard = new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), wht); beard.position.set(0, 1.4, 0.04); beard.scale.set(1, 1.5, 0.9); g.add(beard);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), M(0xe57373)); nose.position.set(0, 1.43, 0.2); g.add(nose);
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 4), M(0x111111)); e.position.set(s * 0.07, 1.5, 0.18); g.add(e); }
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 12), red); hat.position.set(0, 1.74, -0.03); hat.rotation.x = -0.3; g.add(hat);
  const trim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.05, 6, 14), wht); trim.rotation.x = Math.PI / 2; trim.position.y = 1.56; g.add(trim);
  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), wht); pom.position.set(0, 1.92, -0.15); g.add(pom);
  g.userData.arm = g.children.find(c => c.geometry && c.geometry.type === 'CylinderGeometry' && c.position.x > 0.3);
  return g;
}
function xmasTree(par, x, z, h, lights) {
  const t = cyl(0.08, 0.1, 0.4, M(0x5d4037), 6, par); t.position.set(x, 0.2, z);
  for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.42 - k * 0.1), h * 0.45, LOW ? 7 : 10), M(0x1b5e20)); c.position.set(x, 0.4 + h * (0.2 + k * 0.24), z); par.add(c); }
  const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), B(0xffd600)); st.position.set(x, 0.45 + h * 0.95, z); par.add(st);
  if (lights) for (let k = 0; k < 14; k++) { const a = k * 2.4, yy = 0.55 + (k / 14) * h * 0.75, rr = h * 0.4 * (1 - k / 16); lights.push([x + Math.cos(a) * rr, yy, z + Math.sin(a) * rr, k % 2]); }
}
function buildGrotto() {
  const z = mzone('grotto', -45.5, -26, 9), x0 = -49.8, x1 = -41.2, zb = -30.8, zf = -21.2, cx = (x0 + x1) / 2;
  box(x1 - x0, 0.05, zf - zb, M(0xf5f9ff), cx, 0.025, (zb + zf) / 2, z.m);
  const log = M(0x6d4c41), dark = M(0x4e342e), snow = M(0xffffff);
  box(x1 - x0, 3, 0.3, log, cx, 1.5, zb, z.m); addColL(cx, zb, x1 - x0, 0.4, 0);
  for (const sx of [x0, x1]) { box(0.3, 3, 5.6, log, sx, 1.5, zb + 2.8, z.m); addColL(sx, zb + 2.8, 0.4, 5.6, 0); for (let y = 0.4; y < 3; y += 0.5) box(0.34, 0.06, 5.6, dark, sx, y, zb + 2.8, z.m); }
  for (let y = 0.4; y < 3; y += 0.5) box(x1 - x0, 0.06, 0.34, dark, cx, y, zb + 0.02, z.m);
  for (const s of [-1, 1]) { const r = box((x1 - x0) / 2 + 0.6, 0.18, 6.4, snow, cx + s * (x1 - x0) / 4, 3.55, zb + 2.8, z.m); r.rotation.z = -s * 0.42; const r2 = box((x1 - x0) / 2 + 0.6, 0.12, 6.4, M(0x8d6e63), cx + s * (x1 - x0) / 4, 3.45, zb + 2.8, z.m); r2.rotation.z = -s * 0.42; }
  // throne, Santa, presents, sleigh
  box(1.4, 0.5, 1.0, M(0xb71c1c), cx, 0.3, zb + 1.6, z.m); box(1.5, 1.8, 0.25, M(0xb71c1c), cx, 0.9, zb + 1.05, z.m); box(1.6, 0.12, 0.3, M(0xffc107), cx, 1.85, zb + 1.05, z.m);
  for (const s of [-1, 1]) box(0.2, 0.75, 1.0, M(0xffc107), cx + s * 0.75, 0.38, zb + 1.6, z.m);
  addColL(cx, zb + 1.5, 2.0, 1.6, 0);
  const santa = buildSanta(); santa.position.set(cx, 0.08, zb + 1.55); z.g.add(santa); GROT.santa = santa;
  const elf = buildPerson(); elf.scale.setScalar(0.66); elf.position.set(cx + 1.6, 0, zb + 2.3); elf.rotation.y = -0.6; z.g.add(elf);
  const eh = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), M(0x2e7d32)); eh.position.set(cx + 1.6, 1.25, zb + 2.3); eh.rotation.z = 0.3; z.g.add(eh);
  const pc = [0xe53935, 0x1e88e5, 0x43a047, 0xffc107, 0x8e24aa, 0xffffff];
  for (let k = 0; k < (LOW ? 6 : 16); k++) { const w = rand(0.25, 0.55), h = rand(0.2, 0.5), px = k < 8 ? x0 + 0.6 + rand(0, 1.6) : x1 - 0.6 - rand(0, 1.6), pz = zb + 0.7 + rand(0, 2.5); const c = pick(pc); box(w, h, w, M(c), px, h / 2 + 0.05, pz, z.m); box(w + 0.01, h + 0.01, 0.06, M(c === 0xffc107 ? 0xc62828 : 0xffc107), px, h / 2 + 0.05, pz, z.m); box(0.06, h + 0.01, w + 0.01, M(c === 0xffc107 ? 0xc62828 : 0xffc107), px, h / 2 + 0.05, pz, z.m); }
  const sl = new THREE.Group(); box(1.6, 0.5, 0.9, M(0xc62828), 0, 0.55, 0, sl); box(0.3, 0.6, 0.9, M(0xc62828), -0.75, 0.9, 0, sl); box(1.6, 0.08, 0.95, M(0xffc107), 0, 0.82, 0, sl);
  for (const s of [-1, 1]) box(2.0, 0.06, 0.06, M(0xffc107), 0.1, 0.12, s * 0.38, sl);
  sl.position.set(x0 + 1.4, 0, zf - 1.8); sl.rotation.y = 0.3; z.g.add(sl); addColL(x0 + 1.4, zf - 1.8, 2.0, 1.3, 0);
  // reindeer with a red nose
  const rd = new THREE.Group(), br = M(0x8d6e63);
  box(1.0, 0.45, 0.4, br, 0, 0.9, 0, rd); for (const [lx, lz] of [[-0.38, -0.14], [-0.38, 0.14], [0.38, -0.14], [0.38, 0.14]]) box(0.09, 0.7, 0.09, br, lx, 0.35, lz, rd);
  box(0.18, 0.45, 0.18, br, 0.5, 1.2, 0, rd); box(0.36, 0.22, 0.22, br, 0.62, 1.42, 0, rd);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), B(0xff1744)); nose.position.set(0.82, 1.42, 0); rd.add(nose);
  for (const s of [-1, 1]) { box(0.04, 0.35, 0.04, M(0x5d4037), 0.55, 1.7, s * 0.08, rd).rotation.x = s * 0.4; box(0.2, 0.04, 0.04, M(0x5d4037), 0.6, 1.8, s * 0.16, rd); }
  rd.position.set(x1 - 1.5, 0, zf - 1.6); rd.rotation.y = Math.PI * 0.85; z.g.add(rd); addColL(x1 - 1.5, zf - 1.6, 1.2, 1.2, 0);
  // candy-cane fence with an entrance gap
  for (let x = x0; x <= x1 + 0.01; x += 0.7) { if (x > cx - 1.1 && x < cx + 1.1) continue; const p = cyl(0.05, 0.05, 0.9, M(Math.round((x - x0) / 0.7) % 2 ? 0xffffff : 0xd50000), 6, z.m); p.position.set(x, 0.45, zf); }
  box(cx - 1.1 - x0, 0.06, 0.06, M(0xd50000), (x0 + cx - 1.1) / 2, 0.8, zf, z.m); box(x1 - cx - 1.1, 0.06, 0.06, M(0xd50000), (x1 + cx + 1.1) / 2, 0.8, zf, z.m);
  addColL((x0 + cx - 1.1) / 2, zf, cx - 1.1 - x0, 0.3, 0); addColL((x1 + cx + 1.1) / 2, zf, x1 - cx - 1.1, 0.3, 0);
  // trees with twinkling lights
  const L = [];
  xmasTree(z.m, x0 + 0.9, zb + 0.9, 2.6, L); xmasTree(z.m, x1 - 0.9, zb + 0.9, 2.6, L); if (!LOW) { xmasTree(z.m, x0 + 0.5, zf - 0.6, 1.6, L); xmasTree(z.m, x1 - 0.5, zf - 0.6, 1.6, L); }
  GROT.mats = [new THREE.MeshBasicMaterial({ color: 0xffeb3b }), new THREE.MeshBasicMaterial({ color: 0xff1744 })];
  for (const k of [0, 1]) { const pts = L.filter(l => l[3] === k), im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 6, 4), GROT.mats[k], Math.max(1, pts.length)); pts.forEach(([x, y, zz], i) => { mtx.makeTranslation(x, y, zz); im.setMatrixAt(i, mtx); }); z.g.add(im); }
  // arch sign + kids queue
  for (const s of [-1, 1]) { const p = cyl(0.09, 0.09, 3.2, M(0xd50000), 8, z.m); p.position.set(cx + s * 1.25, 1.6, zf + 0.15); }
  const sign = textPanel(3.4, 0.7, "SANTA'S GROTTO", { bg: '#b71c1c', fg: '#fff', sub: '🎅 Ho ho ho! Visits every day until Christmas Eve', px: 0.6 }, 1024); sign.position.set(cx, 3.4, zf + 0.2); z.g.add(sign);
  if (!LOW) for (let k = 0; k < 2; k++) { const kid = buildPerson(); kid.scale.setScalar(0.62); kid.position.set(cx + 0.4 - k * 0.7, 0, zf + 1.2 + k * 0.9); kid.rotation.y = Math.PI; z.g.add(kid); }
  addIL({ pos: V(cx, 1, zb + 3.6), r: 2.6, prio: 2, label: () => '🎅 Visit Santa', use: visitSanta }, 0);
  addIL({ pos: V(x1 - 1.5, 1, zf - 0.6), r: 1.6, prio: 1, label: () => '🦌 Pat the reindeer', use: () => { tone(1200, 0.08, 'sine', 0.05); tone(1600, 0.08, 'sine', 0.05, 0.1); say('🦌 The reindeer nuzzles you. Its nose glows extra bright! ✨'); } }, 0);
  area("SANTA'S GROTTO", x0, zb, x1, zf, '#ffcdd2'); dest("Santa's grotto 🎅", cx, zf + 2.2, 0, 0, 'Zones');
  zoneDone(z);
}
function jingle() { const n = [659, 659, 659, 0, 659, 659, 659, 0, 659, 784, 523, 587, 659]; n.forEach((f, i) => f && tone(f, 0.16, 'triangle', 0.08, i * 0.19)); }
function visitSanta() {
  jingle(); speak('Ho ho ho! Merry Christmas!');
  showInfo('🎅 Santa’s grotto', `<p><b>Santa:</b> “Ho ho ho! Have you been good this year?”</p><div class="drinkGrid"><button data-g="1">😇 Very good!</button><button data-g="2">😅 Mostly…</button></div>`, 'Bye Santa 👋');
  $('#infoB').querySelectorAll('[data-g]').forEach(b => b.onclick = () => {
    const good = b.dataset.g === '1', wishes = ['🚂 A train set', '🧸 A teddy bear', '🎮 A games console', '🚲 A new bike', '📚 Lots of books', '🛒 A toy till!'];
    $('#infoB').innerHTML = `<p><b>Santa:</b> “${good ? 'Splendid! You’re on the nice list! ⭐' : 'Ho ho! Mostly is good enough for me! ⭐'} And what would you like for Christmas?”</p><div class="drinkGrid">${wishes.map((w, i) => `<button data-w="${i}">${w}</button>`).join('')}</div>`;
    $('#infoB').querySelectorAll('[data-w]').forEach(bb => bb.onclick = () => {
      const gift = pick(['🍭 a candy cane', '🖍 a colouring book', '🍫 a chocolate coin', '🧦 some fluffy socks', '🎈 a balloon', '⭐ a shiny sticker']);
      $('#infoB').innerHTML = `<p><b>Santa:</b> “${wishes[+bb.dataset.w].replace(/^\S+ /, '')}? I’ll ask the elves! Here’s a little something for now…”</p><p class="bigGift">🎁</p><p>Santa gives you <b>${gift}</b>! Merry Christmas! 🎄</p>`;
      jingle(); addCoins(1); task('santa'); if (GROT.santa) { GROT.wave = 2; }
    });
  });
}

// ---------- reduced-to-clear shelf + date checking ----------
const RED = { items: [], slots: [], g: null, stations: [] };
let _redTex = null;
function redStickerTex() { return _redTex || (_redTex = canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#ffeb3b'; g.fillRect(0, 0, w, h); g.fillStyle = '#d50000'; g.font = '900 30px Arial'; g.textAlign = 'center'; g.fillText('REDUCED', w / 2, 30); g.fillStyle = '#111'; g.font = 'bold 20px Arial'; g.fillText('TO CLEAR', w / 2, 55); })); }
function reducedDef(base) { return { ...base, name: `REDUCED ${base.name}`, p: Math.max(5, Math.round(base.p * 0.5 / 5) * 5), reduced: true, was: base.p }; }
function buildReduced() {
  const z = mzone('reduced', -40, -16, 5), X0 = -39.0, z0 = -19, z1 = -13;
  box(0.08, 1.75, z1 - z0, M(0xf5f5f5), X0 + 0.42, 0.875, (z0 + z1) / 2, z.m); for (const zz of [z0, z1]) box(0.9, 1.75, 0.06, M(0xe0e0e0), X0, 0.875, zz, z.m); box(0.9, 0.12, z1 - z0, M(0xffeb3b), X0, 0.06, (z0 + z1) / 2, z.m); box(0.1, 2.3, z1 - z0, M(0xffeb3b), X0 + 0.45, 1.15, (z0 + z1) / 2, z.m);
  for (const y of [0.3, 0.8, 1.3]) box(0.95, 0.04, z1 - z0, M(0xbdbdbd), X0 - 0.03, y, (z0 + z1) / 2, z.m);
  addColL(X0, (z0 + z1) / 2, 1.0, z1 - z0, 0);
  const hd = textPanel(z1 - z0, 0.55, 'REDUCED TO CLEAR', { bg: '#ffeb3b', fg: '#d50000', sub: 'Yellow sticker bargains · Today only', subFg: '#111', px: 0.6 }, 1024);
  hd.position.set(X0 - 0.42, 2.05, (z0 + z1) / 2); hd.rotation.y = -Math.PI / 2; z.g.add(hd);
  RED.g = z.g; RED.slots = []; for (const y of [0.32, 0.82, 1.32]) for (let k = 0; k < 4; k++) RED.slots.push(V(X0 - 0.15, y, z0 + 0.8 + k * 1.45));
  for (let k = 0; k < 5; k++) addReduced(reducedDef(pick(PRODUCTS.filter(p => ['dairy', 'bakery', 'meat'].includes(p.cat) && !p.loose))), true);
  addIL({ pos: V(-40.9, 1, -16), r: 2.4, prio: 1, label: () => X.cmode && !X.free ? (RED.items.length ? `🟡 Grab a yellow-sticker bargain (${RED.items.length} left)` : 'Reduced shelf is empty – check back later') : `🟡 Reduced shelf · ${RED.items.length} items (date-check the chillers to add more)`, use: () => {
    if (!X.cmode || X.free) return say('🟡 Date-check the chillers (📅) to find items to reduce – they end up here!', 3000);
    const it = RED.items.shift(); if (!it) return say('All the bargains are gone! 🏃');
    if (!containerOK()) { RED.items.unshift(it); return needContainer(); }
    RED.g.remove(it.mesh); layoutReduced(); addToBag(it.def); say(`🟡 ${it.def.name.replace('REDUCED ', '')} – was ${money(it.def.was)}, now ${money(it.def.p)}!`, 2800);
  } }, 0);
  area('REDUCED', -39.5, -19, -38.5, -13, '#fff59d'); dest('Reduced to clear 🟡', -41.2, -16, 0, -Math.PI / 2, 'Zones');
  zoneDone(z);
}
function addReduced(def, quiet) {
  if (RED.items.length >= RED.slots.length) { const o = RED.items.shift(); RED.g.remove(o.mesh); }
  const m = buildProduct(def); m.scale.setScalar(1.9);
  const st = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: redStickerTex() })); st.position.set(-0.12, Math.max(0.06, (m.userData.height || 0.1) * 0.6), 0); st.rotation.y = -Math.PI / 2; m.add(st);
  RED.g.add(m); RED.items.push({ def, mesh: m }); layoutReduced();
}
function layoutReduced() { RED.items.forEach((it, i) => { const s = RED.slots[i]; it.mesh.position.set(s.x, s.y, s.z); it.mesh.rotation.y = -Math.PI / 2; }); }
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmtDay = off => { const d = new Date(Date.now() + off * 864e5); return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}`; };
function addDateStation(name, pos, cats, lvl = 0) {
  const st = { name, cats, cool: 0 }; RED.stations.push(st);
  const tag = textPanel(0.5, 0.16, '📅 DATE CHECK', { bg: '#ffeb3b', fg: '#111', px: 0.7 }, 256); tag.position.copy(pos); tag.position.y = 1.95 + (lvl ? MZ.y : 0); scene.add(tag); st.tag = tag;
  const it = addI({ pos, r: 1.7, prio: 0.5, label: () => inv.carry && inv.carry !== 'pricegun' ? null : st.cool > 0 ? `📅 ${name} – checked ✔ (again in ${Math.ceil(st.cool)}s)` : `📅 Date-check: ${name}`, use: () => openDateCheck(st) });
  if (lvl !== undefined) it.lvl = lvl;
}
function openDateCheck(st) {
  if (X.cmode && !X.free) return say('📅 Only staff can date-check – try the yellow-sticker shelf near Santa’s grotto! 🟡', 3000);
  if (st.cool > 0) return say(`✔ Already checked – come back in ${Math.ceil(st.cool)}s`);
  const pool = PRODUCTS.filter(p => st.cats.includes(p.cat) && !p.loose && p.p > 30);
  const rows = Array.from({ length: 6 }, () => { const off = pick([-2, -1, 0, 0, 1, 2, 3, 4, 5, 6]); return { def: pick(pool), off, ans: off < 0 ? 'bin' : off <= 1 ? 'reduce' : 'ok', got: null }; });
  const gun = inv.carry === 'pricegun';
  showInfo(`📅 Date check · ${st.name}`, `<p>Today is <b>${fmtDay(0)}</b>. Use-by <b>today or tomorrow</b> → 🟡 reduce · <b>past</b> → 🗑 bin · otherwise ✔ OK.${gun ? ' 🔫 Price gun ready to print yellow stickers!' : ' <small>(Tip: carry the 🔫 price gun for bonus stickers)</small>'}</p>
    <div class="dcList">${rows.map((r, i) => `<div class="dcRow" id="dc${i}"><span><b>${r.def.name}</b><br><small>Use by ${fmtDay(r.off)}</small></span><span class="dcB"><button data-dc="${i}" data-a="ok">✔</button><button data-dc="${i}" data-a="reduce" class="yl">🟡</button><button data-dc="${i}" data-a="bin">🗑</button></span></div>`).join('')}</div><p id="dcSum"></p>`, 'Done');
  $('#infoB').querySelectorAll('[data-dc]').forEach(b => b.onclick = () => {
    const r = rows[+b.dataset.dc]; if (r.got) return; r.got = b.dataset.a; const ok = r.got === r.ans;
    const row = $('#dc' + b.dataset.dc); row.classList.add(ok ? 'good' : 'bad');
    row.querySelector('.dcB').innerHTML = ok ? (r.ans === 'reduce' ? '🟡 Reduced!' : r.ans === 'bin' ? '🗑 Binned' : '✔ OK') : `❌ should be ${{ ok: '✔ OK', reduce: '🟡 reduce', bin: '🗑 bin' }[r.ans]}`;
    if (ok) { tone(r.ans === 'reduce' ? 2400 : 1200, 0.06, 'square', 0.05); if (r.ans === 'reduce') { tone(2400, 0.04, 'square', 0.05, 0.08); addReduced(reducedDef(r.def)); } if (r.ans === 'bin') noise(0.3, 0.05); task('datecheck'); } else sfx.buzz();
    if (rows.every(q => q.got)) {
      const good = rows.filter(q => q.got === q.ans).length, bonus = gun ? rows.filter(q => q.ans === 'reduce' && q.got === 'reduce').length : 0;
      st.cool = 90; addCoins(Math.ceil(good / 2) + bonus);
      $('#dcSum').innerHTML = `<b>${good}/6 correct</b> · +${Math.ceil(good / 2) + bonus} 🪙${bonus ? ` (incl. ${bonus} sticker bonus 🔫)` : ''}<br>🟡 Reduced items are now on the <b>Reduced to clear</b> shelf.`;
    }
  });
}

// ---------- playable toy aisle: RC car, toy train, keyboard & drum ----------
const RCC = { on: false, x: -102.5, z: -49, yaw: 0, v: 0, g: null, wheels: [], snd: 0, b: { x0: -107.2, x1: -100.8, z0: -57.6, z1: -46.6 }, cones: [[-104, -51], [-104, -54], [-102, -52.5], [-106, -52.5]] };
const TOY = { train: null, trainV: 0.8 };
function buildToys74() {
  const z = mzone('toys74', -105, -52, 9);
  // RC car
  const g = new THREE.Group(), body = M(0xd50000);
  box(0.36, 0.09, 0.56, body, 0, 0.11, 0, g); box(0.28, 0.1, 0.24, M(0x212121), 0, 0.2, 0.02, g); box(0.4, 0.03, 0.08, M(0x212121), 0, 0.24, 0.27, g);
  box(0.06, 0.06, 0.02, B(0xfff59d), -0.12, 0.12, -0.29, g); box(0.06, 0.06, 0.02, B(0xfff59d), 0.12, 0.12, -0.29, g);
  const num = textPanel(0.16, 0.12, '7', { bg: '#fff', fg: '#d50000', px: 0.9 }, 64); num.rotation.x = -Math.PI / 2; num.position.set(0, 0.162, -0.12); g.add(num);
  for (const [wx, wz] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) { const w = cyl(0.075, 0.075, 0.07, M(0x111111), 10, g); w.rotation.z = Math.PI / 2; w.position.set(wx, 0.075, wz); RCC.wheels.push(w); }
  const ant = cyl(0.005, 0.005, 0.35, M(0x111111), 4, g); ant.position.set(0.12, 0.38, 0.2);
  g.position.set(RCC.x, 0.01, RCC.z); z.g.add(g); RCC.g = g;
  const cm = M(0xff6d00); for (const [cx, cz] of RCC.cones) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 8), cm); c.position.set(cx, 0.15, cz); z.g.add(c); }
  const rcSign = textPanel(1.5, 0.45, 'RC TEST TRACK', { bg: '#d50000', sub: 'Try me! 🎮', px: 0.6 }, 512); rcSign.position.set(-104, 1.6, -46.3); rcSign.rotation.y = Math.PI; z.g.add(rcSign);
  for (const s of [-1, 1]) box(0.04, 1.4, 0.04, M(0x555555), -104 + s * 0.6, 0.7, -46.3, z.m);
  addIL({ pos: V(-104, 1, -46.2), r: 2.6, prio: 2, label: () => RCC.on ? null : '🎮 Drive the RC car', use: startRC }, 0);
  addI({ posFn: () => player.pos, r: 1, prio: 9, label: () => RCC.on ? '🛑 Stop driving the RC car' : null, use: stopRC });
  // toy train table
  const tt = cyl(1.05, 1.05, 0.06, M(0x2e7d32), 20, z.m); tt.position.set(-108.8, 0.75, -57); const tl = cyl(0.1, 0.1, 0.72, M(0x5d4037), 8, z.m); tl.position.set(-108.8, 0.36, -57);
  const trk = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.03, 4, LOW ? 20 : 40), M(0x795548)); trk.rotation.x = Math.PI / 2; trk.position.set(-108.8, 0.79, -57); z.g.add(trk);
  const tr = new THREE.Group(); tr.position.set(-108.8, 0.8, -57); z.g.add(tr); TOY.train = tr;
  [[0xd50000, 0.16], [0x1565c0, 0.13], [0xffc107, 0.13], [0x43a047, 0.13]].forEach(([c, l], i) => { const a = -i * 0.26; const car = box(0.12, 0.1, l, M(c), Math.cos(a) * 0.75, 0.06, Math.sin(a) * 0.75, tr); car.rotation.y = -a; if (!i) { const ch = cyl(0.025, 0.025, 0.08, M(0x111111), 6, tr); ch.position.set(Math.cos(a) * 0.75, 0.15, Math.sin(a) * 0.75); } });
  const sm = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.4, 8), M(0x8d6e63)); sm.position.set(-108.8, 0.98, -57); z.g.add(sm); const st = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.2, 8), M(0xffffff)); st.position.set(-108.8, 1.22, -57); z.g.add(st);
  addColL(-108.8, -57, 2.1, 2.1, 0);
  addIL({ pos: V(-108.8, 1, -55.4), r: 1.8, prio: 1, label: () => '🚂 Toy train – toot toot!', use: () => { TOY.trainV = TOY.trainV > 1.5 ? 0.8 : TOY.trainV * 1.6; tone(880, 0.25, 'sine', 0.07); tone(740, 0.35, 'sine', 0.07, 0.25); say(`🚂 Toot toot! Train speed ${TOY.trainV > 1.5 ? 'FAST 💨' : 'up'}`); } }, 0);
  // keyboard + drum table
  box(1.6, 0.75, 0.7, M(0x90caf9), -108.8, 0.375, -45.6, z.m); addColL(-108.8, -45.6, 1.7, 0.8, 0);
  const kt = canvasTex(256, 64, (gg, w, h) => { gg.fillStyle = '#fff'; gg.fillRect(0, 0, w, h); gg.fillStyle = '#111'; for (let i = 0; i < 16; i++) { gg.fillRect(i * 16, 0, 1, h); if (![2, 6, 9, 13].includes(i % 14) && i % 7 !== 2 && i % 7 !== 6) gg.fillRect(i * 16 + 11, 0, 9, h * 0.6); } });
  const kb = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.25), [M(0xe53935), M(0xe53935), new THREE.MeshBasicMaterial({ map: kt }), M(0xe53935), M(0xe53935), M(0xe53935)]); kb.position.set(-109.2, 0.78, -45.6); z.g.add(kb);
  const dr = cyl(0.17, 0.17, 0.18, M(0x1e88e5), 12, z.m); dr.position.set(-108.3, 0.84, -45.6); const dt2 = cyl(0.17, 0.17, 0.01, M(0xffffff), 12, z.m); dt2.position.set(-108.3, 0.935, -45.6);
  const duck = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), M(0xffeb3b)); duck.position.set(-108.0, 0.83, -45.45); z.g.add(duck);
  addIL({ pos: V(-109.2, 1, -44.6), r: 1.4, prio: 1, label: () => '🎹 Play the toy keyboard', use: () => { const sc = [523, 587, 659, 698, 784, 880, 988, 1046]; const tune = [0, 2, 4, 5, 4, 2, 0, 7].map(i => sc[i]); tune.forEach((f, i) => tone(f, 0.16, 'square', 0.05, i * 0.18)); say('🎹 Plink plonk! 🎶'); } }, 0);
  addIL({ pos: V(-108.2, 1, -44.6), r: 1.4, prio: 1, label: () => '🥁 Bang the drum & squeak the duck', use: () => { for (let i = 0; i < 6; i++) setTimeout(() => noise(0.08, 0.12), i * 160); tone(1400, 0.12, 'sine', 0.06, 1.0); tone(1700, 0.12, 'sine', 0.06, 1.15); say('🥁 Ba-dum-tss! 🦆 Squeak!'); } }, 0);
  dest('RC car test track 🎮', -104, -45.2, 0, 0, 'Zones');
  zoneDone(z);
}
function startRC() {
  if (X.drone) return; RCC.on = true; RCC.v = 0; RCC.saved = { x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch };
  tone(400, 0.1, 'square', 0.05); tone(800, 0.1, 'square', 0.05, 0.1); say('🎮 Joystick / WASD to drive · knock the balls about! Tap 🛑 to stop', 3600); task('rc');
}
function stopRC() { RCC.on = false; tone(600, 0.1, 'square', 0.05); tone(300, 0.12, 'square', 0.05, 0.1); if (RCC.saved) { player.yaw = RCC.saved.yaw; player.pitch = RCC.saved.pitch; } }
const _rcFwd = new THREE.Vector3();
function driveRC(dt) {
  const k = player.keys; let fx = -player.joy.y, sx = player.joy.x;
  if (k.KeyW || k.ArrowUp) fx += 1; if (k.KeyS || k.ArrowDown) fx -= 1; if (k.KeyD || k.ArrowRight) sx += 1; if (k.KeyA || k.ArrowLeft) sx -= 1;
  fx = clamp(fx, -1, 1); sx = clamp(sx, -1, 1); const st = Math.min(dt, 0.05);
  RCC.v += (fx * (k.ShiftLeft ? 4.5 : 3.2) - RCC.v) * Math.min(1, st * 2.5);
  RCC.yaw -= sx * 2.6 * st * Math.sign(RCC.v || 1) * Math.min(1, Math.abs(RCC.v) / 1.2 + 0.25);
  const fwX = -Math.sin(RCC.yaw), fwZ = -Math.cos(RCC.yaw); RCC.x += fwX * RCC.v * st; RCC.z += fwZ * RCC.v * st;
  const b = RCC.b; if (RCC.x < b.x0 || RCC.x > b.x1 || RCC.z < b.z0 || RCC.z > b.z1) { RCC.x = clamp(RCC.x, b.x0, b.x1); RCC.z = clamp(RCC.z, b.z0, b.z1); RCC.v *= -0.4; tone(160, 0.08, 'square', 0.05); }
  for (const [cx, cz] of RCC.cones) { const dx = RCC.x - cx, dz = RCC.z - cz, d = Math.hypot(dx, dz); if (d < 0.32) { RCC.x = cx + dx / d * 0.32; RCC.z = cz + dz / d * 0.32; RCC.v *= 0.6; } }
  for (const bl of MEGA.balls) { const dx = bl.x - RCC.x, dz = bl.z - RCC.z, d = Math.hypot(dx, dz); if (d < 0.5 && bl.y < 0.6 && d > 0.01) { bl.vx = dx / d * (Math.abs(RCC.v) + 1); bl.vz = dz / d * (Math.abs(RCC.v) + 1); bl.vy = 2.5; tone(320, 0.06, 'sine', 0.05); } }
  RCC.g.position.set(RCC.x, 0.01, RCC.z); RCC.g.rotation.y = RCC.yaw; for (const w of RCC.wheels) w.rotation.x -= RCC.v * st * 12;
  RCC.snd -= st; if (RCC.snd <= 0 && Math.abs(RCC.v) > 0.2) { RCC.snd = 0.12; tone(140 + Math.abs(RCC.v) * 70, 0.11, 'sawtooth', 0.012); }
  camera.position.set(RCC.x - fwX * 1.5, 0.95, RCC.z - fwZ * 1.5); _rcFwd.set(RCC.x + fwX * 0.8, 0.15, RCC.z + fwZ * 0.8); camera.lookAt(_rcFwd);
}
const _uw74 = updateWalk;
updateWalk = function (dt) { if (RCC.on && !X.drone) return driveRC(dt); return _uw74(dt); };

// ---------- staff break room & manager's office (mezzanine, STAFF ONLY) ----------
const CLK = { in: null, vend: null };
function staffOnly() { return X.cmode && !X.free; }
function buildStaffRoom() {
  const z = mzone('staffroom', -48, -55, 11, 1), wall = M(0xdfe3e8), H = 2.8, zf = -47;
  const W = (x0, x1, zz) => { box(x1 - x0, H, 0.2, wall, (x0 + x1) / 2, H / 2, zz, z.m); addColL((x0 + x1) / 2, zz, x1 - x0, 0.3, 1); };
  const Wz = (xx, z0, z1) => { box(0.2, H, z1 - z0, wall, xx, H / 2, (z0 + z1) / 2, z.m); addColL(xx, (z0 + z1) / 2, 0.3, z1 - z0, 1); };
  W(-57.2, -50.6, zf); W(-48.9, -38.4, zf); Wz(-57.2, -62, zf); Wz(-46, -62, -50.2); Wz(-46, -48.4, zf);
  box(1.7, 0.5, 0.2, wall, -49.75, H - 0.25, zf, z.m);
  box(18.8, 0.02, 15, M(0x8d9aa5), -47.8, 0.012, -54.5, z.m);
  // door: shut for shoppers
  const door = box(1.6, 2.25, 0.06, M(0x546e7a), -49.75, 1.125, zf, z.g); CLK.door = door;
  colliders.push({ x0: -50.6, x1: -48.9, z0: zf - 0.15, z1: zf + 0.15, lvl: 1, active: staffOnly });
  const so = textPanel(1.3, 0.3, 'STAFF ONLY', { bg: '#c62828', px: 0.7 }, 256); so.position.set(-49.75, 2.05, zf + 0.12); z.g.add(so);
  const bn = textPanel(2.4, 0.4, '☕ BREAK ROOM · OFFICE', { bg: '#0b1f5c', px: 0.6 }, 512); bn.position.set(-53.8, 2.35, zf + 0.12); z.g.add(bn);
  // clock-in machine (landing side)
  box(0.45, 0.6, 0.18, M(0x37474f), -52.6, 1.45, zf + 0.2, z.m); box(0.32, 0.14, 0.02, B(0x76ff03), -52.6, 1.6, zf + 0.3, z.m); box(0.1, 0.3, 0.05, M(0xffe082), -52.3, 1.35, zf + 0.32, z.m);
  const ck = textPanel(0.55, 0.14, '⏰ CLOCK IN / OUT', { bg: '#111', fg: '#76ff03', px: 0.7 }, 256); ck.position.set(-52.6, 1.88, zf + 0.12); z.g.add(ck);
  addIL({ pos: V(-52.6, 1, zf + 1.1), r: 1.7, prio: 1, label: () => staffOnly() ? null : CLK.in ? '⏰ Clock OUT (end your shift)' : '⏰ Clock IN for your shift', use: clockInOut }, 1);
  addIL({ pos: V(-49.75, 1, zf + 1.0), r: 1.5, label: () => staffOnly() ? '🚫 Staff only – sorry, no customers past here!' : null, use: () => say('🚫 STAFF ONLY – the toilets and café are this way 👉') }, 1);
  // break room
  box(1.6, 0.05, 0.9, M(0xffffff), -52.5, 0.74, -56, z.m); const tl = cyl(0.06, 0.06, 0.72, M(0x777777), 8, z.m); tl.position.set(-52.5, 0.36, -56);
  for (const [dx, dz] of [[-0.6, -0.75], [0.6, -0.75], [-0.6, 0.75], [0.6, 0.75]]) { box(0.42, 0.05, 0.42, M(0x1e88e5), -52.5 + dx, 0.45, -56 + dz, z.m); box(0.42, 0.45, 0.05, M(0x1e88e5), -52.5 + dx, 0.7, -56 + dz + Math.sign(dz) * 0.2, z.m); }
  addColL(-52.5, -56, 2.0, 2.2, 1);
  const mug = cyl(0.04, 0.035, 0.09, M(0xffc20e), 8, z.m); mug.position.set(-52.2, 0.81, -55.9);
  box(2.6, 0.42, 0.8, M(0x5d4037), -53, 0.25, -61.4, z.m); box(2.6, 0.6, 0.18, M(0x6d4c41), -53, 0.6, -61.8, z.m); addColL(-53, -61.4, 2.7, 0.9, 1);
  for (let k = 0; k < 5; k++) { box(0.45, 1.9, 0.5, M(k % 2 ? 0x90a4ae : 0x78909c), -56.8, 0.95, -60.6 + k * 0.5, z.m); box(0.02, 0.12, 0.02, M(0x222222), -56.55, 1.1, -60.45 + k * 0.5, z.m); }
  addColL(-56.8, -59.6, 0.6, 2.6, 1);
  box(2.4, 0.9, 0.6, M(0xeceff1), -48.4, 0.45, -61.6, z.m); box(0.5, 0.3, 0.35, M(0x212121), -47.6, 1.05, -61.6, z.m); const kt = cyl(0.09, 0.1, 0.22, M(0xbdbdbd), 10, z.m); kt.position.set(-49.1, 1.01, -61.6); addColL(-48.4, -61.6, 2.5, 0.7, 1);
  const nb = textPanel(1.4, 0.9, 'NOTICEBOARD', { bg: '#a1887f', sub: 'Rota · Christmas party 🎉 · Cake Friday 🍰', px: 0.35 }, 512); nb.position.set(-46.12, 1.6, -55); nb.rotation.y = -Math.PI / 2; z.g.add(nb);
  if (!LOW) { const sp = buildPerson(); sp.position.set(-53.4, -0.35, -61.1); z.g.add(sp); const sp2 = buildPerson(); sp2.position.set(-51.9, -0.35, -56.75); sp2.rotation.y = Math.PI; z.g.add(sp2); }
  const clk = textPanel(0.5, 0.5, '🕒', { bg: '#ffffff', fg: '#111', px: 0.8 }, 128); clk.position.set(-52.5, 2.2, -61.88); z.g.add(clk);
  // vending machine
  const vt = canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); const cs = ['#e53935', '#fdd835', '#1e88e5', '#43a047', '#8e24aa', '#ff7043']; for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) { g.fillStyle = '#333'; g.fillRect(6 + c * 30, 10 + r * 46, 26, 40); g.fillStyle = cs[(r + c) % 6]; g.fillRect(10 + c * 30, 16 + r * 46, 18, 26); g.fillStyle = '#aaa'; g.fillRect(8 + c * 30, 44 + r * 46, 22, 3); } });
  const vm = new THREE.Group(); box(0.9, 1.9, 0.8, M(0xc62828), 0, 0.95, 0, vm); const win = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 1.3), new THREE.MeshBasicMaterial({ map: vt })); win.position.set(-0.1, 1.15, 0.401); vm.add(win);
  box(0.16, 0.6, 0.02, M(0x212121), 0.3, 1.2, 0.41, vm); box(0.5, 0.16, 0.04, M(0x111111), -0.1, 0.3, 0.41, vm);
  const vl = textPanel(0.8, 0.16, 'SNACKS & DRINKS', { bg: '#fff', fg: '#c62828', px: 0.7 }, 256); vl.position.set(0, 1.97, 0.41); vm.add(vl);
  vm.position.set(-56.6, 0, -52.4); vm.rotation.y = Math.PI / 2; z.g.add(vm); addColL(-56.6, -52.4, 0.9, 1.0, 1); CLK.vm = vm;
  addIL({ pos: V(-55.5, 1, -52.4), r: 1.6, prio: 1, label: () => '🥤 Vending machine', use: openVending }, 1);
  addIL({ pos: V(-48.4, 1, -60.6), r: 1.5, label: () => '☕ Make a brew', use: () => { noise(1.5, 0.03); setTimeout(() => { tone(900, 0.3, 'sine', 0.04); say('☕ Proper builder’s tea. Ahh. 😌'); task('kettle'); }, 1500); } }, 1);
  addIL({ pos: V(-53, 1, -60.4), r: 1.6, label: () => '🛋 Sit on the sofa for a breather', use: () => say('🛋 Feet up for a minute… back to it! 💪') }, 1);
  // manager's office
  box(1.8, 0.75, 0.8, M(0x8d6e63), -42.2, 0.375, -57.5, z.m); addColL(-42.2, -57.5, 1.9, 0.9, 1);
  const pc = canvasTex(256, 160, () => {}); CLK.pcT = pc; drawOfficePC();
  box(0.6, 0.4, 0.04, M(0x111111), -42.2, 1.0, -57.75, z.m); const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshBasicMaterial({ map: pc })); scr.position.set(-42.2, 1.0, -57.72); z.g.add(scr);
  box(0.5, 0.06, 0.5, M(0x263238), -42.2, 0.5, -56.6, z.m); box(0.5, 0.6, 0.06, M(0x263238), -42.2, 0.85, -56.35, z.m);
  box(0.8, 0.9, 0.7, M(0x616161), -39.2, 0.45, -61.2, z.m); const dial = cyl(0.09, 0.09, 0.03, M(0xbdbdbd), 12, z.m); dial.rotation.x = Math.PI / 2; dial.position.set(-39.2, 0.55, -60.84); addColL(-39.2, -61.2, 0.9, 0.8, 1);
  for (let k = 0; k < 2; k++) { box(0.5, 1.3, 0.6, M(0x9e9e9e), -45.4, 0.65, -60.8 + k * 0.62, z.m); } addColL(-45.4, -60.5, 0.6, 1.3, 1);
  const of = textPanel(1.2, 0.26, 'MANAGER', { bg: '#0b1f5c', px: 0.7 }, 256); of.position.set(-45.88, 2.1, -49.3); of.rotation.y = Math.PI / 2; z.g.add(of);
  addIL({ pos: V(-42.2, 1, -55.8), r: 1.6, prio: 1, label: () => '🖥 Check today’s store figures', use: () => { drawOfficePC(); showInfo('🖥 Store figures · today', `<p>👥 Customers served: <b>${S.stats.served}</b><br>📦 Items scanned: <b>${S.stats.scanned}</b><br>🎟 Coupons taken: <b>${V74.coupons}</b><br>💷 Cash in Till 3 drawer: <b>${money(PICK.drawer)}</b><br>🟡 Yellow-sticker items: <b>${RED.items.length}</b><br>🪙 Your coins: <b>${X.coins}</b></p>`); } }, 1);
  addIL({ pos: V(-39.8, 1, -59.9), r: 1.4, label: () => '🔒 The safe (time-locked)', use: () => { tone(300, 0.05, 'square', 0.05); tone(300, 0.05, 'square', 0.05, 0.12); say('🔒 Time-locked. Even the manager has to wait 10 minutes! ⏳'); } }, 1);
  area('STAFF ROOM', -57.2, -62, -46, -47, '#cfd8dc', 1); area('OFFICE', -46, -62, -38.4, -47, '#b0bec5', 1);
  dest('Staff room & clock-in ⏰', -52.6, -45.4, 1, Math.PI, 'Upstairs');
  zoneDone(z);
}
function drawOfficePC() {
  const t = CLK.pcT; if (!t) return; const g = t.userData.g || t.image.getContext('2d'), w = 256, h = 160;
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc20e'; g.font = 'bold 18px Arial'; g.fillText('STORE 0427 · TODAY', 10, 24);
  g.fillStyle = '#fff'; g.font = '15px Arial'; g.fillText(`Served: ${S.stats.served}`, 10, 54); g.fillText(`Scanned: ${S.stats.scanned}`, 10, 78); g.fillText(`Coupons: ${V74.coupons}`, 10, 102); g.fillText(`Drawer: ${money(PICK.drawer)}`, 10, 126);
  g.fillStyle = '#76ff03'; for (let i = 0; i < 6; i++) g.fillRect(150 + i * 16, 140 - (20 + ((i * 37) % 70)), 10, 20 + ((i * 37) % 70)); t.needsUpdate = true;
}
const hhmm = d => d.toTimeString().slice(0, 5);
function clockInOut() {
  tone(1500, 0.05, 'square', 0.05); noise(0.15, 0.05);
  if (!CLK.in) {
    CLK.in = new Date();
    showInfo('⏰ Clocked IN', `<div class="timecard"><b>TIMECARD · DOMINIK</b><br>Store 0427 · ${CLK.in.toLocaleDateString('en-GB')}<br>IN&nbsp;&nbsp; <b>${hhmm(CLK.in)}</b><br>OUT&nbsp; --:--</div><p>Have a good shift! Clock out here when you’re done to get paid 🪙</p>`);
    return;
  }
  const out = new Date(), secs = Math.max(1, Math.round((out - CLK.in) / 1000)), pay = Math.min(20, Math.max(1, Math.floor(secs / 30)));
  showInfo('⏰ Clocked OUT', `<div class="timecard"><b>TIMECARD · DOMINIK</b><br>Store 0427 · ${out.toLocaleDateString('en-GB')}<br>IN&nbsp;&nbsp; <b>${hhmm(CLK.in)}</b><br>OUT&nbsp; <b>${hhmm(out)}</b><br>Shift: ${Math.floor(secs / 60)}m ${secs % 60}s</div><p>Wages: <b>+${pay} 🪙</b> · Thanks for your hard work! 👏</p>`);
  CLK.in = null; addCoins(pay); task('clock');
}
const VEND = [['Ready Salted Crisps', '🥔', 0xfdd835], ['Choc Bar', '🍫', 0x6d4c41], ['Cola', '🥤', 0xc62828], ['Still Water', '💧', 0x4fc3f7], ['Flapjack', '🍪', 0xd7a65f], ['Orange Juice', '🍊', 0xff9800]];
function openVending() {
  const cust = X.cmode && !X.free;
  showInfo('🥤 Vending machine', `<p>${cust ? 'Pay from your wallet – 80p each.' : 'Staff price: 1 🪙 each.'}</p><div class="drinkGrid">${VEND.map(([n, e], i) => `<button data-v="${i}">${e} ${n}<br><b>${cust ? '80p' : '1 🪙'}</b></button>`).join('')}</div>`, 'Close');
  $('#infoB').querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
    const [n, e, c] = VEND[+b.dataset.v];
    if (cust) { if (CUST.wallet < 80) return say('💸 Not enough money'); CUST.wallet -= 80; } else { if (X.coins < 1) return say('🪙 Not enough coins – do some tasks!'); addCoins(-1); }
    closeModal(); S.paused = false; tone(600, 0.3, 'sawtooth', 0.02); vendDrop(c);
    setTimeout(() => { noise(0.2, 0.08); say(`${e} *clunk* – ${n}. Enjoy your break!`, 2600); }, 900);
  });
}
function vendDrop(col) {
  if (!CLK.vm) return; const m = box(0.12, 0.16, 0.06, M(col), -0.15 + rand(-0.15, 0.15), 1.5, 0.3, CLK.vm);
  tween(0.8, k => { m.position.y = 1.5 - k * k * 1.2; m.rotation.z = k * 2; }, () => setTimeout(() => CLK.vm.remove(m), 1500));
}

// ---------- price gun: printed labels pop on the shelf + a second gun by the reduced shelf ----------
const _relabel74 = relabel;
relabel = function (def) {
  _relabel74(def);
  if (!target || !target.pos) return;
  const red = !!def.reduced, p = textPanel(0.26, 0.1, red ? `REDUCED ${money(def.p)}` : def.loose ? `${money(def.perKg)}/kg` : money(def.p), { bg: red ? '#ffeb3b' : '#fff', fg: red ? '#d50000' : '#111', px: 0.75 }, 128);
  p.material.transparent = true; p.position.set(target.pos.x, (target.lvl ? MZ.y : 0) + 1.25, target.pos.z); p.lookAt(camera.position.x, p.position.y, camera.position.z); scene.add(p);
  tween(2.4, k => { p.position.y += 0.002; p.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3; }, () => scene.remove(p));
};
function buildGun2() {
  const z = mzone('gun2', -40, -11.5, 3);
  box(0.5, 1.0, 0.5, M(0x0b1f5c), -39.2, 0.5, -11.6, z.m); addColL(-39.2, -11.6, 0.6, 0.6, 0);
  const gun = new THREE.Group(); box(0.07, 0.09, 0.2, M(0xffc20e), 0, 0, 0, gun); box(0.05, 0.12, 0.05, M(0x333333), 0, -0.07, 0.06, gun); gun.position.set(-39.2, 1.1, -11.6); gun.rotation.y = 0.6; z.g.add(gun); world.gun2 = gun;
  const l = textPanel(0.5, 0.12, 'PRICE GUN', { bg: '#ffc20e', fg: '#0b1f5c', px: 0.7 }, 128); l.position.set(-39.2, 0.8, -11.3 - 0.05); l.rotation.y = -Math.PI / 2; l.position.x = -39.47; z.g.add(l);
  addIL({ pos: V(-40.2, 1, -11.6), r: 1.4, label: () => staffOnly() ? null : inv.carry === 'pricegun' ? 'Put the price gun back' : inv.carry ? null : 'Take the price gun 🔫', use: () => {
    if (inv.carry === 'pricegun') return dropCarry();
    gun.visible = false; X.gun2Out = true; takeCarry('pricegun', camTool('pricegun')); say('🔫 Price gun! Tap shelf products to print labels · use it while date-checking for yellow stickers 🟡', 3200);
  } }, 0);
  zoneDone(z);
}
const _dropCarry74 = dropCarry;
dropCarry = function (...a) { const was = inv.carry; const r = _dropCarry74(...a); if (was === 'pricegun' && X.gun2Out && inv.carry !== 'pricegun') { X.gun2Out = false; if (world.gun2) world.gun2.visible = true; } return r; };

// ---------- v7.4 wiring ----------
TASKS.push(['coupon', 'Accept 3 coupons or vouchers', 3, 10], ['pickup', 'Do a manager cash pickup', 1, 10], ['datecheck', 'Date-check 10 items correctly', 10, 15],
  ['santa', 'Visit Santa in his grotto', 1, 5], ['rc', 'Drive the RC car in the toy aisle', 1, 5], ['clock', 'Clock in and out of a shift', 1, 5]);
TRV.speed = 1.45;
buildPickMix(); buildGrotto(); buildReduced(); buildToys74(); buildStaffRoom(); buildGun2();
addDateStation('Dairy chiller', V(STORE.x1 - 1.8, 1, -25), ['dairy', 'meat']);
addDateStation('Fresh & chilled', V(EX.x1 - 1.7, 1, -9.5), ['dairy', 'meat']);
addDateStation('Aisle 38 · Dairy & eggs', V(-69.3, 1, -17.2), ['dairy']);
addDateStation('In-store bakery', V(-104, 1, -31.2), ['bakery']);
buildMapCanvas();
const _umV74 = updateMore;
updateMore = dt => {
  _umV74(dt);
  updatePickup(dt);
  GROT.t += dt; if (GROT.mats && GROT.t > 0.45) { GROT.t = 0; const c = GROT.mats[0].color.getHex(); GROT.mats[0].color.setHex(GROT.mats[1].color.getHex()); GROT.mats[1].color.setHex(c); }
  if (GROT.santa) { const sa = GROT.santa; sa.rotation.y = Math.sin(now() / 1400) * 0.15; if (GROT.wave > 0) { GROT.wave -= dt; sa.position.y = 0.08 + Math.abs(Math.sin(GROT.wave * 8)) * 0.06; } }
  for (const st of RED.stations) if (st.cool > 0) st.cool -= dt;
  if (TOY.train && TOY.train.parent && TOY.train.parent.visible) TOY.train.rotation.y -= dt * TOY.trainV;
  if (CLK.door) CLK.door.visible = staffOnly();
  if (PICK.chip) PICK.chip.classList.toggle('hidden', !PICK.pending || S.mode === 'walk' || !!S.modal);
};
Object.assign(window.__game, { startCustomer, custTill, dropCarry, v74: { V74, PICK, RED, RC: RCC, CLK, GROT, VOUCH, TRV, couponDef, COUPONS, openPickup, pickupRequest, openPickMix, visitSanta, openDateCheck, startRC, stopRC, openVending, clockInOut, addReduced, reducedDef, walk: dt => updateWalk(dt), scan: it => doScan(it), current: () => current() } });

// ======================= v7.5 · outside life, events, store money =======================
const V75 = { npcs: [], fx: [], marks: [] };
// simple path-walking helper for people
function walkNPC(m, path, sp = 1.4, done) { const n = { m, path: path.map(p => p.clone ? p.clone() : V(p[0], 0, p[1])), sp, done }; V75.npcs.push(n); return n; }
function updateNPCs(dt) {
  for (let i = V75.npcs.length - 1; i >= 0; i--) {
    const n = V75.npcs[i], m = n.m, t = n.path[0];
    if (!t) { animLimbs(m, false); V75.npcs.splice(i, 1); if (n.done) n.done(); continue; }
    const dx = t.x - m.position.x, dz = t.z - m.position.z, d = Math.hypot(dx, dz), st = n.sp * Math.min(dt, 0.05);
    if (d <= st) { m.position.x = t.x; m.position.z = t.z; n.path.shift(); } else { m.position.x += dx / d * st; m.position.z += dz / d * st; m.rotation.y = Math.atan2(dx, dz); }
    animLimbs(m, true);
  }
}
const stopNPC = m => { const i = V75.npcs.findIndex(n => n.m === m); if (i >= 0) V75.npcs.splice(i, 1); };
function personWith(kind) {
  const p = buildPerson();
  if (kind === 'police') { box(0.41, 0.5, 0.25, M(0xdfff00), 0, 1.12, 0, p); box(0.42, 0.05, 0.26, M(0xc0c0c0), 0, 1.0, 0, p); const h = cyl(0.13, 0.13, 0.1, M(0x111111), 12, p); h.position.y = 1.72; const pk = box(0.22, 0.02, 0.12, M(0x111111), 0, 1.67, 0.1, p); }
  if (kind === 'thief') { const t = canvasTex(64, 64, (g, w, h) => { for (let y = 0; y < h; y += 10) { g.fillStyle = (y / 10) % 2 ? '#111' : '#fff'; g.fillRect(0, y, w, 10); } }); const s = new THREE.MeshLambertMaterial({ map: t }); const b = box(0.4, 0.62, 0.24, s, 0, 1.1, 0, p); const cap = cyl(0.13, 0.13, 0.08, M(0x111111), 10, p); cap.position.y = 1.68; const bag = box(0.35, 0.35, 0.2, M(0xffc20e), 0.3, 0.85, -0.12, p); p.userData.bag = bag; }
  if (kind === 'hivis') box(0.41, 0.5, 0.25, M(0xff9100), 0, 1.12, 0, p);
  return p;
}
const flashers = []; // {meshes, on, t}
function flashLights(arr, on) { arr.forEach(m => m.visible = on); }
// tannoy announcement with chime
function announce(msg, ms = 4200) {
  ac(); tone(659, 0.35, 'sine', 0.12); tone(523, 0.5, 'sine', 0.12, 0.38);
  setTimeout(() => speak(msg), 900); say('📢 “' + msg + '”', ms);
}

// ---------- store money (takings fund) + store upgrades ----------
X.fund = LS('fund') ?? 15000;
const saveFund = () => SS('fund', X.fund);
function addFund(p, why) { X.fund = Math.max(0, Math.round(X.fund + p)); saveFund(); if (why && p > 0) V75.lastFund = why; }
const _completeSale75 = completeSale; completeSale = function (c) { if (c && c.total$) addFund(c.total$, 'sale'); return _completeSale75(c); };
const _custPaid75 = custPaid; custPaid = function (where, by, lines, ...a) { addFund(lines.reduce((s, l) => s + l.price, 0), 'shop'); return _custPaid75(where, by, lines, ...a); };
const STORE_UP = [
  { id: 's_fountain', name: '⛲ Fountain by the entrance', cost: 20000 },
  { id: 's_tree', name: '🎄 Giant Christmas tree outside', cost: 25000 },
  { id: 's_ice', name: '🍦 Ice cream van in the car park', cost: 15000 },
  { id: 's_ev', name: '🔌 EV chargers in the overflow bays', cost: 30000 },
  { id: 's_play', name: '🛝 Kids’ play area', cost: 35000 },
  { id: 's_flowers', name: '🌷 Flower beds & benches', cost: 10000 },
];
const SU = {};
const _renderShop75 = renderShop;
renderShop = function () {
  _renderShop75();
  $('#tabShop').insertAdjacentHTML('beforeend', `<h3 class="suHead">🏬 Store upgrades</h3><div class="coinsTop fundTop">💷 Store takings: <b>${money(X.fund)}</b></div>` + STORE_UP.map(u => {
    const own = X.owned[u.id];
    return `<div class="shopItem"><span class="t">${u.name}<small>${own ? 'Built ✔ – go and see it!' : 'paid from store takings'}</small></span>${own ? `<button class="eq" data-sut="${u.id}">${X.equip[u.id] === false ? 'HIDDEN' : 'SHOWN'}</button>` : `<button data-sub="${u.id}" ${X.fund < u.cost ? 'disabled' : ''}>💷 ${money(u.cost).replace('.00', '')}</button>`}</div>`;
  }).join('') + '<p class="fine">Takings come from sales, Click &amp; Collect orders and parking. Spend them to improve the store!</p>');
};
$('#tabShop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sub) { const u = STORE_UP.find(u => u.id === b.dataset.sub); if (X.fund < u.cost) return; addFund(-u.cost); X.owned[u.id] = 1; X.equip[u.id] = true; saveProg(); applyStoreUps(); sfx.till(); say(`🏗 Built: ${u.name}! Go and have a look 👀`, 3000); renderShop(); }
  if (b.dataset.sut) { X.equip[b.dataset.sut] = X.equip[b.dataset.sut] === false; saveProg(); applyStoreUps(); renderShop(); }
});
function applyStoreUps() { for (const u of STORE_UP) if (SU[u.id]) SU[u.id].visible = !!X.owned[u.id] && X.equip[u.id] !== false; }
function buildStoreUps() {
  // fountain
  let g = new THREE.Group(); SU.s_fountain = g;
  const bas = cyl(1.3, 1.4, 0.45, M(0xbdbdbd), 20, g); bas.position.y = 0.22; const wat = cyl(1.18, 1.18, 0.05, new THREE.MeshBasicMaterial({ color: 0x4fc3f7 }), 20, g); wat.position.y = 0.44;
  const col = cyl(0.12, 0.16, 1.1, M(0xbdbdbd), 10, g); col.position.y = 0.9; const top = cyl(0.5, 0.3, 0.15, M(0xbdbdbd), 14, g); top.position.y = 1.45;
  const jet = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xb3e5fc, transparent: true, opacity: 0.6 })); jet.position.y = 1.85; jet.rotation.x = Math.PI; g.add(jet); SU.jet = jet;
  g.position.set(14, 0, 7.4); scene.add(g); colliders.push({ x0: 12.6, x1: 15.4, z0: 6, z1: 8.8, active: () => g.visible });
  addI({ pos: V(14, 1, 8.9), r: 2, label: () => g.visible ? '🪙 Throw a penny in the fountain' : null, use: () => { tone(1800, 0.05, 'sine', 0.06); setTimeout(() => noise(0.2, 0.05), 400); say('🪙 Plop! You make a wish… ✨'); } });
  // giant tree
  g = new THREE.Group(); SU.s_tree = g; xmasTree(g, 0, 0, 9, null);
  const L = []; for (let k = 0; k < 60; k++) { const a = k * 1.3, yy = 0.8 + (k / 60) * 7.4, rr = 3.6 * (1 - k / 66); L.push([Math.cos(a) * rr, yy, Math.sin(a) * rr]); }
  const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffeb3b }), L.length); L.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); lm.setMatrixAt(i, mtx); lm.setColorAt(i, tmpC.setHex(pick([0xffeb3b, 0xff1744, 0x00e5ff, 0x76ff03]))); }); g.add(lm);
  g.position.set(-100, 0, 11); scene.add(g); colliders.push({ x0: -101.5, x1: -98.5, z0: 9.5, z1: 12.5, active: () => g.visible });
  // ice cream van
  g = new THREE.Group(); SU.s_ice = g;
  box(2.2, 2.4, 5, M(0xfce4ec), 0, 1.5, 0, g); box(2.22, 0.5, 5.02, M(0x80deea), 0, 0.55, 0, g); box(2.0, 1.1, 1.2, M(0xfce4ec), 0, 1.0, 3.0, g); box(1.9, 0.6, 0.05, M(0x223040), 0, 1.5, 3.62, g);
  box(0.05, 0.9, 2.2, M(0x37474f), 1.12, 1.9, -0.6, g); const cone = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 10), M(0xd7a65f)); cone.position.set(0, 3.3, -1.5); cone.rotation.x = Math.PI; g.add(cone); const sc = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 8), M(0xf8bbd0)); sc.position.set(0, 3.85, -1.5); g.add(sc);
  const it = textPanel(2.6, 0.5, 'ICE CREAM 🍦', { bg: '#ec407a', px: 0.7 }, 512); it.position.set(1.13, 2.7, 0); it.rotation.y = Math.PI / 2; g.add(it);
  for (const [x, z] of [[-1, 1.8], [1, 1.8], [-1, -1.8], [1, -1.8]]) { const w = cyl(0.38, 0.38, 0.25, M(0x111111), 12, g); w.rotation.z = Math.PI / 2; w.position.set(x, 0.38, z); }
  g.position.set(-17, 0, 67); scene.add(g); colliders.push({ x0: -18.2, x1: -15.8, z0: 64.2, z1: 70, active: () => g.visible });
  addI({ pos: V(-15, 1, 66.4), r: 2.2, label: () => g.visible ? '🍦 Buy an ice cream (99p)' : null, use: () => { if (X.cmode && !X.free) { if (CUST.wallet < 99) return say('💸 Not enough money'); CUST.wallet -= 99; } addFund(99); const f = pick(['🍦 Vanilla with a flake', '🍓 Strawberry swirl', '🍫 Double choc', '🍋 Lemon sorbet']); [784, 659, 523, 659, 784, 1046].forEach((n, i) => tone(n, 0.14, 'triangle', 0.06, i * 0.15)); say(`${f} – brrr, in November! 🥶😄`, 3000); } });
  // EV chargers
  g = new THREE.Group(); SU.s_ev = g;
  for (let k = 0; k < 4; k++) { const x = -38.7 + k * 2.6; box(0.4, 1.5, 0.3, M(0xeceff1), x, 0.75, 62.6, g); box(0.3, 0.2, 0.02, B(0x00e676), x, 1.25, 62.76, g); const cb = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 4, 10), M(0x111111)); cb.position.set(x + 0.25, 0.8, 62.8); g.add(cb); }
  const evs = textPanel(2.4, 0.4, '🔌 EV CHARGING', { bg: '#00c853', px: 0.65 }, 512); evs.position.set(-34.8, 2.2, 62.6); g.add(evs);
  scene.add(g);
  addI({ pos: V(-34.8, 1, 63.8), r: 3, label: () => g.visible ? '🔌 Check the EV chargers' : null, use: () => say('🔌 All 4 chargers working – 7kW of free electricity for shoppers ⚡') });
  // play area
  g = new THREE.Group(); SU.s_play = g;
  box(9, 0.04, 6, M(0x43a047), 0, 0.02, 0, g);
  for (let x = -4.5; x <= 4.5; x += 1.5) { box(0.08, 0.9, 0.08, M(0xffc107), x, 0.45, -3, g); box(0.08, 0.9, 0.08, M(0xffc107), x, 0.45, 3, g); }
  box(9, 0.06, 0.06, M(0xffc107), 0, 0.85, -3, g); box(9, 0.06, 0.06, M(0xffc107), 0, 0.85, 3, g);
  box(1.2, 1.6, 1.2, M(0xe53935), -2.5, 0.8, 0, g); const sl = box(0.8, 0.08, 2.6, M(0x1e88e5), -2.5, 0.85, 1.6, g); sl.rotation.x = 0.55;
  for (const s of [-1, 1]) box(0.1, 2.0, 0.1, M(0xff7043), 2 + s * 1.2, 1.0, 0, g); box(2.5, 0.1, 0.1, M(0xff7043), 2, 2.0, 0, g);
  const sw = new THREE.Group(); box(0.02, 1.2, 0.02, M(0x555555), -0.18, -0.6, 0, sw); box(0.02, 1.2, 0.02, M(0x555555), 0.18, -0.6, 0, sw); box(0.45, 0.05, 0.2, M(0x111111), 0, -1.2, 0, sw); sw.position.set(2, 1.95, 0); g.add(sw); SU.swing = sw;
  const ps = textPanel(2.2, 0.4, '🛝 PLAY AREA', { bg: '#7b1fa2', px: 0.65 }, 512); ps.position.set(0, 1.4, 3.05); g.add(ps);
  g.position.set(10, 0, 68); scene.add(g);
  addI({ pos: V(10, 1, 71.6), r: 3, label: () => g.visible ? '🛝 Have a go on the swing' : null, use: () => { SU.swingT = 4; tone(500, 0.2, 'sine', 0.05); say('🛝 Wheee! 😆'); } });
  // flower beds + benches by the entrance
  g = new THREE.Group(); SU.s_flowers = g;
  for (const x of [-30, -24, 2, 8]) { box(4, 0.4, 1.0, M(0x6d4c41), x, 0.2, 8.6, g); for (let k = 0; k < (LOW ? 4 : 10); k++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 4), M(pick([0xe91e63, 0xffeb3b, 0xff7043, 0xab47bc, 0xffffff]))); f.position.set(x - 1.8 + k * 0.38, 0.5, 8.6 + rand(-0.3, 0.3)); g.add(f); } }
  scene.add(g);
  applyStoreUps();
}

// ---------- bus stops + buses ----------
const BUS = { m: null, x: 90, st: 'drive', wait: 0, stopI: 0, doors: null, ride: false, nextT: 20, pax: [] };
const BUS_Z = 76, STOPS = [{ x: -12, name: 'Store entrance' }, { x: -150, name: 'Megastore & Greggz' }];
function buildBus() {
  const g = new THREE.Group(), body = M(0x00897b);
  box(2.5, 2.6, 11, body, 0, 1.6, 0, g); box(2.52, 0.4, 11.02, M(0xffc20e), 0, 0.55, 0, g); box(2.4, 0.12, 10.8, M(0xeeeeee), 0, 2.95, 0, g);
  const wt = canvasTex(256, 64, (c, w, h) => { c.fillStyle = '#00897b'; c.fillRect(0, 0, w, h); c.fillStyle = '#16323f'; for (let i = 0; i < 6; i++) c.fillRect(6 + i * 42, 10, 36, 40); });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 1.3), new THREE.MeshBasicMaterial({ map: wt })); p.position.set(s * 1.26, 2.05, 0); p.rotation.y = s * Math.PI / 2; g.add(p); }
  box(2.3, 1.4, 0.05, M(0x16323f), 0, 2.0, -5.51, g);
  const dst = textPanel(2.0, 0.34, '7  MEGASTORE', { bg: '#111', fg: '#ffab00', px: 0.75 }, 256); dst.position.set(0, 2.75, -5.53); dst.rotation.y = Math.PI; g.add(dst);
  const dst2 = dst.clone(); dst2.position.z = 5.53; dst2.rotation.y = 0; g.add(dst2);
  const dr = box(0.05, 2.0, 1.1, M(0x16323f), -1.27, 1.3, -4.0, g); BUS.door = dr;
  for (const [x, z] of [[-1.15, -3.6], [1.15, -3.6], [-1.15, 3.6], [1.15, 3.6]]) { const w = cyl(0.5, 0.5, 0.3, M(0x111111), 12, g); w.rotation.z = Math.PI / 2; w.position.set(x, 0.5, z); }
  box(0.4, 0.15, 0.05, B(0xfff3c4), -0.8, 0.8, -5.52, g); box(0.4, 0.15, 0.05, B(0xfff3c4), 0.8, 0.8, -5.52, g);
  for (let r = 0; r < 7; r++) for (const sx of [-0.75, 0.75]) { box(0.8, 0.45, 0.45, M(0x283593), sx, 0.95, -3.6 + r * 1.3, g); box(0.8, 0.55, 0.1, M(0x283593), sx, 1.35, -3.38 + r * 1.3, g); }
  for (let r = 0; r < 4; r++) { const pl = cyl(0.025, 0.025, 2.2, M(0xffc20e), 6, g); pl.position.set(0, 1.9, -3 + r * 2.4); }
  g.rotation.y = Math.PI / 2; // nose points -x (forward = local -z)
  g.position.set(BUS.x, 0, BUS_Z); scene.add(g); BUS.m = g;
  // road markings + shelters
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(290, 3.6), M(0x4a4e55)); lane.rotation.x = -Math.PI / 2; lane.position.set(-65, 0.015, BUS_Z); scene.add(lane);
  const bl = textPanel(6, 1.2, 'BUS STOP', { bg: '#4a4e55', fg: '#ffeb3b', px: 0.7 }, 512); for (const s of STOPS) { const p = bl.clone(); p.rotation.x = -Math.PI / 2; p.position.set(s.x, 0.03, BUS_Z); scene.add(p); }
  for (const s of STOPS) {
    const sh = new THREE.Group(); const gl = clearMat(0xbbdefb, 0.3);
    box(4, 0.1, 1.6, M(0x37474f), 0, 2.5, 0, sh); for (const x of [-1.95, 1.95]) box(0.08, 2.5, 0.08, M(0x37474f), x, 1.25, 0.75, sh);
    const back = new THREE.Mesh(new THREE.BoxGeometry(4, 2.2, 0.04), gl); back.position.set(0, 1.3, 0.78); sh.add(back);
    box(2.6, 0.08, 0.4, M(0x8d6e63), 0, 0.5, 0.5, sh);
    const pole = cyl(0.04, 0.04, 2.8, M(0x9e9e9e), 6, sh); pole.position.set(-2.6, 1.4, -0.7);
    const fl = textPanel(0.6, 0.6, '🚌', { bg: '#d50000', px: 0.8 }, 128); fl.position.set(-2.6, 2.7, -0.68); sh.add(fl);
    const nm = textPanel(3.6, 0.36, `🚌 ${s.name} · Route 7`, { bg: '#0b1f5c', px: 0.6 }, 512); nm.position.set(0, 2.3, -0.06); nm.rotation.y = Math.PI; sh.add(nm);
    sh.position.set(s.x, 0, BUS_Z + 3.4); scene.add(sh); addCol(s.x, BUS_Z + 4.2, 4.2, 0.3);
    addI({ pos: V(s.x, 1, BUS_Z + 2.6), r: 2.6, prio: 1, label: () => BUS.ride ? null : BUS.st === 'stop' && BUS.stopI === STOPS.indexOf(s) ? '🚌 Hop on the bus' : `🚌 Bus stop – next bus in ${Math.max(1, Math.ceil(busETA(s)))}s`, use: () => {
      if (BUS.st === 'stop' && BUS.stopI === STOPS.indexOf(s)) return boardBus();
      say(`🚌 Route 7 to ${STOPS[1 - STOPS.indexOf(s)].name}. Next bus in about ${Math.ceil(busETA(s))}s ⏱`);
    } });
  }
  dest('Bus stop (store)', -12, BUS_Z + 2.4, 0, 0, 'Outside'); dest('Bus stop (megastore)', -150, BUS_Z + 2.4, 0, 0, 'Outside');
}
function busETA(s) { const sx = s.x; if (BUS.st === 'away') return BUS.nextT + (90 - sx) / 9; return BUS.x > sx ? (BUS.x - sx) / 9 + (BUS.st === 'stop' ? BUS.wait : 0) : BUS.nextT + (90 - sx) / 9 + 20; }
function boardBus() { BUS.ride = true; player.yaw = 0; player.pitch = 0; X.busFrom = player.pos.clone(); tone(880, 0.1, 'sine', 0.06); say('🚌 “Morning! Where to?” – sit back and enjoy the ride 🪟 You’ll hop off at the next stop', 3600); task('bus'); }
function updateBus(dt) {
  const b = BUS, st = Math.min(dt, 0.05);
  if (b.st === 'away') { b.nextT -= st; if (b.nextT <= 0) { b.st = 'drive'; b.x = 90; b.stopI = 0; } }
  else if (b.st === 'drive') {
    const s = STOPS[b.stopI]; const tgt = s ? s.x : -230; const sp = Math.min(9, Math.max(2, Math.abs(b.x - tgt) * 0.9));
    b.x -= sp * st;
    if (s && b.x <= s.x) { b.x = s.x; b.st = 'stop'; b.wait = 8; tone(300, 0.15, 'sine', 0.04); noise(0.5, 0.04); busArrive(b.stopI); }
    if (!s && b.x < -228) { b.st = 'away'; b.nextT = rand(25, 45); if (b.ride) { b.ride = false; player.pos.set(-150, 0, BUS_Z + 2.4); } }
  } else if (b.st === 'stop') { b.wait -= st; if (b.wait <= 0) { b.st = 'drive'; b.stopI++; tone(200, 0.3, 'sawtooth', 0.02); } }
  b.m.position.x = b.x; b.m.visible = b.st !== 'away';
  if (b.door) b.door.position.z = b.st === 'stop' ? -3.0 : -4.0;
  if (b.ride && S.mode === 'walk') { player.pos.set(b.x - 2.5, 0, BUS_Z - 0.4); player.lvl = 0; }
}
function busArrive(i) {
  if (BUS.ride && i > 0) { BUS.ride = false; player.pos.set(STOPS[i].x - 1, 0, BUS_Z + 2.4); player.yaw = 0; say(`🚌 “${STOPS[i].name}!” – you hop off 👋`, 3000); return; }
  const n = LOW ? 1 : randi(2, 4), s = STOPS[i];
  for (let k = 0; k < n; k++) setTimeout(() => {
    const p = buildPerson(); p.position.set(s.x - 1 + k * 0.3, 0, BUS_Z + 1.4); scene.add(p);
    const to = i === 0 ? [[s.x + 1, BUS_Z + 2.6], [-4.6, BUS_Z + 2.6], [-4.6, 9], [-8.8, 5.6], [-8.8, 2]] : [[s.x, BUS_Z + 2.6], [-150, 20], [-134, 9], [-134, 5.5], [-134, 2]];
    walkNPC(p, to, 1.35 + Math.random() * 0.3, () => scene.remove(p));
  }, k * 900);
}
// ride: camera inside the bus looking out of the side window
const _uw75 = updateWalk;
updateWalk = function (dt) {
  if (!BUS.ride || X.drone) return _uw75(dt);
  camera.position.set(BUS.x - 1.5, 2.1, BUS_Z + 0.4); camera.rotation.set(-0.05, player.yaw, 0, 'YXZ');
};

// ---------- Click & Collect drive-thru ----------
const CC = { car: null, st: 'away', t: 12, order: null, x: 80, bags: [], screen: null };
const CC_Z = 70, CC_BAY = 50;
const NAMES = ['Patel', 'Smith', 'Jones', 'Williams', 'Brown', 'Taylor', 'Khan', 'Evans', 'Murphy', 'Nowak', 'Wilson', 'Clarke'];
function buildCC() {
  const g = new THREE.Group();
  // canopy over the bay
  box(16, 0.3, 7, M(0x0b1f5c), CC_BAY, 4.6, CC_Z, g); box(16.1, 0.5, 0.1, M(0xffc20e), CC_BAY, 4.4, CC_Z + 3.55, g); box(16.1, 0.5, 0.1, M(0xffc20e), CC_BAY, 4.4, CC_Z - 3.55, g);
  for (const x of [CC_BAY - 7.6, CC_BAY + 7.6]) for (const z of [CC_Z - 3.3, CC_Z + 3.3]) { box(0.3, 4.5, 0.3, M(0x90a4ae), x, 2.25, z, g); addCol(x, z, 0.4, 0.4); }
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(16, 3.4), M(0x1e3a6e)); lane.rotation.x = -Math.PI / 2; lane.position.set(CC_BAY, 0.02, CC_Z); g.add(lane);
  for (let x = CC_BAY - 7; x <= CC_BAY + 7; x += 2) box(1, 0.01, 0.15, B(0xffffff), x, 0.03, CC_Z + 1.9, g);
  const sg = textPanel(7, 0.9, 'CLICK & COLLECT', { bg: '#0b1f5c', fg: '#fff', sub: 'Drive-thru · Stay in your car – we’ll bring it out!', px: 0.6 }, 1024);
  sg.position.set(CC_BAY, 5.25, CC_Z - 3.62); sg.rotation.y = Math.PI; g.add(sg); const sg2 = sg.clone(); sg2.rotation.y = 0; sg2.position.z = CC_Z + 3.62; g.add(sg2);
  // kiosk building with hatch (south of the lane)
  box(6, 3.2, 3, M(0xeceff1), CC_BAY, 1.6, CC_Z - 5.2, g); box(6.05, 0.4, 3.05, M(0xffc20e), CC_BAY, 3.2, CC_Z - 5.2, g); addCol(CC_BAY, CC_Z - 5.2, 6.2, 3.2);
  box(1.4, 1.0, 0.05, M(0x223040), CC_BAY + 1.6, 1.6, CC_Z - 3.68, g); box(1.6, 0.08, 0.4, M(0x9e9e9e), CC_BAY + 1.6, 1.08, CC_Z - 3.5, g);
  // order shelves visible through a window
  for (let k = 0; k < 6; k++) box(0.35, 0.4, 0.25, M(pick([0xfafafa, 0xd7ccc8, 0x90caf9])), CC_BAY - 2.4 + k * 0.4, 1.3, CC_Z - 3.75, g);
  // bay screen
  CC.screenT = canvasTex(256, 96, () => {}); const scr = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.75), new THREE.MeshBasicMaterial({ map: CC.screenT })); scr.position.set(CC_BAY - 1.3, 2.6, CC_Z - 3.69); g.add(scr); drawCCScreen();
  const tot = textPanel(1.2, 3.2, 'C&C', { bg: '#0b1f5c', fg: '#ffc20e', px: 0.7 }, 128); tot.position.set(CC_BAY + 9.5, 2.6, CC_Z - 3); tot.rotation.y = Math.PI / 2; g.add(tot); const tp = cyl(0.08, 0.08, 1, M(0x555555), 6, g); tp.position.set(CC_BAY + 9.5, 0.5, CC_Z - 3);
  scene.add(g);
  CC.car = buildCar(pick([0x1565c0, 0x6a1b9a, 0xeeeeee, 0x2e7d32])); CC.car.rotation.y = -Math.PI / 2; CC.car.visible = false; scene.add(CC.car);
  addI({ pos: V(CC_BAY + 1.6, 1, CC_Z - 2.9), r: 2.6, prio: 2, label: () => CC.st === 'wait' ? `📦 Click & Collect – bring out order #${CC.order.n}` : CC.st === 'away' ? '📦 Click & Collect hatch (no cars waiting)' : null, use: () => CC.st === 'wait' ? openCC() : say(`📦 Next Click & Collect car in about ${Math.ceil(CC.t)}s 🚗`) });
  dest('Click & Collect drive-thru', CC_BAY + 1.6, CC_Z - 2.6, 0, Math.PI, 'Outside');
}
function drawCCScreen() {
  const t = CC.screenT; if (!t) return; const g = t.image.getContext('2d');
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, 256, 96); g.fillStyle = '#ffc20e'; g.font = 'bold 22px Arial'; g.fillText('BAY 1', 10, 28);
  g.fillStyle = '#fff'; g.font = 'bold 30px Arial'; g.fillText(CC.st === 'wait' || CC.st === 'in' ? `ORDER #${CC.order.n}` : 'BAY FREE', 10, 70);
  g.fillStyle = CC.st === 'wait' ? '#ffeb3b' : '#76ff03'; g.beginPath(); g.arc(230, 26, 12, 0, 7); g.fill(); t.needsUpdate = true;
}
function ccArrive() {
  const n = randi(1000, 9999), bags = randi(1, 3), frozen = Math.random() < 0.5;
  CC.order = { n, name: pick(NAMES), bags, frozen, val: randi(2500, 9500) };
  CC.st = 'in'; CC.x = 82; CC.car.visible = true; drawCCScreen();
}
function updateCC(dt) {
  const st = Math.min(dt, 0.05);
  if (CC.st === 'away') { CC.t -= st; if (CC.t <= 0) ccArrive(); }
  else if (CC.st === 'in') { CC.x -= Math.max(1.5, Math.min(7, (CC.x - CC_BAY))) * st; if (CC.x <= CC_BAY) { CC.x = CC_BAY; CC.st = 'wait'; tone(523, 0.1, 'sine', 0.06); tone(659, 0.12, 'sine', 0.06, 0.12); drawCCScreen(); if (S.mode === 'walk' && Math.hypot(player.pos.x - CC_BAY, player.pos.z - CC_Z) < 40) say(`🚗 Click & Collect: order #${CC.order.n} for ${CC.order.name} is waiting in Bay 1`, 3000); } }
  else if (CC.st === 'out') { CC.x -= 7 * st; if (CC.x < 30) { CC.st = 'away'; CC.t = rand(35, 60); CC.car.visible = false; drawCCScreen(); } }
  CC.car.position.set(CC.x, 0, CC_Z);
}
function openCC() {
  const o = CC.order, others = Array.from({ length: 5 }, () => randi(1000, 9999)), pool = [];
  for (let k = 0; k < o.bags; k++) pool.push({ n: o.n, kind: '🛍', label: `Bag ${k + 1}/${o.bags}` });
  if (o.frozen) pool.push({ n: o.n, kind: '🧊', label: 'Frozen' });
  others.forEach(n => pool.push({ n, kind: Math.random() < 0.3 ? '🧊' : '🛍', label: Math.random() < 0.5 ? 'Bag 1/1' : 'Bag 1/2' }));
  pool.sort(() => Math.random() - 0.5); const need = pool.filter(p => p.n === o.n).length; const sel = new Set();
  showInfo('📦 Click & Collect', `<p>🚗 <b>${o.name}</b> · order <b>#${o.n}</b> · ${need} item${need > 1 ? 's' : ''} to bring out. Tap every bag/box with this order number:</p>
    <div class="ccGrid">${pool.map((p, i) => `<button data-cc="${i}"><span>${p.kind}</span><b>#${p.n}</b><small>${p.label}</small></button>`).join('')}</div><p id="ccMsg"></p><button id="ccLoad" class="big">🚗 Load the boot</button>`, 'Later');
  $('#infoB').querySelectorAll('[data-cc]').forEach(b => b.onclick = () => { const i = +b.dataset.cc; sel.has(i) ? sel.delete(i) : sel.add(i); b.classList.toggle('on', sel.has(i)); tone(900, 0.04, 'sine', 0.05); });
  $('#ccLoad').onclick = () => {
    const picked = [...sel].map(i => pool[i]), wrong = picked.filter(p => p.n !== o.n), missing = need - picked.filter(p => p.n === o.n).length;
    if (wrong.length) { sfx.buzz(); return $('#ccMsg').innerHTML = `❌ #${wrong[0].n} isn’t ${o.name}’s order – check the numbers!`; }
    if (missing > 0) { sfx.buzz(); return $('#ccMsg').innerHTML = `❌ ${missing} more to find – ${o.frozen ? 'don’t forget the frozen box 🧊' : 'look for every bag'}!`; }
    closeModal(); S.paused = false; noise(0.6, 0.05); tone(200, 0.2, 'square', 0.04, 0.5);
    say(`📦 Boot loaded! ${o.name}: “Brilliant, thanks! Merry Christmas!” 🎄 +3 🪙 · ${money(o.val)} to the store`, 3600);
    addCoins(3); addFund(o.val, 'cc'); task('cc'); CC.st = 'out'; drawCCScreen();
  };
}

// ---------- car park barrier: ticket machine, ticket jams, pay station ----------
const TIX = { jam: false, out: 0, ticket: null, paid: false, mesh: null, scr: null };
function buildTickets() {
  const tx = 29.3, tz = 63.6, g = new THREE.Group();
  box(0.6, 1.4, 0.5, M(0x0b1f5c), 0, 0.7, 0, g); box(0.62, 0.1, 0.52, M(0xffc20e), 0, 1.45, 0, g);
  TIX.scrT = canvasTex(128, 64, () => {}); const s = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.2), new THREE.MeshBasicMaterial({ map: TIX.scrT })); s.position.set(-0.31, 1.15, 0); s.rotation.y = -Math.PI / 2; g.add(s);
  box(0.02, 0.06, 0.2, M(0x111111), -0.31, 0.9, 0, g); box(0.06, 0.06, 0.06, B(0x00e676), -0.31, 1.0, 0.15, g);
  TIX.mesh = box(0.12, 0.01, 0.08, M(0xffffff), -0.36, 0.9, 0, g); TIX.mesh.visible = false;
  g.position.set(tx, 0, tz); scene.add(g); addCol(tx, tz, 0.7, 0.6); drawTix('PRESS FOR TICKET');
  const ps = textPanel(1.6, 0.36, '🎫 ENTRY · 2 HRS FREE', { bg: '#0b1f5c', px: 0.6 }, 256); ps.position.set(tx, 1.9, tz); ps.rotation.y = -Math.PI / 2; scene.add(ps);
  addI({ pos: V(tx - 1.0, 1, tz), r: 1.8, prio: 2, label: () => TIX.jam ? '🎫 Clear the ticket jam!' : '🎫 Press for a parking ticket', use: () => TIX.jam ? fixJam() : takeTicket() });
  // pay station by the entrance
  const pg = new THREE.Group(); box(0.7, 1.6, 0.5, M(0x00897b), 0, 0.8, 0, pg); box(0.5, 0.3, 0.02, B(0x80cbc4), 0, 1.3, 0.26, pg); box(0.3, 0.05, 0.03, M(0x111111), 0, 1.0, 0.26, pg);
  const pl = textPanel(0.9, 0.3, '🅿️ PAY HERE', { bg: '#00897b', px: 0.7 }, 256); pl.position.set(0, 1.85, 0.27); pg.add(pl);
  pg.position.set(-26, 0, 6.2); scene.add(pg); addCol(-26, 6.2, 0.8, 0.6);
  addI({ pos: V(-26, 1, 7.3), r: 1.6, prio: 1, label: () => '🅿️ Parking pay station', use: payParking });
}
function drawTix(t, col = '#76ff03') { const g = TIX.scrT.image.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 128, 64); g.fillStyle = col; g.font = 'bold 15px Arial'; g.textAlign = 'center'; t.split('|').forEach((l, i, a) => g.fillText(l, 64, 36 - (a.length - 1) * 9 + i * 18)); TIX.scrT.needsUpdate = true; }
function ticketOut() { TIX.mesh.visible = true; TIX.out = 1.6; tone(1200, 0.05, 'square', 0.04); noise(0.3, 0.03); }
function takeTicket() {
  ticketOut(); const t = new Date(); TIX.ticket = { t, n: randi(10000, 99999) }; TIX.paid = false;
  showInfo('🎫 Parking ticket', `<div class="timecard"><b>CAR PARK · ENTRY</b><br>Ticket ${TIX.ticket.n}<br>In: ${t.toLocaleDateString('en-GB')} ${hhmm(t)}<br>2 HOURS FREE for customers<br>Then £1.50 per hour</div><p>Keep it safe! Pay or validate at the 🅿️ pay station by the entrance.</p>`);
}
function payParking() {
  if (!TIX.ticket) return say('🅿️ Insert your ticket… you haven’t got one! Take one at the barrier 🎫');
  if (TIX.paid) return say('🅿️ Already paid – the barrier will lift on your way out 👍');
  const shopped = X.cmode ? CUST.receipts > 0 : true, mins = Math.max(1, Math.round((Date.now() - TIX.ticket.t) / 60000));
  showInfo('🅿️ Pay station', `<p>Ticket <b>${TIX.ticket.n}</b> · parked ${mins} min.</p>${shopped ? '<p>✅ <b>Validated</b> – you’ve shopped with us, so it’s FREE! 🎉</p>' : '<p>No receipt yet – shop first for free parking, or pay <b>£1.50</b>.</p><button id="tixPay" class="big">💷 Pay £1.50</button>'}`);
  if (shopped) { TIX.paid = true; tone(1000, 0.1, 'sine', 0.06); return; }
  $('#tixPay').onclick = () => { if (X.cmode && !X.free) { if (CUST.wallet < 150) return say('💸 Not enough money'); CUST.wallet -= 150; } addFund(150, 'parking'); TIX.paid = true; closeModal(); S.paused = false; sfx.coin(); say('🅿️ Paid £1.50 – exit ticket ready 🎫'); };
}
function fixJam() {
  showInfo('🎫 Ticket jam', '<p>The machine has eaten a ticket! Fix it in order:</p><div class="drinkGrid"><button data-j="0">🔑 1. Open the panel</button><button data-j="1" disabled>✋ 2. Pull out the crumpled ticket</button><button data-j="2" disabled>🔄 3. Close & reset</button></div>', 'Later');
  const bs = [...$('#infoB').querySelectorAll('[data-j]')];
  bs.forEach((b, i) => b.onclick = () => { b.disabled = true; b.textContent = '✔ ' + b.textContent.slice(2); noise(0.2, 0.05); if (bs[i + 1]) bs[i + 1].disabled = false; else { TIX.jam = false; drawTix('PRESS FOR TICKET'); closeModal(); S.paused = false; ticketOut(); sfx.ok(); world.barrier.want = true; world.barrier.closeT = 8; addCoins(2); task('jam'); say('🎫 Jam cleared – ticket printed and the barrier lifts! +2 🪙', 3000); } });
}
// wrap the arriving car: when it waits, the driver takes a ticket (sometimes it jams)
const _um75b = updateMore;
updateMore = dt => {
  _um75b(dt);
  const a = world.arrive; if (!a) return;
  if (a.st !== 'wait') { a.tixDone = false; a.tixT = undefined; }
  else if (!a.tixDone && !world.barrier.want) {
    if (a.tixT === undefined) a.tixT = 1.2;
    a.tixT -= dt;
    if (a.tixT <= 0) { a.tixDone = true; if (Math.random() < (V75.forceJam ? 1 : 0.3)) { TIX.jam = true; drawTix('TICKET JAM|CALL STAFF', '#ff5252'); if (S.mode === 'walk' && Math.hypot(player.pos.x - 29, player.pos.z - 63) < 45) say('🎫 Beep beep! The barrier ticket machine has jammed – go and fix it!', 3200); } else { ticketOut(); world.barrier.want = true; world.barrier.closeT = 8; } }
  }
  if (TIX.out > 0) { TIX.out -= dt; TIX.mesh.position.x = -0.36 - Math.min(0.1, (1.6 - TIX.out) * 0.2); if (TIX.out <= 0) TIX.mesh.visible = false; }
};

// ---------- overflow bays: car alarms + little bumps (kid-friendly) ----------
const CARS = { list: [], alarm: null, bump: null };
function buildOverflow() {
  const xs = [-38.7, -36.1, -33.5, -30.9];
  for (const x of xs) { box(0.1, 0.01, 4.6, B(0xffffff), x - 1.3, 0.025, 65.3, scene); }
  box(0.1, 0.01, 4.6, B(0xffffff), xs[3] + 1.3, 0.025, 65.3, scene);
  const sgn = textPanel(2.6, 0.4, 'OVERFLOW PARKING', { bg: '#0b1f5c', px: 0.6 }, 512); sgn.position.set(-34.8, 2.6, 62.6); scene.add(sgn);
  [[xs[0], 0xc62828, 'red hatchback', 'AL21 DIE'], [xs[1], 0x1565c0, 'blue estate', 'BX70 MEG'], [xs[3], 0xf9a825, 'yellow mini', 'SN19 ZAP']].forEach(([x, c, desc, reg]) => {
    const m = buildCar(c); m.position.set(x, 0, 65.4); m.rotation.y = Math.PI; scene.add(m); addCol(x, 65.4, 1.9, 4.3);
    const ind = []; for (const [ix, iz] of [[-0.85, 2.1], [0.85, 2.1], [-0.85, -2.1], [0.85, -2.1]]) { const l = box(0.22, 0.14, 0.06, B(0xff9100), ix, 0.75, iz, m); l.visible = false; ind.push(l); }
    CARS.list.push({ m, desc, reg, ind, x, z: 65.4 });
  });
  addI({ posFn: () => CARS.bump ? CARS.bump.rev.m.position : V(0, 0, -999), r: 5, prio: 3, label: () => CARS.bump && CARS.bump.st === 'bumped' ? '🦺 Help after the little bump' : null, use: helpBump });
  addI({ pos: V(-34.8, 1, 69), r: 4.5, prio: 3, label: () => CARS.alarm ? `🔕 Car alarm! Tannoy the owner of the ${CARS.alarm.desc}` : null, use: alarmOwner });
}
function startAlarm() {
  if (CARS.alarm) return; const c = pick(CARS.list); CARS.alarm = c; c.t = 0;
  if (S.mode === 'walk') say(`🚨 WEE-OO! A car alarm is going off in the overflow car park (${c.desc}) 🚗`, 3200);
}
function alarmOwner() {
  const c = CARS.alarm; if (!c || c.owner) return; c.owner = true;
  announce(`Would the owner of a ${c.desc}, registration ${c.reg.split('').join(' ')}, please return to your vehicle. Thank you.`, 4600);
  setTimeout(() => {
    const p = buildPerson(); p.position.set(-8.8, 0, 7); scene.add(p);
    walkNPC(p, [[-4.6, 7], [-4.6, 61], [c.x + 1.4, 61], [c.x + 1.4, 64]], 2.8, () => {
      CARS.alarm = null; c.owner = false; c.ind.forEach(l => l.visible = false); tone(1500, 0.06, 'square', 0.06); tone(1500, 0.06, 'square', 0.06, 0.12);
      say(`🔑 Beep-beep! Owner: “So sorry! My dog bumped the horn 🐶” Alarm off. +2 🪙`, 3200); addCoins(2); task('alarm');
      setTimeout(() => walkNPC(p, [[c.x + 1.4, 61], [-4.6, 61], [-4.6, 7], [-8.8, 4]], 1.6, () => scene.remove(p)), 1800);
    });
    if (S.mode === 'walk') say('🏃 The owner is hurrying out…', 2000);
  }, 3500);
}
// a gentle bump: a car reversing out taps a passing car
function startBump() {
  if (CARS.bump || CARS.alarm) return;
  const rev = CARS.list[1], mover = buildCar(0x43a047); mover.rotation.y = -Math.PI / 2; mover.position.set(-12, 0, 70.4); scene.add(mover);
  const ind = []; for (const m of [rev.m, mover]) for (const [ix, iz] of [[-0.85, 2.1], [0.85, 2.1], [-0.85, -2.1], [0.85, -2.1]]) { const l = box(0.22, 0.14, 0.06, B(0xff9100), ix, 0.75, iz, m); l.visible = false; ind.push(l); }
  const bang = textPanel(1.6, 0.6, '💥 BONK!', { bg: '#ffeb3b', fg: '#d50000', px: 0.8 }, 256); bang.visible = false; scene.add(bang);
  CARS.bump = { rev, mover, ind, st: 'go', t: 0, bang, cone: null, steps: 0 };
}
function updateBump(dt) {
  const b = CARS.bump; if (!b) return; const st = Math.min(dt, 0.05); b.t += st;
  if (b.st === 'go') {
    b.mover.position.x -= 4 * st; if (b.rev.m.position.z < 67.4) b.rev.m.position.z += 0.9 * st;
    if (b.mover.position.x <= b.rev.x + 3.0) { b.st = 'bumped'; noise(0.25, 0.12); tone(180, 0.15, 'square', 0.08); b.bang.visible = true; b.bang.position.set(b.rev.x + 1.2, 2.6, 68.8); b.bang.rotation.y = Math.PI / 2 * 0; if (S.mode === 'walk') say('💥 Bonk! Two cars had a little bump in the car park. Nobody’s hurt – go and help them sort it out 🦺', 3600); }
  } else if (b.st === 'bumped') { const on = Math.floor(b.t * 2.5) % 2 === 0; b.ind.forEach(l => l.visible = on); b.bang.lookAt(camera.position); }
  else if (b.st === 'leave') {
    b.mover.position.x -= 3 * st; b.ind.forEach(l => l.visible = false);
    if (b.rev.m.position.z > 65.4) b.rev.m.position.z = Math.max(65.4, b.rev.m.position.z - 0.8 * st);
    if (b.mover.position.x < -60) { scene.remove(b.mover); scene.remove(b.bang); if (b.cone) scene.remove(b.cone); CARS.bump = null; }
  }
}
function helpBump() {
  const b = CARS.bump; if (!b || b.st !== 'bumped') return;
  showInfo('🦺 Little bump in the car park', `<p>Two cars touched bumpers at walking speed. Let’s help!</p><div class="drinkGrid"><button data-b="0">🙂 1. Check everyone’s OK</button><button data-b="1" disabled>🚧 2. Put out a warning cone</button><button data-b="2" disabled>📝 3. Help them swap details</button></div><p id="bMsg"></p>`, 'Later');
  const bs = [...$('#infoB').querySelectorAll('[data-b]')], msgs = ['Everyone’s fine – just a tiny scratch on a bumper! 😅', 'Cone out so other drivers slow down 🚧', 'Names, numbers & insurance swapped. Handshakes all round 🤝'];
  bs.forEach((bt, i) => bt.onclick = () => {
    bt.disabled = true; bt.textContent = '✔ ' + bt.textContent.slice(2); $('#bMsg').textContent = msgs[i]; tone(700 + i * 150, 0.08, 'sine', 0.06);
    if (i === 1 && !b.cone) { b.cone = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.6, 10), M(0xff6d00)); b.cone.position.set(b.rev.x + 4.5, 0.3, 70.4); scene.add(b.cone); }
    if (bs[i + 1]) bs[i + 1].disabled = false; else setTimeout(() => { closeModal(); S.paused = false; b.st = 'leave'; b.bang.visible = false; addCoins(3); task('bump'); say('🚗 All sorted – they drive off carefully. Thanks for helping! +3 🪙', 3200); }, 900);
  });
}

// ---------- lost child (find them, bring them to customer services, announce for the parent) ----------
const KID = { m: null, st: 'none', name: '', top: '', spot: null };
const KID_SPOTS = [[-84, -10.5, 'the megastore walkway'], [-128, -12, 'the fresh market'], [-150, -4, 'the garden centre'], [40, -7.5, 'the extension aisles'], [-104, -45.5, 'the toy aisle'], [-2, -12, 'the middle aisle']];
const DESKS = [[20.5, 1.4, 'main store customer services'], [-48, -41.6, 'megastore customer services']];
function startLostChild(spotI) {
  if (KID.st !== 'none') return;
  const s = KID_SPOTS[spotI ?? randi(0, KID_SPOTS.length - 1)], tops = [['dinosaur jumper', 0x43a047], ['unicorn coat', 0xf48fb1], ['football shirt', 0x1e88e5], ['yellow raincoat', 0xffeb3b]];
  const [top, col] = pick(tops); KID.name = pick(['Alfie', 'Maisie', 'Leo', 'Ruby', 'Oscar', 'Isla']); KID.top = top; KID.spot = s;
  const m = buildPerson(); box(0.41, 0.62, 0.25, M(col), 0, 1.1, 0, m); m.scale.setScalar(0.58); m.position.set(s[0], 0, s[1]); m.rotation.y = rand(0, 6); scene.add(m); KID.m = m; KID.st = 'lost';
  say(`🧒 A shopper says a little one called ${KID.name} (${top}) is lost near ${s[2]}. Can you find them? (pink dot on the minimap)`, 4200);
}
function kidUse() {
  if (KID.st === 'lost') { KID.st = 'follow'; tone(600, 0.1, 'sine', 0.05); say(`🧒 ${KID.name}: “I can’t find my mummy 😢” – You: “Don’t worry, let’s go to customer services together!” (they’ll follow you)`, 4000); }
}
function updateKid(dt) {
  if (!KID.m) return; const m = KID.m, st = Math.min(dt, 0.05);
  if (KID.st === 'lost') { m.position.y = Math.abs(Math.sin(now() / 300)) * 0.03; return; }
  if (KID.st === 'follow') {
    const tx = player.pos.x + Math.sin(player.yaw) * 1.1, tz = player.pos.z + Math.cos(player.yaw) * 1.1, dx = tx - m.position.x, dz = tz - m.position.z, d = Math.hypot(dx, dz);
    if (d > 8) { m.position.set(tx, 0, tz); } else if (d > 0.15) { const sp = Math.min(d, 3.2 * st * (d > 2 ? 1.6 : 1)); m.position.x += dx / d * sp; m.position.z += dz / d * sp; m.rotation.y = Math.atan2(dx, dz); animLimbs(m, true); } else animLimbs(m, false);
    for (const [x, z, n] of DESKS) if (Math.hypot(player.pos.x - x, player.pos.z - z) < 3.5 && (player.lvl || 0) === 0) { KID.st = 'wait'; reunite(x, z, n); break; }
  }
}
function reunite(x, z, n) {
  animLimbs(KID.m, false);
  announce(`Would the parent or guardian of ${KID.name}, wearing a ${KID.top}, please come to ${n.replace('megastore ', 'the megastore ').replace('main store ', '')}. Thank you.`, 4600);
  setTimeout(() => {
    const p = buildPerson(); p.position.set(x + 6, 0, z + 2); scene.add(p);
    walkNPC(p, [[x + 1.2, z + 0.6]], 2.4, () => {
      say(`🤗 “${KID.name}! There you are!” – “Thank you SO much for looking after them!” +5 🪙`, 3600); sfx.ok(); addCoins(5); task('child');
      const k = KID.m; KID.m = null; KID.st = 'none';
      setTimeout(() => { walkNPC(p, [[x + 8, z + 3]], 1.3, () => scene.remove(p)); walkNPC(k, [[x + 7.4, z + 3.4]], 1.3, () => scene.remove(k)); }, 1600);
    });
  }, 4200);
}

// ---------- kid-friendly robbery: alarm → call the police → caught, says sorry, gives it back ----------
const ROB = { st: 'none', thief: null, car: null, cop: null, lights: [], t: 0, chip: null, gate: [] };
function buildPoliceCar() {
  const g = new THREE.Group(); g.add(buildCar(0xffffff));
  const ck = canvasTex(256, 32, (c, w, h) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#1e3fbf' : '#dfff00'; c.fillRect(i * 16, j * 16, 16, 16); } });
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(4.0, 0.36), new THREE.MeshBasicMaterial({ map: ck })); p.position.set(s * 0.91, 0.65, 0); p.rotation.y = s * Math.PI / 2; g.add(p); const t = textPanel(1.6, 0.28, 'POLICE', { bg: '#1e3fbf', px: 0.8 }, 256); t.position.set(s * 0.82, 1.18, -0.2); t.rotation.y = s * Math.PI / 2; g.add(t); }
  box(1.0, 0.1, 0.3, M(0x222222), 0, 1.59, -0.2, g);
  const l1 = box(0.42, 0.14, 0.26, B(0x2962ff), -0.26, 1.7, -0.2, g), l2 = box(0.42, 0.14, 0.26, B(0x2962ff), 0.26, 1.7, -0.2, g); ROB.lights = [l1, l2];
  return g;
}
function buildRobGates() {
  for (const x of [-10.6, -7.0]) { const m = box(0.12, 1.5, 0.5, M(0xcfd8dc), x, 0.75, 4.4, scene); const l = box(0.14, 0.12, 0.52, B(0xff1744), x, 1.56, 4.4, scene); l.visible = false; ROB.gate.push(l); }
}
function startRobbery() {
  if (ROB.st !== 'none') return;
  const t = personWith('thief'); t.position.set(-2, 0, -12); scene.add(t); ROB.thief = t; ROB.st = 'run'; ROB.t = 0; ROB.called = false;
  walkNPC(t, [[-8.8, -2], [-8.8, 6], [-4.6, 9], [-4.6, 74], [-9, 78.2]], 3.4, () => { if (ROB.st === 'run') { ROB.st = 'waitbus'; say('🦹 “Where’s that bus?!” – the cheeky thief is stuck at the bus stop!', 3000); } });
  if (!ROB.chip) { const c = document.createElement('button'); c.className = 'pickChip robChip'; c.onclick = () => { ac(); openCallPolice(); }; $('#hud').appendChild(c); ROB.chip = c; }
  ROB.chip.textContent = '🚨 Call the police!'; ROB.chip.classList.remove('hidden');
  say('🚨 BEEP BEEP BEEP! The security gates went off – someone ran out with a giant bag of chocolate coins! 🍫 Don’t chase – call the police!', 4400);
}
function openCallPolice() {
  if (ROB.called) return say('🚓 The police are already on their way!');
  showInfo('📞 Call the police', '<p>Someone ran out without paying. <b>Never chase or grab anyone</b> – staff stay safe and let the police sort it out.</p><p>What did you see?</p><div class="drinkGrid"><button data-r="1">👕 Stripy jumper & cap</button><button data-r="2">🍫 Big yellow bag</button></div><button id="robCall" class="big">📞 Call the police</button>', 'Cancel');
  $('#infoB').querySelectorAll('[data-r]').forEach(b => b.onclick = () => { b.classList.add('on'); tone(800, 0.05, 'sine', 0.05); });
  $('#robCall').onclick = () => { closeModal(); S.paused = false; callPolice(); };
}
function callPolice() {
  if (ROB.called || ROB.st === 'none') return; ROB.called = true; task('police');
  [697, 852, 941].forEach((f, i) => tone(f, 0.2, 'sine', 0.05, i * 0.25));
  say('📞 “Police, how can we help?” – “Thanks, a car’s on its way – stay inside and keep safe!” 🚓', 3600);
  if (ROB.chip) ROB.chip.classList.add('hidden');
  if (!ROB.car) { ROB.car = buildPoliceCar(); ROB.car.rotation.y = -Math.PI / 2; scene.add(ROB.car); }
  ROB.car.visible = true; ROB.car.position.set(85, 0, BUS_Z); ROB.carSt = 'in';
}
function updateRob(dt) {
  if (ROB.st === 'none') return; const st = Math.min(dt, 0.05); ROB.t += st;
  const flash = Math.floor(ROB.t * 4) % 2 === 0;
  ROB.gate.forEach(l => l.visible = !ROB.called && ROB.t < 30 && flash);
  if (!ROB.called && ROB.t < 30 && Math.floor(ROB.t * 4) !== Math.floor((ROB.t - st) * 4) && Math.hypot(player.pos.x + 8.8, player.pos.z - 4) < 45) tone(flash ? 1400 : 1100, 0.12, 'square', 0.03);
  if (!ROB.called && ROB.t > 45) { ROB.chip && ROB.chip.classList.add('hidden'); ROB.called = true; say('📞 A colleague called the police for you 🚓'); ROB.car = ROB.car || buildPoliceCar(); ROB.car.rotation.y = -Math.PI / 2; scene.add(ROB.car); ROB.car.visible = true; ROB.car.position.set(85, 0, BUS_Z); ROB.carSt = 'in'; }
  const c = ROB.car; if (!c || !c.visible) return;
  ROB.lights.forEach((l, i) => l.material.color.setHex((Math.floor(ROB.t * 5) + i) % 2 ? 0x2962ff : 0x0d1b4c));
  const sirenOn = ROB.carSt === 'in' || ROB.carSt === 'out';
  if (sirenOn) { ROB.sir = (ROB.sir || 0) - st; if (ROB.sir <= 0 && Math.hypot(player.pos.x - c.position.x, player.pos.z - c.position.z) < 90) { ROB.sir = 1.0; tone(950, 0.45, 'sine', 0.04); tone(720, 0.45, 'sine', 0.04, 0.5); } }
  if (ROB.carSt === 'in') {
    c.position.x -= Math.max(3, Math.min(14, c.position.x + 2)) * st;
    if (c.position.x <= -2) { ROB.carSt = 'park'; const cop = personWith('police'); cop.position.set(-2, 0, BUS_Z + 1.5); scene.add(cop); ROB.cop = cop; ROB.copWait = true; say('🚓 The police have arrived at the bus stop!', 2500); }
  } else if (ROB.carSt === 'park' && ROB.copWait && (ROB.st === 'waitbus' || ROB.st === 'run' && Math.hypot(ROB.thief.position.x + 4.6, ROB.thief.position.z - 70) < 6)) {
    ROB.copWait = false; const th = ROB.thief, cop = ROB.cop; stopNPC(th); ROB.st = 'caught'; animLimbs(th, false);
    walkNPC(cop, [[th.position.x + 0.9, th.position.z + 0.2]], 2.2, () => {
      cop.rotation.y = -Math.PI / 2; th.rotation.y = Math.PI / 2;
      say('👮 “Hello there. Is that yours?” – 🦹 “No… sorry! I’ll give it back 😳 I won’t do it again!”', 4000); if (th.userData.bag) th.userData.bag.visible = false;
      setTimeout(() => {
        say('👮 “Thanks for calling us – the chocolate coins are going back on the shelf! 🍫” +5 🪙', 3600); addCoins(5); addFund(1299, 'recovered');
        walkNPC(th, [[-1, BUS_Z + 1.3]], 1.4); walkNPC(cop, [[-2.6, BUS_Z + 1.3]], 1.4, () => { scene.remove(th); scene.remove(cop); ROB.carSt = 'out'; });
      }, 3800);
    });
  } else if (ROB.carSt === 'out') { c.position.x -= 9 * st; if (c.position.x < -215) { c.visible = false; ROB.st = 'none'; ROB.carSt = null; ROB.thief = null; ROB.gate.forEach(l => l.visible = false); } }
}

// ---------- power cut: lights out, tills offline, fix the fuse box in the warehouse ----------
const PWR = { on: false, em: [], t: 0 };
function buildFuseBox() {
  const x = 2.2, z = -41.6, g = new THREE.Group();
  box(1.2, 1.6, 0.3, M(0x9e9e9e), 0, 1.4, 0, g); box(1.1, 1.5, 0.02, M(0xbdbdbd), 0, 1.4, 0.16, g);
  const w = textPanel(0.9, 0.22, '⚡ FUSE BOX', { bg: '#ffeb3b', fg: '#111', px: 0.7 }, 256); w.position.set(0, 2.38, 0.17); g.add(w);
  PWR.led = box(0.08, 0.08, 0.03, B(0x00e676), 0.45, 2.0, 0.18, g);
  g.position.set(x, 0, z); scene.add(g); addCol(x, z, 1.3, 0.4);
  addI({ pos: V(x, 1, z + 1.2), r: 1.8, prio: 2, label: () => PWR.on ? '⚡ Fix the power at the fuse box!' : '⚡ Fuse box (all good)', use: () => PWR.on ? openFuse() : say('⚡ All breakers ON – green light 👍') });
  // emergency lights (only glow in a power cut)
  for (const [ex, ez, ey] of [[-8.8, 4.6, 3.6], [0, -20, 4.9], [-20, -20, 4.9], [20, -20, 4.9], [2, -38, 4.9], [-64, 4.4, 4.2], [-90, -12, 6], [-120, -12, 6]]) { const l = box(0.5, 0.12, 0.2, B(0x76ff03), ex, ey, ez, scene); l.visible = false; PWR.em.push(l); }
  dest('Warehouse fuse box ⚡', x, z + 1.6, 0, 0, 'Hubs');
}
function startPowerCut() {
  if (PWR.on) return; PWR.on = true; PWR.t = 0; PWR.wasLights = world.lightsOn !== false;
  setLights(false); PWR.em.forEach(l => l.visible = true); if (PWR.led) PWR.led.material.color.setHex(0xff1744);
  noise(0.6, 0.08); tone(120, 0.8, 'sawtooth', 0.05);
  setTimeout(() => say('⚡ POWER CUT! Lights and tills are off. Only the green emergency lights are on. Go to the ⚡ fuse box in the warehouse to fix it!', 4600), 60);
  if (MEGA.tvT) drawTV(0);
}
function endPowerCut() {
  PWR.on = false; setLights(true); PWR.em.forEach(l => l.visible = false); if (PWR.led) PWR.led.material.color.setHex(0x00e676);
  setTimeout(() => { announce('The power is back on. Thank you for your patience, shoppers!'); }, 80);
}
const _tillOn75 = tillSignedOn; // tills are offline during a power cut
 tillSignedOn = function () { return !PWR.on && _tillOn75(); };
const _tillMsg75 = tillBlockMsg; tillBlockMsg = function () { return PWR.on ? '⚡ Power cut – the till is offline. Fix the fuse box in the warehouse!' : _tillMsg75(); };
const _drawTV75 = drawTV; drawTV = function (t) { if (PWR.on && MEGA.tvT) { const g = MEGA.tvT.image.getContext('2d'); g.fillStyle = '#050505'; g.fillRect(0, 0, MEGA.tvT.image.width, MEGA.tvT.image.height); MEGA.tvT.needsUpdate = true; return; } return _drawTV75(t); };
function openFuse() {
  const names = ['💡 Shop lights', '🛒 Tills', '❄️ Freezers', '☕ Café', '🚪 Doors', '📺 TV wall'];
  const st = { main: true, br: names.map(() => Math.random() < 0.5) }; if (st.br.every(b => b)) st.br[randi(0, 5)] = false;
  const draw = () => {
    $('#infoB').innerHTML = `<p>Some breakers have tripped ⬇️. Safety first: switch <b>MAIN off</b>, flip the tripped ones <b>up</b>, then switch <b>MAIN back on</b>.</p>
      <div class="fuse"><button id="fMain" class="fMain ${st.main ? 'up' : 'down'}">MAIN<br>${st.main ? 'ON ⬆' : 'OFF ⬇'}</button>${st.br.map((u, i) => `<button data-f="${i}" class="${u ? 'up' : 'down'}">${names[i]}<br>${u ? '⬆ ON' : '⬇ OFF'}</button>`).join('')}</div><p id="fMsg"></p>`;
    $('#fMain').onclick = () => {
      st.main = !st.main; noise(0.1, 0.08); tone(st.main ? 300 : 200, 0.08, 'square', 0.06);
      if (st.main && st.br.every(b => b)) { closeModal(); S.paused = false; endPowerCut(); addCoins(4); task('power'); setTimeout(() => say('💡 Clunk… hummmm… POWER’S BACK! Lights, tills and freezers are on. +4 🪙', 3600), 1200); return; }
      draw(); if (st.main) $('#fMsg').textContent = '⚡ Click… it tripped straight away – some breakers are still down!';
    };
    $('#infoB').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { if (st.main) { sfx.buzz(); $('#fMsg').textContent = '🛑 Safety first! Switch MAIN off before touching the breakers.'; return; } st.br[+b.dataset.f] = !st.br[+b.dataset.f]; noise(0.08, 0.06); draw(); });
  };
  showInfo('⚡ Fuse box', '', 'Later'); draw();
}

// ---------- Black Friday / Christmas Eve rush ----------
const RUSH = { on: false, kind: '', t: 0, crowd: [], banners: [], chip: null, served0: 0, spawnQ: 0 };
const RUSH_KIND = { bf: { name: 'BLACK FRIDAY', bg: '#111', fg: '#ffeb3b', sub: 'Mega deals everywhere · When it’s gone, it’s gone!', msg: 'Attention shoppers! The Black Friday rush has started. Mega deals in every aisle!' },
  xe: { name: 'CHRISTMAS EVE', bg: '#b71c1c', fg: '#fff', sub: 'Last-minute gifts · We close at 4pm · Merry Christmas!', msg: 'Merry Christmas Eve shoppers! We close at four o’clock today. Last-minute gifts are in the middle aisle!' } };
function startRush(kind = 'bf', secs = 120) {
  if (RUSH.on) endRush(true);
  const K = RUSH_KIND[kind]; Object.assign(RUSH, { on: true, kind, t: secs, served0: S.stats.served });
  announce(K.msg, 4600);
  for (const [x, y, z, ry] of [[-8.8, 3.9, 3.6, 0], [0, 3.9, -8, 0], [-60, 6.2, -9, Math.PI / 2], [-90, 6.2, -10.5, 0], [-120, 6.2, -10.5, 0], [-8.8, 3.3, 5.7, 0]]) {
    const p = textPanel(4.2, 0.9, K.name, { bg: K.bg, fg: K.fg, sub: K.sub, px: 0.6 }, 1024); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); RUSH.banners.push(p);
    if (ry === 0 || ry === Math.PI / 2) { const b = p.clone(); b.rotation.y = ry + Math.PI; b.position.x += ry ? -0.01 : 0; b.position.z += ry ? 0 : -0.01; scene.add(b); RUSH.banners.push(b); }
  }
  const n = LOW ? 6 : 18;
  for (let k = 0; k < n; k++) {
    const p = kind === 'xe' && Math.random() < 0.5 ? personWith('none') : buildPerson(); if (kind === 'xe' && Math.random() < 0.4) { const h = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 8), M(0xd50000)); h.position.y = 1.75; p.add(h); }
    scene.add(p); RUSH.crowd.push(p);
    if (k % 2) { p.position.set(rand(-134, -44), 0, rand(-13, -8.5)); rushWander(p); }
    else { p.position.set(12 - k * 0.5, 0, 6.5 + rand(-0.15, 0.15)); rushQueue(p); }
  }
  if (!RUSH.chip) { const c = document.createElement('div'); c.className = 'rushChip'; $('#hud').appendChild(c); RUSH.chip = c; }
  RUSH.chip.classList.remove('hidden'); RUSH.chip.style.background = K.bg; RUSH.chip.style.color = K.fg;
  if (S.open) S.spawnT = Math.min(S.spawnT, 0.5);
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.15, 'triangle', 0.07, i * 0.12));
}
function rushWander(p) { if (!RUSH.on) return; walkNPC(p, [[rand(-134, -44), rand(-13, -8.5)]], rand(1.6, 2.6), () => setTimeout(() => rushWander(p), rand(200, 1500))); }
function rushQueue(p) { if (!RUSH.on) return; walkNPC(p, [[-6.6, 6.5], [-8.8, 4.2]], rand(1.1, 1.6), () => { if (!RUSH.on) return; p.position.set(rand(10, 14), 0, 6.5); rushQueue(p); }); }
function endRush(quiet) {
  if (!RUSH.on) return; RUSH.on = false;
  for (const p of RUSH.crowd) { stopNPC(p); scene.remove(p); } RUSH.crowd = []; for (const b of RUSH.banners) scene.remove(b); RUSH.banners = [];
  if (RUSH.chip) RUSH.chip.classList.add('hidden');
  if (quiet) return;
  const served = S.stats.served - RUSH.served0, bonus = 5 + served * 3, fund = 20000 + served * 2500; addCoins(bonus); addFund(fund, 'rush'); task('rush');
  showInfo(`🛍 ${RUSH_KIND[RUSH.kind].name} rush – done!`, `<p>Phew! The rush is over 😅</p><p>👥 Customers you served: <b>${served}</b><br>🪙 Bonus: <b>+${bonus}</b><br>💷 Store takings: <b>+${money(fund)}</b></p><p>Spend the takings on 🏬 store upgrades in the shop!</p>`, 'Phew! ✔');
}
function updateRush(dt) {
  if (!RUSH.on) return; RUSH.t -= dt;
  if (S.open && !X.cmode && S.spawnT > 1.2) S.spawnT = 1.2;
  if (RUSH.chip) { const s = Math.max(0, Math.ceil(RUSH.t)); RUSH.chip.textContent = `🛍 ${RUSH_KIND[RUSH.kind].name} RUSH · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} · served ${S.stats.served - RUSH.served0}`; RUSH.chip.classList.toggle('hidden', !!S.modal); }
  if (RUSH.t <= 0) endRush();
}

// ---------- random events + controls ----------
X.events = LS('events') ?? true;
const EV75 = { t: 100 };
function randomEvent() {
  const list = [];
  if (KID.st === 'none') list.push(startLostChild);
  if (!CARS.alarm) list.push(startAlarm);
  if (!CARS.bump && !CARS.alarm) list.push(startBump);
  if (ROB.st === 'none') list.push(startRobbery);
  if (!PWR.on) list.push(startPowerCut);
  if (list.length) pick(list)();
}
const _xcr75 = extraCtrlRows;
extraCtrlRows = function (row) {
  return _xcr75(row) + row('🎲 Random events', `<button data-c="ev_auto">${X.events ? 'ON' : 'OFF'}</button>`) +
    row('🛍 Rush event', `<button data-c="ev_bf">BLACK FRIDAY</button> <button data-c="ev_xe">XMAS EVE</button>`) +
    row('🧒 Lost child', `<button data-c="ev_child">START</button>`) + row('🚨 Car alarm', `<button data-c="ev_alarm">START</button>`) + row('💥 Car park bump', `<button data-c="ev_bump">START</button>`) +
    row('🦹 Shoplifter (no violence)', `<button data-c="ev_rob">START</button>`) + row('⚡ Power cut', `<button data-c="ev_power">${PWR.on ? 'ON NOW' : 'START'}</button>`) +
    row('📦 Click & Collect car', `<button data-c="ev_cc">CALL</button>`) + row('🚌 Route 7 bus', `<button data-c="ev_bus">CALL</button>`);
};
$('#tabCtrl').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.c || !b.dataset.c.startsWith('ev_')) return;
  const c = b.dataset.c;
  if (c === 'ev_auto') { X.events = !X.events; SS('events', X.events); renderCtrl(); return; }
  closeModal(); S.paused = false;
  ({ ev_bf: () => startRush('bf'), ev_xe: () => startRush('xe'), ev_child: () => startLostChild(), ev_alarm: startAlarm, ev_bump: startBump, ev_rob: startRobbery, ev_power: startPowerCut,
    ev_cc: () => { if (CC.st === 'away') CC.t = 0; else say('📦 A Click & Collect car is already here'); }, ev_bus: () => { if (BUS.st === 'away') BUS.nextT = 0; else say('🚌 The bus is already on its way'); } })[c]();
});
// minimap markers for active events
const _drawMini75 = drawMini;
drawMini = function () {
  _drawMini75(); if (!MAP.cv || typeof mctx === 'undefined') return;
  const k = 224 / 68, pts = [];
  if (KID.m) pts.push([KID.m.position.x, KID.m.position.z, '#ff4fa3', '🧒']);
  if (CARS.alarm) pts.push([CARS.alarm.x, CARS.alarm.z, '#ff9100', '🚨']);
  if (CARS.bump) pts.push([CARS.bump.rev.x, 68, '#ff9100', '💥']);
  if (ROB.thief && ROB.st !== 'none') pts.push([ROB.thief.position.x, ROB.thief.position.z, '#ff1744', '🦹']);
  if (PWR.on) pts.push([2.2, -40.4, '#ffeb3b', '⚡']);
  if (CC.st === 'wait') pts.push([CC_BAY, CC_Z - 3, '#2979ff', '📦']);
  for (const [x, z, col, ic] of pts) {
    const mx = clamp(112 + (x - player.pos.x) * k, 12, 212), my = clamp(112 + (z - player.pos.z) * k, 12, 182);
    mctx.fillStyle = col; mctx.strokeStyle = '#fff'; mctx.lineWidth = 3; mctx.beginPath(); mctx.arc(mx, my, 11, 0, 7); mctx.fill(); mctx.stroke();
    mctx.font = '13px Arial'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText(ic, mx, my + 1);
  }
};

// ---------- v7.5 wiring ----------
TASKS.push(['bus', 'Ride the Route 7 bus', 1, 5], ['cc', 'Hand out 2 Click & Collect orders', 2, 10], ['jam', 'Clear a barrier ticket jam', 1, 5], ['alarm', 'Sort out a car alarm', 1, 5],
  ['bump', 'Help after a car park bump', 1, 5], ['child', 'Reunite a lost child with their family', 1, 10], ['police', 'Call the police about a shoplifter', 1, 5], ['power', 'Fix a power cut', 1, 10], ['rush', 'Survive a Black Friday or Christmas Eve rush', 1, 15]);
buildStoreUps(); buildBus(); buildCC(); buildTickets(); buildOverflow(); buildRobGates(); buildFuseBox();
addI({ posFn: () => KID.m ? KID.m.position : V(0, 0, -999), r: 2.2, prio: 4, label: () => KID.st === 'lost' ? `🧒 Help ${KID.name} – they’re lost` : null, use: kidUse });
buildMapCanvas();
const _umV75 = updateMore;
updateMore = dt => {
  _umV75(dt);
  updateNPCs(dt); updateBus(dt); updateCC(dt); updateBump(dt); updateKid(dt); updateRob(dt); updateRush(dt);
  if (CARS.alarm) { const c = CARS.alarm; c.t += dt; const on = Math.floor(c.t * 3) % 2 === 0; c.ind.forEach(l => l.visible = on); if (Math.floor(c.t * 3) !== Math.floor((c.t - dt) * 3) && Math.hypot(player.pos.x - c.x, player.pos.z - c.z) < 70) tone(on ? 1250 : 900, 0.25, 'square', 0.025); if (c.t > 90 && !c.owner) alarmOwner(); }
  if (SU.jet && SU.jet.parent.visible) SU.jet.rotation.y += dt * 3;
  if (SU.swing) { SU.swingT = Math.max(0, (SU.swingT || 0) - dt); SU.swing.rotation.z = Math.sin(now() / 450) * (0.15 + Math.min(1, SU.swingT) * 0.6); }
  if (PWR.on) { PWR.t += dt; PWR.em.forEach((l, i) => l.visible = Math.sin(PWR.t * 7 + i) > -0.9); hemi.intensity = 0.22; sun.intensity = Math.min(sun.intensity, 0.25); }
  if (X.events && S.mode === 'walk' && !S.modal && !X.drone && !RUSH.on) { EV75.t -= dt; if (EV75.t <= 0) { EV75.t = rand(150, 260); randomEvent(); } }
};
Object.assign(window.__game, { v75: { V75, BUS, CC, TIX, CARS, KID, ROB, PWR, RUSH, SU, STORE_UP, EV75, startRush, endRush, startLostChild, startAlarm, startBump, startRobbery, callPolice, startPowerCut, endPowerCut, openFuse, openCC, ccArrive, boardBus, takeTicket, payParking, fixJam, helpBump, alarmOwner, kidUse, applyStoreUps, addFund, renderShop: () => renderShop(), walk: dt => updateWalk(dt) } });

// =====================================================================
// ---------- v7.5: thermal receipt printers on every till + SCO ----------
// =====================================================================
const RCP = { list: [], by: {}, emptyT: 70, ambT: 6, trans: 1000 + randi(0, 8000), hits: [], tap: null };
const RCP_TEX = canvasTex(64, 256, (g, w, h) => {
  g.fillStyle = '#fbfbf7'; g.fillRect(0, 0, w, h); g.fillStyle = '#555';
  g.fillStyle = '#0b1f5c'; g.fillRect(14, 6, 36, 16); g.fillStyle = '#fff'; g.font = 'bold 12px monospace'; g.textAlign = 'center'; g.fillText('ALDI', w / 2, 18); g.fillStyle = '#444';
  for (let y = 34; y < h - 34; y += 11) { const a = 6 + Math.random() * 26; g.fillRect(5, y, a, 3); g.fillRect(w - 18, y, 12, 3); }
  g.fillRect(5, h - 46, 54, 4);
  for (let x = 6; x < w - 6; x += 3) if (Math.random() < 0.6) g.fillRect(x, h - 26, 2, 16);
});
const RCP_GEO = new THREE.PlaneGeometry(0.066, 1); RCP_GEO.translate(0, 0.5, 0);
function makePrinter(key, label, x, y, z, ry, parent, extra = {}) {
  const sg = new THREE.Group(), body = M(0x26292e);
  box(0.16, 0.085, 0.18, body, 0, 0.0425, 0, sg); // base
  box(0.14, 0.012, 0.012, M(0x0d0e10), 0, 0.09, 0.055, sg); // paper slot
  box(0.13, 0.03, 0.006, M(0x3a3f45), 0, 0.03, 0.091, sg); // front panel
  sg.position.set(x, y, z); sg.rotation.y = ry; sg.updateMatrixWorld(true);
  const p = Object.assign({ key, label, x, y, z, ry, empty: false, last: null, paperT: 0, paperH: 0, hangT: 0, lidT: 0, busy: false }, extra);
  const g = new THREE.Group(); g.position.copy(sg.position); g.rotation.y = ry;
  // hinged lid (dark grey with a lighter top) – opens when changing the roll
  const hinge = new THREE.Group(); hinge.position.set(0, 0.085, -0.09); g.add(hinge);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.022, 0.135), M(0x3d4248)); lid.position.set(0, 0.011, 0.0675); hinge.add(lid);
  const btn = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.02), M(0x9aa1a8)); btn.position.set(0.05, 0.024, 0.11); hinge.add(btn);
  p.hinge = hinge;
  // status LED on the front
  p.led = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, 0.006), new THREE.MeshBasicMaterial({ color: 0x00e676 })); p.led.position.set(0.055, 0.06, 0.092); g.add(p.led);
  // paper roll inside (shown when the lid's open) + the receipt that feeds out of the slot
  p.roll = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 14), M(0xf5f5f0)); p.roll.rotation.z = Math.PI / 2; p.roll.position.set(0, 0.05, -0.02); p.roll.visible = false; g.add(p.roll);
  p.paper = new THREE.Mesh(RCP_GEO, new THREE.MeshBasicMaterial({ map: RCP_TEX, side: THREE.DoubleSide })); p.paper.position.set(0, 0.092, 0.058); p.paper.rotation.x = -0.1; p.paper.scale.y = 0.001; p.paper.visible = false; g.add(p.paper);
  p.stub = new THREE.Mesh(new THREE.BoxGeometry(0.066, 0.008, 0.004), M(0xfbfbf7)); p.stub.position.set(0, 0.096, 0.058); g.add(p.stub);
  p.hit = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), new THREE.MeshBasicMaterial({ visible: false })); p.hit.position.y = 0.12; p.hit.userData.printer = p; g.add(p.hit);
  (parent || scene).add(g); p.g = g; p.static = sg;
  RCP.list.push(p); RCP.by[key] = p; RCP.hits.push(p.hit);
  addIL({ pos: V(x + Math.sin(ry) * 0.5, 1, z + Math.cos(ry) * 0.5), r: extra.r || 1.0,
    prio: () => p.empty ? 2.6 : (p.hangT > 0 ? 2.2 : 0.2),
    label: () => p.empty ? (X.cmode ? `🧾 ${label}: printer out of paper` : `🧻 Change the paper roll – ${label}`) : p.last ? `🧾 Read the receipt – ${label}` : `🧾 Receipt printer – ${label}`,
    use: () => tapPrinter(p) }, 0);
  return p;
}
function rcpStatic(list, parent) { const g = new THREE.Group(); for (const p of list) { p.static.updateMatrixWorld(true); g.add(p.static); } (parent || scene).add(LOW ? g : mergeGroup(g)); }

function buildPrinters() {
  const mainT = [], mainS = [], megaT = [], megaS = [];
  // our till (Till 3): replaces the old beige box under the screen
  const pp = world.printerPos || V(0.19, DESK_Y + 0.09, -0.33);
  const mine = stations.find(s => s.kind === 'mytill');
  mainT.push(makePrinter('T3', `Till ${TILL_NO}`, pp.x, DESK_Y + 0.032, pp.z, -0.2, null, { st: mine, kind: 'mytill', n: TILL_NO, r: 1.3 }));
  scene.traverse(o => { if (o.isMesh && o !== mainT[0].hit && o.geometry && o.geometry.parameters && o.geometry.parameters.width === 0.15 && Math.abs(o.getWorldPosition(V(0, 0, 0)).distanceTo(pp)) < 0.02) o.visible = false; });
  // the other staffed tills 1–10
  for (const sg of signs) if (sg.x !== undefined && (!LOW || Math.abs(sg.x) < 3)) {
    const st = stations.find(s => s.kind === 'till' && s.sg === sg);
    mainT.push(makePrinter('T' + sg.n, `Till ${sg.n}`, sg.x + 0.22, DESK_Y, -0.3, -0.2, null, { st, sg, kind: 'till', n: sg.n }));
  }
  // self-checkouts 1–15
  for (const st of stations) if (st.kind === 'sco') { const p = makePrinter('S' + st.n, `Self-checkout ${st.n}`, st.x + 0.19, 0.94, st.z - 0.13, 0, null, { st, kind: 'sco', n: st.n }); st.printer = p; mainS.push(p); }
  if (mine) mine.printer = mainT[0];
  for (const p of mainT) if (p.st) p.st.printer = p;
  rcpStatic(mainT); rcpStatic(mainS);
  // megastore tills 7–15 and self-checkouts 21–32
  const fz = MEGA.zones.find(z => z.name === 'front'), par = fz ? fz.g : scene;
  for (let i = 0; i < 9; i++) { const sx = -124 + i * 3; megaT.push(makePrinter('M' + (7 + i), `Megastore Till ${7 + i}`, sx - 0.2, 0.85, 0.35, -Math.PI / 2, par, { kind: 'mtill', n: 7 + i, mega: true })); }
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) { const k = r * 6 + i, x = -95 + i * 3.4, zz = r ? -0.6 : -4.2; megaS.push(makePrinter('Q' + (21 + k), `Self-checkout ${21 + k}`, x + 0.17, 1.0, zz + 0.1, 0, par, { kind: 'msco', n: 21 + k, mega: true })); }
  rcpStatic(megaT, par); rcpStatic(megaS, par);
}

// ---- receipts ----
function rcpItems(n) {
  const out = []; for (let k = 0; k < n; k++) { const d = pick(PRODUCTS); out.push({ name: d.name, price: d.p || 99 }); }
  if (Math.random() < 0.25) out.push({ name: 'Bag for life', price: 65 });
  return out;
}
function rcpMake(p, lines, method, tendered, change, by) {
  lines = lines.filter(l => !l.voided && !l.void || /^PRICE OVR|^🎟|^COUPON/.test(l.name || ''));
  const tot = lines.reduce((s, l) => s + l.price, 0);
  if (!method) { method = Math.random() < 0.65 ? 'CONTACTLESS VISA' : 'CASH'; if (method === 'CASH') { tendered = [500, 1000, 2000, 5000].find(n => n >= tot) || Math.ceil(tot / 1000) * 1000; change = tendered - tot; } }
  return { where: p.label, till: p.label, by: by || (p.sg && p.sg.staff && (p.sg.staff.name || 'Colleague')) || (p.kind.includes('sco') ? p.label : 'Colleague'), lines, tot, method, tendered: tendered || tot, change: change || 0, time: new Date(), trans: ++RCP.trans, op: 100 + (p.n || 0) * 7 };
}
function rcpPrint(p, r, opts = {}) {
  if (!p) return;
  const near = S.mode !== 'walk' ? p.kind === 'mytill' : Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 14;
  if (p.empty) {
    if (near || opts.player) { tone(300, 0.25, 'square', 0.05); tone(240, 0.3, 'square', 0.05, 0.3); say(`🧾 ${p.label}: no paper – the receipt couldn’t print! ${X.cmode ? 'A colleague will change the roll 🙋' : 'Change the paper roll 🧻'}`, 3200); }
    if (r) p.pending = r; return;
  }
  p.last = r; p.busy = true; p.paperT = 0; p.paperH = Math.min(0.3, 0.12 + 0.016 * (r ? r.lines.length : 6)); p.paper.visible = true; p.paper.scale.y = 0.001; p.hangT = opts.player ? 25 : rand(4, 8);
  if (near) whirr(); p.uses = (p.uses || 0) + 1;
}
function whirr() {
  if (!settings.sound) return;
  tone(140, 0.85, 'sawtooth', 0.025); tone(285, 0.85, 'square', 0.012); noise(0.85, 0.035);
  for (let k = 0; k < 8; k++) tone(900 + (k % 2) * 120, 0.02, 'square', 0.015, k * 0.1);
  tone(1600, 0.05, 'triangle', 0.03, 0.95); // tear
}
function updatePrinters(dt) {
  const t = now() / 1000;
  for (const p of RCP.list) {
    if (p.empty) p.led.material.color.setHex(Math.floor(t * 3) % 2 ? 0xff1744 : 0x330000);
    else p.led.material.color.setHex(p.busy ? 0xffc400 : 0x00e676);
    p.stub.visible = !p.empty;
    if (p.busy) { p.paperT += dt; const q = Math.min(1, p.paperT / 0.9); p.paper.scale.y = Math.max(0.001, p.paperH * q); p.paper.rotation.x = -0.1 - 0.25 * q; if (q >= 1) p.busy = false; }
    else if (p.paper.visible && p.hangT > 0) { p.hangT -= dt; if (p.hangT <= 0) p.paper.visible = false; }
    if (p.lidT > 0) { p.lidT -= dt; const o = p.lidT > 1.6 ? Math.min(1, (2.6 - p.lidT) * 3) : Math.max(0, (p.lidT - 0.3) * 1.2); p.hinge.rotation.x = -1.6 * Math.min(1, o); p.roll.visible = o > 0.05; p.roll.position.y = 0.08 + Math.max(0, p.lidT - 1.3) * 0.18; if (p.lidT <= 0) { p.hinge.rotation.x = 0; p.roll.visible = false; } }
  }
  if (!S.started || X.closed) return;
  // the other tills and self-checkouts finish sales now and then
  RCP.ambT -= dt;
  if (RCP.ambT <= 0) {
    RCP.ambT = LOW ? rand(9, 16) : rand(4, 9);
    const cand = RCP.list.filter(p => !p.busy && !p.empty && (p.kind === 'till' ? p.sg.open && !(p.st && (p.st.oos || p.st.fault)) : p.kind === 'mtill' || p.kind === 'msco') && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 30);
    if (cand.length) { const p = pick(cand); rcpPrint(p, rcpMake(p, rcpItems(randi(2, 9)))); }
  }
  // 'paper roll empty' fault now and then (staff mode)
  if (!X.cmode) {
    RCP.emptyT -= dt;
    if (RCP.emptyT <= 0) {
      RCP.emptyT = RCP.force ? 1e9 : rand(60, 120);
      const cand = RCP.list.filter(p => !p.empty && !(p.st && p.st.fault) && Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 40);
      if (cand.length) paperOut(pick(cand));
    }
  }
}
function paperOut(p, silent) {
  if (!p || p.empty) return;
  if (p.st) { setFault(p.st, 'paper', true); }
  p.empty = true; p.paper.visible = false; p.hangT = 0; p.busy = false;
  if (!silent) { tone(1046, 0.12, 'sine', 0.08); tone(784, 0.18, 'sine', 0.08, 0.14); say(`🧻 ${p.label}: receipt printer has run out of paper – go and change the roll!`, 3600); }
}
function refill(p, msg) {
  p.empty = false; p.lidT = 2.6; noise(0.5, 0.05); tone(500, 0.06, 'square', 0.05, 0.4); tone(700, 0.06, 'square', 0.05, 2.0);
  setTimeout(() => { const r = p.pending || rcpMake(p, [{ name: '*** TEST PRINT ***', price: 0 }, { name: 'New paper roll fitted', price: 0 }], 'TEST', 0, 0, 'Dominik'); p.pending = null; rcpPrint(p, r, { player: true }); }, 2700);
  if (msg) say(msg, 3000);
}
function tapPrinter(p) {
  ac();
  if (p.empty) {
    if (X.cmode) { say('🙋 “Sorry! The receipt roll’s run out – I’ll change it for you.”', 3000); setTimeout(() => { if (p.empty) { if (p.st) setFault(p.st, null, true); refill(p); } }, 2500); return; }
    if (p.st) { fixed(p.st, `New paper roll fitted at ${p.label} 🧻`); return; }
    p.empty = false; refill(p); sfx.coin(); addCoins(3); task('fault'); say(`✔ New paper roll fitted at ${p.label} 🧻 +3 🪙`, 3000); return;
  }
  if (!p.last) { tone(1400, 0.04, 'square', 0.04); return say(`🧾 ${p.label}: no receipt yet – finish a sale here and it’ll print ✔`, 2600); }
  p.paper.visible = false; p.hangT = 0; S.paused = S.mode === 'walk' ? S.paused : S.paused;
  showReceipt(p.last, null);
}
// keep printers in step with the existing paper fault + staff-menu fix
const _setFault75e = setFault;
setFault = function (st, f, silent) {
  _setFault75e(st, f, silent);
  const p = st && st.printer; if (!p) return;
  if (f === 'paper') { p.empty = true; p.paper.visible = false; p.hangT = 0; p.busy = false; }
  else if (!f && p.empty) refill(p);
};

// ---- hooks: which sale prints where ----
const _cardAnim75e = cardAnim; cardAnim = function (c) { RCP.pay = { method: 'CONTACTLESS VISA', tendered: 0, change: 0 }; return _cardAnim75e(c); };
const _openCash75e = openCash; openCash = function (c) { const r = _openCash75e(c); if (cashState) RCP.pay = { method: 'CASH', tendered: cashState.given, change: cashState.due }; return r; };
const _completeSale75e = completeSale;
completeSale = function (c) {
  const r = _completeSale75e(c);
  try { const p = RCP.by['T' + TILL_NO], pay = RCP.pay || {}; rcpPrint(p, rcpMake(p, (c.lines || []).slice(), pay.method || 'CONTACTLESS VISA', pay.tendered, pay.change, 'Dominik'), { player: true }); RCP.pay = null; } catch (e) { console.warn(e); }
  return r;
};
printReceipt = function () {
  const p = RCP.by['T' + TILL_NO];
  kpShow(p && p.empty ? 'PRINTER: NO PAPER 🧻' : S.lastSale ? `RECEIPT PRINTED ${money(S.lastSale)} 🧾` : 'RECEIPT PRINTED 🧾');
  if (p) rcpPrint(p, p.last || rcpMake(p, [{ name: 'NO SALE', price: 0 }], 'COPY', 0, 0, 'Dominik'), { player: true });
};
const _custPaid75e = custPaid;
custPaid = function (where, by, lines, method, tendered, change) {
  const r = _custPaid75e(where, by, lines, method, tendered, change);
  if (/^Till/.test(where) && typeof CT !== 'undefined' && CT.sg) {
    const p = RCP.by[(CT.sg.mega ? 'M' : 'T') + CT.sg.n];
    if (p) { const R = rcpMake(p, lines.slice(), method, tendered, change, by); rcpPrint(p, R, { player: true }); CUST.lastR = R; }
  }
  return r;
};
const _scoFinish75e = scoFinish;
scoFinish = function (method, tendered, change) {
  const st = scoSt; _scoFinish75e(method, tendered, change);
  const m = ($('#scoTitle').textContent.match(/(\d+)\s*$/) || [])[1], n = +m;
  const p = n >= 21 ? RCP.by['Q' + n] : st && st.printer;
  if (p) { const R = Object.assign(rcpMake(p, scoS.lines.slice(), method, tendered, change, scoS.receipt && scoS.receipt.by), { where: p.label }); scoS.receipt = R; if (X.cmode) CUST.lastR = R; rcpPrint(p, R, { player: true }); }
};
const _updateSCO75e = updateSCO;
updateSCO = function (dt) {
  const done = stations.filter(s => s.kind === 'sco' && s.cust && !s.fault && s.custT - dt <= 0);
  _updateSCO75e(dt);
  for (const s of done) if (!s.cust && s.printer) rcpPrint(s.printer, rcpMake(s.printer, rcpItems(randi(3, 10))));
};

// ---- Aldi-style itemised receipt ----
showReceipt = function (r, back) {
  if (!r) return;
  const d = r.time instanceof Date ? r.time : new Date(), till = r.till || r.where || 'Till';
  const tn = (String(till).match(/(\d+)/) || [, TILL_NO])[1];
  const L = r.lines.map(l => `<div class="r"><span>${esc(l.name)}</span><span>${money(l.price)}${l.price < 0 ? '' : ' A'}</span></div>`).join('');
  const card = /VISA|CARD|CONTACTLESS/i.test(r.method || '');
  $('#rcptBody').innerHTML = `<div class="c rLogo"><span>ALDI</span></div><div class="c">ALDI STORES · fan game store<br>Megastore, 1 Christmas Lane, Anytown<br>VAT No. 000 1234 56</div><hr>` +
    `<div class="r"><span>${esc(till.toUpperCase())}</span><span>STORE 0815</span></div><div class="r"><span>OP ${String(r.op || 100 + tn * 7).padStart(4, '0')}</span><span>TRANS ${String(r.trans || 1000 + randi(0, 8999)).padStart(5, '0')}</span></div>` +
    `<div class="r"><span>${d.toLocaleDateString('en-GB')}</span><span>${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span></div><hr>` +
    `<div class="r"><span>DESCRIPTION</span><span>£</span></div>${L}<hr>` +
    `<div class="r rTot"><b>TOTAL</b><b>${money(r.tot)}</b></div><div class="r"><span>${r.lines.length} ITEM${r.lines.length === 1 ? '' : 'S'}</span><span></span></div>` +
    `<div class="r"><span>${esc(r.method || 'CARD')}</span><span>${money(r.tendered || r.tot)}</span></div>` +
    `<div class="r"><span>CHANGE</span><span>${money(r.change || 0)}</span></div>` +
    (card ? `<div class="c" style="font-size:11px">CARD **** **** **** ${String(1000 + (tn * 373) % 9000)} · AUTH ${String(100000 + (r.trans || 1) * 37 % 900000)}<br>CUSTOMER COPY · PLEASE RETAIN</div>` : '') +
    `<hr><div class="c">A = VAT 0%/20% items<br>Served by ${esc(r.by || 'you')}<br><b>Thank you for shopping at ALDI</b><br>Like brands. Only cheaper. 😉<br><span class="rBar">▌▌▍▌▍▍▌▌▍▌▍▌▌▍▌▍▍▌</span><br>${d.toLocaleString('en-GB')}</div>`;
  RC.back = back; openModal('receipt'); noise(0.45, 0.04);
};

// tap a printer directly (seated at Till 3, or walking past one)
canvas.addEventListener('pointerdown', e => {
  if (!S.started || S.paused || S.modal || !RCP.hits.length) return;
  if (S.mode === 'walk') { RCP.tap = { x: e.clientX, y: e.clientY, t: now() }; return; }
  setNDC(e); const p = RCP.by['T' + TILL_NO];
  if (p && ray.intersectObject(p.hit, false).length) { e.stopImmediatePropagation(); e.preventDefault(); tapPrinter(p); }
}, { capture: true });
canvas.addEventListener('pointerup', e => {
  const t = RCP.tap; RCP.tap = null;
  if (!t || S.mode !== 'walk' || S.modal || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 10 || now() - t.t > 400) return;
  setNDC(e);
  const near = RCP.list.filter(p => Math.hypot(player.pos.x - p.x, player.pos.z - p.z) < 3.2).map(p => p.hit);
  const h = near.length ? ray.intersectObjects(near, false) : [];
  if (h.length) tapPrinter(h[0].object.userData.printer);
});

buildPrinters();
TASKS.push(['paperroll', 'Change an empty receipt paper roll', 1, 10]);
const _fixedTask75e = fixed; fixed = function (st, msg) { _fixedTask75e(st, msg); if (/paper roll/i.test(msg)) task('paperroll'); };
const _umR75 = updateMore; updateMore = dt => { _umR75(dt); updatePrinters(dt); };
const _drawMiniR75 = drawMini;
drawMini = function () {
  _drawMiniR75(); if (!MAP.cv || typeof mctx === 'undefined') return;
  const k = 224 / 68;
  for (const p of RCP.list) if (p.empty) {
    const mx = clamp(112 + (p.x - player.pos.x) * k, 12, 212), my = clamp(112 + (p.z - player.pos.z) * k, 12, 182);
    mctx.fillStyle = '#ffffff'; mctx.strokeStyle = '#e3203a'; mctx.lineWidth = 3; mctx.beginPath(); mctx.arc(mx, my, 11, 0, 7); mctx.fill(); mctx.stroke();
    mctx.font = '13px Arial'; mctx.textAlign = 'center'; mctx.textBaseline = 'middle'; mctx.fillText('🧻', mx, my + 1);
  }
};
Object.assign(window.__game, { rcp: { RCP, paperOut, tapPrinter, rcpPrint, rcpMake, rcpItems, refill } });

// =====================================================================
// ---------- v7.6: zoomable lane screen + till keypad, store detail -----
// =====================================================================
const ZOOM = { on: false, kind: null, t: 0, khit: [], cv: null, st: null };
(function () {
  ZOOM.cv = $('#zoomC');
  $('#zoomClose').onclick = () => closeZoom();
  const tap = e => { if (!ZOOM.on) return; e.preventDefault(); e.stopPropagation(); zoomTap(e); };
  ZOOM.cv.addEventListener('pointerdown', tap);
})();

function openZoom(kind, extra) {
  ac(); ZOOM.on = true; ZOOM.kind = kind; ZOOM.st = extra || null; S.modal = 'zoomUI';
  $('#zoomUI').classList.add('show');
  $('#zoomTitle').textContent = kind === 'kb' ? 'Till keyboard' : kind === 'sco' ? `Self-checkout ${(extra && extra.n) || ''}` : 'Lane screen';
  if (typeof view !== 'undefined' && view === 'kb') { view = 'pov'; layout(); }
  $('#bMore').textContent = kind === 'kb' ? '✖' : '⌨️';
  drawZoom();
}
function closeZoom() {
  if (!ZOOM.on) return;
  ZOOM.on = false; ZOOM.kind = null; ZOOM.st = null;
  $('#zoomUI').classList.remove('show');
  if (S.modal === 'zoomUI') S.modal = null;
  if ($('#bMore')) $('#bMore').textContent = '⌨️';
}
const _closeModal76 = closeModal;
closeModal = function () { if (ZOOM.on) closeZoom(); _closeModal76(); };

// ---- selected lane / SCO live basket ----
function laneBasket(n) {
  if (n === TILL_NO) {
    const c = current(), st = laneStatus(n);
    return { n, mine: true, who: 'Dominik', status: st[0], flag: st[1], lines: c ? c.lines.filter(l => !l.voided) : [], tot: c ? (c.phase === 'paying' ? c.total$ : custTotal(c)) : 0, paying: !!(c && c.phase === 'paying'), empty: !c || !c.lines.length, help: st[0] === 'Help needed' || (typeof stations !== 'undefined' && (stations.find(s => s.kind === 'mytill') || {}).fault) };
  }
  UI.lives = UI.lives || {};
  const st = laneStatus(n), sg = signs.find(s => s.n === n), fault = typeof stations !== 'undefined' && (stations.find(s => s.kind === 'till' && s.n === n) || {}).fault;
  let b = UI.lives['L' + n];
  if (!b || b.st !== st[0]) {
    const lines = (st[0] === 'Closed' || st[0] === 'Waiting') ? [] : Array.from({ length: randi(3, 9) }, () => { const d = pick(PRODUCTS); return { name: d.name, price: d.p || 99 }; });
    b = UI.lives['L' + n] = { st: st[0], lines, tot: lines.reduce((s, l) => s + l.price, 0), who: (sg && sg.staff && (sg.staff.name || sg.staff)) || 'Colleague' };
  }
  return { n, who: b.who, status: st[0], flag: st[1], lines: b.lines, tot: b.tot, paying: st[0] === 'Paying', empty: !b.lines.length, help: st[0] === 'Help needed' || !!fault, fault };
}
function scoBasket(n) {
  const st = typeof stations !== 'undefined' && stations.find(s => s.kind === 'sco' && s.n === n);
  const mega = n >= 21;
  UI.lives = UI.lives || {};
  if (st) {
    const status = st.oos ? 'Closed' : st.fault ? 'Help needed' : st.susp ? 'Suspended' : (st.cust || st.player) ? 'Scanning' : 'Waiting';
    let b = UI.lives['S' + n];
    if (!b || b.st !== status) {
      const lines = (status === 'Scanning' || status === 'Help needed' || status === 'Suspended') ? Array.from({ length: randi(2, 8) }, () => { const d = pick(PRODUCTS); return { name: d.name, price: d.p || 99 }; }) : [];
      b = UI.lives['S' + n] = { st: status, lines, tot: lines.reduce((s, l) => s + l.price, 0) };
    }
    return { n, sco: true, who: st.player ? 'you' : 'Self-checkout', status, flag: st.oos ? 0 : st.fault ? 2 : 1, lines: b.lines, tot: b.tot, empty: !b.lines.length, help: !!st.fault, fault: st.fault, st };
  }
  // megastore SCOs 21–32 (not full stations)
  const k = (now() / 1000 + n * 5.1) % 28, status = k < 16 ? 'Scanning' : k < 22 ? 'Paying' : 'Waiting';
  let b = UI.lives['Q' + n];
  if (!b || b.st !== status) {
    const lines = status === 'Waiting' ? [] : Array.from({ length: randi(2, 7) }, () => { const d = pick(PRODUCTS); return { name: d.name, price: d.p || 99 }; });
    b = UI.lives['Q' + n] = { st: status, lines, tot: lines.reduce((s, l) => s + l.price, 0) };
  }
  return { n, sco: true, who: 'Self-checkout', status, flag: 1, lines: b.lines, tot: b.tot, empty: !b.lines.length, help: false };
}
function selectedInfo() {
  if ((UI.screen === 'lanes' || UI.screen === 'mtl') && UI.sel) return laneBasket(UI.sel);
  if ((UI.screen === 'sco' || UI.screen === 'msco') && UI.sel) return scoBasket(UI.sel);
  return laneBasket(TILL_NO);
}

// mutate tabs: Status → Device, add Approve Help
if (UI_TABS.Status && !UI_TABS.Device) { UI_TABS.Device = UI_TABS.Status; delete UI_TABS.Status; }
if (UI_TABS.Lane && !UI_TABS.Lane[1].some(b => b[1] === 'approve')) UI_TABS.Lane[1].push(['Approve Help', 'approve']);

const _drawTillUI76 = drawTillUI;
drawTillUI = function () {
  const c = screenTex.userData.canvas, g = screenTex.userData.g, W = c.width, H = c.height, u = W / 640; const R = UI.regions = [];
  g.save(); g.scale(u, u); g.textBaseline = 'middle';
  g.fillStyle = '#e8eef6'; g.fillRect(0, 0, 640, 480);
  g.fillStyle = '#0b2a6b'; g.fillRect(0, 0, 640, 40);
  drawAldiLogo(g, 8, 6, 28);
  g.textAlign = 'left'; g.font = 'bold 16px Arial'; g.fillStyle = '#fff'; g.fillText(`Lane ${TILL_NO} · ${S.open ? 'Signed on: Dominik' : 'Closed'}${X.keyIn ? ' · 🔑 Mgr' : ''}${X.suspended ? ' · ⏸' : ''}`, 44, 20);
  for (const [lab, x, w, act] of [['Change Screen', 392, 120, 'chg'], ['Unselect Lane', 518, 116, 'unsel']]) { rr(g, x, 7, w, 26, 6, '#dfe6ef'); g.fillStyle = '#0b1f5c'; g.font = 'bold 13px Arial'; g.textAlign = 'center'; g.fillText(lab, x + w / 2, 21); R.push({ x, y: 7, w, h: 26, act }); }
  const info = selectedInfo();
  const title = UI.enq ? 'Item Enquiry' : (UI.sel ? `${info.sco ? 'SCO' : 'Lane'} ${info.n} · ${info.status}` : 'Your Shopping');
  g.textAlign = 'left'; g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.fillText(title, 10, 54);
  rr(g, 8, 64, 314, 170, 6, info.help ? '#ffcdd2' : '#cfe9fb');
  if (UI.enq) {
    const list = UI.enqList || (UI.enqList = PRODUCTS.filter(p => p && p.name && !p.coupon && p.p > 0));
    const start = UI.enqScroll || 0, rows = list.slice(start, start + 8);
    rows.forEach((d, k) => {
      const y = 76 + k * 20; if (k === 0) rr(g, 12, y - 9, 274, 19, 4, '#fff3c4');
      g.fillStyle = '#111'; g.textAlign = 'left'; g.font = '12px Arial';
      let n = d.name; if (n.length > 28) n = n.slice(0, 27) + '…';
      g.fillText(n, 16, y); g.textAlign = 'right'; g.fillText(money(d.p), 282, y);
      R.push({ x: 12, y: y - 9, w: 274, h: 19, act: 'enqpick:' + (start + k) });
    });
    g.fillStyle = '#0b1f5c'; g.font = '11px Arial'; g.textAlign = 'left'; g.fillText('Tap an item · or type a code on the keypad', 16, 226);
  } else if (info.paying) {
    g.textAlign = 'center'; g.fillStyle = '#0b1f5c'; g.font = 'bold 20px Arial'; g.fillText('TOTAL TO PAY', 160, 110);
    g.fillStyle = '#d50000'; g.font = 'bold 42px Arial'; g.fillText(money(info.tot), 160, 160); g.fillStyle = '#333'; g.font = 'bold 14px Arial'; g.fillText(info.mine ? 'Cash or card – finish on the till' : `Cashier: ${info.who}`, 160, 205);
  } else if (!info.empty) {
    const rows = info.lines.slice(-8).reverse();
    rows.forEach((l, k) => { const y = 76 + k * 20; if (k === 0) rr(g, 12, y - 9, 274, 19, 4, '#fff3c4'); g.fillStyle = l.void || l.voided ? '#d50000' : '#111'; g.textAlign = 'left'; g.font = (k === 0 ? 'bold ' : '') + '12px Arial'; let n = l.name; if (n.length > 30) n = n.slice(0, 29) + '…'; g.fillText(n, 16, y); g.textAlign = 'right'; g.fillText(money(l.price), 282, y); });
  } else {
    g.textAlign = 'center'; g.fillStyle = '#0b1f5c'; g.font = 'bold 18px Arial';
    const msg = info.status === 'Closed' ? `${info.sco ? 'SCO' : 'Lane'} ${info.n} is closed` : UI.sel ? `${info.sco ? 'SCO' : 'Lane'} ${info.n}: ${info.status}` : (S.open ? (current() ? 'Scan the first item' : 'Waiting for customers…') : 'Scan staff barcode to sign on');
    g.fillText(msg, 160, 130);
    if (!UI.sel && S.lastSale) { g.font = '14px Arial'; g.fillText('Last sale ' + money(S.lastSale), 160, 165); }
    if (UI.sel) { g.font = '13px Arial'; g.fillText(info.who ? `Operated by ${info.who}` : '', 160, 165); }
  }
  if (info.help && !UI.enq) {
    rr(g, 20, 200, 260, 26, 6, '#c62828'); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = 'bold 13px Arial'; g.fillText('✓ Approve help', 150, 213);
    R.push({ x: 20, y: 200, w: 260, h: 26, act: 'btn:approve' });
  }
  rr(g, 292, 70, 24, 70, 4, '#9cc9e8'); rr(g, 292, 156, 24, 70, 4, '#9cc9e8'); g.fillStyle = '#0b1f5c'; g.textAlign = 'center'; g.font = 'bold 14px Arial'; g.fillText('▲', 304, 105); g.fillText('▼', 304, 191);
  R.push({ x: 292, y: 70, w: 24, h: 70, act: 'scroll:-1' }, { x: 292, y: 156, w: 24, h: 70, act: 'scroll:1' });
  rr(g, 8, 240, 314, 34, 6, '#ffffff'); g.fillStyle = '#0b1f5c'; g.textAlign = 'left'; g.font = 'bold 16px Arial'; g.fillText('Total', 18, 257);
  g.textAlign = 'right'; g.font = 'bold 22px Arial'; g.fillText(info.empty && !info.paying ? '£0.00' : money(info.tot || 0), 314, 257);
  rr(g, 8, 280, 314, 26, 4, '#111'); g.fillStyle = '#5dff9a'; g.textAlign = 'left'; g.font = 'bold 15px monospace';
  const msg = X.kbBuf ? '> ' + X.kbBuf : (X.kbMsg && now() - X.kbMsgT < 6000 ? X.kbMsg : '> _'); g.fillText((msg.length > 34 ? msg.slice(0, 34) : msg) + (X.qty > 1 ? `  QTY ${X.qty}×` : ''), 14, 293);
  Object.keys(UI_TABS).forEach((t, i) => { const x = 8 + i * 79; rr(g, x, 312, 75, 28, 6, UI_TABS[t][0]); if (UI.tab === t) { g.strokeStyle = '#0b1f5c'; g.lineWidth = 2; g.stroke(); } g.fillStyle = '#222'; g.textAlign = 'center'; g.font = 'bold 12px Arial'; g.fillText(t, x + 37, 326); R.push({ x, y: 312, w: 75, h: 28, act: 'tab:' + t }); });
  const [tc, btns] = UI_TABS[UI.tab] || UI_TABS.Transaction;
  btns.slice(0, 6).forEach(([lab, act], i) => { const x = 8 + (i % 3) * 105, y = 348 + Math.floor(i / 3) * 34, h = 32; rr(g, x, y, 100, h, 6, tc); g.fillStyle = '#222'; g.textAlign = 'center'; g.font = 'bold 12px Arial'; g.fillText(lab, x + 50, y + 16); R.push({ x, y, w: 100, h, act: 'btn:' + act }); });
  g.fillStyle = '#556'; g.font = '12px Arial'; g.textAlign = 'left'; g.fillText(UI.sel ? `Selected: ${UI.screen === 'sco' || UI.screen === 'msco' ? 'SCO' : 'Lane'} ${UI.sel}${info.help ? ' · HELP' : ''}` : 'Tap a lane to select it', 10, 420);
  const views = { lanes: 'Lanes 1–10', sco: 'Self Checkouts', mtl: 'Tills 7–15', msco: 'SCO 21–32' };
  g.fillStyle = '#0b1f5c'; g.font = 'bold 15px Arial'; g.fillText(views[UI.screen] || 'Lanes', 332, 54);
  let list;
  if (UI.screen === 'lanes') list = Array.from({ length: 10 }, (_, i) => [i + 1, ...laneStatus(i + 1)]);
  else if (UI.screen === 'sco') list = (typeof stations !== 'undefined' ? stations.filter(s => s.kind === 'sco').map(s => [s.n, s.oos ? 'Closed' : s.fault ? 'Help needed' : s.susp ? 'Suspended' : s.cust || s.player ? 'Scanning' : 'Waiting', s.oos ? 0 : s.fault ? 2 : 1]) : []);
  else if (UI.screen === 'mtl') list = Array.from({ length: 9 }, (_, i) => { const n = 7 + i, k = (now() / 1000 + n * 6.1) % 30; return [n, k < 18 ? 'Scanning' : k < 24 ? 'Paying' : 'Waiting', 1]; });
  else list = Array.from({ length: 12 }, (_, i) => { const n = 21 + i, k = (now() / 1000 + n * 5.1) % 28; return [n, k < 16 ? 'Scanning' : k < 22 ? 'Paying' : 'Waiting', 1]; });
  const rh = list.length > 10 ? 27 : 40;
  list.forEach(([n, txt, st], i) => {
    const y = 64 + i * rh, h = rh - 5; if (y + h > 470) return;
    rr(g, 330, y, 302, h, Math.min(12, h / 2), '#0b1f5c');
    if (UI.sel === n) { g.strokeStyle = '#ffc20e'; g.lineWidth = 3; g.stroke(); }
    g.fillStyle = st === 0 ? '#9e9e9e' : st === 2 ? (Math.floor(now() / 400) % 2 ? '#ff9100' : '#ffd180') : '#18e05a'; g.beginPath(); g.arc(348, y + h / 2, 6, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = 'bold 14px Arial'; g.fillText(`${UI.screen === 'sco' || UI.screen === 'msco' ? 'SCO' : 'Lane'} ${n}`, 362, y + h / 2);
    g.textAlign = 'right'; g.font = '13px Arial'; g.fillText(txt, 622, y + h / 2); R.push({ x: 330, y, w: 302, h, act: 'sel:' + n });
  });
  g.restore(); screenTex.needsUpdate = true;
  if (ZOOM.on && ZOOM.kind === 'lane') blitZoom(c);
};

const _tillUITap76 = tillUITap;
tillUITap = function (uv) {
  const x = uv.x * 640, y = (1 - uv.y) * 480; const r = UI.regions.find(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  if (!r) return false; kbClick();
  const [kind, v] = r.act.split(':');
  if (r.act === 'chg') { UI.screen = ({ lanes: 'sco', sco: 'mtl', mtl: 'msco', msco: 'lanes' })[UI.screen] || 'lanes'; UI.sel = 0; UI.enq = false; }
  else if (r.act === 'unsel') { UI.sel = 0; UI.enq = false; }
  else if (kind === 'tab') UI.tab = v;
  else if (kind === 'sel') { UI.sel = +v; UI.enq = false; const info = selectedInfo(); say(`${info.sco ? 'SCO' : 'Lane'} ${v}: ${info.status}${info.help ? ' – tap Approve Help' : ''}`); }
  else if (kind === 'scroll') {
    if (UI.enq) UI.enqScroll = Math.max(0, (UI.enqScroll || 0) + (+v) * 8);
    else if (UI.lives) { /* no-op on basket */ }
  } else if (kind === 'enqpick') {
    const d = (UI.enqList || PRODUCTS)[+v]; if (d) { kpShow(`${d.name}: ${money(d.p)}`); say(`🔎 ${d.name} — ${money(d.p)}`); }
  } else if (kind === 'btn') uiAction(v);
  drawScreen(); return true;
};

const _uiAction76 = uiAction;
uiAction = function (a) {
  if (a === 'enq') {
    UI.enq = !UI.enq; UI.enqScroll = 0;
    if (UI.enq) { UI.enqList = PRODUCTS.filter(p => p && p.name && !p.coupon && p.p > 0); say('🔎 Item enquiry – tap a product to look up the price, or type a code on the keypad'); }
    drawScreen(); return;
  }
  if (a === 'spot') {
    if ((UI.screen === 'sco' || UI.screen === 'msco') && UI.sel) {
      const info = scoBasket(UI.sel);
      if (info.status === 'Closed') return say(`🔍 SCO ${info.n} is closed`);
      if (info.empty && info.status === 'Waiting') return say(`🔍 SCO ${info.n}: no customer to check`);
      const ok = Math.random() < 0.75;
      if (!ok && info.st && !info.st.fault) setFault(info.st, 'unexpected');
      return say(ok ? `🔍 Spot check on SCO ${info.n} – basket matches the receipt ✔` : `🔍 Spot check: unexpected item on SCO ${info.n} – go and help 🙋`);
    }
    const c = current(); if (!c || !c.lines.length) return say('Spot check: nobody to check right now'); return say(Math.random() < 0.8 ? '🔍 Spot check done – basket matches the receipt ✔' : '🔍 Spot check: one item missed! Scan it again 😬');
  }
  if (a === 'susp') {
    if ((UI.screen === 'sco' || UI.screen === 'msco') && UI.sel) {
      const st = typeof stations !== 'undefined' && stations.find(s => s.kind === 'sco' && s.n === UI.sel);
      if (st) { st.susp = !st.susp; drawKiosk(st); return say(`SCO ${st.n} ${st.susp ? 'suspended ⏸' : 'resumed ▶'}`); }
    }
    if (UI.sel && UI.sel !== TILL_NO) {
      const st = typeof stations !== 'undefined' && stations.find(s => s.kind === 'till' && s.n === UI.sel);
      if (st) { st.susp = !st.susp; return say(`Lane ${st.n} ${st.susp ? 'suspended ⏸' : 'resumed ▶'}`); }
    }
    X.suspended = !X.suspended; return kpShow(X.suspended ? 'SALE SUSPENDED ⏸' : 'SALE RESUMED ▶');
  }
  if (a === 'approve') {
    const n = UI.sel || TILL_NO;
    const st = typeof stations !== 'undefined' && stations.find(s => s.n === n && (UI.screen === 'sco' || UI.screen === 'msco' ? s.kind === 'sco' : s.kind === 'till' || s.kind === 'mytill'));
    if (!st || !st.fault) return say('No help request on the selected lane');
    return fixed(st, `Help approved – ${st.kind === 'sco' ? 'SCO' : 'Lane'} ${st.n} is clear ✔`);
  }
  return _uiAction76(a);
};

// ---- 2D zoom drawing & input ----
function blitZoom(src) {
  const c = ZOOM.cv; if (!c) return;
  const g = c.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
  const r = Math.min(c.width / src.width, c.height / src.height), w = src.width * r, h = src.height * r;
  ZOOM.dx = (c.width - w) / 2; ZOOM.dy = (c.height - h) / 2; ZOOM.dw = w; ZOOM.dh = h;
  g.drawImage(src, ZOOM.dx, ZOOM.dy, w, h);
}
function drawZoom() {
  if (!ZOOM.on) return;
  const c = ZOOM.cv, g = c.getContext('2d');
  if (ZOOM.kind === 'lane') { if (X.ready2) drawTillUI(); else { g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, c.width, c.height); } }
  else if (ZOOM.kind === 'kb') drawZoomKb(g, c.width, c.height);
  else if (ZOOM.kind === 'sco') drawZoomSco(g, c.width, c.height, ZOOM.st);
}
function zoomTap(e) {
  const r = ZOOM.cv.getBoundingClientRect(), sx = ZOOM.cv.width / r.width, sy = ZOOM.cv.height / r.height;
  const x = (e.clientX - r.left) * sx, y = (e.clientY - r.top) * sy;
  if (ZOOM.kind === 'lane') {
    const u = (x - (ZOOM.dx || 0)) / (ZOOM.dw || ZOOM.cv.width), v = 1 - (y - (ZOOM.dy || 0)) / (ZOOM.dh || ZOOM.cv.height);
    if (u >= 0 && u <= 1 && v >= 0 && v <= 1) tillUITap({ x: u, y: v });
  } else if (ZOOM.kind === 'kb') {
    const hit = (ZOOM.khit || []).find(k => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
    if (!hit) return;
    kbClick(); vib(8);
    if (hit.act === 'lock') toggleLock();
    else {
      if (hit.mgr && !X.keyIn) { sfx.buzz(); kpShow('MANAGER KEY REQUIRED 🔑'); say('🔒 Turn the staff key in the lock first'); }
      else kbAction(hit.act);
    }
    drawZoom();
  } else if (ZOOM.kind === 'sco' && ZOOM.st) {
    const hit = (ZOOM.khit || []).find(k => x >= k.x && x <= k.x + k.w && y >= k.y && y <= k.y + k.h);
    if (!hit) return;
    if (hit.act === 'staff') { closeZoom(); openStaff(ZOOM.st); }
    else if (hit.act === 'use') { closeZoom(); openSCO(ZOOM.st); }
    else if (hit.act === 'fix' && ZOOM.st.fault) { closeZoom(); openStaff(ZOOM.st); }
  }
}

// fill previously blank till keys with real functions
const BLANK_FNS = [['MULTIPLY', 'qty'], ['DISCOUNT', 'discount'], ['REPRINT', 'reprint'], ['VOID', 'void'], ['REFUND', 'refund'], ['SIGN\nOFF', 'sign'], ['PRICE\nOVR', 'priceovr', 1], ['AGE\nCHECK', 'ageok', 1], ['CLEAR', 'clear'], ['ENTER', 'enter'], ['CASH', 'cash'], ['BAG', 'bag']];
(function relabelBlanks() {
  let i = 0;
  if (typeof KB !== 'undefined' && KB.keys) for (const m of KB.keys) {
    const k = m.userData.key; if (k && k[6] === 'blank' && i < BLANK_FNS.length) { const f = BLANK_FNS[i++]; k[4] = f[0]; k[6] = f[1]; if (f[2]) k[7] = 1; }
  }
})();
const _kbAction76 = kbAction;
kbAction = function (a) {
  if (a === 'discount') {
    const c = current(); if (!c || !c.lines.length) return kpShow('NO ITEMS');
    if (c.disc) return kpShow('DISCOUNT ALREADY ON');
    const p = parseInt(X.kbBuf, 10); X.kbBuf = '';
    const d = p > 0 && p < custTotal(c) ? -p : -Math.round(custTotal(c) * 0.1);
    c.disc = true; c.lines.push({ name: p > 0 ? `DISCOUNT ${money(-d)}` : 'DISCOUNT 10%', price: d, void: true });
    drawScreen(); updateHUD(); return kpShow(`DISCOUNT ${money(d)}`);
  }
  if (a === 'reprint') return printReceipt();
  return _kbAction76(a);
};

function drawZoomKb(g, W, H) {
  g.fillStyle = '#0e0e10'; g.fillRect(0, 0, W, H);
  const keys = (typeof KB !== 'undefined' && KB.keys) ? KB.keys.map(m => m.userData.key) : KB_LAYOUT;
  const pad = 18, displayH = Math.round(H * 0.11), lockW = Math.round(W * 0.07);
  const gridX = pad, gridY = pad + displayH + 8, gridW = W - pad * 2 - lockW - 8, gridH = H - gridY - pad;
  const cellW = gridW / 10, cellH = gridH / 6, gap = 4;
  // display
  rr(g, pad, pad, W - pad * 2, displayH, 8, '#111');
  g.fillStyle = '#5dff9a'; g.font = `bold ${Math.round(displayH * 0.38)}px monospace`; g.textAlign = 'left'; g.textBaseline = 'middle';
  const line = X.kbBuf ? '> ' + X.kbBuf : (X.kbMsg && now() - X.kbMsgT < 8000 ? X.kbMsg : (X.keyIn ? 'MANAGER MODE 🔑' : '> _'));
  g.fillText(line + (X.qty > 1 ? `  QTY ${X.qty}×` : ''), pad + 14, pad + displayH / 2);
  g.fillStyle = '#888'; g.font = 'bold 11px Arial'; g.textAlign = 'right'; g.fillText('POS KEYBOARD', W - pad - lockW - 16, pad + 14);
  ZOOM.khit = [];
  for (const k of keys) {
    const [c, r, w, h, lab, col, act, mgr] = k;
    const x = gridX + c * cellW + gap / 2, y = gridY + r * cellH + gap / 2, ww = w * cellW - gap, hh = h * cellH - gap;
    const [bg, fg] = KB_COL[col] || KB_COL.k;
    rr(g, x, y, ww, hh, 6, bg);
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(x + 3, y + 3, ww - 6, 3);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const lines = String(lab || '').split('\n'), big = /^\d+$/.test(lab);
    const fs = big ? Math.round(cellH * 0.48) : lines.length > 2 ? Math.round(cellH * 0.16) : Math.round(cellH * 0.2);
    g.font = `bold ${fs}px Arial`;
    lines.forEach((t, i) => g.fillText(t, x + ww / 2, y + hh / 2 + (i - (lines.length - 1) / 2) * (fs + 2)));
    ZOOM.khit.push({ x, y, w: ww, h: hh, act, mgr });
  }
  // key lock
  const lx = W - pad - lockW + 8, ly = gridY + 8, lr = lockW * 0.32;
  g.fillStyle = '#2a2a2e'; g.fillRect(W - pad - lockW, gridY, lockW, gridH);
  g.fillStyle = '#111'; g.fillRect(W - pad - lockW + lockW * 0.35, gridY + 12, 6, gridH - 24);
  g.fillStyle = '#b0b4b8'; g.beginPath(); g.arc(lx + lr, ly + lr + 10, lr, 0, 7); g.fill();
  g.fillStyle = '#ffc20e'; g.save(); g.translate(lx + lr, ly + lr + 10); g.rotate(X.keyIn ? Math.PI / 2 : 0); g.fillRect(-2, -lr + 2, 4, lr); g.restore();
  g.fillStyle = '#ccc'; g.font = 'bold 11px Arial'; g.textAlign = 'center'; g.fillText(X.keyIn ? 'KEY ON' : 'KEY', lx + lr, ly + lr * 2 + 28);
  ZOOM.khit.push({ x: W - pad - lockW, y: gridY, w: lockW, h: lr * 4, act: 'lock' });
}

function drawZoomSco(g, W, H, st) {
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, W, H);
  ZOOM.khit = [];
  if (st && st.tex && st.tex.image) {
    const img = st.tex.image, r = Math.min((W - 40) / img.width, (H - 160) / img.height), w = img.width * r, h = img.height * r;
    g.drawImage(img, (W - w) / 2, 40, w, h);
  } else { g.fillStyle = '#fff'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.fillText('Self-checkout', W / 2, H / 2); }
  const btns = st && st.fault ? [['🔑 Fix this kiosk', 'fix']] : [['🔑 Staff menu', 'staff'], [st && inv.bag.length ? '🛒 Use this kiosk' : 'Start / Pay', 'use']];
  btns.forEach((b, i) => {
    const x = W / 2 - 140 + i * 0, y = H - 100, ww = 280, hh = 52;
    rr(g, (W - ww) / 2, y - i * 64, ww, hh, 12, '#ffc20e');
    g.fillStyle = '#0b1f5c'; g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b[0], W / 2, y - i * 64 + 26);
    ZOOM.khit.push({ x: (W - ww) / 2, y: y - i * 64, w: ww, h: hh, act: b[1] });
  });
}

// open 2D overlays from the 3D screen / keyboard
const _kbHit76 = kbHit;
// v7.7: 3D inspect + physical keys (see v77 chunk). Overlay hooks left inert.
kbHit = function (ray) {
  if (!KB.group) return false;
  const hits = ray.intersectObjects(KB.keys.concat([KB.base, KB.lock, KB.keyMesh]), true);
  if (!hits.length) return false;
  if (typeof inspectKb === 'function' && (!CAMZ || !CAMZ.on || CAMZ.kind !== 'kb')) { inspectKb(); return true; }
  const h = hits[0];
  const m = (h.object.userData && h.object.userData.i != null) ? h.object : h.object.parent;
  const i = m && m.userData ? m.userData.i : -1;
  if (i >= 0) pressKey(i);
  else if (m === KB.lock) { KB.locked = !KB.locked; say(KB.locked ? '🔒 Keylock – locked' : '🔓 Keylock – unlocked'); }
  return true;
};
zoomKb = function (on) { if (on && typeof inspectKb === 'function') inspectKb(); else if (typeof zoomOut3D === 'function') zoomOut3D(); };

addI({ pos: V(0.24, 1.15, -0.35), r: 1.35, prio: 1.8, label: () => 'Look at the lane screen 🖥', use: () => openZoom('lane') });
addI({ pos: V(0.66, 1.05, -0.12), r: 1.15, prio: 1.6, label: () => 'Use the till keyboard ⌨️', use: () => openZoom('kb') });
if (typeof stations !== 'undefined') for (const st of stations) if (st.kind === 'sco') {
  addI({ pos: V(st.x, 1.4, st.z + 0.15), r: 1.0, prio: 0.6, label: () => `Look at self-checkout ${st.n} 📟`, use: () => openZoom('sco', st) });
}

const _um76 = updateMore;
updateMore = dt => { _um76(dt); if (ZOOM.on) { ZOOM.t += dt; if (ZOOM.t > 0.45) { ZOOM.t = 0; drawZoom(); } } };

// =====================================================================
// ---------- store detail: bakery wall, hanging signs, fridges, hall -----
// =====================================================================
function headerBoard(txt, sub, x, y, z, w, h, ry, parent, bg = '#2b2d31') {
  const p = textPanel(w, h, txt, { bg, fg: '#ffffff', sub: sub || null, px: 0.62 }, 1024);
  p.position.set(x, y, z); p.rotation.y = ry || 0; (parent || scene).add(p); return p;
}
function hangingFlag(txt, x, y, z, w = 1.6, bg = '#1a1c1f', parent) {
  const p = textPanel(w, 0.55, txt, { bg, fg: '#fff', px: 0.7 }, 512); p.position.set(x, y, z); (parent || scene).add(p);
  if (!LOW) { const rod = box(0.02, y - (parent && parent.position && parent.position.y ? 0 : 0) - 0.1, 0.02, M(0x555555), x, y / 2 + 0.2, z, parent || scene); }
  return p;
}

function dressBakeryWall() {
  const z = (MEGA.zones || []).find(z => z.name === 'bakery'), par = z ? z.g : scene;
  // wood-backed wall in front of the existing bakery run
  box(11.2, 2.55, 0.08, M(0x6d4c36), -110, 1.28, -36.42, par);
  const secs = [
    [-114.4, 2.4, 'BREAD ROLLS & BUNS', 'Fresh this morning'],
    [-111.8, 2.4, 'WRAPS & BAGELS', 'Warmed to order'],
    [-109.2, 2.4, 'BAKE AT HOME', 'Part-baked · Finish at home'],
    [-106.6, 2.4, 'SLICED LOAVES', 'Packaged bread']
  ];
  secs.forEach(([x, w, t, sub]) => {
    headerBoard(t, sub, x, 2.55, -36.28, w, 0.42, 0, par, '#2a2c30');
    // vertical end signs
    const v = textPanel(0.16, 1.5, t.split(' ').join('\n'), { bg: '#2a2c30', fg: '#fff', px: 0.55 }, 256);
    v.position.set(x - w / 2 + 0.02, 1.35, -36.2); par.add(v);
  });
  // orange cardboard trays of packaged bread
  const trays = [], loaves = [];
  for (let k = 0; k < 4; k++) for (let i = 0; i < (LOW ? 6 : 14); i++) {
    const x = -115.2 + i * 0.72, y = 0.52 + k * 0.5, zz = -36.05;
    trays.push([x, y, zz]);
    loaves.push([x, y + 0.08, zz + 0.02, pick([0xc49a6c, 0xd7a25a, 0x8d5a2b, 0xe8c48c, 0xf3e0b8, 0x6d4c36])]);
  }
  const tm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.66, 0.05, 0.36), M(0xe65100), trays.length);
  trays.forEach(([x, y, zz], i) => { mtx.makeTranslation(x, y, zz); tm.setMatrixAt(i, mtx); }); par.add(tm);
  const lm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.1, 0.14), new THREE.MeshLambertMaterial(), loaves.length);
  loaves.forEach(([x, y, zz, c], i) => { mtx.makeTranslation(x, y, zz); lm.setMatrixAt(i, mtx); lm.setColorAt(i, tmpC.setHex(c)); }); par.add(lm);
  // wire baskets of bakery snacks on a low table
  box(2.4, 0.08, 0.8, M(0x9e9e9e), -103.6, 0.72, -32.4, par);
  for (const sx of [-0.7, 0, 0.7]) {
    const bsk = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.22, 0.4), new THREE.MeshLambertMaterial({ color: 0x90a4ae, wireframe: false, transparent: true, opacity: 0.35 }));
    bsk.position.set(-103.6 + sx, 0.88, -32.4); par.add(bsk);
    for (let k = 0; k < (LOW ? 2 : 5); k++) box(0.12, 0.06, 0.1, M(pick([0xf5deb3, 0xd7a25a, 0xffab91, 0xffe082])), -103.6 + sx + rand(-0.15, 0.15), 0.86 + k * 0.05, -32.4 + rand(-0.1, 0.1), par);
  }
  addColL(-103.6, -32.4, 2.6, 1.0, 0);
  pickL(V(-103.6, 1, -31.6), ['instore', 'bakery'], 1, 0);
}

function dressChilledAndAisles() {
  const fh = (MEGA.zones || []).find(z => z.name === 'foodhall'), par = fh ? fh.g : scene;
  // hanging category flags + promo banners down the food hall
  const flags = [['CEREALS', '#1a1c1f'], ['CAKES', '#1a1c1f'], ['TINS', '#1a1c1f'], ['PASTA', '#1a1c1f'], ['DRINKS', '#1a1c1f'], ['HOUSEHOLD', '#1a1c1f']];
  flags.forEach((f, i) => hangingFlag(f[0], -96 + i * 5.5, 4.15, -24.5, 1.7, f[1], par));
  // big hanging promo banners
  headerBoard('WEEKLY SAVINGS', 'Look out for the orange trays', -82, 4.6, -18.2, 6.4, 1.15, 0, par, '#e65100');
  headerBoard('SUPER LOW PRICES', '↓  Down this aisle  ↓', -70, 3.9, -25, 3.4, 1.4, Math.PI / 2, par, '#c62828');
  headerBoard('SPECIALBUYS', 'New this Thursday · While stocks last', -64.2, 3.7, -25, 3.2, 0.9, -Math.PI / 2, par, '#0b1f5c');
  // orange trays + yellow price edges on food-hall gondolas
  const trays = [], strips = [];
  for (let i = 0; i < 10; i++) {
    const x = -98 + i * 3.5;
    const lv = LOW ? [0.12, 0.8] : [0.1, 0.46, 0.82, 1.18];
    for (const side of (LOW && i % 2 ? [1] : [-1, 1])) for (const y of lv) {
      for (let z = -33; z < -17; z += LOW ? 3.0 : 1.6) trays.push([x + side * 0.36, y + 0.03, z]);
      strips.push([x + side * 0.68, y - 0.02, -25, side]);
    }
  }
  if (trays.length) { const tm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 0.035, 1.2), M(0xe65100), trays.length); trays.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); tm.setMatrixAt(i, mtx); }); par.add(tm); }
  if (strips.length) { const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.015, 0.04, 16), M(0xffeb3b), strips.length); strips.forEach(([x, y, z], i) => { mtx.makeTranslation(x, y, z); sm.setMatrixAt(i, mtx); }); par.add(sm); }
  // chest freezers at the end of the run
  for (const [x, zz] of [[-61.5, -18.2], [-61.5, -15.6], [-58.8, -18.2]]) {
    box(1.6, 0.85, 0.85, M(0xeceff1), x, 0.43, zz, par);
    box(1.5, 0.04, 0.75, new THREE.MeshLambertMaterial({ color: 0xb3e5fc, transparent: true, opacity: 0.45 }), x, 0.88, zz, par);
    headerBoard('FROZEN', 'Ice cream · Peas · Chips', x, 1.15, zz + 0.2, 1.4, 0.22, 0, par, '#1565c0');
    addColL(x, zz, 1.7, 0.95, 0);
    pickL(V(x + 1.0, 1, zz), ['frozen'], 1, 0);
  }
  // glossy floor runner (skip in low)
  if (!LOW) {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(36, 20), new THREE.MeshPhongMaterial({ color: 0xc5c9ce, shininess: 90, specular: 0x99a0a8 }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(-82, 0.012, -25); fl.receiveShadow = true; par.add(fl);
  }
}

function dressMeatCabinets() {
  const z = (MEGA.zones || []).find(z => z.name === 'bakery') || (MEGA.zones || []).find(z => z.name === 'market'), par = z ? z.g : scene;
  // long glass-door chilled run along the butcher wall (in front of existing counter, customer side)
  const x0 = -116.4, x1 = -103.6, zz = -18.35, nDoors = LOW ? 4 : 8, span = x1 - x0;
  box(span + 0.4, 2.15, 0.7, M(0x37474f), (x0 + x1) / 2, 1.08, zz, par);
  headerBoard('SEASONAL  ·  READY TO COOK', 'Marinades · Stir fry · Roasting joints', (x0 + x1) / 2, 2.35, zz + 0.38, span - 0.2, 0.36, 0, par, '#2a2c30');
  for (let i = 0; i < nDoors; i++) {
    const x = x0 + (i + 0.5) * (span / nDoors);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(span / nDoors - 0.08, 1.7), new THREE.MeshLambertMaterial({ color: 0xb3e5fc, transparent: true, opacity: 0.28 }));
    door.position.set(x, 1.05, zz + 0.37); par.add(door);
    box(0.03, 1.75, 0.04, M(0x263238), x - (span / nDoors) / 2, 1.05, zz + 0.37, par);
    box(0.08, 0.22, 0.06, M(0x90a4ae), x + 0.18, 1.05, zz + 0.4, par); // handle
    for (let s = 0; s < (LOW ? 2 : 4); s++) box(span / nDoors - 0.2, 0.08, 0.22, M(pick([0xb71c1c, 0xc62828, 0xe57373, 0x8d6e63, 0xffcdd2])), x, 0.45 + s * 0.38, zz + 0.05, par);
  }
  addColL((x0 + x1) / 2, zz, span + 0.6, 0.9, 0);
  // in-store screen – own wording, no real campaign art
  const scr = canvasTex(512, 320, (g, w, h) => {
    g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffc20e'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 12, w, 12);
    g.fillStyle = '#fff'; g.font = 'bold 28px Arial'; g.textAlign = 'center';
    g.fillText('FRESH FROM BRITISH FARMS', w / 2, 90);
    g.font = '20px Arial'; g.fillText('We work with growers and farmers', w / 2, 150);
    g.fillText('across the UK for quality you can trust.', w / 2, 184);
    g.fillStyle = '#ffc20e'; g.font = 'bold 18px Arial'; g.fillText('Look for the origin on the pack', w / 2, 240);
  });
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.0), new THREE.MeshBasicMaterial({ map: scr })); sm.position.set(-103.2, 1.7, -22.4); sm.rotation.y = -Math.PI / 2; par.add(sm);
  box(0.08, 1.2, 1.7, M(0x263238), -103.35, 1.5, -22.4, par);
}

function dressCeiling() {
  if (LOW) return;
  const g = new THREE.Group();
  // white-ish housing already exists; add spotlights + CCTV domes over bakery, food hall, new hall
  const spots = [], domes = [];
  for (let x = -120; x < -60; x += 8) for (let z = -36; z < -16; z += 8) spots.push([x, 9.15, z]);
  for (const p of [[-110, 8.9, -33], [-110, 8.9, -21], [-82, 8.9, -25], [-98, 8.9, -20], [-70, 8.9, -30], [-100, 8.9, -70]]) domes.push(p);
  spots.forEach(([x, y, z]) => { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.1, 10), M(0xfafafa)); s.position.set(x, y, z); g.add(s); const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8), B(0xfff8e1)); b.position.set(x, y - 0.07, z); g.add(b); });
  domes.forEach(([x, y, z]) => { const d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8, 0, 7, 0, 1.8), M(0x263238)); d.position.set(x, y, z); g.add(d); });
  scene.add(g);
}

function dressSpiritsWall() {
  // end wall of the food hall / drinks run
  const par = ((MEGA.zones || []).find(z => z.name === 'foodhall') || {}).g || scene;
  box(0.2, 2.4, 8.2, M(0x2a2c30), -63.4, 1.2, -25, par);
  headerBoard('SPIRITS & MIXERS', 'Please shop responsibly', -63.22, 2.55, -25, 7.4, 0.34, -Math.PI / 2, par, '#2a2c30');
  const bottles = [];
  for (let z = -28.6; z < -21.4; z += LOW ? 0.55 : 0.28) for (const y of (LOW ? [0.5, 1.15] : [0.45, 0.9, 1.35, 1.8])) bottles.push([ -63.15, y, z, pick([0x1b5e20, 0x4a0d0d, 0xfafafa, 0xbf8c00, 0x1565c0]) ]);
  const bm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 0.32, 6), new THREE.MeshLambertMaterial(), bottles.length);
  bottles.forEach(([x, y, z, c], i) => { mtx.makeTranslation(x, y, z); bm.setMatrixAt(i, mtx); bm.setColorAt(i, tmpC.setHex(c)); }); par.add(bm);
  addColL(-63.4, -25, 0.5, 8.4, 0);
  pickL(V(-62.4, 1, -25), ['drinks'], 1, 0);
}

function buildHomeHall() {
  // aisles 50–55, south of the megastore, entered through the new doorway at x -108..-90, z -62
  const x0 = -138, x1 = -64, z0 = -82, z1 = -62.2, W = x1 - x0, D = z1 - z0, CX = (x0 + x1) / 2, CZ = (z0 + z1) / 2;
  const z = mzone('homehall', CX, CZ, 42);
  const wallM = world.wallM, WH = MG.H + 0.5, T = 0.3;
  box(W, 0.4, D, M(0x5a5f66), CX, WH, CZ, z.m).userData.housing = true;
  const ceil = world.ceil.clone(); ceil.geometry = new THREE.PlaneGeometry(W, D); ceil.position.set(CX, MG.H, CZ); ceil.userData.housing = true; z.g.add(ceil);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W, D), LOW ? M(0xc5c9ce) : new THREE.MeshPhongMaterial({ color: 0xc5c9ce, shininess: 80, specular: 0x9aa0a8 }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(CX, 0.006, CZ); fl.receiveShadow = !LOW; z.g.add(fl);
  // walls except the doorway back into the mega (gap x -108..-90 on the north wall)
  const wall = (cx, cz, w, d) => { box(w, WH, d, wallM, cx, WH / 2, cz, z.m); addColL(cx, cz, w, d, 0); };
  wall(CX, z0 - T / 2, W + 0.6, T);
  wall(x0 - T / 2, CZ, T, D + 0.6);
  wall(x1 + T / 2, CZ, T, D + 0.6);
  wall((x0 - 108) / 2, z1 + T / 2, -108 - x0, T);
  wall((-90 + x1) / 2, z1 + T / 2, x1 + 90, T);
  box(W + 0.6, WH - 3.2, T, wallM, CX, 3.2 + (WH - 3.2) / 2, z1 + T / 2, z.m);
  const aisles = [
    [50, 'PET CARE', 'Food · Treats · Litter', ['house'], [0x6d4c41, 0xffc107, 0x43a047, 0xef6c00]],
    [51, 'BABY & NURSERY', 'Wipes · Nappies · Lotion', ['house', 'health'], [0xffffff, 0x81d4fa, 0xf8bbd0, 0xffe082]],
    [52, 'STATIONERY', 'Pens · Paper · Cards', ['house'], [0x1565c0, 0xfdd835, 0xe53935, 0xffffff]],
    [53, 'HOME & KITCHEN', 'Pans · Towels · Storage', ['home', 'house'], [0x8d6e63, 0x90a4ae, 0xd7ccc8, 0x5d4037]],
    [54, 'HEALTH & BEAUTY', 'Shampoo · Vitamins', ['health', 'house'], [0x4db6ac, 0xfce4ec, 0x80cbc4, 0xffffff]],
    [55, 'SEASONAL', 'Christmas · Outdoor', ['xmas', 'garden'], [0xc62828, 0x2e7d32, 0xffc20e, 0xffffff]]
  ];
  const lv = LOW ? [0.12, 0.8, 1.5] : [0.1, 0.46, 0.82, 1.18, 1.54], AZ0 = z0 + 2.2, AZ1 = z1 - 2.4, LEN = AZ1 - AZ0, ZC = (AZ0 + AZ1) / 2;
  aisles.forEach(([n, h, sub, cats, pal], i) => {
    const x = x0 + 6 + i * 11.5;
    box(0.5, 1.95, LEN, M(0x7a8087), x, 0.975, ZC, z.m); addColL(x, ZC, 0.95, LEN + 0.1, 0);
    for (const side of [-1, 1]) {
      if (LOW && side < 0 && i % 2) continue;
      stockRun(z.list, x, AZ0, AZ1, side, lv, { pal });
      for (const y of lv) { z.plates.push([x + side * 0.46, y, ZC, LEN]); z.strips.push([x + side * 0.675, y - 0.01, ZC, LEN, side]); }
      if (!LOW || side > 0) for (let q = AZ0 + 1.2; q < AZ1 - 0.5; q += LOW ? 6 : 3) pickL(V(x + side * 0.72, 1, q), cats, side, 0);
    }
    headerBoard(`${n}  ${h}`, sub, x, 2.55, AZ1 + 0.04, 2.2, 0.4, 0, z.g, '#2a2c30');
    if (!LOW) hangingFlag(h, x + 1.75, 4.0, ZC, 1.8, '#1a1c1f', z.g);
    msign(z, `${n}  ${h}`, sub, '#0b1f5c', x + 1.75, 5.0, z1 - 0.4, 0, MG.H, 2.0);
    dest(`Aisle ${n} · ${h}`, x + 1.75, z1 - 1.6, 0, 0, 'Aisles 50–55');
  });
  headerBoard('HOME  ·  PETS  ·  SEASONAL', 'Aisles 50–55', CX, 6.2, z0 + 0.2, 16, 1.0, Math.PI, z.g, '#0b1f5c');
  headerBoard('THIS WAY TO THE MEGASTORE', 'Tills  ·  Food hall  ·  Exit', -99, 4.4, z1 - 0.25, 8, 0.7, 0, z.g, '#0b1f5c');
  // endcaps / pallet bargains
  for (const x of [-132, -120, -86, -74]) {
    box(1.4, 0.14, 1.2, M(0xa1887f), x, 0.07, CZ, z.m);
    for (let k = 0; k < (LOW ? 3 : 10); k++) z.list.push([x + rand(-0.5, 0.5), 0.3 + Math.floor(k / 4) * 0.34, CZ + rand(-0.4, 0.4), 0.4, 0.32, 0.4, pick([0xe65100, 0xffc20e, 0x2e7d32, 0xffffff]), randi(0, 3)]);
    addColL(x, CZ, 1.5, 1.3, 0);
  }
  area('HOME & PETS 50–55', x0, z0, x1, z1, '#e4e8f0');
  dest('Home & Pets hall', -99, -64, 0, Math.PI, 'Hubs');
  if (!LOW) for (let k = 0; k < 4; k++) { const p = buildPerson(); p.position.set(rand(x0 + 4, x1 - 4), 0, rand(z0 + 3, z1 - 3)); z.g.add(p); }
  zoneDone(z);
}

// extra own-brand lines so the new hall has things to scan
[['house', 'house', 'Bakers Field Dog Food 2.5kg', 349, 0x6d4c41], ['house', 'house', 'Pawly Cat Litter 10L', 249, 0x8d6e63],
 ['house', 'house', 'Mamia Nappies Size 4 48pk', 499, 0x81d4fa], ['house', 'house', 'Mamia Baby Wipes 64s', 99, 0xf8bbd0],
 ['house', 'house', 'Lacura Shampoo 400ml', 129, 0x4db6ac], ['house', 'house', 'Lacura Hand Cream 100ml', 89, 0xfce4ec],
 ['house', 'home', 'Crofton Mixing Bowl', 299, 0x90a4ae], ['house', 'home', 'Kirkton House Tea Towels 3pk', 199, 0xd7ccc8],
 ['house', 'house', 'Explorers Colouring Pens 12pk', 149, 0x1565c0], ['house', 'house', 'Explorers A4 Exercise Book 3pk', 89, 0xfdd835],
 ['xmas', 'xmas', 'Winterwood Fairy Lights 100 LED', 699, 0xffc20e], ['house', 'garden', 'Gardenline Cushioned Kneeler', 399, 0x2e7d32],
 ['bakery', 'instore', 'Bake Shop Soft White Rolls 6pk', 89, 0xe8c48c], ['bakery', 'instore', 'Bake Shop Seeded Bagels 4pk', 109, 0x8d5a2b],
 ['bakery', 'instore', 'Bake Shop Bake-at-Home Baguettes 2pk', 79, 0xd7a25a], ['bakery', 'instore', 'Bake Shop Sliced Farmhouse 800g', 95, 0xc49a6c],
 ['meat', 'butcher', 'Butcher’s Choice Ready to Cook Chicken Fajita 500g', 349, 0xc62828], ['meat', 'butcher', 'Butcher’s Choice Seasonal Beef Joint 1.2kg', 899, 0xb71c1c]
].forEach(r => mkProd(r[0], r[1], r[2], r[3], r[4]));

try {
  dressBakeryWall();
  dressChilledAndAisles();
  dressMeatCabinets();
  dressSpiritsWall();
  dressCeiling();
  buildHomeHall();
  MAP.z0 = -90;
  if (typeof buildMapCanvas === 'function') buildMapCanvas();
  if (MEGA.dest && !MEGA.dest.some(d => d.grp === 'Aisles 50–55')) {}
  const orderHook = /Aisles 30–49/;
} catch (e) { console.warn('v76 dress', e); }

Object.assign(window.__game, { v76: { ZOOM, openZoom, closeZoom, laneBasket, scoBasket, drawZoom, selectedInfo }, openZoom, closeZoom, VERSION });

// =====================================================================
// ---------- v7.6b: fuller store, warehouse panel, fire assembly --------
// =====================================================================
const ASM = { x: -18, z: 18 };
X.assembly = ASM;
X.float = X.float || 15000;
X.drawer = X.drawer || 0;

// more till buttons
Object.assign(UI_TABS, {
  Admin: ['#bbdefb', [['No Sale', 'nosale'], ['Call Supervisor', 'help'], ['Loyalty / Coupon', 'loyal']]],
  Device: ['#d1c4e9', [['Drawer Count', 'dcount'], ['Set Float', 'float'], ['End of Shift', 'endshift']]]
});
if (UI_TABS.Transaction && !UI_TABS.Transaction[1].some(b => b[1] === 'price')) UI_TABS.Transaction[1].push(['Price Check', 'enq']);

const _uiAction76b = uiAction;
uiAction = function (a) {
  if (a === 'dcount') {
    const n = (X.drawer || 0) + (X.float || 0) + (S.lastSale || 0);
    kpShow(`DRAWER COUNT ${money(n)}`);
    return say(`💷 Drawer count: float ${money(X.float)} + takings ${money(X.drawer || S.stats && S.stats.takings || 0)} = ${money(n)}. Count complete ✔`);
  }
  if (a === 'float') {
    X.float = 15000; openDrawer && openDrawer(); sfx.till();
    kpShow('FLOAT SET £150.00');
    return say('💷 Cash float set to £150.00 – drawer opened so you can check the notes ✔');
  }
  if (a === 'loyal') {
    const c = current();
    if (c && c.lines.length) {
      if (c.loyal) return say('💳 Loyalty already applied on this basket');
      c.loyal = true; const d = -Math.round(custTotal(c) * 0.05);
      c.lines.push({ name: 'LOYALTY 5% / COUPON', price: d, void: true });
      drawScreen(); updateHUD(); return say(`💳 Loyalty card / coupon accepted – ${money(-d)} off ✔`);
    }
    return say('💳 No basket to apply a coupon to – scan items first, or use a coupon at the till');
  }
  if (a === 'endshift') {
    if (S.open) setOpen(false);
    X.signedOn = false; if (typeof updSignBtn === 'function') updSignBtn();
    kpShow('SHIFT ENDED – SIGNED OFF');
    return say('👋 End of shift – till closed and signed off. Count the drawer, then scan your staff card to start again.');
  }
  return _uiAction76b(a);
};

// ---- bigger, fuller warehouse + control panel ----
const WH76 = { forklift: null, chillerC: 3, door: null, counting: false, labels: 0 };
(function buildWarehousePlus() {
  // tall racking bays down the west side of the warehouse
  const racks = new THREE.Group();
  const bayN = LOW ? 3 : 6;
  for (let i = 0; i < bayN; i++) {
    const z = -32.2 - i * 1.55, x = -13.2;
    box(0.08, 3.6, 1.4, M(0xffc20e), x - 0.7, 1.8, z, racks);
    box(0.08, 3.6, 1.4, M(0xffc20e), x + 0.7, 1.8, z, racks);
    for (const y of [0.2, 1.25, 2.3, 3.3]) box(1.5, 0.06, 1.35, M(0x9aa1a8), x, y, z, racks);
    for (const y of [0.5, 1.55, 2.6]) for (let k = 0; k < (LOW ? 2 : 4); k++)
      box(0.45, 0.35, 0.4, M(pick([0xb08a5a, 0xe3203a, 0x1f8fd6, 0xffc20e, 0x18b85a, 0x6d4c41])), x - 0.45 + (k % 2) * 0.9, y, z - 0.3 + Math.floor(k / 2) * 0.5, racks);
    const tag = textPanel(0.5, 0.2, 'BAY ' + (i + 1), { bg: '#0b1f5c', px: 0.7 }, 128); tag.position.set(x, 3.55, z + 0.7); racks.add(tag);
  }
  scene.add(mergeGroup(racks));
  addCol(-13.2, -36.5, 1.7, bayN * 1.55);
  // extra pallets + roll cage + stock trolley + display bin already in shop too
  for (const [x, z] of (LOW ? [[-9.6, -40.6]] : [[-9.6, -40.6], [-7.8, -40.6], [0.8, -40.6]])) {
    box(1.2, 0.14, 1.0, M(0xc19a6b), x, 0.07, z, scene);
    box(1.1, 1.1, 0.95, M(pick([0xb08a5a, 0x8d6e63, 0xa47a4a])), x, 0.7, z, scene);
    addCol(x, z, 1.25, 1.05);
  }
  // chiller cabinet
  box(2.2, 2.2, 0.9, M(0xcfd8dc), 1.2, 1.1, -36.6, scene);
  const chG = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.6), new THREE.MeshLambertMaterial({ color: 0xb3e5fc, transparent: true, opacity: 0.3 })); chG.position.set(1.2, 1.1, -36.12); scene.add(chG);
  const chT = canvasTex(256, 96, () => {}); WH76.chTex = chT;
  const chS = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.28), new THREE.MeshBasicMaterial({ map: chT })); chS.position.set(1.2, 2.05, -36.1); scene.add(chS);
  addCol(1.2, -36.6, 2.3, 1.0);
  function drawChiller() { const g = chT.image.getContext('2d'); g.fillStyle = '#111'; g.fillRect(0, 0, 256, 96); g.fillStyle = WH76.chillerC <= 5 ? '#76ff03' : '#ff5252'; g.font = 'bold 36px monospace'; g.textAlign = 'center'; g.fillText(WH76.chillerC.toFixed(1) + '°C', 128, 58); chT.needsUpdate = true; }
  drawChiller(); WH76.drawChiller = drawChiller;
  // label printer on a stand
  box(0.5, 1.1, 0.4, M(0x37474f), -3.6, 0.55, -40.6, scene);
  box(0.28, 0.14, 0.22, M(0x222), -3.6, 1.18, -40.6, scene);
  WH76.labPaper = box(0.12, 0.002, 0.08, M(0xffffff), -3.6, 1.27, -40.45, scene); WH76.labPaper.visible = false;
  addCol(-3.6, -40.6, 0.6, 0.5);
  // simple forklift
  const fk = new THREE.Group();
  box(0.9, 0.7, 1.4, M(0xffc20e), 0, 0.55, 0, fk);
  box(0.7, 0.5, 0.7, M(0xffeb3b), 0, 1.1, -0.2, fk);
  box(0.08, 1.8, 0.08, M(0x9e9e9e), -0.3, 1.2, 0.85, fk); box(0.08, 1.8, 0.08, M(0x9e9e9e), 0.3, 1.2, 0.85, fk);
  box(0.7, 0.05, 0.7, M(0x9e9e9e), 0, 0.35, 1.2, fk);
  for (const [sx, sz] of [[-0.4, -0.5], [0.4, -0.5], [-0.4, 0.5], [0.4, 0.5]]) { const w = cyl(0.18, 0.18, 0.14, M(0x222), 8, fk); w.rotation.z = Math.PI / 2; w.position.set(sx, 0.18, sz); }
  fk.position.set(-6.6, 0, -39.2); fk.rotation.y = Math.PI / 2; scene.add(fk); WH76.forklift = fk; addCol(-6.6, -39.2, 1.6, 1.2);
  // yellow control panel (all the warehouse buttons)
  const pan = new THREE.Group();
  box(0.12, 1.1, 0.7, M(0xffc20e), 0, 1.3, 0, pan);
  const labs = [['Unloads lorry', 'lorry'], ['Run baler', 'baler'], ['Move forklift', 'fork'], ['Stock count', 'count'], ['Chiller temp', 'chill'], ['Roller door', 'door'], ['Print label', 'label']];
  labs.forEach((b, i) => {
    const y = 1.68 - i * 0.13;
    box(0.04, 0.1, 0.08, M(i % 2 ? 0x0b1f5c : 0x1aa34a), 0.08, y, 0, pan);
    const t = textPanel(0.62, 0.11, b[0], { bg: '#0b1f5c', px: 0.7 }, 256); t.position.set(0.1, y, 0); t.rotation.y = Math.PI / 2; pan.add(t);
  });
  const title = textPanel(0.7, 0.16, 'WAREHOUSE', { bg: '#0b1f5c', px: 0.7 }, 256); title.position.set(0.1, 1.85, 0); title.rotation.y = Math.PI / 2; pan.add(title);
  pan.position.set(-1.2, 0, -40.9); scene.add(pan); addCol(-1.2, -40.9, 0.4, 0.8);
  addI({ pos: V(-0.4, 1.2, -40.5), r: 1.8, prio: 2, label: () => 'Use the warehouse control panel 📦', use: () => openWHPanel() });
  addI({ pos: V(1.2, 1.2, -35.8), r: 1.4, label: () => `Check chiller temperature (${WH76.chillerC.toFixed(1)}°C) ❄️`, use: () => whAction('chill') });
  addI({ pos: V(-3.6, 1.2, -40.1), r: 1.3, label: () => 'Print a shelf label 🏷', use: () => whAction('label') });
  addI({ pos: V(-6.6, 1, -38.4), r: 1.5, label: () => 'Drive the forklift 🚜', use: () => whAction('fork') });
})();

function openWHPanel() {
  const dockOpen = world.dock && world.dock.target;
  showInfo('📦 Warehouse controls',
    `<p>Every button does something you can see.</p>
     <div class="row2" style="display:flex;flex-wrap:wrap;gap:8px">
      <button data-wh="lorry" class="big">🚚 Unload lorry</button>
      <button data-wh="baler" class="big">🧱 Run baler</button>
      <button data-wh="fork" class="big">🚜 Forklift</button>
      <button data-wh="count" class="big">📟 Stock count</button>
      <button data-wh="chill" class="big">❄️ Chiller temp</button>
      <button data-wh="door" class="big">🚪 Roller door</button>
      <button data-wh="label" class="big">🏷 Print label</button>
     </div>`, 'Close');
  setTimeout(() => {
    document.querySelectorAll('[data-wh]').forEach(b => b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); closeModal(); S.paused = false; whAction(b.dataset.wh); });
  }, 0);
}
function whAction(a) {
  ac();
  if (a === 'lorry') {
    if (world.dock && !world.dock.target) { world.dock.target = 1; say('🚪 Roller door going up for the delivery…'); }
    if (typeof callLorry === 'function') callLorry();
    else say('🚚 Unloading – pallets coming off the lorry');
    // drop a visible pallet if the lorry is already here
    setTimeout(() => {
      const x = -5 + (WH76.drop || 0) * 1.4, z = -41.2; WH76.drop = (WH76.drop || 0) + 1;
      box(1.15, 0.9, 0.95, M(0xb08a5a), x, 0.55, z, scene); addCol(x, z, 1.2, 1.0);
      say('📦 Pallet unloaded onto the dock ✔');
    }, 2200);
    return;
  }
  if (a === 'baler') {
    const it = interactables.find(i => i.label && /baler/i.test(i.label()));
    if (it) { if (!inv.cardboard) inv.cardboard = 3; updateInvHUD && updateInvHUD(); it.use(); }
    else say('🧱 Baler is running…');
    return;
  }
  if (a === 'fork') {
    const f = WH76.forklift; if (!f || WH76.forkBusy) return say('🚜 Forklift is already moving');
    WH76.forkBusy = true;
    const x0 = f.position.x, z0 = f.position.z, x1 = -9.6, z1 = -40.2;
    say('🚜 Forklift driving to bay 1…');
    tween(1.6, q => { f.position.x = x0 + (x1 - x0) * q; f.position.z = z0 + (z1 - z0) * q; }, () => {
      tone(180, 0.3, 'sawtooth', 0.05);
      tween(0.8, q => { f.children[4] && (f.children[4].position.y = 0.35 + q * 1.1); }, () => {
        say('🚜 Pallet lifted from the bay ✔');
        setTimeout(() => tween(1.4, q => { f.position.x = x1 + (x0 - x1) * q; f.position.z = z1 + (z0 - z1) * q; }, () => { WH76.forkBusy = false; }), 400);
      });
    });
    return;
  }
  if (a === 'count') {
    if (WH76.counting) return;
    WH76.counting = true;
    let n = 0, t = setInterval(() => { n += randi(8, 24); say(`📟 Counting stock… ${n} cases`, 800); }, 400);
    setTimeout(() => { clearInterval(t); WH76.counting = false; say(`📟 Stock count complete – ${n} cases across ${LOW ? 3 : 6} bays. Variances: 0 ✔`, 4000); task('restock'); }, 2800);
    return;
  }
  if (a === 'chill') {
    const hot = WH76.chillerC > 5;
    if (hot) { say(`❄️ Chiller is ${WH76.chillerC.toFixed(1)}°C – too warm! Adjusting…`); tween(1.2, q => { WH76.chillerC = 7.8 - q * 5.2; WH76.drawChiller(); }, () => { WH76.chillerC = 2.6; WH76.drawChiller(); say('❄️ Chiller back to 2.6°C – safe to store chilled food ✔'); }); }
    else { say(`❄️ Chiller temperature ${WH76.chillerC.toFixed(1)}°C – within 0–5°C, all good ✔`); WH76.chillerC = 3 + Math.random() * 1.2; WH76.drawChiller(); }
    return;
  }
  if (a === 'door') {
    if (!world.dock) return say('No roller door on this dock');
    world.dock.target = world.dock.target ? 0 : 1;
    for (let k = 0; k < 8; k++) tone(70, 0.3, 'square', 0.03, k * 0.28);
    return say(world.dock.target ? '🚪 Roller door going up…' : '🚪 Roller door coming down…');
  }
  if (a === 'label') {
    const d = pick(PRODUCTS.filter(p => p && p.p && !p.coupon));
    const p = WH76.labPaper; p.visible = true; p.scale.z = 0.2;
    tween(0.5, q => { p.scale.z = 0.2 + q * 2; p.position.z = -40.45 + q * 0.15; }, () => setTimeout(() => { p.visible = false; p.position.z = -40.45; }, 1800));
    tone(1400, 0.08, 'square', 0.04); WH76.labels++;
    return say(`🏷 Printed: ${d.name} — ${money(d.p)}  (label ${WH76.labels})`);
  }
}

// ---- fuller shop: extra people, cages, pallets, bins, trolleys ----
(function fillStore() {
  const nPeople = LOW ? 3 : 10;
  for (let i = 0; i < nPeople; i++) {
    const p = buildPerson(); p.userData.ph = Math.random() * 100;
    if (i % 2) { const b = makeBasketMesh ? makeBasketMesh() : null; if (b) { b.position.set(0.3, 0.62, 0.1); p.add(b); } }
    p.position.set(pick(typeof LANES !== 'undefined' ? LANES : [0, 4, -4]), 0, rand(-24, -8));
    scene.add(p);
    const s = { mesh: p, path: [], pause: rand(0, 2) };
    shoppers.push(s);
  }
  // a few staff in hivis if personWith exists
  const nStaff = LOW ? 1 : 3;
  for (let i = 0; i < nStaff; i++) {
    const p = (typeof personWith === 'function') ? personWith('hivis') : buildPerson();
    p.position.set(rand(-20, 8), 0, rand(-26, -10)); scene.add(p);
    shoppers.push({ mesh: p, path: [], pause: 1, staff: true });
  }
  // clutter along a few aisle ends
  const spots = LOW ? [[-8, -8.6], [4, -8.6], [-20, -16]] : [[-8, -8.6], [4, -8.6], [8, -8.6], [-20, -16], [-24, -8.6], [12, -25], [-31, -16], [-4, -25]];
  spots.forEach(([x, z], i) => {
    if (i % 3 === 0) {
      // display bin
      const g = new THREE.Group(); box(0.9, 0.7, 0.7, M(0xe65100), 0, 0.35, 0, g);
      for (let k = 0; k < (LOW ? 3 : 8); k++) box(0.18, 0.14, 0.12, M(pick([0xe3203a, 0xffc20e, 0x2ab4ea, 0xffffff])), rand(-0.3, 0.3), 0.78 + Math.floor(k / 3) * 0.14, rand(-0.2, 0.2), g);
      g.position.set(x, 0, z); scene.add(g); addCol(x, z, 1.0, 0.8);
    } else if (i % 3 === 1) {
      // roll cage
      const g = new THREE.Group(); const metal = M(0xb0b6bc);
      box(0.7, 0.06, 0.6, metal, 0, 0.12, 0, g);
      const grid = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.4, 0.58), new THREE.MeshBasicMaterial({ color: 0x8a9096, wireframe: true })); grid.position.y = 0.85; g.add(grid);
      for (let k = 0; k < 4; k++) box(0.28, 0.25, 0.25, M(pick([0xb08a5a, 0xe3203a, 0x18b85a])), (k % 2 ? 0.14 : -0.14), 0.35 + Math.floor(k / 2) * 0.3, 0, g);
      g.position.set(x, 0, z); scene.add(g); addCol(x, z, 0.8, 0.7);
    } else {
      // stock trolley
      const g = new THREE.Group(); box(0.55, 0.08, 0.8, M(0xe3203a), 0, 0.35, 0, g); box(0.5, 0.7, 0.08, M(0xe3203a), 0, 0.7, -0.36, g);
      for (let k = 0; k < 3; k++) box(0.4, 0.18, 0.25, M(0xb08a5a), 0, 0.5 + k * 0.22, 0.05, g);
      g.position.set(x, 0, z); scene.add(g); addCol(x, z, 0.65, 0.9);
    }
  });
})();

// ---- fire evacuation to the assembly point ----
function evacPathFrom(x, z) {
  const exits = [[-8.8, 5.2], [-64, 5.2], [-134, 5.2], [33, 5.2], [-2, 5.2]];
  let ex = exits[0], bd = 1e9;
  for (const e of exits) { const d = Math.hypot(e[0] - x, e[1] - z); if (d < bd) { bd = d; ex = e; } }
  const jx = ASM.x + rand(-3.5, 3.5), jz = ASM.z + rand(-2.5, 2.5);
  return [V(ex[0], 0, ex[1]), V(jx, 0, jz)];
}
function evacEveryone() {
  const send = (mesh, setter) => {
    if (!mesh || !mesh.position) return;
    const path = evacPathFrom(mesh.position.x, mesh.position.z);
    if (setter) setter(path);
    else if (typeof walkNPC === 'function') {
      for (let i = V75.npcs.length - 1; i >= 0; i--) if (V75.npcs[i].m === mesh) V75.npcs.splice(i, 1);
      walkNPC(mesh, path.map(p => [p.x, p.z]), 2.5);
    }
  };
  for (const s of shoppers) { s.evac = true; s.pause = 0; s.mesh.visible = true; s.path = evacPathFrom(s.mesh.position.x, s.mesh.position.z); }
  if (typeof walkers !== 'undefined') for (const w of walkers) { w.evac = true; w.mesh.visible = true; w.path = evacPathFrom(w.mesh.position.x, w.mesh.position.z); }
  if (MEGA && MEGA.walkers) for (const w of MEGA.walkers) { w._sp = w.sp; w.sp = 0; send(w.m); }
  if (typeof queuers !== 'undefined') for (const q of queuers) { if (q.mesh) { q.mesh.visible = true; send(q.mesh); } }
}

const _fire76 = fireAlarm;
fireAlarm = function () {
  _fire76();
  X.assembly = ASM;
  if (typeof setOpen === 'function' && S.open) setOpen(false);
  for (const sg of signs) if (sg.x !== undefined && sg.open && typeof setOtherTill === 'function') setOtherTill(sg, false);
  if (typeof stations !== 'undefined') for (const st of stations) { st.oos = true; if (st.cust) releaseCust(st); if (typeof drawKiosk === 'function') drawKiosk(st); }
  evacEveryone();
  const bn = $('#banner'); if (bn) bn.textContent = '🔥 FIRE ALARM – leave by the nearest exit and go to the assembly point in the car park';
  say('🔥 Fire alarm! Tills and self-checkouts are closed. Head to the 🔥 assembly point in the car park.', 4000);
};

const _reset76 = resetAlarm;
resetAlarm = function () {
  _reset76();
  if (typeof stations !== 'undefined') for (const st of stations) { st.oos = false; if (typeof drawKiosk === 'function') drawKiosk(st); }
  if (MEGA && MEGA.walkers) for (const w of MEGA.walkers) { if (w._sp) w.sp = w._sp; }
  for (const s of shoppers) { s.evac = false; s.mesh.visible = true; s.path = []; }
  if (typeof walkers !== 'undefined') for (const w of walkers) { w.evac = false; w.path = []; }
  say('🔕 All-clear – the alarm is reset. Customers and colleagues can come back in, and the tills are open again.', 3500);
};

// assembly point sign in the car park
(function buildAssembly() {
  const g = new THREE.Group();
  box(0.08, 2.4, 0.08, M(0x37474f), 0, 1.2, 0, g);
  const p = textPanel(1.8, 1.1, '🔥  FIRE ASSEMBLY POINT', { bg: '#0b1f5c', fg: '#ffc20e', sub: 'Wait here until the all-clear', px: 0.55 }, 512);
  p.position.set(0, 2.3, 0.06); g.add(p);
  const p2 = p.clone(); p2.rotation.y = Math.PI; p2.position.z = -0.06; g.add(p2);
  // painted circle
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.7, 24), new THREE.MeshBasicMaterial({ color: 0x0b1f5c, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
  g.position.set(ASM.x, 0, ASM.z); scene.add(g);
  addI({ pos: V(ASM.x, 1, ASM.z), r: 2.2, label: () => X.evac ? '🔥 Assembly point – waiting for the all-clear' : '🔥 Fire assembly point', use: () => say(X.evac ? '🔥 Stay here until a colleague resets the alarm at a red call point.' : '🔥 If the fire alarm sounds, everyone meets here in the car park.') });
})();

dest && dest('Fire assembly point', ASM.x, ASM.z, 0, 0, 'Outside');
dest && dest('Warehouse controls', -0.4, -40.5, 0, Math.PI, 'Hubs');

Object.assign(window.__game, { v76b: { ASM, WH76, whAction, openWHPanel, evacEveryone, fireAlarm, resetAlarm }, fireAlarm, resetAlarm, uiAction, whAction });

/* ===== v7.7 — 3D inspect zoom, bigger warehouse, store panel, till buttons ===== */
const CAMZ = { on: false, leaving: false, kind: null, t: 1, dur: 0.48, aP: V(0,0,0), aT: V(0,0,0), bP: V(0,0,0), bT: V(0,0,0), aF: 60, bF: 40, walk: null };
const TILLBTNS = { hits: [] };
const PANEL = { hits: [], leds: {}, state: { shop: true, wh: true, park: true, heat: 21, music: X.music !== false, fz: false, openSign: true, doors: 'auto' } };

function inspect3D(kind, pos, look, fov) {
  try { if (typeof closeZoom === 'function') closeZoom(); } catch {}
  CAMZ.kind = kind; CAMZ.on = true; CAMZ.leaving = false; CAMZ.t = 0; CAMZ.dur = 0.48;
  CAMZ.aP.copy(camera.position);
  if (S.mode === 'walk') {
    CAMZ.walk = { mode: 'walk', x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch };
    CAMZ.aT.set(camera.position.x - Math.sin(player.yaw) * Math.cos(player.pitch) * 2,
                camera.position.y + Math.sin(player.pitch) * 2,
                camera.position.z - Math.cos(player.yaw) * Math.cos(player.pitch) * 2);
  } else {
    CAMZ.walk = { mode: S.mode, view };
    CAMZ.aT.copy(camTarget);
  }
  CAMZ.aF = camera.fov || 60;
  CAMZ.bP.copy(pos); CAMZ.bT.copy(look); CAMZ.bF = fov || 40;
  view = kind;
  const bo = document.getElementById('bZoomOut');
  if (bo) bo.classList.remove('hidden');
  const bm = document.getElementById('bMore');
  if (bm) bm.textContent = '✖';
}
function inspectLane() {
  if (!world.tillScreen) return;
  world.tillScreen.updateMatrixWorld(true);
  const p = new THREE.Vector3(), n = new THREE.Vector3();
  world.tillScreen.getWorldPosition(p);
  world.tillScreen.getWorldDirection(n);
  const pos = p.clone().add(n.multiplyScalar(0.48)); pos.y += 0.02;
  inspect3D('lane', pos, p, 36);
  say('🖥 Lane screen – tap the buttons on the 3D screen. Back to zoom out.', 2600);
}
function inspectKb() {
  if (!KB.group) return;
  KB.group.updateMatrixWorld(true);
  const kp = new THREE.Vector3(); KB.group.getWorldPosition(kp);
  const pos = KB.group.localToWorld(new THREE.Vector3(0, 0.26, 0.32));
  inspect3D('kb', pos, kp.clone().add(new THREE.Vector3(0, 0.02, 0)), 38);
  say('⌨️ Till keypad – press the 3D keys. Back to zoom out.', 2400);
}
function inspectPanel() {
  if (!PANEL.group) return;
  PANEL.group.updateMatrixWorld(true);
  const p = new THREE.Vector3(); PANEL.group.getWorldPosition(p);
  const pos = p.clone().add(new THREE.Vector3(0.62, 0.05, 0));
  inspect3D('panel', pos, p.clone().add(new THREE.Vector3(0, 0.05, 0)), 36);
  say('🎛️ Store control panel – flip the 3D switches. Back to zoom out.', 2600);
}
function zoomOut3D() {
  if (!CAMZ.on || CAMZ.leaving) return;
  CAMZ.leaving = true; CAMZ.t = 0; CAMZ.dur = 0.42;
  CAMZ.bP.copy(camera.position); CAMZ.bT.copy(camTarget); CAMZ.bF = camera.fov;
}
function updateCamZoom(dt) {
  if (!CAMZ.on && !CAMZ.leaving) return false;
  CAMZ.t = Math.min(CAMZ.dur, CAMZ.t + dt);
  const q = CAMZ.dur ? CAMZ.t / CAMZ.dur : 1;
  const e = q * q * (3 - 2 * q);
  if (CAMZ.leaving) {
    camera.position.lerpVectors(CAMZ.bP, CAMZ.aP, e);
    camTarget.lerpVectors(CAMZ.bT, CAMZ.aT, e);
    camera.fov = CAMZ.bF + (CAMZ.aF - CAMZ.bF) * e;
  } else {
    camera.position.lerpVectors(CAMZ.aP, CAMZ.bP, e);
    camTarget.lerpVectors(CAMZ.aT, CAMZ.bT, e);
    camera.fov = CAMZ.aF + (CAMZ.bF - CAMZ.aF) * e;
  }
  camera.lookAt(camTarget);
  camera.updateProjectionMatrix();
  if (q >= 1) {
    if (CAMZ.leaving) {
      CAMZ.on = false; CAMZ.leaving = false;
      const bo = document.getElementById('bZoomOut'); if (bo) bo.classList.add('hidden');
      const bm = document.getElementById('bMore'); if (bm) bm.textContent = '⌨️';
      const w = CAMZ.walk;
      if (w && w.mode === 'walk') {
        S.mode = 'walk'; view = 'pov';
        player.pos.x = w.x; player.pos.z = w.z; player.yaw = w.yaw; player.pitch = w.pitch;
      } else {
        view = (w && w.view) || 'pov';
        layout();
      }
    }
  }
  return true;
}
function pressMesh(m) {
  if (!m) return;
  const y0 = m.userData.y0 != null ? m.userData.y0 : m.position.y;
  m.userData.y0 = y0;
  m.position.y = y0 - 0.008;
  setTimeout(() => { if (m) m.position.y = y0; }, 130);
  tone(880, 0.05, 'square', 0.05);
}

/* 2D overlay is hidden fallback only */
const _openZoom2 = typeof openZoom === 'function' ? openZoom : null;
openZoom = function (kind, extra) {
  if (window.__force2dZoom && _openZoom2) return _openZoom2(kind, extra);
  if (kind === 'kb') inspectKb();
  else if (kind === 'lane' || kind === 'sco') inspectLane();
  else if (kind === 'panel') inspectPanel();
};

/* till desk buttons */
(function buildTillButtons() {
  function addBtn(x, y, z, col, label, act, parent, sx, sz) {
    const cap = box(sx || 0.036, 0.016, sz || 0.036, M(col), x, y, z, parent || scene);
    const lab = textPanel(0.07, 0.02, label, { bg: '#111', fg: '#fff', px: 0.7 }, 128);
    lab.rotation.x = -Math.PI / 2; lab.position.set(x, y + 0.011, z + 0.002); (parent || scene).add(lab);
    cap.userData.act = act; cap.userData.y0 = y; TILLBTNS.hits.push(cap);
    return cap;
  }
  const y = DESK_Y + 0.028;
  addBtn(-0.22, y, -0.18, 0x22c55e, 'LANE', () => {
    const on = !X.open;
    setOpen(on);
    say(on ? '🟢 Lane light ON – till is open' : '🔴 Lane light OFF – till closed', 2200);
  });
  addBtn(-0.12, y, -0.18, 0xff5252, 'HELP', () => { callSupervisor(); say('🔔 Call for help – supervisor notified', 2200); });
  addBtn(-0.02, y, -0.18, 0xf59e0b, 'BELT', () => { togglePedal(); say(X.beltOn ? '▶️ Belt running' : '⏹️ Belt stopped', 1800); });
  addBtn(0.08, y, -0.18, 0x3b82f6, 'DRAWER', () => { openDrawer(); say('💵 Drawer released', 1600); });
  addBtn(0.18, y, -0.18, 0x94a3b8, 'TARE', () => { setScale(0); if (typeof kpShow === 'function') kpShow('TARE  0.000 kg'); say('⚖️ Scale tared – 0.000 kg', 1800); });
  addBtn(0.28, y, -0.18, 0x111111, 'FEED', () => { printReceipt(); say('🧾 Printer feed', 1600); });
  /* card machine keys */
  if (typeof termGroup !== 'undefined' && termGroup) {
    function padBtn(lx, lz, col, lab, act) {
      const cap = box(0.018, 0.008, 0.014, M(col), lx, 0.012, lz, termGroup);
      cap.userData.act = act; cap.userData.y0 = 0.012; TILLBTNS.hits.push(cap);
    }
    padBtn(-0.02, 0.02, 0x22c55e, 'OK', () => { sfx.ok(); say('💳 Card accepted', 1400); if (termGroup.userData && termGroup.userData.mat) { /* flash */ } });
    padBtn(0.02, 0.02, 0xff5252, 'X', () => { sfx.err(); say('💳 Card declined / cancelled', 1400); });
    padBtn(0, -0.01, 0x64748b, '*', () => { tone(700, 0.06, 'square', 0.05); say('💳 Card machine menu', 1400); });
  }
  addI({ pos: V(0.02, 1.0, -0.18), r: 0.7, prio: 1.2, label: () => 'Till control buttons', use: () => {
    const p = V(0.05, 1.35, 0.22), l = V(0.05, 0.9, -0.18);
    inspect3D('btns', p, l, 40);
    say('🎛️ Press the 3D till buttons', 2000);
  } });
})();

function hitTillBtns(ray) {
  if (!TILLBTNS.hits.length) return false;
  const hits = ray.intersectObjects(TILLBTNS.hits, false);
  if (!hits.length) return false;
  const m = hits[0].object;
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
}

/* ===== bigger high-bay warehouse ===== */
(function buildHighBay() {
  const WHH = 8.2;
  const floorM = new THREE.MeshLambertMaterial({ color: 0x6d7278 });
  const wallM = new THREE.MeshLambertMaterial({ color: 0xc8ccd1 });
  const roofM = new THREE.MeshLambertMaterial({ color: 0x4a4f55 });
  const zx0 = -58.4, zx1 = -42.15, xx0 = -37.4, xx1 = -23.0;
  const fw = xx1 - xx0, fd = zx1 - zx0, cx = (xx0 + xx1) / 2, cz = (zx0 + zx1) / 2;
  const fl = box(fw, 0.08, fd, floorM, cx, 0.04, cz, scene); fl.receiveShadow = true;
  /* markings */
  const yel = M(0xf5c400);
  for (let z = zx0 + 1.2; z < zx1 - 0.4; z += 2.4) {
    box(0.08, 0.01, 1.6, yel, xx0 + 0.4, 0.09, z, scene);
    box(0.08, 0.01, 1.6, yel, xx1 - 0.4, 0.09, z, scene);
  }
  /* walls: west, east, south; north is the punched opening */
  box(0.3, WHH, fd, wallM, xx0 - 0.15, WHH / 2, cz, scene);
  box(0.3, WHH, fd, wallM, xx1 + 0.15, WHH / 2, cz, scene);
  box(fw + 0.6, WHH, 0.3, wallM, cx, WHH / 2, zx0 - 0.15, scene);
  /* lintels already on punched back wall; side returns at north */
  box(0.4, WHH, 0.3, wallM, xx0 + 0.1, WHH / 2, zx1 + 0.1, scene);
  box(0.4, WHH, 0.3, wallM, xx1 - 0.1, WHH / 2, zx1 + 0.1, scene);
  const roof = box(fw + 0.8, 0.35, fd + 0.6, roofM, cx, WHH + 0.1, cz, scene);
  addColL(xx0 + 0.2, cz, 0.6, fd);
  addColL(xx1 - 0.2, cz, 0.6, fd);
  addColL(cx, zx0 + 0.2, fw, 0.6);
  /* high racking: 3 aisles, 4 long runs, 5 levels */
  const SKU = ['PALLET', 'WATER', 'CEREAL', 'TINS', 'PAPER', 'FROZEN', 'PET', 'CLEAN'];
  function highRack(x, z0, z1, facing) {
    const d = z1 - z0, mid = (z0 + z1) / 2;
    const posts = M(0xec7a00), beam = M(0xf5c400), deck = M(0x6b5344);
    const H = 6.8;
    box(0.07, H, 0.07, posts, x - 0.42, H / 2, z0 + 0.1, scene);
    box(0.07, H, 0.07, posts, x + 0.42, H / 2, z0 + 0.1, scene);
    box(0.07, H, 0.07, posts, x - 0.42, H / 2, z1 - 0.1, scene);
    box(0.07, H, 0.07, posts, x + 0.42, H / 2, z1 - 0.1, scene);
    const levels = [0.25, 1.55, 2.85, 4.15, 5.45];
    for (const y of levels) {
      box(0.95, 0.05, d, beam, x, y, mid, scene);
      box(0.88, 0.03, d - 0.1, deck, x, y + 0.04, mid, scene);
      for (let z = z0 + 0.7; z < z1 - 0.4; z += (LOW ? 2.4 : 1.5)) {
        const c = [0xc45c26, 0x2b6cb0, 0x2f6b3a, 0x8a2b2b, 0x5a4a3a][Math.abs((x * 3 + z) | 0) % 5];
        box(0.7, 0.85, 1.1, M(c), x, y + 0.48, z, scene);
      }
    }
    const sign = textPanel(0.7, 0.22, 'BAY ' + Math.abs((x * 2) | 0), { bg: '#0b1f5c', fg: '#fff', px: 0.7 }, 128);
    sign.position.set(x, 7.05, mid); sign.rotation.y = facing; scene.add(sign);
    addColL(x, mid, 1.1, d);
  }
  const runs = [-35.6, -33.4, -30.2, -28.0, -25.6];
  for (const x of runs) highRack(x, -56.8, -43.4, 0);
  /* west annex of the original warehouse: fill x=-37..-14.8, z=-41.4..-30.8 */
  function midRack(x, z0, z1) {
    const d = z1 - z0, mid = (z0 + z1) / 2, H = 4.6;
    const posts = M(0xec7a00), beam = M(0xf5c400), deck = M(0x6b5344);
    box(0.06, H, 0.06, posts, x - 0.38, H / 2, z0 + 0.08, scene);
    box(0.06, H, 0.06, posts, x + 0.38, H / 2, z0 + 0.08, scene);
    box(0.06, H, 0.06, posts, x - 0.38, H / 2, z1 - 0.08, scene);
    box(0.06, H, 0.06, posts, x + 0.38, H / 2, z1 - 0.08, scene);
    for (const y of [0.2, 1.4, 2.6, 3.8]) {
      box(0.82, 0.04, d, beam, x, y, mid, scene);
      box(0.76, 0.03, d - 0.08, deck, x, y + 0.035, mid, scene);
      for (let z = z0 + 0.55; z < z1 - 0.3; z += (LOW ? 2.0 : 1.25)) box(0.62, 0.7, 0.95, M(0x2b6cb0 + ((z * 13) | 0) % 0x202020), x, y + 0.4, z, scene);
    }
    addColL(x, mid, 0.95, d);
  }
  if (!LOW) {
    midRack(-35.8, -41.2, -31.2);
    midRack(-33.4, -41.2, -31.2);
    midRack(-31.0, -41.2, -31.2);
    midRack(-28.4, -41.2, -31.2);
    midRack(-25.8, -41.2, -31.2);
    midRack(-23.2, -41.2, -31.2);
    midRack(-20.6, -41.2, -31.2);
    midRack(-17.8, -41.2, -31.2);
  } else {
    midRack(-33.4, -41.2, -31.2);
    midRack(-28.4, -41.2, -31.2);
    midRack(-23.2, -41.2, -31.2);
  }
  /* aisle numbers + header */
  const hdr = textPanel(6.4, 0.7, 'HIGH BAY WAREHOUSE', { bg: '#0b1f5c', fg: '#f5c400', sub: 'AISLES A–C  ·  BAYS 40–72  ·  6.8 m RACKING', subFg: '#fff', px: 0.55 }, 512);
  hdr.position.set(cx, 7.4, zx0 + 0.2); hdr.rotation.y = 0; scene.add(hdr);
  const portal = textPanel(4.2, 0.45, 'HIGH BAY  ▶', { bg: '#f5c400', fg: '#111', px: 0.7 }, 256);
  portal.position.set(-29.7, 2.6, -41.85); scene.add(portal);
  /* warehouse floodlights */
  PANEL.whLights = [];
  for (let x = -35; x <= -25; x += 5) for (let z = -55; z <= -44; z += 5.5) {
    const l = new THREE.PointLight(0xfff3d0, LOW ? 0 : 0.55, 8);
    l.position.set(x, 7.4, z); scene.add(l); PANEL.whLights.push(l);
    box(0.35, 0.08, 0.35, M(0x222222), x, 7.85, z, scene);
  }
  dest('High bay warehouse', -29.7, -50);
  area('HIGH BAY', -37.4, -58.4, -23.0, -42.15, 0xf5c400);
})();

/* ===== wall-mounted store control panel in the office ===== */
(function buildStorePanel() {
  const g = new THREE.Group();
  g.position.set(4.22, 1.55, -39.1);
  g.rotation.y = Math.PI / 2; /* face +x into the office */
  scene.add(g);
  PANEL.group = g;
  box(0.72, 1.15, 0.1, M(0x2a2e33), 0, 0, -0.02, g);
  box(0.76, 1.2, 0.04, M(0x4b5158), 0, 0, -0.07, g);
  const title = textPanel(0.68, 0.12, 'STORE CONTROL', { bg: '#0b1f5c', fg: '#fff', sub: 'MANAGER  ·  AUTHORISED', subFg: '#f5c400', px: 0.55 }, 256);
  title.position.set(0, 0.50, 0.04); g.add(title);
  PANEL.statC = document.createElement('canvas'); PANEL.statC.width = 384; PANEL.statC.height = 96;
  PANEL.statT = new THREE.CanvasTexture(PANEL.statC);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.16), new THREE.MeshBasicMaterial({ map: PANEL.statT }));
  sm.position.set(0, 0.36, 0.035); g.add(sm);
  function drawStat() {
    const c = PANEL.statC, ctx = c.getContext('2d');
    ctx.fillStyle = '#0a1220'; ctx.fillRect(0, 0, 384, 96);
    ctx.fillStyle = '#7dffb0'; ctx.font = 'bold 22px monospace';
    const st = PANEL.state;
    ctx.fillText((st.openSign ? 'STORE OPEN' : 'STORE CLOSED') + '  ·  ' + (st.heat) + '°C', 12, 32);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '16px monospace';
    ctx.fillText('Lights S:' + (st.shop ? 'ON' : 'OFF') + ' W:' + (st.wh ? 'ON' : 'OFF') + ' P:' + (st.park ? 'ON' : 'OFF') + '  Doors:' + st.doors, 12, 60);
    ctx.fillText((st.fz ? '⚠ FREEZER ALARM' : 'Freezers OK') + '  Music:' + (st.music ? 'ON' : 'OFF'), 12, 84);
    PANEL.statT.needsUpdate = true;
  }
  PANEL.drawStat = drawStat; drawStat();

  const rows = [
    ['SHOP LIGHTS', 'shop', 0x22c55e],
    ['WHSE LIGHTS', 'wh', 0x22c55e],
    ['CAR PARK LT', 'park', 0x22c55e],
    ['SHUTTERS', 'shut', 0xf59e0b],
    ['DOOR LOCK', 'doors', 0x3b82f6],
    ['FIRE TEST', 'fire', 0xff2d2d],
    ['TANNOY', 'tannoy', 0x8b5cf6],
    ['MUSIC', 'music', 0x06b6d4],
    ['ALL TILLS', 'tills', 0xf5c400],
    ['ALL SCOs', 'scos', 0xf5c400],
    ['HEATING/AC', 'heat', 0xfb923c],
    ['FREEZER ALM', 'fz', 0xef4444],
    ['BARRIER', 'bar', 0x94a3b8],
    ['OPEN SIGN', 'sign', 0x22c55e]
  ];
  PANEL.btns = {};
  rows.forEach((r, i) => {
    const col = i % 2, row = (i / 2) | 0;
    const x = col ? 0.16 : -0.16, y = 0.22 - row * 0.105;
    const cap = box(0.07, 0.028, 0.05, M(r[2]), x - 0.08, y, 0.04, g);
    const led = box(0.016, 0.01, 0.01, B(0x14532d), x - 0.08, y + 0.022, 0.055, g);
    const lab = textPanel(0.20, 0.04, r[0], { bg: '#1a1d22', fg: '#fff', px: 0.7 }, 128);
    lab.position.set(x + 0.06, y, 0.04); g.add(lab);
    cap.userData.key = r[1]; cap.userData.y0 = y; cap.userData.led = led;
    PANEL.hits.push(cap); PANEL.btns[r[1]] = cap; PANEL.leds[r[1]] = led;
  });
  function setLed(k, on) {
    const l = PANEL.leds[k]; if (!l) return;
    l.material = B(on ? 0x4ade80 : 0x14532d);
  }
  function allTills(on) {
    setOpen(on);
    if (typeof signs !== 'undefined') for (const sg of signs) {
      try { if (sg && sg !== world && typeof setOtherTill === 'function') setOtherTill(sg, on); } catch {}
    }
    say(on ? '🟢 All staffed tills OPEN' : '🔴 All staffed tills CLOSED', 2200);
  }
  function allSCOs(on) {
    if (typeof stations === 'undefined') return;
    for (const st of stations) if (st.kind === 'sco') {
      st.oos = !on;
      try { if (typeof drawKiosk === 'function') drawKiosk(st); } catch {}
    }
    say(on ? '🟢 All self-checkouts OPEN' : '🔴 All self-checkouts CLOSED', 2200);
  }
  /* store open/closed lightbox at the main entrance */
  const signG = new THREE.Group();
  signG.position.set(-2.2, 4.15, 5.35);
  scene.add(signG);
  box(1.6, 0.55, 0.08, M(0x111111), 0, 0, 0, signG);
  PANEL.signC = document.createElement('canvas'); PANEL.signC.width = 512; PANEL.signC.height = 160;
  PANEL.signT = new THREE.CanvasTexture(PANEL.signC);
  const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.46), new THREE.MeshBasicMaterial({ map: PANEL.signT }));
  sp.position.z = 0.05; signG.add(sp);
  function drawOpenSign() {
    const ctx = PANEL.signC.getContext('2d');
    const on = PANEL.state.openSign;
    ctx.fillStyle = on ? '#14532d' : '#3f1212'; ctx.fillRect(0, 0, 512, 160);
    ctx.fillStyle = on ? '#4ade80' : '#ff6b6b'; ctx.font = 'bold 72px Arial'; ctx.textAlign = 'center';
    ctx.fillText(on ? 'STORE OPEN' : 'STORE CLOSED', 256, 100);
    PANEL.signT.needsUpdate = true;
  }
  PANEL.drawOpenSign = drawOpenSign; drawOpenSign();
  /* car park floodlights */
  PANEL.parkLights = [];
  for (const [x, z] of [[18, 22], [8, 28], [28, 18], [-10, 20]]) {
    const pole = box(0.12, 5.2, 0.12, M(0x333333), x, 2.6, z, scene);
    const l = new THREE.PointLight(0xffe7b0, 0.7, 16);
    l.position.set(x, 5.3, z); scene.add(l); PANEL.parkLights.push(l);
    box(0.4, 0.1, 0.4, M(0x222), x, 5.25, z, scene);
  }
  /* shop / warehouse intensity helpers */
  PANEL.hemi0 = hemi ? hemi.intensity : 0.7;
  function setZoneLights(zone, on) {
    if (zone === 'shop') {
      PANEL.state.shop = on;
      if (hemi) hemi.intensity = on ? PANEL.hemi0 : PANEL.hemi0 * 0.22;
      if (world.strip) world.strip.visible = on;
    } else if (zone === 'wh') {
      PANEL.state.wh = on;
      for (const l of (PANEL.whLights || [])) l.visible = on;
    } else if (zone === 'park') {
      PANEL.state.park = on;
      for (const l of PANEL.parkLights) l.visible = on, l.intensity = on ? 0.7 : 0;
    }
    setLed(zone === 'shop' ? 'shop' : zone === 'wh' ? 'wh' : 'park', on);
    say((on ? '💡 Lights ON – ' : '🌙 Lights OFF – ') + (zone === 'shop' ? 'shop floor' : zone === 'wh' ? 'warehouse' : 'car park'), 2000);
    drawStat();
  }
  PANEL.act = function (key) {
    const st = PANEL.state;
    if (key === 'shop') setZoneLights('shop', !st.shop);
    else if (key === 'wh') setZoneLights('wh', !st.wh);
    else if (key === 'park') setZoneLights('park', !st.park);
    else if (key === 'shut') { setShutters(!SH.target); setLed('shut', !!SH.target); say(SH.target ? '🔻 Shutters lowering' : '🔺 Shutters rising', 2000); }
    else if (key === 'doors') {
      const cycle = { auto: 'locked', locked: 'open', open: 'auto' };
      X.doorMode = cycle[X.doorMode] || 'locked';
      st.doors = X.doorMode;
      setLed('doors', X.doorMode !== 'locked');
      say(X.doorMode === 'locked' ? '🔒 Entrance doors LOCKED' : X.doorMode === 'open' ? '🚪 Entrance doors held OPEN' : '🚪 Entrance doors on AUTO', 2200);
    }
    else if (key === 'fire') { fireAlarm(); say('🚨 Fire alarm TEST – evac to the assembly point', 2600); setLed('fire', true); }
    else if (key === 'tannoy') { tannoy(); }
    else if (key === 'music') { setMusic(!X.music); st.music = !!X.music; setLed('music', st.music); }
    else if (key === 'tills') { const on = !X.open; allTills(on); setLed('tills', on); }
    else if (key === 'scos') { const anyOpen = (stations || []).some(s => s.kind === 'sco' && !s.oos); allSCOs(anyOpen ? false : true); setLed('scos', !anyOpen); }
    else if (key === 'heat') {
      st.heat = st.heat >= 23 ? 18 : st.heat + 1;
      if (hemi) hemi.color.setHSL(st.heat > 21 ? 0.08 : 0.58, 0.15, 0.92);
      say('🌡️ Heating/AC set to ' + st.heat + '°C', 2000);
      setLed('heat', st.heat >= 20);
    }
    else if (key === 'fz') {
      st.fz = !st.fz;
      setLed('fz', !st.fz);
      if (st.fz) { tone(980, 0.4, 'square', 0.08); say('❄️ FREEZER ALARM – check the frozen cabinets!', 2600); }
      else { say('❄️ Freezer alarm silenced – cabinets OK', 2000); }
    }
    else if (key === 'bar') {
      if (world.barrier) { world.barrier.want = !world.barrier.want; world.barrier.closeT = 12; }
      setLed('bar', !!(world.barrier && world.barrier.want));
      say(world.barrier && world.barrier.want ? '🚧 Car park barrier UP' : '🚧 Car park barrier DOWN', 2000);
    }
    else if (key === 'sign') {
      st.openSign = !st.openSign;
      drawOpenSign(); setLed('sign', st.openSign);
      say(st.openSign ? '🟢 Store OPEN sign lit' : '🔴 Store CLOSED sign lit', 2000);
    }
    drawStat();
  };
  ['shop', 'wh', 'park', 'music', 'tills', 'scos', 'sign', 'heat'].forEach(k => setLed(k, true));
  setLed('fz', true);
  addI({ pos: V(5.0, 1.5, -39.1), r: 1.6, prio: 2, label: () => 'Store control panel 🎛️', use: () => inspectPanel() });
})();

function hitPanel(ray) {
  if (!PANEL.hits.length) return false;
  const hits = ray.intersectObjects(PANEL.hits, false);
  if (!hits.length) return false;
  if (!CAMZ.on || CAMZ.kind !== 'panel') { inspectPanel(); return true; }
  const m = hits[0].object;
  pressMesh(m);
  if (PANEL.act) PANEL.act(m.userData.key);
  return true;
}

/* pointer: first tap zooms, later taps operate 3D controls */
canvas.addEventListener('pointerdown', e => {
  if (!S.started || S.paused || S.modal) return;
  setNDC(e);
  if (CAMZ.on && !CAMZ.leaving) {
    if (CAMZ.kind === 'lane' && world.tillScreen) {
      const h = ray.intersectObject(world.tillScreen, false);
      if (h.length && h[0].uv) { tillUITap(h[0].uv); e.stopImmediatePropagation(); e.preventDefault(); return; }
    }
    if (CAMZ.kind === 'kb') {
      if (kbHit(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    }
    if (hitTillBtns(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (hitPanel(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    return;
  }
  /* not zoomed: tapping a 3D control dollies in */
  if (S.mode !== 'walk') {
    if (world.tillScreen && ray.intersectObject(world.tillScreen, false).length) { inspectLane(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (KB.group && ray.intersectObjects(KB.keys.concat([KB.base, KB.lock, KB.keyMesh]), true).length) { inspectKb(); e.stopImmediatePropagation(); e.preventDefault(); return; }
    if (hitTillBtns(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  } else if (hitPanel(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
}, { capture: true });

const bo = document.getElementById('bZoomOut');
if (bo) bo.onclick = ev => { ev.preventDefault(); zoomOut3D(); };
{
  const bm = document.getElementById('bMore');
  if (bm) {
    const _c = bm.onclick;
    bm.onclick = ev => {
      if (CAMZ.on) { ev.preventDefault(); ev.stopImmediatePropagation(); zoomOut3D(); return; }
      if (typeof _c === 'function') _c.call(bm, ev);
    };
  }
}

{
  const _uw = updateWalk;
  updateWalk = function (dt) {
    if (CAMZ.on || CAMZ.leaving) { updateCamZoom(dt); return; }
    _uw(dt);
  };
  const _um = updateMore;
  updateMore = function (dt) {
    _um(dt);
    if ((CAMZ.on || CAMZ.leaving) && S.mode !== 'walk') updateCamZoom(dt);
    if (PANEL.state && PANEL.state.fz) {
      PANEL._fzT = (PANEL._fzT || 0) + dt;
      if (PANEL._fzT > 1.2) { PANEL._fzT = 0; tone(980, 0.15, 'square', 0.06); }
    }
  };
}

Object.assign(window.__game, {
  inspectLane, inspectKb, inspectPanel, zoomOut3D, CAMZ, PANEL, TILLBTNS, hitTillBtns, hitPanel,
  fireAlarm, resetAlarm, VERSION
});


/* ===== v7.7.1 — fit-to-view 3D inspect (portrait-safe) + HUD hide ===== */
function frameInspect(roots, normal) {
  const list = Array.isArray(roots) ? roots.filter(Boolean) : [roots];
  const box = new THREE.Box3();
  for (const o of list) { o.updateMatrixWorld(true); box.expandByObject(o); }
  if (box.isEmpty()) return null;
  const n = (normal && normal.lengthSq() > 0.01) ? normal.clone().normalize() : new THREE.Vector3(0, 0, 1);
  const center = new THREE.Vector3(); box.getCenter(center);
  let up = new THREE.Vector3(0, 1, 0);
  if (Math.abs(n.dot(up)) > 0.92) up.set(0, 0, n.y >= 0 ? -1 : 1);
  const right = new THREE.Vector3().crossVectors(up, n);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(n, right).normalize();
  const corners = [
    box.min.x, box.min.y, box.min.z, box.min.x, box.min.y, box.max.z,
    box.min.x, box.max.y, box.min.z, box.min.x, box.max.y, box.max.z,
    box.max.x, box.min.y, box.min.z, box.max.x, box.min.y, box.max.z,
    box.max.x, box.max.y, box.min.z, box.max.x, box.max.y, box.max.z
  ];
  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity, maxFront = 0;
  const tmp = new THREE.Vector3();
  for (let i = 0; i < 8; i++) {
    tmp.set(corners[i * 3], corners[i * 3 + 1], corners[i * 3 + 2]);
    const dx = tmp.x - center.x, dy = tmp.y - center.y, dz = tmp.z - center.z;
    const r = dx * right.x + dy * right.y + dz * right.z;
    const u = dx * up.x + dy * up.y + dz * up.z;
    const f = dx * n.x + dy * n.y + dz * n.z;
    if (r < minR) minR = r; if (r > maxR) maxR = r;
    if (u < minU) minU = u; if (u > maxU) maxU = u;
    if (f > maxFront) maxFront = f;
  }
  const W = Math.max(0.02, maxR - minR), H = Math.max(0.02, maxU - minU);
  const look = center.clone()
    .addScaledVector(right, (minR + maxR) / 2)
    .addScaledVector(up, (minU + maxU) / 2);
  const fov = 40;
  const vFov = fov * Math.PI / 180;
  const canvW = (typeof canvas !== 'undefined' && canvas.clientWidth) || window.innerWidth || 390;
  const canvH = (typeof canvas !== 'undefined' && canvas.clientHeight) || window.innerHeight || 844;
  const aspect = Math.max(0.2, camera.aspect || (canvW / Math.max(1, canvH)));
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const margin = 1.10;
  const reservedBot = 88;
  const safeH = Math.max(200, canvH - 2 * reservedBot);
  const dH = (H * margin * canvH) / (2 * safeH * Math.tan(vFov / 2));
  const dW = (W * margin) / (2 * Math.tan(hFov / 2));
  const dist = Math.max(dH, dW, 0.25) + maxFront + 0.02;
  const pos = look.clone().addScaledVector(n, dist);
  return { pos, look, fov, dist, W, H };
}
function hideInspectHUD(on) {
  document.body.classList.toggle('inspect3d', !!on);
  const bo = document.getElementById('bZoomOut');
  if (bo) bo.classList.toggle('hidden', !on);
  const bm = document.getElementById('bMore');
  if (bm) bm.textContent = on ? '✖' : '⌨️';
  if (on) {
    const s = document.getElementById('say'); if (s) { s.style.opacity = 0; s.textContent = ''; }
    const b = document.getElementById('banner'); if (b) b.classList.add('hidden');
    const a = document.getElementById('annBanner'); if (a) a.classList.add('hidden');
    const h = document.getElementById('hint'); if (h) h.style.display = 'none';
    const id = document.getElementById('idCard'); if (id) id.classList.add('hidden');
  } else {
    const h = document.getElementById('hint'); if (h) h.style.display = '';
  }
}
inspect3D = function (kind, pos, look, fov) {
  try { if (typeof closeZoom === 'function') closeZoom(); } catch {}
  CAMZ.kind = kind; CAMZ.on = true; CAMZ.leaving = false; CAMZ.t = 0; CAMZ.dur = 0.48;
  CAMZ.aP.copy(camera.position);
  if (S.mode === 'walk') {
    CAMZ.walk = { mode: 'walk', x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch };
    CAMZ.aT.set(camera.position.x - Math.sin(player.yaw) * Math.cos(player.pitch) * 2,
                camera.position.y + Math.sin(player.pitch) * 2,
                camera.position.z - Math.cos(player.yaw) * Math.cos(player.pitch) * 2);
  } else {
    CAMZ.walk = { mode: S.mode, view };
    CAMZ.aT.copy(camTarget);
  }
  CAMZ.aF = camera.fov || 60;
  CAMZ.bP.copy(pos); CAMZ.bT.copy(look); CAMZ.bF = fov || 40;
  view = kind;
  hideInspectHUD(true);
};
inspectLane = function () {
  if (!world.tillScreen) return;
  world.tillScreen.updateMatrixWorld(true);
  const n = new THREE.Vector3(); world.tillScreen.getWorldDirection(n);
  const target = world.tillScreen.parent || world.tillScreen;
  const f = frameInspect(target, n);
  if (!f) return;
  inspect3D('lane', f.pos, f.look, f.fov);
};
inspectKb = function () {
  if (!KB.group) return;
  KB.group.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 1, 0).transformDirection(KB.group.matrixWorld).normalize();
  const parts = [KB.base].concat(KB.keys || []);
  if (KB.lock) parts.push(KB.lock);
  const f = frameInspect(parts, n);
  if (!f) return;
  inspect3D('kb', f.pos, f.look, f.fov);
};
inspectPanel = function () {
  if (!PANEL.group) return;
  PANEL.group.updateMatrixWorld(true);
  const n = new THREE.Vector3(); PANEL.group.getWorldDirection(n);
  const f = frameInspect(PANEL.group, n);
  if (!f) return;
  inspect3D('panel', f.pos, f.look, f.fov);
};
function bindScoScreens() {
  if (typeof stations === 'undefined') return;
  for (const st of stations) {
    if (st.kind !== 'sco' || st.screen) continue;
    const tx = st.x, ty = 1.4, tz = st.z - 0.125;
    scene.traverse(o => {
      if (st.screen || !o.isMesh || !o.geometry || o.geometry.type !== 'PlaneGeometry') return;
      const p = o.position;
      if (Math.abs(p.x - tx) < 0.08 && Math.abs(p.y - ty) < 0.08 && Math.abs(p.z - tz) < 0.08) st.screen = o;
    });
  }
}
function inspectSco(st) {
  bindScoScreens();
  const scr = st && st.screen;
  if (!scr) { inspectLane(); return; }
  scr.updateMatrixWorld(true);
  const n = new THREE.Vector3(); scr.getWorldDirection(n);
  const f = frameInspect(scr, n);
  if (!f) return;
  CAMZ.sco = st;
  inspect3D('sco', f.pos, f.look, f.fov);
}
const _zoomOut3D = zoomOut3D;
zoomOut3D = function () {
  if (!CAMZ.on || CAMZ.leaving) return;
  CAMZ.leaving = true; CAMZ.t = 0; CAMZ.dur = 0.42;
  CAMZ.bP.copy(camera.position); CAMZ.bT.copy(camTarget); CAMZ.bF = camera.fov;
};
const _updateCamZoom = updateCamZoom;
updateCamZoom = function (dt) {
  const wasLeaving = CAMZ.leaving;
  const r = _updateCamZoom(dt);
  if (wasLeaving && !CAMZ.on) hideInspectHUD(false);
  return r;
};
openZoom = function (kind, extra) {
  if (window.__force2dZoom && typeof _openZoom2 === 'function') return _openZoom2(kind, extra);
  if (kind === 'kb') inspectKb();
  else if (kind === 'lane') inspectLane();
  else if (kind === 'sco') inspectSco(extra);
  else if (kind === 'panel') inspectPanel();
};
bindScoScreens();
Object.assign(window.__game, { inspectLane, inspectKb, inspectPanel, inspectSco, zoomOut3D, frameInspect, VERSION });

/* ===== v7.7.1b — reparent Back btn; 3D buttons on all staffed tills + warehouse ===== */
(function () {
  const _hide = hideInspectHUD;
  hideInspectHUD = function (on) {
    _hide(on);
    const bo = document.getElementById('bZoomOut');
    if (!bo) return;
    if (on) {
      if (bo.parentElement !== document.body) {
        CAMZ._backParent = bo.parentElement;
        CAMZ._backNext = bo.nextSibling;
        document.body.appendChild(bo);
      }
      bo.classList.remove('hidden');
    } else if (CAMZ._backParent) {
      CAMZ._backParent.insertBefore(bo, CAMZ._backNext || null);
      CAMZ._backParent = null;
      bo.classList.add('hidden');
    }
  };
})();

const WHBTNS = { hits: [], recs: [] };

function physBtn(x, y, z, col, label, act, parent, hits, sx, sz) {
  const cap = box(sx || 0.034, 0.016, sz || 0.032, M(col), x, y, z, parent || scene);
  const lab = textPanel(0.07, 0.016, label, { bg: '#111111', fg: '#ffffff', px: 0.65 }, 96);
  lab.rotation.x = -Math.PI / 2; lab.position.set(x, y + 0.011, z); (parent || scene).add(lab);
  cap.userData.act = act; cap.userData.y0 = y; (hits || TILLBTNS.hits).push(cap);
  return cap;
}
function drawScaleTex(rec, msg) {
  if (!rec.scaleC) return;
  const g = rec.scaleC.getContext('2d');
  g.fillStyle = '#111'; g.fillRect(0, 0, 128, 48);
  g.fillStyle = '#7dffb0'; g.font = 'bold 22px monospace'; g.textAlign = 'center';
  g.fillText(msg, 64, 32); rec.scaleT.needsUpdate = true;
}
function flipLane(rec, closed) {
  const wantOpen = closed == null ? (rec.n === TILL_NO ? !X.open : !rec.open) : !closed;
  rec.open = wantOpen;
  if (rec.n === TILL_NO && typeof setOpen === 'function') setOpen(wantOpen);
  else if (rec.sg && typeof setOtherTill === 'function') setOtherTill(rec.sg, wantOpen);
  if (rec.flap) rec.flap.rotation.x = wantOpen ? 0 : -1.15;
  if (rec.laneLed) rec.laneLed.material = B(wantOpen ? 0x4ade80 : 0x7f1d1d);
  say(wantOpen ? `🟢 Till ${rec.n} lane light ON` : `🔴 Till ${rec.n} CLOSED`, 1800);
}
function helpTill(rec) {
  if (typeof callSupervisor === 'function' && rec.n === TILL_NO) callSupervisor();
  tone(1400, 0.12, 'square', 0.07); tone(1400, 0.12, 'square', 0.07, 0.2);
  if (rec.helpLed) { rec.helpLed.material = B(0xff5252); setTimeout(() => { if (rec.helpLed) rec.helpLed.material = B(0x7f1d1d); }, 1500); }
  say(`🔔 Help called at Till ${rec.n}`, 2000);
}
function flipBelt(rec) {
  if (rec.estop) return say(`⛔ Till ${rec.n} emergency stop is in – reset it first`, 2000);
  rec.beltOn = !rec.beltOn;
  if (rec.n === TILL_NO && typeof togglePedal === 'function') { if (!!X.beltOn !== rec.beltOn) togglePedal(); }
  if (rec.beltLed) rec.beltLed.material = B(rec.beltOn ? 0x4ade80 : 0x14532d);
  say(rec.beltOn ? `▶️ Till ${rec.n} belt running` : `⏹️ Till ${rec.n} belt stopped`, 1600);
}
function popDrawer(rec) {
  if (rec.n === TILL_NO && typeof openDrawer === 'function') openDrawer();
  if (rec.drawer) {
    const z0 = rec.drawer.userData.z0, mesh = rec.drawer;
    tween(0.18, q => { mesh.position.z = z0 + q * 0.16; }, () => setTimeout(() => tween(0.22, q => { mesh.position.z = z0 + (1 - q) * 0.16; }), 700));
  }
  tone(700, 0.08, 'square', 0.05); say(`💵 Till ${rec.n} drawer released`, 1400);
}
function tareTill(rec) {
  rec.weight = 0; drawScaleTex(rec, '0.000 kg');
  if (rec.n === TILL_NO && typeof setScale === 'function') setScale(0);
  if (typeof kpShow === 'function' && rec.n === TILL_NO) kpShow('TARE  0.000 kg');
  say(`⚖️ Till ${rec.n} scale tared`, 1400);
}
function weighTill(rec) {
  const w = 0.12 + Math.random() * 1.4;
  rec.weight = w; drawScaleTex(rec, w.toFixed(3) + ' kg');
  if (rec.n === TILL_NO && typeof setScale === 'function') setScale(w);
  tone(880, 0.08, 'sine', 0.05); say(`⚖️ Till ${rec.n} weigh: ${w.toFixed(3)} kg`, 1600);
}
function feedTill(rec) {
  if (rec.n === TILL_NO && typeof printReceipt === 'function') printReceipt();
  else {
    const p = rec.printer || (rec.st && rec.st.printer);
    if (p && typeof printReceipt === 'function' && p !== rec) { try { /* fall through to paper */ } catch {} }
    const paper = box(0.08, 0.002, 0.02, M(0xf5f0e6), rec.x + 0.22, DESK_Y + 0.08, rec.z - 0.22, scene);
    tween(0.35, q => { paper.scale.z = 1 + q * 8; paper.position.z = rec.z - 0.22 + q * 0.08; }, () => setTimeout(() => scene.remove(paper), 1800));
    noise(0.15, 0.04);
  }
  say(`🧾 Till ${rec.n} printer feed`, 1400);
}
function bagTill(rec) {
  const bag = box(0.12, 0.16, 0.04, M(0x88cce8), rec.x + 0.48, DESK_Y + 0.18, rec.z - 0.2, scene);
  bag.material.transparent = true; bag.material.opacity = 0.75;
  tween(0.4, q => { bag.position.y = DESK_Y + 0.18 - q * 0.12; }, () => setTimeout(() => scene.remove(bag), 1600));
  tone(600, 0.06, 'triangle', 0.04); say(`🛍️ Till ${rec.n} bag dispensed`, 1400);
}
function eStopTill(rec) {
  rec.estop = !rec.estop;
  if (rec.estop) rec.beltOn = false;
  if (rec.n === TILL_NO) {
    if (rec.estop && X.beltOn && typeof togglePedal === 'function') togglePedal();
    if (typeof toggleEstop === 'function') { try { toggleEstop(); } catch {} }
  }
  if (rec.estopLed) rec.estopLed.material = B(rec.estop ? 0xff2d2d : 0x3f1212);
  if (rec.beltLed) rec.beltLed.material = B(rec.beltOn ? 0x4ade80 : 0x14532d);
  tone(rec.estop ? 180 : 440, 0.2, 'square', 0.08);
  say(rec.estop ? `⛔ Till ${rec.n} EMERGENCY BELT STOP` : `✔ Till ${rec.n} e-stop reset`, 2000);
}
function intercomTill(rec) {
  if (typeof tannoy === 'function' && rec.n === TILL_NO) { try { tannoy(); } catch {} }
  tone(1200, 0.08, 'sine', 0.06); tone(900, 0.1, 'sine', 0.06, 0.12);
  if (rec.spk) { rec.spk.material = B(0x60a5fa); setTimeout(() => { if (rec.spk) rec.spk.material = M(0x333333); }, 600); }
  say(`📣 Intercom Till ${rec.n}: “Assistance to lane ${rec.n} please.”`, 2200);
}

function makeTillSet(rec, skipRow1) {
  const g = new THREE.Group(); g.position.set(rec.x, 0, rec.z); scene.add(g); rec.group = g;
  box(0.50, 0.01, 0.14, M(0x1a1d22), 0.03, DESK_Y + 0.02, -0.18, g);
  const y = DESK_Y + 0.036;
  if (!skipRow1) {
    const r1 = [['LANE', 0x22c55e, () => flipLane(rec)], ['HELP', 0xff5252, () => helpTill(rec)], ['BELT', 0xf59e0b, () => flipBelt(rec)], ['DRAWER', 0x3b82f6, () => popDrawer(rec)], ['TARE', 0x94a3b8, () => tareTill(rec)], ['FEED', 0x111111, () => feedTill(rec)]];
    r1.forEach((b, i) => physBtn(-0.20 + i * 0.085, y, -0.22, b[1], b[0], b[2], g, TILLBTNS.hits));
  }
  const r2 = [['WEIGH', 0x6366f1, () => weighTill(rec)], ['BAG', 0x38bdf8, () => bagTill(rec)], ['CLOSED', 0xef4444, () => flipLane(rec, rec.open !== false)], ['ESTOP', 0x7f1d1d, () => eStopTill(rec)], ['TALK', 0x8b5cf6, () => intercomTill(rec)]];
  r2.forEach((b, i) => physBtn(-0.16 + i * 0.09, y, skipRow1 ? -0.12 : -0.14, b[1], b[0], b[2], g, TILLBTNS.hits));
  rec.scaleC = document.createElement('canvas'); rec.scaleC.width = 128; rec.scaleC.height = 48;
  rec.scaleT = new THREE.CanvasTexture(rec.scaleC);
  const sm = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.04), new THREE.MeshBasicMaterial({ map: rec.scaleT }));
  sm.rotation.x = -Math.PI / 2; sm.position.set(0.30, y + 0.002, -0.14); g.add(sm); drawScaleTex(rec, '0.000 kg');
  rec.drawer = box(0.20, 0.07, 0.26, M(0x1a1d22), 0.42, DESK_Y - 0.02, -0.32, g); rec.drawer.userData.z0 = -0.32;
  rec.beltLed = box(0.06, 0.012, 0.03, B(0x14532d), -0.28, DESK_Y + 0.04, -0.14, g);
  rec.laneLed = box(0.04, 0.012, 0.03, B(0x4ade80), -0.28, DESK_Y + 0.04, -0.22, g);
  rec.helpLed = box(0.03, 0.012, 0.03, B(0x7f1d1d), -0.22, DESK_Y + 0.04, -0.14, g);
  rec.estopLed = box(0.03, 0.012, 0.03, B(0x3f1212), 0.22, DESK_Y + 0.04, -0.14, g);
  rec.spk = cyl(0.025, 0.025, 0.02, M(0x333333), 8, g); rec.spk.position.set(0.36, DESK_Y + 0.06, -0.10);
  rec.flap = textPanel(0.28, 0.12, 'CLOSED', { bg: '#8b0000', fg: '#fff', px: 0.7 }, 128);
  rec.flap.position.set(-0.46, 2.12, -2.15); g.add(rec.flap); rec.flap.rotation.x = rec.open === false ? -1.15 : 0;
  rec.open = rec.open !== false;
  addI({ pos: V(rec.x + 0.05, 1.0, rec.z - 0.18), r: 0.9, prio: 1.15, label: () => `Till ${rec.n} 3D buttons`, use: () => {
    g.updateMatrixWorld(true);
    const f = frameInspect(g, new THREE.Vector3(0, 0.55, 0.84).normalize());
    if (f) inspect3D('btns', f.pos, f.look, f.fov);
  } });
}

(function buildAllTillButtons() {
  const seen = new Set();
  const recs = [];
  recs.push({ x: 0, z: 0, n: TILL_NO, mine: true, open: typeof X !== 'undefined' ? !!X.open : true, st: typeof stations !== 'undefined' && stations.find(s => s.kind === 'mytill') });
  seen.add(TILL_NO + '@0');
  if (typeof signs !== 'undefined') for (const sg of signs) if (sg.x !== undefined) {
    const k = sg.n + '@' + sg.x;
    if (seen.has(k)) continue; seen.add(k);
    recs.push({ x: sg.x, z: 0, n: sg.n, sg, open: !!sg.open, st: typeof stations !== 'undefined' && stations.find(s => s.sg === sg) });
  }
  for (let i = 0; i < 9; i++) {
    const x = -124 + i * 3, n = 7 + i, k = n + '@' + x;
    if (seen.has(k)) continue; seen.add(k);
    recs.push({ x, z: 0, n, mega: true, open: true });
  }
  for (const rec of recs) makeTillSet(rec, !!rec.mine);
  TILLBTNS.recs = recs;
})();

function hitWhBtns(ray) {
  if (!WHBTNS.hits.length) return false;
  const hits = ray.intersectObjects(WHBTNS.hits, false);
  if (!hits.length) return false;
  if (CAMZ.on && CAMZ.kind !== 'wh' && CAMZ.kind !== 'panel') { /* still press */ }
  const m = hits[0].object;
  if (!CAMZ.on || (CAMZ.kind !== 'wh' && CAMZ.kind !== 'btns')) {
    /* allow direct press when close; zoom if first tap from far is handled by addI */
  }
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
}

(function buildWarehouseButtons() {
  const WHS = { level: 0, restrain: false, compact: false, wrap: false, rackLit: true, chillOpen: false, fzOpen: false };
  WHBTNS.state = WHS;
  /* pedestal by the dock */
  const ped = new THREE.Group();
  ped.position.set(DOCK.x + DOCK.w / 2 + 0.85, 0, STORE.z0 + 1.15);
  scene.add(ped);
  box(0.55, 1.05, 0.28, M(0x374151), 0, 0.52, 0, ped);
  box(0.58, 0.04, 0.32, M(0xf5c400), 0, 1.07, 0, ped);
  const title = textPanel(0.52, 0.1, 'DOCK & YARD', { bg: '#0b1f5c', fg: '#f5c400', px: 0.6 }, 256);
  title.position.set(0, 1.16, 0.15); ped.add(title);
  const y = 1.10;
  const acts = [];

  /* dock leveller */
  const lev = box(DOCK.w - 0.2, 0.08, 1.6, M(0x6b7280), DOCK.x, 0.06, STORE.z0 + 0.7, scene);
  WHS.lev = lev;
  acts.push(['LEVEL', 0xf59e0b, () => {
    WHS.level = WHS.level ? 0 : 1;
    tween(0.6, q => { const k = WHS.level ? q : 1 - q; lev.position.y = 0.06 + k * 0.45; lev.rotation.x = -k * 0.18; });
    tone(200, 0.2, 'sawtooth', 0.05); say(WHS.level ? '🔼 Dock leveller UP' : '🔽 Dock leveller DOWN', 1800);
  }]);
  acts.push(['DOOR', 0x22c55e, () => {
    if (world.dock) { world.dock.target = world.dock.target ? 0 : 1; world.dock.t = 999; }
    say(world.dock && world.dock.target ? '🚪 Dock door opening' : '🚪 Dock door closing', 1800);
  }]);

  /* lorry restraint + light */
  const bar = box(0.08, 0.08, 1.4, M(0xf5c400), DOCK.x, 0.7, STORE.z0 - 0.55, scene);
  const rLed = box(0.12, 0.12, 0.08, B(0x7f1d1d), DOCK.x + DOCK.w / 2 + 0.35, 2.4, STORE.z0 + 0.1, scene);
  WHS.bar = bar; WHS.rLed = rLed; bar.rotation.z = 0.15;
  acts.push(['LOCK', 0xef4444, () => {
    WHS.restrain = !WHS.restrain;
    tween(0.35, q => { const k = WHS.restrain ? q : 1 - q; bar.rotation.z = 0.15 - k * 1.2; bar.position.y = 0.7 - k * 0.25; });
    rLed.material = B(WHS.restrain ? 0x4ade80 : 0xff2d2d);
    tone(WHS.restrain ? 500 : 300, 0.12, 'square', 0.06);
    say(WHS.restrain ? '🔒 Lorry restraint ON – light GREEN, wheels locked' : '🔓 Lorry restraint OFF – light RED', 2000);
  }]);

  /* compactor by the west warehouse wall */
  const comp = new THREE.Group(); comp.position.set(-18.6, 0, -40.2); scene.add(comp);
  box(1.4, 1.6, 1.1, M(0x4b5563), 0, 0.8, 0, comp);
  const ram = box(0.9, 0.7, 0.2, M(0x9ca3af), 0, 0.7, 0.35, comp);
  const cLed = box(0.1, 0.1, 0.04, B(0x14532d), 0.5, 1.5, 0.56, comp);
  acts.push(['CRUSH', 0x78716c, () => {
    if (WHS.compact) return say('♻️ Compactor is already running', 1400);
    WHS.compact = true; cLed.material = B(0xef4444);
    tone(80, 0.8, 'sawtooth', 0.07);
    tween(0.7, q => { ram.position.z = 0.35 - q * 0.55; }, () => tween(0.6, q => { ram.position.z = 0.35 - (1 - q) * 0.55; }, () => { WHS.compact = false; cLed.material = B(0x22c55e); say('♻️ Compactor cycle complete', 1600); }));
  }]);

  /* pallet wrapper */
  const wrap = new THREE.Group(); wrap.position.set(-11.2, 0, -38.6); scene.add(wrap);
  const turn = cyl(0.55, 0.55, 0.08, M(0x374151), 16, wrap); turn.position.y = 0.06;
  const pal = box(0.7, 0.85, 0.7, M(0xc45c26), 0, 0.55, 0, wrap);
  const arm = box(0.06, 1.6, 0.06, M(0x9ca3af), 0.62, 0.9, 0, wrap);
  const film = box(0.08, 0.35, 0.08, M(0x93c5fd), 0.62, 0.5, 0, wrap);
  film.material.transparent = true; film.material.opacity = 0.55;
  WHS.wrapG = wrap; WHS.wrapArm = arm; WHS.film = film;
  acts.push(['WRAP', 0x38bdf8, () => {
    if (WHS.wrap) return say('🌀 Wrapper already running', 1400);
    WHS.wrap = true; let t = 0;
    const iv = setInterval(() => {
      t += 0.08; wrap.rotation.y = t * 4; arm.position.y = 0.5 + Math.abs(Math.sin(t * 2)) * 0.9; film.position.y = arm.position.y - 0.3;
      if (t > 2.2) { clearInterval(iv); WHS.wrap = false; wrap.rotation.y = 0; arm.position.y = 0.9; film.position.y = 0.5; say('🌀 Pallet wrapped', 1600); }
    }, 40);
    tone(400, 0.15, 'sine', 0.05); say('🌀 Pallet wrapper spinning…', 1600);
  }]);

  /* rack lights – reuse high-bay lights if present */
  acts.push(['RACK LT', 0xf5c400, () => {
    WHS.rackLit = !WHS.rackLit;
    const lights = (typeof PANEL !== 'undefined' && PANEL.whLights) ? PANEL.whLights : [];
    for (const l of lights) l.visible = WHS.rackLit;
    if (WHS.rackExtra) for (const l of WHS.rackExtra) l.visible = WHS.rackLit;
    say(WHS.rackLit ? '💡 Warehouse rack lights ON' : '🌙 Warehouse rack lights OFF', 1800);
  }]);
  WHS.rackExtra = [];
  for (const [x, z] of [[-6, -36], [-10, -36], [-13, -33], [2, -36]]) {
    const l = new THREE.PointLight(0xfff3d0, LOW ? 0 : 0.4, 6);
    l.position.set(x, 4.6, z); scene.add(l); WHS.rackExtra.push(l);
    box(0.25, 0.06, 0.25, M(0x222222), x, 5.0, z, scene);
  }

  /* chiller door (warehouse chiller ~1.2, -36.6) */
  const chillDoor = box(0.08, 1.4, 0.9, M(0xc8e6ff), 0.7, 0.9, -36.6, scene);
  chillDoor.material.transparent = true; chillDoor.material.opacity = 0.55;
  WHS.chillDoor = chillDoor;
  acts.push(['CHILLER', 0x67e8f9, () => {
    WHS.chillOpen = !WHS.chillOpen;
    tween(0.4, q => { const k = WHS.chillOpen ? q : 1 - q; chillDoor.rotation.y = -k * 1.4; chillDoor.position.x = 0.7 + k * 0.35; });
    if (typeof WH76 !== 'undefined' && WHS.chillOpen) { WH76.chillerC = Math.min(8, (WH76.chillerC || 3) + 0.4); }
    say(WHS.chillOpen ? '❄️ Chiller door OPEN' : '❄️ Chiller door closed', 1800);
  }]);

  /* warehouse freezer door */
  const fzFrame = box(1.1, 2.0, 0.12, M(0x4b5563), -4.6, 1.05, -41.85, scene);
  const fzDoor = box(0.95, 1.8, 0.08, M(0x93c5fd), -4.6, 1.05, -41.78, scene);
  const fzH = textPanel(0.5, 0.14, 'FREEZER', { bg: '#0b1f5c', fg: '#7dd3fc', px: 0.7 }, 128);
  fzH.position.set(-4.6, 2.15, -41.7); scene.add(fzH);
  WHS.fzDoor = fzDoor;
  acts.push(['FREEZER', 0x38bdf8, () => {
    WHS.fzOpen = !WHS.fzOpen;
    tween(0.45, q => { const k = WHS.fzOpen ? q : 1 - q; fzDoor.rotation.y = k * 1.5; fzDoor.position.x = -4.6 - k * 0.45; });
    tone(WHS.fzOpen ? 300 : 220, 0.1, 'sine', 0.04);
    say(WHS.fzOpen ? '🧊 Warehouse freezer door OPEN – keep it short!' : '🧊 Warehouse freezer door closed', 2000);
  }]);

  /* place the 8 buttons on the pedestal, 2 columns */
  acts.forEach((a, i) => {
    const col = i % 2, row = (i / 2) | 0;
    const x = col ? 0.14 : -0.14, yy = 0.95 - row * 0.14;
    physBtn(x, yy, 0.16, a[1], a[0], a[2], ped, WHBTNS.hits, 0.07, 0.05);
  });
  addI({ pos: V(DOCK.x + DOCK.w / 2 + 0.85, 1.2, STORE.z0 + 1.15), r: 1.7, prio: 1.8, label: () => 'Dock & yard 3D controls 🚚', use: () => {
    ped.updateMatrixWorld(true);
    const n = new THREE.Vector3(); ped.getWorldDirection(n);
    if (n.lengthSq() < 0.01) n.set(0, 0, 1);
    const f = frameInspect(ped, n);
    if (f) inspect3D('wh', f.pos, f.look, f.fov);
  } });
  addI({ pos: V(-11.2, 1, -38.6), r: 1.5, label: () => 'Pallet wrapper 🌀', use: () => acts[4][2]() });
  addI({ pos: V(-18.6, 1, -40.2), r: 1.5, label: () => 'Cardboard / waste compactor ♻️', use: () => acts[3][2]() });
  addI({ pos: V(0.7, 1, -36.6), r: 1.3, label: () => WHS.chillOpen ? 'Close the warehouse chiller ❄️' : 'Open the warehouse chiller ❄️', use: () => acts[6][2]() });
  addI({ pos: V(-4.6, 1, -41.2), r: 1.4, label: () => WHS.fzOpen ? 'Close the warehouse freezer 🧊' : 'Open the warehouse freezer 🧊', use: () => acts[7][2]() });
})();

canvas.addEventListener('pointerdown', e => {
  if (!S.started || S.paused || S.modal) return;
  setNDC(e);
  if (CAMZ.on && !CAMZ.leaving) {
    if (hitWhBtns(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
    return;
  }
  if (S.mode === 'walk') {
    if (hitTillBtns(ray) || hitWhBtns(ray)) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  }
}, { capture: true });

Object.assign(window.__game, { hideInspectHUD, WHBTNS, TILLBTNS, VERSION, hitWhBtns });

/* ===== v7.7.2 — tight object-only framing, face-normal camera, 92% width ===== */
CAMZ.aUp = V(0, 1, 0); CAMZ.bUp = V(0, 1, 0);
frameInspect = function (roots, normal, upHint) {
  const list = Array.isArray(roots) ? roots.filter(Boolean) : [roots];
  const n = (normal && normal.lengthSq() > 0.01) ? normal.clone().normalize() : new THREE.Vector3(0, 0, 1);
  let up = new THREE.Vector3();
  if (upHint && upHint.lengthSq() > 0.01) up.copy(upHint);
  else up.set(0, 1, 0);
  if (Math.abs(up.dot(n)) > 0.7 && !(upHint && upHint.lengthSq() > 0.01)) up.set(0, 0, -1);
  up.addScaledVector(n, -up.dot(n));
  if (up.lengthSq() < 1e-6) up.set(0, 0, -1).addScaledVector(n, -n.z);
  up.normalize();
  const right = new THREE.Vector3().crossVectors(up, n);
  if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
  right.normalize();
  up.crossVectors(n, right).normalize();

  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity, minF = Infinity, maxF = -Infinity;
  const tmp = new THREE.Vector3();
  const lb = new THREE.Box3();
  function addMesh(o) {
    if (!o || !o.isMesh || !o.geometry) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    lb.copy(o.geometry.boundingBox);
    const min = lb.min, max = lb.max;
    o.updateMatrixWorld(true);
    const mw = o.matrixWorld;
    for (let i = 0; i < 8; i++) {
      tmp.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(mw);
      const r = tmp.dot(right), u = tmp.dot(up), f = tmp.dot(n);
      if (r < minR) minR = r; if (r > maxR) maxR = r;
      if (u < minU) minU = u; if (u > maxU) maxU = u;
      if (f < minF) minF = f; if (f > maxF) maxF = f;
    }
  }
  for (const o of list) {
    if (o.isMesh) addMesh(o);
    else o.traverse(c => { if (c.isMesh) addMesh(c); });
  }
  if (!isFinite(minR)) return null;
  const W = Math.max(0.02, maxR - minR), H = Math.max(0.02, maxU - minU);
  const look = new THREE.Vector3()
    .addScaledVector(right, (minR + maxR) / 2)
    .addScaledVector(up, (minU + maxU) / 2)
    .addScaledVector(n, maxF);
  const fov = 40;
  const vFov = fov * Math.PI / 180;
  const canvW = (typeof canvas !== 'undefined' && canvas.clientWidth) || window.innerWidth || 390;
  const canvH = (typeof canvas !== 'undefined' && canvas.clientHeight) || window.innerHeight || 844;
  const aspect = Math.max(0.2, (camera.aspect || (canvW / Math.max(1, canvH))));
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
  const fillW = 0.92;
  let dist = W / (2 * fillW * Math.tan(hFov / 2));
  const reservedBot = 72, reservedTop = 8;
  const safeH = Math.max(200, canvH - reservedBot - reservedTop);
  const visH = 2 * dist * Math.tan(vFov / 2) * (safeH / canvH);
  if (H * 1.04 > visH) dist = (H * 1.04 * canvH) / (2 * safeH * Math.tan(vFov / 2));
  dist = Math.max(dist, 0.12);
  const pos = look.clone().addScaledVector(n, dist);
  return { pos, look, fov, dist, W, H, up: up.clone() };
}
inspect3D = function (kind, pos, look, fov, up) {
  try { if (typeof closeZoom === 'function') closeZoom(); } catch {}
  CAMZ.kind = kind; CAMZ.on = true; CAMZ.leaving = false; CAMZ.t = 0; CAMZ.dur = 0.48;
  CAMZ.aP.copy(camera.position);
  if (S.mode === 'walk') {
    CAMZ.walk = { mode: 'walk', x: player.pos.x, z: player.pos.z, yaw: player.yaw, pitch: player.pitch };
    CAMZ.aT.set(camera.position.x - Math.sin(player.yaw) * Math.cos(player.pitch) * 2,
                camera.position.y + Math.sin(player.pitch) * 2,
                camera.position.z - Math.cos(player.yaw) * Math.cos(player.pitch) * 2);
  } else {
    CAMZ.walk = { mode: S.mode, view };
    CAMZ.aT.copy(camTarget);
  }
  CAMZ.aF = camera.fov || 60;
  if (!CAMZ.aUp) CAMZ.aUp = V(0, 1, 0);
  if (!CAMZ.bUp) CAMZ.bUp = V(0, 1, 0);
  CAMZ.aUp.copy(camera.up);
  if (up && up.lengthSq() > 0.01) CAMZ.bUp.copy(up).normalize();
  else CAMZ.bUp.set(0, 1, 0);
  CAMZ.bP.copy(pos); CAMZ.bT.copy(look); CAMZ.bF = fov || 40;
  view = kind;
  hideInspectHUD(true);
};
inspectLane = function () {
  if (!world.tillScreen) return;
  world.tillScreen.updateMatrixWorld(true);
  const n = new THREE.Vector3(); world.tillScreen.getWorldDirection(n);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(world.tillScreen.matrixWorld).normalize();
  const f = frameInspect(world.tillScreen, n, up);
  if (!f) return;
  inspect3D('lane', f.pos, f.look, f.fov, f.up);
  CAMZ.last = f; CAMZ.mesh = world.tillScreen;
};
inspectKb = function () {
  if (!KB.group || !KB.base) return;
  KB.group.updateMatrixWorld(true);
  KB.base.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 1, 0).transformDirection(KB.group.matrixWorld).normalize();
  const up = new THREE.Vector3(0, 0, -1).transformDirection(KB.group.matrixWorld).normalize();
  const f = frameInspect(KB.base, n, up);
  if (!f) return;
  inspect3D('kb', f.pos, f.look, f.fov, f.up);
  CAMZ.last = f; CAMZ.mesh = KB.base;
};
inspectPanel = function () {
  if (!PANEL.group) return;
  PANEL.group.updateMatrixWorld(true);
  const n = new THREE.Vector3(); PANEL.group.getWorldDirection(n);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(PANEL.group.matrixWorld).normalize();
  const f = frameInspect(PANEL.group, n, up);
  if (!f) return;
  inspect3D('panel', f.pos, f.look, f.fov, f.up);
  CAMZ.last = f;
};
inspectSco = function (st) {
  bindScoScreens();
  const scr = st && st.screen;
  if (!scr) { inspectLane(); return; }
  scr.updateMatrixWorld(true);
  const n = new THREE.Vector3(); scr.getWorldDirection(n);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(scr.matrixWorld).normalize();
  const f = frameInspect(scr, n, up);
  if (!f) return;
  CAMZ.sco = st;
  inspect3D('sco', f.pos, f.look, f.fov, f.up);
  CAMZ.last = f;
};
updateCamZoom = function (dt) {
  if (!CAMZ.on && !CAMZ.leaving) return false;
  CAMZ.t = Math.min(CAMZ.dur, CAMZ.t + dt);
  const q = CAMZ.dur ? CAMZ.t / CAMZ.dur : 1;
  const e = q * q * (3 - 2 * q);
  if (CAMZ.leaving) {
    camera.position.lerpVectors(CAMZ.bP, CAMZ.aP, e);
    camTarget.lerpVectors(CAMZ.bT, CAMZ.aT, e);
    camera.fov = CAMZ.bF + (CAMZ.aF - CAMZ.bF) * e;
    if (CAMZ.aUp && CAMZ.bUp) camera.up.lerpVectors(CAMZ.bUp, CAMZ.aUp, e).normalize();
  } else {
    camera.position.lerpVectors(CAMZ.aP, CAMZ.bP, e);
    camTarget.lerpVectors(CAMZ.aT, CAMZ.bT, e);
    camera.fov = CAMZ.aF + (CAMZ.bF - CAMZ.aF) * e;
    if (CAMZ.aUp && CAMZ.bUp) camera.up.lerpVectors(CAMZ.aUp, CAMZ.bUp, e).normalize();
  }
  camera.lookAt(camTarget);
  camera.updateProjectionMatrix();
  if (q >= 1) {
    if (CAMZ.leaving) {
      CAMZ.on = false; CAMZ.leaving = false;
      camera.up.set(0, 1, 0);
      hideInspectHUD(false);
      const w = CAMZ.walk;
      if (w && w.mode === 'walk') {
        S.mode = 'walk'; view = 'pov';
        player.pos.x = w.x; player.pos.z = w.z; player.yaw = w.yaw; player.pitch = w.pitch;
      } else {
        view = (w && w.view) || 'pov';
        layout();
      }
    } else if (CAMZ.bUp) {
      camera.up.copy(CAMZ.bUp);
      camera.lookAt(camTarget);
    }
  }
  return true;
};
window.measureFill = function (obj) {
  if (!obj || !camera) return null;
  obj.updateMatrixWorld(true);
  if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
  const lb = obj.geometry.boundingBox, tmp = new THREE.Vector3(), ndc = new THREE.Vector3();
  let minX = 1, maxX = -1, minY = 1, maxY = -1;
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();
  const mvp = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  for (let i = 0; i < 8; i++) {
    tmp.set(i & 1 ? lb.max.x : lb.min.x, i & 2 ? lb.max.y : lb.min.y, i & 4 ? lb.max.z : lb.min.z).applyMatrix4(obj.matrixWorld);
    ndc.copy(tmp).applyMatrix4(mvp);
    if (ndc.z < -1 || ndc.z > 1) continue;
    if (ndc.x < minX) minX = ndc.x; if (ndc.x > maxX) maxX = ndc.x;
    if (ndc.y < minY) minY = ndc.y; if (ndc.y > maxY) maxY = ndc.y;
  }
  return { w: (maxX - minX) / 2, h: (maxY - minY) / 2, minX, maxX, minY, maxY };
}
Object.assign(window.__game, { inspectLane, inspectKb, inspectPanel, inspectSco, frameInspect, updateCamZoom, measureFill: window.measureFill, VERSION, CAMZ });

/* ===== v7.7.2b — bind inspect fns on __game, don't fight layout, hide shift chip ===== */
(function () {
  const _layout = layout;
  layout = function () {
    if (CAMZ && CAMZ.on && !CAMZ.leaving) {
      camera.aspect = innerWidth / Math.max(1, innerHeight);
      renderer.setSize(innerWidth, innerHeight, false);
      camera.updateProjectionMatrix();
      return;
    }
    _layout();
  };
  const _inspect3D = inspect3D;
  inspect3D = function (kind, pos, look, fov, up) {
    _inspect3D(kind, pos, look, fov, up);
    /* do not leave view='kb' — layout() would snap to the old angled keypad camera */
    if (view === 'kb' || view === 'lane' || view === 'panel' || view === 'sco' || view === 'btns' || view === 'wh') {
      view = (CAMZ.walk && CAMZ.walk.view) || (S.mode === 'walk' ? 'pov' : 'pov');
    }
    if (CAMZ.bUp) camera.up.copy(CAMZ.bUp);
  };
  const _hide = hideInspectHUD;
  hideInspectHUD = function (on) {
    _hide(on);
    try { if (typeof SHIFT !== 'undefined' && SHIFT.chip) SHIFT.chip.style.display = on ? 'none' : ''; } catch {}
    const ck = document.getElementById('clock'); if (ck) ck.style.display = on ? 'none' : '';
  };
  Object.assign(window.__game, {
    inspectLane, inspectKb, inspectPanel, inspectSco, inspect3D, frameInspect,
    updateCamZoom, zoomOut3D, hideInspectHUD, measureFill: window.measureFill, VERSION, CAMZ
  });
})();

/* ===== v7.8 — Aldi sales-floor restyle, fireworks night, town, second store ===== */
const NAVY = 0x00005f, ORANGE = 0xf39200, YELLOW = 0xffd400, ALDI_RED = 0xc8102e, LTBLUE = 0x2ab4ea;
const CHARC = 0x3a3e44;

/* ---- restyle main sales floor to match a UK Aldi look ---- */
(function restyleAldiLook() {
  /* glossy light-grey terrazzo floor overlay */
  const terr = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d4d7db'; g.fillRect(0, 0, w, h);
    const cols = ['#c9ccd1', '#dfe2e6', '#bcbfc4', '#e8eaed', '#b7babf'];
    for (let i = 0; i < 1800; i++) { g.fillStyle = cols[i % cols.length]; g.fillRect((Math.random() * w) | 0, (Math.random() * h) | 0, 1 + (Math.random() * 2) | 0, 1 + (Math.random() * 2) | 0); }
    g.strokeStyle = 'rgba(180,184,190,.35)'; g.lineWidth = 2; for (let i = 0; i < 8; i++) { g.beginPath(); g.moveTo(Math.random() * w, 0); g.lineTo(Math.random() * w, h); g.stroke(); }
  });
  terr.wrapS = terr.wrapT = THREE.RepeatWrapping; terr.repeat.set(28, 18);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(76, 47), new THREE.MeshPhongMaterial({ map: terr, shininess: 70, specular: 0x888888, color: 0xe8eaed }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(0, 0.012, -18.5); fl.receiveShadow = !LOW; scene.add(fl);

  /* charcoal gondola frames already in the scene */
  const oldFrame = 0x7a8087;
  scene.traverse(o => {
    if (!o.isMesh || !o.material || o.material.map) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m.color) continue;
      const hex = m.color.getHex();
      if (hex === oldFrame || hex === 0x7a8087) m.color.setHex(CHARC);
      /* packing desks / light till bodies → dark grey */
      if (hex === 0xb9bfc6 || hex === 0xb0b6bc || hex === 0x9aa1a8) m.color.setHex(0x2a2e33);
    }
  });

  /* cardboard trays on the main gondolas (products sit in trays, not loose) */
  const trayGeo = new THREE.BoxGeometry(0.62, 0.07, 0.28);
  const trayCols = [0xc45c26, 0xa85a2b, 0xd06a2a, 0x8b4a22, 0xe07a30];
  const trayMats = trayCols.map(c => new THREE.MeshLambertMaterial({ color: c }));
  const trayI = trayMats.map(m => new THREE.InstancedMesh(trayGeo, m, LOW ? 80 : 260));
  const dummy = new THREE.Object3D();
  const counts = [0, 0, 0, 0, 0];
  const aislesX = [-8, -4, 0, 4, 8];
  const levels = LOW ? [0.14, 0.74, 1.34] : [0.12, 0.50, 0.88, 1.26, 1.64];
  for (const x of aislesX) for (const side of [-1, 1]) for (const y of levels) {
    for (let z = -25.4; z < -8.4; z += LOW ? 1.35 : 0.95) {
      const k = Math.abs((x * 3 + z * 5 + y * 7) | 0) % 5;
      if (counts[k] >= trayI[k].count) continue;
      dummy.position.set(x + side * 0.42, y + 0.04, z);
      dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      trayI[k].setMatrixAt(counts[k]++, dummy.matrix);
    }
  }
  for (let i = 0; i < 5; i++) { trayI[i].count = counts[i]; trayI[i].instanceMatrix.needsUpdate = true; if (counts[i]) scene.add(trayI[i]); }

  /* yellow shelf-edge strips already exist; add a brighter front lip on each gondola run */
  const lipGeo = new THREE.BoxGeometry(0.04, 0.03, 17.6);
  const lipM = new THREE.MeshBasicMaterial({ color: YELLOW });
  const lip = new THREE.InstancedMesh(lipGeo, lipM, aislesX.length * 2 * levels.length);
  let li = 0;
  for (const x of aislesX) for (const side of [-1, 1]) for (const y of levels) {
    dummy.position.set(x + side * 0.54, y - 0.02, -17);
    dummy.updateMatrix(); lip.setMatrixAt(li++, dummy.matrix);
  }
  lip.count = li; scene.add(lip);

  /* charcoal header fascia around the shop perimeter */
  const fasH = 0.7, fasY = CEIL - 0.45;
  const fasM = new THREE.MeshLambertMaterial({ color: 0x2b2e33 });
  const navyM = new THREE.MeshLambertMaterial({ color: NAVY });
  function fascia(w, d, x, z) {
    box(w, fasH, d, fasM, x, fasY, z, scene);
    box(w, 0.08, d, navyM, x, fasY - fasH / 2 + 0.02, z, scene);
    box(w, 0.05, d, new THREE.MeshBasicMaterial({ color: ORANGE }), x, fasY - fasH / 2 + 0.08, z, scene);
  }
  fascia(76, 0.12, 0, STORE.z1 - 0.15);
  fascia(76, 0.12, 0, SHOP_Z0 + 0.12);
  fascia(0.12, 28, STORE.x0 + 0.2, -18);
  fascia(0.12, 28, STORE.x1 - 0.2, -18);

  /* white ceiling grid bars + long LED strips + CCTV domes */
  const barGeo = new THREE.BoxGeometry(76, 0.04, 0.06);
  const barM = new THREE.MeshBasicMaterial({ color: 0xf4f5f7 });
  const bars = new THREE.InstancedMesh(barGeo, barM, 14);
  for (let i = 0; i < 14; i++) { dummy.position.set(0, CEIL - 0.06, -4 - i * 2.4); dummy.updateMatrix(); bars.setMatrixAt(i, dummy.matrix); }
  scene.add(bars);
  const bar2Geo = new THREE.BoxGeometry(0.06, 0.04, 36);
  const bars2 = new THREE.InstancedMesh(bar2Geo, barM, 16);
  for (let i = 0; i < 16; i++) { dummy.position.set(-36 + i * 4.8, CEIL - 0.06, -18); dummy.updateMatrix(); bars2.setMatrixAt(i, dummy.matrix); }
  scene.add(bars2);
  const ledGeo = new THREE.BoxGeometry(6.2, 0.05, 0.18);
  const ledM = new THREE.MeshBasicMaterial({ color: 0xfffff2 });
  const leds = new THREE.InstancedMesh(ledGeo, ledM, LOW ? 10 : 22);
  let le = 0;
  for (let z = -8; z > -30; z -= 4.2) for (const x of [-18, -6, 6, 18]) {
    if (le >= leds.count) break;
    dummy.position.set(x, CEIL - 0.12, z); dummy.updateMatrix(); leds.setMatrixAt(le++, dummy.matrix);
  }
  leds.count = le; scene.add(leds);
  const domeG = new THREE.SphereGeometry(0.09, 8, 6);
  const domeM = new THREE.MeshPhongMaterial({ color: 0x222222, shininess: 80 });
  const domes = new THREE.InstancedMesh(domeG, domeM, 8);
  [[-12, -10], [12, -10], [-12, -22], [12, -22], [0, -8], [0, -24], [-20, -16], [20, -16]].forEach((p, i) => {
    dummy.position.set(p[0], CEIL - 0.14, p[1]); dummy.updateMatrix(); domes.setMatrixAt(i, dummy.matrix);
  });
  scene.add(domes);

  /* black hanging category boards + blue/orange promo banners */
  function hangBoard(txt, x, z, w, col, sub) {
    const p = textPanel(w || 2.6, 0.55, txt, { bg: '#111111', fg: '#ffffff', sub: sub || '', subFg: '#ffd400', px: 0.6 }, 512);
    p.position.set(x, 3.15, z); scene.add(p);
    return p;
  }
  hangBoard('FRUIT & VEGETABLES', -11.2, -10, 3.0);
  hangBoard('EVERYDAY ESSENTIALS', 0, -14, 3.2);
  hangBoard('CHILLED', 11.4, -12, 2.2);
  hangBoard('FROZEN', 11.4, -20, 2.0);
  const sb = textPanel(3.4, 0.7, 'SPECIALBUYS', { bg: '#00005f', fg: '#ffffff', sub: 'New this week', subFg: '#ffd400', px: 0.55 }, 512);
  sb.position.set(8, 3.25, -14); scene.add(sb);
  function promo(txt, sub, col, x, z, rot) {
    const p = textPanel(3.6, 1.15, txt, { bg: col, fg: '#ffffff', sub, subFg: '#fff8dc', px: 0.5 }, 512);
    p.position.set(x, 3.05, z); if (rot) p.rotation.y = rot; scene.add(p);
  }
  promo('SUPER LOW PRICES', 'This week’s deals', '#00005f', -4, -7.2, 0);
  promo('FRESH BAKERY', 'Baked in store today', '#f39200', -11, -18, 0);
  promo('PRICE MATCH', 'Big brands, low prices', '#00005f', 4, -21, Math.PI / 2);

  /* chest freezers down the middle aisle */
  const fzM = new THREE.MeshLambertMaterial({ color: 0xcfd5da });
  const lidM = new THREE.MeshPhongMaterial({ color: 0x9ad0ea, transparent: true, opacity: 0.45, shininess: 90 });
  for (let i = 0; i < (LOW ? 3 : 5); i++) {
    const z = -11 - i * 2.3, x = 2.0;
    box(1.35, 0.72, 2.1, fzM, x, 0.36, z, scene);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.04, 1.95), lidM); lid.position.set(x, 0.74, z); scene.add(lid);
    box(1.37, 0.04, 2.12, M(CHARC), x, 0.08, z, scene);
  }
  hangBoard('CHEST FREEZERS', 2.0, -10.2, 2.4);

  /* glass-door chiller run along the right wall if space */
  if (!LOW) {
    for (let i = 0; i < 4; i++) {
      const z = -10 - i * 2.4;
      box(0.7, 1.9, 2.2, M(0x2a2e33), STORE.x1 - 1.0, 0.95, z, scene);
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(2.05, 1.55), new THREE.MeshPhongMaterial({ color: 0x87c5e0, transparent: true, opacity: 0.28, shininess: 120 }));
      gl.position.set(STORE.x1 - 0.64, 1.05, z); gl.rotation.y = -Math.PI / 2; scene.add(gl);
    }
  }

  /* navy staff uniforms (existing colleagues) */
  if (typeof staff !== 'undefined') for (const s of staff) {
    if (!s.mesh) continue;
    s.mesh.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.color) return;
      const h = o.material.color.getHex();
      if (h === 0x1f3f9a || h === 0x283593 || h === 0x0b1f5c) o.material.color.setHex(NAVY);
    });
  }
  if (typeof cashierMesh !== 'undefined' && cashierMesh.userData.body) {
    cashierMesh.userData.body.traverse(o => {
      if (o.isMesh && o.material && o.material.color) {
        const h = o.material.color.getHex();
        if (h === 0x0b1f5c || h === 0x1f3f9a || h === 0x283593) o.material.color.setHex(NAVY);
      }
    });
  }
})();

/* ---- fireworks night ---- */
const FW = { on: false, rockets: [], sparks: [], t: 0, next: 1, fire: null };
function fwBang(v) {
  const a = 0.04 + 0.08 * (settings.vol ?? 0.8) * (v || 1);
  if (!settings.sound) return;
  tone(80 + Math.random() * 40, 0.18, 'sawtooth', a);
  noise(0.28, a * 0.9);
  setTimeout(() => tone(180 + Math.random() * 80, 0.08, 'square', a * 0.5), 80);
}
function spawnRocket() {
  const x = -8 + Math.random() * 28, z = 16 + Math.random() * 22;
  const col = pick([ORANGE, YELLOW, ALDI_RED, LTBLUE, 0xffffff, 0x7c3aed, 0x22c55e]);
  const m = box(0.06, 0.22, 0.06, B(col), x, 0.2, z, scene);
  const trail = [];
  FW.rockets.push({ m, x, z, y: 0.2, vy: 11 + Math.random() * 6, col, age: 0, life: 0.9 + Math.random() * 0.5, trail });
  tone(520, 0.08, 'sine', 0.03);
}
function burst(x, y, z, col) {
  const n = LOW ? 18 : 42;
  for (let i = 0; i < n; i++) {
    const sp = box(0.07, 0.07, 0.07, B(col), x, y, z, scene);
    const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI;
    const s = 4 + Math.random() * 7;
    FW.sparks.push({ m: sp, vx: Math.cos(a) * Math.sin(b) * s, vy: Math.cos(b) * s, vz: Math.sin(a) * Math.sin(b) * s, life: 0.7 + Math.random() * 0.5 });
  }
  fwBang(1);
}
function setFireworks(on) {
  FW.on = !!on;
  say(FW.on ? '🎆 Fireworks night! Rockets over the car park – there’s a bonfire too' : '🎆 Fireworks have finished', 2600);
  if (FW.fire && FW.fire.light) FW.fire.light.visible = FW.on;
  if (FW.on && !FW._built) buildBonfire();
}
function buildBonfire() {
  FW._built = true;
  const gx = -22, gz = 18;
  const g = new THREE.Group(); g.position.set(gx, 0, gz); scene.add(g);
  const wood = M(0x5c3a1e);
  for (let i = 0; i < 7; i++) { const l = box(0.7, 0.1, 0.12, wood, 0, 0.12, 0, g); l.rotation.y = i * 0.9; l.rotation.z = 0.25; l.position.y = 0.16; }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.1, 7), B(0xff6a00, { transparent: true, opacity: 0.85 }));
  flame.position.y = 0.85; g.add(flame);
  const flame2 = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 6), B(0xffd400, { transparent: true, opacity: 0.9 }));
  flame2.position.y = 1.05; g.add(flame2);
  const light = new THREE.PointLight(0xff7a18, LOW ? 0.4 : 1.1, 14); light.position.set(0, 1.4, 0); g.add(light);
  FW.fire = { g, flame, flame2, light, t: 0 };
  /* people with sparklers */
  const nP = LOW ? 2 : 5;
  FW.people = [];
  for (let i = 0; i < nP; i++) {
    const p = buildPerson();
    p.position.set(gx + 1.6 + (i % 3) * 0.9, 0, gz + 1.3 + Math.floor(i / 3) * 1.1);
    p.rotation.y = Math.PI + 0.3; scene.add(p);
    const stick = box(0.02, 0.35, 0.02, M(0xdddddd), 0.22, 1.25, 0.12, p);
    FW.people.push({ p, stick, spark: 0 });
  }
  const sign = textPanel(2.4, 0.4, 'FIREWORKS NIGHT', { bg: '#00005f', fg: '#ffd400', px: 0.65 }, 256);
  sign.position.set(gx, 2.2, gz + 2.6); scene.add(sign);
  addI({ pos: V(gx, 1, gz + 1.6), r: 2.4, label: () => 'Warm up by the bonfire 🔥', use: () => { say('🔥 The bonfire is toasting your hands. Nice night for fireworks!'); tone(180, 0.2, 'sine', 0.03); } });
}
function updateFireworks(dt) {
  const night = (typeof dnState === 'function' && dnState(X.timeMode === 'auto' ? X.tod : { day: 13, sunset: 17.9, night: 22.5 }[X.timeMode] || X.tod).n > 0.55);
  if (night && !FW.on && !FW._autoOff) { setFireworks(true); FW._autoOn = true; }
  if (!night && FW._autoOn && FW.on) { setFireworks(false); FW._autoOn = false; }
  if (FW.fire) {
    FW.fire.t += dt;
    const k = 0.85 + Math.sin(FW.fire.t * 9) * 0.12;
    FW.fire.flame.scale.y = k; FW.fire.flame2.scale.y = 1.1 - k * 0.2;
    if (FW.fire.light) FW.fire.light.intensity = (LOW ? 0.35 : 1.0) * (0.85 + Math.sin(FW.fire.t * 11) * 0.2);
    if (FW.people) for (const pe of FW.people) {
      pe.spark += dt;
      if (FW.on && Math.random() < 0.4) {
        const wp = new THREE.Vector3(); pe.stick.getWorldPosition(wp);
        const s = box(0.03, 0.03, 0.03, B(pick([0xffd400, 0xffffff, 0xf39200])), wp.x, wp.y + 0.2, wp.z, scene);
        FW.sparks.push({ m: s, vx: (Math.random() - 0.5) * 1.2, vy: 1 + Math.random(), vz: (Math.random() - 0.5) * 1.2, life: 0.25 });
      }
    }
  }
  if (!FW.on && !FW.rockets.length && !FW.sparks.length) return;
  if (FW.on) {
    FW.next -= dt;
    if (FW.next <= 0) { spawnRocket(); FW.next = LOW ? 2.8 + Math.random() * 2 : 0.9 + Math.random() * 1.6; }
  }
  for (let i = FW.rockets.length - 1; i >= 0; i--) {
    const r = FW.rockets[i]; r.age += dt; r.vy -= 4 * dt; r.y += r.vy * dt; r.m.position.y = r.y;
    if (r.age > r.life || r.vy < 1) { scene.remove(r.m); burst(r.m.position.x, r.y, r.m.position.z, r.col); FW.rockets.splice(i, 1); }
  }
  for (let i = FW.sparks.length - 1; i >= 0; i--) {
    const s = FW.sparks[i]; s.life -= dt; s.vy -= 9 * dt; s.m.position.x += s.vx * dt; s.m.position.y += s.vy * dt; s.m.position.z += s.vz * dt;
    if (s.m.material && s.m.material.opacity != null) s.m.material.opacity = Math.max(0, s.life);
    if (s.life <= 0) { scene.remove(s.m); FW.sparks.splice(i, 1); }
  }
}

/* ---- town + second Aldi ---- */
const TOWN = { x0: 72, x1: 198, z0: 40, z1: 96, aldi: { x: 158, z: 58 }, sit: null, cars: [] };
(function buildTown() {
  const T = TOWN;
  /* main road east from the existing bus road, plus a south loop and a high street */
  const roadM = new THREE.MeshLambertMaterial({ color: 0x4a4e55 });
  const paveM = new THREE.MeshLambertMaterial({ color: 0xb9b6ae });
  function road(w, d, x, z, rot) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadM); r.rotation.x = -Math.PI / 2; r.position.set(x, 0.02, z); if (rot) r.rotation.z = rot; scene.add(r);
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.5), paveM); p1.rotation.x = -Math.PI / 2; p1.position.set(x, 0.025, z + d / 2 + 0.75); scene.add(p1);
    const p2 = p1.clone(); p2.position.z = z - d / 2 - 0.75; scene.add(p2);
  }
  road(140, 7.2, 130, 76, 0);           /* high street / bus road east */
  road(7.2, 50, 120, 58, 0);            /* south spur to the town Aldi */
  road(50, 7.2, 150, 46, 0);            /* front of town Aldi */
  /* dashed lines */
  const dashG = new THREE.BoxGeometry(2.2, 0.02, 0.12);
  const dashM = new THREE.MeshBasicMaterial({ color: 0xf5f0d0 });
  const dashes = new THREE.InstancedMesh(dashG, dashM, 40);
  const dum = new THREE.Object3D();
  let di = 0;
  for (let x = 80; x < 190 && di < 40; x += 5.5) { dum.position.set(x, 0.04, 76); dum.updateMatrix(); dashes.setMatrixAt(di++, dum.matrix); }
  dashes.count = di; scene.add(dashes);
  /* zebra crossings */
  function zebra(x, z, alongX) {
    for (let i = 0; i < 6; i++) {
      const zx = alongX ? x : x - 1.5 + i * 0.55, zz = alongX ? z - 1.5 + i * 0.55 : z;
      box(alongX ? 3.2 : 0.35, 0.03, alongX ? 0.35 : 3.2, M(0xf5f0d0), zx, 0.04, zz, scene);
    }
  }
  zebra(120, 76, true); zebra(158, 46, false);
  /* traffic lights */
  function tlight(x, z, ry) {
    const g = new THREE.Group(); box(0.12, 3.2, 0.12, M(0x333333), 0, 1.6, 0, g);
    const head = box(0.2, 0.7, 0.18, M(0x222222), 0, 3.2, 0.1, g);
    box(0.12, 0.12, 0.04, B(0x22c55e), 0, 3.0, 0.2, g);
    box(0.12, 0.12, 0.04, B(0xf59e0b), 0, 3.2, 0.2, g);
    box(0.12, 0.12, 0.04, B(0xef4444), 0, 3.4, 0.2, g);
    g.position.set(x, 0, z); g.rotation.y = ry || 0; scene.add(g); addCol(x, z, 0.3, 0.3);
  }
  tlight(117, 80, 0); tlight(123, 72, Math.PI);
  /* street lamps – instanced */
  const poleG = new THREE.CylinderGeometry(0.07, 0.09, 5.2, 6);
  const poleM = M(0x3a3a3a);
  const lampN = LOW ? 8 : 16;
  const poles = new THREE.InstancedMesh(poleG, poleM, lampN);
  const spots = [];
  for (let i = 0; i < lampN; i++) {
    const x = 85 + i * 7.2, z = i % 2 ? 81.2 : 70.8;
    dum.position.set(x, 2.6, z); dum.updateMatrix(); poles.setMatrixAt(i, dum.matrix);
    spots.push([x, z]);
    if (!LOW) { const l = new THREE.PointLight(0xffe7b0, 0.35, 12); l.position.set(x, 5.1, z); scene.add(l); }
    box(0.4, 0.08, 0.4, M(0x222222), x, 5.2, z, scene);
  }
  scene.add(poles);

  /* houses with gardens – instanced bodies + unique roofs */
  const wallG = new THREE.BoxGeometry(6.2, 4.2, 6.2);
  const wallCols = [0xe8e0d4, 0xf3efe6, 0xd9cbb8, 0xeee6da, 0xcfc6b8];
  const roofM = new THREE.MeshLambertMaterial({ color: 0x6b2b2b });
  const roofG = new THREE.BoxGeometry(6.8, 0.35, 6.8);
  const lots = [];
  for (let i = 0; i < (LOW ? 6 : 10); i++) lots.push([85 + i * 9.2, 88, Math.PI]); /* north of high street */
  for (let i = 0; i < (LOW ? 5 : 8); i++) lots.push([90 + i * 9.2, 64, 0]);       /* south side, west of spur */
  const houseI = wallCols.map(c => new THREE.InstancedMesh(wallG, new THREE.MeshLambertMaterial({ color: c }), lots.length));
  const roofs = new THREE.InstancedMesh(roofG, roofM, lots.length);
  const hcnt = [0, 0, 0, 0, 0];
  lots.forEach((lot, i) => {
    const [x, z, ry] = lot;
    const k = i % 5;
    dum.position.set(x, 2.1, z); dum.rotation.set(0, ry, 0); dum.updateMatrix();
    houseI[k].setMatrixAt(hcnt[k]++, dum.matrix);
    dum.position.y = 4.4; dum.updateMatrix(); roofs.setMatrixAt(i, dum.matrix);
    /* garden */
    const gd = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 4.2), new THREE.MeshLambertMaterial({ color: 0x4f8a46 }));
    gd.rotation.x = -Math.PI / 2; gd.position.set(x, 0.03, z + (ry ? 5.4 : -5.4)); scene.add(gd);
    addCol(x, z, 6.4, 6.4);
  });
  houseI.forEach((im, i) => { im.count = hcnt[i]; if (im.count) scene.add(im); });
  scene.add(roofs);
  /* doors / windows (a few, not every house in LOW) */
  lots.forEach((lot, i) => {
    if (LOW && i % 2) return;
    const [x, z, ry] = lot;
    const dir = ry ? 1 : -1;
    box(1.0, 2.0, 0.08, M(0x4a2c12), x, 1.0, z + dir * 3.12, scene);
    box(1.1, 1.0, 0.05, M(0x89c4e8), x - 1.6, 2.3, z + dir * 3.14, scene);
    box(1.1, 1.0, 0.05, M(0x89c4e8), x + 1.6, 2.3, z + dir * 3.14, scene);
  });

  /* corner shops – made-up names */
  const shops = [
    ['PENNYWELL NEWS', 0x1d4e3a, 112, 82.6],
    ['OAK & ACORN BAKERY', 0x7a3b12, 128, 82.6],
    ['NOOK PHARMACY', 0x0b4f6c, 112, 69.4],
    ['BRAMBLE CONVENIENCE', 0x5a1a3a, 136, 69.4]
  ];
  for (const [nm, col, x, z] of shops) {
    box(7.2, 3.6, 5.2, M(0xe6e2da), x, 1.8, z, scene);
    box(7.4, 0.8, 5.4, M(col), x, 3.8, z, scene);
    const sg = textPanel(4.6, 0.55, nm, { bg: '#' + col.toString(16).padStart(6, '0'), fg: '#fff', px: 0.55 }, 256);
    sg.position.set(x, 3.8, z + (z > 76 ? -2.7 : 2.7)); if (z < 76) sg.rotation.y = Math.PI; scene.add(sg);
    box(3.2, 1.8, 0.08, M(0x88c4e0), x, 1.4, z + (z > 76 ? -2.62 : 2.62), scene);
    addCol(x, z, 7.4, 5.4);
    addI({ pos: V(x, 1, z + (z > 76 ? -3.4 : 3.4)), r: 2, label: () => nm, use: () => say(`🏪 ${nm} – closed now, but the windows are lit.`) });
  }

  /* park */
  const pkx = 96, pkz = 52;
  const park = new THREE.Mesh(new THREE.CircleGeometry(11, 16), new THREE.MeshLambertMaterial({ color: 0x4c8a4a }));
  park.rotation.x = -Math.PI / 2; park.position.set(pkx, 0.03, pkz); scene.add(park);
  const trunkG = new THREE.CylinderGeometry(0.18, 0.24, 2.2, 6);
  const leafG = new THREE.SphereGeometry(1.3, 8, 6);
  const nTree = LOW ? 4 : 8;
  const trunks = new THREE.InstancedMesh(trunkG, M(0x5c3a1e), nTree);
  const leaves = new THREE.InstancedMesh(leafG, M(0x2f6b32), nTree);
  for (let i = 0; i < nTree; i++) {
    const a = i / nTree * Math.PI * 2, x = pkx + Math.cos(a) * 6.5, z = pkz + Math.sin(a) * 6.5;
    dum.position.set(x, 1.1, z); dum.rotation.set(0, 0, 0); dum.updateMatrix(); trunks.setMatrixAt(i, dum.matrix);
    dum.position.y = 2.6; dum.updateMatrix(); leaves.setMatrixAt(i, dum.matrix);
    addCol(x, z, 0.8, 0.8);
  }
  scene.add(trunks, leaves);
  const pkSign = textPanel(3.2, 0.5, 'MILLFIELD PARK', { bg: '#2f6b32', fg: '#fff', px: 0.65 }, 256);
  pkSign.position.set(pkx, 1.6, pkz + 11.2); scene.add(pkSign);
  dest('Millfield Park', pkx, pkz + 8, 0, Math.PI, 'Outside');
  area('TOWN', 72, 40, 200, 98, 0x8fbc8f);

  /* driving cars on the high street */
  const nCar = LOW ? 2 : 4;
  for (let i = 0; i < nCar; i++) {
    const c = buildCar(pick([0x1d4e89, 0xc8102e, 0xeeeeee, 0x2f3338, 0xf39200]));
    c.rotation.y = Math.PI / 2; /* travel +x */
    c.position.set(80 + i * 22, 0, 77.6);
    scene.add(c);
    T.cars.push({ m: c, x: c.position.x, z: 77.6, v: 7 + Math.random() * 3, lane: 1 });
  }

  dest('Town high street', 120, 74, 0, 0, 'Outside');
})();

(function buildTownAldi() {
  const A = TOWN.aldi, W = 22, D = 16, H = 5.2;
  /* building shell */
  const wall = M(0xc8ccd1), roofM = M(0x3b4047);
  box(W + 0.6, H, 0.3, wall, A.x, H / 2, A.z - D / 2, scene);
  box(0.3, H, D, wall, A.x - W / 2, H / 2, A.z, scene);
  box(0.3, H, D, wall, A.x + W / 2, H / 2, A.z, scene);
  box(W + 1, 0.4, D + 1, roofM, A.x, H + 0.15, A.z, scene);
  addCol(A.x, A.z - D / 2, W, 0.4);
  addCol(A.x - W / 2, A.z, 0.4, D); addCol(A.x + W / 2, A.z, 0.4, D);
  /* door gap: remove mid south collider by not adding full – add two stubs instead. redo south col as two parts */
  /* simpler: automatic doors in the south wall centre */
  box((W - 4) / 2, H, 0.32, wall, A.x - (W / 4 + 1), H / 2, A.z + D / 2, scene);
  box((W - 4) / 2, H, 0.32, wall, A.x + (W / 4 + 1), H / 2, A.z + D / 2, scene);
  addCol(A.x - (W / 4 + 1), A.z + D / 2, (W - 4) / 2, 0.4); addCol(A.x + (W / 4 + 1), A.z + D / 2, (W - 4) / 2, 0.4);
  const doorM = new THREE.MeshLambertMaterial({ color: 0xa9d2e6, transparent: true, opacity: 0.4, depthWrite: false });
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(1.9, 2.5, 0.06), doorM); p.position.set(A.x + s * 1.0, 1.25, A.z + D / 2); scene.add(p);
  }
  /* fascia + sign */
  box(W + 0.8, 0.9, 0.2, M(NAVY), A.x, 4.4, A.z + D / 2 + 0.2, scene);
  box(W + 0.8, 0.1, 0.22, M(ORANGE), A.x, 3.9, A.z + D / 2 + 0.22, scene);
  const logo = textPanel(6.4, 1.1, 'ALDI', { bg: '#00005f', fg: '#ffd400', sub: 'TOWN CENTRE', subFg: '#ffffff', px: 0.55 }, 512);
  logo.position.set(A.x, 4.45, A.z + D / 2 + 0.32); scene.add(logo);
  /* floor + ceiling */
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.4, D - 0.4), new THREE.MeshPhongMaterial({ color: 0xd4d7db, shininess: 60, specular: 0x777777 }));
  fl.rotation.x = -Math.PI / 2; fl.position.set(A.x, 0.03, A.z); scene.add(fl);
  const cl = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.2, D - 0.2), new THREE.MeshBasicMaterial({ color: 0xf4f5f7 }));
  cl.rotation.x = Math.PI / 2; cl.position.set(A.x, H - 0.15, A.z); scene.add(cl);
  /* LED strips */
  for (const x of [-6, 0, 6]) box(5.5, 0.05, 0.16, B(0xfffff2), A.x + x, H - 0.22, A.z, scene);

  /* 3 short aisles */
  const trayG = new THREE.BoxGeometry(0.55, 0.08, 0.32);
  const trayI = new THREE.InstancedMesh(trayG, M(0xc45c26), LOW ? 40 : 90);
  const dum = new THREE.Object3D(); let ti = 0;
  for (const ox of [-5.5, 0, 5.5]) {
    box(0.5, 1.7, 9.5, M(CHARC), A.x + ox, 0.85, A.z - 1.2, scene);
    addCol(A.x + ox, A.z - 1.2, 0.9, 9.6);
    for (const side of [-1, 1]) for (const y of [0.2, 0.7, 1.2]) for (let z = -5; z < 3.2; z += 1.1) {
      if (ti >= trayI.count) break;
      dum.position.set(A.x + ox + side * 0.38, y + 0.05, A.z + z); dum.updateMatrix();
      trayI.setMatrixAt(ti++, dum.matrix);
    }
    const hd = textPanel(2.2, 0.35, pick(['GROCERY', 'CHILLED', 'HOUSEHOLD']), { bg: '#111', fg: '#fff', px: 0.7 }, 256);
    hd.position.set(A.x + ox, 2.55, A.z - 5.6); scene.add(hd);
  }
  trayI.count = ti; scene.add(trayI);
  const sb = textPanel(2.8, 0.5, 'SPECIALBUYS', { bg: '#00005f', fg: '#fff', px: 0.6 }, 256);
  sb.position.set(A.x + 5.5, 2.7, A.z + 2.8); scene.add(sb);

  /* 3 playable tills along the south-inside */
  TOWN.tills = [];
  for (let i = 0; i < 3; i++) {
    const tx = A.x - 6 + i * 5.2, tz = A.z + 5.4, n = 21 + i;
    box(1.6, 0.8, 1.0, M(0x2a2e33), tx, 0.4, tz, scene);
    box(0.55, 0.12, 2.2, M(0x111111), tx - 0.7, 0.78, tz - 1.2, scene); /* low black belt */
    addCol(tx, tz, 1.7, 1.1);
    const mon = new THREE.Group();
    box(0.42, 0.32, 0.04, M(0x111111), 0, 0, 0, mon);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.28), new THREE.MeshBasicMaterial({ map: screenTex }));
    scr.position.z = 0.022; mon.add(scr);
    mon.position.set(tx + 0.15, 1.15, tz - 0.25); mon.rotation.set(-0.12, 0, 0); scene.add(mon);
    const num = textPanel(0.5, 0.4, String(n), { bg: '#1aa34a', fg: '#fff', px: 0.8 }, 128);
    num.position.set(tx + 0.55, 2.15, tz - 0.1); scene.add(num);
    const rec = { x: tx, z: tz, n, screen: scr, mon, open: false };
    TOWN.tills.push(rec);
    addI({ pos: V(tx, 1, tz + 0.9), r: 1.6, prio: 2, label: () => rec.open ? `Sit at Town Centre till ${n}` : `Open till ${n} with your staff card 🪪`, use: () => openTownTill(rec) });
  }
  /* small car park south of the doors */
  for (let i = 0; i < 6; i++) {
    const x = A.x - 8 + i * 3.0, z = A.z + D / 2 + 6;
    box(2.4, 0.02, 4.6, M(0x3a3e45), x, 0.02, z, scene);
    if (!LOW && i % 2 === 0) { const c = buildCar(pick([0xeeeeee, 0x1d4e89, 0x222222])); c.position.set(x, 0, z); c.rotation.y = Math.PI; scene.add(c); }
  }
  dest('Aldi Town Centre', A.x, A.z + D / 2 + 3.2, 0, Math.PI, 'Hubs');
  area('ALDI TOWN CENTRE', A.x - 12, A.z - 9, A.x + 12, A.z + 16, 0x00005f);
  /* fast-travel post */
  const hubX = A.x, hubZ = A.z + D / 2 + 3.2;
  box(0.1, 2.0, 0.1, M(NAVY), hubX + 2.4, 1.0, hubZ, scene);
  const ft = textPanel(0.7, 0.7, '⚡', { bg: '#ffc20e', fg: '#00005f', px: 0.8 }, 128);
  ft.position.set(hubX + 2.4, 2.2, hubZ); scene.add(ft);
  if (typeof MEGA !== 'undefined' && MEGA.hubs) MEGA.hubs.push({ x: hubX + 2.4, z: hubZ, l: 0 });
  addI({ pos: V(hubX + 2.4, 1, hubZ), r: 1.6, label: () => '⚡ Fast travel – open the store map', use: () => openMap(true) });
  addI({ pos: V(A.x, 1.2, A.z + D / 2 + 1.2), r: 2.2, label: () => 'Walk into Aldi Town Centre', use: () => say('🛒 Aldi Town Centre – a smaller shop, same low prices.') });
})();

function openTownTill(rec) {
  if (!X.keyIn && !X.scoSigned && !S.open) {
    say('🪪 Scan your staff card (or turn the till key) first, then you can open this till', 2800); sfx.buzz && sfx.buzz(); return;
  }
  rec.open = true;
  TOWN.sit = rec;
  if (typeof setOpen === 'function') setOpen(true);
  if (typeof setMode === 'function') setMode('till');
  else S.mode = 'till';
  say(`🪪 Signed on: Till ${rec.n} – Aldi Town Centre. You can serve customers here.`, 3000);
  tone(880, 0.08, 'sine', 0.05); tone(1200, 0.1, 'sine', 0.05, 0.1);
}

{
  const _layout = layout;
  layout = function () {
    if (CAMZ && CAMZ.on && !CAMZ.leaving) {
      camera.aspect = innerWidth / Math.max(1, innerHeight);
      renderer.setSize(innerWidth, innerHeight, false);
      camera.updateProjectionMatrix();
      return;
    }
    _layout();
    if (TOWN.sit && S.mode !== 'walk') {
      const o = TOWN.sit;
      camera.position.x += o.x; camera.position.z += o.z;
      camTarget.x += o.x; camTarget.z += o.z;
      camera.lookAt(camTarget);
    }
  };
  const _setMode = typeof setMode === 'function' ? setMode : null;
  if (_setMode) {
    setMode = function (m) {
      if (m === 'walk' || m === 'till') { if (m === 'walk') TOWN.sit = null; }
      _setMode(m);
      if (TOWN.sit && m === 'till') layout();
    };
  }
}

/* bus: add Town Centre stop and a return run */
STOPS.unshift({ x: 155, name: 'Aldi Town Centre' });
(function townBusStop() {
  const s = STOPS[0];
  const sh = new THREE.Group();
  box(4, 0.1, 1.6, M(0x37474f), 0, 2.5, 0, sh);
  const nm = textPanel(3.6, 0.36, '🚌 Aldi Town Centre · Route 7', { bg: '#00005f', px: 0.6 }, 512);
  nm.position.set(0, 2.3, -0.06); nm.rotation.y = Math.PI; sh.add(nm);
  sh.position.set(s.x, 0, BUS_Z + 3.4); scene.add(sh);
  addI({ pos: V(s.x, 1, BUS_Z + 2.6), r: 2.6, prio: 1, label: () => BUS.ride ? null : BUS.st === 'stop' && BUS.stopI === 0 ? '🚌 Hop on the bus' : '🚌 Bus stop – Route 7 to the stores', use: () => {
    if (BUS.st === 'stop' && BUS.stopI === 0) return boardBus();
    say('🚌 Route 7 – Aldi Town Centre, Store entrance, Megastore. Wait here for the next bus.');
  } });
  dest('Bus stop (Town Centre)', s.x, BUS_Z + 2.4, 0, 0, 'Outside');
})();
const _updateBus = updateBus;
updateBus = function (dt) {
  const b = BUS, st = Math.min(dt, 0.05);
  b.dir = b.dir || -1;
  if (b.st === 'away') {
    b.nextT -= st;
    if (b.nextT <= 0) { b.st = 'drive'; b.dir = -1; b.x = 200; b.stopI = 0; }
  } else if (b.st === 'drive') {
    const s = STOPS[b.stopI];
    if (s) {
      const sp = Math.min(9, Math.max(2, Math.abs(b.x - s.x) * 0.9));
      b.x += Math.sign(s.x - b.x) * sp * st;
      if (Math.abs(b.x - s.x) < 0.4) { b.x = s.x; b.st = 'stop'; b.wait = 8; tone(300, 0.15, 'sine', 0.04); busArrive(b.stopI); }
    } else {
      b.x += (b.dir || -1) * 8 * st;
      if ((b.dir || -1) < 0 && b.x < -228) { b.dir = 1; b.stopI = STOPS.length - 2; }
      if ((b.dir || -1) > 0 && b.x > 210) { b.st = 'away'; b.nextT = rand(25, 45); if (b.ride) { b.ride = false; player.pos.set(155, 0, BUS_Z + 2.4); } }
    }
  } else if (b.st === 'stop') {
    b.wait -= st;
    if (b.wait <= 0) {
      if ((b.dir || -1) < 0) { b.stopI++; if (b.stopI >= STOPS.length) { b.dir = 1; b.stopI = STOPS.length - 2; } }
      else { b.stopI--; if (b.stopI < 0) { b.st = 'away'; b.nextT = rand(25, 45); if (b.ride) { b.ride = false; player.pos.set(155, 0, BUS_Z + 2.4); } return; } }
      b.st = 'drive'; tone(200, 0.3, 'sawtooth', 0.02);
    }
  }
  if (b.m) { b.m.position.x = b.x; b.m.visible = b.st !== 'away'; }
  if (b.door) b.door.position.z = b.st === 'stop' ? -3.0 : -4.0;
  if (b.ride && S.mode === 'walk') { player.pos.set(b.x - 2.5, 0, BUS_Z - 0.4); player.lvl = 0; }
};
const _boardBus = boardBus;
boardBus = function () { BUS.boardedI = BUS.stopI; _boardBus(); };
const _busArrive = busArrive;
busArrive = function (i) {
  if (BUS.ride && i !== BUS.boardedI && STOPS[i]) {
    BUS.ride = false; player.pos.set(STOPS[i].x - 1, 0, BUS_Z + 2.4); player.yaw = 0;
    say(`🚌 “${STOPS[i].name}!” – you hop off 👋`, 3000); return;
  }
  _busArrive(i);
};

/* town till screen taps when seated */
canvas.addEventListener('pointerdown', e => {
  if (!TOWN.sit || !S.started || S.paused || S.modal || S.mode === 'walk') return;
  setNDC(e);
  const scr = TOWN.sit.screen;
  if (!scr) return;
  const h = ray.intersectObject(scr, false);
  if (h.length && h[0].uv && typeof tillUITap === 'function') { tillUITap(h[0].uv); e.stopImmediatePropagation(); e.preventDefault(); }
}, { capture: true });

function updateTown(dt) {
  for (const c of TOWN.cars) {
    c.x += c.v * dt;
    if (c.x > 190) { c.x = 78; }
    c.m.position.x = c.x; c.m.position.z = c.z; c.m.rotation.y = Math.PI / 2;
  }
}

/* toolbox button + update hook + map rebuild */
{
  const _x = extraCtrlRows;
  extraCtrlRows = row => _x(row) + row('🎆 Fireworks night', `<button data-c="fw">${FW.on ? 'STOP' : 'START'}</button>`);
  const tab = document.getElementById('tabCtrl');
  if (tab) tab.addEventListener('click', e => { const b = e.target.closest('button'); if (b && b.dataset.c === 'fw') { setFireworks(!FW.on); if (typeof renderCtrl === 'function') renderCtrl(); } });
}
{
  const _um = updateMore;
  updateMore = function (dt) { _um(dt); updateFireworks(dt); updateTown(dt); };
}
if (typeof buildMapCanvas === 'function') try { buildMapCanvas(); } catch (e) {}

Object.assign(window.__game, {
  FW, setFireworks, TOWN, openTownTill, VERSION, NAVY, restyle: true, spawnRocket, burst
});

/* =====================================================================
   v7.9 — live receipts, till types, sit any till, restyle, close/restock,
   labels, age ID, wallet, bags, radio, car wash, ice cream, photo, save
   ===================================================================== */
for (const id of ['#verLabel', '#verLabel2']) { const el = $(id); if (el) el.textContent = VERSION; }

const NAVY79 = 0x00005f, ORANGE79 = 0xf39200, YELLOW79 = 0xffd400, RED79 = 0xc8102e, BLUE79 = 0x2ab4ea, CHARC79 = 0x3a3e44;

/* ---------- active till (sit at any staffed till) ---------- */
const ACTIVE = { n: TILL_NO, x: 0, z: 0, type: 'both', rec: null, parts: null, home: { bx: BELT.x, sx: SCAN.x, sz: SCAN.z, zs: BELT.zStart, ze: BELT.zEnd, lx: LOAD_SPOT.x, lz: LOAD_SPOT.z } };
function tillTypeOf(n) { n = +n; if (n === TILL_NO || n === 3) return 'both'; return (n % 2 === 0) ? 'card' : 'both'; }
function tillTypeText(t) { return t === 'card' ? 'CARD ONLY' : 'CASH & CARD'; }
function tillName() { return 'Till ' + (ACTIVE.n || TILL_NO); }
function isCardOnly() { return ACTIVE.type === 'card'; }

function gatherTillRig() {
  if (ACTIVE.parts && ACTIVE.parts.length) return ACTIVE.parts;
  const parts = [], skip = new Set();
  for (const c of S.customers || []) if (c.mesh) skip.add(c.mesh);
  for (const s of (typeof shoppers !== 'undefined' ? shoppers : [])) if (s.mesh) skip.add(s.mesh);
  for (const o of scene.children) {
    if (skip.has(o)) continue;
    const p = o.position; if (!p || p.y > 3.4) continue;
    if (p.x >= -2.4 && p.x <= 2.0 && p.z >= -5.3 && p.z <= 1.8) parts.push(o);
  }
  for (const o of [cashierMesh, termGroup, KB && KB.group, world.drawer && world.drawer.parent, world.estop, world.tillLight, mySign && mySign.grp]) {
    if (o && parts.indexOf(o) < 0) parts.push(o);
  }
  const pr = RCP && RCP.by && RCP.by['T' + TILL_NO];
  if (pr && pr.g && parts.indexOf(pr.g) < 0) parts.push(pr.g);
  ACTIVE.parts = parts;
  return parts;
}
function moveTillRig(nx, nz) {
  const dx = nx - ACTIVE.x, dz = nz - ACTIVE.z;
  if (Math.abs(dx) < 0.001 && Math.abs(dz) < 0.001) return;
  for (const o of gatherTillRig()) { o.position.x += dx; o.position.z += dz; }
  for (const it of (S.items || [])) if (it.mesh) { it.mesh.position.x += dx; it.mesh.position.z += dz; it.x = (it.x || 0) + dx; it.z = (it.z || 0) + dz; }
  const H = ACTIVE.home;
  BELT.x = H.bx + nx; SCAN.x = H.sx + nx; SCAN.z = H.sz + nz;
  BELT.zStart = H.zs + nz; BELT.zEnd = H.ze + nz;
  LOAD_SPOT.set(H.lx + nx, 0, H.lz + nz);
  if (world.printerPos) { world.printerPos.x += dx; world.printerPos.z += dz; }
  if (termGroup && termGroup.userData && termGroup.userData.screenPos) { termGroup.userData.screenPos.x += dx; termGroup.userData.screenPos.z += dz; }
}

function sitTill(rec) {
  if (!rec) return;
  if (!X.keyIn && !X.scoSigned && !S.open && !X.signedOn) {
    say('🪪 Scan your staff card (or turn the till key) first, then you can sit at ' + ('Till ' + rec.n), 2800);
    if (sfx.buzz) sfx.buzz();
    return;
  }
  const prev = rec.sg && rec.sg.staff && rec.sg.staff.mesh;
  if (prev) {
    rec._staffHome = rec._staffHome || { x: prev.position.x, z: prev.position.z };
    prev.position.x += 0.85; prev.visible = true;
  }
  if (ACTIVE.rec && ACTIVE.rec !== rec && ACTIVE.rec.sg && ACTIVE.rec.sg.staff && ACTIVE.rec.sg.staff.mesh && ACTIVE.rec._staffHome) {
    const m = ACTIVE.rec.sg.staff.mesh; m.position.x = ACTIVE.rec._staffHome.x; m.position.z = ACTIVE.rec._staffHome.z;
  }
  moveTillRig(rec.x || 0, rec.z || 0);
  ACTIVE.n = rec.n; ACTIVE.x = rec.x || 0; ACTIVE.z = rec.z || 0; ACTIVE.type = tillTypeOf(rec.n); ACTIVE.rec = rec;
  if (typeof TOWN !== 'undefined') TOWN.sit = null;
  if (typeof setOpen === 'function') setOpen(true);
  X.signedOn = true;
  if (isCardOnly() && world.drawer && world.drawer.parent) world.drawer.parent.visible = false;
  else if (world.drawer && world.drawer.parent) world.drawer.parent.visible = true;
  if (typeof setMode === 'function') setMode('till');
  else S.mode = 'till';
  if (typeof layout === 'function') layout();
  say('🪪 Signed on: ' + tillName() + ' · ' + tillTypeText(ACTIVE.type) + '. Customers will queue here.', 3000);
  tone(880, 0.08, 'sine', 0.05); tone(1200, 0.1, 'sine', 0.05, 0.1);
}

/* till type signs */
(function restyleTillSigns() {
  const _ds = drawSign;
  drawSign = function (g, w, h, n, open) {
    _ds(g, w, h, n, open);
    const typ = tillTypeOf(n);
    g.fillStyle = typ === 'card' ? '#00005f' : '#f39200';
    g.fillRect(8, h * 0.86, w - 16, h * 0.12);
    g.fillStyle = '#fff'; g.font = 'bold 22px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(tillTypeText(typ), w / 2, h * 0.92);
  };
  if (typeof signs !== 'undefined') for (const sg of signs) {
    sg.type = tillTypeOf(sg.n);
    try { sg.set(sg.open); } catch (e) {}
    const plate = textPanel(0.55, 0.16, tillTypeText(sg.type), { bg: sg.type === 'card' ? '#00005f' : '#f39200', fg: '#fff', px: 0.7 }, 256);
    plate.position.set((sg.x || 0) - 0.46, 1.55, -2.15); scene.add(plate);
    sg.typePlate = plate;
  }
  /* player's till 3 sign */
  if (typeof mySign !== 'undefined' && mySign && mySign.set) try { mySign.set(mySign.open !== false); } catch (e) {}
  const p3 = textPanel(0.6, 0.16, 'CASH & CARD', { bg: '#f39200', fg: '#fff', px: 0.7 }, 256);
  p3.position.set(BELT.x, 1.55, -2.15); scene.add(p3);
})();

/* customers: card-only tills take card; cash customers prefer cash tills */
const _spawnC79 = spawnCustomer;
spawnCustomer = function () {
  if (X.closed || X.closing) return;
  const r = _spawnC79();
  const c = S.customers[S.customers.length - 1];
  if (!c) return r;
  c.mesh.position.x = ACTIVE.x - 1.1 + (Math.random() * 0.2 - 0.1);
  c.mesh.position.z = ACTIVE.z - 16;
  if (c.path && c.path[0]) c.path[0].set(LOAD_SPOT.x, 0, LOAD_SPOT.z);
  if (isCardOnly()) c.pay = 'card';
  else if (ACTIVE.type === 'both' && Math.random() < 0.12) c.forgot = false;
  return r;
};

const _pressTotal79 = pressTotal;
pressTotal = function () {
  const c = current();
  if (c && isCardOnly()) c.pay = 'card';
  if (c && c.pay === 'cash' && isCardOnly()) { c.pay = 'card'; say('💳 This is a card-only till – customer will pay by card', 2200); }
  if (c && !c.forgotDone && !isCardOnly() && c.pay === 'cash' && Math.random() < 0.16) {
    c.forgot = true; c.forgotDone = true;
    openWalletModal(c);
    return;
  }
  return _pressTotal79();
};

const _openDrawer79 = openDrawer;
openDrawer = function () {
  if (isCardOnly()) { sfx.buzz && sfx.buzz(); return say('💳 ' + tillName() + ' is card only – no cash drawer', 2000); }
  return _openDrawer79();
};

/* ---------- live receipt ---------- */
function rcpPaint(p, r) {
  if (!p) return;
  if (!p.liveTex) {
    p.liveTex = canvasTex(256, 1024, () => {});
    p.paper.material = new THREE.MeshBasicMaterial({ map: p.liveTex, side: THREE.DoubleSide });
  }
  const cv = p.liveTex.userData.canvas, g = p.liveTex.userData.g, W = cv.width, H = cv.height;
  g.fillStyle = '#fbfbf4'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#00005f'; g.fillRect(0, 0, W, 70);
  g.fillStyle = '#ffd400'; g.font = 'bold 36px Arial'; g.textAlign = 'center'; g.fillText('ALDI', W / 2, 44);
  g.fillStyle = '#222'; g.font = '12px monospace'; g.textAlign = 'center';
  g.fillText((r.till || tillName()).toUpperCase() + '  ·  STORE 0815', W / 2, 88);
  g.fillText((r.time || new Date()).toLocaleString('en-GB'), W / 2, 104);
  g.textAlign = 'left'; g.font = '13px monospace';
  let y = 128;
  const lines = r.lines || [];
  for (const l of lines) {
    const nm = String(l.name || '').slice(0, 22);
    g.fillText(nm, 10, y);
    g.textAlign = 'right'; g.fillText(money(l.price), W - 10, y); g.textAlign = 'left';
    y += 18;
  }
  g.strokeStyle = '#222'; g.setLineDash([4, 3]); g.beginPath(); g.moveTo(10, y); g.lineTo(W - 10, y); g.stroke(); g.setLineDash([]);
  y += 18;
  const tot = lines.reduce((s, l) => s + (l.price || 0), 0);
  g.font = 'bold 16px monospace'; g.fillText('TOTAL', 10, y); g.textAlign = 'right'; g.fillText(money(tot), W - 10, y); g.textAlign = 'left';
  y += 20;
  if (r.live) {
    g.font = '12px monospace'; g.fillStyle = '#555'; g.fillText('… scanning – receipt so far', 10, y);
  } else {
    g.font = '12px monospace';
    g.fillText((r.method || 'CARD'), 10, y); g.textAlign = 'right'; g.fillText(money(r.tendered || tot), W - 10, y); g.textAlign = 'left';
    y += 16; g.fillText('CHANGE', 10, y); g.textAlign = 'right'; g.fillText(money(r.change || 0), W - 10, y); g.textAlign = 'left';
    y += 22; g.fillStyle = '#00005f'; g.font = 'bold 12px Arial'; g.textAlign = 'center';
    g.fillText('Thank you for shopping at ALDI', W / 2, y);
    y += 16; g.fillStyle = '#222'; g.font = '11px monospace';
    g.fillText('— tear here —', W / 2, y);
    g.strokeStyle = '#444'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(8, y + 8); g.lineTo(W - 8, y + 8); g.stroke();
  }
  p.liveTex.needsUpdate = true;
  p.paper.material.map = p.liveTex;
}
function rcpLive(p, opts) {
  if (!p || p.empty) return;
  const c = current();
  const lines = (opts && opts.lines) || (c && c.lines ? c.lines.slice() : (p.liveLines || []));
  p.liveLines = lines;
  const final = !!(opts && opts.final);
  const pay = RCP.pay || {};
  const r = rcpMake(p, lines, final ? (pay.method || 'CONTACTLESS VISA') : 'SCANNING', final ? (pay.tendered || 0) : 0, final ? (pay.change || 0) : 0, 'Dominik');
  r.till = tillName(); r.where = tillName();
  if (!final) { r.live = true; r.method = 'SCANNING'; }
  p.liveR = r; p.last = r;
  rcpPaint(p, r);
  const targetH = Math.min(0.46, 0.09 + 0.018 * Math.max(1, lines.length) + (final ? 0.1 : 0));
  p.paper.visible = true;
  p._fromH = p.paper.scale.y || 0.001;
  p.paperH = targetH; p.paperT = 0; p.busy = true; p.hangT = final ? 22 : 90;
  if (!opts || opts.whirr !== false) { try { whirr(); } catch (e) { noise(0.2, 0.03); } }
}
function playerPrinter() {
  const n = ACTIVE.n || TILL_NO;
  return (RCP.by['T' + n] || RCP.by['M' + n] || (RCP.by['T' + TILL_NO]));
}

const _finishScan79 = finishScan;
finishScan = function (it, name, price) {
  const r = _finishScan79(it, name, price);
  try {
    const c = current();
    if (c && name) maybeAgeCheck(c, name);
    const p = playerPrinter();
    if (p && c) rcpLive(p, { whirr: true });
  } catch (e) {}
  return r;
};
const _addMan79 = addManualLine;
addManualLine = function (name, price) {
  const ok = _addMan79(name, price);
  if (ok) { const p = playerPrinter(); if (p) rcpLive(p, { whirr: true }); }
  return ok;
};
const _void79 = voidLast;
voidLast = function () {
  const r = _void79();
  const p = playerPrinter(); if (p && current()) rcpLive(p, { whirr: false });
  return r;
};
const _completeSale79 = completeSale;
completeSale = function (c) {
  const r = _completeSale79(c);
  try {
    const p = playerPrinter();
    if (p) rcpLive(p, { final: true, lines: (c && c.lines) ? c.lines.slice() : p.liveLines });
  } catch (e) {}
  try { gameSave(true); } catch (e) {}
  return r;
};

const _tapPrinter79 = tapPrinter;
tapPrinter = function (p) {
  if (p && !p.empty && (p.liveR || p.last)) {
    const r = p.liveR || p.last;
    showReceipt(r, null);
    if (r.live) say('🧾 Receipt so far – keep scanning, then total and tear off', 2200);
    return;
  }
  return _tapPrinter79(p);
};
const _showR79 = showReceipt;
showReceipt = function (r, back) {
  if (r && r.live) {
    const live = Object.assign({}, r, { method: 'SCANNING – not finished', tendered: 0, change: 0 });
    return _showR79(live, back);
  }
  return _showR79(r, back);
};

/* ---------- age check with ID ---------- */
const AGE_RX = /wine|beer|lager|gin\b|prosecco|cider|vodka|whisky|rum\b|ale\b|fizz|merlot|rioja|sauvignon|malbec|champagne|port\b|knife|energy drink|red thunder/i;
function ensureAgeUI() {
  if ($('#ageCard')) return;
  const d = document.createElement('div'); d.id = 'ageCard'; d.className = 'modal';
  d.innerHTML = `<div class="card" style="max-width:340px"><h2>🔞 Challenge 25</h2>
    <p id="ageWhy" style="margin:0 0 8px"></p>
    <canvas id="ageCv" width="280" height="180" style="width:100%;border-radius:10px;background:#1a237e"></canvas>
    <p id="ageDob" style="text-align:center;font-weight:700;margin:8px 0"></p>
    <button id="ageOk" class="big">Approve ✔</button>
    <button id="ageNo" class="big" style="background:#b71c1c">Refuse ✖</button></div>`;
  document.body.appendChild(d);
  $('#ageOk').onclick = () => resolveAge(true);
  $('#ageNo').onclick = () => resolveAge(false);
}
function drawIdCard(c, age) {
  const cv = $('#ageCv'); if (!cv) return;
  const g = cv.getContext('2d'), W = cv.width, H = cv.height;
  g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#ffd400'; g.fillRect(0, 0, W, 28);
  g.fillStyle = '#00005f'; g.font = 'bold 16px Arial'; g.textAlign = 'center'; g.fillText('UNITED KINGDOM  ·  PHOTO ID', W / 2, 20);
  g.fillStyle = '#d7b899'; g.fillRect(16, 44, 70, 88);
  g.fillStyle = '#6d4c41'; g.beginPath(); g.arc(51, 74, 18, 0, 7); g.fill();
  g.fillRect(32, 92, 38, 36);
  g.fillStyle = '#fff'; g.font = 'bold 14px Arial'; g.textAlign = 'left';
  g.fillText(c.idName, 100, 60);
  g.font = '12px Arial'; g.fillText('D.O.B.  ' + c.idDob, 100, 84);
  g.fillText('Expires  ' + c.idExp, 100, 104);
  g.fillText('No.  ' + c.idNo, 100, 124);
  g.fillStyle = '#ffd400'; g.font = 'bold 11px Arial'; g.fillText('CHECK DATE OF BIRTH', 100, 150);
}
let AGEC = null;
function maybeAgeCheck(c, name) {
  if (!c || c.ageDone || !AGE_RX.test(name || '')) return;
  if (c.ageOk && !X.ageLock) return;
  c.ageDone = true;
  const under = Math.random() < 0.28;
  const age = under ? randi(16, 17) : randi(18, 47);
  const nowY = 2026, bY = nowY - age, bM = randi(1, 12), bD = randi(1, 28);
  c.idAge = age;
  c.idName = pick(['Alex Patel', 'Sam Jones', 'Riley Khan', 'Jamie Evans', 'Morgan Walsh', 'Chris Okonkwo', 'Taylor Reid']);
  c.idDob = String(bD).padStart(2, '0') + '/' + String(bM).padStart(2, '0') + '/' + bY;
  c.idExp = '01/0' + randi(7, 9) + '/20' + randi(28, 32);
  c.idNo = 'ID' + (1000000 + randi(0, 8999999));
  c.ageItem = name;
  X.ageLock = true;
  AGEC = c;
  ensureAgeUI();
  $('#ageWhy').textContent = 'This item (' + name + ') needs a Challenge 25 check. Check the date of birth.';
  $('#ageDob').textContent = 'Date of birth: ' + c.idDob + '  ·  must be 18 or over';
  drawIdCard(c, age);
  /* 3D card in front of the till */
  if (c.idMesh) scene.remove(c.idMesh);
  const t = canvasTex(256, 160, (g, w, h) => {
    g.fillStyle = '#0b1f5c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd400'; g.fillRect(0, 0, w, 28);
    g.fillStyle = '#00005f'; g.font = 'bold 16px Arial'; g.textAlign = 'center'; g.fillText('PHOTO ID', w / 2, 20);
    g.fillStyle = '#fff'; g.font = 'bold 18px Arial'; g.textAlign = 'left'; g.fillText(c.idName, 16, 60);
    g.font = '16px Arial'; g.fillText('D.O.B.  ' + c.idDob, 16, 92);
    g.fillText('Must be 18+', 16, 122);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.14), new THREE.MeshBasicMaterial({ map: t }));
  mesh.position.set(SCAN.x + 0.15, DESK_Y + 0.22, SCAN.z + 0.15);
  mesh.rotation.x = -0.4; scene.add(mesh); c.idMesh = mesh;
  openModal('ageCard');
  say('🔞 Challenge 25 – check the ID date of birth, then Approve or Refuse', 3200);
}
function resolveAge(ok) {
  const c = AGEC; closeModal();
  if (c && c.idMesh) { scene.remove(c.idMesh); c.idMesh = null; }
  if (!c) { X.ageLock = false; return; }
  const legal = c.idAge >= 18;
  X.ageLock = false; AGEC = null;
  if (ok && legal) { c.ageOk = true; sfx.coin && sfx.coin(); say('🔞 Age check approved – ' + c.idName + ' is ' + c.idAge + '. Carry on scanning.', 2600); addCoins(1); }
  else if (!ok && !legal) { c.ageOk = false; say('🔞 Sale refused – customer is under 18. Well spotted ✔', 2800); sfx.ok && sfx.ok(); addCoins(2); /* void the age-restricted line */ voidLast(); }
  else if (ok && !legal) { c.ageOk = false; X.ageLock = false; say('⚠️ Wrong call – that ID is under 18. Supervisor note. −5 🪙', 3200); sfx.buzz && sfx.buzz(); addCoins(-5); voidLast(); }
  else { c.ageOk = true; say('⚠️ Wrong call – they are 18 or over (' + c.idDob + '). Customer is annoyed. −2 🪙', 3200); sfx.buzz && sfx.buzz(); addCoins(-2); }
}

/* ---------- forgotten wallet ---------- */
function ensureWalletUI() {
  if ($('#walletCard')) return;
  const d = document.createElement('div'); d.id = 'walletCard'; d.className = 'modal';
  d.innerHTML = `<div class="card" style="max-width:340px"><h2>👛 Forgotten wallet</h2>
    <p>The customer has no wallet on them. You can hold the shopping, wait for them to come back, or void the sale.</p>
    <button id="wHold" class="big">⏸ Suspend / hold</button>
    <button id="wBack" class="big">⏳ They’ll come back</button>
    <button id="wVoid" class="big" style="background:#b71c1c">↩ Void the sale</button></div>`;
  document.body.appendChild(d);
  $('#wHold').onclick = () => walletAct('hold');
  $('#wBack').onclick = () => walletAct('back');
  $('#wVoid').onclick = () => walletAct('void');
}
function openWalletModal(c) {
  ensureWalletUI(); WALLET_C = c; openModal('walletCard');
  say('👛 Customer: “Oh no – I’ve forgotten my wallet!”', 2800);
}
let WALLET_C = null;
function walletAct(kind) {
  const c = WALLET_C || current(); closeModal(); WALLET_C = null;
  if (!c) return;
  if (kind === 'hold') {
    X.suspended = true; say('⏸ Sale suspended – shopping held on ' + tillName() + '. Resume from the keypad when they come back.', 3200);
  } else if (kind === 'back') {
    X.suspended = true;
    say('⏳ They’ve gone to the car – sale on hold. They’ll be back shortly…', 2800);
    const mesh = c.mesh;
    tween(1.2, q => { if (mesh) mesh.position.z = (ACTIVE.z - 3) - q * 4; }, () => {
      setTimeout(() => {
        tween(1.0, q => { if (mesh) mesh.position.z = (ACTIVE.z - 7) + q * 4; }, () => {
          X.suspended = false; c.pay = 'card';
          say('👛 They’re back – they’ll pay by card this time.', 2600);
          _pressTotal79();
        });
      }, 4000);
    });
  } else {
    const lines = (c.lines || []).length;
    while (c.lines && c.lines.length) voidLast();
    c.phase = 'leaving';
    say('↩ Sale voided – ' + lines + ' items taken off. Customer is leaving.', 2600);
    S.customers = S.customers.filter(x => x !== c);
    S.leaving = S.leaving || []; S.leaving.push(c);
    c.path = [V(ACTIVE.x - 1.8, 0, ACTIVE.z + 2), V(ACTIVE.x - 8, 0, 9)];
    drawScreen(); updateHUD();
  }
}

/* ---------- Bag for Life rack + SCO prompt ---------- */
(function bagRack() {
  const g = new THREE.Group();
  box(0.28, 0.9, 0.22, M(0x2a2e33), 0, 0.45, 0, g);
  for (let i = 0; i < 3; i++) {
    box(0.2, 0.04, 0.18, M(0x1a1d22), 0, 0.25 + i * 0.22, 0.02, g);
    for (let k = 0; k < 3; k++) box(0.06, 0.16, 0.02, M(0x88cce8), -0.07 + k * 0.07, 0.36 + i * 0.22, 0.06, g);
  }
  const s = textPanel(0.4, 0.12, 'BAG FOR LIFE 65p', { bg: '#00005f', fg: '#ffd400', px: 0.65 }, 256);
  s.position.set(0, 1.0, 0.12); g.add(s);
  g.position.set(0.95, 0, -1.55); scene.add(g);
  addI({ pos: V(0.95, 1, -1.4), r: 1.1, prio: 1.1, label: () => '🛍 Sell a Bag for Life (65p)', use: () => {
    if (addManualLine('Bag for Life', 65)) { task('bag'); say('🛍 Bag for Life – 65p added to the sale', 2000); }
  } });
})();
if (typeof scoRefresh === 'function') {
  const _scoR79 = scoRefresh;
  scoRefresh = function () {
    const r = _scoR79();
    try {
      if (scoS && scoS.lines && scoS.lines.length && !scoS.lines.some(l => /bag/i.test(l.name || '')) && !scoS.paid) {
        const m = $('#scoMsg'); if (m && !/Bag for Life/.test(m.textContent || '')) scoMsg('Need a bag? 🛍 Bag for Life is 65p – tap the bag button', '');
      }
    } catch (e) {}
    return r;
  };
}

/* ---------- store radio (original procedural jingles) ---------- */
const RADIO = { on: !!X.music, sta: 0, vol: settings.vol ?? 0.8, t: 0, nextDj: 12, timer: null, name: ['Oakfield FM', 'Shopwell Radio', 'Aisle 1 Hits'] };
const DJ_LINES = [
  'You’re on Oakfield FM – smiles, savings and a sunny mid-aisle!',
  'This is Shopwell Radio, your in-store station. Next: a little checkout shuffle.',
  'DJ Brook at Aisle 1 Hits – grab a Specialbuy and keep smiling!',
  'Weather in the car park: fine for fireworks later. Shop well!',
  'Coming up: the trolleys-and-tin-cans polka, made just for this store.'
];
function radioBeep() {
  const v = 0.04 * (RADIO.vol || 0.8);
  if (!settings.sound || !RADIO.on) return;
  const root = [52, 55, 57, 60][RADIO.sta % 4];
  const pat = [0, 4, 7, 12, 7, 4, 0, -3];
  pat.forEach((st, i) => tone(440 * Math.pow(2, (root + st - 69) / 12), 0.18, i % 2 ? 'triangle' : 'sine', v, i * 0.16));
}
function startRadioLoop() {
  clearInterval(RADIO.timer); RADIO.timer = null;
  if (!RADIO.on) return;
  ac();
  RADIO.timer = setInterval(() => {
    if (document.hidden || !RADIO.on || !settings.sound) return;
    const v = 0.025 * (RADIO.vol || 0.8);
    const n = [64, 67, 71, 67, 64, 60, 62, 64][RADIO.t % 8];
    tone(440 * Math.pow(2, (n - 69) / 12), 0.22, 'triangle', v);
    if (RADIO.t % 8 === 0) tone(440 * Math.pow(2, (n - 24 - 69) / 12), 0.4, 'sine', v * 1.3);
    RADIO.t++;
  }, 220);
}
const _setMusic79 = setMusic;
setMusic = function (on) {
  RADIO.on = !!on; X.music = !!on;
  if (on) { startRadioLoop(); setTimeout(radioBeep, 200); say('📻 ' + RADIO.name[RADIO.sta] + ' on – original in-store jingles', 2400); }
  else { clearInterval(RADIO.timer); RADIO.timer = null; say('📻 Store radio off', 1600); }
  if (typeof PANEL !== 'undefined' && PANEL.state) PANEL.state.music = !!on;
};
if (X.music) setTimeout(() => { RADIO.on = true; startRadioLoop(); }, 800);
function radioStation() {
  RADIO.sta = (RADIO.sta + 1) % RADIO.name.length;
  radioBeep(); say('📻 Station: ' + RADIO.name[RADIO.sta], 2000);
}
function radioVol(d) {
  RADIO.vol = Math.max(0, Math.min(1, (RADIO.vol || 0.8) + d));
  settings.vol = RADIO.vol; if (typeof saveSettings === 'function') saveSettings();
  say('📻 Volume ' + Math.round(RADIO.vol * 100) + '%', 1400);
}
/* staff room / office radio set */
(function radioSet() {
  const g = new THREE.Group();
  box(0.36, 0.22, 0.16, M(0x1a1d22), 0, 0, 0, g);
  box(0.3, 0.08, 0.02, M(0x111111), 0, 0.04, 0.09, g);
  const d = textPanel(0.28, 0.08, 'RADIO', { bg: '#111', fg: '#7dffb0', px: 0.7 }, 128);
  d.position.set(0, 0.04, 0.09); g.add(d);
  g.position.set(4.2, 1.15, -38.6); scene.add(g);
  const hits = [];
  function rb(x, col, lab, act) {
    const cap = box(0.05, 0.02, 0.04, M(col), x, 0.13, 0.06, g);
    const t = textPanel(0.08, 0.018, lab, { bg: '#111', fg: '#fff', px: 0.7 }, 64);
    t.rotation.x = -Math.PI / 2; t.position.set(x, 0.145, 0.06); g.add(t);
    cap.userData.act = act; cap.userData.y0 = 0.13; cap.userData.cid = 'radio';
    TILLBTNS.hits.push(cap); hits.push(cap);
  }
  rb(-0.1, 0x22c55e, 'ON', () => setMusic(!RADIO.on));
  rb(0, 0x3b82f6, 'STA', () => radioStation());
  rb(0.1, 0xf59e0b, 'VOL+', () => radioVol(0.1));
  addI({ pos: V(4.2, 1.2, -38.2), r: 1.4, prio: 1.4, label: () => '📻 Store radio – ' + RADIO.name[RADIO.sta] + (RADIO.on ? ' (on)' : ' (off)'), use: () => {
    g.updateMatrixWorld(true);
    const f = frameInspect(g, new THREE.Vector3(0, 0.2, 1), new THREE.Vector3(0, 1, 0));
    if (f) inspect3D('btns', f.pos, f.look, f.fov, f.up);
  } });
})();

/* ---------- detailed tills ---------- */
(function dressMainTill() {
  /* belt rollers */
  for (let z = BELT.zStart + 0.15; z < BELT.zEnd; z += 0.22) {
    const r = cyl(0.025, 0.025, 0.48, M(0x9aa1a8), 8, scene);
    r.rotation.z = Math.PI / 2; r.position.set(BELT.x, BELT.y - 0.03, z);
  }
  /* a couple of lane dividers on the belt */
  if (typeof buildDivider === 'function') {
    try { const d1 = buildDivider(); d1.position.set(BELT.x, BELT.y + 0.02, BELT.zStart + 0.8); scene.add(d1); } catch (e) {}
  }
  /* bagging well */
  box(0.5, 0.08, 0.7, M(0x1a1d22), 0.62, 0.68, -1.55, scene);
  box(0.46, 0.02, 0.66, M(0x3a3e44), 0.62, 0.64, -1.55, scene);
  /* scale plate */
  box(0.28, 0.01, 0.22, M(0xc0c5ca), SCAN.x + 0.28, DESK_Y + 0.035, SCAN.z, scene);
  /* customer display */
  const cdg = new THREE.Group();
  box(0.22, 0.1, 0.04, M(0x111111), 0, 0, 0, cdg);
  const cdt = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#7dffb0'; g.font = 'bold 28px monospace'; g.textAlign = 'center'; g.fillText('0.00', w / 2, 58); });
  const cdm = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.075), new THREE.MeshBasicMaterial({ map: cdt })); cdm.position.z = 0.022; cdg.add(cdm);
  cdg.position.set(-0.95, DESK_Y + 0.55, -0.85); cdg.rotation.y = Math.PI + 0.3; scene.add(cdg);
  world.custDisp = { g: cdg, tex: cdt };
  /* swivel arm for card terminal */
  const arm = new THREE.Group();
  box(0.03, 0.02, 0.28, M(0x333333), 0, 0, 0.1, arm);
  cyl(0.02, 0.02, 0.18, M(0x444444), 8, arm);
  arm.position.set(-0.7, DESK_Y + 0.12, -0.5); scene.add(arm);
  if (termGroup) { /* leave existing pos, visually near arm */ }
  /* coupon slot */
  box(0.16, 0.04, 0.06, M(0x222), 0.42, DESK_Y + 0.04, -0.22, scene);
  const cs = textPanel(0.16, 0.04, 'COUPONS', { bg: '#111', fg: '#ffd400', px: 0.7 }, 128);
  cs.rotation.x = -Math.PI / 2; cs.position.set(0.42, DESK_Y + 0.062, -0.22); scene.add(cs);
  /* lane light pole */
  box(0.04, 1.6, 0.04, M(0x555555), BELT.x + 0.38, 1.5, -2.35, scene);
  const ll = box(0.1, 0.1, 0.1, B(0x22c55e), BELT.x + 0.38, 2.35, -2.35, scene);
  world.lanePole = ll;
  /* pole display */
  const pd = textPanel(0.28, 0.12, 'TILL 3', { bg: '#111', fg: '#7dffb0', px: 0.7 }, 128);
  pd.position.set(BELT.x + 0.38, 2.15, -2.28); scene.add(pd); world.poleDisp = pd;
  /* bag hooks */
  for (let i = 0; i < 3; i++) {
    const h = cyl(0.012, 0.012, 0.1, M(0x888), 8, scene); h.rotation.x = 0.9; h.position.set(0.85, 0.95, -2.3 - i * 0.12);
  }
  /* sweets rack */
  const sw = new THREE.Group();
  box(0.28, 0.5, 0.16, M(0x2a2e33), 0, 0.25, 0, sw);
  const pal = [0xe3203a, 0xffd400, 0x2ab4ea, 0x22c55e, 0xf39200];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) box(0.05, 0.07, 0.03, M(pal[(r + c) % 5]), -0.1 + c * 0.065, 0.12 + r * 0.14, 0.07, sw);
  const sl = textPanel(0.26, 0.06, 'SWEETS', { bg: '#c8102e', fg: '#fff', px: 0.7 }, 128);
  sl.position.set(0, 0.54, 0.09); sw.add(sl);
  sw.position.set(0.95, 0.7, -0.85); scene.add(sw);
  /* notes already in drawer – add a couple more visible when open */
})();

/* ---------- extra 3D buttons (tills + warehouse) + zoom-first ---------- */
function inspectBtnCluster(objs, cid, normal, up) {
  const list = Array.isArray(objs) ? objs.filter(Boolean) : [objs];
  const n = normal || new THREE.Vector3(0, 1, 0);
  const u = up || new THREE.Vector3(0, 0, -1);
  const f = frameInspect(list, n, u);
  if (!f) return;
  CAMZ.cluster = cid;
  inspect3D('btns', f.pos, f.look, f.fov, f.up || u);
  say('🎛️ Tap a labelled button – Back to zoom out', 1800);
}
function nearbyBtns(m, pool, rad) {
  const wp = new THREE.Vector3(); m.updateMatrixWorld(true); m.getWorldPosition(wp);
  const out = [m];
  for (const b of pool) {
    if (b === m) continue;
    const p = new THREE.Vector3(); b.updateMatrixWorld(true); b.getWorldPosition(p);
    if (p.distanceTo(wp) < (rad || 0.42)) out.push(b);
  }
  return out;
}

(function extraTillAndWhButtons() {
  const recs = (TILLBTNS && TILLBTNS.recs) || [];
  const mine = recs.find(r => r.mine) || recs[0];
  const y = DESK_Y + 0.036;
  const g = (mine && mine.group) || scene;
  const extra = [
    ['OPEN', 0x22c55e, () => { if (mine) flipLane(mine); }],
    ['CLEAN', 0x14b8a6, () => { say('🧹 Cleaner called to ' + tillName() + ' – spill kit on the way', 2200); tone(700, 0.1, 'sine', 0.05); }],
    ['PRICE', 0xf59e0b, () => { const it = typeof frontItem === 'function' && frontItem(); say(it ? ('🏷 ' + it.def.name + ' · ' + (it.def.loose ? money(it.def.perKg) + '/kg' : money(it.def.p))) : '🏷 Nothing on the belt to price-check', 2200); }],
    ['STAFF', 0x8b5cf6, () => { if (typeof callSupervisor === 'function') callSupervisor(); else say('🔔 Staff call from ' + tillName(), 1800); }],
    ['REPRINT', 0x111111, () => { const p = playerPrinter(); if (p && p.last) { rcpPrint(p, p.last, { player: true }); say('🧾 Receipt reprinted', 1600); } else if (typeof printReceipt === 'function') printReceipt(); }],
    ['PICKUP', 0x3b82f6, () => { if (isCardOnly()) return say('💷 Card-only till – no cash pickup', 1800); if (typeof openDrawer === 'function') openDrawer(); say('💷 Cash pickup requested – drawer open, wait for a supervisor', 2400); }]
  ];
  extra.forEach((b, i) => {
    const cap = physBtn(-0.20 + (i % 6) * 0.085, y, 0.02, b[1], b[0], b[2], g, TILLBTNS.hits);
    cap.userData.cid = 'till-extra';
  });

  /* warehouse extras on a small panel near the dock */
  const ped = new THREE.Group();
  box(0.55, 0.08, 0.35, M(0x1a1d22), 0, 0.9, 0, ped);
  ped.position.set(-6.4, 0, -39.2); scene.add(ped);
  const whActs = [
    ['CHECK-IN', 0x22c55e, () => { say('📦 Delivery check-in: 4 pallets booked in · bay 2', 2400); tone(880, 0.08, 'sine', 0.05); const sl = textPanel(0.7, 0.2, 'BOOKED IN ✔', { bg: '#14532d', fg: '#fff', px: 0.7 }, 128); sl.position.set(-6.4, 1.6, -39); scene.add(sl); setTimeout(() => scene.remove(sl), 2500); }],
    ['WASTE', 0x84cc16, () => { say('♻️ Waste & recycling: card in baler, food waste bin tagged', 2200); noise(0.2, 0.04); }],
    ['PICK', 0xf59e0b, () => { say('📋 Pick list printed – 8 cases for aisle 4', 2000); const paper = box(0.1, 0.002, 0.04, M(0xf5f0e6), -6.4, 1.05, -39.0, scene); tween(0.35, q => { paper.scale.z = 1 + q * 6; }, () => setTimeout(() => scene.remove(paper), 1600)); noise(0.15, 0.04); }],
    ['LIFT', 0x3b82f6, () => { WHS.lift = !WHS.lift; say(WHS.lift ? '🛗 Cage lift going UP' : '⬇️ Cage lift going DOWN', 1800); const cage = WHS.cage || (WHS.cage = box(0.9, 0.7, 0.7, M(0xf39200), -9.2, 0.4, -38.4, scene)); tween(0.5, q => { cage.position.y = WHS.lift ? 0.4 + q * 1.2 : 1.6 - q * 1.2; }); }],
    ['TEMP', 0x67e8f9, () => { const t1 = (2 + Math.random() * 2).toFixed(1), t2 = (-18 - Math.random() * 2).toFixed(1); say('🌡️ Temp log: chiller ' + t1 + '°C · freezer ' + t2 + '°C  ✔', 2600); }],
    ['PA', 0x8b5cf6, () => { if (typeof tannoy === 'function') tannoy(); else { tone(659, 0.3, 'sine', 0.1); say('📢 “Staff announcement from the warehouse.”', 2200); } }]
  ];
  whActs.forEach((a, i) => {
    const col = i % 2, row = (i / 2) | 0;
    const cap = physBtn(col ? 0.12 : -0.12, 0.96 - row * 0.12, 0.16, a[1], a[0], a[2], ped, WHBTNS.hits, 0.08, 0.05);
    cap.userData.cid = 'wh-extra';
  });
  addI({ pos: V(-6.4, 1.2, -38.8), r: 1.5, prio: 1.6, label: () => 'Warehouse desk 3D controls', use: () => {
    ped.updateMatrixWorld(true);
    const f = frameInspect(ped, new THREE.Vector3(0, 0.2, 1), new THREE.Vector3(0, 1, 0));
    if (f) { CAMZ.cluster = 'wh-extra'; inspect3D('wh', f.pos, f.look, f.fov, f.up); }
  } });
})();

const _hitTill79 = hitTillBtns;
hitTillBtns = function (ray) {
  if (!TILLBTNS.hits.length) return false;
  const hits = ray.intersectObjects(TILLBTNS.hits, false);
  if (!hits.length) return false;
  const m = hits[0].object;
  const cid = m.userData.cid || (m.parent && m.parent.uuid) || 'till';
  if (!CAMZ.on || CAMZ.leaving || CAMZ.cluster !== cid) {
    inspectBtnCluster(nearbyBtns(m, TILLBTNS.hits, 0.45), cid, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    return true;
  }
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
};
const _hitWh79 = hitWhBtns;
hitWhBtns = function (ray) {
  if (!WHBTNS.hits.length) return false;
  const hits = ray.intersectObjects(WHBTNS.hits, false);
  if (!hits.length) return false;
  const m = hits[0].object;
  const cid = m.userData.cid || 'wh';
  if (!CAMZ.on || CAMZ.leaving || (CAMZ.kind !== 'wh' && CAMZ.kind !== 'btns') || (CAMZ.cluster && CAMZ.cluster !== cid)) {
    if (!CAMZ.on || CAMZ.leaving || CAMZ.cluster !== cid) {
      inspectBtnCluster(nearbyBtns(m, WHBTNS.hits, 0.5), cid, new THREE.Vector3(0, 0.2, 1), new THREE.Vector3(0, 1, 0));
      return true;
    }
  }
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
};
const _zoomOut79 = zoomOut3D;
zoomOut3D = function () { CAMZ.cluster = null; return _zoomOut79(); };

/* ---------- store restyle: products in trays, endcaps, floor, aisles 30–49 ---------- */
(function dressShelves() {
  if (aisleInst && aisleInst.bm) aisleInst.bm.visible = false;
  /* products sitting in the orange trays on main gondolas */
  const geo = new THREE.BoxGeometry(0.16, 0.12, 0.1);
  const n = LOW ? 80 : 220;
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
  const dummy = new THREE.Object3D();
  const pal = [0xe3203a, 0xf39200, 0xffd400, 0x2ab4ea, 0x18b85a, 0xffffff, 0x00005f, 0x7b3fa0];
  let i = 0;
  const aislesX = [-8, -4, 0, 4, 8];
  const levels = LOW ? [0.22, 0.82, 1.42] : [0.20, 0.58, 0.96, 1.34, 1.72];
  for (const x of aislesX) for (const side of [-1, 1]) for (const y of levels) {
    for (let z = -25.2; z < -8.6; z += LOW ? 1.35 : 0.95) {
      if (i >= n) break;
      dummy.position.set(x + side * 0.42, y + 0.12, z);
      dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tmpC.setHex(pal[Math.abs((x * 3 + z * 5 + y * 7) | 0) % pal.length]));
      i++;
    }
  }
  mesh.count = i; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; scene.add(mesh);

  /* end-of-aisle promo bays */
  for (const x of aislesX) for (const z of [-7.4, -26.8]) {
    box(1.15, 1.15, 0.7, M(CHARC79), x, 0.58, z, scene);
    box(1.05, 0.04, 0.6, M(ORANGE79), x, 1.18, z, scene);
    for (let k = 0; k < 4; k++) box(0.2, 0.28, 0.18, M(pal[k % pal.length]), x - 0.35 + (k % 2) * 0.4, 0.28 + Math.floor(k / 2) * 0.4, z + 0.1, scene);
    const hd = textPanel(1.0, 0.22, z > -10 ? 'THIS WEEK' : 'SPECIALBUYS', { bg: '#00005f', fg: '#ffd400', px: 0.6 }, 256);
    hd.position.set(x, 1.38, z + (z > -10 ? 0.36 : -0.36)); if (z < -10) hd.rotation.y = Math.PI; scene.add(hd);
  }

  /* floor graphics */
  function decal(w, d, x, z, draw, rot) {
    const t = canvasTex(256, 128, draw);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.92, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; if (rot) m.rotation.z = rot; m.position.set(x, 0.02, z); scene.add(m);
  }
  decal(3.2, 0.9, 0, -6.4, (g, w, h) => { g.fillStyle = '#00005f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd400'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WELCOME', w / 2, h / 2); });
  decal(2.8, 0.7, 8, -12, (g, w, h) => { g.fillStyle = '#00005f'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = 'bold 32px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SPECIALBUYS', w / 2, h / 2); });
  decal(1.6, 0.5, -2, -10, (g, w, h) => { g.fillStyle = '#f39200'; g.beginPath(); g.moveTo(20, h / 2); g.lineTo(w - 40, 10); g.lineTo(w - 40, h - 10); g.closePath(); g.fill(); }, 0);

  /* more hanging signs */
  function hs(txt, x, z, sub) {
    const p = textPanel(2.4, 0.5, txt, { bg: '#111111', fg: '#ffffff', sub: sub || '', subFg: '#ffd400', px: 0.6 }, 512);
    p.position.set(x, 3.2, z); scene.add(p);
  }
  hs('CUPBOARD', -8, -16, 'Tins · Pasta');
  hs('DRINKS', 4, -16, 'Soft drinks · Water');
  hs('SNACKS', -4, -20);

  /* ----- aisles 30–49 (food hall) ----- */
  const lv = LOW ? [0.18, 0.86, 1.56] : [0.16, 0.52, 0.88, 1.24, 1.60];
  const Z0 = -34, Z1 = -16, ZC = (Z0 + Z1) / 2;
  /* recolor leftover light gondola frames in this zone */
  scene.traverse(o => {
    if (!o.isMesh || !o.material || o.material.map) return;
    const p = o.getWorldPosition(new THREE.Vector3());
    if (p.x > -100 && p.x < -62 && p.z > -36 && p.z < -14) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) if (m.color && m.color.getHex() === 0x7a8087) m.color.setHex(CHARC79);
    }
  });
  const trayG = new THREE.BoxGeometry(0.55, 0.07, 0.26);
  const trayM = new THREE.MeshLambertMaterial({ color: 0xc45c26 });
  const trayN = LOW ? 60 : 180;
  const trays = new THREE.InstancedMesh(trayG, trayM, trayN);
  const prod = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.11, 0.09), new THREE.MeshLambertMaterial({ color: 0xffffff }), LOW ? 80 : 240);
  let ti = 0, pi = 0;
  for (let a = 0; a < 10; a++) {
    const x = -98 + a * 3.5;
    for (const side of [-1, 1]) for (const y of lv) {
      for (let z = Z0 + 0.6; z < Z1 - 0.4; z += LOW ? 1.5 : 1.0) {
        if (ti < trayN) { dummy.position.set(x + side * 0.42, y + 0.04, z); dummy.updateMatrix(); trays.setMatrixAt(ti++, dummy.matrix); }
        if (pi < prod.count) { dummy.position.set(x + side * 0.42, y + 0.14, z); dummy.updateMatrix(); prod.setMatrixAt(pi, dummy.matrix); prod.setColorAt(pi, tmpC.setHex(pal[(a + (z | 0) + (y * 3 | 0)) % pal.length])); pi++; }
      }
      /* yellow lip */
      box(0.04, 0.03, Z1 - Z0 - 0.4, M(YELLOW79), x + side * 0.54, y - 0.02, ZC, scene);
    }
    /* hanging boards + end-of-aisle bays */
    const names = ['TINS & JARS', 'PASTA & RICE', 'BREAKFAST', 'CRISPS & NUTS', 'SWEETS & CHOC', 'SOFT DRINKS', 'HOUSEHOLD', 'FREE FROM', 'DAIRY & EGGS', 'FROZEN'];
    const hb = textPanel(2.2, 0.45, names[a], { bg: '#111', fg: '#fff', px: 0.6 }, 256);
    hb.position.set(x + 1.75, 3.15, -15.2); scene.add(hb);
    for (const z of [-15.2, -35.0]) {
      box(1.1, 1.1, 0.65, M(CHARC79), x, 0.55, z, scene);
      box(1.0, 0.04, 0.55, M(ORANGE79), x, 1.12, z, scene);
      const tag = textPanel(0.9, 0.18, 'THIS WEEK', { bg: '#00005f', fg: '#ffd400', px: 0.65 }, 128);
      tag.position.set(x, 1.32, z + (z > -20 ? 0.34 : -0.34)); if (z < -20) tag.rotation.y = Math.PI; scene.add(tag);
    }
  }
  trays.count = ti; scene.add(trays);
  prod.count = pi; if (prod.instanceColor) prod.instanceColor.needsUpdate = true; scene.add(prod);
  /* floor graphic + LEDs + pallets + bins in the food hall */
  decal(4.2, 1.0, -82, -14.2, (g, w, h) => { g.fillStyle = '#00005f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd400'; g.font = 'bold 28px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('AISLES 30–39', w / 2, h / 2); });
  const ledG = new THREE.BoxGeometry(5.5, 0.05, 0.16);
  const ledM = new THREE.MeshBasicMaterial({ color: 0xfffff2 });
  const leds = new THREE.InstancedMesh(ledG, ledM, 12);
  let le = 0;
  for (let z = -18; z > -34; z -= 5) for (const x of [-94, -80, -68]) {
    if (le >= 12) break;
    dummy.position.set(x, (typeof CEIL === 'number' ? Math.min(CEIL, 6.2) : 5.2) - 0.2, z); dummy.updateMatrix(); leds.setMatrixAt(le++, dummy.matrix);
  }
  leds.count = le; scene.add(leds);
  for (const [x, z] of [[-61.5, -18], [-61.5, -30], [-100.5, -20]]) {
    box(1.1, 0.16, 0.9, M(0x8d6e63), x, 0.08, z, scene);
    box(1.0, 0.7, 0.8, M(ORANGE79), x, 0.52, z, scene);
    const pl = textPanel(0.8, 0.16, 'PALLET', { bg: '#00005f', fg: '#fff', px: 0.7 }, 128);
    pl.position.set(x, 0.95, z); scene.add(pl);
  }
  for (const [x, z] of [[-63, -15.5], [-90, -15.5]]) {
    const bin = cyl(0.35, 0.4, 0.7, M(0xf39200), 10, scene); bin.position.set(x, 0.35, z);
    box(0.5, 0.2, 0.5, M(0xe3203a), x, 0.6, z, scene);
  }
})();

/* ---------- label printer: pick a real product ---------- */
function barcodeFor(def, i) { return '20' + String(100000000 + (i || 0) * 97 + (def.p || 0)).slice(-10); }
function ensureLabelUI() {
  if ($('#labCard')) return;
  const d = document.createElement('div'); d.id = 'labCard'; d.className = 'modal';
  d.innerHTML = `<div class="card" style="max-width:420px;max-height:80vh;overflow:auto"><h2>🏷 Print a shelf label</h2>
    <input id="labQ" placeholder="Search products" style="width:100%;margin:6px 0;padding:8px;border-radius:8px;border:1px solid #ccc">
    <div id="labList" style="max-height:46vh;overflow:auto;text-align:left"></div>
    <button id="labX" class="ghost">Cancel</button></div>`;
  document.body.appendChild(d);
  $('#labX').onclick = () => closeModal();
  $('#labQ').oninput = () => renderLabList($('#labQ').value);
}
let LAB_AT = null;
function renderLabList(q) {
  const box = $('#labList'); if (!box) return;
  const s = (q || '').toLowerCase();
  const list = PRODUCTS.filter(p => !s || (p.name || '').toLowerCase().includes(s)).slice(0, 40);
  box.innerHTML = list.map((p, i) => `<button data-i="${PRODUCTS.indexOf(p)}" style="display:block;width:100%;text-align:left;margin:3px 0;padding:8px">
    <b>${p.name}</b><br><small>${p.loose ? money(p.perKg) + '/kg' : money(p.p)} · ${p.cat} · ${barcodeFor(p, PRODUCTS.indexOf(p))}</small></button>`).join('');
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; printShelfLabel(PRODUCTS[+b.dataset.i]); };
}
function openLabelPicker(at) {
  LAB_AT = at || (target && target.pos) || player.pos;
  ensureLabelUI(); renderLabList(''); openModal('labCard');
}
function printShelfLabel(def) {
  closeModal();
  if (!def) return;
  const at = LAB_AT || player.pos;
  const price = def.loose ? money(def.perKg) + '/kg' : money(def.p);
  const bc = barcodeFor(def, PRODUCTS.indexOf(def));
  const lab = textPanel(0.32, 0.12, def.name.split(' ').slice(0, 3).join(' '), { bg: '#ffd400', fg: '#111', sub: price + '  ' + bc, subFg: '#222', px: 0.55 }, 256);
  lab.rotation.x = -Math.PI / 2;
  lab.position.set(at.x, (at.y || 0) + 0.9, at.z);
  /* stand it on the shelf edge facing the aisle */
  lab.rotation.x = 0; lab.position.y = 1.05;
  scene.add(lab);
  tone(2400, 0.04, 'square', 0.06); tone(2400, 0.04, 'square', 0.06, 0.08);
  say('🏷 Printed: ' + def.name + ' · ' + price + ' · ' + bc, 2800);
  if (typeof task === 'function') task('label');
}
const _relabel79 = relabel;
relabel = function (def) {
  /* if carrying the gun, offer the full product list (pre-filtered if we have a def) */
  openLabelPicker(target && target.pos);
  if (def) setTimeout(() => { const q = $('#labQ'); if (q) { q.value = (def.name || '').split(' ')[0]; renderLabList(q.value); } }, 50);
};

/* ---------- close store: lock, empty car park, restock ---------- */
function collectParkedCars() {
  if (world.parkedCars && world.parkedCars.length) return world.parkedCars;
  const cars = [];
  const trol = new Set(world.trolleys || []);
  for (const o of scene.children) {
    if (trol.has(o) || !o.position) continue;
    const z = o.position.z, x = o.position.x;
    if (z > 11 && z < 72 && Math.abs(x) < 54 && o.position.y < 0.4) {
      if (o === SU || (SU && Object.values(SU).indexOf(o) >= 0)) continue;
      cars.push(o);
    }
  }
  /* also overflow CARS.list */
  if (typeof CARS !== 'undefined' && CARS.list) for (const c of CARS.list) if (c.m && cars.indexOf(c.m) < 0) cars.push(c.m);
  world.parkedCars = cars;
  return cars;
}
function emptyCarPark() {
  const cars = collectParkedCars();
  cars.forEach((c, i) => {
    const x0 = c.position.x, z0 = c.position.z;
    setTimeout(() => {
      tween(2.2 + Math.random(), q => { c.position.x = x0 + q * (x0 >= 0 ? 30 : -30); c.position.z = z0 + q * 6; }, () => { c.visible = false; });
    }, i * 40);
  });
  say('🚗 Car park is emptying – shoppers are heading home', 2600);
}
function fillParkedCars() {
  const cars = world.parkedCars || [];
  for (const c of cars) { c.visible = true; }
}
const RESTOCK = { on: false, crew: [], t: 0 };
function startNightRestock() {
  if (RESTOCK.on) return; RESTOCK.on = true; RESTOCK.t = 0;
  const openGaps = () => gaps.filter(g => !g.filled);
  if (!openGaps().length && aisleInst && aisleInst.boxes) {
    for (let k = 0; k < 6; k++) { try { makeGap(randi(0, aisleInst.boxes.length - 1), true); } catch (e) {} }
  }
  const n = LOW ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const p = (typeof buildStaff === 'function') ? buildStaff(pick(['Mo', 'Ali', 'Jo', 'Pat']), -8 - i, -38, 0) : null;
    const mesh = (p && p.mesh) || buildPerson();
    if (!p) { mesh.position.set(-8 - i, 0, -38); scene.add(mesh); }
    const cage = new THREE.Group();
    box(0.7, 1.1, 0.85, M(0x9aa1a8), 0, 0.55, 0, cage);
    box(0.66, 0.05, 0.8, M(0xc45c26), 0, 0.2, 0, cage);
    for (const [x, z] of [[-0.25, 0.35], [0.25, 0.35], [-0.25, -0.35], [0.25, -0.35]]) { const w = cyl(0.08, 0.08, 0.06, M(0x222), 8, cage); w.rotation.z = Math.PI / 2; w.position.set(x, 0.08, z); }
    cage.position.set(mesh.position.x + 0.7, 0, mesh.position.z); scene.add(cage);
    RESTOCK.crew.push({ m: mesh, cage, i, st: 'go', gap: null });
  }
  say('🧱 Night crew: colleagues are bringing cages from the warehouse to fill the gaps', 3200);
}
function updateRestock(dt) {
  if (!RESTOCK.on) return;
  const open = gaps.filter(g => !g.filled);
  for (const c of RESTOCK.crew) {
    if (!c.gap || c.gap.filled) c.gap = open.find(g => !RESTOCK.crew.some(o => o !== c && o.gap === g)) || open[0];
    if (!c.gap) { animLimbs(c.m, false); continue; }
    /* gap has x/z from boxes */
    const b = aisleInst.boxes[c.gap.idx];
    const tx = b ? b[0] : 0, tz = b ? b[2] : -16;
    const dx = tx - c.m.position.x, dz = tz - 0.8 - c.m.position.z, d = Math.hypot(dx, dz);
    if (d > 0.4) {
      const sp = 1.5 * dt; c.m.position.x += dx / d * sp; c.m.position.z += dz / d * sp; c.m.rotation.y = Math.atan2(dx, dz);
      c.cage.position.set(c.m.position.x + Math.sin(c.m.rotation.y) * 0.7, 0, c.m.position.z + Math.cos(c.m.rotation.y) * 0.7);
      animLimbs(c.m, true);
    } else {
      animLimbs(c.m, false);
      if (!c.gap.filled) {
        c.gap.filled = true;
        try {
          const bm = aisleInst.bm, idx = c.gap.idx, boxd = aisleInst.boxes[idx];
          if (bm && boxd) { /* restore instance if scaled down – makeGap likely hid it */ bm.setMatrixAt(idx, bm.instanceMatrix); /* refill via interact if present */ }
        } catch (e) {}
        /* visually pop a box onto the shelf */
        if (b) { const m = box(b[3] || 0.2, b[4] || 0.2, b[5] || 0.2, M(b[6] || 0xf39200), b[0], b[1], b[2], scene); }
        if (typeof task === 'function') task('restock');
      }
      c.gap = null;
    }
  }
  const left = gaps.filter(g => !g.filled).length;
  RESTOCK.t += dt;
  if (left === 0 && RESTOCK.t > 4) {
    /* done – stay in store quietly */
  }
}
function stopNightRestock() {
  RESTOCK.on = false;
  for (const c of RESTOCK.crew) { if (c.cage) scene.remove(c.cage); if (c.m && c.m.parent) { /* staff meshes stay as colleagues */ } }
  RESTOCK.crew = [];
}

const _closeStore79 = closeStore;
closeStore = function () {
  const r = _closeStore79();
  /* also fire immediately-visible bits; full lock happens after the existing delay – hook the end */
  return r;
};
/* when closed flag flips, empty park + restock. Poll in updateMore. */
let _wasClosed79 = !!X.closed;
function onClosedNow() {
  if (typeof PANEL !== 'undefined' && PANEL.state) { PANEL.state.openSign = false; if (PANEL.drawOpenSign) PANEL.drawOpenSign(); }
  X.doorMode = 'locked';
  emptyCarPark();
  startNightRestock();
  /* mega walkers leave too */
  if (typeof MEGA !== 'undefined' && MEGA.walkers) for (const w of MEGA.walkers) { if (w.m) w.tx = 20; }
}
function onOpenedNow() {
  if (typeof PANEL !== 'undefined' && PANEL.state) { PANEL.state.openSign = true; if (PANEL.drawOpenSign) PANEL.drawOpenSign(); }
  fillParkedCars();
  stopNightRestock();
}
if (typeof PANEL !== 'undefined' && PANEL.act) {
  const _act = PANEL.act;
  PANEL.act = function (key) {
    const r = _act(key);
    if (key === 'sign') {
      if (PANEL.state && !PANEL.state.openSign && !X.closed) closeStore();
      if (PANEL.state && PANEL.state.openSign && X.closed) openStore();
    }
    return r;
  };
}

/* ---------- car wash ---------- */
const WASH = { on: false, foam: false, cars: [], t: 0, group: null };
(function buildCarWash() {
  const G = new THREE.Group(); WASH.group = G;
  const x0 = 38, z0 = 38;
  box(4.4, 0.1, 8.5, M(0x3a3e44), 0, 0.05, 0, G);
  box(0.2, 2.4, 8.5, M(0x90caf9), -2.1, 1.3, 0, G); box(0.2, 2.4, 8.5, M(0x90caf9), 2.1, 1.3, 0, G);
  box(4.4, 0.15, 8.5, M(0x1565c0), 0, 2.55, 0, G);
  const sign = textPanel(3.2, 0.5, 'DRIVE-THRU WASH', { bg: '#1565c0', fg: '#fff', px: 0.6 }, 256);
  sign.position.set(0, 2.85, 4.3); G.add(sign);
  WASH.brushes = [];
  for (const x of [-0.7, 0.7]) {
    const br = new THREE.Group();
    cyl(0.08, 0.08, 2.0, M(0x333), 8, br);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const arm = box(0.06, 1.4, 0.06, M(0x1565c0), Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15, br); }
    br.position.set(x, 1.3, 0); G.add(br); WASH.brushes.push(br);
  }
  WASH.foamDrops = [];
  G.position.set(x0, 0, z0); scene.add(G);
  addCol(x0, z0, 4.6, 8.6);
  const ped = new THREE.Group(); box(0.4, 1.1, 0.2, M(0x1a1d22), 0, 0.55, 0, ped);
  ped.position.set(x0 + 2.8, 0, z0 + 2); scene.add(ped);
  const acts = [
    ['START', 0x22c55e, () => { WASH.on = true; say('🚿 Car wash START – drive through!', 2000); }],
    ['FOAM', 0x67e8f9, () => { WASH.foam = !WASH.foam; say(WASH.foam ? '🫧 Foam on' : '🫧 Foam off', 1600); }],
    ['STOP', 0xef4444, () => { WASH.on = false; say('🚿 Car wash stopped', 1600); }]
  ];
  acts.forEach((a, i) => {
    const cap = physBtn(0, 0.95 - i * 0.16, 0.12, a[1], a[0], a[2], ped, WHBTNS.hits, 0.1, 0.05);
    cap.userData.cid = 'wash';
  });
  addI({ pos: V(x0 + 2.8, 1, z0 + 2), r: 1.6, prio: 1.5, label: () => '🚿 Car wash controls', use: () => {
    ped.updateMatrixWorld(true);
    const f = frameInspect(ped, new THREE.Vector3(0, 0.2, 1), new THREE.Vector3(0, 1, 0));
    if (f) { CAMZ.cluster = 'wash'; inspect3D('btns', f.pos, f.look, f.fov, f.up); }
  } });
  /* a resident wash car */
  const car = buildCar(0xeeeeee); car.position.set(x0, 0, z0 - 5.5); scene.add(car); WASH.shuttle = car; WASH.sy = z0 - 5.5;
})();
function updateWash(dt) {
  if (WASH.brushes) for (const b of WASH.brushes) if (WASH.on) b.rotation.y += dt * 4;
  if (WASH.shuttle && WASH.on) {
    WASH.shuttle.position.z += dt * 1.6;
    if (WASH.shuttle.position.z > 38 + 6) WASH.shuttle.position.z = 38 - 5.5;
  }
  if (WASH.foam && WASH.on && WASH.group && !LOW && Math.random() < 0.4) {
    const d = box(0.08, 0.08, 0.08, M(0xeeeeff), 38 + rand(-0.8, 0.8), 1.2 + Math.random(), 38 + rand(-1, 1), scene);
    d.material.transparent = true; d.material.opacity = 0.7;
    tween(0.8, q => { d.position.y -= q * 0.8; d.material.opacity = 0.7 - q * 0.7; }, () => scene.remove(d));
  }
}

/* ---------- ice cream van in sunny weather ---------- */
function iceJingle() {
  if (!settings.sound) return;
  [659, 784, 880, 784, 659, 523, 587, 659].forEach((n, i) => tone(n, 0.14, 'triangle', 0.06, i * 0.15));
}
function updateIceVan() {
  if (!SU || !SU.s_ice) return;
  const h = X.timeMode === 'auto' ? X.tod : { day: 13, sunset: 17.9, night: 22.5 }[X.timeMode] || 13;
  const sunny = (!WX || WX.mode === 'clear' || !WX.target || WX.target === 'clear') && (h >= 9 && h <= 18);
  const owned = !!(X.owned && X.owned.s_ice);
  SU.s_ice.visible = sunny || owned;
  SU._iceSunny = sunny;
}
const _applySU79 = applyStoreUps;
applyStoreUps = function () { _applySU79(); updateIceVan(); };
/* jingle occasionally when visible */
/* buy already exists */

/* ---------- photo mode ---------- */
const PHOTO = { on: false, filter: 0, filters: ['none', 'warm', 'cool', 'mono'] };
function ensurePhotoUI() {
  if ($('#photoBar')) return;
  const b = document.createElement('div'); b.id = 'photoBar';
  b.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:80;display:none;gap:8px;flex-wrap:wrap;justify-content:center';
  b.innerHTML = `<button id="phShot" class="big">📷 Capture</button><button id="phFilt" class="ghost">Filter: none</button><button id="phX" class="ghost">Exit</button>`;
  document.body.appendChild(b);
  const st = document.createElement('style');
  st.textContent = `body.photoMode #hud, body.photoMode #hint, body.photoMode #say, body.photoMode #banner, body.photoMode #annBanner, body.photoMode #idCard, body.photoMode .shiftChip, body.photoMode #clock, body.photoMode #lookHint { display:none !important; }
    body.photoMode canvas.filter-warm { filter: saturate(1.15) sepia(.15) contrast(1.05); }
    body.photoMode canvas.filter-cool { filter: saturate(.9) hue-rotate(12deg) brightness(1.05); }
    body.photoMode canvas.filter-mono { filter: grayscale(1) contrast(1.1); }`;
  document.head.appendChild(st);
  $('#phShot').onclick = () => photoCapture();
  $('#phFilt').onclick = () => { PHOTO.filter = (PHOTO.filter + 1) % PHOTO.filters.length; applyPhotoFilter(); };
  $('#phX').onclick = () => setPhotoMode(false);
}
function applyPhotoFilter() {
  const name = PHOTO.filters[PHOTO.filter];
  const cv = (typeof canvas !== 'undefined' && canvas) || renderer.domElement;
  cv.classList.remove('filter-warm', 'filter-cool', 'filter-mono');
  if (name !== 'none') cv.classList.add('filter-' + name);
  const b = $('#phFilt'); if (b) b.textContent = 'Filter: ' + name;
}
function setPhotoMode(on) {
  ensurePhotoUI();
  PHOTO.on = !!on;
  document.body.classList.toggle('photoMode', PHOTO.on);
  $('#photoBar').style.display = PHOTO.on ? 'flex' : 'none';
  if (PHOTO.on) {
    if (S.mode !== 'walk') { if (typeof setMode === 'function') setMode('walk'); }
    if (typeof setFree === 'function') try { setFree(true); } catch (e) {}
    say('📷 Photo mode – look around, pick a filter, then Capture. HUD is hidden.', 2800);
  } else {
    applyPhotoFilter();
    const cv = (typeof canvas !== 'undefined' && canvas) || renderer.domElement;
    cv.classList.remove('filter-warm', 'filter-cool', 'filter-mono');
    say('📷 Photo mode off', 1400);
  }
  applyPhotoFilter();
}
function photoCapture() {
  try {
    renderer.render(scene, camera);
    const src = renderer.domElement;
    const a = document.createElement('a');
    a.download = 'aldi-' + Date.now() + '.png';
    a.href = src.toDataURL('image/png');
    a.click();
    say('📷 Snapshot saved', 1600); tone(1320, 0.08, 'sine', 0.06);
  } catch (e) { say('📷 Could not save the snapshot', 2000); }
}

/* ---------- save / load ---------- */
function gameState() {
  return {
    ver: 'v7.9', t: Date.now(),
    coins: X.coins, owned: X.owned, equip: X.equip, day: X.day, prog: X.prog, claimed: X.claimed,
    fund: X.fund, life: lifetime, settings,
    music: X.music, xp: X.xp || ((lifetime.served || 0) * 10 + (lifetime.scanned || 0)),
    rank: X.rank || 1, achievements: X.ach || {},
    uniform: X.equip && X.equip.uniform
  };
}
function gameSave(silent) {
  const st = gameState();
  SS('save', st); saveProg(); if (typeof saveSettings === 'function') saveSettings(); SS('life', lifetime); if (typeof saveFund === 'function') saveFund();
  if (!silent) say('💾 Game saved – money, upgrades, rank, uniform and settings', 2400);
}
function gameLoad() {
  const st = LS('save');
  if (!st) return say('💾 No save yet – I’ll auto-save as you play', 2200);
  Object.assign(X, { coins: st.coins ?? X.coins, owned: st.owned || X.owned, equip: st.equip || X.equip, day: st.day || X.day, prog: st.prog || X.prog, claimed: st.claimed || X.claimed, fund: st.fund ?? X.fund, xp: st.xp, rank: st.rank, ach: st.achievements || {} });
  if (st.life) Object.assign(lifetime, st.life);
  if (st.settings) Object.assign(settings, st.settings);
  saveProg(); SS('life', lifetime);
  if (typeof applyStoreUps === 'function') applyStoreUps();
  say('💾 Game loaded', 2000);
  if (typeof updateHUD === 'function') updateHUD();
}
function gameResetAll() {
  try {
    for (const k of Object.keys(localStorage)) if (k.indexOf('till3.') === 0) localStorage.removeItem(k);
  } catch (e) {}
  say('🔄 Save reset – reload the page for a fresh start', 2800);
}
setInterval(() => { if (S && S.started) try { gameSave(true); } catch (e) {} }, 60000);
document.addEventListener('visibilitychange', () => { if (document.hidden && S && S.started) try { gameSave(true); } catch (e) {} });

/* menu buttons */
(function menuSave() {
  const m = $('#mReset');
  if (!m || $('#mSave')) return;
  const s = document.createElement('button'); s.id = 'mSave'; s.className = 'ghost'; s.textContent = 'Save game 💾'; s.onclick = () => gameSave();
  const l = document.createElement('button'); l.id = 'mLoad'; l.className = 'ghost'; l.textContent = 'Load game'; l.onclick = () => gameLoad();
  const r = document.createElement('button'); r.id = 'mResetAll'; r.className = 'ghost'; r.textContent = 'Reset saved game'; r.onclick = () => gameResetAll();
  const p = document.createElement('button'); p.id = 'mPhoto'; p.className = 'ghost'; p.textContent = '📷 Photo mode'; p.onclick = () => { closeModal(); setPhotoMode(true); };
  m.parentNode.insertBefore(s, m);
  m.parentNode.insertBefore(l, m);
  m.parentNode.insertBefore(r, m);
  m.parentNode.insertBefore(p, m);
})();

/* ---------- sit-here on every staffed till ---------- */
(function bindSitTills() {
  const recs = (TILLBTNS && TILLBTNS.recs) ? TILLBTNS.recs.slice() : [];
  if (typeof TOWN !== 'undefined' && TOWN.tills) for (const t of TOWN.tills) recs.push({ x: t.x, z: t.z, n: t.n, town: true, rec: t });
  const seen = new Set();
  for (const rec of recs) {
    const k = rec.n + '@' + (rec.x || 0) + ',' + (rec.z || 0);
    if (seen.has(k)) continue; seen.add(k);
    if (rec.mine) {
      addI({ pos: V(0.05, 1, 1.1), r: 1.4, prio: 0.4, label: () => S.mode === 'walk' ? '🪑 Sit at Till 3 · CASH & CARD' : null, use: () => sitTill({ n: TILL_NO, x: 0, z: 0, mine: true }) });
      continue;
    }
    addI({ pos: V(rec.x + (rec.town ? 0 : 0.05), 1, (rec.z || 0) + (rec.town ? 0.9 : 0.7)), r: 1.5, prio: 2.2,
      label: () => '🪑 Sit here / Use till ' + rec.n + ' · ' + tillTypeText(tillTypeOf(rec.n)),
      use: () => sitTill(rec) });
  }
  if (typeof openTownTill === 'function') openTownTill = function (rec) { sitTill({ x: rec.x, z: rec.z, n: rec.n, town: true, rec: rec }); };
})();

/* layout follows ACTIVE till */
{
  const _layout79 = layout;
  layout = function () {
    if (CAMZ && CAMZ.on && !CAMZ.leaving) {
      camera.aspect = innerWidth / Math.max(1, innerHeight);
      renderer.setSize(innerWidth, innerHeight, false);
      camera.updateProjectionMatrix();
      return;
    }
    _layout79();
    if (ACTIVE && (ACTIVE.x || ACTIVE.z) && S.mode !== 'walk') {
      /* _layout79 may already have added TOWN.sit; we cleared TOWN.sit in sitTill */
      camera.position.x += ACTIVE.x; camera.position.z += ACTIVE.z;
      camTarget.x += ACTIVE.x; camTarget.z += ACTIVE.z;
      camera.lookAt(camTarget);
    }
  };
}

/* toolbox extras */
{
  const _x = extraCtrlRows;
  extraCtrlRows = row => _x(row) +
    row('📷 Photo mode', `<button data-c="photo">OPEN</button>`) +
    row('📻 Radio station', `<button data-c="rsta">${RADIO.name[RADIO.sta]}</button>`) +
    row('📻 Radio volume', `<button data-c="rvol">${Math.round(RADIO.vol * 100)}%</button>`);
  const tab = document.getElementById('tabCtrl');
  if (tab) tab.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c === 'photo') { closeModal(); setPhotoMode(true); }
    if (b.dataset.c === 'rsta') { radioStation(); if (typeof renderCtrl === 'function') renderCtrl(); }
    if (b.dataset.c === 'rvol') { radioVol(RADIO.vol >= 1 ? -0.8 : 0.2); if (typeof renderCtrl === 'function') renderCtrl(); }
  });
}

/* update hook */
{
  const _um = updateMore;
  updateMore = function (dt) {
    _um(dt);
    updateWash(dt);
    updateRestock(dt);
    updateIceVan();
    if (RADIO.on) {
      RADIO.nextDj -= dt;
      if (RADIO.nextDj <= 0) { RADIO.nextDj = rand(40, 80); if (S.mode !== 'walk' || Math.random() < 0.5) say('📻 ' + pick(DJ_LINES), 2800); radioBeep(); }
    }
    if (!!X.closed !== _wasClosed79) {
      if (X.closed) onClosedNow(); else onOpenedNow();
      _wasClosed79 = !!X.closed;
    }
    if (world.custDisp && world.custDisp.tex && S.mode !== 'walk') {
      const c = current(); const tot = c ? (typeof custTotal === 'function' ? custTotal(c) : 0) : 0;
      const g = world.custDisp.tex.userData.g, cv = world.custDisp.tex.userData.canvas;
      if (g) { g.fillStyle = '#111'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#7dffb0'; g.font = 'bold 28px monospace'; g.textAlign = 'center'; g.fillText(money(tot), cv.width / 2, 58); world.custDisp.tex.needsUpdate = true; }
    }
    if (SU && SU.s_ice && SU.s_ice.visible && SU._iceSunny && !SU._jingleT) SU._jingleT = 8;
    if (SU && SU.s_ice && SU.s_ice.visible) {
      SU._jingleT = (SU._jingleT || 12) - dt;
      if (SU._jingleT <= 0) { SU._jingleT = 18; if (Math.hypot((player.pos.x + 17), (player.pos.z - 67)) < 40) iceJingle(); }
    }
  };
}

Object.assign(window.__game, {
  VERSION, ACTIVE, sitTill, tillTypeOf, tillName, rcpLive, playerPrinter, setPhotoMode, photoCapture, PHOTO,
  gameSave, gameLoad, gameResetAll, RADIO, setMusic, WASH, RESTOCK, startNightRestock, emptyCarPark, openLabelPicker, printShelfLabel,
  maybeAgeCheck, inspectBtnCluster
});

/* =====================================================================
   v7.9.1 — promotion ladder, till chat, trolley race, locker, achievements,
   button-zoom framing fix, aisles 30–49 both sides stocked (incl. low mode)
   ===================================================================== */
for (const id of ['#verLabel', '#verLabel2']) { const el = $(id); if (el) el.textContent = VERSION; }

/* ---------- CSS: rank, chat, toasts, locker ---------- */
(function inject791css() {
  if ($('#css791')) return;
  const s = document.createElement('style'); s.id = 'css791';
  s.textContent = `
  #rankChip{border-bottom-color:#ffd400;cursor:pointer}
  #rankChip b{font-size:12px}
  #achToast{position:fixed;top:72px;left:50%;transform:translateX(-50%) translateY(-20px);background:rgba(11,31,92,.94);color:#fff;border-radius:14px;padding:10px 16px;z-index:90;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s;box-shadow:0 6px 20px rgba(0,0,0,.35);border-bottom:3px solid #ffd400;font-weight:700;text-align:center;max-width:86vw}
  #achToast.on{opacity:1;transform:translateX(-50%) translateY(0)}
  #achToast small{display:block;font-weight:500;opacity:.85;margin-top:2px}
  #chatBubble{position:fixed;left:10px;right:10px;bottom:96px;z-index:40;background:#fff;color:#111;border-radius:16px;padding:10px 12px 8px;box-shadow:0 6px 20px rgba(0,0,0,.25);display:none;border:2px solid #00005f}
  #chatBubble.on{display:block}
  #chatBubble .who{font-weight:800;color:#00005f;font-size:12px;margin-bottom:4px}
  #chatBubble .q{font-size:15px;margin:0 0 8px}
  #chatBubble .opts{display:flex;flex-direction:column;gap:6px}
  #chatBubble .opts button{text-align:left;background:#f4f6fb;border:0;border-radius:10px;padding:8px 10px;font:inherit;font-weight:700;color:#0b1f5c}
  #chatHappy{position:absolute;top:8px;right:12px;font-size:18px}
  #raceHud{position:fixed;top:118px;left:50%;transform:translateX(-50%);z-index:45;background:rgba(11,31,92,.9);color:#fff;border-radius:12px;padding:6px 14px;font-weight:800;display:none;border-bottom:3px solid #f39200;white-space:nowrap}
  #raceHud.on{display:block}
  .achList{text-align:left;max-height:50vh;overflow:auto}
  .achList .row{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #eee}
  .achList .row.off{opacity:.45}
  .achList .ic{font-size:22px;width:28px;text-align:center}
  `;
  document.head.appendChild(s);
})();

/* ---------- promotion ladder ---------- */
const RANKS = [
  { id: 0, name: 'Colleague', xp: 0, unlock: 'Starter role – you’re on the checkouts.' },
  { id: 1, name: 'Senior Colleague', xp: 60, unlock: 'Bonus 🪙 on every sale.' },
  { id: 2, name: 'Store Supervisor', xp: 180, unlock: 'Age-check bonus and a navy lanyard option.' },
  { id: 3, name: 'Assistant Manager', xp: 400, unlock: 'Green and red fleeces unlocked in your locker.' },
  { id: 4, name: 'Store Manager', xp: 750, unlock: 'All uniforms, gold badge trim and a trophy.' }
];
X.xp = X.xp || 0; X.rank = X.rank || 0;
function rankOf(xp) { let r = 0; for (const k of RANKS) if (xp >= k.xp) r = k.id; return r; }
function rankName(i) { return (RANKS[i] || RANKS[0]).name; }
function ensureRankChip() {
  if ($('#rankChip')) return $('#rankChip');
  const el = document.createElement('div');
  el.id = 'rankChip'; el.className = 'chip'; el.title = 'Your rank and XP';
  el.innerHTML = '🏅 <b id="sRank">Colleague</b><small id="sXp">0 XP</small>';
  const chips = document.querySelector('#hud .chips');
  if (chips) chips.appendChild(el);
  el.onclick = () => showRankCard();
  return el;
}
function refreshRankHUD() {
  ensureRankChip();
  const r = RANKS[X.rank] || RANKS[0], next = RANKS[X.rank + 1];
  const sr = $('#sRank'), sx = $('#sXp');
  if (sr) sr.textContent = r.name;
  if (sx) sx.textContent = next ? (X.xp + ' / ' + next.xp + ' XP') : (X.xp + ' XP');
  const sm = document.querySelector('#idCard .icBody small');
  if (sm) sm.textContent = r.name;
}
function showRankCard() {
  const r = RANKS[X.rank] || RANKS[0], next = RANKS[X.rank + 1];
  const body = RANKS.map(k => `<div class="row ${k.id === X.rank ? '' : (k.id < X.rank ? '' : 'off')}"><span class="ic">${k.id === X.rank ? '🏅' : (k.id < X.rank ? '✅' : '🔒')}</span><div><b>${k.name}</b> · ${k.xp} XP<br><small>${k.unlock}</small></div></div>`).join('');
  showInfo('🏅 ' + r.name, `<p>You have <b>${X.xp} XP</b>${next ? ' · next: ' + next.name + ' at ' + next.xp + ' XP' : ' · top of the ladder!'}</p><div class="achList">${body}</div>`);
}
function addXP(n, why) {
  if (!n) return;
  X.xp = Math.max(0, (X.xp || 0) + n);
  const was = X.rank || 0, now = rankOf(X.xp);
  if (now > was) {
    X.rank = now;
    const r = RANKS[now];
    say('🏅 Promoted to ' + r.name + '! ' + r.unlock, 3600);
    tone(880, 0.1, 'sine', 0.08); tone(1174, 0.12, 'sine', 0.08, 0.12); tone(1568, 0.2, 'sine', 0.1, 0.24);
    applyUniform();
    if (now >= 1) unlockAch('senior');
    if (now >= 4) unlockAch('manager');
  }
  refreshRankHUD();
}
const _finishScan791 = finishScan;
finishScan = function (it, name, price) {
  const r = _finishScan791(it, name, price);
  try { addXP(1); unlockAch('firstscan'); if ((lifetime.scanned || S.stats.scanned) >= 40) unlockAch('scan40'); if ((lifetime.scanned || 0) >= 100) unlockAch('scan100'); } catch (e) {}
  return r;
};
const _completeSale791 = completeSale;
completeSale = function (c) {
  const r = _completeSale791(c);
  try {
    addXP(8);
    if ((X.rank || 0) >= 1) addCoins(1);
    unlockAch('firstsale');
    const n = lifetime.served || S.stats.served || 0;
    if (n >= 10) unlockAch('serve10');
    if (n >= 50) unlockAch('serve50');
    if (c && (c.happy || 0) >= 8) unlockAch('happycust');
  } catch (e) {}
  return r;
};
const _task791 = task;
task = function (id, n) {
  const r = _task791(id, n);
  try { addXP(3); if (id === 'bag') unlockAch('baglife'); if (id === 'restock') unlockAch('restock5'); if (id === 'label') unlockAch('label'); if (id === 'close') unlockAch('closed'); } catch (e) {}
  return r;
};

/* ---------- achievements ---------- */
const ACHDEFS = [
  { id: 'firstscan', name: 'First beep', desc: 'Scan your first item', icon: '🔔' },
  { id: 'firstsale', name: 'First customer', desc: 'Serve someone at the till', icon: '🙂' },
  { id: 'serve10', name: 'Queue buster', desc: 'Serve 10 customers', icon: '⚡' },
  { id: 'serve50', name: 'Checkout legend', desc: 'Serve 50 customers', icon: '🏆' },
  { id: 'scan40', name: 'Beep beep', desc: 'Scan 40 items', icon: '🛒' },
  { id: 'scan100', name: 'Scan sprint', desc: 'Scan 100 items', icon: '🚀' },
  { id: 'baglife', name: 'Bag for Life', desc: 'Sell a Bag for Life', icon: '🛍' },
  { id: 'restock5', name: 'Night owl', desc: 'Restock shelf gaps', icon: '🧱' },
  { id: 'label', name: 'Price perfect', desc: 'Print a shelf-edge label', icon: '🏷' },
  { id: 'ageok', name: 'Challenge 25', desc: 'Get an age check right', icon: '🔞' },
  { id: 'anytill', name: 'Any till will do', desc: 'Sit at a till that isn’t Till 3', icon: '🪑' },
  { id: 'closed', name: 'Goodnight shop', desc: 'Close the store for the night', icon: '🌙' },
  { id: 'chat', name: 'Friendly face', desc: 'Chat with a customer at the till', icon: '💬' },
  { id: 'happycust', name: 'Made their day', desc: 'Finish a sale with a very happy customer', icon: '😄' },
  { id: 'race', name: 'Trolley ace', desc: 'Finish a lap of the trolley race', icon: '🏎️' },
  { id: 'photo', name: 'Say cheese', desc: 'Open photo mode', icon: '📷' },
  { id: 'locker', name: 'Kit check', desc: 'Open your uniform locker', icon: '👕' },
  { id: 'senior', name: 'Moving up', desc: 'Reach Senior Colleague', icon: '🏅' },
  { id: 'manager', name: 'The boss', desc: 'Reach Store Manager', icon: '⭐' },
  { id: 'hands', name: 'Fresh hands', desc: 'Wash your hands in the staff room', icon: '🧼' }
];
X.ach = X.ach || {};
function unlockAch(id) {
  if (!id || X.ach[id]) return;
  const d = ACHDEFS.find(a => a.id === id); if (!d) return;
  X.ach[id] = { t: Date.now() };
  showAchToast(d);
  placeTrophies();
  try { gameSave(true); } catch (e) {}
}
function showAchToast(d) {
  let el = $('#achToast');
  if (!el) { el = document.createElement('div'); el.id = 'achToast'; document.body.appendChild(el); }
  el.innerHTML = d.icon + ' Achievement unlocked: ' + d.name + '<small>' + d.desc + '</small>';
  el.classList.add('on');
  clearTimeout(showAchToast.t); showAchToast.t = setTimeout(() => el.classList.remove('on'), 3200);
  tone(1200, 0.08, 'sine', 0.07); tone(1600, 0.12, 'sine', 0.07, 0.1);
}
function renderAchList() {
  const n = ACHDEFS.filter(a => X.ach[a.id]).length;
  return `<p><b>${n} / ${ACHDEFS.length}</b> trophies</p><div class="achList">` + ACHDEFS.map(a => {
    const on = !!X.ach[a.id];
    return `<div class="row ${on ? '' : 'off'}"><span class="ic">${on ? a.icon : '▫️'}</span><div><b>${a.name}</b><br><small>${a.desc}</small></div></div>`;
  }).join('') + '</div>';
}
function openAchMenu() {
  if (typeof showInfo === 'function') showInfo('🏆 Achievements', renderAchList());
  else say('🏆 ' + ACHDEFS.filter(a => X.ach[a.id]).length + ' / ' + ACHDEFS.length + ' trophies');
}
/* trophy shelf in the (shop-floor) staff room */
const TROPHY = { slots: [], g: null };
(function buildTrophyShelf() {
  const g = new THREE.Group(); TROPHY.g = g;
  box(1.8, 0.06, 0.28, M(0x6d4c41), 0, 1.15, 0, g);
  box(1.8, 0.06, 0.28, M(0x6d4c41), 0, 1.55, 0, g);
  box(0.08, 1.2, 0.28, M(0x5d4037), -0.88, 1.15, 0, g);
  box(0.08, 1.2, 0.28, M(0x5d4037), 0.88, 1.15, 0, g);
  const sign = textPanel(1.2, 0.18, 'TROPHY SHELF', { bg: '#00005f', fg: '#ffd400', px: 0.65 }, 256);
  sign.position.set(0, 1.85, 0.02); g.add(sign);
  g.position.set(6.4, 0, -34.6); g.rotation.y = Math.PI; scene.add(g);
  addI({ pos: V(6.4, 1.3, -34.1), r: 1.5, prio: 1.2, label: () => '🏆 Trophy shelf – ' + ACHDEFS.filter(a => X.ach[a.id]).length + '/' + ACHDEFS.length, use: () => openAchMenu() });
  ACHDEFS.forEach((a, i) => {
    const row = i < 10 ? 1.22 : 1.62, col = (i % 10) - 4.5;
    const cup = new THREE.Group();
    const c = box(0.07, 0.08, 0.07, M(0xffd400), 0, 0.08, 0, cup);
    const stem = cyl(0.015, 0.02, 0.06, M(0xffd400), 8, cup); stem.position.y = 0.03;
    cup.position.set(col * 0.16, row, 0.02); cup.visible = false; g.add(cup);
    TROPHY.slots.push({ id: a.id, mesh: cup });
  });
  placeTrophies();
})();
function placeTrophies() {
  for (const s of TROPHY.slots) s.mesh.visible = !!(X.ach && X.ach[s.id]);
}

/* hooks for a few more achievements */
const _sitTill791 = typeof sitTill === 'function' ? sitTill : null;
if (_sitTill791) {
  sitTill = function (rec) {
    const r = _sitTill791(rec);
    if (rec && rec.n && rec.n !== TILL_NO) unlockAch('anytill');
    return r;
  };
}
const _setPhoto791 = typeof setPhotoMode === 'function' ? setPhotoMode : null;
if (_setPhoto791) {
  setPhotoMode = function (on) { const r = _setPhoto791(on); if (on) unlockAch('photo'); return r; };
}
const _resolveAge791 = typeof resolveAge === 'function' ? resolveAge : null;
if (_resolveAge791) {
  resolveAge = function (ok) {
    const c = typeof AGEC !== 'undefined' ? AGEC : null;
    const legal = c && c.idAge >= 18;
    const r = _resolveAge791(ok);
    if ((ok && legal) || (!ok && c && !legal)) unlockAch('ageok');
    return r;
  };
}

/* ---------- till chat (kid-friendly bubbles) ---------- */
const CHATS = [
  { q: 'Have you got any batteries today?', opts: [
    { t: 'Yes – aisle 4, halfway down!', h: 2 },
    { t: 'I’ll ask a colleague to show you.', h: 1 },
    { t: 'Sorry, I’m not sure!', h: 0 }
  ] },
  { q: 'The mince pies smell amazing. Are they still warm?', opts: [
    { t: 'Fresh from the bakery this morning!', h: 2 },
    { t: 'There are plenty left in the middle aisle.', h: 1 }
  ] },
  { q: 'You’re really quick! Do you practise at home?', opts: [
    { t: 'Ha, only at work – thank you!', h: 2 },
    { t: 'Just doing my best today.', h: 1 }
  ] },
  { q: 'Where do the trolleys go when we’re done?', opts: [
    { t: 'The trolley shelter by the entrance – thanks!', h: 2 },
    { t: 'Just leave it in a bay and we’ll collect it.', h: 1 }
  ] },
  { q: 'Can I have a Bag for Life please?', opts: [
    { t: 'Of course – 65p, I’ll add one now.', h: 2, bag: true },
    { t: 'We have them right here if you’d like one.', h: 1 }
  ] },
  { q: 'Is it going to rain later? I left my coat in the car.', opts: [
    { t: 'Looks all right for now – you’ll be fine!', h: 1 },
    { t: 'Fingers crossed it stays dry for you.', h: 1 }
  ] },
  { q: 'My little one loves the toys. Are they in the middle aisle?', opts: [
    { t: 'Specialbuys is the middle aisle – have a look!', h: 2 },
    { t: 'Toys are that way – I’ll point it out.', h: 1 }
  ] }
];
const CHAT = { on: false, t: 8, happy: 5 };
function ensureChatUI() {
  if ($('#chatBubble')) return;
  const d = document.createElement('div'); d.id = 'chatBubble';
  d.innerHTML = '<div class="who">Customer</div><div id="chatHappy">🙂</div><p class="q" id="chatQ"></p><div class="opts" id="chatOpts"></div>';
  document.body.appendChild(d);
}
function chatFace(h) { return h >= 8 ? '😄' : h >= 5 ? '🙂' : h >= 3 ? '😐' : '😟'; }
function hideChat() { const el = $('#chatBubble'); if (el) el.classList.remove('on'); CHAT.on = false; }
function openTillChat(force) {
  const c = current();
  if (!c || c.phase === 'leaving' || S.mode === 'walk' || S.modal) { hideChat(); return; }
  if (c.chatted && !force) return;
  ensureChatUI();
  c.happy = c.happy == null ? 5 : c.happy;
  const topic = pick(CHATS);
  CHAT.cur = topic; CHAT.cust = c; CHAT.on = true; c.chatted = true;
  $('#chatQ').textContent = '“' + topic.q + '”';
  $('#chatHappy').textContent = chatFace(c.happy);
  const box = $('#chatOpts'); box.innerHTML = '';
  topic.opts.forEach((o, i) => {
    const b = document.createElement('button'); b.textContent = o.t;
    b.onclick = ev => { ev.preventDefault(); replyChat(o); };
    box.appendChild(b);
  });
  $('#chatBubble').classList.add('on');
}
function replyChat(o) {
  const c = CHAT.cust || current();
  hideChat();
  if (!c) return;
  c.happy = Math.max(0, Math.min(10, (c.happy || 5) + (o.h || 0)));
  CHAT.happy = c.happy;
  if (o.bag && typeof addManualLine === 'function') addManualLine('Bag for Life', 65);
  say('You: “' + o.t + '”  ' + chatFace(c.happy), 2600);
  tone(o.h >= 2 ? 880 : 520, 0.08, 'sine', 0.05);
  unlockAch('chat');
  addXP(1);
}
/* wash-hands achievement (existing sink use is already there; wrap say? hook after) – also kick chat while scanning */

/* ---------- trolley racing ---------- */
const RACE = { on: false, t: 0, i: 0, best: X.bestLap || 0, gates: [], ai: [], hud: null, trolley: null };
(function buildRaceCourse() {
  const path = [
    [8, 18], [16, 22], [22, 28], [20, 38], [10, 44], [-2, 42], [-8, 32], [-4, 22], [8, 18]
  ];
  RACE.path = path;
  const g = new THREE.Group();
  /* start banner */
  box(0.08, 2.4, 0.08, M(0x333), -0.2, 1.2, 17.4, g);
  box(0.08, 2.4, 0.08, M(0x333), 4.2, 1.2, 17.4, g);
  const ban = textPanel(4.2, 0.45, 'TROLLEY RACE', { bg: '#f39200', fg: '#00005f', sub: 'Best lap on the board', subFg: '#fff', px: 0.55 }, 512);
  ban.position.set(2.0, 2.35, 17.4); ban.rotation.y = Math.PI; if (ban.material) ban.material.side = THREE.DoubleSide; g.add(ban);
  const line = box(4.2, 0.02, 0.3, M(0xffffff), 2.0, 0.03, 17.6, g);
  /* cones along the path */
  path.forEach((p, i) => {
    if (i === path.length - 1) return;
    const nx = path[i + 1][0] - p[0], nz = path[i + 1][1] - p[1], len = Math.hypot(nx, nz) || 1;
    const px = -nz / len * 1.1, pz = nx / len * 1.1;
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 8), new THREE.MeshLambertMaterial({ color: s > 0 ? 0xf39200 : 0xffffff }));
      cone.position.set(p[0] + px * s, 0.25, p[1] + pz * s); g.add(cone);
    }
    RACE.gates.push({ x: p[0], z: p[1], i });
  });
  scene.add(g);
  addI({ pos: V(2, 1, 17.2), r: 2.2, prio: 2, label: () => RACE.on ? '🏎️ Racing! Next gate ' + (RACE.i + 1) : '🏎️ Trolley race – start a lap', use: () => startRace() });
  /* AI racers */
  for (let k = 0; k < 2; k++) {
    const p = buildPerson();
    const t = (typeof buildTrolley === 'function') ? buildTrolley() : box(0.4, 0.4, 0.6, M(0xc0c0c0), 0, 0.3, 0.5, p);
    if (t && t !== p) { t.position.set(0, 0, 0.7); p.add(t); }
    const start = path[k + 1];
    p.position.set(start[0] + (k ? 0.6 : -0.6), 0, start[1]);
    scene.add(p);
    RACE.ai.push({ m: p, i: k + 1, sp: 1.4 + k * 0.25, t: 0 });
  }
})();
function ensureRaceHud() {
  if ($('#raceHud')) return;
  const d = document.createElement('div'); d.id = 'raceHud'; document.body.appendChild(d);
}
function startRace() {
  if (S.mode !== 'walk' && typeof setMode === 'function') setMode('walk');
  S.mode = 'walk';
  RACE.on = true; RACE.t = 0; RACE.i = 0;
  player.pos.x = 2; player.pos.z = 16.4; player.yaw = 0;
  if (typeof teleport === 'function') teleport(2, 16.4, 0, -0.05);
  else if (window.__game && __game.teleport) __game.teleport(2, 16.4, 0, -0.05);
  ensureRaceHud(); $('#raceHud').classList.add('on');
  say('🏎️ Go! Push your trolley through the cones – beat your best lap' + (RACE.best ? ' (' + RACE.best.toFixed(2) + 's)' : '') + '!', 2800);
  tone(660, 0.1, 'square', 0.06); tone(880, 0.12, 'square', 0.06, 0.15);
}
function endRace(ok) {
  RACE.on = false;
  const el = $('#raceHud'); if (el) el.classList.remove('on');
  if (!ok) return say('🏎️ Race cancelled', 1600);
  const t = RACE.t;
  const best = !RACE.best || t < RACE.best;
  if (best) { RACE.best = t; X.bestLap = t; }
  say(best ? ('🏎️ New best lap: ' + t.toFixed(2) + 's! 🏆') : ('🏎️ Lap: ' + t.toFixed(2) + 's · best ' + RACE.best.toFixed(2) + 's'), 3200);
  unlockAch('race'); addXP(6); if (best) addCoins(3);
  tone(880, 0.1, 'sine', 0.07); tone(1320, 0.18, 'sine', 0.08, 0.12);
  try { gameSave(true); } catch (e) {}
}
function updateRace(dt) {
  /* AI always cruise the loop */
  for (const a of RACE.ai) {
    const p0 = RACE.path[a.i % RACE.path.length], p1 = RACE.path[(a.i + 1) % RACE.path.length];
    const dx = p1[0] - a.m.position.x, dz = p1[1] - a.m.position.z, d = Math.hypot(dx, dz);
    const sp = a.sp * dt;
    if (d <= sp) { a.m.position.x = p1[0]; a.m.position.z = p1[1]; a.i++; }
    else { a.m.position.x += dx / d * sp; a.m.position.z += dz / d * sp; a.m.rotation.y = Math.atan2(dx, dz); }
    if (typeof animLimbs === 'function') animLimbs(a.m, true);
  }
  if (!RACE.on) return;
  RACE.t += dt;
  const el = $('#raceHud');
  if (el) el.textContent = '🏎️ ' + RACE.t.toFixed(2) + 's  ·  gate ' + (RACE.i + 1) + '/' + (RACE.gates.length) + (RACE.best ? '  ·  best ' + RACE.best.toFixed(2) + 's' : '');
  const g = RACE.gates[RACE.i];
  if (g && Math.hypot(player.pos.x - g.x, player.pos.z - g.z) < 2.2) {
    RACE.i++;
    tone(900 + RACE.i * 40, 0.05, 'square', 0.04);
    if (RACE.i >= RACE.gates.length) endRace(true);
  }
}

/* ---------- uniform locker ---------- */
X.equip = X.equip || {};
X.equip.badge = X.equip.badge || 'DOMINIK';
X.equip.lanyard = X.equip.lanyard || 'navy';
X.equip.hatKind = X.equip.hatKind || (X.equip.hat !== false && X.owned && X.owned.hat ? 'santa' : 'none');
const FLEECES = [
  { id: 'u_blue', name: 'Blue fleece', col: 0x1f3f9a, rank: 0 },
  { id: 'u_navy', name: 'Navy fleece', col: 0x00005f, rank: 0 },
  { id: 'u_green', name: 'Green fleece', col: 0x1b7a3a, rank: 3 },
  { id: 'u_red', name: 'Red fleece', col: 0xb71c1c, rank: 3 },
  { id: 'u_purple', name: 'Purple fleece', col: 0x6a1b9a, rank: 4 },
  { id: 'u_black', name: 'Black fleece', col: 0x222222, rank: 4 }
];
const LANY = { navy: 0x00005f, orange: 0xf39200, yellow: 0xffd400, red: 0xc8102e, black: 0x111111 };
function ensureFleeceMat() {
  if (world.playerFleece) return world.playerFleece;
  const mat = new THREE.MeshLambertMaterial({ color: 0x1f3f9a });
  world.playerFleece = mat;
  if (cashierMesh && cashierMesh.userData.body) {
    cashierMesh.userData.body.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.color) return;
      const h = o.material.color.getHex();
      if (h === 0x1f3f9a || h === 0x00005f) o.material = mat;
    });
  }
  return mat;
}
function ensureHats() {
  if (!world.beanie && cashierMesh && cashierMesh.userData.body) {
    const h = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0x00005f));
    cap.position.y = 0.02; h.add(cap);
    const brim = cyl(0.14, 0.14, 0.03, M(0x00005f), 12, h); brim.position.y = 0.01;
    h.position.set(0, 1.36, -0.02); cashierMesh.userData.body.add(h); world.beanie = h; h.visible = false;
  }
}
function ensureBadge() {
  if (world.playerBadge || !cashierMesh || !cashierMesh.userData.body) return;
  const t = canvasTex(128, 64, () => {});
  world.badgeTex = t;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.045), new THREE.MeshBasicMaterial({ map: t }));
  m.position.set(0.12, 0.95, 0.12); cashierMesh.userData.body.add(m);
  world.playerBadge = m;
}
function paintBadge() {
  ensureBadge();
  if (!world.badgeTex) return;
  const cv = world.badgeTex.userData.canvas, g = world.badgeTex.userData.g, W = cv.width, H = cv.height;
  const gold = (X.rank || 0) >= 4;
  g.fillStyle = gold ? '#ffd400' : '#ffffff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#00005f'; g.fillRect(4, 4, W - 8, H - 8);
  g.fillStyle = gold ? '#ffd400' : '#fff';
  g.font = 'bold 18px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText((X.equip.badge || 'DOMINIK').slice(0, 12), W / 2, H * 0.4);
  g.font = '11px Arial'; g.fillText(rankName(X.rank || 0), W / 2, H * 0.72);
  world.badgeTex.needsUpdate = true;
  const b = document.querySelector('#idCard .icBody b'); if (b) b.textContent = X.equip.badge || 'DOMINIK';
  const sm = document.querySelector('#idCard .icBody small'); if (sm) sm.textContent = rankName(X.rank || 0);
}
function colorLanyard() {
  const hex = LANY[X.equip.lanyard] || LANY.navy;
  function paint(root) {
    if (!root) return;
    root.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.color) return;
      const h = o.material.color.getHex();
      if (h === 0x0b1f5c || h === 0x00005f || h === 0x1f4fbf || h === 0xf39200 || h === 0xffd400 || h === 0xc8102e || h === 0x111111) {
        /* strap-like thin pieces only */
        if (o.geometry && o.geometry.parameters && (o.geometry.parameters.width < 0.03 || o.geometry.parameters.depth < 0.01 || o.geometry.parameters.height < 0.15)) {
          o.material = o.material.color ? o.material : o.material;
        }
      }
    });
  }
  /* dedicated strap refs if we tagged them; else tint obvious navy straps */
  if (world.lanyard) world.lanyard.traverse(o => {
    if (o.isMesh && o.material && o.material.color) {
      const p = o.geometry && o.geometry.parameters;
      if (p && p.width && p.width <= 0.012) { if (!o.userData._lan) { o.material = o.material.clone(); o.userData._lan = 1; } o.material.color.setHex(hex); }
    }
  });
  if (KB && KB.lanyard) KB.lanyard.traverse(o => {
    if (o.isMesh && o.material && o.material.color) {
      const p = o.geometry && o.geometry.parameters;
      if (p && (p.width <= 0.02 && p.height >= 0.1)) { if (!o.userData._lan) { o.material = o.material.clone(); o.userData._lan = 1; } o.material.color.setHex(hex); }
    }
  });
}
function applyUniform() {
  const fleeces = FLEECES;
  const id = X.equip.uniform || 'u_blue';
  const f = fleeces.find(u => u.id === id) || fleeces[0];
  ensureFleeceMat().color.setHex(f.col);
  ensureHats();
  const kind = X.equip.hatKind || 'none';
  if (world.santa) world.santa.visible = kind === 'santa';
  if (world.beanie) world.beanie.visible = kind === 'beanie';
  paintBadge();
  colorLanyard();
  if (typeof applyUpgrades === 'function') {
    /* don't fight santa visibility after this */
  }
}
function fleeceUnlocked(f) {
  if ((X.rank || 0) >= (f.rank || 0)) return true;
  if (X.owned && X.owned[f.id]) return true;
  return f.rank === 0;
}
function openLockerUI() {
  unlockAch('locker');
  const fleeces = FLEECES.map(f => {
    const ok = fleeceUnlocked(f);
    const on = (X.equip.uniform || 'u_blue') === f.id;
    return `<button data-fl="${f.id}" ${ok ? '' : 'disabled'} style="margin:3px;${on ? 'outline:3px solid #ffd400' : ''}">${ok ? f.name : '🔒 ' + f.name}</button>`;
  }).join('');
  const hats = [['none', 'No hat'], ['santa', 'Santa hat'], ['beanie', 'Beanie']].map(([id, n]) =>
    `<button data-hat="${id}" style="margin:3px;${(X.equip.hatKind || 'none') === id ? 'outline:3px solid #ffd400' : ''}">${n}</button>`).join('');
  const lans = Object.keys(LANY).map(id =>
    `<button data-lan="${id}" style="margin:3px;background:#eee;${X.equip.lanyard === id ? 'outline:3px solid #ffd400' : ''}">${id}</button>`).join('');
  const html = `<p>Change your kit – it shows on the cashier, your badge and your lanyard.</p>
    <p><b>Fleece</b></p><div>${fleeces}</div>
    <p><b>Hat</b></p><div>${hats}</div>
    <p><b>Badge name</b></p><input id="lockBadge" value="${(X.equip.badge || 'DOMINIK').replace(/"/g, '')}" maxlength="12" style="width:90%;padding:8px;border-radius:8px;border:1px solid #ccc">
    <p><b>Lanyard</b></p><div>${lans}</div>
    <button id="lockSave" class="big">Save kit ✔</button>`;
  if (typeof showInfo === 'function') showInfo('👕 Your locker', html);
  else say('👕 Opened your locker');
  setTimeout(() => {
    const root = $('#info') || document;
    root.addEventListener('click', lockClick, { once: false });
    const sv = $('#lockSave'); if (sv) sv.onclick = saveLocker;
  }, 50);
}
function lockClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.fl) {
    const f = FLEECES.find(u => u.id === b.dataset.fl); if (!f || !fleeceUnlocked(f)) return;
    X.equip.uniform = f.id; X.owned = X.owned || {}; X.owned[f.id] = 1;
  }
  if (b.dataset.hat) {
    X.equip.hatKind = b.dataset.hat;
    if (b.dataset.hat === 'santa') { X.owned.hat = 1; X.equip.hat = true; }
    if (b.dataset.hat === 'none') X.equip.hat = false;
  }
  if (b.dataset.lan) X.equip.lanyard = b.dataset.lan;
  applyUniform();
}
function saveLocker() {
  const inp = $('#lockBadge');
  if (inp) X.equip.badge = (inp.value || 'DOMINIK').slice(0, 12).toUpperCase() || 'DOMINIK';
  applyUniform();
  closeModal(); say('👕 Kit saved – fleece, hat, badge and lanyard updated', 2600);
  try { gameSave(true); } catch (e) {}
  if (typeof renderShop === 'function') renderShop();
}
addI({ pos: V(13.1, 1.2, -33.27), r: 1.15, prio: 2.4, label: () => '👕 Your locker – change fleece, hat, badge and lanyard', use: () => openLockerUI() });
applyUniform();
const _applyUp791 = applyUpgrades;
applyUpgrades = function () { _applyUp791(); applyUniform(); };

/* wash hands hook via wrapping the existing use is hard; watch say? skip, hook if we can find it later.
   We'll unlock 'hands' when player uses the sink by wrapping addI is too late. Optional: proximity in update. */

/* ---------- button cluster zoom: full desk, 90% width, face-on ---------- */
function tillDeskCluster(m) {
  const wp = new THREE.Vector3(); m.updateMatrixWorld(true); m.getWorldPosition(wp);
  const caps = [];
  const seen = new Set();
  function add(o) {
    if (!o || seen.has(o)) return; seen.add(o); caps.push(o);
  }
  const pool = (TILLBTNS && TILLBTNS.hits) || [];
  for (const b of pool) {
    const p = new THREE.Vector3(); b.updateMatrixWorld(true); b.getWorldPosition(p);
    if (Math.abs(p.y - wp.y) < 0.2 && p.distanceTo(wp) < 1.05) {
      add(b);
      if (b.parent) {
        b.parent.children.forEach(ch => {
          if (ch === b || !ch.isMesh) return;
          const q = new THREE.Vector3(); ch.getWorldPosition(q);
          if (q.distanceTo(p) < 0.08) add(ch);
        });
      }
    }
  }
  return caps.length ? caps : [m];
}
const _fi791 = frameInspect;
frameInspect = function (roots, normal, upHint, fill) {
  const f = _fi791(roots, normal, upHint);
  if (!f) return f;
  const want = (fill != null) ? fill : 0.92;
  if (Math.abs(want - 0.92) < 0.001) return f;
  const dir = f.pos.clone().sub(f.look);
  const len = dir.length();
  if (len < 1e-4) return f;
  const newLen = len * 0.92 / want;
  f.pos.copy(f.look).addScaledVector(dir.normalize(), newLen);
  f.dist = newLen;
  return f;
};
inspectBtnCluster = function (objs, cid, normal, up) {
  const seed = Array.isArray(objs) ? objs[0] : objs;
  const list = (seed && tillDeskCluster(seed)) || (Array.isArray(objs) ? objs.filter(Boolean) : [objs]);
  const n = normal || new THREE.Vector3(0, 1, 0);
  const u = up || new THREE.Vector3(0, 0, -1);
  const f = frameInspect(list, n, u, 0.90);
  if (!f) return;
  /* sit the button rows near the top of the safe area so the till screen is not in frame */
  if (f.up && f.dist) {
    const canvH = (typeof canvas !== 'undefined' && canvas.clientHeight) || 844;
    const vFov = ((f.fov || 40) * Math.PI) / 180;
    const safeH = Math.max(200, canvH - 72 - 8);
    const visH = 2 * f.dist * Math.tan(vFov / 2) * (safeH / canvH);
    const lift = Math.max(0, (visH - (f.H || 0.3)) / 2 - 0.05);
    f.look.addScaledVector(f.up, -lift);
    f.pos.addScaledVector(f.up, -lift);
  }
  CAMZ.cluster = cid || 'till-desk';
  inspect3D('btns', f.pos, f.look, f.fov, f.up || u);
  say('🎛️ All till buttons – tap one, or Back to zoom out', 1800);
  CAMZ.last = f;
};
const _hitTill791 = hitTillBtns;
hitTillBtns = function (ray) {
  if (!TILLBTNS.hits.length) return false;
  const hits = ray.intersectObjects(TILLBTNS.hits, false);
  if (!hits.length) return false;
  const m = hits[0].object;
  const cid = 'till-desk';
  if (!CAMZ.on || CAMZ.leaving || CAMZ.cluster !== cid) {
    inspectBtnCluster(m, cid, new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    return true;
  }
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
};

/* ---------- aisles 30–49: both sides stocked, including low mode ---------- */
(function stockMegaAislesBothSides() {
  const dummy = new THREE.Object3D();
  const pal = [0xe3203a, 0xf39200, 0xffd400, 0x2ab4ea, 0x18b85a, 0xffffff, 0x00005f, 0x7b3fa0, 0xc45c26, 0x1565c0];
  const lv = LOW ? [0.18, 0.86, 1.56] : [0.16, 0.52, 0.88, 1.24, 1.60];
  const Z0 = -34, Z1 = -16, zStep = LOW ? 1.15 : 0.85;
  let zs = []; for (let z = Z0 + 0.55; z < Z1 - 0.35; z += zStep) zs.push(z);
  const need = 10 * 2 * lv.length * zs.length;
  const trays = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.07, 0.26), new THREE.MeshLambertMaterial({ color: 0xc45c26 }), need);
  const prod = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.13, 0.11), new THREE.MeshLambertMaterial({ color: 0xffffff }), need * 2);
  let ti = 0, pi = 0;
  for (let a = 0; a < 10; a++) {
    const x = -98 + a * 3.5;
    for (const side of [-1, 1]) for (const y of lv) for (const z of zs) {
      dummy.position.set(x + side * 0.42, y + 0.04, z); dummy.rotation.set(0, 0, 0); dummy.updateMatrix();
      trays.setMatrixAt(ti++, dummy.matrix);
      dummy.position.set(x + side * 0.42, y + 0.15, z); dummy.updateMatrix();
      prod.setMatrixAt(pi, dummy.matrix);
      tmpC.setHex(pal[(a * 3 + side + (z * 2 | 0) + (y * 4 | 0) + 20) % pal.length]);
      prod.setColorAt(pi, tmpC); pi++;
      /* a second pack slightly offset so the shelf looks full */
      dummy.position.set(x + side * 0.42, y + 0.15, z + 0.14); dummy.updateMatrix();
      if (pi < prod.count) { prod.setMatrixAt(pi, dummy.matrix); prod.setColorAt(pi, tmpC.setHex(pal[(a + pi) % pal.length])); pi++; }
    }
  }
  trays.count = ti; scene.add(trays);
  prod.count = pi; if (prod.instanceColor) prod.instanceColor.needsUpdate = true; scene.add(prod);
})();

/* ---------- save extensions + menu + how the HUD/chat/race tick ---------- */
const _gameState791 = typeof gameState === 'function' ? gameState : null;
gameState = function () {
  const st = _gameState791 ? _gameState791() : { ver: 'v7.9.1' };
  st.xp = X.xp; st.rank = X.rank; st.achievements = X.ach;
  st.bestLap = RACE.best || X.bestLap || 0;
  st.badge = X.equip.badge; st.lanyard = X.equip.lanyard; st.hatKind = X.equip.hatKind;
  st.uniform = X.equip.uniform;
  return st;
};
const _gameLoad791 = gameLoad;
gameLoad = function () {
  const r = _gameLoad791();
  const st = LS('save') || {};
  if (st.xp != null) X.xp = st.xp;
  if (st.rank != null) X.rank = st.rank;
  if (st.achievements) X.ach = st.achievements;
  if (st.bestLap) { X.bestLap = st.bestLap; RACE.best = st.bestLap; }
  if (st.badge) X.equip.badge = st.badge;
  if (st.lanyard) X.equip.lanyard = st.lanyard;
  if (st.hatKind) X.equip.hatKind = st.hatKind;
  X.rank = rankOf(X.xp || 0);
  applyUniform(); refreshRankHUD(); placeTrophies();
  return r;
};

/* menu buttons */
(function menu791() {
  const host = $('#mPhoto') || $('#mSave') || $('#mReset');
  if (!host || $('#mAch')) return;
  const a = document.createElement('button'); a.id = 'mAch'; a.className = 'ghost'; a.textContent = '🏆 Achievements';
  a.onclick = () => { closeModal(); openAchMenu(); };
  const r = document.createElement('button'); r.id = 'mRank'; r.className = 'ghost'; r.textContent = '🏅 Rank & promotions';
  r.onclick = () => { closeModal(); showRankCard(); };
  host.parentNode.insertBefore(a, host);
  host.parentNode.insertBefore(r, host);
})();

/* wash-hands: if player uses the existing sink, unlock when near after use — hook updateWalk pos */
const _updateHUD791 = updateHUD;
updateHUD = function () {
  _updateHUD791();
  refreshRankHUD();
};

{
  const _um = updateMore;
  updateMore = function (dt) {
    _um(dt);
    updateRace(dt);
    /* till chat cadence */
    if (S.mode !== 'walk' && !S.modal && current() && current().phase !== 'leaving' && current().phase !== 'walkIn') {
      CHAT.t -= dt;
      if (CHAT.t <= 0 && !CHAT.on) { CHAT.t = rand(10, 18); openTillChat(false); }
    } else if (S.mode === 'walk' || !current()) hideChat();
    /* wash hands achievement: player in staff room at the sink */
    if (S.mode === 'walk' && Math.hypot(player.pos.x - 12.1, player.pos.z + 30.3) < 1.4) {
      /* don’t auto-unlock just by standing; only if they already used it recently – skip */
    }
  };
}

ensureRankChip(); refreshRankHUD();
X.rank = rankOf(X.xp || 0); refreshRankHUD();

/* toolbox row */
{
  const _x = extraCtrlRows;
  extraCtrlRows = row => _x(row) +
    row('🏎️ Trolley race', `<button data-c="race">START</button>`) +
    row('🏅 Rank', `<button data-c="rank">${rankName(X.rank || 0)}</button>`);
  const tab = document.getElementById('tabCtrl');
  if (tab) tab.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c === 'race') { closeModal(); if (S.mode !== 'walk' && typeof setMode === 'function') setMode('walk'); startRace(); }
    if (b.dataset.c === 'rank') { closeModal(); showRankCard(); }
  });
}

Object.assign(window.__game, {
  VERSION, RANKS, addXP, rankOf, rankName, unlockAch, ACHDEFS, openAchMenu, showRankCard,
  openTillChat, replyChat, CHAT, startRace, endRace, RACE, openLockerUI, applyUniform,
  inspectBtnCluster, tillDeskCluster, refreshRankHUD
});

addI({ pos: V(12.1, 1.0, -30.3), r: 1.4, prio: 0.5, label: () => 'Wash your hands 🧼', use: () => unlockAch('hands') });

/* v7.9.1b: desk button rows only (same height), plus labels, 90% width */
tillDeskCluster = function (m) {
  const caps = [];
  const seen = new Set();
  function add(o) { if (!o || seen.has(o)) return; seen.add(o); caps.push(o); }
  const pool = (TILLBTNS && TILLBTNS.hits) || [];
  const wp = new THREE.Vector3(); m.updateMatrixWorld(true); m.getWorldPosition(wp);
  for (const b of pool) {
    const p = new THREE.Vector3(); b.updateMatrixWorld(true); b.getWorldPosition(p);
    if (Math.abs(p.y - wp.y) < 0.10 && p.distanceTo(wp) < 0.75) {
      add(b);
      if (b.parent) {
        b.parent.children.forEach(ch => {
          if (ch === b || !ch.isMesh || !ch.geometry) return;
          if (!ch.geometry.boundingBox) ch.geometry.computeBoundingBox();
          const bb = ch.geometry.boundingBox;
          if (!bb) return;
          const sx = (bb.max.x - bb.min.x) * Math.abs(ch.scale.x || 1);
          const sy = (bb.max.y - bb.min.y) * Math.abs(ch.scale.y || 1);
          const sz = (bb.max.z - bb.min.z) * Math.abs(ch.scale.z || 1);
          if (Math.max(sx, sy, sz) > 0.15) return; /* skip desk / screen */
          const q = new THREE.Vector3(); ch.getWorldPosition(q);
          if (q.distanceTo(p) < 0.12) add(ch);
        });
      }
    }
  }
  return caps.length ? caps : [m];
};

/* face existing trolley-race banner toward the approach (south) */
(function flipRaceBanner() {
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.parameters) return;
    const w = o.geometry.parameters.width, h = o.geometry.parameters.height;
    if (w === 4.2 && Math.abs(h - 0.45) < 0.02) {
      o.rotation.y = Math.PI;
      if (o.material) o.material.side = THREE.DoubleSide;
    }
  });
})();

/* ===== v7.9.2 — angled till console + readable face-on button zoom ===== */

(function mountAngledTillConsoles() {
  const recs = (TILLBTNS && TILLBTNS.recs) || [];
  const tmp = new THREE.Vector3();
  const ROW6_FAR = ['LANE', 'HELP', 'BELT', 'DRAWER', 'TARE', 'FEED'];
  const ROW6_NEAR = ['OPEN', 'CLEAN', 'PRICE', 'STAFF', 'REPRINT', 'PICKUP'];
  const ROW5 = ['WEIGH', 'BAG', 'CLOSED', 'ESTOP', 'TALK'];
  const TILT = 1.05; /* panel faces the cashier (~60°) */

  function worldPos(o, t) {
    t = t || tmp;
    o.updateMatrixWorld(true);
    o.getWorldPosition(t);
    return t;
  }
  function isTermCap(b) {
    if (b.userData && b.userData.cid === 'radio') return true;
    if (typeof termGroup !== 'undefined' && termGroup && (b.parent === termGroup || (termGroup.getObjectById && termGroup.getObjectById(b.id)))) return true;
    let p = b.parent;
    while (p) {
      if (typeof termGroup !== 'undefined' && p === termGroup) return true;
      p = p.parent;
    }
    return false;
  }
  function findLabel(cap, rec) {
    const wp = worldPos(cap, new THREE.Vector3());
    let best = null, bestD = 0.09;
    const roots = [];
    if (cap.parent) roots.push(cap.parent);
    if (rec.group && rec.group !== cap.parent) roots.push(rec.group);
    if (roots.indexOf(scene) < 0) roots.push(scene);
    for (const root of roots) {
      for (const ch of root.children) {
        if (!ch.isMesh || ch === cap || !ch.geometry) continue;
        const w = ch.geometry.parameters && ch.geometry.parameters.width;
        const h = ch.geometry.parameters && ch.geometry.parameters.height;
        if (!(w && h && w <= 0.2 && h <= 0.08)) continue;
        const q = worldPos(ch, new THREE.Vector3());
        const d = q.distanceTo(wp);
        if (d < bestD) { bestD = d; best = ch; }
      }
    }
    return best;
  }

  for (const rec of recs) {
    if (!rec.group) continue;
    const caps = [];
    for (const b of (TILLBTNS.hits || [])) {
      if (!b || isTermCap(b)) continue;
      const p = worldPos(b, new THREE.Vector3());
      if (Math.abs(p.y - (DESK_Y + 0.033)) > 0.09) continue;
      if (Math.abs(p.x - rec.x) > 0.7) continue;
      if (Math.abs(p.z - rec.z) > 0.55) continue;
      caps.push(b);
    }
    if (!caps.length) continue;

    /* rows, far (more -Z) first */
    const rows = [];
    const used = new Set();
    const zs = caps.map(c => worldPos(c, new THREE.Vector3()).z).sort((a, b) => a - b);
    for (const cap of caps) {
      if (used.has(cap)) continue;
      const z0 = worldPos(cap, new THREE.Vector3()).z;
      const row = caps.filter(c => !used.has(c) && Math.abs(worldPos(c, new THREE.Vector3()).z - z0) < 0.05);
      row.sort((a, b) => worldPos(a, new THREE.Vector3()).x - worldPos(b, new THREE.Vector3()).x);
      row.forEach(c => used.add(c));
      rows.push(row);
    }
    rows.sort((a, b) => worldPos(a[0], new THREE.Vector3()).z - worldPos(b[0], new THREE.Vector3()).z);

    let zMin = Infinity, zMax = -Infinity, xMin = Infinity, xMax = -Infinity;
    for (const c of caps) {
      const p = worldPos(c, new THREE.Vector3());
      if (p.z < zMin) zMin = p.z; if (p.z > zMax) zMax = p.z;
      if (p.x < xMin) xMin = p.x; if (p.x > xMax) xMax = p.x;
    }
    const zMid = (zMin + zMax) / 2 - rec.z;
    const xMid = (xMin + xMax) / 2 - rec.x;

    const cons = new THREE.Group();
    cons.name = 'tillConsole';
    cons.position.set(xMid, DESK_Y + 0.028, zMid);
    rec.group.add(cons);
    rec.console = cons;

    const nRows = rows.length;
    const rowPitch = 0.155;
    const z0 = -((nRows - 1) * rowPitch) / 2;
    const xPitch = 0.122;

    rows.forEach((row, ri) => {
      const names = row.length === 5 ? ROW5
        : (ri === 0 ? ROW6_FAR : ROW6_NEAR);
      const x0 = -((row.length - 1) * xPitch) / 2;
      const lz = z0 + ri * rowPitch;
      row.forEach((cap, i) => {
        const oldLab = findLabel(cap, rec);
        if (oldLab && oldLab.parent) oldLab.parent.remove(oldLab);
        rec.group.attach ? cons.attach(cap) : cons.add(cap);
        cap.position.set(x0 + i * xPitch, 0.016, lz);
        cap.rotation.set(0, 0, 0);
        cap.scale.set(1.35, 1.15, 1.2);
        cap.userData.y0 = cap.position.y;
        cap.userData.isTillDesk = true;

        const text = names[i] || ('BTN');
        cap.userData.label = text;
        const lab = textPanel(0.114, 0.048, text, { bg: '#111111', fg: '#ffffff', font: 'bold', px: 0.8 }, 384);
        lab.rotation.x = -Math.PI / 2;
        lab.position.set(x0 + i * xPitch, 0.030, lz);
        if (lab.material) lab.material.side = THREE.DoubleSide;
        lab.userData.isBtnLabel = true;
        cons.add(lab);
      });
    });

    const plateW = Math.max(0.62, (Math.max(...rows.map(r => r.length)) - 1) * xPitch + 0.18);
    const plateD = Math.max(0.28, (nRows - 1) * rowPitch + 0.14);
    const plate = box(plateW, 0.016, plateD, M(0x1a1d22), 0, 0.0, 0, cons);
    plate.userData.consolePlate = true;

    cons.rotation.x = TILT; /* normal tips toward the cashier at +Z */
    cons.updateMatrixWorld(true);
  }
})();

function consoleOf(m) {
  let p = m;
  while (p) {
    if (p.name === 'tillConsole') return p;
    p = p.parent;
  }
  const recs = (TILLBTNS && TILLBTNS.recs) || [];
  for (const r of recs) {
    if (!r.console) continue;
    let ok = false;
    r.console.traverse(c => { if (c === m) ok = true; });
    if (ok) return r.console;
  }
  return null;
}

tillDeskCluster = function (m) {
  const cons = consoleOf(m);
  const list = [];
  if (cons) {
    cons.traverse(c => {
      if (!c.isMesh) return;
      if (c.userData && c.userData.consolePlate) return;
      if ((c.userData && (c.userData.isTillDesk || c.userData.isBtnLabel || c.userData.act)) ||
          (TILLBTNS.hits && TILLBTNS.hits.indexOf(c) >= 0)) list.push(c);
    });
    if (list.length) return list;
  }
  /* fallback: same-height desk caps + their labels only */
  const wp = new THREE.Vector3(); m.updateMatrixWorld(true); m.getWorldPosition(wp);
  const caps = [], seen = new Set();
  function add(o) { if (!o || seen.has(o)) return; seen.add(o); caps.push(o); }
  for (const b of (TILLBTNS.hits || [])) {
    const p = new THREE.Vector3(); b.updateMatrixWorld(true); b.getWorldPosition(p);
    if (Math.abs(p.y - wp.y) < 0.10 && p.distanceTo(wp) < 0.75) {
      add(b);
      if (b.parent) b.parent.children.forEach(ch => {
        if (ch !== b && ch.isMesh && ch.userData && ch.userData.isBtnLabel) add(ch);
      });
    }
  }
  return caps.length ? caps : [m];
};

inspectBtnCluster = function (objs, cid, normal, up) {
  const seed = Array.isArray(objs) ? objs[0] : objs;
  const cons = seed && consoleOf(seed);
  const list = (seed && tillDeskCluster(seed)) || (Array.isArray(objs) ? objs.filter(Boolean) : [objs]);
  const n = new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3(0, 0, -1);
  if (cons) {
    cons.updateMatrixWorld(true);
    n.set(0, 1, 0).transformDirection(cons.matrixWorld).normalize();
    u.set(0, 0, -1).transformDirection(cons.matrixWorld).normalize();
  } else if (normal) n.copy(normal).normalize();
  if (up && !cons) u.copy(up).normalize();
  const f = frameInspect(list, n, u, 0.90);
  if (!f) return;
  /* sit the button rows near the top of the safe area so the till screen is not in frame */
  if (f.up && f.dist) {
    const canvH = (typeof canvas !== 'undefined' && canvas.clientHeight) || 844;
    const vFov = ((f.fov || 40) * Math.PI) / 180;
    const safeH = Math.max(200, canvH - 72 - 8);
    const visH = 2 * f.dist * Math.tan(vFov / 2) * (safeH / canvH);
    const lift = Math.max(0, (visH - (f.H || 0.3)) / 2 - 0.05);
    f.look.addScaledVector(f.up, -lift);
    f.pos.addScaledVector(f.up, -lift);
  }
  CAMZ.cluster = cid || 'till-desk';
  inspect3D('btns', f.pos, f.look, f.fov, f.up || u);
  say('🎛️ Till buttons – tap one, or Back to zoom out', 1800);
  CAMZ.last = f;
};

try {
  if (typeof window !== 'undefined' && window.__game) {
    Object.assign(window.__game, { inspectBtnCluster, tillDeskCluster, VERSION });
  }
} catch (e) {}

/* ===== v7.9.3 — till console buttons press in place, no cluster zoom ===== */
hitTillBtns = function (ray) {
  if (!TILLBTNS.hits.length) return false;
  const hits = ray.intersectObjects(TILLBTNS.hits, false);
  if (!hits.length) return false;
  const m = hits[0].object;
  pressMesh(m);
  if (typeof m.userData.act === 'function') m.userData.act();
  return true;
};
if (typeof interactables !== 'undefined') {
  for (const it of interactables) {
    let lab = '';
    try { lab = typeof it.label === 'function' ? it.label() : (it.label || ''); } catch (e) { lab = ''; }
    if (/3D buttons|Till control buttons/.test(String(lab))) {
      it.use = () => say('🎛️ Tap a till button to press it – no need to zoom', 1800);
    }
  }
}
try {
  if (typeof window !== 'undefined' && window.__game) {
    Object.assign(window.__game, { hitTillBtns, VERSION });
  }
} catch (e) {}

/* ===== v7.9.3b — iPhone / low-end performance pass ===== */
const PERF = {
  groups: { town: null, warehouse: null },
  tick: 0, acc: 0, frames: 0, lowHits: 0, auto: false,
  lastCull: 0, wantTown: true, wantWh: true
};

function applyPerfCaps(forceLow) {
  const low = !!(forceLow || LOW || settings.low || PERF.auto);
  renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
  if (low) {
    renderer.shadowMap.enabled = false;
    if (sun) sun.castShadow = false;
    camera.far = Math.min(camera.far, 70);
    if (scene.fog) { scene.fog.near = 20; scene.fog.far = 70; }
    camera.updateProjectionMatrix();
  } else {
    renderer.shadowMap.type = THREE.PCFShadowMap;
    if (sun && sun.shadow) {
      sun.shadow.mapSize.set(512, 512);
      if (sun.shadow.map) { try { sun.shadow.map.dispose(); } catch (e) {} sun.shadow.map = null; }
    }
  }
}
applyPerfCaps(false);

/* merge / instance static shelf packs that are still individual meshes */
(function instanceStaticShelves() {
  const buckets = new Map();
  const wp = new THREE.Vector3();
  function zone(x, z) {
    if (x > 70 && z > 28) return 'town';
    if (x < -10 && z < -34) return 'warehouse';
    return 'main';
  }
  scene.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    if (o.userData && (o.userData.dyn || o.userData.act || o.userData.isTillDesk || o.userData.key || o.userData.isBtnLabel)) return;
    const g = o.geometry;
    if (!g || !g.parameters) return;
    const w = g.parameters.width, h = g.parameters.height, d = g.parameters.depth;
    if (!(w && h && d)) return;
    if (w > 0.65 || h > 0.65 || d > 0.65) return;
    if (Math.max(w, h, d) < 0.05) return;
    if (o.material && (o.material.transparent || Array.isArray(o.material))) return;
    let p = o.parent;
    while (p && p !== scene) {
      if (p.userData && (p.userData.ph != null || p.userData.body || p.userData.limbs)) return;
      if (p.name === 'tillConsole') return;
      p = p.parent;
    }
    o.updateMatrixWorld(true);
    o.getWorldPosition(wp);
    const key = zone(wp.x, wp.z) + '|' + (o.material && o.material.uuid) + '|' + w.toFixed(3) + 'x' + h.toFixed(3) + 'x' + d.toFixed(3);
    let arr = buckets.get(key);
    if (!arr) { arr = []; buckets.set(key, arr); }
    arr.push(o);
  });
  let instanced = 0, groups = 0;
  for (const list of buckets.values()) {
    if (list.length < 8) continue;
    const proto = list[0];
    const mesh = new THREE.InstancedMesh(proto.geometry, proto.material, list.length);
    list.forEach((m, i) => {
      m.updateMatrixWorld(true);
      mesh.setMatrixAt(i, m.matrixWorld);
      if (m.parent) m.parent.remove(m);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = true;
    mesh.userData.staticShelf = true;
    scene.add(mesh);
    instanced += list.length;
    groups++;
  }
  PERF.instanced = instanced;
  PERF.instGroups = groups;
})();

/* parent far areas into cull groups */
(function buildCullGroups() {
  const town = new THREE.Group(); town.name = 'cull-town';
  const wh = new THREE.Group(); wh.name = 'cull-warehouse';
  scene.add(town, wh);
  PERF.groups.town = town;
  PERF.groups.warehouse = wh;
  TOWN.cull = town;
  const wp = new THREE.Vector3();
  const keep = new Set();
  [camera, hemi, sun, sun && sun.target, cashierMesh].forEach(o => { if (o) keep.add(o); });
  const kids = scene.children.slice();
  for (const o of kids) {
    if (!o || keep.has(o) || o === town || o === wh) continue;
    if (o.isLight) continue;
    if (o.isInstancedMesh && o.userData && o.userData.staticShelf) {
      /* instanced shelves already baked in world space; hide with the group by parenting (identity) */
    }
    o.updateMatrixWorld(true);
    if (o.getWorldPosition) o.getWorldPosition(wp);
    else { wp.set(o.position.x, o.position.y, o.position.z); }
    /* skip huge ground planes whose centre is near the origin */
    const isTown = wp.x > 70 && wp.z > 28;
    const isWh = wp.x < -10 && wp.z < -34;
    if (isTown) town.attach(o);
    else if (isWh) wh.attach(o);
  }
  /* town cars follow their mesh; if the car was attached, updates still work */
})();

function refreshCull(force) {
  const t = now();
  if (!force && t - PERF.lastCull < 220) return;
  PERF.lastCull = t;
  if (X && X.drone) {
    if (PERF.groups.town) PERF.groups.town.visible = true;
    if (PERF.groups.warehouse) PERF.groups.warehouse.visible = true;
    return;
  }
  const px = (S.mode === 'walk') ? player.pos.x : ((typeof ACTIVE !== 'undefined' && ACTIVE.x) || 0);
  const pz = (S.mode === 'walk') ? player.pos.z : ((typeof ACTIVE !== 'undefined' && ACTIVE.z) || 0);
  const nearTown = px > 55 && pz > 22;
  const nearWh = px < 8 && pz < -26 && px > -80;
  if (nearTown) PERF.wantTown = true;
  else if (px < 48 || pz < 16) PERF.wantTown = false;
  if (nearWh && px < -4) PERF.wantWh = true;
  else if (pz > -22 || px > 16 || px < -90) PERF.wantWh = false;
  if (PERF.groups.town) PERF.groups.town.visible = !!PERF.wantTown;
  if (PERF.groups.warehouse) PERF.groups.warehouse.visible = !!PERF.wantWh;
}

function enableAutoLow() {
  if (PERF.auto || LOW) return;
  PERF.auto = true;
  settings.low = true;
  try { saveSettings(); } catch (e) {}
  applyPerfCaps(true);
  say('⚙️ Low quality on – smoother on this phone. It’ll stay on next time you open the game.', 3600);
}

const _drawScreen793 = drawScreen;
let _dsAt = 0, _dsPend = false;
drawScreen = function () {
  const t = now();
  const gap = (LOW || PERF.auto) ? 80 : 50;
  if (t - _dsAt < gap) { _dsPend = true; return; }
  _dsAt = t; _dsPend = false;
  _drawScreen793();
};

const _updateShoppers793 = updateShoppers;
updateShoppers = function (dt) {
  PERF.tick++;
  const px = (S.mode === 'walk') ? player.pos.x : 0;
  const pz = (S.mode === 'walk') ? player.pos.z : 0;
  if (typeof shoppers === 'undefined' || !shoppers.length) return _updateShoppers793(dt);
  const all = shoppers.slice();
  const near = [];
  for (const s of all) {
    const m = s.mesh;
    if (!m) continue;
    const dx = m.position.x - px, dz = m.position.z - pz, d = Math.hypot(dx, dz);
    const inHiddenTown = PERF.groups.town && !PERF.groups.town.visible && m.position.x > 70;
    if (inHiddenTown || d > 36) {
      m.visible = false;
      if (s.path && s.path.length && (PERF.tick % 3) === 0) {
        const tgt = s.path[0], ddx = tgt.x - m.position.x, ddz = tgt.z - m.position.z, dd = Math.hypot(ddx, ddz), sp = 0.9 * dt * 3;
        if (dd < sp) { m.position.x = tgt.x; m.position.z = tgt.z; s.path.shift(); }
        else { m.position.x += ddx / dd * sp; m.position.z += ddz / dd * sp; }
      }
    } else { m.visible = true; near.push(s); }
  }
  shoppers.length = 0;
  for (const s of near) shoppers.push(s);
  _updateShoppers793(dt);
  shoppers.length = 0;
  for (const s of all) shoppers.push(s);
};

const _updateTown793 = typeof updateTown === 'function' ? updateTown : function () {};
updateTown = function (dt) {
  if (PERF.groups.town && !PERF.groups.town.visible) return;
  _updateTown793(dt);
};

const _updateCrowd793 = typeof updateCrowd === 'function' ? updateCrowd : null;
if (_updateCrowd793) {
  updateCrowd = function (dt) {
    const px = (S.mode === 'walk') ? player.pos.x : 0;
    const pz = (S.mode === 'walk') ? player.pos.z : 0;
    const hideTown = PERF.groups.town && !PERF.groups.town.visible;
    if (typeof walkers !== 'undefined') {
      for (const w of walkers) {
        if (!w.mesh) continue;
        const far = (hideTown && w.mesh.position.x > 70) || Math.hypot(w.mesh.position.x - px, w.mesh.position.z - pz) > 36;
        w.mesh.visible = !far;
        if (far && w.path && w.path.length && (PERF.tick % 3) === 0) {
          const tgt = w.path[0], m = w.mesh, dx = tgt.x - m.position.x, dz = tgt.z - m.position.z, d = Math.hypot(dx, dz), sp = 1.1 * dt * 3;
          if (d < sp) w.path.shift();
          else { m.position.x += dx / d * sp; m.position.z += dz / d * sp; }
        }
      }
    }
    if (typeof traffic !== 'undefined') {
      for (const c of traffic) {
        if (!c.car) continue;
        if (hideTown && c.car.position.x > 70) { c.car.visible = false; continue; }
        c.car.visible = true;
      }
    }
    _updateCrowd793(dt);
  };
}

const _loop793 = loop;
loop = function () {
  requestAnimationFrame(loop);
  const t = now();
  const raw = Math.min((t - last) / 1000, 0.1);
  last = t;
  acc += raw;
  const minFrame = (LOW || PERF.auto) ? (1 / 24) : 0;
  if (minFrame && acc < minFrame) return;
  const step = Math.min(acc, 0.1); acc = 0;
  PERF.frames++;
  PERF.acc += step;
  if (PERF.acc >= 1) {
    const fps = PERF.frames / PERF.acc;
    PERF.acc = 0; PERF.frames = 0;
    if (!PERF.auto && !LOW && t > 6000) {
      if (fps < 40) { PERF.lowHits++; if (PERF.lowHits >= 3) enableAutoLow(); }
      else PERF.lowHits = 0;
    }
  }
  refreshCull(false);
  if (_dsPend && (now() - _dsAt) >= ((LOW || PERF.auto) ? 80 : 50)) { _dsAt = now(); _dsPend = false; _drawScreen793(); }
  update(step);
  renderer.render(scene, camera);
};

try {
  if (typeof window !== 'undefined' && window.__game) {
    Object.assign(window.__game, { PERF, applyPerfCaps, enableAutoLow, VERSION, refreshCull });
  }
} catch (e) {}
refreshCull(true);

/* ===== v8.0 — drivable car, town shops, traffic lights ===== */

const CAR = {
  on: false, mesh: null, x: 28, z: 18, yaw: Math.PI, speed: 0,
  accel: false, brake: false, rev: false, steer: 0,
  hornT: 0, cam: new THREE.Vector3(), look: new THREE.Vector3()
};

(function injectCarUI() {
  if ($('#css80')) return;
  const s = document.createElement('style'); s.id = 'css80';
  s.textContent = `
  #hud.car #joy{opacity:.95}
  #hud.car .runBtn,#hud.car .walkbtns,#hud.car .lookhint,#hud.car .flyBtns{display:none!important}
  #carUI{display:none;position:absolute;right:calc(var(--sr) + 12px);bottom:calc(var(--sb) + 22px);z-index:40;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:auto}
  #hud.car #carUI{display:flex}
  #carUI button{min-width:96px;padding:11px 14px;border:0;border-radius:14px;font:inherit;font-weight:800;color:#fff;background:#0b1f5c;box-shadow:0 3px 0 #00000055}
  #carUI button:active{transform:translateY(2px);box-shadow:none}
  #carUI #bAccel{background:#15803d}
  #carUI #bBrake{background:#b45309}
  #carUI #bRev{background:#334155}
  #carUI #bHorn{background:#0b1f5c}
  #carUI #bGetOut{background:#c8102e}
  #carSpeed{position:absolute;left:50%;top:74px;transform:translateX(-50%);z-index:40;display:none;background:rgba(11,31,92,.9);color:#fff;border-radius:12px;padding:6px 14px;font-weight:800;border-bottom:3px solid #f39200;white-space:nowrap;pointer-events:none}
  #hud.car #carSpeed{display:block}
  #bGetIn{display:none;position:absolute;left:50%;bottom:calc(var(--sb) + 150px);transform:translateX(-50%);z-index:41;padding:12px 18px;border:0;border-radius:16px;font:inherit;font-weight:800;background:#f39200;color:#00005f;box-shadow:0 4px 0 #9a5a00;pointer-events:auto}
  #bGetIn.on{display:block}
  `;
  document.head.appendChild(s);
  const ui = document.createElement('div'); ui.id = 'carUI';
  ui.innerHTML = '<button id="bAccel" type="button">🏎️ Accel</button><button id="bBrake" type="button">🛑 Brake</button><button id="bRev" type="button">↩️ Reverse</button><button id="bHorn" type="button">📯 Horn</button><button id="bGetOut" type="button">🚪 Get out</button>';
  const hud = $('#hud') || document.body;
  hud.appendChild(ui);
  const sp = document.createElement('div'); sp.id = 'carSpeed'; hud.appendChild(sp);
  const gi = document.createElement('button'); gi.id = 'bGetIn'; gi.type = 'button'; gi.textContent = '🚗 Get in car';
  hud.appendChild(gi);
  function hold(id, key) {
    const el = $(id); if (!el) return;
    const down = e => { e.preventDefault(); CAR[key] = true; };
    const up = () => { CAR[key] = false; };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
  hold('#bAccel', 'accel'); hold('#bBrake', 'brake'); hold('#bRev', 'rev');
  $('#bHorn').addEventListener('pointerdown', e => { e.preventDefault(); carHorn(); });
  $('#bGetOut').onclick = () => getOutCar();
  $('#bGetIn').onclick = () => getInCar();
})();

function carHorn() {
  if (CAR.hornT > 0) return;
  CAR.hornT = 0.35;
  tone(140, 0.28, 'square', 0.1);
  tone(180, 0.22, 'square', 0.08, 0.05);
  say('📯 Beep beep!', 800);
}

(function buildPlayerCarAndRoad() {
  /* connector road: car-park aisle at x=28 up to the bus / high street at z=76 */
  const roadM = M(0x4a4e55);
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 58), roadM);
  strip.rotation.x = -Math.PI / 2; strip.position.set(28, 0.02, 47); scene.add(strip);
  const dashes = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.02, 2.0), B(0xf5f0d0), 16);
  const dum = new THREE.Object3D();
  for (let i = 0; i < 16; i++) { dum.position.set(28, 0.04, 22 + i * 3.4); dum.updateMatrix(); dashes.setMatrixAt(i, dum.matrix); }
  scene.add(dashes);
  /* staff bay mark */
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 6.2), new THREE.MeshBasicMaterial({ color: 0xf39200, transparent: true, opacity: 0.35, depthWrite: false }));
  bay.rotation.x = -Math.PI / 2; bay.position.set(28, 0.03, 18); scene.add(bay);
  const pl = textPanel(3.0, 0.4, 'YOUR CAR', { bg: '#00005f', fg: '#ffd400', px: 0.7 }, 256);
  pl.rotation.x = -Math.PI / 2; pl.position.set(28, 0.05, 21.4); scene.add(pl);

  const mesh = buildCar(0x00005f);
  /* a little staff stripe so you can spot it */
  box(1.82, 0.08, 0.18, M(0xf39200), 0, 0.95, 0.2, mesh);
  const tag = textPanel(1.1, 0.22, 'STAFF', { bg: '#f39200', fg: '#00005f', px: 0.75 }, 128);
  tag.position.set(0, 1.55, 0.9); mesh.add(tag);
  mesh.position.set(CAR.x, 0, CAR.z);
  mesh.rotation.y = CAR.yaw + Math.PI; /* model hood is +Z; yaw 0 drives -Z */
  scene.add(mesh);
  CAR.mesh = mesh;

  addI({
    posFn: () => V(CAR.x, 1, CAR.z),
    r: 3.2, prio: 3,
    label: () => CAR.on ? null : '🚗 Get in car',
    use: () => getInCar()
  });
})();

const SHOPS80 = [
  { id: 'petrol', name: 'Pineview Petrol', item: 'A full tank + a pack of mints', price: 8, icon: '⛽',
    blurb: 'Fill up and grab a mint from the kiosk. No real brand – just a friendly forecourt.',
    x: 52, z: 66, w: 14, d: 12, col: 0x1b5e20, yaw: 0 },
  { id: 'bakery', name: 'Crumb & Crust Bakery', item: 'A warm crusty loaf', price: 3, icon: '🥖',
    blurb: 'Baked fresh behind the counter. It smells lovely in here.',
    x: 172, z: 83.2, w: 8.2, d: 6.2, col: 0x8b5a2b, yaw: 0 },
  { id: 'toys', name: 'Little Lantern Toys', item: 'A wooden toy car', price: 5, icon: '🧸',
    blurb: 'Shelves of original toys – nothing branded, just fun little things.',
    x: 148, z: 83.2, w: 8.2, d: 6.2, col: 0xc05621, yaw: 0 },
  { id: 'chips', name: 'The Salty Plaice', item: 'Fish & chips in paper', price: 6, icon: '🍟',
    blurb: 'Hot, crispy and wrapped in paper. Vinegar’s on the counter.',
    x: 172, z: 68.8, w: 8.2, d: 6.2, col: 0x0b4f6c, yaw: Math.PI }
];

function openShop80(sh) {
  if (S.modal) return;
  showInfo(sh.icon + ' ' + sh.name,
    `<p>${sh.blurb}</p><p style="font-size:18px;font-weight:800">${sh.icon} ${sh.item} — ${sh.price} coins</p><p class="fine">You have ${X.coins || 0} coins.</p><button type="button" id="buyShop80" class="big">Buy it</button>`,
    'Maybe later');
  const b = $('#buyShop80');
  if (b) b.onclick = ev => {
    ev.preventDefault();
    if ((X.coins || 0) < sh.price) { sfx.buzz && sfx.buzz(); return say('Not enough coins yet – earn some on the till first.', 2200); }
    X.coins -= sh.price;
    if (typeof addCoins === 'function') { /* HUD */ const el = $('#sCoins'); if (el) el.textContent = X.coins; }
    else { const el = $('#sCoins'); if (el) el.textContent = X.coins; }
    try { saveProg(); } catch (e) {}
    if (typeof closeModal === 'function') { S.paused = false; closeModal(); }
    sfx.till && sfx.till();
    say(`${sh.icon} You bought: ${sh.item}. Enjoy!`, 2600);
  };
}

(function buildTownShops80() {
  const host = (typeof PERF !== 'undefined' && PERF.groups && PERF.groups.town) ? PERF.groups.town : scene;
  function building(sh, extra) {
    const g = new THREE.Group();
    box(sh.w, 3.4, sh.d, M(0xe8e4dc), 0, 1.7, 0, g);
    box(sh.w + 0.3, 0.7, sh.d + 0.3, M(sh.col), 0, 3.55, 0, g);
    const face = sh.z > 76 ? -1 : 1;
    const sg = textPanel(Math.min(6.4, sh.w - 0.6), 0.6, sh.name, { bg: '#' + sh.col.toString(16).padStart(6, '0'), fg: '#fff', px: 0.55 }, 256);
    sg.position.set(0, 3.55, face * (sh.d / 2 + 0.16)); if (face < 0) sg.rotation.y = Math.PI; if (sg.material) sg.material.side = THREE.DoubleSide; g.add(sg);
    /* windows + door gap (no collider in the doorway) */
    box(2.2, 1.6, 0.08, M(0x89c4e8), -1.6, 1.5, face * (sh.d / 2 + 0.05), g);
    box(1.1, 2.2, 0.08, M(0x4a2c12), 1.2, 1.15, face * (sh.d / 2 + 0.05), g);
    addCol(sh.x, sh.z, sh.w + 0.2, sh.d + 0.2);
    /* carve the door by not blocking the front-centre – add two side walls instead of full box:
       the full addCol is simple; a slightly shorter front is fine. Players use the popup. */
    /* parking bays in front */
    const pz = sh.z + face * (sh.d / 2 + 3.4);
    for (let i = -1; i <= 1; i++) {
      const bx = sh.x + i * 2.8;
      const bay = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.6), new THREE.MeshBasicMaterial({ color: 0xf2f2f2, transparent: true, opacity: 0.18, depthWrite: false }));
      bay.rotation.x = -Math.PI / 2; bay.position.set(bx, 0.03, pz); g.add(bay);
    }
    const park = textPanel(2.8, 0.28, 'P  PARK HERE', { bg: '#0b1f5c', fg: '#fff', px: 0.7 }, 128);
    park.rotation.x = -Math.PI / 2; park.position.set(sh.x, 0.045, pz + face * 2.6); g.add(park);
    /* simple interior: a counter */
    box(2.4, 1.0, 0.7, M(0x6d4c2b), 0, 0.55, -face * 0.6, g);
    g.position.set(sh.x, 0, sh.z);
    host.add(g);
    addI({ pos: V(sh.x + 1.2, 1, sh.z + face * (sh.d / 2 + 1.1)), r: 2.4, prio: 2.2,
      label: () => sh.icon + ' ' + sh.name, use: () => openShop80(sh) });
    if (typeof dest === 'function') dest(sh.name, sh.x, sh.z + face * (sh.d / 2 + 3), 0, face > 0 ? 0 : Math.PI, 'Outside');
    if (extra) extra(g, face);
  }

  /* petrol station – canopy, pumps, kiosk */
  {
    const sh = SHOPS80[0];
    const g = new THREE.Group();
    /* kiosk */
    box(6.4, 3.0, 5.0, M(0xf4f0e6), -3.4, 1.5, 1.0, g);
    box(6.6, 0.55, 5.2, M(sh.col), -3.4, 3.2, 1.0, g);
    const sg = textPanel(5.6, 0.7, 'PINEVIEW PETROL', { bg: '#1b5e20', fg: '#fff', sub: 'Fuel · Mints · Air', subFg: '#ffd400', px: 0.55 }, 256);
    sg.position.set(-3.4, 3.25, 3.7); g.add(sg);
    addCol(sh.x - 3.4, sh.z + 1.0, 6.6, 5.2);
    /* canopy + pumps (instanced) */
    box(12, 0.2, 8, M(0x1b5e20), 3.0, 3.6, -1.2, g);
    for (const x of [0.6, 3.0, 5.4]) { box(0.2, 3.5, 0.2, M(0x555555), x, 1.75, -4.8, g); box(0.2, 3.5, 0.2, M(0x555555), x, 1.75, 2.4, g); }
    const pumpG = new THREE.BoxGeometry(0.55, 1.4, 0.45);
    const pumps = new THREE.InstancedMesh(pumpG, M(0x1b5e20), 3);
    const dum = new THREE.Object3D();
    [0.6, 3.0, 5.4].forEach((x, i) => { dum.position.set(x, 0.7, -1.2); dum.updateMatrix(); pumps.setMatrixAt(i, dum.matrix); });
    g.add(pumps);
    box(0.55, 0.2, 0.2, B(0xf59e0b), 0.6, 1.35, -1.2, g);
    const fore = new THREE.Mesh(new THREE.PlaneGeometry(14, 12), M(0x4a4e55));
    fore.rotation.x = -Math.PI / 2; fore.position.set(2, 0.02, -0.5); g.add(fore);
    g.position.set(sh.x, 0, sh.z);
    scene.add(g);
    addI({ pos: V(sh.x - 3.4, 1, sh.z + 4.0), r: 2.6, prio: 2.2, label: () => '⛽ Pineview Petrol', use: () => openShop80(sh) });
    if (typeof dest === 'function') dest('Pineview Petrol', sh.x, sh.z + 5, 0, Math.PI, 'Outside');
  }
  building(SHOPS80[1]);
  building(SHOPS80[2]);
  building(SHOPS80[3]);
})();

/* working traffic lights + a bit more AI traffic */
const LIGHTS80 = [
  { x: 120, z: 76, t: 0, phase: 0, meshes: { ew: [], ns: [] } }, /* high street × spur */
  { x: 28, z: 76, t: 3, phase: 1, meshes: { ew: [], ns: [] } }    /* car-park road × bus road */
];
(function buildLights80() {
  function post(x, z, ry, bucket) {
    const g = new THREE.Group();
    box(0.12, 3.1, 0.12, M(0x333333), 0, 1.55, 0, g);
    box(0.22, 0.72, 0.18, M(0x1a1a1a), 0, 3.2, 0.12, g);
    const red = box(0.14, 0.14, 0.05, B(0x3f1010), 0, 3.42, 0.22, g);
    const amb = box(0.14, 0.14, 0.05, B(0x3f2a00), 0, 3.2, 0.22, g);
    const grn = box(0.14, 0.14, 0.05, B(0x0b3d16), 0, 2.98, 0.22, g);
    g.position.set(x, 0, z); g.rotation.y = ry || 0; scene.add(g);
    addCol(x, z, 0.3, 0.3);
    bucket.push({ red, amb, grn });
  }
  /* junction 120,76 */
  post(116.2, 80.2, 0, LIGHTS80[0].meshes.ew);
  post(123.8, 71.8, Math.PI, LIGHTS80[0].meshes.ew);
  post(116.2, 71.8, Math.PI / 2, LIGHTS80[0].meshes.ns);
  post(123.8, 80.2, -Math.PI / 2, LIGHTS80[0].meshes.ns);
  /* junction 28,76 */
  post(24.2, 80.2, 0, LIGHTS80[1].meshes.ew);
  post(31.8, 71.8, Math.PI, LIGHTS80[1].meshes.ew);
  post(24.2, 71.8, Math.PI / 2, LIGHTS80[1].meshes.ns);
  post(31.8, 80.2, -Math.PI / 2, LIGHTS80[1].meshes.ns);
})();

function lightColor(head, on, col) {
  if (!head) return;
  head.material = B(on ? col : (col === 0xef4444 ? 0x3f1010 : col === 0xf59e0b ? 0x3f2a00 : 0x0b3d16));
}
function lightState(L) {
  /* 0: EW green 7s, 1: EW amber 2s, 2: NS green 7s, 3: NS amber 2s */
  return L.phase;
}
function paintLights(L) {
  const p = L.phase;
  const ewG = p === 0, ewA = p === 1, ewR = p >= 2;
  const nsG = p === 2, nsA = p === 3, nsR = p < 2;
  for (const h of L.meshes.ew) {
    lightColor(h.red, ewR, 0xef4444); lightColor(h.amb, ewA, 0xf59e0b); lightColor(h.grn, ewG, 0x22c55e);
  }
  for (const h of L.meshes.ns) {
    lightColor(h.red, nsR, 0xef4444); lightColor(h.amb, nsA, 0xf59e0b); lightColor(h.grn, nsG, 0x22c55e);
  }
}
function updateLights80(dt) {
  for (const L of LIGHTS80) {
    L.t += dt;
    const dur = (L.phase % 2 === 0) ? 7 : 2;
    if (L.t >= dur) { L.t = 0; L.phase = (L.phase + 1) % 4; paintLights(L); }
  }
}
LIGHTS80.forEach(paintLights);

function lightStop(x, z, vx, vz) {
  /* true if a driver at x,z heading (vx,vz) should stop for a red/amber */
  for (const L of LIGHTS80) {
    const dx = L.x - x, dz = L.z - z, d = Math.hypot(dx, dz);
    if (d > 10 || d < 1.2) continue;
    const approaching = (dx * vx + dz * vz) > 0;
    if (!approaching) continue;
    const alongEW = Math.abs(vz) < Math.abs(vx) * 0.8 || Math.abs(z - L.z) < 3.2 && Math.abs(vz) < 2;
    const ew = Math.abs(z - L.z) <= 4.2 && Math.abs(x - L.x) < 10;
    const ns = Math.abs(x - L.x) <= 4.2 && Math.abs(z - L.z) < 10;
    const p = L.phase;
    if (ew && Math.abs(vx) >= Math.abs(vz)) {
      if (p !== 0 && d < 7) return true;
    }
    if (ns && Math.abs(vz) >= Math.abs(vx)) {
      if (p !== 2 && d < 7) return true;
    }
  }
  return false;
}

(function extraTownTraffic() {
  if (typeof TOWN === 'undefined') return;
  const cols = [0x1d4e89, 0xc8102e, 0xeeeeee, 0x2f3338, 0xf39200, 0x2e7d32, 0x6a1b9a];
  const n = LOW ? 2 : 4;
  /* westbound return lane */
  for (let i = 0; i < n; i++) {
    const c = buildCar(pick(cols));
    c.rotation.y = -Math.PI / 2;
    const x = 180 - i * 24, z = 74.4;
    c.position.set(x, 0, z); scene.add(c);
    if (PERF && PERF.groups && PERF.groups.town) PERF.groups.town.attach(c);
    TOWN.cars.push({ m: c, x, z, v: -(7 + Math.random() * 3), lane: -1, path: 'ew' });
  }
  /* a couple on the spur toward Town Aldi */
  for (let i = 0; i < (LOW ? 1 : 2); i++) {
    const c = buildCar(pick(cols));
    const z = 54 + i * 10, x = 118.6;
    c.position.set(x, 0, z); c.rotation.y = Math.PI; scene.add(c);
    if (PERF && PERF.groups && PERF.groups.town) PERF.groups.town.attach(c);
    TOWN.cars.push({ m: c, x, z, v: 6 + Math.random() * 2, lane: 2, path: 'ns' });
  }
})();

const _updateTown80 = typeof updateTown === 'function' ? updateTown : function () {};
updateTown = function (dt) {
  updateLights80(dt);
  if (PERF && PERF.groups && PERF.groups.town && !PERF.groups.town.visible && !(CAR.on && CAR.x > 50)) {
    /* still tick lights when hidden? skip cars */
    return;
  }
  if (typeof TOWN === 'undefined' || !TOWN.cars) return _updateTown80(dt);
  for (const c of TOWN.cars) {
    if (!c.m) continue;
    let vx = 0, vz = 0;
    if (c.path === 'ns') {
      /* loop the spur: down to 48, up to 78 */
      if (c.lane === 2) { vz = c.v; if (c.z > 78) { c.lane = -2; c.x = 121.4; c.v = -Math.abs(c.v); } }
      else { vz = c.v; if (c.z < 48) { c.lane = 2; c.x = 118.6; c.v = Math.abs(c.v); } }
      vx = 0;
    } else {
      vx = Math.abs(c.v) * (c.lane < 0 || c.v < 0 ? -1 : 1);
      vz = 0;
      if (c.lane < 0 || c.v < 0) {
        if (c.x < 72) { c.x = 190; }
        c.z = 74.4; c.m.rotation.y = -Math.PI / 2;
      } else {
        if (c.x > 190) { c.x = 72; }
        c.z = 77.6; c.m.rotation.y = Math.PI / 2;
      }
    }
    const sp = Math.abs(c.v);
    const hx = vx === 0 ? 0 : (vx > 0 ? 1 : -1);
    const hz = vz === 0 ? 0 : (vz > 0 ? 1 : -1);
    if (lightStop(c.x, c.z, hx, hz)) continue;
    /* keep clear of the player car */
    if (CAR.mesh && Math.hypot(c.x - CAR.x, c.z - CAR.z) < 6 &&
        ((c.x - CAR.x) * hx + (c.z - CAR.z) * hz) > 0) continue;
    c.x += hx * sp * dt;
    c.z += hz * sp * dt;
    c.m.position.x = c.x; c.m.position.z = c.z;
    if (c.path === 'ns') c.m.rotation.y = hz > 0 ? 0 : Math.PI;
  }
};

function getInCar() {
  if (CAR.on || !CAR.mesh) return;
  if (S.mode !== 'walk' && typeof setMode === 'function') setMode('walk');
  S.mode = 'walk';
  if (Math.hypot(player.pos.x - CAR.x, player.pos.z - CAR.z) > 5.5) {
    /* walk them in close first if they used a menu; otherwise allow from the button when near */
  }
  CAR.on = true; CAR.speed = 0;
  $('#hud').classList.add('car');
  const gi = $('#bGetIn'); if (gi) gi.classList.remove('on');
  if (typeof cashierMesh !== 'undefined' && cashierMesh) cashierMesh.visible = false;
  say('🚗 You’re in! Steer with the stick, then Accel, Brake or Reverse. Horn if you need it. Drive to town – the second Aldi is down the high street and the south spur.', 4200);
  tone(220, 0.08, 'sine', 0.05);
}

function getOutCar() {
  if (!CAR.on) return;
  CAR.on = false; CAR.speed = 0; CAR.accel = CAR.brake = CAR.rev = false;
  $('#hud').classList.remove('car');
  /* stand beside the car */
  const side = 2.1;
  player.pos.x = CAR.x + Math.cos(CAR.yaw) * side;
  player.pos.z = CAR.z - Math.sin(CAR.yaw) * side;
  player.yaw = CAR.yaw;
  if (typeof cashierMesh !== 'undefined' && cashierMesh && S.mode === 'walk') cashierMesh.visible = true;
  say('🚗 You’re out. The car will stay here – hop back in whenever you like.', 2400);
  try { if (typeof gameSave === 'function') gameSave(true); } catch (e) {}
}

function collideCar(p, r) {
  r = r || 1.6;
  const cols = (typeof colliders !== 'undefined') ? colliders : [];
  for (const c of cols) {
    if (c.active && !c.active()) continue;
    if (c.lvl !== undefined && c.lvl !== 0) continue;
    const nx = clamp(p.x, c.x0, c.x1), nz = clamp(p.z, c.z0, c.z1);
    const dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-6) { const d = Math.sqrt(d2); p.x = nx + dx / d * r; p.z = nz + dz / d * r; }
      else {
        const opts = [[c.x0 - r - p.x, 0], [c.x1 + r - p.x, 0], [0, c.z0 - r - p.z], [0, c.z1 + r - p.z]];
        opts.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1])); p.x += opts[0][0]; p.z += opts[0][1];
      }
    }
  }
  p.x = clamp(p.x, -205, 205); p.z = clamp(p.z, -66, 100);
}

function updateDrive(dt) {
  const k = player.keys || {};
  if (k.KeyH) carHorn();
  if (k.KeyF || k.Escape) { getOutCar(); return; }
  let steer = player.joy.x || 0;
  if (k.KeyA || k.ArrowLeft) steer -= 1;
  if (k.KeyD || k.ArrowRight) steer += 1;
  steer = clamp(steer, -1, 1);
  let accel = CAR.accel || k.KeyW || k.ArrowUp;
  let brake = CAR.brake || k.Space || k.KeyS || k.ArrowDown;
  let rev = CAR.rev || (k.KeyS && CAR.speed <= 0.4);
  if (k.KeyS && CAR.speed > 0.4) { brake = true; rev = false; }

  if (accel && !rev) CAR.speed += 10 * dt;
  if (rev) CAR.speed -= 7 * dt;
  if (brake && CAR.speed > 0.15) CAR.speed = Math.max(0, CAR.speed - 16 * dt);
  if (!accel && !rev && !brake) CAR.speed *= Math.pow(0.22, dt);
  CAR.speed = clamp(CAR.speed, -6, 18);

  const grip = clamp(Math.abs(CAR.speed) / 5, 0.25, 1);
  CAR.yaw -= steer * 1.35 * grip * dt * (CAR.speed >= 0 ? 1 : -1);

  const fwdX = -Math.sin(CAR.yaw), fwdZ = -Math.cos(CAR.yaw);
  CAR.x += fwdX * CAR.speed * dt;
  CAR.z += fwdZ * CAR.speed * dt;
  const p = { x: CAR.x, z: CAR.z };
  collideCar(p, 1.7);
  CAR.x = p.x; CAR.z = p.z;

  CAR.mesh.position.set(CAR.x, 0, CAR.z);
  CAR.mesh.rotation.y = CAR.yaw + Math.PI;
  player.pos.x = CAR.x; player.pos.z = CAR.z; player.yaw = CAR.yaw;

  /* third-person chase camera */
  const back = 8.2, height = 3.6;
  const want = CAR.cam; want.set(CAR.x - fwdX * back, height, CAR.z - fwdZ * back);
  camera.position.lerp(want, 1 - Math.pow(0.08, dt));
  CAR.look.set(CAR.x + fwdX * 4, 1.0, CAR.z + fwdZ * 4);
  camera.up.set(0, 1, 0);
  camera.lookAt(CAR.look);
  camera.rotation.order = 'YXZ';

  if (CAR.hornT > 0) CAR.hornT -= dt;
  const el = $('#carSpeed');
  if (el) el.textContent = '🚗 ' + Math.abs(CAR.speed * 2.237).toFixed(0) + ' mph' + (CAR.speed < -0.3 ? '  R' : '');

  /* near a shop? hint */
  /* get-in button stays hidden while driving */
}

const _uw80 = updateWalk;
updateWalk = function (dt) {
  if (CAR.on) { if (X && X.drone) return _uw80(dt); updateDrive(dt); return; }
  /* show Get in when close */
  const gi = $('#bGetIn');
  if (gi && S.mode === 'walk') {
    const d = Math.hypot(player.pos.x - CAR.x, player.pos.z - CAR.z);
    gi.classList.toggle('on', d < 4.2 && d > 0.2);
  }
  return _uw80(dt);
};

const _setMode80 = setMode;
setMode = function (m) {
  if (CAR.on && m !== 'walk') getOutCar();
  _setMode80(m);
  if (m === 'walk' && CAR.on) $('#hud').classList.add('car');
};

if (typeof emptyCarPark === 'function') {
  const _ecp = emptyCarPark;
  emptyCarPark = function () {
    _ecp();
    if (CAR.mesh) CAR.mesh.visible = true;
  };
}

const _gameState80 = typeof gameState === 'function' ? gameState : null;
gameState = function () {
  const st = _gameState80 ? _gameState80() : {};
  st.car = { x: CAR.x, z: CAR.z, yaw: CAR.yaw };
  return st;
};
const _gameLoad80 = typeof gameLoad === 'function' ? gameLoad : null;
gameLoad = function () {
  const r = _gameLoad80 ? _gameLoad80() : null;
  const st = (typeof LS === 'function' && LS('save')) || {};
  if (st.car && CAR.mesh) {
    CAR.x = st.car.x; CAR.z = st.car.z; CAR.yaw = st.car.yaw || 0; CAR.speed = 0;
    CAR.mesh.position.set(CAR.x, 0, CAR.z);
    CAR.mesh.rotation.y = CAR.yaw + Math.PI;
  }
  return r;
};
/* apply saved car if a save already exists this session */
try {
  const st = (typeof LS === 'function' && LS('save')) || {};
  if (st.car && CAR.mesh && typeof st.car.x === 'number') {
    CAR.x = st.car.x; CAR.z = st.car.z; CAR.yaw = st.car.yaw || CAR.yaw;
    CAR.mesh.position.set(CAR.x, 0, CAR.z);
    CAR.mesh.rotation.y = CAR.yaw + Math.PI;
  }
} catch (e) {}

try {
  if (window.__game) Object.assign(window.__game, {
    CAR, getInCar, getOutCar, openShop80, SHOPS80, VERSION, LIGHTS80, updateDrive
  });
} catch (e) {}

/* ===== v8.1 — town world: playground, pitch, station, emergency, night lamps ===== */

const TOWN81 = { ev: [], train: null, glows: [], sirenT: 0 };

function addGlowLamp(x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe7b0, transparent: true, opacity: 0, depthWrite: false, fog: false }));
  m.position.set(x, y, z); (parent || scene).add(m);
  TOWN81.glows.push(m);
  return m;
}

(function playgroundAndPitch() {
  const host = (PERF && PERF.groups && PERF.groups.town) || scene;
  const g = new THREE.Group();
  /* swings in Millfield Park */
  const sx = 93, sz = 49;
  box(3.6, 0.1, 0.1, M(0x555555), 0, 2.2, 0, g);
  for (const x of [-1.5, 1.5]) box(0.08, 2.2, 0.08, M(0x555555), x, 1.1, 0, g);
  for (const x of [-0.6, 0.6]) {
    box(0.03, 1.1, 0.03, M(0x333333), x, 1.1, 0, g);
    box(0.45, 0.06, 0.16, M(0x1d4e89), x, 0.55, 0, g);
  }
  /* slide */
  box(0.5, 1.5, 0.5, M(0xeeeeee), 3.2, 0.75, 0, g);
  const sl = box(0.5, 0.08, 2.2, M(0xc8102e), 3.2, 0.9, 1.1, g); sl.rotation.x = -0.7;
  box(0.08, 0.9, 0.08, M(0xeeeeee), 3.0, 0.45, 1.9, g);
  box(0.08, 0.9, 0.08, M(0xeeeeee), 3.4, 0.45, 1.9, g);
  /* roundabout */
  const rb = cyl(0.9, 0.9, 0.12, M(0xf39200), 10, g); rb.position.set(-3.1, 0.2, 1.2);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    box(0.08, 0.35, 0.5, M(0x0b1f5c), -3.1 + Math.cos(a) * 0.55, 0.42, 1.2 + Math.sin(a) * 0.55, g);
  }
  /* two children playing – only if not LOW too heavy, still add 2 */
  for (let i = 0; i < 2; i++) {
    const p = (typeof buildPerson === 'function') ? buildPerson() : box(0.3, 1.1, 0.3, M(0xffcc99), 0, 0.55, 0, g);
    p.position.set(-1 + i * 2.2, 0, 1.6); p.rotation.y = i ? -0.6 : 0.4; g.add(p);
  }
  const sign = textPanel(3.4, 0.45, 'PLAYGROUND', { bg: '#2f6b32', fg: '#fff', px: 0.7 }, 256);
  sign.position.set(0, 1.4, 3.2); g.add(sign);
  g.position.set(sx, 0, sz);
  host.add(g);
  addI({ pos: V(sx, 1, sz), r: 3.2, prio: 1.4, label: () => '🎠 Millfield playground', use: () => say('🎠 Kids are on the swings and the slide – the park is a lovely place to wander.', 2800) });
  if (typeof dest === 'function') dest('Playground', sx, sz + 2, 0, Math.PI, 'Outside');

  /* football pitch south-east of the park */
  const px = 128, pz = 36;
  const pitch = new THREE.Group();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(22, 14), new THREE.MeshLambertMaterial({ color: 0x3d8f3a }));
  grass.rotation.x = -Math.PI / 2; grass.position.y = 0.025; pitch.add(grass);
  const lineM = B(0xf5f5f0);
  box(20.4, 0.03, 0.08, lineM, 0, 0.04, 6.5, pitch);
  box(20.4, 0.03, 0.08, lineM, 0, 0.04, -6.5, pitch);
  box(0.08, 0.03, 13, lineM, 10.2, 0.04, 0, pitch);
  box(0.08, 0.03, 13, lineM, -10.2, 0.04, 0, pitch);
  box(0.08, 0.03, 13, lineM, 0, 0.04, 0, pitch);
  const circ = new THREE.Mesh(new THREE.RingGeometry(1.7, 1.85, 20), new THREE.MeshBasicMaterial({ color: 0xf5f5f0, side: THREE.DoubleSide }));
  circ.rotation.x = -Math.PI / 2; circ.position.y = 0.04; pitch.add(circ);
  function goal(x, ry) {
    const gg = new THREE.Group();
    box(0.08, 1.6, 0.08, M(0xeeeeee), 0, 0.8, 2.0, gg);
    box(0.08, 1.6, 0.08, M(0xeeeeee), 0, 0.8, -2.0, gg);
    box(0.08, 0.08, 4.08, M(0xeeeeee), 0, 1.6, 0, gg);
    gg.position.x = x; gg.rotation.y = ry || 0; pitch.add(gg);
  }
  goal(-10.0, 0); goal(10.0, 0);
  const ps = textPanel(4.2, 0.5, 'MILLFIELD PITCH', { bg: '#1b5e20', fg: '#fff', px: 0.65 }, 256);
  ps.position.set(0, 1.5, 8.2); pitch.add(ps);
  /* a ball + two kickabout people */
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), M(0xf5f5f0)); ball.position.set(1.2, 0.18, 0.4); pitch.add(ball);
  TOWN81.ball = ball;
  for (let i = 0; i < 2; i++) {
    const p = (typeof buildPerson === 'function') ? buildPerson() : box(0.3, 1.1, 0.3, M(0x1565c0), 0, 0.55, 0, pitch);
    p.position.set(-2 + i * 5, 0, i ? -1 : 1); pitch.add(p);
  }
  pitch.position.set(px, 0, pz);
  host.add(pitch);
  addI({ pos: V(px, 1, pz), r: 6, prio: 1.2, label: () => '⚽ Millfield Pitch', use: () => say('⚽ A friendly kick-about on the park pitch. The goals are up and the grass is tidy.', 2600) });
  if (typeof dest === 'function') dest('Football pitch', px, pz + 6, 0, Math.PI, 'Outside');
})();

(function millfieldStation() {
  const host = (PERF && PERF.groups && PERF.groups.town) || scene;
  const g = new THREE.Group();
  const sx = 78, sz = 30;
  /* tracks – instanced sleepers */
  const track = new THREE.Group();
  box(80, 0.08, 0.2, M(0x444444), 20, 0.08, 0, track);
  box(80, 0.08, 0.2, M(0x444444), 20, 0.08, 1.4, track);
  const sl = new THREE.InstancedMesh(new THREE.BoxGeometry(0.8, 0.08, 2.0), M(0x5c3a1e), 40);
  const dum = new THREE.Object3D();
  for (let i = 0; i < 40; i++) { dum.position.set(i * 2.0, 0.04, 0.7); dum.updateMatrix(); sl.setMatrixAt(i, dum.matrix); }
  track.add(sl);
  track.position.set(-20, 0, 0); g.add(track);
  /* platform + hall */
  box(24, 0.5, 3.2, M(0x9aa0a6), 0, 0.4, 3.2, g);
  box(10, 3.2, 4.4, M(0xd8d2c8), -4, 2.1, 5.8, g);
  box(10.3, 0.45, 4.6, M(0x0b1f5c), -4, 3.75, 5.8, g);
  const sg = textPanel(7.2, 0.7, 'MILLFIELD STATION', { bg: '#0b1f5c', fg: '#ffd400', sub: 'Platform 1 · Town & Coast', subFg: '#fff', px: 0.55 }, 256);
  sg.position.set(-4, 3.8, 8.2); g.add(sg);
  box(2.4, 2.2, 0.08, M(0x89c4e8), -4, 1.6, 8.05, g);
  addCol(sx - 4, sz + 5.8, 10.3, 4.6);
  addCol(sx, sz + 3.2, 24, 2.4);
  /* lamp glows on the platform */
  addGlowLamp(-8, 3.3, 3.2, g); addGlowLamp(6, 3.3, 3.2, g);
  g.position.set(sx, 0, sz);
  host.add(g);
  /* a little train that shuttles */
  const tr = new THREE.Group();
  box(3.4, 1.6, 1.6, M(0x1d4e89), 0, 1.15, 0.7, tr);
  box(2.8, 0.9, 1.5, M(0x89c4e8), 0, 2.15, 0.7, tr);
  box(3.2, 1.4, 1.55, M(0xeeeeee), -3.6, 1.05, 0.7, tr);
  box(3.2, 1.4, 1.55, M(0xc8102e), -7.0, 1.05, 0.7, tr);
  for (const x of [1.1, -1.1, -2.6, -4.6, -6.0, -8.0]) {
    const w = cyl(0.28, 0.28, 0.18, M(0x111111), 8, tr); w.rotation.z = Math.PI / 2; w.position.set(x, 0.3, 0.05);
    const w2 = w.clone(); w2.position.z = 1.35; tr.add(w2);
  }
  const nose = textPanel(1.4, 0.3, 'COASTER', { bg: '#1d4e89', fg: '#fff', px: 0.7 }, 128);
  nose.position.set(1.75, 1.5, 0.7); nose.rotation.y = Math.PI / 2; tr.add(nose);
  tr.position.set(sx + 8, 0, sz + 0.7);
  host.add(tr);
  TOWN81.train = { m: tr, x: sx + 8, t: 0, dir: 1, z: sz + 0.7 };
  addI({ pos: V(sx - 4, 1, sz + 8), r: 2.6, prio: 1.6, label: () => '🚂 Millfield Station', use: () => say('🚂 Millfield Station – trains on the Town & Coast line rumble through. Watch from the platform!', 2800) });
  if (typeof dest === 'function') dest('Millfield Station', sx, sz + 8, 0, Math.PI, 'Outside');
})();

(function emergencyCars() {
  function lightBar(parent, col) {
    const b = box(0.7, 0.12, 0.28, B(col), 0, 1.62, -0.15, parent);
    return b;
  }
  const hostTown = (PERF && PERF.groups && PERF.groups.town) || scene;
  /* police – reuse builder if present */
  let police;
  if (typeof buildPoliceCar === 'function') police = buildPoliceCar();
  else { police = buildCar(0x1a237e); lightBar(police, 0x3b82f6); }
  police.position.set(100, 0, 77.6); scene.add(police);
  const amb = buildCar(0xf5f5f0);
  box(1.82, 0.5, 1.6, M(0xf39200), 0, 1.15, 0.1, amb);
  const abar = lightBar(amb, 0x22c55e);
  amb.position.set(140, 0, 74.4); scene.add(amb);
  if (hostTown && hostTown !== scene) { try { hostTown.attach(police); hostTown.attach(amb); } catch (e) {} }
  TOWN81.ev.push({ m: police, x: 100, z: 77.6, v: 11, lane: 1, kind: 'police', bar: police }, { m: amb, x: 140, z: 74.4, v: -10, lane: -1, kind: 'ambulance', bar: abar });
})();

function updateTown81(dt) {
  /* train shuttle */
  const T = TOWN81.train;
  if (T && T.m && !(PERF && PERF.groups && PERF.groups.town && !PERF.groups.town.visible)) {
    T.t += dt;
    T.x += T.dir * 9 * dt;
    if (T.x > 150) T.dir = -1;
    if (T.x < 50) T.dir = 1;
    T.m.position.x = T.x; T.m.position.z = T.z;
    T.m.rotation.y = T.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  if (TOWN81.ball) TOWN81.ball.position.x = 1.2 + Math.sin(now() / 700) * 1.6;
  /* emergency AI along the high street, flashing */
  TOWN81.sirenT += dt;
  const flash = Math.sin(now() / 80) > 0;
  for (const c of TOWN81.ev) {
    if (!c.m) continue;
    if (PERF && PERF.groups && PERF.groups.town && !PERF.groups.town.visible && !(CAR && CAR.on && CAR.x > 50)) continue;
    const hx = c.lane > 0 ? 1 : -1;
    if (typeof lightStop === 'function' && lightStop(c.x, c.z, hx, 0)) { /* creep */ c.x += hx * 0.4 * dt; }
    else c.x += hx * Math.abs(c.v) * dt;
    if (c.lane > 0) { if (c.x > 190) c.x = 72; c.z = 77.6; c.m.rotation.y = Math.PI / 2; }
    else { if (c.x < 72) c.x = 190; c.z = 74.4; c.m.rotation.y = -Math.PI / 2; }
    c.m.position.x = c.x; c.m.position.z = c.z;
    /* flash light bar if we can find a child basic-material box on top */
    c.m.traverse(o => {
      if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.position.y > 1.4 && o !== c.m) {
        o.material.color.setHex(c.kind === 'ambulance' ? (flash ? 0x22c55e : 0xf8fafc) : (flash ? 0x3b82f6 : 0xef4444));
      }
    });
  }
  /* soft siren only when nearby */
  if (S.mode === 'walk' && !LOW && TOWN81.ev.length) {
    const px = (CAR && CAR.on) ? CAR.x : player.pos.x, pz = (CAR && CAR.on) ? CAR.z : player.pos.z;
    for (const c of TOWN81.ev) {
      const d = Math.hypot(c.x - px, c.z - pz);
      if (d < 18 && TOWN81.sirenT > 1.6) { TOWN81.sirenT = 0; tone(c.kind === 'police' ? 880 : 620, 0.12, 'sine', 0.03 * clamp(1 - d / 18, 0, 1)); }
    }
  }
}

const _ut81 = typeof updateTown === 'function' ? updateTown : function () {};
updateTown = function (dt) { _ut81(dt); updateTown81(dt); };

/* night-time street lamp glows (no extra point lights) */
(function moreStreetGlows() {
  const spots = [];
  for (let i = 0; i < (LOW ? 6 : 12); i++) spots.push([85 + i * 8, 5.2, i % 2 ? 81.2 : 70.8]);
  for (let z = 24; z <= 72; z += 16) spots.push([28, 5.2, z]);
  const host = scene;
  for (const [x, y, z] of spots) addGlowLamp(x, y, z, host);
})();

const _applyEnv81 = typeof applyEnv === 'function' ? applyEnv : null;
if (_applyEnv81) {
  applyEnv = function () {
    _applyEnv81();
    let h = X.tod; if (X.timeMode === 'day') h = 13; if (X.timeMode === 'sunset') h = 17.9; if (X.timeMode === 'night') h = 22.5;
    const n = (typeof dnState === 'function') ? dnState(h).n : 0;
    for (const m of TOWN81.glows) {
      if (!m.material) continue;
      m.material.opacity = n * 0.9;
      m.visible = n > 0.12;
    }
  };
}

try {
  if (window.__game) Object.assign(window.__game, { TOWN81, VERSION, applyEnv });
} catch (e) {}

/* v8.2 — events: halloween, storm flood, grand opening, celebrity, specialbuys highlight, xmas-rush snow */
const EV82 = { cur: 'none', g: {}, flood: null, crowd: [], t: 0, celeb: null };

function ev82Group(id) {
  if (EV82.g[id]) return EV82.g[id];
  const g = new THREE.Group(); g.name = 'ev82-' + id; scene.add(g); EV82.g[id] = g; return g;
}
function ev82Clear(except) {
  for (const k of Object.keys(EV82.g)) if (k !== except) EV82.g[k].visible = false;
  if (except !== 'storm' && EV82.flood) EV82.flood.visible = false;
  for (const p of EV82.crowd) { if (p.parent) p.parent.remove(p); } EV82.crowd = [];
  if (except !== 'celeb') EV82.celeb = null;
}

function ev82Banner(g, x, y, z, ry, title, sub, bg, fg) {
  const p = textPanel(4.4, 0.95, title, { bg, fg, sub, px: 0.55 }, 1024);
  p.position.set(x, y, z); p.rotation.y = ry; g.add(p);
  const b = p.clone(); b.rotation.y = ry + Math.PI; b.position.z += ry ? 0 : -0.02; g.add(b);
}

function ev82Pumpkin(g, x, z, s) {
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.28 * s, 8, 6), M(0xf39200));
  body.scale.y = 0.82; body.position.set(x, 0.22 * s, z); g.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.04 * s, 0.12 * s, 5), M(0x3d6b1a));
  stem.position.set(x, 0.42 * s, z); g.add(stem);
}

function buildHalloween() {
  const g = ev82Group('hallo'); while (g.children.length) g.remove(g.children[0]);
  ev82Banner(g, -8.8, 3.6, 5.9, 0, 'HALLOWEEN', 'Costumes welcome · pumpkin trail out front', '#f39200', '#1a0a00');
  ev82Banner(g, 0, 3.7, -8, 0, 'TRICK OR TREAT', 'Pick a pumpkin · have fun!', '#1a0a00', '#f39200');
  const N = LOW ? 10 : 22;
  for (let i = 0; i < N; i++) {
    const x = -16 + (i % 11) * 2.6 + (i % 3) * 0.2, z = 7.2 + (i % 2) * 1.6 + (i > 11 ? 1.4 : 0);
    ev82Pumpkin(g, x, z, rand(0.7, 1.4));
  }
  for (let i = 0; i < 4; i++) ev82Pumpkin(g, 12.3 + (i % 2 ? 0.7 : -0.7), -22 + i * 2.2, 1.1);
  g.visible = false;
}
function halloCostume(p, kind) {
  if (kind === 'witch') {
    const h = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.42, 8), M(0x222222)); h.position.y = 1.86; p.add(h);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 10), M(0x222222)); brim.position.y = 1.68; p.add(brim);
  } else if (kind === 'pumpkin') {
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M(0xf39200)); h.position.y = 1.72; h.scale.y = 0.9; p.add(h);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.1, 5), M(0x3d6b1a)); st.position.y = 1.94; p.add(st);
  } else {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.7, 0.12), M(0x111111)); c.position.set(0, 1.15, -0.18); p.add(c);
  }
}
function startHalloween() {
  ev82Clear('hallo'); if (!EV82.g.hallo) buildHalloween(); EV82.g.hallo.visible = true; EV82.cur = 'hallo';
  announce('Happy Halloween shoppers! Come in costume, and don’t miss the pumpkin trail out the front.', 4200);
  const kinds = ['witch', 'pumpkin', 'cape'];
  for (let i = 0; i < (LOW ? 3 : 5); i++) {
    const p = buildPerson(); halloCostume(p, kinds[i % 3]);
    p.position.set(-14 + i * 3.2, 0, 8.4); scene.add(p); EV82.crowd.push(p);
  }
  say('🎃 Halloween is on! Pumpkins out front, costumes in the car park.', 3200);
}

function buildFlood() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(92, 48, 4, 4), new THREE.MeshBasicMaterial({ color: 0x3a6a8a, transparent: true, opacity: 0.42, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.08, 32); m.visible = false; scene.add(m); EV82.flood = m;
}
function startStorm() {
  ev82Clear('storm'); EV82.cur = 'storm';
  if (!EV82.flood) buildFlood(); EV82.flood.visible = true;
  setWeather('rain');
  announce('A storm is passing over. Please take care in the car park — there is standing water by the bays.', 4200);
  say('⛈ Storm with flooding in the car park. Watch your step!', 3200);
}

function buildOpening() {
  const g = ev82Group('open'); while (g.children.length) g.remove(g.children[0]);
  ev82Banner(g, -8.8, 3.45, 5.95, 0, 'GRAND OPENING', 'Balloons · smiles · free stickers at the door', '#00005f', '#ffd400');
  ev82Banner(g, 12, 3.6, -8, 0, 'WE’RE OPEN!', 'Come and say hello', '#f39200', '#fff');
  const cols = [0xc8102e, 0xffd400, 0x1e88e5, 0xffffff, 0xf39200, 0x43a047];
  const N = LOW ? 16 : 36;
  for (let i = 0; i < N; i++) {
    const x = -18 + (i % 12) * 1.7, z = 6.4 + Math.floor(i / 12) * 1.1, y = 2.4 + (i % 5) * 0.22;
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), M(cols[i % cols.length]));
    s.position.set(x, y, z); s.userData.bob = rand(0, 6); g.add(s);
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, y - 0.05, 3), M(0xeeeeee));
    str.position.set(x, (y - 0.05) / 2, z); g.add(str);
  }
  g.visible = false;
}
function startOpening() {
  ev82Clear('open'); if (!EV82.g.open) buildOpening(); EV82.g.open.visible = true; EV82.cur = 'open';
  announce('Welcome, everyone! Today is our grand opening. Balloons are out the front — come in and say hello!', 4200);
  say('🎈 Grand opening! Balloons at the entrance.', 3000);
  [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.12, 'triangle', 0.06, i * 0.1));
}

function startCeleb() {
  ev82Clear('celeb'); EV82.cur = 'celeb';
  const g = ev82Group('celeb'); while (g.children.length) g.remove(g.children[0]); g.visible = true;
  ev82Banner(g, -8.8, 3.7, 5.95, 0, 'PIPPA BRIGHT', 'Starlight Saturday is in store today!', '#c8102e', '#fff');
  const star = buildPerson();
  box(0.48, 0.7, 0.28, M(0xff69b4), 0, 1.12, 0, star);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), M(0xffd54f)); hair.position.y = 1.72; star.add(hair);
  const tiara = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 5), M(0xffd400)); tiara.position.y = 1.92; star.add(tiara);
  star.position.set(-6.4, 0, 7.2); star.rotation.y = Math.PI; scene.add(star); EV82.celeb = star; EV82.crowd.push(star);
  for (let i = 0; i < (LOW ? 2 : 4); i++) {
    const p = buildPerson(); p.position.set(-9.6 + i * 1.5, 0, 8.6); p.rotation.y = Math.PI; scene.add(p); EV82.crowd.push(p);
  }
  announce('Shoppers, we have a special guest! Pippa Bright from Starlight Saturday is visiting the store. Please come and say hello out the front.', 4800);
  say('🌟 Pippa Bright is visiting! Say hello out the front.', 3200);
  addI({ posFn: () => EV82.celeb ? EV82.celeb.position : V(0, 0, -999), r: 2.2, prio: 5,
    label: () => EV82.cur === 'celeb' && EV82.celeb ? '🌟 Say hello to Pippa Bright' : null,
    use: () => { if (EV82.cur !== 'celeb') return; say('🌟 Pippa Bright: “Hello! Thanks for coming — you’re a star!” +2 🪙', 3200); addCoins(2); tone(880, 0.12, 'sine', 0.07); } });
}

function startSpecials() {
  ev82Clear('special'); EV82.cur = 'special';
  const g = ev82Group('special'); while (g.children.length) g.remove(g.children[0]); g.visible = true;
  ev82Banner(g, SB.x, 3.2, -8.2, 0, 'TODAY’S SPECIALBUYS', 'Middle aisle only · when it’s gone, it’s gone!', '#1f5fbf', '#ffd400');
  ev82Banner(g, SB.x, 3.2, -20, Math.PI / 2, 'SPECIALBUYS', 'Grab a bargain in the middle aisle', '#ffd400', '#1f5fbf');
  announce('Attention shoppers! Today’s Specialbuys are out in the middle aisle. When it’s gone, it’s gone!', 4200);
  say('🛍 Middle aisle Specialbuys are on — head to the yellow and blue signs.', 3200);
}

const _startRush82 = startRush;
startRush = function (kind, secs) {
  _startRush82(kind, secs);
  if (kind === 'xe') { setWeather('snow'); if (!X.xmasLights) setXmas(true); }
};

const _xcr82 = extraCtrlRows;
extraCtrlRows = function (row) {
  return _xcr82(row) +
    row('🎃 Halloween', `<button data-c="ev82_hallo">START</button>`) +
    row('⛈ Storm & flood', `<button data-c="ev82_storm">START</button>`) +
    row('🎈 Grand opening', `<button data-c="ev82_open">START</button>`) +
    row('🌟 Celebrity visit', `<button data-c="ev82_celeb">START</button>`) +
    row('🛍 Middle aisle specials', `<button data-c="ev82_sb">START</button>`) +
    row('🧹 Clear event décor', `<button data-c="ev82_off">CLEAR</button>`);
};
$('#tabCtrl').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.c || !b.dataset.c.startsWith('ev82_')) return;
  const c = b.dataset.c; closeModal(); S.paused = false;
  if (c === 'ev82_hallo') startHalloween();
  else if (c === 'ev82_storm') startStorm();
  else if (c === 'ev82_open') startOpening();
  else if (c === 'ev82_celeb') startCeleb();
  else if (c === 'ev82_sb') startSpecials();
  else if (c === 'ev82_off') { ev82Clear(); EV82.cur = 'none'; say('Event décor cleared.'); }
});

const _um82 = updateMore;
updateMore = function (dt) {
  _um82(dt);
  if (EV82.cur === 'storm' && EV82.flood && EV82.flood.visible) {
    EV82.flood.position.y = 0.07 + Math.sin(now() / 900) * 0.015;
    EV82.flood.material.opacity = 0.36 + Math.sin(now() / 700) * 0.06;
  }
  if (EV82.g.open && EV82.g.open.visible) {
    for (const ch of EV82.g.open.children) if (ch.userData.bob != null) ch.position.y += Math.sin(now() / 500 + ch.userData.bob) * 0.002;
  }
};

Object.assign(window.__game, { EV82, startHalloween, startStorm, startOpening, startCeleb, startSpecials, ev82Clear });

/* v8.3 — jobs & progress: mystery shopper, guard duty, EOTM wall, staff games, giant/tiny, boss phone, owner mode */
const JOB83 = { scale: 1, owner: !!(typeof LS === 'function' && (LS('prog') || {}).owner83), guard: false, cams: {}, guardWalk: false, inbox: [], unread: 0, lastMys: 0, eotm: 'DOMINIK', wallTex: null };

(function seedInbox() {
  JOB83.inbox.push(
    { from: 'Pat Quinn', t: '08:12', txt: 'Morning! Can you check the self-checkouts for me please? 😊' },
    { from: 'Pat Quinn', t: '10:40', txt: 'A mystery shopper may pop in later – just be your usual lovely self.' },
    { from: 'Pat Quinn', t: '12:05', txt: 'Don’t forget a fresh batch in the bakery oven if you get a minute.' }
  );
  JOB83.unread = 1;
})();

function setScale83(s) {
  JOB83.scale = s;
  say(s > 1.2 ? '🦒 Giant mode! The aisles look tiny from up here.' : s < 0.8 ? '🐭 Tiny mode! Everything looks huge.' : '👤 Back to normal size.');
  tone(s > 1 ? 220 : s < 1 ? 880 : 440, 0.12, 'sine', 0.07);
}

function buildEotmWall() {
  const t = canvasTex(512, 640, (c, w, h) => {
    c.fillStyle = '#3e2723'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffd400'; c.fillRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#fff8e7'; c.fillRect(28, 28, w - 56, h - 56);
    c.fillStyle = '#00005f'; c.font = 'bold 36px Arial'; c.textAlign = 'center';
    c.fillText('EMPLOYEE OF', w / 2, 80); c.fillText('THE MONTH', w / 2, 122);
    c.fillStyle = '#c8b48a'; c.fillRect(w / 2 - 90, 150, 180, 220);
    c.fillStyle = '#f3d6b5'; c.beginPath(); c.arc(w / 2, 230, 44, 0, 7); c.fill();
    c.fillStyle = '#00005f'; c.fillRect(w / 2 - 50, 275, 100, 80);
    c.fillStyle = '#c8102e'; c.font = 'bold 32px Arial'; c.fillText(JOB83.eotm, w / 2, 420);
    c.fillStyle = '#333'; c.font = '22px Arial'; c.fillText('Star of the store!', w / 2, 460);
    c.fillStyle = '#00005f'; c.font = '18px Arial'; c.fillText('Tap to put your name up', w / 2, 530);
  });
  JOB83.wallTex = t;
  const p = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.32), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  p.position.set(4.13, 1.62, -32.05); p.rotation.y = Math.PI / 2; scene.add(p); JOB83.wall = p;
  addI({ pos: V(4.6, 1.5, -32.05), r: 1.4, label: () => '⭐ Employee of the month wall', use: () => {
    JOB83.eotm = 'DOMINIK';
    const c = t.userData.g, w = t.userData.canvas.width, h = t.userData.canvas.height;
    if (c) { c.fillStyle = '#fff8e7'; c.fillRect(40, 390, w - 80, 50); c.fillStyle = '#c8102e'; c.font = 'bold 32px Arial'; c.textAlign = 'center'; c.fillText(JOB83.eotm, w / 2, 420); t.needsUpdate = true; }
    say('⭐ You’re Employee of the Month! Your photo is on the staff-room wall.', 3200); addCoins(2); tone(880, 0.1, 'sine', 0.07);
  } });
}

function openPhone83() {
  JOB83.unread = 0; refreshPhone83();
  const rows = JOB83.inbox.map(m => `<div class="phMsg"><b>${m.from}</b> <small>${m.t}</small><br>${m.txt}</div>`).join('');
  showInfo('📱 Texts from your boss', `<p>Pat Quinn, area manager, keeps in touch on your work phone.</p><div class="phThread">${rows}</div><p class="fine">New messages pop up as you work.</p>`);
}
function pushText83(txt, silent) {
  const h = typeof fmtTime === 'function' ? fmtTime(X.tod || 13) : '15:00';
  JOB83.inbox.push({ from: 'Pat Quinn', t: h, txt }); JOB83.unread++;
  refreshPhone83();
  if (!silent) say('📱 New text from Pat Quinn, your boss.', 2400);
}
function ensurePhoneBtn() {
  if ($('#bPhone')) return $('#bPhone');
  const b = document.createElement('button'); b.id = 'bPhone'; b.type = 'button'; b.title = 'Work phone';
  b.innerHTML = '📱<span class="n" hidden></span>';
  b.onclick = () => { ac(); openPhone83(); };
  document.body.appendChild(b);
  if (!$('#css83')) {
    const s = document.createElement('style'); s.id = 'css83';
    s.textContent = `#bPhone{position:fixed;right:12px;bottom:210px;z-index:35;width:48px;height:48px;border:0;border-radius:50%;background:#00005f;color:#fff;font-size:22px;box-shadow:0 2px 8px #0006}
      #bPhone .n{position:absolute;top:-4px;right:-4px;background:#c8102e;color:#fff;border-radius:10px;min-width:18px;padding:0 5px;font:bold 11px Arial}
      .phThread{max-height:240px;overflow:auto;text-align:left}
      .phMsg{background:#eef2ff;border-radius:10px;padding:8px 10px;margin:6px 0;font-size:14px}
      .phMsg small{color:#666;margin-left:6px}`;
    document.head.appendChild(s);
  }
  return b;
}
function refreshPhone83() {
  const b = ensurePhoneBtn(), n = b.querySelector('.n');
  if (n) { n.hidden = !JOB83.unread; n.textContent = JOB83.unread || ''; }
}

function startMystery() {
  if (JOB83.mys && JOB83.mys.parent) scene.remove(JOB83.mys);
  const p = buildPerson(); p.position.set(-2, 0, -12); scene.add(p); JOB83.mys = p; JOB83.mysT = 18;
  say('🕵️ A mystery shopper is in the store… be helpful and keep things tidy!', 3200);
  announce('Just a normal shopping day – please look after every customer.', 3000);
}
function finishMystery() {
  if (!JOB83.mys) return;
  scene.remove(JOB83.mys); JOB83.mys = null;
  const stars = (world.lightsOn !== false && !X.closed && !PWR.on) ? 5 : 4;
  JOB83.lastMys = stars;
  const comment = stars >= 5 ? 'Friendly staff, tidy aisles and a lovely welcome. Gold star!' : 'Nice staff – just a few bits to tidy and the store will shine.';
  showInfo('🕵️ Mystery shopper report', `<p>Alex Hart, mystery shopper, has left a rating.</p><p style="font-size:28px">${'⭐'.repeat(stars)}${'☆'.repeat(5 - stars)}</p><p>${comment}</p>`);
  addCoins(3 + stars); pushText83(`The mystery shopper gave us ${stars} stars. Proud of you! – Pat`);
}

function startGuard() {
  JOB83.guard = true; JOB83.cams = {}; JOB83.guardWalk = false; JOB83.parkOk = false; JOB83.shopOk = false;
  say('🛡 Security shift started. Check 3 CCTV cameras in the office, then walk the shop and the car park.', 4000);
}
function maybeEndGuard() {
  if (!JOB83.guard || !JOB83.guardWalk || !JOB83.parkOk || !JOB83.shopOk) return;
  JOB83.guard = false;
  showInfo('🛡 Shift complete', '<p>All cameras checked and the store is quiet. Well done, officer!</p>');
  addCoins(5); pushText83('Thanks for covering a security shift today. The CCTV log looks great. – Pat');
}

function setOwner83(on) {
  JOB83.owner = !!on;
  try { const p = LS('prog') || {}; p.owner83 = JOB83.owner; SS('prog', p); } catch (e) {}
  if (JOB83.owner) {
    if ((X.rank || 0) < 4) { X.rank = 4; X.xp = Math.max(X.xp || 0, 750); if (typeof refreshRankHUD === 'function') refreshRankHUD(); }
    say('🏬 You’re the store owner now! Spend takings on upgrades, read texts from Pat, and check the office PC.', 4000);
    pushText83('Congratulations – this store is yours to run. I’m only a text away if you need me. – Pat');
  } else say('You’re back on the shop floor as a colleague.');
}

function openMugGame() {
  let n = 0;
  showInfo('☕ Mug stack', `<p>Tap <b>Stack</b> to add a mug. Get 5 in a tower without rushing!</p><div id="mugTower" style="font-size:32px;min-height:40px"></div><button id="mugGo" class="big">Stack</button><p id="mugMsg"></p>`);
  setTimeout(() => {
    const b = $('#mugGo'); if (!b) return;
    let last = 0;
    b.onclick = () => {
      const t = now();
      if (t - last < 280 && n > 0) { $('#mugMsg').textContent = 'Whoops – the tower wobbled! Try a steadier rhythm.'; n = 0; $('#mugTower').textContent = ''; tone(200, 0.1, 'square', 0.05); last = t; return; }
      last = t; n++; $('#mugTower').textContent = '☕'.repeat(n);
      tone(600 + n * 80, 0.06, 'sine', 0.06);
      if (n >= 5) { $('#mugMsg').textContent = 'Perfect tower! +2 🪙'; addCoins(2); b.disabled = true; }
    };
  }, 30);
}
function openQuiz83() {
  const Q = [
    ['What bus goes into town?', ['Route 7', 'Route 99', 'The night bus'], 0],
    ['Specialbuys signs are…', ['Yellow and blue', 'All green', 'Pink and gold'], 0],
    ['Who is the Starlight Saturday visitor?', ['Pippa Bright', 'Captain Toast', 'Mr Monday'], 0]
  ];
  let i = 0, score = 0;
  const ask = () => {
    const [q, opts, a] = Q[i];
    showInfo('🎮 Tea-break quiz', `<p><b>${q}</b></p><div class="drinkGrid">${opts.map((o, k) => `<button data-q="${k}">${o}</button>`).join('')}</div>`);
    setTimeout(() => {
      $('#infoB').querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
        if (+b.dataset.q === a) { score++; say('Correct! ✔'); tone(880, 0.08, 'sine', 0.07); } else { say('Not quite – the answer was ' + opts[a]); tone(200, 0.08, 'square', 0.05); }
        i++; if (i < Q.length) ask(); else { closeModal(); S.paused = false; showInfo('🎮 Quiz done', `<p>You scored <b>${score}/${Q.length}</b>!</p>`); addCoins(score); }
      });
    }, 30);
  };
  ask();
}

buildEotmWall();
ensurePhoneBtn(); refreshPhone83();
addI({ pos: V(7.8, 1.0, -33.6), r: 1.5, label: () => '🎮 Staff-room mini games', use: () => {
  showInfo('🎮 Tea-break games', '<p>Have a quick break in the staff room.</p><div class="drinkGrid"><button id="gMug">☕ Mug stack</button><button id="gQuiz">❓ Store quiz</button></div>');
  setTimeout(() => { const a = $('#gMug'), b = $('#gQuiz'); if (a) a.onclick = () => openMugGame(); if (b) b.onclick = () => openQuiz83(); }, 30);
} });
dest('Staff room ☕', 7.8, -33.2, 0, 0, 'Back of house');

const _setCCTV83 = setCCTV;
setCCTV = function (i) {
  _setCCTV83(i);
  if (JOB83.guard) {
    JOB83.cams[i] = 1; const n = Object.keys(JOB83.cams).length;
    if (n >= 3 && !JOB83.guardWalk) { JOB83.guardWalk = true; say('🛡 Three cameras checked – now walk the shop floor and the car park.', 3200); }
    else if (n < 3) say(`🛡 Camera logged (${n}/3)`, 1800);
  }
};

const _uw83 = updateWalk;
updateWalk = function (dt) {
  _uw83(dt);
  if (S.mode === 'walk' && JOB83.scale !== 1 && !(typeof CAR === 'object' && CAR.in)) {
    camera.position.y = 1.62 * JOB83.scale + (camera.position.y - 1.62);
  }
};

const _um83 = updateMore;
updateMore = function (dt) {
  _um83(dt);
  if (JOB83.mys) {
    JOB83.mysT -= dt;
    const m = JOB83.mys, tx = Math.sin(now() / 1800) * 6, tz = -12 + Math.cos(now() / 2200) * 4;
    const dx = tx - m.position.x, dz = tz - m.position.z, d = Math.hypot(dx, dz);
    if (d > 0.05) { m.position.x += dx / d * dt * 1.4; m.position.z += dz / d * dt * 1.4; m.rotation.y = Math.atan2(dx, dz); animLimbs(m, true); }
    if (JOB83.mysT <= 0) finishMystery();
  }
  if (JOB83.guard && JOB83.guardWalk) {
    if (player.pos.z > 8) JOB83.parkOk = true;
    if (player.pos.z < 2 && player.pos.z > -20 && Math.abs(player.pos.x) < 20) JOB83.shopOk = true;
    maybeEndGuard();
  }
};

const _xcr83 = extraCtrlRows;
extraCtrlRows = function (row) {
  return _xcr83(row) +
    row('🕵️ Mystery shopper', `<button data-c="j83_mys">START</button>`) +
    row('🛡 Security shift', `<button data-c="j83_guard">START</button>`) +
    row('🦒 Size', `<button data-c="j83_giant">GIANT</button> <button data-c="j83_tiny">TINY</button> <button data-c="j83_norm">NORMAL</button>`) +
    row('🏬 Run your own Aldi', `<button data-c="j83_own">${JOB83.owner ? 'YOU OWN IT' : 'BECOME OWNER'}</button>`) +
    row('📱 Work phone', `<button data-c="j83_ph">OPEN</button>`);
};
$('#tabCtrl').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || !b.dataset.c || !b.dataset.c.startsWith('j83_')) return;
  const c = b.dataset.c; closeModal(); S.paused = false;
  if (c === 'j83_mys') startMystery();
  else if (c === 'j83_guard') startGuard();
  else if (c === 'j83_giant') setScale83(2.4);
  else if (c === 'j83_tiny') setScale83(0.42);
  else if (c === 'j83_norm') setScale83(1);
  else if (c === 'j83_own') setOwner83(!JOB83.owner);
  else if (c === 'j83_ph') openPhone83();
});

Object.assign(window.__game, { JOB83, setScale83, startMystery, startGuard, setOwner83, openPhone83, openMugGame, openQuiz83, pushText83 });

/* v8.4 on v8.3 — welcome sign, store name, live receipt feed, safe perf, fuller Aldi look */
const STORE_NAME = 'Aldi Manchester City Centre';
const STORE_PLACE = 'Manchester City Centre';
const TOWN_STORE_NAME = 'Aldi Town Centre';
const TOWN_STORE_PLACE = 'Town Centre';

/* ---------- safe perf: cap DPR, drop shadows, tighten far clip ---------- */
function capFar84() {
  if (!camera) return;
  const low = !!(LOW || settings.low || PERF.auto);
  const x = (S.mode === 'walk') ? player.pos.x : 0;
  const mega = x < -36, town = x > 70;
  camera.far = low ? (mega || town ? 70 : 48) : (mega || town ? 95 : 70);
  if (scene.fog) { scene.fog.near = camera.far * 0.45; scene.fog.far = camera.far; }
  camera.updateProjectionMatrix();
}
const _applyPerf84 = applyPerfCaps;
applyPerfCaps = function (forceLow) {
  _applyPerf84(forceLow);
  const low = !!(forceLow || LOW || settings.low || PERF.auto);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.25));
  renderer.shadowMap.enabled = false;
  if (sun) sun.castShadow = false;
  capFar84();
};
applyPerfCaps(false);
const _layout84 = layout;
layout = function () {
  _layout84();
  capFar84();
  const p = window.__photoCam;
  if (!p) return;
  camera.fov = p.fov || 42; camera.near = p.near || 0.05;
  camera.position.set(p.x, p.y, p.z);
  camera.lookAt(p.lx, p.ly, p.lz);
  camera.updateProjectionMatrix();
};

/* ---------- welcome sign + store name ---------- */
function welcomeSignTex(place) {
  return canvasTex(512, 1100, (g, w, h) => {
    g.fillStyle = '#f3f4f6'; g.fillRect(0, 0, w, Math.round(h * 0.36));
    g.fillStyle = '#1a1a1a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 52px Arial, Helvetica, sans-serif';
    g.fillText('Welcome to Aldi', w / 2, 140);
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    const words = String(place).split(' ');
    if (words.length > 2) {
      g.fillText(words.slice(0, 2).join(' '), w / 2, 220);
      g.fillText(words.slice(2).join(' '), w / 2, 268);
    } else g.fillText(place, w / 2, 248);
    g.fillStyle = '#5eb6e0'; g.fillRect(0, Math.round(h * 0.36), w, Math.ceil(h * 0.64));
    g.fillStyle = '#ffffff';
    g.font = 'bold 40px Arial, Helvetica, sans-serif';
    g.fillText('Opening Times', w / 2, h * 0.44);
    const rows = ['Monday – Saturday', '8am – 10pm', 'Sunday', '10am – 4pm', 'Bank Holidays', '8am – 8pm'];
    rows.forEach((t, i) => {
      g.font = (i % 2 ? 'bold 32px' : 'bold 26px') + ' Arial, Helvetica, sans-serif';
      g.fillText(t, w / 2, h * 0.52 + i * 70);
    });
  });
}
function placeWelcomeSign(place, x, z, ry) {
  const t = welcomeSignTex(place);
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry || 0;
  box(0.09, 2.4, 0.09, M(0x3a3e44), 0, 1.2, -0.04, g);
  box(1.14, 2.34, 0.06, M(0x2b2f35), 0, 1.3, -0.03, g);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 2.25), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
  m.position.set(0, 1.3, 0.005); g.add(m);
  scene.add(g); addCol(x, z, 0.55, 0.4);
  return g;
}
placeWelcomeSign(STORE_PLACE, DOOR.x - DOOR.w / 2 - 0.9, STORE.z1 + 0.16, 0);
(function townWelcome() {
  const A = TOWN.aldi, D = 16, doorZ = A.z + D / 2;
  placeWelcomeSign(TOWN_STORE_PLACE, A.x - 3.15, doorZ + 0.16, 0);
})();

function storeTitleFor(p) {
  if (p && (p.town || (p.key && p.key[0] === 'C') || (TOWN && TOWN.sit))) return TOWN_STORE_NAME;
  return STORE_NAME;
}
(function nameTheStore84() {
  try { document.title = STORE_NAME + ' – Till 3'; } catch (e) {}
  if (MEGA && MEGA.areas) MEGA.areas.forEach(a => { if (a && a.n === 'MAIN STORE') a.n = 'MANCHESTER CITY CENTRE'; });
  if (MEGA && MEGA.dest) MEGA.dest.forEach(d => {
    if (!d || !d.n) return;
    d.n = d.n.replace(/^Megastore entrance$/, 'Manchester City Centre entrance')
      .replace(/^Megastore tills/, 'Manchester City Centre tills')
      .replace(/\bMegastore\b/g, 'Manchester City Centre');
  });
  if (typeof STOPS !== 'undefined') STOPS.forEach(s => { if (s && s.name && /Megastore/.test(s.name)) s.name = s.name.replace('Megastore', 'Manchester City Centre'); });
  if (typeof buildMapCanvas === 'function') buildMapCanvas();
  if (!$('#css84')) {
    const s = document.createElement('style'); s.id = 'css84';
    s.textContent = '#storeChip{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:9;background:#00005fe8;color:#fff;font:700 12px/1.2 Arial,sans-serif;padding:5px 12px;border-radius:14px;pointer-events:none;letter-spacing:.2px}#storeChip b{color:#ffd400}';
    document.head.appendChild(s);
  }
  if (!$('#storeChip')) {
    const el = document.createElement('div'); el.id = 'storeChip';
    el.innerHTML = '🏪 <b>Manchester City Centre</b>';
    document.body.appendChild(el);
  }
  const _uh = updateHUD;
  updateHUD = function () {
    _uh();
    const el = $('#storeChip'); if (!el) return;
    const inTown = !!(TOWN && (TOWN.sit || (player.pos.x > 140 && player.pos.z > 48 && player.pos.x < 180 && player.pos.z < 72)));
    el.innerHTML = inTown ? '🏪 <b>Town Centre</b>' : '🏪 <b>Manchester City Centre</b>';
    el.style.display = S.started ? 'block' : 'none';
  };
})();

const _showR84 = showReceipt;
showReceipt = function (r, back) {
  const out = _showR84(r, back);
  try {
    const body = $('#rcptBody');
    if (body && body.innerHTML) {
      const nm = (r && (r.storeName || storeTitleFor(null))) || STORE_NAME;
      body.innerHTML = body.innerHTML.replace(/ALDI STORES · fan game store<br>Megastore, 1 Christmas Lane, Anytown/g,
        nm + ' · fan game store<br>1 Christmas Lane, Manchester');
    }
  } catch (e) {}
  return out;
};
const _rcpPaint84 = rcpPaint;
rcpPaint = function (p, r) {
  _rcpPaint84(p, r);
  try {
    if (!p || !p.liveTex || !p.liveTex.userData) return;
    const cv = p.liveTex.userData.canvas, g = p.liveTex.userData.g, W = cv.width;
    g.fillStyle = '#222'; g.font = '11px monospace'; g.textAlign = 'center';
    g.fillText((storeTitleFor(p) || STORE_NAME).toUpperCase(), W / 2, 118);
    p.liveTex.needsUpdate = true;
  } catch (e) {}
};

/* ---------- live receipt: 0.2s per-line feed, buzz, every till / SCO ---------- */
function printBuzz84() {
  try { noise(0.16, 0.028); tone(190, 0.07, 'sawtooth', 0.035); tone(720, 0.05, 'square', 0.012, 0.03); } catch (e) {}
}
rcpLive = function (p, opts) {
  if (!p || p.empty) return;
  const c = current();
  const lines = (opts && opts.lines) || (c && c.lines ? c.lines.slice() : (p.liveLines || []));
  p.liveLines = lines;
  const final = !!(opts && opts.final);
  const pay = RCP.pay || {};
  const r = rcpMake(p, lines, final ? (pay.method || 'CONTACTLESS VISA') : 'SCANNING', final ? (pay.tendered || 0) : 0, final ? (pay.change || 0) : 0, 'Dominik');
  r.till = tillName(); r.where = tillName(); r.storeName = storeTitleFor(p);
  if (!final) { r.live = true; r.method = 'SCANNING'; }
  p.liveR = r; p.last = r;
  rcpPaint(p, r);
  const lineH = 0.022;
  const targetH = Math.min(0.54, 0.085 + lineH * Math.max(1, lines.length) + (final ? 0.12 : 0));
  p.paper.visible = true;
  p._fromH = Math.max(0.001, p.paper.scale.y || 0.001);
  if (opts && opts.reset) p._fromH = 0.001;
  p.paperH = Math.max(targetH, p._fromH + lineH * 0.6);
  p.feedT = 0; p.busy = false; p.paperT = 99;
  p.hangT = final ? 28 : 90;
  p.tearPending = final ? 0.45 : null;
  p.tearT = null;
  p.paper.position.y = 0.092;
  if (!opts || opts.whirr !== false) printBuzz84();
};
playerPrinter = function () {
  if (typeof scoSt !== 'undefined' && scoSt) {
    const p = scoSt.printer || RCP.by['S' + scoSt.n] || RCP.by['Q' + scoSt.n];
    if (p) return p;
  }
  if (TOWN && TOWN.sit && TOWN.sit.printer) return TOWN.sit.printer;
  const n = (ACTIVE && ACTIVE.n) || TILL_NO;
  return RCP.by['T' + n] || RCP.by['M' + n] || RCP.by['S' + n] || RCP.by['Q' + n] || RCP.by['C' + n] || RCP.by['T' + TILL_NO];
};
const _updPr84 = updatePrinters;
updatePrinters = function (dt) {
  _updPr84(dt);
  for (const p of RCP.list) {
    if (!p || p.empty || !p.paper) continue;
    if (p.feedT != null && p.feedT < 1) {
      p.feedT += dt / 0.2;
      const q = Math.min(1, p.feedT);
      const e = 1 - (1 - q) * (1 - q);
      const h = (p._fromH || 0.001) + ((p.paperH || 0.001) - (p._fromH || 0.001)) * e;
      p.paper.scale.y = Math.max(0.001, h);
      p.paper.visible = true; p.busy = false;
      const curl = 0.1 + Math.min(0.55, p.paper.scale.y * 1.15);
      p.paper.rotation.x = -0.06 - curl * (0.4 + 0.3 * Math.min(1, p.paper.scale.y / 0.28));
      if (q >= 1) p.feedT = 1;
    } else if (p.paper.visible && p.paper.scale.y > 0.02 && p.tearT == null) {
      const curl = 0.1 + Math.min(0.55, p.paper.scale.y * 1.15);
      p.paper.rotation.x = -0.06 - curl * (0.4 + 0.3 * Math.min(1, p.paper.scale.y / 0.28));
    }
    if (p.tearPending != null && (p.feedT == null || p.feedT >= 1)) {
      p.tearPending -= dt;
      if (p.tearPending <= 0) { p.tearPending = null; p.tearT = 0; printBuzz84(); }
    }
    if (p.tearT != null && p.tearT < 1) {
      p.tearT += dt / 0.28;
      const q = Math.min(1, p.tearT);
      p.paper.visible = true;
      p.paper.position.y = 0.092 - q * 0.22;
      p.paper.rotation.x = -0.7 - q * 0.5;
      if (p.paper.material) { p.paper.material.transparent = true; p.paper.material.opacity = 1 - q * 0.15; }
      if (q >= 1) {
        p.paper.visible = false; p.paper.scale.y = 0.001; p.paper.position.y = 0.092;
        p.paper.rotation.x = -0.08; p.tearT = 1; p.liveR = null;
        if (p.paper.material) p.paper.material.opacity = 1;
      }
    }
  }
};
if (typeof scoFinish === 'function') {
  const _scoFin84 = scoFinish;
  scoFinish = function (method, tendered, change) {
    const r = _scoFin84(method, tendered, change);
    try {
      const p = playerPrinter();
      if (p && scoS && scoS.lines) rcpLive(p, { final: true, lines: scoS.lines.slice() });
    } catch (e) {}
    return r;
  };
}
(function hookSco84() {
  function wrap(id) {
    const btn = $(id); if (!btn || btn._v84feed) return;
    const prev = btn.onclick;
    btn.onclick = function (e) {
      const n0 = (scoS && scoS.lines) ? scoS.lines.length : 0;
      const r = prev && prev.call(this, e);
      try {
        if (scoS && scoS.lines && scoS.lines.length > n0) {
          const p = playerPrinter();
          if (p) rcpLive(p, { lines: scoS.lines.slice() });
        }
      } catch (e2) {}
      return r;
    };
    btn._v84feed = 1;
  }
  wrap('#scoScan'); wrap('#scoBag');
})();
if (TOWN && TOWN.tills) TOWN.tills.forEach(rec => {
  if (rec.printer) return;
  rec.printer = makePrinter('C' + rec.n, 'Till ' + rec.n + ' · Town Centre', rec.x + 0.22, 0.85, rec.z - 0.2, 0, scene, { kind: 'till', n: rec.n, town: true });
});

/* ---------- Aldi look: colours, floor, packs, rounded stock, people, fullness ---------- */
(function aldiLook84() {
  const NAVY = 0x00005f, ORANGE = 0xf39200, YELLOW = 0xffd400, CHARC = 0x3a3e44;
  const _tmp = new THREE.Matrix4();
  const setM = (im, i, x, y, z, sx, sy, sz, rx, ry, rz) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0));
    _tmp.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    im.setMatrixAt(i, _tmp);
  };

  /* light grey grouted floor on the main hall */
  const flT = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#c5c9ce'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const v = 188 + ((x * 5 + y * 3) % 16);
      c.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      c.fillRect(x * 32 + 1, y * 32 + 1, 30, 30);
    }
    c.fillStyle = 'rgba(150,154,160,0.45)';
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 1, h);
    for (let y = 0; y < h; y += 32) c.fillRect(0, y, w, 1);
    for (let i = 0; i < 400; i++) { c.fillStyle = 'rgba(80,84,90,0.12)'; c.fillRect((i * 47) % w, (i * 89) % h, 2, 1); }
  });
  flT.wrapS = flT.wrapT = THREE.RepeatWrapping;
  scene.traverse(o => {
    if (!o.isMesh || !o.geometry || !o.geometry.parameters) return;
    if (Math.abs((o.rotation && o.rotation.x) + Math.PI / 2) > 0.05) return;
    const w = o.geometry.parameters.width, h = o.geometry.parameters.height;
    if (w === 76 && h === 47) {
      flT.repeat.set(38, 24);
      o.material = new THREE.MeshLambertMaterial({ map: flT, color: 0xe8eaed });
      world.floor = o;
    }
  });

  /* orange price lips (Aldi ticket colour) */
  if (typeof LABT73 !== 'undefined' && LABT73.userData && LABT73.userData.g) {
    const c = LABT73.userData.canvas, g = LABT73.userData.g, w = c.width, h = c.height;
    g.fillStyle = '#f39200'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#111'; g.font = 'bold 20px Arial';
    const prices = ['99p', '£1.29', '75p', '£2.15', '65p', '£1.89'];
    for (let i = 0; i < 4; i++) { g.fillText(prices[i % prices.length], 8 + i * 64, 23); g.fillRect(i * 64, 0, 2, h); }
    g.fillStyle = '#ffd400'; g.fillRect(0, h - 3, w, 3);
    LABT73.needsUpdate = true;
  }

  /* leftover silver frames → charcoal */
  scene.traverse(o => {
    if (!o.isMesh || !o.material || o.material.map) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m.color && m.color.getHex && m.color.getHex() === 0x7a8087) m.color.setHex(CHARC);
  });

  /* richer packaging atlas on existing pack textures */
  function paintPack(g, w, h, kind) {
    const cols = [['#c62828', '#fff'], ['#1565c0', '#ffd400'], ['#2e7d32', '#fff'], ['#f39200', '#111']];
    const [bg, fg] = cols[kind % 4];
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, 16);
    g.fillStyle = '#00005f'; g.font = 'bold 9px Arial'; g.textAlign = 'center';
    g.fillText(['BEST', 'DAILY', 'FRESH', 'ESSENT.'][kind % 4], w / 2, 12);
    g.fillStyle = 'rgba(255,255,255,0.92)'; g.fillRect(5, 22, w - 10, 28);
    g.fillStyle = '#111'; g.font = 'bold 8px Arial';
    g.fillText(['Beans', 'Cornflakes', 'Pasta', 'Biscuits'][kind % 4], w / 2, 34);
    g.font = '7px Arial'; g.fillText(['400g', '500g', '1kg', '200g'][kind % 4], w / 2, 45);
    g.fillStyle = fg; g.fillRect(0, h - 18, w, 18);
    g.fillStyle = kind % 2 ? '#111' : '#fff'; g.font = 'bold 11px Arial';
    g.fillText(['65p', '89p', '£1.15', '99p'][kind % 4], w / 2, h - 5);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, 4, h);
  }
  if (typeof aisleInst !== 'undefined' && aisleInst.packs) {
    aisleInst.packs.forEach((t, i) => {
      if (t.userData && t.userData.g) paintPack(t.userData.g, t.userData.canvas.width, t.userData.canvas.height, i);
      t.needsUpdate = true;
    });
  }

  /* bevelled shelf front lips — rounded cylinders along main + food-hall aisles */
  const lips = [];
  const aisles = [-8, -4, 0, 4, 8];
  for (const x of aisles) for (const side of [-1, 1]) for (const y of [0.1, 0.48, 0.86, 1.24, 1.62])
    lips.push([x + side * 0.52, y - 0.01, -17, 0, 18]);
  for (let a = 0; a < 10; a++) {
    const x = -98 + a * 3.5;
    for (const side of [-1, 1]) for (const y of [0.16, 0.52, 0.88, 1.24, 1.60])
      lips.push([x + side * 0.54, y - 0.02, -25, 0, 17]);
  }
  const lipIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6), M(CHARC), lips.length);
  lips.forEach(([x, y, z, ry, len], i) => setM(lipIM, i, x, y, z, 1, len, 1, Math.PI / 2, ry, 0));
  scene.add(lipIM);

  /* cylinders for tins + bottles on the main aisles (instanced) */
  const tins = [], bottles = [];
  for (const x of aisles) for (const side of [-1, 1]) {
    for (let z = -25; z < -9; z += 0.55) {
      const px = x + side * 0.42;
      for (let k = 0; k < 3; k++) tins.push([px + (k - 1) * 0.07, 0.58, z + (k % 2) * 0.04, pick([0xc62828, 0x1565c0, 0xf9a825, 0xefebe9, 0x2e7d32])]);
      if (x === 4 || x === -4) bottles.push([px, 0.98, z, pick([0x1565c0, 0x43a047, 0xc62828, 0x6a1b9a])]);
    }
  }
  const tinIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 8), new THREE.MeshLambertMaterial(), tins.length);
  tins.forEach(([x, y, z, c], i) => { setM(tinIM, i, x, y, z); tinIM.setColorAt(i, tmpC.setHex(c)); });
  scene.add(tinIM);
  const botIM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.032, 0.035, 0.22, 8), new THREE.MeshLambertMaterial(), bottles.length);
  bottles.forEach(([x, y, z, c], i) => { setM(botIM, i, x, y, z); botIM.setColorAt(i, tmpC.setHex(c)); });
  scene.add(botIM);

  /* packed produce: textured crate tops + price cards over the existing fruit run */
  const fruits = [
    { name: 'Braeburn Apples', price: '£1.29', col: '#c62828', hex: 0xc62828 },
    { name: 'Easy Peelers', price: '89p', col: '#fb8c00', hex: 0xfb8c00 },
    { name: 'Ripe Bananas', price: '62p', col: '#fdd835', hex: 0xfdd835 },
    { name: 'Conference Pears', price: '£1.15', col: '#7cb342', hex: 0x7cb342 }
  ];
  function fruitTop(f) {
    return canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#6d4c41'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#8d6e63'; c.fillRect(6, 6, w - 12, h - 12);
      for (let r = 0; r < 4; r++) for (let col = 0; col < 4; col++) {
        const x = 22 + col * 24, y = 22 + r * 24;
        c.fillStyle = f.col; c.beginPath(); c.arc(x, y, 10, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.25)'; c.beginPath(); c.arc(x - 3, y - 3, 3, 0, 7); c.fill();
      }
    });
  }
  function priceTex(f) {
    return canvasTex(256, 128, (c, w, h) => {
      c.fillStyle = '#f39200'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#00005f'; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8);
      c.fillStyle = '#111'; c.textAlign = 'center';
      c.font = 'bold 26px Arial'; c.fillText(f.name, w / 2, 52);
      c.font = 'bold 40px Arial'; c.fillText(f.price, w / 2, 102);
    });
  }
  const cratePos = [];
  for (const x of [-13.15, -11.2]) for (let z = -24.8; z < -8.8; z += 1.15) cratePos.push([x, z]);
  const topIMs = fruits.map(f => new THREE.InstancedMesh(new THREE.PlaneGeometry(0.72, 0.55), new THREE.MeshLambertMaterial({ map: fruitTop(f) }), cratePos.length));
  const cardIMs = fruits.map(f => new THREE.InstancedMesh(new THREE.PlaneGeometry(0.46, 0.22), new THREE.MeshBasicMaterial({ map: priceTex(f) }), cratePos.length));
  const fc = fruits.map(() => 0);
  cratePos.forEach(([x, z], i) => {
    const typ = i % fruits.length, ti = fc[typ]++;
    setM(topIMs[typ], ti, x, 1.02, z, 1, 1, 1, -Math.PI / 2, 0, 0);
    setM(cardIMs[typ], ti, x, 1.16, z + (x < -12 ? 0.42 : -0.42));
  });
  topIMs.forEach((im, i) => { im.count = fc[i]; if (im.count) scene.add(im); });
  cardIMs.forEach((im, i) => { im.count = fc[i]; if (im.count) scene.add(im); });
  /* a few neat instanced fruit on the front crates */
  const bumps = [];
  cratePos.forEach(([x, z], i) => {
    if (i % 2) return;
    const typ = i % fruits.length;
    for (let k = 0; k < 4; k++) bumps.push([x + ((k % 2) - 0.5) * 0.18, 1.08, z + (Math.floor(k / 2) - 0.5) * 0.16, typ]);
  });
  const bumpIM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshLambertMaterial(), bumps.length);
  bumps.forEach(([x, y, z, typ], i) => { setM(bumpIM, i, x, y, z); bumpIM.setColorAt(i, tmpC.setHex(fruits[typ].hex)); });
  scene.add(bumpIM);

  /* end-caps, pallets, extra stock at aisle ends */
  const endT = canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#00005f'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f39200'; c.fillRect(0, 0, w, 70);
    c.fillStyle = '#111'; c.font = 'bold 40px Arial'; c.textAlign = 'center';
    c.fillText('THIS WEEK', w / 2, 50);
    c.fillStyle = '#ffd400'; c.font = 'bold 36px Arial'; c.fillText('DEAL', w / 2, 130);
    const cols = ['#e53935', '#1565c0', '#43a047', '#fdd835', '#efebe9', '#8e24aa'];
    for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) {
      c.fillStyle = cols[(r + i) % 6]; c.fillRect(18 + i * 76, 160 + r * 80, 68, 70);
    }
    c.fillStyle = '#fff'; c.font = 'bold 28px Arial'; c.fillText('from 99p', w / 2, h - 24);
  });
  const ends = [[-8, -7.6], [0, -7.6], [4, -7.6], [8, -7.6], [-8, -26.4], [0, -26.4], [8, -26.4],
    [-98, -15.2], [-91, -15.2], [-84, -15.2], [-77, -15.2], [-70, -15.2],
    [-98, -34.8], [-84, -34.8], [-70, -34.8]];
  const endIM = new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 1.55, 0.7), new THREE.MeshLambertMaterial({ map: endT }), ends.length);
  ends.forEach(([x, z], i) => { setM(endIM, i, x, 0.78, z); addCol(x, z, 1.1, 0.8); });
  scene.add(endIM);

  const palT = canvasTex(128, 256, (c, w, h) => {
    c.fillStyle = '#c8d0d4'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 28) for (let x = 0; x < w; x += 32) {
      c.fillStyle = pick(['#1565c0', '#c62828', '#43a047', '#f9a825', '#efebe9']);
      c.fillRect(x + 2, y + 2, 28, 24);
    }
    const grd = c.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(80,90,100,0.18)');
    c.fillStyle = grd; c.fillRect(0, 0, w, h);
  });
  const pals = [[-10.2, -6.4], [10.6, -6.6], [11.2, -28.5], [-14.6, -7.2], [-61.5, -14.5], [-61.5, -22], [-100.5, -16]];
  const palWood = new THREE.InstancedMesh(new THREE.BoxGeometry(1.15, 0.12, 0.9), M(0xa1784a), pals.length);
  const palStk = new THREE.InstancedMesh(new THREE.BoxGeometry(1.05, 0.95, 0.82), new THREE.MeshLambertMaterial({ map: palT }), pals.length);
  pals.forEach(([x, z], i) => { setM(palWood, i, x, 0.06, z); setM(palStk, i, x, 0.58, z); addCol(x, z, 1.2, 1.0); });
  scene.add(palWood, palStk);

  /* ribbed belt texture on plain black mega / neighbour till tops */
  const beltT = canvasTex(64, 256, (c, w, h) => {
    c.fillStyle = '#1a1c20'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 10) {
      c.fillStyle = y % 20 ? '#2a2d33' : '#22252a'; c.fillRect(0, y, w, 6);
      c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(0, y, w, 1);
    }
  });
  beltT.wrapS = beltT.wrapT = THREE.RepeatWrapping; beltT.repeat.set(1, 4);
  const belts = [];
  for (let i = 0; i < 9; i++) belts.push([-124 + i * 3 - 0.46, 0.832, -2.65]);
  const others = [-5.2, -2.85, 2.45, 4.8, 7.15, 9.5, 11.85, 14.2, 16.55];
  others.forEach(x => belts.push([x - 0.46, 0.792, -2.65]));
  const beltIM = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 3.25), new THREE.MeshLambertMaterial({ map: beltT }), belts.length);
  const qX = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
  belts.forEach(([x, y, z], i) => { _tmp.compose(new THREE.Vector3(x, y, z), qX, new THREE.Vector3(1, 1, 1)); beltIM.setMatrixAt(i, _tmp); });
  scene.add(beltIM);
})();

/* smoother low-poly people: capsules, rounded heads, hands, varied hair & clothes */
const SHIRTS84 = [0xc8102e, 0x1565c0, 0x2e7d32, 0x6d4c41, 0x455a64, 0x8e24aa, 0xef6c00, 0x00838f, 0x212121, 0xf5f5f5, 0x00005f, 0xf39200];
const _oldPerson = buildPerson;
buildPerson = function () {
  const g = new THREE.Group();
  const skin = M(pick(SKINS));
  const shirtCol = pick(SHIRTS84);
  let shirtMat = M(shirtCol);
  const roll = Math.random();
  if (roll < 0.18) {
    _jumperT = _jumperT || canvasTex(128, 128, (c, w, h) => {
      c.fillStyle = '#b71c1c'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      for (let y = 20; y < h; y += 40) {
        c.fillRect(0, y, w, 6);
        for (let x = 8; x < w; x += 22) { c.beginPath(); c.moveTo(x, y + 26); c.lineTo(x + 8, y + 12); c.lineTo(x + 16, y + 26); c.fill(); }
      }
      c.fillStyle = '#2e7d32'; c.fillRect(0, h - 14, w, 14);
    });
    shirtMat = new THREE.MeshLambertMaterial({ map: _jumperT });
  } else if (roll < 0.3) {
    shirtMat = new THREE.MeshLambertMaterial({
      map: canvasTex(64, 64, (c, w, h) => {
        c.fillStyle = '#' + shirtCol.toString(16).padStart(6, '0'); c.fillRect(0, 0, w, h);
        c.fillStyle = 'rgba(255,255,255,0.15)';
        for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 3);
      })
    });
  }
  const legsM = M(pick([0x1b2a49, 0x333333, 0x5d4037, 0x37474f, 0x4e342e, 0x455a64]));
  const capL = new THREE.CapsuleGeometry(0.055, 0.52, 3, 8);
  const L1 = new THREE.Mesh(capL, legsM), L2 = new THREE.Mesh(capL, legsM);
  L1.geometry.translate(0, -0.28, 0); L2.geometry = L1.geometry;
  L1.position.set(-0.075, 0.72, 0); L2.position.set(0.075, 0.72, 0);
  g.add(L1, L2);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.42, 4, 10), shirtMat);
  body.position.y = 1.12; body.scale.z = 0.78; g.add(body);
  const capA = new THREE.CapsuleGeometry(0.042, 0.38, 3, 8);
  const A1 = new THREE.Mesh(capA, shirtMat), A2 = new THREE.Mesh(capA, shirtMat);
  A1.geometry.translate(0, -0.2, 0); A2.geometry = A1.geometry;
  A1.position.set(-0.22, 1.38, 0); A2.position.set(0.22, 1.38, 0);
  g.add(A1, A2);
  const h1 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skin); h1.position.set(-0.22, 1.05, 0.02);
  const h2 = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), skin); h2.position.set(0.22, 1.05, 0.02);
  g.add(h1, h2);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, LOW ? 10 : 14, LOW ? 8 : 12), skin);
  head.position.y = 1.58; g.add(head);
  const hr = Math.random(), hairM = M(hr < 0.82 ? pick(HAIR) : pick([0x1565c0, 0x2e7d32, 0xf9a825, 0xb71c1c]));
  if (hr < 0.12) {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 12), M(0xd50000));
    hat.position.y = 1.76; hat.rotation.z = 0.25; g.add(hat);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M(0xffffff)); pom.position.set(-0.05, 1.86, 0); g.add(pom);
    const rim = cyl(0.125, 0.125, 0.04, M(0xffffff), 14, g); rim.position.y = 1.66;
  } else if (hr < 0.28) {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), hairM); bun.position.set(0, 1.68, -0.08); g.add(bun);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.135, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); cap.position.y = 1.60; g.add(cap);
  } else if (hr < 0.42) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM); cap.position.y = 1.60; g.add(cap);
    const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.16, 3, 6), hairM); tail.position.set(0, 1.48, -0.14); tail.rotation.x = 0.5; g.add(tail);
  } else if (hr < 0.55) {
    const capH = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, 1.2), M(pick([0x1565c0, 0xc62828, 0x212121, 0xf5f5f5])));
    capH.position.y = 1.64; g.add(capH);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.02, 12), capH.material); brim.position.y = 1.58; g.add(brim);
  } else {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), hairM);
    hair.position.y = 1.60; g.add(hair);
  }
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), M(0x111111));
    e.position.set(sx * 0.045, 1.60, 0.11); g.add(e);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.007, 4, 10, Math.PI), M(0x7a2b2b));
  smile.position.set(0, 1.54, 0.118); smile.rotation.z = Math.PI; g.add(smile);
  g.userData.limbs = { L1, L2, A1, A2 };
  g.userData.hands = { h1, h2 };
  g.scale.setScalar(rand(0.92, 1.06));
  return g;
};

(function restyleExistingPeople() {
  function swap(old) {
    if (!old || old === cashierMesh || old.userData._v84p) return old;
    const n = buildPerson();
    n.position.copy(old.position); n.rotation.copy(old.rotation);
    n.scale.copy(old.scale);
    n.userData.ph = old.userData.ph;
    n.userData.pushing = old.userData.pushing;
    /* keep trolleys / baskets / carried props */
    const keep = [];
    old.children.forEach(ch => {
      if (ch.userData && (ch.userData.pushing || ch.userData.trolley)) keep.push(ch);
      else if (ch.type === 'Group' && ch.children.some(c => c.isMesh && (c.geometry && c.geometry.type === 'TorusGeometry'))) keep.push(ch);
    });
    /* any child that looks like a trolley (wide group offset in z) */
    old.children.forEach(ch => {
      if (keep.indexOf(ch) >= 0) return;
      if (ch.position && ch.position.z > 0.4 && ch.position.y < 0.2) keep.push(ch);
      else if (ch.position && ch.position.x > 0.2 && ch.position.y > 0.5 && ch.position.y < 0.9) keep.push(ch);
    });
    keep.forEach(ch => n.add(ch));
    if (old.userData.pushing && n.userData.limbs) {
      n.userData.limbs.A1.rotation.x = n.userData.limbs.A2.rotation.x = -1.1;
      n.userData.pushing = true;
    }
    n.userData._v84p = 1;
    if (old.parent) { old.parent.add(n); old.parent.remove(old); }
    else { scene.add(n); scene.remove(old); }
    return n;
  }
  if (typeof shoppers !== 'undefined') shoppers.forEach(s => { if (s.mesh) s.mesh = swap(s.mesh); });
  if (typeof MEGA !== 'undefined' && MEGA.walkers) MEGA.walkers.forEach(w => { if (w.m) w.m = swap(w.m); });
})();

/* more shoppers + parked trolleys in the main store and food hall */
(function moreShoppers84() {
  const spots = [
    [2.15, -14.5, 0, 1], [1.7, -18, Math.PI, 1], [-2.1, -16, 0, 0],
    [4.3, -12.5, Math.PI, 1], [-7.6, -20, 0, 1], [-11.0, -10.5, Math.PI, 1],
    [-12.4, -16, 0, 0], [6.2, -22, Math.PI, 1], [-0.2, -9.5, 0, 1],
    [-82, -22, 0, 1], [-80.5, -26, Math.PI, 1], [-86, -20, 0.2, 0],
    [-84, -30, 0, 1], [10.4, -2.2, -Math.PI / 2, 1], [-4.8, -2.4, Math.PI / 2, 1],
    [3.2, -3.0, Math.PI, 0], [-13.8, -12, 0, 1], [8.5, -15, Math.PI, 1]
  ];
  spots.forEach(([x, z, ry, tr]) => {
    const p = buildPerson(); p.userData.ph = Math.random() * 100;
    p.position.set(x, 0, z); p.rotation.y = ry;
    if (tr) {
      const t = buildTrolley(); t.position.set(0, 0, 0.75); p.add(t); p.userData.pushing = true;
      const L = p.userData.limbs; if (L && L.A1) { L.A1.rotation.x = L.A2.rotation.x = -1.1; }
    }
    scene.add(p);
    if (typeof shoppers !== 'undefined') shoppers.push({ mesh: p, path: [], pause: rand(2, 8) });
  });
  const parked = [[-9.6, -6.8, 0], [-9.2, -7.3, 0], [10.8, -5.8, Math.PI / 2], [1.2, -8.4, 0], [-80.5, -15.6, 0]];
  parked.forEach(([x, z, ry]) => { const t = buildTrolley(); t.position.set(x, 0, z); t.rotation.y = ry; scene.add(t); });
})();

Object.assign(window.__game || (window.__game = {}), {
  STORE_NAME, STORE_PLACE, rcpLive, playerPrinter, printBuzz84, capFar84,
  spawnCustomer, addManualLine, current, sitTill, VERSION, renderer, scene, camera, layout
});

