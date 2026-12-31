import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {solve, follow, ease, moveTime, SHOULDER, A1, L1, L2, WRIST} from './motion.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const canvas = $('#stage'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const V = (x, y, z) => new T.Vector3(x, y, z), clamp = T.MathUtils.clamp, mix = T.MathUtils.lerp;


// ---------- Renderer, light and floor. Z is up, meters. ----------
T.Object3D.DEFAULT_UP.set(0, 0, 1);
const R = new T.WebGLRenderer({canvas, alpha: true, antialias: true, powerPreference: 'high-performance'});
R.toneMapping = T.NeutralToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, .1, 60);

{ // A photo studio made of glowing panels. The robot's paint reflects it.
  const room = new T.Scene(), panel = (w, h, power, at, to = V(0, 0, 1)) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({color: new T.Color().setScalar(power), side: T.DoubleSide})); m.position.copy(at); m.lookAt(to); room.add(m); };
  const shell = new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.MeshBasicMaterial({color: new T.Color().setScalar(.42), side: T.BackSide})); room.add(shell);
  const ground = new T.Mesh(new T.CircleGeometry(19, 32), new T.MeshBasicMaterial({color: new T.Color().setScalar(.5)})); ground.position.z = -2; room.add(ground);
  panel(3, 9, 9, V(-2, 0, 8)); panel(1.2, 9, 9, V(3, 0, 8)); panel(2, 7, 5, V(-9, -5, 3)); panel(1, 8, 7, V(9, -3, 4)); panel(7, .7, 5, V(0, -11, 6));
  const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(room, .015).texture; scene.environmentIntensity = .85;
}
const sun = new T.DirectionalLight(0xfff7ea, 2.1); sun.position.set(-1.6, -3, 5.5); sun.target.position.set(.5, 0, .4); sun.castShadow = true;
Object.assign(sun.shadow.camera, {left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 1, far: 12}); sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 4; sun.shadow.normalBias = .012; sun.shadow.bias = -.0004;
scene.add(sun, sun.target);
const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({opacity: .3})); floor.receiveShadow = true; scene.add(floor);
const blobTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 6, 64, 64, 64); r.addColorStop(0, '#000c'); r.addColorStop(.45, '#0006'); r.addColorStop(1, '#0000'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
const contact = (w, d, x, y, z = .002, o = .75) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({map: blobTex, transparent: true, opacity: o, depthWrite: false})); m.position.set(x, y, z); scene.add(m); return m; };
contact(1.15, .95, -.06, 0);

// ---------- Materials ----------
const mat = (color, roughness, metalness = 0, more = {}) => new T.MeshPhysicalMaterial({color, roughness, metalness, ...more});
const M = {
  paint: mat(0xf7bd00, .42, 0, {clearcoat: .7, clearcoatRoughness: .16, vertexColors: true, side: T.DoubleSide}),
  black: mat(0x1b1d20, .5, 0, {vertexColors: true, side: T.DoubleSide}), metal: mat(0xb9bec3, .32, .9, {vertexColors: true}), red: mat(0xb3140f, .4, 0, {vertexColors: true}),
  alu: mat(0xc9cdd1, .34, .95), dark: mat(0x17191c, .42, .1), steel: mat(0x8f959b, .28, 1), rubber: mat(0x0f1012, .85), print: mat(0x26282b, .6, 0, {vertexColors: true, side: T.DoubleSide}), paper: mat(0x202224, .8), gloss: mat(0x08090a, .12, 0, {clearcoat: 1}),
};
const solid = (g, m, p, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const box = (w, d, h, r = .004) => new RoundedBoxGeometry(w, d, h, 3, r);
const rod = (r, h, axis = 'z') => { const g = new T.CylinderGeometry(r, r, h, 40); return axis == 'z' ? g.rotateX(Math.PI / 2) : axis == 'x' ? g.rotateZ(Math.PI / 2) : g; };
const wire = (pts, r, m, p) => solid(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(a => V(...a))), 40, r, 10), m, p);

// ---------- Robot: FANUC's published joint offsets ----------
const J = {};
let parent = scene;
for (const [n, x, z] of [['base', 0, 0], ['j1', 0, SHOULDER], ['j2', A1, 0], ['j3', 0, L1], ['j4', 0, .215], ['j5', .89, 0], ['j6', 0, 0]]) { const g = J[n] = new T.Group(); g.position.set(x, 0, z); parent.add(g); parent = g; }

