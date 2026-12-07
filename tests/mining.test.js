import assert from 'node:assert/strict';
import test from 'node:test';
import { MiningProgress, pickBlock } from '../src/mining.js';
import { BLOCK, FlatWorld } from '../src/world.js';

test('picking finds the nearest surface and its outward face up to five blocks away', () => {
  const world = new FlatWorld(1);
  const down = { x: 0, y: -1, z: 0 };
  const eye = { x: -16.3, y: 1.62, z: 0.3 };
  const hit = pickBlock(world, eye, down);
  assert.deepEqual(hit, {
    x: -17, y: -1, z: 0, type: BLOCK.GRASS,
    point: { x: eye.x, y: 0, z: eye.z }, normal: { x: 0, y: 1, z: 0 },
  });
  assert(pickBlock(world, { ...eye, y: 5 }, down));
  assert.equal(pickBlock(world, { ...eye, y: 5.01 }, down), null);
  assert.equal(pickBlock(world, eye, { x: 1, y: 0, z: 0 }), null);
  world.removeBlock(-17, -1, 0);
  assert.equal(pickBlock(world, eye, down).type, BLOCK.DIRT);
  const side = pickBlock(world, { ...eye, y: -0.5 }, { x: 1, y: 0, z: 0 });
  assert.deepEqual(side.point, { x: -16, y: -0.5, z: 0.3 });
  assert.deepEqual(side.normal, { x: -1, y: 0, z: 0 });
});

test('edge and corner rays ignore cells they only graze', () => {
  const world = { blockAt: (x, y, z) => x === 1 && y === 0 && z === 0 ? BLOCK.STONE : BLOCK.AIR };
  assert.equal(pickBlock(world, { x: 1, y: 0.5, z: 0.5 }, { x: -1, y: 0, z: 0 }), null);
  assert.equal(pickBlock(world, { x: 0.5, y: 0.5, z: 0.5 },
    { x: Math.SQRT1_2, y: 0, z: Math.SQRT1_2 }), null);
});

test('only an uninterrupted hold on the same solid block completes its timer', () => {
  const progress = new MiningProgress();
  const a = { x: 3, y: -1, z: 0, type: BLOCK.GRASS };
  const b = { ...a, x: 4, type: BLOCK.STONE };
  assert.equal(progress.advance(1, a, 300), 0);
  assert.equal(progress.advance(1, a, 490), 0.5);
  assert.equal(progress.advance(1, b, 640), 0);
  assert.equal(progress.advance(2, b, 1500), 0);
  assert.equal(progress.advance(2, b, 1950), 0.5);
  assert.equal(progress.advance(2, null, 2000), 0);
  assert.equal(progress.advance(2, b, 2500), 0);
  assert.equal(progress.advance(2, b, 3400), 1);
  progress.reset();
  assert.equal(progress.advance(2, a, 3410), 0);
});
