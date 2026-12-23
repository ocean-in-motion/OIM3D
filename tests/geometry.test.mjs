// node tests/geometry.test.mjs
import assert from 'node:assert/strict';
import { pose, target, lined, nearest, stand, wrap, SIZES } from '../js/geometry.js';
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
console.log('guide math ok');