// Gripper. Local z points up while the tool points down; the fingertips meet at z = -TOOL.
const tool = new T.Group(); tool.position.x = .09; tool.rotation.y = -Math.PI / 2; J.j6.add(tool);
solid(rod(.05, .016), M.dark, tool, 0, 0, -.008); solid(rod(.031, .05), M.alu, tool, 0, 0, -.04);
solid(box(.2, .062, .016), M.alu, tool, .03, 0, -.072);
for (const x of [-.055, .11]) for (const y of [-.02, .02]) solid(rod(.005, .006), M.steel, tool, x, y, -.062);
solid(box(.062, .15, .05, .005), M.dark, tool, 0, 0, -.105); solid(box(.036, .3, .016, .003), M.steel, tool, 0, 0, -.128);
solid(box(.034, .044, .058), M.dark, tool, .112, 0, -.11); solid(rod(.019, .034), M.gloss, tool, .112, 0, -.152); solid(new T.TorusGeometry(.019, .003, 10, 32), M.steel, tool, .112, 0, -.168); // camera
wire([[.112, .02, -.085], [.125, .05, -.05], [.09, .06, .005], [.02, .056, .03]], .0045, M.rubber, tool); wire([[-.02, .055, -.1], [-.055, .075, -.07], [-.05, .06, -.01], [-.01, .055, .03]], .004, mat(0xf0b400, .5), tool);
const jaws = [-1, 1].map(s => { const g = new T.Group(); tool.add(g); solid(box(.05, .024, .024), M.alu, g, 0, s * .012, -.14); solid(box(.034, .014, .1, .003), M.alu, g, 0, s * .007, -.19); solid(box(.03, .004, .04, .0015), M.rubber, g, 0, -s * .0015, -.215); return g; });
const setJaws = w => jaws.forEach((g, i) => g.position.y = (i * 2 - 1) * (w / 2 + .003));

const tip = {a: -.15, r: 1.35, z: 1.05}, vel = {a: 0, r: 0, z: 0}, goal = {a: -.15, r: 1.35, z: 1.05}; let yaw = 0, yawGoal = 0, jaw = .1, jawGoal = .1, lean = 0, free = false, tracking = false, chase = 0; // free: following the visitor, so the tool may lean
const tipXYZ = () => V(tip.r * Math.cos(tip.a), tip.r * Math.sin(tip.a), tip.z);
const pose = () => { const q = solve(tip, yaw, lean); J.j1.rotation.z = q.j1; J.j2.rotation.y = q.j2; J.j3.rotation.y = q.j3; J.j5.rotation.y = q.j5; J.j6.rotation.x = q.j6; setJaws(jaw); };

