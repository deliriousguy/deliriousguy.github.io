// Run with: node --test src/scripts/motion.test.js
import assert from 'node:assert/strict';
import {solve, follow, ease, moveTime, SHOULDER, A1, L1, L2, DELTA, WRIST} from './motion.js';

// Forward kinematics: put the joint angles back through the arm and the fingertip must land on the target
const tip = ({j2, j3, j5}) => { const p = j2 + j3, f = p - DELTA, t = p + j5; return [A1 + L1 * Math.sin(j2) + L2 * Math.cos(f) + WRIST * Math.cos(t), SHOULDER + L1 * Math.cos(j2) - L2 * Math.sin(f) - WRIST * Math.sin(t)]; };
for (const lean of [0, .5, 1]) for (let r = .75; r <= 1.3; r += .05) for (let z = .3; z <= 1.25; z += .05) {
  const j = solve({a: -.4, r, z}, 0, lean), [x, h] = tip(j);
  assert.ok(Math.hypot(x - r, h - z) < 1e-6, `r ${r} z ${z} lean ${lean} missed`);
  if (!lean) assert.ok(Math.abs(j.j2 + j.j3 + j.j5 - Math.PI / 2) < 1e-9, 'tool must point straight down for picking');
}
// Leaning reaches farther than a straight-down tool can
{ const r = 1.98, z = .8, [x, h] = tip(solve({a: 0, r, z}, 0, 1)); assert.ok(Math.hypot(x - r, h - z) < 1e-3); }

// Follow: no overshoot on a jump, and the same result at 60 and 120 frames a second
const jump = fps => { let x = 0, v = 0, top = 0; for (let i = 0; i < fps / 5; i++) { [x, v] = follow(x, v, 1, .07, 99, 1 / fps); top = Math.max(top, x); } assert.ok(top <= 1.0001 && x > .9); return x; };
assert.ok(Math.abs(jump(60) - jump(120)) < .02);

assert.equal(ease(0), 0); assert.equal(ease(1), 1); assert.equal(ease(.5), .5);
assert.ok(moveTime(1, 2, 12) < moveTime(2, 2, 12));
console.log('motion.test.js: all checks passed');
