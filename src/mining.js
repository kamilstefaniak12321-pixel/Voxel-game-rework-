import { BLOCK } from './world.js';

const REACH = 5;
const BREAK_MS = {
  [BLOCK.GRASS]: 380,
  [BLOCK.DIRT]: 380,
  [BLOCK.STONE]: 900,
};

// Walk the voxel grid along a unit camera ray, visiting only crossed cells.
export function pickBlock(world, origin, direction) {
  const start = [origin.x, origin.y, origin.z];
  const ray = [direction.x, direction.y, direction.z];
  const cell = start.map((value, i) => Math.floor(value) - Number(ray[i] < 0 && Number.isInteger(value)));
  const step = ray.map(Math.sign);
  const stride = ray.map(v => v === 0 ? Infinity : 1 / Math.abs(v));
  const next = ray.map((v, i) => {
    if (v === 0) return Infinity;
    const boundary = cell[i] + (v > 0 ? 1 : 0);
    return (boundary - start[i]) / v;
  });
  let distance = 0;
  let faceAxis = start.findIndex((value, i) => step[i] !== 0 && Number.isInteger(value));
  while (distance <= REACH) {
    const [x, y, z] = cell;
    const type = world.blockAt(x, y, z);
    if (type !== BLOCK.AIR) {
      return {
        x, y, z, type,
        point: {
          x: origin.x + direction.x * distance,
          y: origin.y + direction.y * distance,
          z: origin.z + direction.z * distance,
        },
        normal: {
          x: faceAxis === 0 ? -step[0] : 0,
          y: faceAxis === 1 ? -step[1] : 0,
          z: faceAxis === 2 ? -step[2] : 0,
        },
      };
    }
    distance = Math.min(...next);
    if (distance > REACH) break;
    // At an exact edge or corner the ray enters one diagonal neighbour.
    for (let i = 0; i < 3; i++) {
      if (next[i] !== distance) continue;
      cell[i] += step[i];
      next[i] += stride[i];
      faceAxis = i;
    }
  }
  return null;
}

export class MiningProgress {
  reset() {
    this.target = null;
  }

  advance(session, hit, now) {
    if (!hit) {
      this.reset();
      return 0;
    }
    const previous = this.target;
    if (this.session !== session || !previous || previous.x !== hit.x ||
        previous.y !== hit.y || previous.z !== hit.z || previous.type !== hit.type) {
      this.session = session;
      this.target = hit;
      this.startedAt = now;
      return 0;
    }
    return Math.min(1, (now - this.startedAt) / BREAK_MS[hit.type]);
  }
}
