// The robot's math, kept free of Three.js so motion.test.js can check it. Meters, radians and seconds.
// Link lengths are FANUC's published joint offsets for the M-20D/25.
export const SHOULDER = .425, A1 = .075, L1 = .84, L2 = Math.hypot(.215, .89), DELTA = Math.atan2(.215, .89), TOOL = .235, WRIST = .09 + TOOL;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const smooth = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

// How far the tool may swing out of straight down to point along the arm: 0 close in, 1 at full stretch.
export const stretch = (r, z) => smooth((Math.hypot(r - A1, z - SHOULDER) - .95) / .95);

// Inverse kinematics. Fingertip at angle a, radius r, height z in, joint angles out. lean 0 keeps the tool straight down, for picking.
export const solve = ({a, r, z}, yaw, lean) => {
  const w = lean * stretch(r, z), tilt = w * (Math.PI / 2 + Math.atan2(z - SHOULDER, r - A1));
  const x = r - A1 - WRIST * Math.sin(tilt), h = z - SHOULDER + WRIST * Math.cos(tilt), d = clamp(Math.hypot(x, h), .35, L1 + L2 - .004);
  const arm = Math.atan2(h, x) + Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), pitch = DELTA - Math.atan2(h - L1 * Math.sin(arm), x - L1 * Math.cos(arm)), j2 = Math.PI / 2 - arm;
  return {j1: a, j2, j3: pitch - j2, j5: Math.PI / 2 - pitch - tilt, j6: (a - yaw) * (1 - w)};
};

// Critically damped follow: closes on the goal without overshoot, trailing a moving goal by `time` seconds. Returns [position, velocity].
export const follow = (x, v, goal, time, max, dt) => { const w = 2 / time, k = w * dt, e = 1 / (1 + k + .48 * k * k + .235 * k * k * k), c = clamp(x - goal, -max * time, max * time), t = (v + w * c) * dt; return [x - c + (c + t) * e, (v - w * t) * e]; };

// Programmed moves: speed ramps up and down smoothly (zero speed and acceleration at both ends), and every axis starts and stops together.
export const ease = k => { k = clamp(k, 0, 1); return k * k * k * (10 + k * (6 * k - 15)); };
export const moveTime = (dist, speed, accel) => Math.max(1.875 * dist / speed, Math.sqrt(5.7735 * dist / accel)); // peaks of the curve above