// ---------- Things to pick up ----------
const cardboard = word => { const c = document.createElement('canvas'); c.width = 512; c.height = 340; const g = c.getContext('2d'); g.fillStyle = '#b98a57'; g.fillRect(0, 0, 512, 340);
  for (let i = 0; i < 5200; i++) { g.fillStyle = Math.random() < .5 ? '#7d58301a' : '#e8c79a1f'; g.fillRect(Math.random() * 512, Math.random() * 340, 2 + Math.random() * 16, 1); }
  if (word === 'tape') { g.fillStyle = '#d9bd8fd0'; g.fillRect(0, 138, 512, 64); g.fillStyle = '#6b4a2866'; g.fillRect(0, 169, 512, 2); }
  else if (word) { g.fillStyle = '#fff'; g.fillRect(22, 44, 468, 252); g.fillStyle = '#0057b8'; g.fillRect(32, 54, 448, 232); g.fillStyle = '#fff'; g.font = '800 100px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, 256, 176, 400); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return new T.MeshStandardMaterial({map: t, roughness: .86}); };
await document.fonts?.load('800 100px Archivo').catch(() => {});
const plain = cardboard(), tape = cardboard('tape'), BW = .28, BD = .18, BH = .19;
const carton = word => { const g = new T.Group(), f = word ? cardboard(word) : plain, m = solid(new T.BoxGeometry(BW, BD, BH), [plain, plain, plain, plain, tape, plain], g, 0, 0, BH / 2);
  if (word) { const face = new T.Mesh(new T.PlaneGeometry(BW, BH), f); face.rotation.x = Math.PI / 2; face.position.set(0, -BD / 2 - .0006, BH / 2); face.receiveShadow = true; g.add(face); } scene.add(g); return g; };
const KB = 1.3, spots = [[.4, -.95, .12], [1.22, -.66, -.05], [1.56, -.12, .04]], boxes = ['Projects', 'Videos', 'Training'].map((w, i) => { const g = carton(w), [x, y, r] = spots[i]; g.scale.setScalar(KB); g.position.set(x, y, 0); g.rotation.z = r; g.userData = {home: V(x, y, 0), yaw: r, shade: contact(.62, .48, x, y)}; return g; });

const speaker = new T.Group(), shell = new T.Group(), drivers = new T.Group(), rings = new T.Group(), SCALE = 1.5; speaker.scale.setScalar(SCALE); speaker.add(shell, drivers, rings); scene.add(speaker); { // The enclosure is Jeffery's SolidWorks model (speaker.glb). These are the parts that bolt into it. The origin is under the handle.
  const at = (x, y) => [x / 1000 - .0465, -.0906, y / 1000 + .065], lathe = pts => new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), 56).rotateX(Math.PI / 2);
  for (const c of [0, 93]) { const d = new T.Group(); d.position.set(...at(c, 0)); d.rotation.x = Math.PI / 2; drivers.add(d);
    solid(lathe([[.0363, -.004], [.0363, .0005], [.034, .0012], [.0325, 0]]), M.dark, d); solid(lathe([[.0325, 0], [.0305, .0045], [.0275, .001]]), M.rubber, d); solid(lathe([[.0275, .001], [.018, -.006], [.011, -.009]]), M.paper, d); solid(new T.SphereGeometry(.012, 32, 16), M.gloss, d, 0, 0, -.009).scale.z = .6;
    solid(rod(.022, .018), M.steel, d, 0, 0, -.03); solid(lathe([[.036, -.004], [.03, -.014], [.022, -.022]]), M.dark, d);
    const s = new T.Group(); s.position.copy(d.position); s.rotation.copy(d.rotation); rings.add(s); for (const a of [1, 3, 5, 7]) solid(new T.SphereGeometry(.0043, 16, 10), M.alu, s, .042 * Math.cos(a * Math.PI / 4), .042 * Math.sin(a * Math.PI / 4), .0025).scale.z = .5; }
  const put = (g, m, x, y, z) => { const p = at(x, y); return solid(g, m, shell, p[0], p[1] - z, p[2]); };
  put(rod(.0068, .012, 'y'), M.dark, -26.5, -50, .006); put(rod(.0097, .006, 'y'), M.steel, 119.5, -49, .002); put(rod(.007, .003, 'y'), M.gloss, 119.5, -49, .006); put(new T.SphereGeometry(.002, 12, 8), new T.MeshBasicMaterial({color: 0x6f9dff}), 119.5, -49, .0075);
  const c = document.createElement('canvas'); c.width = 160; c.height = 60; const k = c.getContext('2d'); k.fillStyle = '#050807'; k.fillRect(0, 0, 160, 60); k.fillStyle = '#56f0a0'; k.font = '700 40px Archivo, sans-serif'; k.fillText('12.3', 66, 45); for (let i = 0; i < 4; i++) k.fillRect(8 + i * 13, 16, 9, 28);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const scr = new T.Mesh(new T.PlaneGeometry(.036, .0135), new T.MeshBasicMaterial({map: t})); scr.rotation.x = Math.PI / 2; const p = at(46.5, -50); scr.position.set(p[0], p[1] - .0027, p[2]); shell.add(scr); }
let apart = false, gap = 0; const slide = dt => { gap += ((apart && want === 2 ? 1 : 0) - gap) * Math.min(1, dt * 5); shell.position.y = -.095 * gap; drivers.position.y = -.17 * gap; rings.position.y = -.215 * gap; };
let stand; const STAND = V(.86, -.98, .42), GRAB = .122 * SCALE; { const g = new T.Group(); g.position.set(STAND.x, STAND.y - .055 * SCALE, 0); solid(box(.4, .26, .03), M.alu, g, 0, 0, STAND.z - .015); for (const x of [-.16, .16]) for (const y of [-.09, .09]) solid(box(.04, .04, STAND.z - .03), M.alu, g, x, y, (STAND.z - .03) / 2); g.add(contact(.75, .6, 0, 0, .002, .5)); scene.add(g); stand = g; }
speaker.position.copy(STAND);
// Things a visitor can click on the first screen. Each gets a ring that pops on the floor until the first click.
const ringAt = (x, y, r) => { const m = new T.Mesh(new T.RingGeometry(r * .86, r, 56), new T.MeshBasicMaterial({color: 0x0057b8, transparent: true, opacity: 0, depthWrite: false})); m.position.set(x, y, .006); scene.add(m); return m; };
const visit = to => to[0] === '#' ? $(to).scrollIntoView() : location.assign(to);
const picks = [...boxes.map((o, i) => ({o, p: V(o.userData.home.x, o.userData.home.y, BH * KB - .045), yaw: o.userData.yaw, open: .3, shut: BD * KB, lift: .26, to: ['#speaker', '#videos', '/training'][i], base: KB, pop: 0, ring: ringAt(o.userData.home.x, o.userData.home.y, .36)})),
  {o: speaker, p: V(STAND.x, STAND.y, STAND.z + GRAB), yaw: 0, open: .09, shut: .0274 * SCALE, lift: .2, to: '#speaker', base: SCALE, pop: 0, ring: ringAt(STAND.x, STAND.y - .08, .42)}];
