// Timed PvP protection: staff give a player protection for a set time (minutes, hours or days). While it lasts, other
// players cannot hurt or kill them, and they cannot hurt other players either (so it cannot be used to attack safely).
// The module is "timed_protection" in /zc:modules Essentials (category Staff tools).
//   /zc:protect                      your own protection; staff also get the list of everyone protected
//   /zc:protect <player>             how long <player> is still protected
//   /zc:protect <player> <time>      protect <player> for <time>: 30m, 2h, 1h30m, 1d, 45s (a plain number = minutes)
//   /zc:protect <player> off         end it now
// Who may give it: operators, the staff tags admin / moderator / mod, or the tag zc:protect (set in /zc:perms).
// The end time is real time, saved in the world (zclog:protected), so it survives a relog and a restart and keeps
// running while the player is offline. While protected the player carries the tag zc:protected (other packs can read it).
// Blocked: melee, arrows/tridents/other projectiles shot by a player, and pets (wolves etc.) tamed by a player.
// Not blocked: damage with no attacker behind it (lava, TNT, fall damage the other player caused, ...).
import * as mc from "@minecraft/server";
import { tagged } from "./style.js";
import { hasPermTag } from "./permbits.js";
import { audit } from "./registry.js";

const { world, system } = mc;

export const PROTECT_MODULES = [
  { key: "timed_protection", name: "Timed PvP protection", label: "staff protect a player from other players for a set time with /zc:protect <player> 30m|2h|off (tag zc:protect or admin/moderator/mod)" },
];

const KEY = "zclog:protected";
const TAG = "zc:protected";
const MAX_MS = 30 * 24 * 3600 * 1000; // 30 days

// id -> { n: name, u: end time (ms since epoch) }
let prot = {};
function load() {
  try { const raw = world.getDynamicProperty(KEY); prot = raw ? JSON.parse(raw) : {}; } catch { prot = {}; }
  if (!prot || typeof prot !== "object") prot = {};
}
function save() {
  try { world.setDynamicProperty(KEY, Object.keys(prot).length ? JSON.stringify(prot) : undefined); } catch { }
}
const leftMs = (id) => { const e = prot[id]; return e ? e.u - Date.now() : 0; };
export const isProtected = (p) => { try { return leftMs(p.id) > 0; } catch { return false; } };

function isOperator(p) {
  try { const l = p.playerPermissionLevel; return l === (mc.PlayerPermissionLevel?.Operator ?? 2) || l === "Operator"; } catch { return false; }
}
function mayProtect(p) {
  try { return (["admin", "moderator", "mod"].some((t) => p.hasTag(t)) || hasPermTag(p, "zc:protect")) || isOperator(p); } catch { return false; }
}

// "30m", "2h", "1h30m", "1d12h", "45s", "90" (minutes). Returns ms, or undefined when it cannot be read.
export function parseDuration(text) {
  const s = String(text ?? "").trim().toLowerCase().replace(/\s+/g, "");
  if (!s) return undefined;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 60000);
  const unit = { s: 1000, sec: 1000, m: 60000, min: 60000, h: 3600000, hr: 3600000, d: 86400000, day: 86400000 };
  let ms = 0, rest = s;
  const re = /^(\d+(?:\.\d+)?)(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h|days?|d)/;
  while (rest) {
    const m = re.exec(rest);
    if (!m) return undefined;
    const u = m[2];
    const k = u.startsWith("s") ? "s" : u.startsWith("m") ? "m" : u.startsWith("h") ? "h" : "d";
    ms += parseFloat(m[1]) * unit[k];
    rest = rest.slice(m[0].length);
  }
  return Math.round(ms);
}
export function fmtLeft(ms) {
  let s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400); s %= 86400;
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const parts = [];
  if (d) parts.push(`${d}d`);
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s && !d && !h) parts.push(`${s}s`);
  return parts.join(" ") || "0s";
}

function say(p, text) { try { p.sendMessage(tagged(text)); } catch { } }
function syncTag(p) {
  try {
    const on = isProtected(p);
    if (on && !p.hasTag(TAG)) p.addTag(TAG);
    else if (!on && p.hasTag(TAG)) p.removeTag(TAG);
  } catch { }
}

export function setProtection(target, ms, by) {
  if (ms > 0) {
    prot[target.id] = { n: target.name, u: Date.now() + ms };
    save();
    syncTag(target);
    say(target, `§aYou are protected from other players for §f${fmtLeft(ms)}§a. You cannot hurt other players while it lasts.`);
    audit(by ?? target, "gave PvP protection", target.name, fmtLeft(ms));
  } else {
    if (!prot[target.id]) return false;
    delete prot[target.id];
    save();
    syncTag(target);
    say(target, "§eYour PvP protection was removed.");
    audit(by ?? target, "removed PvP protection", target.name);
  }
  return true;
}

// the player behind a hit: the attacker itself, the shooter of a projectile, or the owner of a tamed pet
function attackerPlayer(src) {
  const e = src?.damagingEntity;
  if (!e) return undefined;
  try {
    if (e.typeId === "minecraft:player") return e;
    const t = e.getComponent("minecraft:tameable");
    const owner = t?.isTamed ? t.tamedToPlayer : undefined;
    if (owner?.typeId === "minecraft:player") return owner;
  } catch { }
  return undefined;
}

