// node tests/geometry.test.mjs
import assert from 'node:assert/strict';
import { pose, target, lined, nearest, stand, wrap, SIZES, measure, hold } from '../js/geometry.js';
const near = (a, b, e = .01) => assert.ok(Math.abs(wrap(a - b)) < e, `${a} should be ${b}`);
// Upright portrait: beta 90. Upright landscape, top of phone to the left: screen angle 90.
near(pose(0, 90, 0, 0).roll, 0); near(pose(0, 90, 0, 0).pitch, 0);
near(pose(0, 0, -90, 90).roll, 0); near(pose(0, 0, -90, 90).pitch, 0); near(pose(0, 0, 90, 270).roll, 0);
near(pose(0, 0, -80, 90).pitch, -10);                                   // tipped toward the ground
near(wrap(pose(30, 0, -90, 90).heading - pose(0, 0, -90, 90).heading), 30); // turning left is positive, same as walking right around the car
assert.ok(pose(0, 5, -90, 90).roll < 0);
for (const t in SIZES) for (let a = 0; a < 360; a += 22.5) { const g = target(t, a, 16 / 9); assert.ok(g.x0 >= .04 && g.x1 <= .96 && g.y0 >= .05 && g.y1 <= .98, t + a + JSON.stringify(g)); }
const goal = target('suv', 90, 16 / 9), at = (dy = 0, dx = 0) => ({ x0: goal.x0 + dx, x1: goal.x1 + dx, y0: goal.y0 + dy, y1: goal.y1 + dy }), base = { goal, roll: 0, sensors: true };
assert.equal(lined({ ...base, box: at() }).ok, true); assert.equal(lined({ ...base, box: at(.03, .02) }).ok, true);
assert.equal(lined({ ...base, box: at(.1) }).roof, false); assert.equal(lined({ ...base, box: at(0, .1) }).mid, false); assert.equal(lined({ ...base, box: at(), roll: 5 }).ok, false); assert.equal(lined({ ...base, box: null }).ok, false);
const left = [...Array(15).keys()].map(i => i + 1);
assert.equal(nearest(-20, left, 1), 15); assert.equal(nearest(20, left, 15), 1); assert.equal(nearest(-1, left, 15), 15); assert.equal(nearest(-24, left.filter(i => i !== 15), 1), 14); assert.equal(nearest(0, [], 0), -1);
for (const t in SIZES) for (let a = 0; a < 360; a += 22.5) { const g = stand(t, a); assert.ok(g.x0 > .04 && g.x1 < .96 && g.y0 > .2 && g.y1 < .96, t + a + ' ' + [g.x0, g.x1, g.y0, g.y1]); }
// Height guide: put a phone at a known height, distance and tilt, and read it back.
for (const t in SIZES) for (let a = 0; a < 360; a += 22.5) for (const h of [1.1, 1.35, 1.6]) for (const d of [1, 1.2]) for (const tilt of [0, -6]) {
  const g = target(t, a, 16 / 9, 1, { h, d }); // target() centres the box, so work out the true rows here
  const [L, W, H] = SIZES[t], D = (L * .77 / .84 + W / 2) * d, c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180), row = (x, y, z) => .5 + .77 * 16 / 9 * Math.tan(Math.atan((h - z) / (D - x * L * c - y * W * s)) + tilt * Math.PI / 180);
  const top = [[.08, .36], [.08, -.36], [-.36, .36], [-.36, -.36]].map(([x, y]) => row(x, y, H)), bot = [[.36, .47], [.36, -.47], [-.36, .47], [-.36, -.47]].map(([x, y]) => row(x, y, 0)), m = measure({ x0: g.x0, x1: g.x1, y0: Math.min(...top), y1: Math.max(...bot) }, tilt, 16 / 9, t, a);
  if (Math.min(...top) > .015 && Math.max(...bot) < .985) assert.ok(m && Math.abs(m.h - h) < .05 && Math.abs(m.d - d) < .05, [t, a, h, d, tilt, JSON.stringify(m)].join());
}
assert.equal(measure({ x0: 0, x1: 1, y0: 0, y1: 1 }, 0, 16 / 9, 'suv', 0), null); assert.equal(hold([]), null); assert.ok(Math.abs(hold([{ h: 1.4, d: 1 }, { h: 1.4, d: 1 }, { h: 1.6, d: 1 }]).h - 1.5) < .001);
console.log('guide math ok');