let clicked = false, hot = -1, nav = false, par = 0, px = 0;
const hints = dt => { const on = want === 0 && !clicked && job < 0; picks.forEach((k, i) => { const t = on ? (((now - i * .3) % 3.6 + 3.6) % 3.6) / .8 : 2, a = t < 1 ? Math.sin(Math.PI * t) : 0;
  k.pop += (a * .09 + (i === hot && !want ? .06 : 0) - k.pop) * Math.min(1, dt * 16); k.o.scale.setScalar(k.base * (1 + k.pop)); k.ring.scale.setScalar(t < 1 ? .55 + .75 * t : 1); k.ring.material.opacity = t < 1 ? .85 * (1 - t) : 0; }); par += (px - par) * Math.min(1, dt * 4); };

// Palletizing cell, only there while the program runs: infeed conveyor, pallet, fence, light curtain and stack light
const line = new T.Group(); scene.add(line); const BELT = .52, PICK = V(.35, 1.12, BELT), PAL = V(1.2, 0, .12), GAP = .42, feed = [], onPallet = [], pool = [], pal = new T.Group(), lamps = [], beam = new T.MeshBasicMaterial({color: 0xff2a1a, transparent: true, opacity: .5}); let count = 0, busy = 0, tripped = false, mute = false, run = 1; {
  solid(box(2.3, .34, .05), M.dark, line, -.55, 1.12, BELT - .055); for (let x = -1.65; x < .58; x += .075) solid(rod(.024, .3, 'y'), M.steel, line, x, 1.12, BELT - .024);
  for (const y of [.93, 1.31]) solid(box(2.3, .03, .09), M.alu, line, -.55, y, BELT - .035); for (const x of [-1.4, -.4, .45]) for (const y of [.95, 1.29]) solid(box(.045, .045, BELT - .08), M.alu, line, x, y, (BELT - .08) / 2);
  const wood = mat(0xc79a62, .8), yellow = mat(0xf5c400, .5), tapeAt = (w, d, x, y) => { const m = new T.Mesh(new T.PlaneGeometry(w, d), yellow); m.position.set(x, y, .003); m.receiveShadow = true; line.add(m); };
  pal.position.set(PAL.x, PAL.y, 0); line.add(pal); for (let i = 0; i < 7; i++) solid(box(.09, .56, .018, .003), wood, pal, -.3 + i * .1, 0, .111); for (const y of [-.24, 0, .24]) solid(box(.7, .07, .085, .003), wood, pal, 0, y, .058);
  tapeAt(.94, .04, PAL.x, -.41); tapeAt(.94, .04, PAL.x, .41); tapeAt(.04, .86, PAL.x - .45, 0); tapeAt(.04, .86, PAL.x + .45, 0);
  // Guarding: mesh fence behind and beside, a light curtain across the opening the pallet leaves through, and a stack light
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.strokeStyle = '#15181c'; g.lineWidth = 6; g.strokeRect(0, 0, 64, 64); const wire = new T.CanvasTexture(c); wire.wrapS = wire.wrapT = T.RepeatWrapping; wire.colorSpace = T.SRGBColorSpace;
  const post = (x, y, h = 1.8) => solid(box(.05, .05, h), yellow, line, x, y, h / 2), panel = (x0, y0, x1, y1) => { const len = Math.hypot(x1 - x0, y1 - y0) - .05, t = wire.clone(); t.repeat.set(len / .05, 1.5 / .05); t.needsUpdate = true;
    const m = new T.Mesh(new T.PlaneGeometry(len, 1.5).rotateX(Math.PI / 2), new T.MeshBasicMaterial({map: t, transparent: true, side: T.DoubleSide, depthWrite: false})); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, .98); m.rotation.z = Math.atan2(y1 - y0, x1 - x0); line.add(m);
    for (const z of [.22, 1.74]) solid(box(len, .03, .03), M.dark, line, 0, 0, 0).position.copy(m.position).setZ(z), line.children.at(-1).rotation.z = m.rotation.z; };
  const xs = [-1.75, -.52, .72, 1.95]; xs.forEach((x, i) => { post(x, 1.5); if (i) panel(xs[i - 1], 1.5, x, 1.5); }); panel(1.95, 1.5, 1.95, .62); post(1.95, .62); post(1.95, -.62, 1.36);
  for (let z = .3; z < 1.25; z += .15) { const m = new T.Mesh(new T.BoxGeometry(.006, 1.2, .006), beam); m.position.set(1.95, 0, z); line.add(m); }
  [0x25d060, 0xffb000, 0xff2a1a].forEach((c, i) => { const m = new T.Mesh(rod(.036, .066), new T.MeshBasicMaterial({color: c})); m.position.set(1.95, -.62, 1.4 + i * .069); m.userData.on = c; line.add(m); lamps.push(m); });
}
const signal = () => { const k = tripped ? 2 : mute ? 1 : 0; lamps.forEach((m, i) => m.material.color.setHex(m.userData.on).multiplyScalar(i === k ? 1 : .18)); beam.opacity = tripped ? 1 : mute ? .12 : .5;
  const e = $('#status'); e.textContent = ['Running', 'Light curtain muted for the pallet change', 'Stopped: light curtain broken'][k]; e.className = ['', 'mute', 'stop'][k]; $('#trip').textContent = tripped ? 'Reset and resume' : 'Break the light curtain'; };
