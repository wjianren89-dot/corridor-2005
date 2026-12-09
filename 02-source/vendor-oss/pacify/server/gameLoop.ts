import type { Room, ServerPlayer } from "./rooms";
import { updateBots } from "./bots";
import { MAPS } from "../shared/maps";
import {
  PLAYER_RADIUS,
  resolveObstacles,
  COUNTDOWN_MS,
  PACIFY_DECAY_RATE,
  PACIFY_FILL_PER_CONTRIBUTOR,
  PACIFY_RANGE,
  STUN_MS,
  SWIPE_COOLDOWN_MS,
  SWIPE_RANGE,
  dist2D,
  stepPhysics,
} from "../shared/movement";

export const TICK_RATE = 20;
export const TICK_MS = 1000 / TICK_RATE;

function pickSpawn(room: Room, index: number) {
  const map = MAPS[room.settings.mapId];
  const spawn = map.spawnPoints[index % map.spawnPoints.length];
  return { x: spawn.x, y: 0, z: spawn.z };
}

/** Picks a starting point for the creature that is far from every hunter spawn and not
 *  inside geometry. Every map used to hard-code the creature to the exact centre of the
 *  map, which meant hunters always knew where to walk and the creature began the round
 *  8-10m from a ring of them. Sampling keeps the opening unpredictable. */
function pickCreatureSpawn(map: (typeof MAPS)[keyof typeof MAPS]) {
  let best = { ...map.creatureSpawn };
  let bestDist = -Infinity;
  for (let i = 0; i < 80; i++) {
    const x = (Math.random() * 2 - 1) * (map.halfSize - 4);
    const z = (Math.random() * 2 - 1) * (map.halfSize - 4);
    // reject points inside an obstacle: collision resolution would shove them out
    const resolved = resolveObstacles(x, z, PLAYER_RADIUS, map.obstacles);
    if (Math.hypot(resolved.x - x, resolved.z - z) > 0.01) continue;
    const nearest = Math.min(...map.spawnPoints.map((sp) => dist2D({ x, z }, sp)));
    if (nearest > bestDist) {
      bestDist = nearest;
      best = { x, y: 0, z };
    }
  }
  return best;
}

export function assignRolesAndSpawns(room: Room) {
  const players = [...room.players.values()].filter((p) => p.connected);
  if (players.length === 0) return;
  let candidates = players.filter((p) => !p.hasBeenCreature);
  if (candidates.length === 0) {
    players.forEach((p) => (p.hasBeenCreature = false));
    candidates = players;
  }
  const creature = candidates[Math.floor(Math.random() * candidates.length)];
  const map = MAPS[room.settings.mapId];
  const creatureSpawn = pickCreatureSpawn(map);

  let hunterIdx = 0;
  for (const p of players) {
    p.stunnedUntil = 0;
    p.abilityCooldownUntil = 0;
    p.verticalVelocity = 0;
    if (p.id === creature.id) {
      p.role = "creature";
      p.hasBeenCreature = true;
      p.transform.position = { ...creatureSpawn };
    } else {
      p.role = "hunter";
      p.transform.position = pickSpawn(room, hunterIdx);
      hunterIdx++;
    }
    p.transform.yaw = 0;
    p.transform.grounded = true;
    p.transform.crouching = false;
    p.transform.moving = false;
  }
}

export function startRound(room: Room) {
  assignRolesAndSpawns(room);
  room.pacify = { active: false, hunterId: null, progress: 0 };
  room.roundWinner = null;
  room.phase = "countdown";
  room.countdownEndsAt = Date.now() + COUNTDOWN_MS;
}

function endRound(room: Room, winner: "hunter" | "creature") {
  room.roundWinner = winner;
  room.phase = "roundEnd";
  const creature = [...room.players.values()].find((p) => p.role === "creature");
  const hunters = [...room.players.values()].filter((p) => p.role === "hunter" && p.connected);
  if (winner === "hunter") {
    const pacifier = room.pacify.hunterId ? room.players.get(room.pacify.hunterId) : undefined;
    for (const h of hunters) {
      h.score += pacifier && h.id === pacifier.id ? 100 : 25;
    }
  } else if (creature) {
    creature.score += 150;
  }
  room.pacify = { active: false, hunterId: null, progress: 0 };
}

function stepPlayerPhysics(player: ServerPlayer, room: Room, dt: number) {
  const map = MAPS[room.settings.mapId];
  const stunned = player.stunnedUntil > Date.now();
  stepPhysics(player, player.latestInput, player.role, stunned, map, dt);
}

export function tickRoom(room: Room) {
  const dt = TICK_MS / 1000;
  const now = Date.now();

  if (room.phase === "countdown") {
    if (now >= room.countdownEndsAt) {
      room.phase = "playing";
      room.roundEndsAt = now + room.settings.roundSeconds * 1000;
    }
    return;
  }

  if (room.phase !== "playing") return;

  // Bots decide their input first, then every player — human and bot — is stepped
  // through the same physics below.
  updateBots(room, now);

  for (const player of room.players.values()) {
    if (!player.connected) continue;
    stepPlayerPhysics(player, room, dt);
  }

  const creature = [...room.players.values()].find((p) => p.role === "creature" && p.connected);
  if (!creature) {
    endRound(room, "hunter");
    return;
  }

  const hunters = [...room.players.values()].filter((p) => p.role === "hunter" && p.connected);

  const inRange = hunters.filter(
    (h) => h.latestInput.pacify && h.stunnedUntil <= now && dist2D(h.transform.position, creature.transform.position) <= PACIFY_RANGE,
  );
  if (inRange.length > 0) {
    const contributors = Math.min(inRange.length, 2);
    room.pacify.progress = Math.min(1, room.pacify.progress + PACIFY_FILL_PER_CONTRIBUTOR * contributors * dt);
    room.pacify.active = true;
    inRange.sort((a, b) => dist2D(a.transform.position, creature.transform.position) - dist2D(b.transform.position, creature.transform.position));
    room.pacify.hunterId = inRange[0].id;
  } else {
    room.pacify.progress = Math.max(0, room.pacify.progress - PACIFY_DECAY_RATE * dt);
    if (room.pacify.progress === 0) {
      room.pacify.active = false;
      room.pacify.hunterId = null;
    }
  }

  if (room.pacify.progress >= 1) {
    endRound(room, "hunter");
    return;
  }

  if (creature.latestInput.pacify && creature.stunnedUntil <= now && creature.abilityCooldownUntil <= now) {
    const targets = hunters
      .filter((h) => dist2D(h.transform.position, creature.transform.position) <= SWIPE_RANGE)
      .sort((a, b) => dist2D(a.transform.position, creature.transform.position) - dist2D(b.transform.position, creature.transform.position));
    if (targets.length > 0) {
      targets[0].stunnedUntil = now + STUN_MS;
      creature.abilityCooldownUntil = now + SWIPE_COOLDOWN_MS;
    }
  }

  if (now >= room.roundEndsAt) {
    endRound(room, "creature");
  }
}
