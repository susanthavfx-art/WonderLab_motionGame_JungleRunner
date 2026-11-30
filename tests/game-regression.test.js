import test from 'node:test';
import assert from 'node:assert/strict';
import { RunnerGame } from '../src/runner-game.js';
import { MotionEngine } from '../src/motion/engine.js';
import { HandsFreeStart } from '../src/motion/hands-free.js';

const neutral = { valid: true, lean: 0, jump: false, squat: false, intensity: 0 };
function advance(game, seconds, action = neutral) {
  for (let i = 0; i < Math.round(seconds * 60); i++) game.update(1 / 60, action);
}
function running(course = []) {
  const game = new RunnerGame();
  game.reset({ difficulty: 'normal', course });
  game.start();
  advance(game, 3.1);
  assert.equal(game.state, 'running');
  return game;
}

test('countdown, auto-run, lane steering, timer, pause and reset', () => {
  const game = running();
  advance(game, 1, { ...neutral, lean: 1 });
  assert.equal(game.lane, 1);
  assert.ok(game.x > 2 && game.distance > 0 && game.time > 0);
  const before = [game.distance, game.time];
  game.pause();
  advance(game, 1);
  assert.deepEqual([game.distance, game.time], before);
  game.reset({ difficulty: 'normal' });
  assert.equal(game.state, 'ready');
  assert.equal(game.distance, 0);
  assert.equal(game.time, 0);
  assert.equal(game.lives, 3);
});

test('jump and duck clear obstacles; collisions and pickups affect score/lives', () => {
  const block = { distance: 2, lane: 0, type: 'block', coinLane: 0 };
  const jumping = running([block]);
  advance(jumping, 0.05, { ...neutral, jump: true });
  advance(jumping, 0.8);
  assert.equal(jumping.lives, 3);
  assert.equal(jumping.cleared, 1);
  assert.equal(jumping.coins, 1);
  assert.ok(jumping.score >= 150);
  const ducking = running([{ ...block, type: 'bar' }]);
  advance(ducking, 0.8, { ...neutral, squat: true });
  assert.equal(ducking.lives, 3);
  assert.equal(ducking.cleared, 1);
  const colliding = running([block]);
  advance(colliding, 0.8);
  assert.equal(colliding.lives, 2);
});

test('loss of valid tracking pauses gameplay', () => {
  const game = running();
  game.update(1 / 60, { ...neutral, valid: false });
  assert.equal(game.state, 'paused');
  assert.match(game.reason, /Tracking lost/);
});

function pose() {
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 1 }));
  p[0].y = 0.12;
  for (const i of [11, 12]) p[i].y = 0.3;
  for (const i of [13, 14]) p[i].y = 0.38;
  for (const i of [15, 16]) p[i].y = 0.45;
  for (const i of [23, 24]) p[i].y = 0.6;
  for (const i of [25, 26]) p[i].y = 0.75;
  for (const i of [27, 28]) p[i].y = 0.9;
  return p;
}

test('synthetic full-body landmarks calibrate and detect lean, hands-up jump and squat', () => {
  const engine = new MotionEngine();
  const p = pose();
  engine.calibrate();
  for (let t = 0; t <= 2100; t += 100) engine.update(p, t);
  assert.ok(engine.profile);
  engine.update(p, 2200);
  engine.update(p, 2400); // lowered hands arm jump
  const lean = structuredClone(p);
  lean[11].x += 0.1; lean[12].x += 0.1;
  assert.ok(engine.update(lean, 2450).actions.lean < -0.35);
  const raised = structuredClone(p);
  raised[15].y = raised[16].y = 0.2;
  engine.update(raised, 2500);
  assert.equal(engine.update(raised, 2650).actions.jump, true);
  const crouch = structuredClone(p);
  crouch[23].y = crouch[24].y = 0.68;
  crouch[25].y = crouch[26].y = 0.77;
  assert.equal(engine.update(crouch, 2700).actions.squat, true);
  assert.equal(engine.update(null, 2750).actions.valid, false);
});

test('hands-free gate requires visibility and calibration before start', () => {
  const gate = new HandsFreeStart();
  gate.arm();
  const base = { visible: true, calibrated: false, calibrating: false, state: 'ready', allowed: true };
  assert.equal(gate.update({ ...base, now: 0 }), null);
  assert.equal(gate.update({ ...base, now: 700 }), 'calibrate');
  assert.equal(gate.update({ ...base, calibrated: true, now: 800 }), 'start');
  assert.equal(gate.update({ ...base, allowed: false, now: 900 }), null);
  assert.equal(gate.armed, false);
});
