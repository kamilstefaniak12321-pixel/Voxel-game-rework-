import {
  DataTexture, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, NearestFilter, ShaderMaterial, SRGBColorSpace, Vector3,
} from 'three';
import { BLOCK } from './world.js';

const CAPACITY = 64;
const TILE_SIZE = 8;
const SOIL = [0x705337, 0x805d3c, 0x906c47, 0xa5845d];
const LEAF = [0x71823f, 0x8a9b43, 0xa6b24e, 0xb7bc5a];
const ROCK = [0x72736d, 0x80817b, 0x8c8d85, 0xa0a296];
const TILES = [
  [SOIL, ['........', '...32...', '..3221..', '.322211.', '.121110.', '..1100..', '...00...', '........']],
  [SOIL, ['........', '........', '..32....', '.322211.', '.121221.', '..1100..', '........', '........']],
  [LEAF, ['......3.', '.....32.', '....22..', '...21...', '...11...', '..10....', '..0.....', '........']],
  [LEAF, ['........', '..3.....', '..22....', '...21...', '...21...', '....10..', '....10..', '.....0..']],
  [ROCK, ['........', '....32..', '...322..', '..3221..', '.21110..', '..100...', '........', '........']],
  [ROCK, ['........', '........', '...3322.', '..32221.', '.21110..', '.100....', '........', '........']],
];

function spread() {
  return Math.random() * 2 - 1;
}

function makeAtlas() {
  const width = TILES.length * TILE_SIZE;
  const pixels = new Uint8Array(width * TILE_SIZE * 4);
  TILES.forEach(([palette, rows], tile) => {
    rows.forEach((row, y) => {
      for (let x = 0; x < TILE_SIZE; x++) {
        if (row[x] === '.') continue;
        const rgb = palette[Number(row[x])];
        const i = ((TILE_SIZE - 1 - y) * width + tile * TILE_SIZE + x) * 4;
        pixels[i] = rgb >> 16;
        pixels[i + 1] = (rgb >> 8) & 255;
        pixels[i + 2] = rgb & 255;
        pixels[i + 3] = 255;
      }
    });
  });
  const atlas = new DataTexture(pixels, width, TILE_SIZE);
  atlas.colorSpace = SRGBColorSpace;
  atlas.magFilter = atlas.minFilter = NearestFilter;
  atlas.needsUpdate = true;
  return atlas;
}

export function makeBreakParticles(scene) {
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([
    -0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0,
  ], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const centerSize = new InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4).setUsage(DynamicDrawUsage);
  const tileAngle = new InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2).setUsage(DynamicDrawUsage);
  geometry.setAttribute('centerSize', centerSize);
  geometry.setAttribute('tileAngle', tileAngle);
  geometry.instanceCount = 0;
  const atlas = makeAtlas();
  const material = new ShaderMaterial({
    uniforms: { atlas: { value: atlas } },
    vertexShader: `
      attribute vec4 centerSize;
      attribute vec2 tileAngle;
      varying vec2 atlasUV;
      void main() {
        float c = cos(tileAngle.y), s = sin(tileAngle.y);
        vec4 center = modelViewMatrix * vec4(centerSize.xyz, 1.);
        center.xy += mat2(c, s, -s, c) * position.xy * centerSize.w;
        gl_Position = projectionMatrix * center;
        atlasUV = (position.xy + 0.5 + vec2(tileAngle.x, 0.)) / vec2(${TILES.length.toFixed(1)}, 1.);
      }`,
    fragmentShader: `
      uniform sampler2D atlas;
      varying vec2 atlasUV;
      void main() {
        gl_FragColor = texture2D(atlas, atlasUV);
        if (gl_FragColor.a < 0.5) discard;
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'Odłamki bloków';
  mesh.frustumCulled = false;
  mesh.visible = false;
  scene.add(mesh);

  const pool = Array.from({ length: CAPACITY }, () => ({
    position: new Vector3(), velocity: new Vector3(), tile: 0, size: 0,
    angle: 0, spin: 0, gravity: 0, remaining: 0,
  }));
  let count = 0, recycle = 0;

  function write(i, p) {
    const size = p.size * Math.min(1, p.remaining / 0.14);
    centerSize.setXYZW(i, p.position.x, p.position.y, p.position.z, size);
    tileAngle.setXY(i, p.tile, p.angle);
  }

  function sync() {
    geometry.instanceCount = count;
    mesh.visible = count > 0;
    centerSize.needsUpdate = tileAngle.needsUpdate = true;
  }

  function emit(type, point, normal) {
    if (type !== BLOCK.DIRT && type !== BLOCK.GRASS && type !== BLOCK.STONE) return;
    for (let i = 0; i < 10; i++) {
      const slot = count < CAPACITY ? count++ : recycle++ % CAPACITY;
      const p = pool[slot];
      const leaf = type === BLOCK.GRASS && i % 3 === 0;
      const firstTile = leaf ? 2 : type === BLOCK.STONE ? 4 : 0;
      p.tile = firstTile + Math.floor(Math.random() * 2);
      // Start on the air side of the struck face; spread within its plane.
      p.position.set(
        point.x + normal.x * 0.06 + (1 - Math.abs(normal.x)) * spread() * 0.13,
        point.y + normal.y * 0.06 + (1 - Math.abs(normal.y)) * spread() * 0.13,
        point.z + normal.z * 0.06 + (1 - Math.abs(normal.z)) * spread() * 0.13,
      );
      const outward = 0.85 + Math.random() * 1.05;
      p.velocity.set(
        normal.x * outward + (1 - Math.abs(normal.x)) * spread() * 1.65,
        normal.y * outward + (normal.y < 0 ? 0 : 0.55 + Math.random() * 0.60),
        normal.z * outward + (1 - Math.abs(normal.z)) * spread() * 1.65,
      );
      p.size = (leaf ? 0.19 : 0.14) + Math.random() * 0.10;
      p.angle = spread() * Math.PI;
      p.spin = spread() * (leaf ? 6 : 11);
      p.gravity = leaf ? 5.5 : 11;
      p.remaining = (leaf ? 0.44 : 0.30) + Math.random() * 0.20;
      write(slot, p);
    }
    sync();
  }

  function update(dt) {
    if (!count) return;
    for (let i = 0; i < count;) {
      const p = pool[i];
      p.remaining -= dt;
      if (p.remaining <= 0) {
        pool[i] = pool[--count];
        pool[count] = p;
        continue;
      }
      p.velocity.y -= p.gravity * dt;
      p.position.addScaledVector(p.velocity, dt);
      p.angle += p.spin * dt;
      write(i++, p);
    }
    sync();
  }

  return { emit, update };
}