signal();
const spawn = () => { const b = pool.pop() || carton(); line.add(b); b.visible = true; b.rotation.set(0, 0, 0); b.scale.setScalar(.01); b.position.set(Math.min(-1.72, (feed.at(-1)?.position.x ?? 9) - GAP), PICK.y, BELT); feed.push(b); };
for (let i = 0; i < 4; i++) { spawn(); feed[i].position.x = PICK.x - i * GAP; feed[i].scale.setScalar(1); }
const LAYER = [[.2, -.1, 1], [0, -.1, 1], [-.2, -.1, 1], [.15, .15, 0], [-.15, .15, 0]]; // interlocked: three boxes across, two along, mirrored on the next layer
const slot = i => { const [x, y, turn] = LAYER[i % 5], up = i / 5 | 0; return {p: V(x, up ? -y : y, PAL.z + up * BH), yaw: turn * Math.PI / 2}; };

// ---------- What the robot does: small programs that yield once per frame ----------
let want = 0, job = -1, held = null, hold = V(0, 0, 0), heldYaw = 0, now = 0, mouse = null, lit = -1;
const light = i => { if (i !== lit) { lit = i; $$('#tp li').forEach((l, k) => l.classList.toggle('on', k === i)); } };
// goal is where the fingertip should be right now. aim() sets it directly; go() glides it there. Moves may overlap, which rounds the corners between them.
const to = {a: tip.a, r: tip.r, z: tip.z, yaw: 0}, moves = [];
const target = (p, y) => ({a: Math.atan2(p.y, p.x), r: Math.hypot(p.x, p.y), z: p.z, yaw: y ?? to.yaw});
const flow = () => { while (moves[0] && now >= moves[0].t0 + moves[0].time) moves.shift(); const g = {...to}; for (const m of moves) { const left = 1 - ease((now - m.t0) / m.time); for (const k in g) g[k] -= m.d[k] * left; } goal.a = g.a; goal.r = g.r; goal.z = g.z; yawGoal = g.yaw; };
// A far jump in aim() starts gently (chase = 0), except while already on the cursor.
const aim = (p, y, j, tight) => { const n = target(p, y); if (!tight && Math.hypot((n.a - to.a) * n.r, n.r - to.r, n.z - to.z) > .1) chase = 0; moves.length = 0; Object.assign(to, n); if (j != null) jawGoal = j; };
const near = t => Math.abs(tip.a - to.a) * tip.r < t && Math.abs(tip.r - to.r) < t && Math.abs(tip.z - to.z) < t && Math.abs(yaw - to.yaw) < .03 && lean < .02;
function* go(p, y, j, t = .005) { free = false; const n = target(p, y), d = {}; for (const k in n) d[k] = n[k] - to[k]; Object.assign(to, n); if (j != null) jawGoal = j;
  const dist = Math.hypot(d.a * n.r, d.r, d.z), time = Math.max(.12, moveTime(dist, 2.8, 14), moveTime(Math.abs(d.yaw), 5, 30)), t0 = now; moves.push({d, t0, time});
  do yield; while (t > .02 ? dist * (1 - ease((now - t0) / time)) > t : now < t0 + time || !near(t)); }
