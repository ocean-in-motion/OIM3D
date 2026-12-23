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
export function target(type, angle, aspect, k = 1) {
  const [L, W, H] = SIZES[type] || SIZES.car, D = L * F / 0.84 + W / 2, cam = 1.35;
  const c = Math.cos(angle * RAD), s = Math.sin(angle * RAD), pts = [];
  const add = (x, y, z) => { const d = D - (x * c + y * s); pts.push([F * (-x * s + y * c) / d, F * (cam - z) / d * aspect]); };
  for (const [x, y] of [[.5, .3], [.44, .47], [-.44, .47], [-.5, .3], [-.5, -.3], [-.44, -.47], [.44, -.47], [.5, -.3]]) { add(x * L, y * W, 0); add(x * L, y * W, H * .5); }
  for (const [x, y] of [[.08, .36], [-.36, .36], [-.36, -.36], [.08, -.36]]) add(x * L, y * W, H);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const h = Math.min(.86, (Math.max(...ys) - Math.min(...ys)) * k), w = Math.min(.9, Math.max(...xs) - Math.min(...xs));
  return { x0: .5 - w / 2, x1: .5 + w / 2, y0: .52 - h / 2, y1: .52 + h / 2, w, h };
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
// How far off-centre the car is, as an angle.
export const offAngle = off => Math.atan(off / F) / RAD;

// One direction at a time, biggest problem first.
export function advise({ box, goal, angleErr, pitch, roll, sensors }) {
  const r = { angle: !sensors || Math.abs(angleErr) <= 5, dist: false, aim: false, level: !sensors || Math.abs(roll) <= 2, text: '' };
  if (box) {
    const h = box.y1 - box.y0, w = box.x1 - box.x0, ratio = Math.max(h / goal.h, w / goal.w > 1.12 ? w / goal.w : 0);
    const cut = box.x0 < .012 || box.x1 > .988 || box.y0 < .012 || box.y1 > .988;
    r.dist = !cut && ratio > .91 && ratio < 1.09; r.aim = Math.abs((box.x0 + box.x1) / 2 - .5) < .045;
    r.close = cut || ratio >= 1.09;
  }
  if (sensors && !r.angle) r.text = angleErr > 0 ? 'Walk right to the next dot' : 'Walk left to the next dot';
  else if (!box) r.text = 'Point at the car';
  else if (!r.dist) r.text = r.close ? 'Step back' : 'Step closer';
  else if (!r.aim) r.text = (box.x0 + box.x1) / 2 > .5 ? 'Aim a little right' : 'Aim a little left';
  else if (sensors && pitch < -13) r.text = 'Lower the phone';
  else if (sensors && pitch > 6) r.text = 'Raise the phone';
  else if (!r.level) r.text = 'Level the phone';
  r.ok = !r.text; return r;
}
