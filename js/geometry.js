// Pure math for the guide. No DOM here, so it can be tested on its own.
export const N = 16;                       // photos around the car
export const STEP = 360 / N;
const RAD = Math.PI / 180;
const F = 0.77;                            // typical phone main camera focal length, in frame widths
export const SIZES = {                     // length, width, height in metres
  car: [4.75, 1.85, 1.45], suv: [4.75, 1.92, 1.74], truck: [5.8, 2.0, 1.92], van: [5.1, 2.0, 1.78]
};
export const NAMES = ['Front', 'Front, a step toward the driver side', 'Front corner, driver side', 'Driver side, near the front', 'Driver side', 'Driver side, near the back', 'Back corner, driver side', 'Back, a step toward the driver side', 'Back', 'Back, a step toward the passenger side', 'Back corner, passenger side', 'Passenger side, near the back', 'Passenger side', 'Passenger side, near the front', 'Front corner, passenger side', 'Front, a step toward the passenger side'];
export const wrap = d => ((d % 360) + 540) % 360 - 180;

// Where should the car sit in the frame from this angle? Returns fractions of the frame.
// `view` is how she really stood for the first photo (phone height, distance), so the lines ask for more of the same.
export function target(type, angle, aspect, k = 1, view) {
  const [L, W, H] = SIZES[type] || SIZES.car, D = (L * F / 0.84 + W / 2) * (view?.d ?? 1), cam = view?.h ?? 1.35;
  const c = Math.cos(angle * RAD), s = Math.sin(angle * RAD), pts = [];
  const add = (x, y, z) => { const d = D - (x * c + y * s); pts.push([F * (-x * s + y * c) / d, F * (cam - z) / d * aspect]); };
  for (const [x, y] of [[.5, .3], [.44, .47], [-.44, .47], [-.5, .3], [-.5, -.3], [-.44, -.47], [.44, -.47], [.5, -.3]]) { add(x * L, y * W, .32); add(x * L, y * W, H * .5); }
  for (const [x, y] of [[.36, .47], [-.36, .47], [-.36, -.47], [.36, -.47]]) add(x * L, y * W, 0); // where the tires touch the ground
  for (const [x, y] of [[.08, .36], [-.36, .36], [-.36, -.36], [.08, -.36]]) add(x * L, y * W, H);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const h = Math.min(.86, (Math.max(...ys) - Math.min(...ys)) * k), w = Math.min(.9, Math.max(...xs) - Math.min(...xs));
  return { x0: .5 - w / 2, x1: .5 + w / 2, y0: .52 - h / 2, y1: .52 + h / 2, w, h, mid: (Math.max(...xs) + Math.min(...xs)) / 2 }; // mid: how far the car's outline sits to one side when you face its middle
}