function* wait(s) { const end = now + s; while (now < end) yield; }
const above = (p, h) => V(p.x, p.y, p.z + h);
function* take(o, p, y, open, shut, lift) { yield* go(above(p, lift), y, open, .05); yield* go(p, y, open); jawGoal = shut; yield* wait(.22); const t = tipXYZ(); held = o; hold.copy(o.position).sub(t); heldYaw = o.rotation.z - yaw; yield* go(above(p, lift), y, shut, .06); }
function* put(p, y, open, lift, drop, tol = .05) { yield* go(above(p, lift), y, null, tol); yield* go(p, y); held = null; drop?.(); jawGoal = open; yield* wait(.18); yield* go(above(p, lift), y, open, .06); }
const cartonGrip = p => above(p, BH - .045);
function* swap() { mute = true; signal(); yield* go(V(.95, .55, 1.15), 0, BD + .06, .1); // the full pallet leaves through the muted light curtain, an empty one comes back
  for (const dir of [1, -1]) { const t0 = now, T0 = dir > 0 ? 1.6 : 1.3; while (now - t0 < T0 && want === 3) { const t = (now - t0) / T0; pal.position.x = PAL.x + 3 * (dir > 0 ? t * t : (1 - t) ** 2); yield; }
    if (dir > 0) onPallet.splice(0).forEach(b => { pal.remove(b); b.visible = false; pool.push(b); }); }
  pal.position.x = PAL.x; mute = false; signal(); }
function* brain() { for (;;) {
  if (want === 0) { light(-1); free = job < 0;
    if (job >= 0) { const i = job, k = picks[i]; yield* take(k.o, k.p, k.yaw, k.open, k.shut, k.lift); const end = now + .55;
      while (want === 0 && (job === i || now < end)) { aim(above(k.p, .3), k.yaw + .25 * Math.sin(now * 1.4)); if (nav && now > end) { nav = false; job = -1; visit(k.to); } yield; } yield* put(k.p, k.yaw, k.open, k.lift); }
    else if (mouse) { const k = picks[hot]; if (k) aim(above(k.p, .16), k.yaw, k.open, tracking); else aim(under(mouse), 0, .07, tracking); tracking = true; yield; } // over a box: wait above it with the jaws open
    else { aim(V(1.28 + .12 * Math.sin(now * .5), -.25 + .4 * Math.sin(now * .37), 1.08 + .12 * Math.sin(now * .61)), .3 * Math.sin(now * .4), .07); yield; } }
  else if (want === 1) { light(-1); free = false; aim(V(1.0, -.42, .92), .5 + .35 * Math.sin(now * .45), .06 + .05 * Math.sin(now * 1.3)); yield; }
  else if (want === 2) { light(-1); const p = above(STAND, GRAB); yield* take(speaker, p, 0, .09, .0274 * SCALE, .2); while (want === 2) { aim(V(.92, -.74, 1.09), (apart ? -.75 : -.2) + (apart ? .25 : .45) * Math.sin(now * .55)); yield; } while (gap > .02) yield; yield* put(p, 0, .09, .2); }
  else { light(0); yield* wait(.15); light(1); const b = feed[0], over = above(cartonGrip(PICK), .3); yield* go(over, 0, BD + .06, .06); // wait for the box-ready signal
    while (want === 3 && (b.position.x < PICK.x - .003 || b.scale.x < 1)) yield; if (want !== 3) continue;
    feed.shift(); busy = 1; light(2); yield* take(b, cartonGrip(b.position), 0, BD + .06, BD, .32); busy = 0; spawn();
    const sl = slot(onPallet.length), w = V(PAL.x + sl.p.x, PAL.y + sl.p.y, sl.p.z); light(3);
    yield* put(cartonGrip(w), sl.yaw, BD + .03, .3, () => { pal.attach(b); b.position.copy(sl.p); b.rotation.set(0, 0, sl.yaw); }, .01);
    onPallet.push(b); light(4); $('#count').textContent = ++count; yield* wait(.25); light(5); if (onPallet.length === 10) yield* swap(); else yield* wait(.12); light(6); yield* wait(.12); } } }
const mind = brain();

const damp = (k, time, max, dt) => { [tip[k], vel[k]] = follow(tip[k], vel[k], goal[k], time, max, dt); };
// The point in space right under the cursor. The gripper works in an upright plane in front of the robot that bulges around its base, so the arm never folds into itself.
const PLANE = -.35, KEEP = .75, LOW = .3, ray = new T.Raycaster(), ndc = m => new T.Vector2(m.x / W * 2 - 1, 1 - m.y / H * 2);
const under = m => { ray.setFromCamera(ndc(m), cam); const {origin: o, direction: d} = ray.ray, p = V(0, 0, 0); ray.ray.at((PLANE - o.y) / d.y, p);
  if (Math.hypot(p.x, p.y) < KEEP) { const A = d.x * d.x + d.y * d.y, B = o.x * d.x + o.y * d.y; ray.ray.at((-B - Math.sqrt(B * B - A * (o.x * o.x + o.y * o.y - KEEP * KEEP))) / A, p); }
  p.z = Math.max(p.z, LOW); const a = Math.atan2(p.y, p.x), r = Math.hypot(p.x, p.y) - A1, z = p.z - SHOULDER, f = Math.min(1, (L1 + L2 + WRIST - .01) / Math.hypot(r, z)); // out of reach: stretch toward it
  const R1 = A1 + r * f; return V(R1 * Math.cos(a), R1 * Math.sin(a), SHOULDER + z * f); };
