// node tests/geometry.test.mjs
import assert from 'node:assert/strict';
import { pose, target, advise, wrap, SIZES } from '../js/geometry.js';
const near = (a, b, e = .01) => assert.ok(Math.abs(wrap(a - b)) < e, `${a} should be ${b}`);
// Upright portrait: beta 90. Upright landscape, top of phone to the left: screen angle 90.
near(pose(0, 90, 0, 0).roll, 0); near(pose(0, 90, 0, 0).pitch, 0);
near(pose(0, 0, -90, 90).roll, 0); near(pose(0, 0, -90, 90).pitch, 0); near(pose(0, 0, 90, 270).roll, 0);
near(pose(0, 0, -80, 90).pitch, -10);                                   // tipped toward the ground
near(wrap(pose(30, 0, -90, 90).heading - pose(0, 0, -90, 90).heading), 30); // turning left is positive, same as walking right around the car
assert.ok(pose(0, 5, -90, 90).roll < 0);
for (const t in SIZES) for (let a = 0; a < 360; a += 22.5) { const g = target(t, a, 16 / 9); assert.ok(g.x0 >= .04 && g.x1 <= .96 && g.y0 >= .05 && g.y1 <= .98, t + a + JSON.stringify(g)); }
const goal = target('suv', 90, 16 / 9), base = { goal, angleErr: 0, pitch: -4, roll: 0, sensors: true }, at = (k, dx = 0) => ({ x0: .5 - goal.w * k / 2 + dx, x1: .5 + goal.w * k / 2 + dx, y0: .52 - goal.h * k / 2, y1: .52 + goal.h * k / 2 });
assert.equal(advise({ ...base, box: at(1) }).ok, true);
assert.equal(advise({ ...base, box: at(.8) }).text, 'Step closer'); assert.equal(advise({ ...base, box: at(1.14) }).text, 'Step back');
assert.equal(advise({ ...base, box: at(.93, .06) }).text, 'Aim a little right'); assert.equal(advise({ ...base, box: at(1), angleErr: 22 }).text, 'Walk right to the next dot');
assert.equal(advise({ ...base, box: at(1), roll: 4 }).text, 'Level the phone'); assert.equal(advise({ ...base, box: null }).text, 'Point at the car');
assert.equal(advise({ ...base, box: at(1), sensors: false, angleErr: 90 }).ok, true);
console.log('guide math ok');
