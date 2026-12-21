// Anticheat: movement, combat, block and item checks. Written for Essentials (the idea came from the add-on
// "Bedrock Protect" by NexiumLabs, which is All Rights Reserved, so none of its code is used here).
//
// Modules (switches in /zc:modules Essentials):
//   ac_movement  (off by default) speed and fly / hover; a flagged player can be put back where they last stood
//   ac_combat    reach, clicks per second, many targets at once (kill aura), hitting what is behind you
//   ac_blocks    breaking blocks too fast (nuker) or too far away (cancelled), placing blocks too fast
//   ac_items     stacks above their maximum size and enchantments above their maximum level are fixed;
//                creative-only items (bedrock, barrier, command blocks, ...) are taken away from survival players
//
// Each failed check adds violation points (VL) to the player; points go down again over time. Staff (operators,
// zc_logs, zc:ac_alerts) get an alert, the flag is logged in the ANTICHEAT category of the log viewer, and a player
// whose points reach the kick level is kicked (kicking is off until a level is set). /zc:anticheat opens the settings.
// Never checked: creative and spectator players, players with the tag zc:ac_bypass, and operators (can be switched off).
import * as mc from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { showForm } from "./modules.js";
import { tagged } from "./style.js";
import { hasPermTag } from "./permbits.js";
import { audit } from "./registry.js";

const { world, system } = mc;

export const ANTICHEAT_MODULES = [
  { key: "ac_movement", name: "Anticheat: movement", label: "speed and fly / hover checks; a flagged player can be put back where they last stood", defaultOff: true },
  { key: "ac_combat", name: "Anticheat: combat", label: "clicks per second and kill aura (many targets at once); against players also reach and hits behind the player" },
  { key: "ac_blocks", name: "Anticheat: blocks", label: "nuker (breaking too fast, cancelled), breaking too far away (cancelled), placing too fast" },
  { key: "ac_items", name: "Anticheat: items", label: "oversized stacks and over-level enchantments are fixed; creative-only items are taken from survival players" },
];

const SETTINGS_KEY = "zclog:anticheat";
const DEFAULTS = {
  alerts: true,        // staff alerts in chat
  setback: true,       // movement flags put the player back on their last safe spot
  opsBypass: true,     // operators are never checked
  removeIllegal: true, // take creative-only items from survival players
  kickAt: 0,           // kick at this many points, 0 = never kick
  maxCps: 16,          // hits per second
  reach: 5,            // blocks from the eyes to the target's body
  maxBreaks: 25,       // blocks broken per second
  maxPlaces: 20,       // blocks placed per second
  maxSpeed: 12,        // blocks per second on the ground (sprint jumping is about 7)
};
let settings = { ...DEFAULTS };
function loadSettings() {
  try {
    const s = world.getDynamicProperty(SETTINGS_KEY);
    if (typeof s === "string") settings = { ...DEFAULTS, ...JSON.parse(s) };
  } catch { }
}
function saveSettings() {
  try { world.setDynamicProperty(SETTINGS_KEY, JSON.stringify(settings)); } catch { }
}

// Items no survival player can get. Light blocks have one id per level, so they are matched by prefix.
const ILLEGAL = new Set([
  "bedrock", "barrier", "command_block", "chain_command_block", "repeating_command_block", "command_block_minecart",
  "structure_block", "structure_void", "jigsaw", "allow", "deny", "border_block", "mob_spawner", "trial_spawner",
  "vault", "end_portal_frame", "reinforced_deepslate", "budding_amethyst", "invisible_bedrock", "moving_block",
  "unknown", "info_update", "info_update2", "debug_stick", "end_portal", "portal", "end_gateway",
].map((id) => "minecraft:" + id));
const isIllegal = (id) => ILLEGAL.has(id) || id.startsWith("minecraft:light_block");

// Blocks the player can stand in, climb or swim in without being "in the air".
const SUPPORT = /(water|lava|ladder|vine|scaffolding|web|powder_snow|bubble_column|honey_block|slime|cave_vines|kelp|seagrass)/;
const ICE = /ice$/;
const ARMOR = ["Head", "Chest", "Legs", "Feet", "Offhand"];

const fl = (l) => ({ x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z) });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const r1 = (n) => Math.round(n * 10) / 10;