const step = dt => { if (want !== 3 && tripped) { tripped = false; signal(); } if (want !== 3) busy = 0; run += ((tripped ? 0 : 1) - run) * Math.min(1, dt * 8); if (run < .002) run = 0; dt *= run; if (want) { job = -1; nav = false; }
  now += dt; slide(dt); hints(dt); mind.next(); flow();
  tracking &&= free && !!mouse; chase = Math.min(1, chase + dt * 2.5); const lag = mix(.28, .07, chase); damp('a', lag, 8, dt); damp('r', lag, 7, dt); damp('z', lag, 7, dt); // ease in, then stay on the cursor
  lean += clamp((free && !(mouse && hot >= 0) ? 1 : 0) - lean, -dt * 5, dt * 5); if (free) tip.z = Math.max(tip.z, .72 * clamp((.6 - Math.hypot(tip.r * Math.cos(tip.a) - STAND.x, tip.r * Math.sin(tip.a) - STAND.y)) / .2, 0, 1)); // lift over the speaker
  yaw += (yawGoal - yaw) * Math.min(1, dt * 14); jaw += clamp(jawGoal - jaw, -dt * .7, dt * .7);
  if (held) { const c = Math.cos(yaw + heldYaw - held.rotation.z), t = tipXYZ(); held.position.copy(t).add(V(0, 0, hold.z)); held.rotation.z = yaw + heldYaw; }
  feed.forEach((b, i) => { b.position.x = Math.min(PICK.x - (i + busy) * GAP, b.position.x + dt * .6); b.scale.setScalar(Math.min(1, b.scale.x + dt * 5)); });
  for (const b of boxes) { const s = b.userData.shade; s.material.opacity = .75 * clamp(1 - b.position.z / .35, .15, 1); } };

// ---------- Scroll position to camera ----------
const views = [ // camera, look at, share of the screen the robot moves aside
  {p: V(1.5, -5.9, 1.6), t: V(.5, 0, .84), side: 0, up: .04}, {p: V(2.55, -3.1, 1.15), t: V(.94, -.36, 1.12), side: .24, up: .2},
  {p: V(1.2, -3.35, 1.3), t: V(.9, -.8, 1.08), side: .31, up: .22}, {p: V(5.6, -2.7, 2.9), t: V(.45, .32, .68), side: .2, up: .24}];
const st = $$('.st'); let W, H, tops, ratio = 1, scale = 1, s = 0;
const size = () => { W = innerWidth; H = innerHeight; ratio = Math.min(devicePixelRatio, 2, Math.sqrt(3.7e6 / (W * H))) * scale; R.setPixelRatio(ratio); // at most 3.7 million pixels, so 4K screens stay smooth
  R.setSize(W, H, false); tops = [...st.map(e => e.offsetTop), $('.over').offsetTop]; };
const progress = () => { const y = scrollY; for (let i = 0; i < 3; i++) if (y < tops[i + 1]) return i + clamp((y - tops[i + 1] + H) / H, 0, 1); return 3; };
const smooth = x => x * x * (3 - 2 * x), at = V(0, 0, 0);
const look = () => { const i = Math.min(2, Math.floor(s)), f = smooth(s - i), a = views[i], b = views[i + 1], narrow = W < 761, k = narrow ? clamp(1.12 / (W / H), 1, 2.3) * (s < .5 ? .86 : .8) : clamp(1.62 / (W / H), 1, 1.6);
  at.lerpVectors(a.t, b.t, f); cam.position.lerpVectors(a.p, b.p, f).sub(at).multiplyScalar(k).applyAxisAngle(cam.up, -par * .22 * Math.max(0, 1 - s)).add(at); cam.aspect = W / H; cam.lookAt(at);
  cam.setViewOffset(W, H, narrow ? 0 : -W * mix(a.side, b.side, f), narrow ? H * mix(a.up, b.up, f) : 0, W, H); line.visible = s > 2.35; for (const k of picks) { k.ring.visible = s < .5; if (paused) { k.ring.scale.setScalar(1); k.ring.material.opacity = clicked ? 0 : .6; k.o.scale.setScalar(k.base); } } stand.visible = !narrow || s < .5; speaker.visible = held === speaker || stand.visible || s > 1.5; for (const b of boxes) b.visible = b.userData.shade.visible = s < (narrow ? .5 : 1.4); };

