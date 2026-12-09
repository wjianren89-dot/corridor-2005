import type { MapDefinition, Obstacle } from "./maps";
import type { PlayerInput, PlayerTransform, Role } from "./types";

export const PACIFY_RANGE = 2.5;
export const SWIPE_RANGE = 1.8;
export const SWIPE_COOLDOWN_MS = 4000;
export const STUN_MS = 2000;
export const STUNNED_SPEED_MULT = 0.25;
export const PACIFY_FILL_PER_CONTRIBUTOR = 0.4;
export const PACIFY_DECAY_RATE = 0.5;
export const COUNTDOWN_MS = 3000;
export const GRAVITY = 20;
export const JUMP_VELOCITY = 7;
export const PLAYER_RADIUS = 0.4;

export const SPEEDS: Record<Role, { walk: number; sprint: number; crouch: number }> = {
  hunter: { walk: 4.2, sprint: 6.5, crouch: 2.0 },
  creature: { walk: 5.0, sprint: 7.2, crouch: 2.2 },
};

export function resolveObstacles(x: number, z: number, radius: number, obstacles: Obstacle[]): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const ob of obstacles) {
    if (ob.type === "circle") {
      const dx = px - ob.x;
      const dz = pz - ob.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      const minDist = ob.radius + radius;
      if (dist < minDist) {
        const push = minDist - dist;
        px += (dx / dist) * push;
        pz += (dz / dist) * push;
      }
    } else {
      const closestX = Math.max(ob.minX, Math.min(px, ob.maxX));
      const closestZ = Math.max(ob.minZ, Math.min(pz, ob.maxZ));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const dist = Math.hypot(dx, dz);
      if (dist < radius) {
        if (dist < 0.0001) {
          const distLeft = px - ob.minX;
          const distRight = ob.maxX - px;
          const distTop = pz - ob.minZ;
          const distBottom = ob.maxZ - pz;
          const min = Math.min(distLeft, distRight, distTop, distBottom);
          if (min === distLeft) px = ob.minX - radius;
          else if (min === distRight) px = ob.maxX + radius;
          else if (min === distTop) pz = ob.minZ - radius;
          else pz = ob.maxZ + radius;
        } else {
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        }
      }
    }
  }
  return { x: px, z: pz };
}

export interface PhysicsState {
  transform: PlayerTransform;
  verticalVelocity: number;
}

/** Pure movement step shared by the authoritative server and the client's local prediction. Mutates `state` in place. */
export function stepPhysics(state: PhysicsState, input: PlayerInput, role: Role, stunned: boolean, map: MapDefinition, dt: number) {
  const speeds = SPEEDS[role];
  let speed = speeds.walk;
  let crouching = false;
  if (input.crouch) {
    speed = speeds.crouch;
    crouching = true;
  } else if (input.sprint) {
    speed = speeds.sprint;
  }
  if (stunned) speed *= STUNNED_SPEED_MULT;

  const moveX = Math.max(-1, Math.min(1, input.moveX));
  const moveZ = Math.max(-1, Math.min(1, input.moveZ));
  const len = Math.hypot(moveX, moveZ);
  let dx = 0;
  let dz = 0;
  let moving = false;
  if (len > 0.001) {
    const nx = moveX / Math.max(len, 1);
    const nz = moveZ / Math.max(len, 1);
    const yaw = input.yaw;
    const worldX = Math.sin(yaw) * nz + Math.cos(yaw) * nx;
    const worldZ = Math.cos(yaw) * nz - Math.sin(yaw) * nx;
    dx = worldX * speed * dt;
    dz = worldZ * speed * dt;
    moving = true;
  }

  let nx = state.transform.position.x + dx;
  let nz = state.transform.position.z + dz;
  const bound = map.halfSize - 0.5;
  nx = Math.max(-bound, Math.min(bound, nx));
  nz = Math.max(-bound, Math.min(bound, nz));
  const resolved = resolveObstacles(nx, nz, PLAYER_RADIUS, map.obstacles);

  state.transform.position.x = resolved.x;
  state.transform.position.z = resolved.z;

  let y = state.transform.position.y;
  if (input.jump && state.transform.grounded && !stunned) {
    state.verticalVelocity = JUMP_VELOCITY;
  }
  state.verticalVelocity -= GRAVITY * dt;
  y += state.verticalVelocity * dt;
  if (y <= 0) {
    y = 0;
    state.verticalVelocity = 0;
    state.transform.grounded = true;
  } else {
    state.transform.grounded = false;
  }
  state.transform.position.y = y;
  state.transform.yaw = input.yaw;
  state.transform.crouching = crouching;
  state.transform.moving = moving;
}

export function dist2D(a: { x: number; z: number }, b: { x: number; z: number }) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}
