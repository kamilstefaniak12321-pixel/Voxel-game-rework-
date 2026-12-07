// A block at integer y occupies [y, y + 1). The grass surface is at y = 0.
export const BLOCK = Object.freeze({ AIR: 0, STONE: 1, DIRT: 2, GRASS: 3 });
export const CHUNK_SIZE = 16;
export const DEPTH = 16;
const LAYER_SIZE = CHUNK_SIZE * CHUNK_SIZE;

function materialAtHeight(y) {
  if (y < -DEPTH || y >= 0) return BLOCK.AIR;
  if (y === -1) return BLOCK.GRASS;
  return y >= -4 ? BLOCK.DIRT : BLOCK.STONE;
}

function blockIndex(bx, by, bz, cx, cz) {
  return (by + DEPTH) * LAYER_SIZE + (bz - cz * CHUNK_SIZE) * CHUNK_SIZE + (bx - cx * CHUNK_SIZE);
}

function generateChunk(cx, cz, removed, revision) {
  const blocks = new Uint8Array(LAYER_SIZE * DEPTH);
  for (let layer = 0; layer < DEPTH; layer++) {
    blocks.fill(materialAtHeight(layer - DEPTH), layer * LAYER_SIZE, (layer + 1) * LAYER_SIZE);
  }
  for (const index of removed) blocks[index] = BLOCK.AIR;
  return { cx, cz, blocks, revision };
}

export class FlatWorld {
  constructor(radius = 5) {
    this.radius = radius;
    this.chunks = new Map();
    this.removed = new Map();
    this.meshRevisions = new Map();
    this.revision = 0;
    this.centerX = null;
    this.centerZ = null;
  }

  update(x, z, radius = this.radius) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    if (cx === this.centerX && cz === this.centerZ && radius === this.radius) return;
    this.radius = radius;
    this.revision++;
    this.centerX = cx;
    this.centerZ = cz;
    for (const [key, chunk] of this.chunks) {
      if (Math.abs(chunk.cx - cx) > this.radius || Math.abs(chunk.cz - cz) > this.radius) {
        this.chunks.delete(key);
      }
    }
    for (let dz = -this.radius; dz <= this.radius; dz++) {
      for (let dx = -this.radius; dx <= this.radius; dx++) {
        const chunkX = cx + dx;
        const chunkZ = cz + dz;
        const key = chunkX + ',' + chunkZ;
        if (!this.chunks.has(key)) {
          const chunk = generateChunk(chunkX, chunkZ, this.removedIndices(chunkX, chunkZ), this.meshRevisions.get(key) ?? 0);
          this.chunks.set(key, chunk);
        }
      }
    }
  }

  blockAt(x, y, z) {
    const by = Math.floor(y);
    if (by >= 0 || by < -DEPTH) return BLOCK.AIR;
    const bx = Math.floor(x);
    const bz = Math.floor(z);
    const cx = Math.floor(bx / CHUNK_SIZE);
    const cz = Math.floor(bz / CHUNK_SIZE);
    const key = cx + ',' + cz;
    const index = blockIndex(bx, by, bz, cx, cz);
    const chunk = this.chunks.get(key);
    if (chunk) return chunk.blocks[index];
    return this.removed.get(key)?.has(index) ? BLOCK.AIR : materialAtHeight(by);
  }

  removedIndices(cx, cz) {
    return this.removed.get(cx + ',' + cz)?.values() ?? [];
  }

  canBreakBlock(x, y, z) {
    const by = Math.floor(y);
    return Number.isSafeInteger(Math.floor(x)) && Number.isSafeInteger(Math.floor(z))
      && by > -DEPTH && by < 0 && this.blockAt(x, by, z) !== BLOCK.AIR;
  }

  removeBlock(x, y, z) {
    if (!this.canBreakBlock(x, y, z)) return false;
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    const cx = Math.floor(bx / CHUNK_SIZE), cz = Math.floor(bz / CHUNK_SIZE);
    const key = cx + ',' + cz;
    const index = blockIndex(bx, by, bz, cx, cz);
    if (!this.removed.has(key)) this.removed.set(key, new Set());
    this.removed.get(key).add(index);
    const chunk = this.chunks.get(key);
    if (chunk) chunk.blocks[index] = BLOCK.AIR;
    this.revision++;
    this.markMeshChanged(cx, cz);
    // A cut on a seam may expose one voxel face in the next chunk.
    if (bx === cx * CHUNK_SIZE) this.markMeshChanged(cx - 1, cz);
    if (bx === (cx + 1) * CHUNK_SIZE - 1) this.markMeshChanged(cx + 1, cz);
    if (bz === cz * CHUNK_SIZE) this.markMeshChanged(cx, cz - 1);
    if (bz === (cz + 1) * CHUNK_SIZE - 1) this.markMeshChanged(cx, cz + 1);
    return true;
  }

  markMeshChanged(cx, cz) {
    const key = cx + ',' + cz;
    this.meshRevisions.set(key, this.revision);
    const chunk = this.chunks.get(key);
    if (chunk) chunk.revision = this.revision;
  }

  surfaceAt(x, z) {
    for (let y = -1; y >= -DEPTH; y--) {
      if (this.blockAt(x, y, z) !== BLOCK.AIR) return y + 1;
    }
    return -DEPTH;
  }
}
