// Sit: a player who right-clicks stairs, a bottom slab or a carpet with an empty hand sits down on it.
// Sneak to stand up, back where you sat down from (so a seat seen through a fence or a gap is not a way in).
// You have to be next to the block. Written for Essentials; the module is "sit" in /zc:modules Essentials.
// How it works: an invisible seat entity (zc:seat, no model, not saved with the world) is spawned on the block and the
// player is put on it. Every half second each seat is checked, and removed once nobody sits on it, the block under it
// is gone or changed, the block above it is no longer free, or the module is turned off.
import * as mc from "@minecraft/server";

const { world, system } = mc;

export const SIT_MODULES = [
  { key: "sit", name: "Sit", label: "right-click stairs, a bottom slab or a carpet with an empty hand to sit on it; sneak to stand up" },
];

const SEAT = "zc:seat";
const BLOCK_KEY = "zc:seat_block"; // the seat's block, saved on the seat entity: "x,y,z,typeId"
const FROM_KEY = "zc:sit_from";    // on the player while seated: { d, at, seat } so standing up (or rejoining) returns them
const SIT_RANGE = 2.5;             // blocks (x/z) from the player to the middle of the block; 1.5 up or down
const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

function state(perm, name) {
  try { return perm.getState(name); } catch { return undefined; }
}

// Facing of stairs, as the yaw a seated player looks toward (away from the high step).
// weirdo_direction is the side the stairs climb toward: 0 east, 1 west, 2 south, 3 north.
const STAIRS_YAW = { 0: 90, 1: -90, 2: 180, 3: 0 };
const CARDINAL_YAW = { east: 90, west: -90, south: 180, north: 0 };
// The side a stairs block climbs toward, as an x/z step, to move the seat a little toward the low step.
const STAIRS_STEP = { 0: [1, 0], 1: [-1, 0], 2: [0, 1], 3: [0, -1] };
const CARDINAL_STEP = { east: [1, 0], west: [-1, 0], south: [0, 1], north: [0, -1] };

// What the block offers as a seat: { height, yaw?, shift? } or undefined.
// height: where the seat goes above the block's bottom. yaw: the way a stairs seat faces (others keep the player's).
function seatOf(block) {
  const id = block?.typeId;
  if (typeof id !== "string") return undefined;
  const perm = block.permutation;
  if (id.endsWith("_stairs")) {
    if (state(perm, "upside_down_bit") === true) return undefined;
    const w = state(perm, "weirdo_direction");
    const c = state(perm, "minecraft:cardinal_direction");
    const yaw = w !== undefined ? STAIRS_YAW[w] : CARDINAL_YAW[c];
    const step = w !== undefined ? STAIRS_STEP[w] : CARDINAL_STEP[c];
    if (yaw === undefined || !step) return undefined;
    return { height: 0.3, yaw, shift: [-step[0] * 0.1, -step[1] * 0.1] };
  }
  if (id.endsWith("_slab")) {
    if (id.includes("double_slab")) return undefined;
    const half = state(perm, "minecraft:vertical_half") ?? (state(perm, "top_slot_bit") === true ? "top" : "bottom");
    return half === "bottom" ? { height: 0 } : undefined;
  }
  if (id.endsWith("carpet")) return { height: 0 };
  return undefined;
}

function freeAbove(block) {
  try {
    const up = block.above();
    return !!up && (up.isAir || up.typeId.startsWith("minecraft:light_block"));
  } catch { return false; }
}

function seatsNear(dimension, location) {
  try { return dimension.getEntities({ type: SEAT, location, maxDistance: 0.75 }); } catch { return []; }
}

function isRiding(player) {
  try { return !!player.getComponent("minecraft:riding")?.entityRidingOn; } catch { return false; }
}

function trySit(player, block) {
  if (!player?.isValid || !block?.isValid) return;
  if (player.isSneaking || isRiding(player)) return;
  const seat = seatOf(block);
  if (!seat || !freeAbove(block)) return;
  const { x, y, z } = block.location;
  const from = { ...player.location };
  if (Math.hypot(from.x - (x + 0.5), from.z - (z + 0.5)) > SIT_RANGE || Math.abs(from.y - y) > 1.5) return;
  const loc = { x: x + 0.5 + (seat.shift?.[0] ?? 0), y: y + seat.height, z: z + 0.5 + (seat.shift?.[1] ?? 0) };
  if (seatsNear(block.dimension, { x: x + 0.5, y: y + 0.5, z: z + 0.5 }).length) return; // someone already sits here
  const yaw = seat.yaw ?? player.getRotation().y;
  let entity;
  try {
    entity = block.dimension.spawnEntity(SEAT, loc, { initialRotation: yaw });
    entity.setDynamicProperty(BLOCK_KEY, `${x},${y},${z},${block.typeId}`);
    if (!entity.getComponent("minecraft:rideable")?.addRider(player)) throw new Error("could not seat the player");
    player.setDynamicProperty(FROM_KEY, JSON.stringify({ d: block.dimension.id, at: from, seat: loc }));
    // on stairs, turn the player to face away from the high step
    if (seat.yaw !== undefined) {
      try { player.setRotation({ x: player.getRotation().x, y: yaw }); } catch {}
    }
  } catch {
    try { entity?.remove(); } catch {}
  }
}

// True while the seat still has its rider and its block is unchanged and free above.
function seatOk(entity) {
  try {
    if (!(entity.getComponent("minecraft:rideable")?.getRiders() ?? []).length) return false;
    const [x, y, z, typeId] = String(entity.getDynamicProperty(BLOCK_KEY) ?? "").split(",");
    const block = entity.dimension.getBlock({ x: Number(x), y: Number(y), z: Number(z) });
    if (!block || block.typeId !== typeId) return false;
    return !!seatOf(block) && freeAbove(block);
  } catch { return false; }
}

function cleanSeats(all) {
  for (const id of DIMENSIONS) {
    let seats = [];
    try { seats = world.getDimension(id).getEntities({ type: SEAT }); } catch {}
    for (const s of seats) {
      if (all || !seatOk(s)) {
        try { s.getComponent("minecraft:rideable")?.ejectRiders(); } catch {}
        try { s.remove(); } catch {}
      }
    }
  }
}

// Players who stood up (or rejoined where their seat was) go back to where they sat down from. Someone who left the seat
// some other way (a teleport, death) is farther off and stays where they are.
function returnStanding() {
  for (const p of world.getAllPlayers()) {
    try {
      const raw = p.getDynamicProperty(FROM_KEY);
      if (typeof raw !== "string" || isRiding(p)) continue;
      p.setDynamicProperty(FROM_KEY, undefined);
      const { d, at, seat } = JSON.parse(raw);
      const l = p.location;
      if (p.dimension.id !== d || Math.hypot(l.x - seat.x, l.y - seat.y, l.z - seat.z) > 4) continue;
      p.teleport(at, { dimension: p.dimension });
    } catch {}
  }
}

export function startSit(modOn) {
  system.runInterval(returnStanding, 4);
  world.afterEvents.entityDie.subscribe((e) => { try { e.deadEntity.setDynamicProperty(FROM_KEY, undefined); } catch {} }, { entityTypes: ["minecraft:player"] });
  world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
    if (!e.isFirstEvent || e.itemStack || !modOn("sit")) return;
    const { player, block } = e;
    if (!seatOf(block)) return;
    system.run(() => trySit(player, block));
  });

  system.runInterval(() => cleanSeats(!modOn("sit")), 10);
}