// Operator check: the level must equal Operator (Custom players are not operators).
function isOperator(p) {
  try {
    const level = p.playerPermissionLevel;
    if (typeof level === "number") return level === (mc.PlayerPermissionLevel?.Operator ?? 2);
    if (typeof level === "string") return level === "Operator";
  } catch { }
  return false;
}
function gameMode(p) {
  try { return String(p.getGameMode()).toLowerCase(); } catch { return "survival"; }
}
function exempt(p) {
  try {
    if (!p?.isValid) return true;
    if (hasPermTag(p, "zc:ac_bypass")) return true;
    const gm = gameMode(p);
    if (gm === "creative" || gm === "spectator") return true;
    return settings.opsBypass && isOperator(p);
  } catch { return true; }
}
function effectLevel(p, id) {
  try { const e = p.getEffect(id); return e ? e.amplifier + 1 : 0; } catch { return 0; }
}
function isRiding(p) {
  try { return !!p.getComponent("minecraft:riding")?.entityRidingOn; } catch { return false; }
}
function typeAt(dim, loc) {
  try { return dim.getBlock(fl(loc))?.typeId ?? ""; } catch { return ""; }
}

/**
 * on(module): module switch. report(text, data): log line (ANTICHEAT category).
 * isStaff(player): may get alerts (operators and zc_logs).
 */