export function startProtect(modOn) {
  system.run(load);

  const warned = new Map(); // "attacker|key" -> tick, so a held attack does not spam chat
  const warn = (p, key, text) => {
    const k = `${p.id}|${key}`, t = system.currentTick;
    if ((warned.get(k) ?? -9999) > t - 40) return;
    warned.set(k, t);
    say(p, text);
  };

  world.beforeEvents.entityHurt.subscribe((ev) => {
    try {
      if (!modOn("timed_protection")) return;
      const v = ev.hurtEntity;
      if (v?.typeId !== "minecraft:player") return;
      const a = attackerPlayer(ev.damageSource);
      if (!a || a.id === v.id) return;
      if (leftMs(v.id) > 0) {
        ev.cancel = true;
        system.run(() => warn(a, "v", `§c${v.name} is protected from PvP for another ${fmtLeft(leftMs(v.id))}.`));
      } else if (leftMs(a.id) > 0) {
        ev.cancel = true;
        system.run(() => warn(a, "a", `§cYou are PvP protected (${fmtLeft(leftMs(a.id))} left) and cannot hurt other players.`));
      }
    } catch { }
  }, { entityFilter: { type: "minecraft:player" } });

  // expiry: tell the player, drop the tag, forget the entry (offline entries are dropped once their time is up)
  system.runInterval(() => {
    const now = Date.now();
    let changed = false;
    const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
    for (const [id, e] of Object.entries(prot)) {
      if (e.u > now) continue;
      delete prot[id];
      changed = true;
      const p = online.get(id);
      if (p) say(p, "§eYour PvP protection has ended. Other players can hurt you again.");
    }
    if (changed) save();
    for (const p of online.values()) syncTag(p);
  }, 20);

  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (!initialSpawn) return;
    system.run(() => {
      syncTag(player);
      const ms = leftMs(player.id);
      if (ms > 0) {
        if (prot[player.id].n !== player.name) { prot[player.id].n = player.name; save(); }
        if (modOn("timed_protection")) say(player, `§aYou are still protected from other players for §f${fmtLeft(ms)}§a.`);
      }
    });
  });

  system.beforeEvents.startup.subscribe((init) => {
    init.customCommandRegistry.registerCommand({
      name: "zc:protect",
      description: "Essentials: protect a player from PvP for a time (30m, 2h, 1d), check it, or end it with off",
      permissionLevel: mc.CommandPermissionLevel.Any,
      cheatsRequired: false,
      optionalParameters: [
        { name: "player", type: mc.CustomCommandParamType.PlayerSelector },
        { name: "time", type: mc.CustomCommandParamType.String },
      ],
    }, (origin, targets, time) => {
      const ok = (message) => ({ status: mc.CustomCommandStatus.Success, message });
      const fail = (message) => ({ status: mc.CustomCommandStatus.Failure, message });
      if (!modOn("timed_protection")) return fail("Timed PvP protection is turned off. Turn it on with /zc:modules Essentials timed_protection on");
      const src = origin.sourceEntity;
      const fromPlayer = src?.typeId === "minecraft:player";
      const staff = !fromPlayer || mayProtect(src);
      const list = (targets ?? []).filter((t) => t?.typeId === "minecraft:player");

      // no player: own state, plus everyone protected for staff
      if (!targets?.length) {
        const lines = [];
        if (fromPlayer) lines.push(isProtected(src) ? `You are PvP protected for ${fmtLeft(leftMs(src.id))}.` : "You are not PvP protected.");
        if (staff) {
          const all = Object.values(prot).filter((e) => e.u > Date.now()).sort((x, y) => x.u - y.u);
          lines.push(all.length ? `Protected: ${all.map((e) => `${e.n} (${fmtLeft(e.u - Date.now())})`).join(", ")}` : "Nobody is PvP protected.");
          lines.push("Usage: /zc:protect <player> <30m|2h|1d|off>");
        }
        return ok(lines.join("\n"));
      }
      if (!list.length) return fail("No player found.");

      // player, no time: check
      if (time === undefined || String(time).trim() === "") {
        if (!staff && !(list.length === 1 && list[0].id === src.id)) return fail("Only staff can check other players' protection.");
        return ok(list.map((t) => (isProtected(t) ? `${t.name}: protected for ${fmtLeft(leftMs(t.id))}` : `${t.name}: not protected`)).join("\n"));
      }

      if (!staff) return fail("Only staff can give or remove PvP protection.");
      const by = src ?? origin.initiator;
      const word = String(time).trim().toLowerCase();
      if (["off", "remove", "end", "stop", "0"].includes(word)) {
        const names = list.map((t) => t.name);
        system.run(() => { for (const t of list) setProtection(t, 0, by); });
        return ok(`PvP protection removed: ${names.join(", ")}`);
      }
      const ms = parseDuration(word);
      if (!ms || ms < 1000) return fail(`Cannot read the time "${time}". Use e.g. 30m, 2h, 1h30m, 1d or off.`);
      if (ms > MAX_MS) return fail("The longest protection is 30 days.");
      const names = list.map((t) => t.name);
      system.run(() => { for (const t of list) setProtection(t, ms, by); });
      return ok(`${names.join(", ")} protected from PvP for ${fmtLeft(ms)}.`);
    });
  });
}
