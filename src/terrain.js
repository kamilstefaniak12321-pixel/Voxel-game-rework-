import {
  Color, DoubleSide, Fog, Group, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial,
  NearestFilter, PlaneGeometry, RepeatWrapping, ShaderMaterial,
  SphereGeometry, SRGBColorSpace, TextureLoader, Float32BufferAttribute,
} from 'three';
import grassImage from '../assets/grass.png';
import soilImage from '../assets/soil-stone.png';
import { cutGrassGeometry, exposedGeometry } from './dug-terrain.js';
import { CHUNK_SIZE } from './world.js';
import { makeGrassBatchFactory } from './grass-view.js';

const HORIZON = 0xc3d6c9;
const SEGMENTS = 4;
const TEXTURE_BLOCKS = 8;

// A continuous tint on a four-block lattice. Chunk edges sample identical points.
function fieldTint(x, z) {
  const phase = Math.sin(x * 0.083 + Math.cos(z * 0.11)) * 0.5
    + Math.sin(z * 0.135 + x * 0.052) * 0.3 + Math.cos(x * 0.15 - z * 0.17) * 0.2;
  return [0.96 + phase * 0.08, 0.98 + phase * 0.05, 0.93 - phase * 0.055];
}

function makeTileGeometry() {
  const geometry = new PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, SEGMENTS, SEGMENTS);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(CHUNK_SIZE / 2, 0, CHUNK_SIZE / 2);
  return geometry;
}

export async function makeTerrainView(scene, renderer) {
  const [grass, soil, makeGrassBatch] = await Promise.all([
    new TextureLoader().loadAsync(grassImage),
    new TextureLoader().loadAsync(soilImage),
    makeGrassBatchFactory(),
  ]);
  grass.colorSpace = SRGBColorSpace;
  grass.magFilter = NearestFilter;
  grass.minFilter = LinearMipmapLinearFilter;
  grass.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  grass.wrapS = grass.wrapT = RepeatWrapping;
  grass.repeat.set(CHUNK_SIZE / TEXTURE_BLOCKS, CHUNK_SIZE / TEXTURE_BLOCKS);
  soil.colorSpace = SRGBColorSpace;
  soil.magFilter = NearestFilter;
  const soilMaterial = new MeshBasicMaterial({ map: soil, vertexColors: true });
  const material = new MeshBasicMaterial({ map: grass, vertexColors: true });
  const base = makeTileGeometry();
  const group = new Group();
  scene.add(group);
  const meshes = new Map();
  let revision = -1;

  function flatGeometry(x, z) {
    const geometry = base.clone();
    const colors = [];
    const vertices = geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      colors.push(...fieldTint(x + vertices.getX(i), z + vertices.getZ(i)));
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    return geometry;
  }

  return (world) => {
    if (world.revision === revision) return;
    revision = world.revision;
    for (const [key, entry] of meshes) {
      const current = world.chunks.get(key);
      if (current === entry.chunk && current.revision === entry.revision) continue;
      group.remove(entry.ground);
      entry.ground.geometry.dispose();
      entry.walls?.geometry.dispose();
      entry.tufts?.dispose();
      meshes.delete(key);
    }
    for (const [key, chunk] of world.chunks) {
      if (meshes.has(key)) continue;
      const x = chunk.cx * CHUNK_SIZE, z = chunk.cz * CHUNK_SIZE;
      const edited = chunk.revision > 0;
      const cutTop = edited ? cutGrassGeometry(world, chunk, CHUNK_SIZE / SEGMENTS, fieldTint) : null;
      const ground = new Mesh(cutTop ?? flatGeometry(x, z), material);
      // The reference plane stays at y = 0 even if the first column was dug out.
      ground.position.set(x, 0, z);
      ground.updateMatrix();
      ground.matrixAutoUpdate = false;
      const faces = edited ? exposedGeometry(world, chunk) : null;
      const walls = faces ? new Mesh(faces, soilMaterial) : null;
      if (walls) ground.add(walls);
      const tufts = makeGrassBatch(world, chunk, 0);
      if (tufts) ground.add(tufts);
      group.add(ground);
      meshes.set(key, { chunk, revision: chunk.revision, ground, walls, tufts });
    }
  };
}

export function makeSky(scene) {
  scene.background = new Color(HORIZON);
  scene.fog = new Fog(HORIZON, 32, 77);
  const sky = new Mesh(new SphereGeometry(125, 32, 20), new ShaderMaterial({
    side: DoubleSide,
    depthWrite: false,
    uniforms: { horizon: { value: new Color(HORIZON) }, zenith: { value: new Color(0x76a8c0) } },
    vertexShader: `
      varying float elevation;
      void main() {
        elevation = normalize(position).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying float elevation;
      uniform vec3 horizon;
      uniform vec3 zenith;
      void main() {
        gl_FragColor = vec4(mix(horizon, zenith, smoothstep(0., .83, elevation)), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}