const pickAt = m => { ray.setFromCamera(ndc(m), cam); let o = ray.intersectObjects(picks.map(k => k.o), true)[0]?.object; while (o && !picks.some(k => k.o === o)) o = o.parent; return picks.findIndex(k => k.o === o); };
// Only note where the cursor is. under() turns it into a robot position on every frame, so it stays right while the camera drifts or the page scrolls.
addEventListener('pointermove', e => { if (e.pointerType === 'touch') return; mouse = {x: e.clientX, y: e.clientY}; px = mouse.x / W - .5; if (want) return; hot = pickAt(mouse); $('.hero').style.cursor = hot < 0 ? '' : 'pointer'; });
document.addEventListener('pointerleave', () => { mouse = null; hot = -1; px = 0; });
$('.hero').addEventListener('click', e => { if (e.target.closest('a')) return; const i = pickAt({x: e.clientX, y: e.clientY}); if (i < 0) return; clicked = true; dirty = true; if (paused) return visit(picks[i].to); job = i; nav = true; });
$$('.keys a').forEach(a => { for (const e of ['pointerenter', 'focus']) a.addEventListener(e, () => job = +a.dataset.box); for (const e of ['pointerleave', 'blur']) a.addEventListener(e, () => job = -1); });

// ---------- Loop ----------
let paused = calm.matches, last = 0, slow = 0, frames = 0;
const frame = t => { requestAnimationFrame(frame); const raw = (t - last) / 1000, dt = Math.min(.1, raw); last = t; if (document.hidden || scrollY > tops[4]) return;
  if (paused) { const n = Math.round(progress()); if (n === s && !dirty) return; dirty = false; s = n; if (want !== n) { want = n; for (let i = 0; i < (n === 3 ? 1300 : 200); i++) step(1 / 60); } }
  else { s += (progress() - s) * Math.min(1, dt * 9); want = Math.round(s); const n = Math.ceil(dt * 60 - .1) || 1; for (let i = 0; i < n; i++) step(dt / n); // slow screens take several small steps, so the robot keeps real time
    if (frames++ > 20 && raw < .2) { slow = slow * .95 + raw * .05; if (slow > (ratio > 1.05 ? .021 : .03) && scale > .6) { scale -= .2; slow = .016; frames = 0; size(); } } }
  look(); pose(); R.render(scene, cam); };
let dirty = true;
const open = $('#apart'); open.hidden = false; open.addEventListener('click', () => { apart = !apart; open.textContent = apart ? 'Put it back together' : 'Take it apart'; if (paused) { for (let i = 0; i < 200; i++) step(1 / 60); dirty = true; } });
$('#trip').addEventListener('click', () => { tripped = !tripped; signal(); dirty = true; });
const btn = $('#pause'); const showPause = () => { btn.textContent = paused ? 'Play motion' : 'Pause motion'; }; btn.addEventListener('click', () => { paused = !paused; dirty = true; showPause(); });
const hideBtn = () => { btn.style.visibility = scrollY > tops[4] - innerHeight * .6 ? 'hidden' : 'visible'; }; addEventListener('scroll', hideBtn, {passive: true});

try {
  const g = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/robot.glb')).scene;
  for (const n in J) J[n].add(g.getObjectByName(n));
  for (const n in J) J[n].traverse(o => { if (o.isMesh && M[o.material.name]) { o.material = M[o.material.name]; o.castShadow = o.receiveShadow = true; } });
  const e = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/models/speaker.glb')).scene; e.traverse(o => { if (o.isMesh) { o.material = M.print; o.castShadow = o.receiveShadow = true; } });
  speaker.add(e.getObjectByName('back')); shell.add(e.getObjectByName('main')); const ring = e.getObjectByName('bezel'); for (const c of [0, 93]) { const g = new T.Group(); g.position.set(c / 1000 - .0465, -.0906, .065); g.add(ring.clone()); rings.add(g); }
  size(); addEventListener('resize', () => { size(); dirty = true; }); s = progress(); btn.hidden = false; hideBtn(); showPause(); look(); pose(); await R.compileAsync(scene, cam); requestAnimationFrame(t => { last = t; frame(t); canvas.classList.add('on'); });
} catch (e) { console.error(e); }
