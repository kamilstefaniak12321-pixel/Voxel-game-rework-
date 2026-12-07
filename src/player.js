import { BLOCK } from './world.js';

export const EYE_HEIGHT = 1.62;
export const WALK_SPEED = 4.3;
export const STEP = 1 / 60;

export function spawnPlayer(world) {
  const x = 0.5;
  const z = 0.5;
  return { x, y: world.surfaceAt(x, z), z, yaw: -0.5, pitch: -0.19, vy: 0, grounded: true };
}

export function look(player, dx, dy) {
  player.yaw = (player.yaw - dx) % (2 * Math.PI);
  player.pitch = Math.max(-1.51, Math.min(1.51, player.pitch - dy));
}

// Player position is the centre of the feet, in block coordinates.
const BODY = { x: [-0.3, 0.3], y: [0, 1.8], z: [-0.3, 0.3] };
const CROSS_AXES = { x: ['y', 'z'], z: ['x', 'y'], y: ['x', 'z'] };
const EPSILON = 1e-9;

// Return the player's coordinate at first contact, or null if the whole sweep is clear.
function contactAt(world, player, axis, distance) {
  const pos = player[axis];
  if (!distance) return null;
  const forward = distance > 0;
  const extent = BODY[axis][forward ? 1 : 0];
  const face = pos + extent;
  const first = forward ? Math.ceil(face - EPSILON) : Math.floor(face + EPSILON) - 1;
  const last = forward ? Math.floor(face + distance + EPSILON) : Math.ceil(face + distance - EPSILON) - 1;
  const step = forward ? 1 : -1;
  if ((last - first) * step < 0) return null;

  // Test crossed voxel planes in order. Other two extents use an open contact
  // boundary so standing on a floor still allows sliding sideways along it.
  const [a, b] = CROSS_AXES[axis];
  const aMin = Math.floor(player[a] + BODY[a][0] + EPSILON);
  const aMax = Math.ceil(player[a] + BODY[a][1] - EPSILON) - 1;
  const bMin = Math.floor(player[b] + BODY[b][0] + EPSILON);
  const bMax = Math.ceil(player[b] + BODY[b][1] - EPSILON) - 1;
  const cell = { x: 0, y: 0, z: 0 };
  for (let layer = first; (last - layer) * step >= 0; layer += step) {
    cell[axis] = layer;
    for (let i = aMin; i <= aMax; i++) {
      cell[a] = i;
      for (let j = bMin; j <= bMax; j++) {
        cell[b] = j;
        if (world.blockAt(cell.x, cell.y, cell.z) !== BLOCK.AIR) {
          return (forward ? layer : layer + 1) - extent;
        }
      }
    }
  }
  return null;
}

export function movePlayer(world, player, strafe, forward, jump, dt) {
  const distance = WALK_SPEED * dt / Math.max(1, Math.hypot(strafe, forward));
  const sin = Math.sin(player.yaw);
  const cos = Math.cos(player.yaw);
  const dx = (strafe * cos - forward * sin) * distance;
  const dz = -(strafe * sin + forward * cos) * distance;
  player.x = contactAt(world, player, 'x', dx) ?? player.x + dx;
  player.z = contactAt(world, player, 'z', dz) ?? player.z + dz;
  if (jump && player.grounded && contactAt(world, player, 'y', -1e-6) !== null) player.vy = 7.3;
  player.vy -= 22 * dt;
  const dy = player.vy * dt;
  const contactY = contactAt(world, player, 'y', dy);
  player.y = contactY ?? player.y + dy;
  player.grounded = contactY !== null && player.vy < 0;
  if (contactY !== null) player.vy = 0;
}
