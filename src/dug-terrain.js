import { BufferGeometry, Float32BufferAttribute } from 'three';
import { BLOCK, CHUNK_SIZE, DEPTH } from './world.js';

const AREA = CHUNK_SIZE * CHUNK_SIZE;

// Corners go from upper left around the exposed face, seen from the air cell.
const FACES = [
  { normal: [ 1, 0, 0], shade: .83, corners: [[1,1,1], [1,0,1], [1,0,0], [1,1,0]] },
  { normal: [-1, 0, 0], shade: .69, corners: [[0,1,0], [0,0,0], [0,0,1], [0,1,1]] },
  { normal: [0,  1, 0], shade: 1,   corners: [[0,1,0], [0,1,1], [1,1,1], [1,1,0]] },
  { normal: [0, -1, 0], shade: .53, corners: [[0,0,1], [0,0,0], [1,0,0], [1,0,1]] },
  { normal: [0, 0,  1], shade: .90, corners: [[0,1,1], [0,0,1], [1,0,1], [1,1,1]] },
  { normal: [0, 0, -1], shade: .76, corners: [[1,1,0], [1,0,0], [0,0,0], [0,1,0]] },
];
const SOURCES = [[0,0], [-1,0], [1,0], [0,-1], [0,1]];

function geometry(positions, colors, uvs, indices) {
  const mesh = new BufferGeometry();
  mesh.setAttribute('position', new Float32BufferAttribute(positions, 3));
  mesh.setAttribute('color', new Float32BufferAttribute(colors, 3));
  mesh.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  return mesh;
}

// Visit only the removed cells. A single cut can reveal faces owned by another chunk.
export function exposedGeometry(world, { cx, cz }) {
  const positions = [], colors = [], uvs = [], indices = [];
  const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;
  for (const [dx, dz] of SOURCES) {
    for (const index of world.removedIndices(cx + dx, cz + dz)) {
      const ax = dx * CHUNK_SIZE + index % CHUNK_SIZE;
      const az = dz * CHUNK_SIZE + Math.floor(index % AREA / CHUNK_SIZE);
      if (ax < -1 || ax > CHUNK_SIZE || az < -1 || az > CHUNK_SIZE) continue;
      const ay = Math.floor(index / AREA) - DEPTH;
      for (const { normal: [nx, ny, nz], corners, shade } of FACES) {
        const x = ax - nx, y = ay - ny, z = az - nz;
        if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE) continue;
        const material = world.blockAt(ox + x, y, oz + z);
        if (material === BLOCK.AIR) continue;
        const tile = material === BLOCK.STONE ? 2 : Number(material === BLOCK.GRASS && ny === 0);
        const first = positions.length / 3;
        for (const [vx, vy, vz] of corners) {
          positions.push(x + vx, y + vy, z + vz);
          colors.push(shade, shade, shade);
        }
        const u = tile / 3, right = (tile + 1) / 3;
        uvs.push(u, 1, u, 0, right, 0, right, 1);
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    }
  }
  return indices.length ? geometry(positions, colors, uvs, indices) : null;
}

// Keep large grass quads everywhere except the individual four-block patches
// pierced by a hole. UVs stay aligned with the uninterrupted grass texture.
export function cutGrassGeometry(world, { cx, cz }, patchSize, tint) {
  const positions = [], colors = [], uvs = [], indices = [];
  const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;
  const holes = new Set(), cutPatches = new Set();
  for (const index of world.removedIndices(cx, cz)) {
    if (Math.floor(index / AREA) !== DEPTH - 1) continue;
    const column = index % AREA, x = column % CHUNK_SIZE, z = Math.floor(column / CHUNK_SIZE);
    holes.add(column);
    cutPatches.add(x - x % patchSize + (z - z % patchSize) * CHUNK_SIZE);
  }
  if (!holes.size) return null;
  function top(x, z, size) {
    const start = positions.length / 3;
    for (const [vx, vz] of [[x,z], [x,z+size], [x+size,z+size], [x+size,z]]) {
      positions.push(vx, 0, vz);
      colors.push(...tint(ox + vx, oz + vz));
      uvs.push(vx / CHUNK_SIZE, 1 - vz / CHUNK_SIZE);
    }
    indices.push(start, start + 1, start + 3, start + 1, start + 2, start + 3);
  }
  for (let z = 0; z < CHUNK_SIZE; z += patchSize) {
    for (let x = 0; x < CHUNK_SIZE; x += patchSize) {
      if (!cutPatches.has(x + z * CHUNK_SIZE)) {
        top(x, z, patchSize);
        continue;
      }
      for (let bz = z; bz < z + patchSize; bz++) {
        for (let bx = x; bx < x + patchSize; bx++) {
          if (!holes.has(bx + bz * CHUNK_SIZE)) top(bx, bz, 1);
        }
      }
    }
  }
  return geometry(positions, colors, uvs, indices);
}
