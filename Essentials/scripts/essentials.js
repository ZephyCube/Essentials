// Essentials extras: double doors and the join welcome message. Each is a module in /zc:essentials.
//   doors:   opening or closing one half of a double door also opens or closes the other half
//            (wooden doors only; iron doors stay redstone-only). Sneak while clicking to move one half alone.
//   welcome: a player who joins gets "[!] Welcome to <server> server, enjoy your stay!" in chat.
//            /zc:welcome shows the server name, /zc:welcome "<server name>" changes it (operators).
import * as mc from "@minecraft/server";

const { world, system } = mc;

export const ESSENTIALS_MODULES = [
  { key: "doors", name: "Double doors", label: "opening one half of a double door opens the other half too (sneak to open one half)" },
  { key: "welcome", name: "Welcome message", label: "players who join get a welcome message in chat (/zc:welcome sets the server name)" },
];

const SERVER_NAME_KEY = "zclog:server_name";
const DEFAULT_SERVER_NAME = "WhitemaneSMP";

function serverName() {
  try {
    const v = world.getDynamicProperty(SERVER_NAME_KEY);
    if (typeof v === "string" && v.trim()) return v.trim();
  } catch {}
  return DEFAULT_SERVER_NAME;
}

export function welcomeText(name = serverName()) {
  return `§7[§e!§7] §fWelcome to §e${name}§f server, enjoy your stay!`;
}

/* ---------- double doors ---------- */

function isDoor(typeId) {
  return typeof typeId === "string" && typeId !== "minecraft:iron_door" &&
    (typeId === "minecraft:wooden_door" || typeId.endsWith("_door"));
}

function state(perm, name) {
  try { return perm.getState(name); } catch { return undefined; }
}

// The door's facing, as one comparable value: "minecraft:cardinal_direction" on current versions, "direction" before.
function facing(perm) {
  const c = state(perm, "minecraft:cardinal_direction");
  if (c !== undefined) return { value: c, axis: c === "north" || c === "south" ? "x" : "z" };
  const d = state(perm, "direction");
  if (d !== undefined) return { value: d, axis: undefined };
  return undefined;
}

// The lower half of a door block (the half that holds the door's open state).
function lowerHalf(block) {
  try {
    if (state(block.permutation, "upper_block_bit") === true) {
      const below = block.below();
      return below && isDoor(below.typeId) ? below : undefined;
    }
    return block;
  } catch { return undefined; }
}

function setOpen(block, open) {
  try {
    const perm = block.permutation;
    if (state(perm, "open_bit") === undefined || state(perm, "open_bit") === open) return;
    block.setPermutation(perm.withState("open_bit", open));
  } catch {}
}

function syncDoubleDoor(clicked) {
  const door = lowerHalf(clicked);
  if (!door) return;
  const perm = door.permutation;
  const open = state(perm, "open_bit");
  const face = facing(perm);
  const hinge = state(perm, "door_hinge_bit");
  if (typeof open !== "boolean" || !face || hinge === undefined) return;

  const { x, y, z } = door.location;
  const offsets = face.axis === "x" ? [[1, 0], [-1, 0]] : face.axis === "z" ? [[0, 1], [0, -1]] : [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of offsets) {
    let other;
    try { other = door.dimension.getBlock({ x: x + dx, y, z: z + dz }); } catch { continue; }
    if (!other || !isDoor(other.typeId)) continue;
    const op = other.permutation;
    if (state(op, "upper_block_bit") === true) continue;
    const of = facing(op);
    // the other half of a double door faces the same way with its hinge on the other side
    if (!of || of.value !== face.value || state(op, "door_hinge_bit") === hinge) continue;
    if (state(op, "open_bit") === open) return; // already matching: nothing to do
    setOpen(other, open);
    try {
      const top = other.above();
      if (top && isDoor(top.typeId) && state(top.permutation, "upper_block_bit") === true) setOpen(top, open);
    } catch {}
    try { other.dimension.playSound(open ? "random.door_open" : "random.door_close", other.center()); } catch {}
    return;
  }
}

/* ---------- start ---------- */

export function startEssentials(modOn) {
  world.afterEvents.playerInteractWithBlock.subscribe((e) => {
    try {
      if (!modOn("doors") || !isDoor(e.block?.typeId)) return;
      if (e.player?.isSneaking) return;
      syncDoubleDoor(e.block);
    } catch {}
  });

  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn || !modOn("welcome")) return;
    // a short wait so the message shows once the world has loaded on the player's screen
    system.runTimeout(() => {
      try { if (player.isValid) player.sendMessage(welcomeText()); } catch {}
    }, 40);
  });

  system.beforeEvents.startup.subscribe((init) => {
    init.customCommandRegistry.registerCommand(
      {
        name: "zc:welcome",
        description: "Essentials: show or change the server name in the join welcome message",
        permissionLevel: mc.CommandPermissionLevel.GameDirectors,
        cheatsRequired: false,
        optionalParameters: [{ name: "server_name", type: mc.CustomCommandParamType.String }],
      },
      (origin, name) => {
        const v = typeof name === "string" ? name.trim() : "";
        if (!v) return { status: mc.CustomCommandStatus.Success, message: `Welcome message: ${welcomeText()}§r\nChange the server name with /zc:welcome "<server name>"` };
        if (v.length > 48) return { status: mc.CustomCommandStatus.Failure, message: "The server name can be at most 48 characters." };
        system.run(() => { try { world.setDynamicProperty(SERVER_NAME_KEY, v); } catch {} });
        return { status: mc.CustomCommandStatus.Success, message: `Welcome message is now: ${welcomeText(v)}` };
      }
    );
  });
}