export function startAnticheat(on, report, isStaff) {
  system.run(loadSettings);

  // ---------------------------------------------------------------- violation points
  const vl = new Map();        // player id -> points
  const lastAlert = new Map(); // "id|check" -> ms
  function flag(p, check, detail, points = 1) {
    const v = (vl.get(p.id) ?? 0) + points;
    vl.set(p.id, v);
    const text = `${p.name} failed ${check} (${detail}), VL ${r1(v)}`;
    const now = Date.now();
    const key = `${p.id}|${check}`;
    if (now - (lastAlert.get(key) ?? 0) > 3000) {
      lastAlert.set(key, now);
      report(text, { player: p.name, check, location: fl(p.location), dimension: p.dimension.id });
      if (settings.alerts) {
        for (const s of world.getAllPlayers()) {
          try { if (s.id !== p.id && (isStaff(s) || hasPermTag(s, "zc:ac_alerts"))) s.sendMessage(tagged(`§cAnticheat: §f${text}`)); } catch { }
        }
      }
    }
    if (settings.kickAt > 0 && v >= settings.kickAt) {
      vl.delete(p.id);
      const name = p.name.replace(/"/g, '\\"');
      report(`${p.name} was kicked at VL ${r1(v)} (last check: ${check})`, { player: p.name, check: "kick" });
      system.run(() => {
        try { world.getDimension("minecraft:overworld").runCommand(`kick "${name}" Unfair advantage detected (${check}).`); } catch { }
      });
    }
  }
  // points go down by 1 every 10 seconds
  system.runInterval(() => {
    for (const [id, v] of vl) { if (v <= 1) vl.delete(id); else vl.set(id, v - 1); }
  }, 200);

  // ---------------------------------------------------------------- grace (no movement checks for a while)
  const grace = new Map(); // player id -> tick until which movement is not checked
  const giveGrace = (p, ticks) => {
    const until = system.currentTick + ticks;
    if ((grace.get(p.id) ?? 0) < until) grace.set(p.id, until);
  };
  const inGrace = (p) => system.currentTick < (grace.get(p.id) ?? 0);
  world.afterEvents.playerSpawn.subscribe(({ player }) => { state.delete(player.id); giveGrace(player, 100); });
  world.afterEvents.entityHurt.subscribe((e) => { if (e.hurtEntity?.typeId === "minecraft:player") giveGrace(e.hurtEntity, 40); });
  const MOVERS = { "minecraft:ender_pearl": 100, "minecraft:chorus_fruit": 100, "minecraft:wind_charge": 60, "minecraft:trident": 100, "minecraft:firework_rocket": 60 };
  const itemGrace = (e) => { const t = MOVERS[e.itemStack?.typeId]; if (t && e.source?.typeId === "minecraft:player") giveGrace(e.source, t); };
  world.afterEvents.itemUse.subscribe(itemGrace);
  world.afterEvents.itemReleaseUse.subscribe(itemGrace);
  // a wind charge bursting next to a player throws them around
  const windBurst = (e) => {
    try {
      if (!e.projectile?.typeId?.includes("wind_charge")) return;
      for (const p of e.dimension.getPlayers({ location: e.location, maxDistance: 7 })) giveGrace(p, 60);
    } catch { }
  };
  world.afterEvents.projectileHitBlock.subscribe(windBurst);
  world.afterEvents.projectileHitEntity.subscribe(windBurst);
  world.afterEvents.playerLeave.subscribe(({ playerId }) => { state.delete(playerId); grace.delete(playerId); vl.delete(playerId); hits.delete(playerId); breaks.delete(playerId); places.delete(playerId); });

  // ---------------------------------------------------------------- ac_movement
  const SAMPLE = 5; // ticks between samples
  const state = new Map(); // id -> { pos, dim, safe, air, hover, speed, lastSetback, slimeUntil }
  function setback(p, s) {
    if (!settings.setback || !s.safe) return;
    const now = Date.now();
    if (now - s.lastSetback < 2000) return;
    s.lastSetback = now;
    try { p.teleport(s.safe, { dimension: p.dimension }); giveGrace(p, 10); } catch { }
  }
  system.runInterval(() => {
    if (!on("ac_movement")) { state.clear(); return; }
    const tick = system.currentTick;
    for (const p of world.getAllPlayers()) {
      try {
        const loc = p.location;
        let s = state.get(p.id);
        if (!s || s.dim !== p.dimension.id) {
          state.set(p.id, { pos: loc, dim: p.dimension.id, safe: undefined, air: 0, hover: 0, speed: 0, lastSetback: 0, slimeUntil: 0 });
          continue;
        }
        const prev = s.pos;
        s.pos = loc;
        const dx = loc.x - prev.x, dz = loc.z - prev.z, dy = loc.y - prev.y;
        const horiz = Math.hypot(dx, dz);
        const feet = typeAt(p.dimension, loc);
        const below = typeAt(p.dimension, { x: loc.x, y: loc.y - 0.6, z: loc.z });
        const supported = p.isOnGround || p.isClimbing || p.isInWater || p.isSwimming || SUPPORT.test(feet) || SUPPORT.test(below);
        if (below.includes("slime")) s.slimeUntil = tick + 120;
        if (supported) { s.air = 0; s.hover = Math.max(0, s.hover - 1); }
        else s.air += SAMPLE;
        if (p.isOnGround && !SUPPORT.test(feet)) s.safe = { x: loc.x, y: loc.y, z: loc.z };

        // a jump of more than 15 blocks between samples is a teleport (command, pearl, portal): start over there
        if (horiz > 15 || Math.abs(dy) > 15) { s.safe = undefined; s.air = 0; continue; }
        if (exempt(p) || inGrace(p) || isRiding(p) || p.isGliding || p.isFlying || p.isSleeping) {
          if (p.isGliding || p.isFlying || isRiding(p)) giveGrace(p, 40); // momentum after landing / dismounting
          s.air = 0; s.hover = 0; s.speed = 0;
          continue;
        }

        // speed: horizontal blocks per second, more allowed with the Speed effect, on ice and in water
        const bps = horiz * (20 / SAMPLE);
        let limit = settings.maxSpeed * (1 + 0.2 * effectLevel(p, "speed"));
        if (ICE.test(below) || ICE.test(typeAt(p.dimension, { x: loc.x, y: loc.y - 1.2, z: loc.z }))) limit *= 2.5;
        if (p.isInWater || p.isSwimming) limit *= 1.6;
        if (bps > limit) {
          s.speed += 1;
          if (s.speed >= 3) { flag(p, "speed", `${r1(bps)} blocks/s, limit ${r1(limit)}`, 1); setback(p, s); s.speed = 1; }
        } else s.speed = Math.max(0, s.speed - 0.5);

        // fly / hover: more than 2 seconds in the air without falling
        const floaty = effectLevel(p, "levitation") || effectLevel(p, "slow_falling") || tick < s.slimeUntil;
        if (!floaty && s.air >= 40 && dy > -0.1) {
          s.hover += 1;
          if (s.hover >= 3) { flag(p, "fly", `${(s.air / 20).toFixed(1)}s in the air without falling`, 1.5); setback(p, s); s.hover = 0; s.air = 0; }
        }
        // rising too fast (a normal jump is about 1.3 blocks, Jump Boost adds more)
        if (!floaty && !supported && dy > 2.5 + 0.8 * effectLevel(p, "jump_boost")) flag(p, "fly", `rose ${r1(dy)} blocks in ${SAMPLE} ticks`, 1);
      } catch { }
    }
  }, SAMPLE);

  // ---------------------------------------------------------------- ac_combat
  const hits = new Map(); // attacker id -> [{ t, target }]
  world.afterEvents.entityHitEntity.subscribe((e) => {
    const p = e.damagingEntity;
    if (p?.typeId !== "minecraft:player" || !on("ac_combat") || exempt(p)) return;
    const target = e.hitEntity;
    if (!target?.isValid) return;
    try {
      const now = Date.now();
      const list = (hits.get(p.id) ?? []).filter((h) => now - h.t < 1000);
      list.push({ t: now, target: target.id });
      hits.set(p.id, list);

      // clicks per second (hits that land)
      if (list.length > settings.maxCps) flag(p, "autoclicker", `${list.length} hits in 1s, limit ${settings.maxCps}`, 1);
      // kill aura: more than 3 different targets in half a second
      const targets = new Set(list.filter((h) => now - h.t < 500).map((h) => h.target));
      if (targets.size > 3) flag(p, "killaura", `${targets.size} targets in 0.5s`, 2);

      // reach and aim are only checked on players (mobs have bodies of every size)
      if (target.typeId !== "minecraft:player") return;
      // reach: eyes to the nearest point of the target's body (about 0.6 wide, 1.8 high)
      const eye = p.getHeadLocation();
      const t = target.location;
      const cx = Math.max(Math.abs(eye.x - t.x) - 0.4, 0);
      const cz = Math.max(Math.abs(eye.z - t.z) - 0.4, 0);
      const cy = eye.y < t.y ? t.y - eye.y : Math.max(eye.y - (t.y + 1.9), 0);
      const reach = Math.hypot(cx, cy, cz);
      if (reach > settings.reach) flag(p, "reach", `${r1(reach)} blocks, limit ${settings.reach}`, reach > settings.reach + 1.5 ? 2 : 1);

      // hitting something behind you (aura) from more than 2 blocks away
      const v = p.getViewDirection();
      const to = { x: t.x - eye.x, y: t.y + 0.9 - eye.y, z: t.z - eye.z };
      const len = Math.hypot(to.x, to.y, to.z);
      if (len > 2 && (v.x * to.x + v.y * to.y + v.z * to.z) / len < -0.2) flag(p, "aim", "hit a target behind them", 1);
    } catch { }
  });

  // ---------------------------------------------------------------- ac_blocks
  const breaks = new Map(); // id -> [ms]
  const places = new Map();
  const rate = (map, id, now) => {
    const list = (map.get(id) ?? []).filter((t) => now - t < 1000);
    list.push(now);
    map.set(id, list);
    return list.length;
  };
  world.beforeEvents.playerBreakBlock.subscribe((e) => {
    const p = e.player;
    if (!on("ac_blocks") || exempt(p)) return;
    try {
      const n = rate(breaks, p.id, Date.now());
      if (n > settings.maxBreaks) {
        e.cancel = true;
        system.run(() => flag(p, "nuker", `${n} blocks broken in 1s, limit ${settings.maxBreaks}`, 0.5));
        return;
      }
      const eye = p.getHeadLocation();
      const b = e.block.location;
      const d = dist(eye, { x: b.x + 0.5, y: b.y + 0.5, z: b.z + 0.5 });
      if (d > 8) {
        e.cancel = true;
        system.run(() => flag(p, "block reach", `broke a block ${r1(d)} blocks away`, 1));
      }
    } catch { }
  });
  world.afterEvents.playerPlaceBlock.subscribe((e) => {
    const p = e.player;
    if (!on("ac_blocks") || exempt(p)) return;
    const n = rate(places, p.id, Date.now());
    if (n > settings.maxPlaces) flag(p, "fast place", `${n} blocks placed in 1s, limit ${settings.maxPlaces}`, 0.5);
  });

  // ---------------------------------------------------------------- ac_items
  // Returns a fixed copy of the item, null to remove it, or undefined when it is fine. why[] gets what was wrong.
  function fixItem(item, removeIllegal, why) {
    if (!item) return undefined;
    if (removeIllegal && isIllegal(item.typeId)) { why.push(`${item.amount}x ${item.typeId.replace("minecraft:", "")} (creative-only)`); return null; }
    let changed = false;
    if (item.amount > item.maxAmount) {
      why.push(`stack of ${item.amount} ${item.typeId.replace("minecraft:", "")} (max ${item.maxAmount})`);
      item.amount = item.maxAmount;
      changed = true;
    }
    try {
      const ench = item.getComponent("minecraft:enchantable");
      for (const en of ench?.getEnchantments() ?? []) {
        const max = en.type.maxLevel;
        if (en.level <= max) continue;
        why.push(`${en.type.id} level ${en.level} (max ${max})`);
        ench.removeEnchantment(en.type);
        ench.addEnchantment({ type: en.type, level: max });
        changed = true;
      }
    } catch { }
    return changed ? item : undefined;
  }
  system.runInterval(() => {
    if (!on("ac_items")) return;
    for (const p of world.getAllPlayers()) {
      if (exempt(p)) continue;
      const why = [];
      try {
        const inv = p.getComponent("minecraft:inventory")?.container;
        if (inv) for (let i = 0; i < inv.size; i++) {
          const fixed = fixItem(inv.getItem(i), settings.removeIllegal, why);
          if (fixed !== undefined) inv.setItem(i, fixed ?? undefined);
        }
        const eq = p.getComponent("minecraft:equippable");
        if (eq) for (const slot of ARMOR) {
          const fixed = fixItem(eq.getEquipment(slot), settings.removeIllegal, why);
          if (fixed !== undefined) eq.setEquipment(slot, fixed ?? undefined);
        }
      } catch { }
      if (why.length) flag(p, "illegal items", why.slice(0, 3).join(", ") + (why.length > 3 ? ` and ${why.length - 3} more` : ""), 2);
    }
  }, 40);

  // ---------------------------------------------------------------- /zc:anticheat
  async function openSettings(player) {
    const f = new ModalFormData().title("Anticheat settings")
      .toggle("Staff alerts in chat", { defaultValue: settings.alerts, tooltip: "operators, zc_logs and zc:ac_alerts players get a message for each flag" })
      .toggle("Put flagged players back (movement)", { defaultValue: settings.setback, tooltip: "speed and fly flags teleport the player to where they last stood on the ground" })
      .toggle("Operators are not checked", { defaultValue: settings.opsBypass, tooltip: "players with the tag zc:ac_bypass are never checked either" })
      .toggle("Take creative-only items", { defaultValue: settings.removeIllegal, tooltip: "bedrock, barrier, command blocks, spawners, ... are removed from survival players (ac_items)" })
      .slider("Kick at violation points (0 = never)", 0, 50, { defaultValue: settings.kickAt, valueStep: 1 })
      .slider("Max hits per second", 8, 30, { defaultValue: settings.maxCps, valueStep: 1 })
      .slider("Max reach (tenths of a block)", 35, 80, { defaultValue: Math.round(settings.reach * 10), valueStep: 1 })
      .slider("Max blocks broken per second", 10, 60, { defaultValue: settings.maxBreaks, valueStep: 1 })
      .slider("Max blocks placed per second", 8, 40, { defaultValue: settings.maxPlaces, valueStep: 1 })
      .slider("Max ground speed (blocks per second)", 8, 30, { defaultValue: settings.maxSpeed, valueStep: 1 })
      .submitButton("Save");
    const r = await showForm(player, f);
    if (!r || r.canceled || !r.formValues) return;
    const [alerts, setbackOn, opsBypass, removeIllegal, kickAt, maxCps, reach10, maxBreaks, maxPlaces, maxSpeed] = r.formValues;
    const old = settings;
    settings = { ...settings, alerts, setback: setbackOn, opsBypass, removeIllegal, kickAt, maxCps, reach: reach10 / 10, maxBreaks, maxPlaces, maxSpeed };
    saveSettings();
    const diff = Object.keys(settings).filter((k) => settings[k] !== old[k]).map((k) => `${k} ${old[k]} -> ${settings[k]}`);
    if (diff.length) audit(player, "changed anticheat settings", "", diff.join(", "));
    try { player.sendMessage(tagged(`Anticheat settings saved. Kick: ${kickAt > 0 ? `at ${kickAt} points` : "off"}.`)); } catch { }
  }
  const summary = () => {
    const top = world.getAllPlayers().map((p) => [p.name, vl.get(p.id) ?? 0]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    return `Anticheat settings: ${Object.entries(settings).map(([k, v]) => `${k}=${v}`).join(", ")}\n` +
      `Violation points: ${top.length ? top.map(([n, v]) => `${n} ${r1(v)}`).join(", ") : "nobody"}`;
  };
  system.beforeEvents.startup.subscribe((init) => {
    init.customCommandRegistry.registerCommand({
      name: "zc:anticheat",
      description: "Essentials anticheat: open the settings (console: show settings and violation points)",
      permissionLevel: mc.CommandPermissionLevel.GameDirectors,
      cheatsRequired: false,
    }, (origin) => {
      const src = origin.sourceEntity;
      if (src?.typeId === "minecraft:player") {
        system.run(() => { openSettings(src).catch(() => { }); });
        return { status: mc.CustomCommandStatus.Success, message: "Close the chat to open the anticheat settings." };
      }
      return { status: mc.CustomCommandStatus.Success, message: summary() };
    });
  });
}