// Phone sensors to roll, tilt and heading, whichever way the screen is turned.
export function pose(alpha, beta, gamma, screenAngle) {
  const a = alpha * RAD, b = beta * RAD, g = gamma * RAD, t = screenAngle * RAD;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  const right = ux * Math.cos(t) - uy * Math.sin(t), up = ux * Math.sin(t) + uy * Math.cos(t);
  const dx = -(Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
  const dy = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  return { roll: Math.atan2(right, up) / RAD, pitch: Math.asin(Math.max(-1, Math.min(1, -uz))) / RAD, heading: Math.atan2(dy, dx) / RAD };
}
// How high the phone is (metres) and how far from the car (1 = the usual distance), worked out from where the
// roof and tires sit in the picture and how the phone is tilted. Null when the car runs off the frame.
export function measure(box, pitch, aspect, type, angle) {
  if (!box || box.y0 < .015 || box.y1 > .985) return null;
  const [L, W, H] = SIZES[type] || SIZES.car, c = Math.cos(angle * RAD), s = Math.sin(angle * RAD), down = y => Math.tan(Math.atan((y - .5) / aspect / F) - pitch * RAD);
  const t0 = down(box.y0), t1 = down(box.y1), tire = Math.max(...[[.36, .47], [.36, -.47], [-.36, .47], [-.36, -.47]].map(([x, y]) => x * L * c + y * W * s)), roof = [[.08, .36], [.08, -.36], [-.36, .36], [-.36, -.36]].map(([x, y]) => x * L * c + y * W * s);
  if (t1 - t0 < .08) return null; const solve = r => { const D = (H + t1 * tire - t0 * r) / (t1 - t0); return { h: t1 * (D - tire), d: D / (L * F / 0.84 + W / 2) }; };
  let m = solve(Math.max(...roof)); if (m.h > H) m = solve(Math.min(...roof)); return m.h > .3 && m.h < 2.8 && m.d > .4 && m.d < 3 ? m : null;
}
// The height and distance to hold: mostly the whole set so far, nudged by the last photo so a small error can't build up.
export function hold(cams) {
  if (!cams.length) return null; const mid = k => { const a = cams.map(c => c[k]).sort((x, y) => x - y), n = a.length; return (a[(n - 1) >> 1] + a[n >> 1]) / 2; };
  return { h: Math.max(.6, Math.min(2.2, (mid('h') + cams.at(-1).h) / 2)), d: Math.max(.9, Math.min(1.35, mid('d'))) };
}
// How far off-centre the car is, as an angle.
export const offAngle = off => Math.atan(off / F) / RAD;

// Is the car sitting where the lines are? Judged exactly the way a person would: roof on the roof line, tires on the tire line, car on the center line.
export function lined({ box, goal, roll, sensors }) {
  const level = !sensors || Math.abs(roll) <= 2.5; if (!box) return { roof: false, tires: false, mid: false, level, ok: false };
  const roof = Math.abs(box.y0 - goal.y0) < .065, tires = Math.abs(box.y1 - goal.y1) < .065, mid = Math.abs((box.x0 + box.x1) / 2 - .5) < .045;
  return { roof, tires, mid, level, ok: roof && tires && mid && level };
}
// The next photo is always the nearest spot not taken yet, so it doesn't matter which way someone walks.
export function nearest(angle, missing, now) {
  if (!missing.length) return -1; const d = i => Math.abs(wrap(angle - i * STEP)), best = missing.reduce((a, b) => d(b) < d(a) ? b : a);
  return missing.includes(now) && d(now) - d(best) < 5 ? now : best;
}
// The showroom picture was rendered with this camera, so a car placed with it stands on the floor.
export const ROOM = { F: .56, horizon: .40, cam: 1.35, aspect: 16 / 9 };
export const PLATE = { std: { D: 5.3, R: 2.75 }, long: { D: 6.3, R: 3.25 } }, plateFor = type => type === 'truck' ? 'long' : 'std'; // trucks get a bigger turntable
export function stand(type, angle, k = 1) {
  const [L, W, H0] = SIZES[type] || SIZES.car, H = H0 * k, D = L * F / 0.84 + W / 2, c = Math.cos(angle * RAD), s = Math.sin(angle * RAD);
  const at = (x, y, z = 0) => { const d = D - (x * c + y * s); return [.5 + ROOM.F * (-x * s + y * c) / d, ROOM.horizon + ROOM.F * (ROOM.cam - z) / d * ROOM.aspect]; }, pts = [];
  for (const [x, y] of [[.5, .3], [.44, .47], [-.44, .47], [-.5, .3], [-.5, -.3], [-.44, -.47], [.44, -.47], [.5, -.3]]) pts.push(at(x * L, y * W, .32), at(x * L, y * W, H * .5));
  for (const x of [.36, -.36]) for (const y of [.47, -.47]) pts.push(at(x * L, y * W)); for (const x of [.08, -.36]) for (const y of [.36, -.36]) pts.push(at(x * L, y * W, H));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), oval = (l, w, x = 0, y = 0) => Array.from({ length: 28 }, (_, i) => { const t = i / 28 * 2 * Math.PI, q = v => Math.sign(v) * Math.abs(v) ** .45; return at(x + q(Math.cos(t)) * l / 2, y + q(Math.sin(t)) * w / 2); });
  // marks set into the turntable. They turn with the car, so the whole platform looks like it's spinning.
  const { D: P, R } = PLATE[plateFor(type)], on = (r, t) => { const x = r * Math.cos(t), y = r * Math.sin(t), d = P - (x * c + y * s); return [.5 + ROOM.F * (-x * s + y * c) / d, ROOM.horizon + ROOM.F * ROOM.cam / d * ROOM.aspect]; };
  const marks = Array.from({ length: 60 }, (_, i) => { const t = i * 6 * RAD; return [on(R - .13, t), on(R - (i % 5 ? .22 : .34), t), i % 5 ? 0 : 1]; }), ringed = Array.from({ length: 121 }, (_, i) => on(R - .42, i * 3 * RAD));
  return { marks, ringed, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys), soft: oval(L * 1.06, W * 1.18), core: oval(L * .9, W * .86), tires: [[.3, .43], [.3, -.43], [-.3, .43], [-.3, -.43]].map(([x, y]) => oval(L * .1, W * .16, x * L, y * W)) };
}
