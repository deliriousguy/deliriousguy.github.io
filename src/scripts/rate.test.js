// Run with: node --test src/scripts/rate.test.js   The expected numbers are the ones printed in guide MT-01.
import test from 'node:test';
import assert from 'node:assert/strict';
import { rate } from './rate.js';

test('matches the worked example in MT-01', () => {
  assert.deepEqual([3, 4, 5].map(n => rate(n, 400).busy), [64, 85, 107]);
  assert.equal(rate(3, 400).perHour, 24);
  assert.match(rate(4, 400).verdict, /sometimes wait/);
  assert.match(rate(5, 400).verdict, /bottleneck/);
});
test('machines only wait when the robot is overloaded', () => {
  assert.doesNotMatch(rate(4, 400).svg, /class="wait"/);
  assert.match(rate(5, 400).svg, /class="wait"/);
});
