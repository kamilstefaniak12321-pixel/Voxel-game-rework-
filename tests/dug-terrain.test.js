import test from 'node:test';
import assert from 'node:assert/strict';
import { Raycaster, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { FlatWorld } from '../src/world.js';
import { cutGrassGeometry, exposedGeometry } from '../src/dug-terrain.js';

test('a hole across a chunk edge has one floor and four walls, visible from inside', () => {
  const world = new FlatWorld(1);
  world.update(0, 0);
  world.removeBlock(-1, -1, 4);
  const own = world.chunks.get('-1,0'), neighbor = world.chunks.get('0,0');
  const top = cutGrassGeometry(world, own, 4, () => [1, 1, 1]);
  const material = new MeshBasicMaterial();
  const grass = new Mesh(top, material);
  grass.position.x = -16;
  grass.updateMatrixWorld();
  const ray = new Raycaster(new Vector3(-.6, 1, 4.3), new Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(grass).length, 0);
  ray.ray.origin.x -= 1;
  assert.equal(ray.intersectObject(grass).length, 1);
  assert.equal(cutGrassGeometry(world, neighbor, 4, () => [1, 1, 1]), null);

  const walls = [own, neighbor].map(chunk => {
    const mesh = new Mesh(exposedGeometry(world, chunk), material);
    mesh.position.x = chunk.cx * 16;
    mesh.updateMatrixWorld();
    return mesh;
  });
  assert.equal(walls[0].geometry.index.count / 6, 4);
  assert.equal(walls[1].geometry.index.count / 6, 1);
  ray.ray.origin.set(-.6, -.4, 4.3);
  for (const axis of [[0,-1,0], [1,0,0], [-1,0,0], [0,0,1], [0,0,-1]]) {
    ray.ray.direction.set(...axis);
    assert.equal(ray.intersectObjects(walls).length, 1);
  }
  world.removeBlock(0, -1, 4);
  assert.equal(exposedGeometry(world, own).index.count / 6, 4);
  assert.equal(exposedGeometry(world, neighbor).index.count / 6, 4);
});

test('a tunnel has a downward-facing ceiling, including the dirt underside of a grass block', () => {
  const world = new FlatWorld(0);
  world.update(0, 0);
  world.removeBlock(5, -2, 5);
  const geom = exposedGeometry(world, world.chunks.get('0,0'));
  assert.equal(geom.index.count / 6, 6);
  const mesh = new Mesh(geom, new MeshBasicMaterial());
  const ray = new Raycaster(new Vector3(5.4, -1.5, 5.3), new Vector3(0, 1, 0));
  const [ceiling] = ray.intersectObject(mesh);
  assert.equal(ceiling.point.y, -1);
  assert.ok(ceiling.uv.x < 1 / 3); // plain dirt tile
  assert.ok(ceiling.face.normal.y < 0);
});
