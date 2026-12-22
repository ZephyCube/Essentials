// Item limiter: caps how many of an item may exist on the server, for example only 3 maces or 1 dragon egg.
// Written for Essentials (the idea came from the add-on "Item Limiter" by Cennac, whose terms do not allow
// redistributing modified versions, so none of its code is used here). The module is "item_limiter".
//
// How it works:
// - Each limited item has a maximum and a count of how many are "out there". An item becomes counted the first time a
//   survival or adventure player has it: in their inventory, armor or off hand. Counted items carry a mark, so they are
//   never counted twice: a non-stackable item (sword, mace, elytra, ...) gets a hidden item property; a stackable item
//   gets a lore line "Limited item". Creative and spectator players, and players with the tag zc:itemlimit_bypass, are
//   not checked, so staff can hold items without using up the limit (the item is counted once a survival player gets it).
// - When the limit is reached, picking up another one is blocked, and one that reaches a player's inventory anyway
//   (crafted, taken from a chest, ...) is removed. A stack that only partly fits is cut down to what is left.
// - Placing a counted block (a beacon, a dragon egg, ...) frees its place: breaking it drops a new, uncounted item.
// - Optional per item: announce in chat when someone gets one; count destroyed items (burnt, fallen into the void,
//   despawned) as gone so another can be obtained; tell everyone where the holders are every N minutes.
// - Reset starts the count of an item again from 0: every item of it out there counts as new, and the first ones that
//   players carry are counted again (items in chests are counted when a player takes them out).
//
// /zc:itemlimit opens the menu (operators and players with the tag zc:itemlimit). From chat or the console:
//   /zc:itemlimit list | set <item> <max> | remove <item> | reset <item> | resetall
import * as mc from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { showForm } from "./modules.js";
import { tagged } from "./style.js";
import { hasPermTag } from "./permbits.js";
import { audit } from "./registry.js";

const { world, system } = mc;

export const ITEM_LIMIT_MODULES = [
  { key: "item_limiter", name: "Item limiter", label: "cap how many of an item may exist on the server (/zc:itemlimit); extra ones are blocked or removed" },
];

const KEY = "zclog:item_limits";
const MARK_PROP = "zc:limit";      // non-stackable items: the generation they were counted in
const LORE = "§r§7Limited item";   // stackable items: lore line, followed by "§8#<generation>"
const BYPASS = "zc:itemlimit_bypass";
const MANAGE = "zc:itemlimit";
const ARMOR = ["Head", "Chest", "Legs", "Feet", "Offhand"];

// typeId -> { max, count, gen, announce, freeDestroyed, revealMins }
let limits = {};
function load() {
  try {
    const s = world.getDynamicProperty(KEY);
    if (typeof s === "string") limits = JSON.parse(s) ?? {};
  } catch { limits = {}; }
}
let saveQueued = false;
function save() {
  if (saveQueued) return;
  saveQueued = true;
  system.run(() => {
    saveQueued = false;
    try { world.setDynamicProperty(KEY, JSON.stringify(limits)); } catch { }
  });
}

const short = (id) => String(id).replace(/^minecraft:/, "").replace(/_/g, " ");
const itemName = (item) => ({ translate: item.localizationKey });

function gameMode(p) {
  try { return String(p.getGameMode()).toLowerCase(); } catch { return "survival"; }
}
function checked(p) {
  try {
    if (!p?.isValid || hasPermTag(p, BYPASS)) return false;
    const gm = gameMode(p);
    return gm !== "creative" && gm !== "spectator";
  } catch { return false; }
}
function isOperator(p) {
  try {
    const level = p.playerPermissionLevel;
    if (typeof level === "number") return level === (mc.PlayerPermissionLevel?.Operator ?? 2);
    if (typeof level === "string") return level === "Operator";
  } catch { }
  return false;
}
const canManage = (p) => { try { return hasPermTag(p, MANAGE) || isOperator(p); } catch { return false; } };

// ---- marks -----------------------------------------------------------------------------------------------------
const stackable = (item) => { try { return item.maxAmount > 1; } catch { return false; } };
// The generation the item was counted in, or undefined when it carries no mark.
function markOf(item) {
  try {
    if (!stackable(item)) {
      const v = item.getDynamicProperty(MARK_PROP);
      return typeof v === "number" ? v : undefined;
    }
    const line = item.getLore().find((l) => l.startsWith(LORE));
    if (!line) return undefined;
    const g = Number(line.slice(LORE.length).replace(/§./g, "").replace("#", ""));
    return Number.isFinite(g) ? g : undefined;
  } catch { return undefined; }
}
function setMark(item, gen) {
  if (!stackable(item)) { item.setDynamicProperty(MARK_PROP, gen); return; }
  const lore = item.getLore().filter((l) => !l.startsWith(LORE));
  if (gen !== undefined) lore.push(`${LORE} §8#${gen}`);
  item.setLore(lore);
}
// Counted in the item's current generation?
function counted(item) {
  const lim = limits[item.typeId];
  return !!lim && markOf(item) === lim.gen;
}

// ---- checking a player's items ---------------------------------------------------------------------------------
const warned = new Map(); // player id -> tick of the last "limit reached" message
function tellFull(player, item, lim) {
  const last = warned.get(player.id) ?? -1000;
  if (system.currentTick - last < 40) return;
  warned.set(player.id, system.currentTick);
  try {
    player.sendMessage(tagged({ rawtext: [{ text: `§cOnly ${lim.max} ` }, itemName(item), { text: ` may exist on this server, and that many are already out there.` }] }));
    player.playSound("note.bass");
  } catch { }
}

// Looks at one item the player holds. Returns the item to put back, null to clear the slot, or undefined for no change.
function judge(player, item) {
  if (!item) return undefined;
  const lim = limits[item.typeId];
  const mark = markOf(item);
  if (!lim) {
    // no limit (any more): take off a mark left from before, so the item stacks normally again
    if (mark === undefined) return undefined;
    setMark(item, undefined);
    return item;
  }
  if (mark === lim.gen) return undefined;
  const left = Math.max(0, lim.max - lim.count);
  if (left <= 0) { tellFull(player, item, lim); return null; }
  const take = Math.min(left, item.amount);
  if (take < item.amount) { item.amount = take; tellFull(player, item, lim); }
  lim.count += take;
  setMark(item, lim.gen);
  save();
  if (lim.announce) {
    try { world.sendMessage(tagged({ rawtext: [{ text: `§p${player.name}§f got ` }, itemName(item), { text: ` §7(${lim.count}/${lim.max})` }] })); } catch { }
  }
  return item;
}

function checkPlayer(player) {
  if (!checked(player)) return;
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) for (let i = 0; i < inv.size; i++) {
      const item = inv.getItem(i);
      if (!item) continue;
      const r = judge(player, item);
      if (r === null) inv.setItem(i, undefined);
      else if (r) inv.setItem(i, r);
    }
    const eq = player.getComponent("minecraft:equippable");
    if (eq) for (const slot of ARMOR) {
      const item = eq.getEquipment(slot);
      if (!item) continue;
      const r = judge(player, item);
      if (r === null) eq.setEquipment(slot, undefined);
      else if (r) eq.setEquipment(slot, r);
    }
  } catch { }
}

// ---- destroyed items -------------------------------------------------------------------------------------------
const pickedUp = new Set(); // ids of item entities a player or mob is picking up this tick
const PORTAL = new Set(["minecraft:portal", "minecraft:end_portal", "minecraft:end_gateway"]);
function freeDestroyed(info) {
  const lim = limits[info.typeId];
  if (!lim || lim.gen !== info.gen) return;
  try {
    const dim = world.getDimension(info.dim);
    // an unloaded chunk also removes its items: only count it when a player is close enough to keep the chunk loaded
    if (!dim.getPlayers({ location: info.loc, maxDistance: 48 }).length) return;
    // merged into a stack next to it, or pulled into a hopper
    for (const e of dim.getEntities({ type: "minecraft:item", location: info.loc, maxDistance: 2 })) {
      const it = e.getComponent("minecraft:item")?.itemStack;
      if (it?.typeId === info.typeId && counted(it)) return;
    }
    if (dim.getEntities({ type: "minecraft:hopper_minecart", location: info.loc, maxDistance: 2 }).length) return;
    const fl = { x: Math.floor(info.loc.x), y: Math.floor(info.loc.y), z: Math.floor(info.loc.z) };
    const { min, max } = dim.heightRange; // below it (the void) there are no blocks to look at
    const at = (x, y, z) => (y < min || y >= max ? undefined : dim.getBlock({ x, y, z })?.typeId);
    // went through a portal: it still exists on the other side
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
      if (PORTAL.has(at(fl.x + x, fl.y + y, fl.z + z))) return;
    }
    for (const dy of [0, -1]) if (at(fl.x, fl.y + dy, fl.z) === "minecraft:hopper") return;
  } catch { return; }
  lim.count = Math.max(0, lim.count - info.amount);
  save();
  try { world.sendMessage(tagged({ rawtext: [{ text: `${info.amount > 1 ? info.amount + " " : ""}` }, { translate: info.key }, { text: ` was destroyed, so another can be obtained §7(${lim.count}/${lim.max})` }] })); } catch { }
}

// ---- holders' locations ----------------------------------------------------------------------------------------
const lastReveal = new Map(); // typeId -> tick
function reveal() {
  const due = Object.entries(limits).filter(([id, l]) => l.revealMins > 0 && system.currentTick - (lastReveal.get(id) ?? 0) >= l.revealMins * 1200);
  if (!due.length) return;
  const players = world.getAllPlayers();
  for (const [id] of due) {
    lastReveal.set(id, system.currentTick);
    const holders = [];
    for (const p of players) {
      let has = false;
      try {
        const inv = p.getComponent("minecraft:inventory")?.container;
        for (let i = 0; inv && !has && i < inv.size; i++) { const it = inv.getItem(i); if (it?.typeId === id && counted(it)) has = true; }
        const eq = p.getComponent("minecraft:equippable");
        for (const s of ARMOR) { const it = has ? undefined : eq?.getEquipment(s); if (it?.typeId === id && counted(it)) has = true; }
      } catch { }
      if (has) {
        const l = p.location;
        holders.push(`§p${p.name}§f at ${Math.floor(l.x)} ${Math.floor(l.y)} ${Math.floor(l.z)} (${short(p.dimension.id)})`);
      }
    }
    if (holders.length) try { world.sendMessage(tagged(`${short(id)} holders: ${holders.join(", ")}`)); } catch { }
  }
}

// ---- menu and command ------------------------------------------------------------------------------------------
function normId(s) {
  s = String(s ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if (!s) return "";
  return s.includes(":") ? s : "minecraft:" + s;
}
function setLimit(id, max) {
  const old = limits[id];
  limits[id] = { max, count: old?.count ?? 0, gen: old?.gen ?? 1, announce: old?.announce ?? false, freeDestroyed: old?.freeDestroyed ?? false, revealMins: old?.revealMins ?? 0 };
  save();
}
function resetLimit(id) {
  const l = limits[id];
  if (!l) return false;
  l.count = 0;
  l.gen = (l.gen ?? 1) + 1;
  save();
  return true;
}
const line = (id, l) => `§f${short(id)}§7: ${l.count}/${l.max}${l.announce ? ", announced" : ""}${l.freeDestroyed ? ", destroyed ones free a place" : ""}${l.revealMins > 0 ? `, holders shown every ${l.revealMins} min` : ""}`;
const listText = () => Object.keys(limits).length ? "Item limits:\n" + Object.entries(limits).map(([id, l]) => line(id, l)).join("\n") : "No item limits are set.";

async function editLimit(player, id) {
  const l = limits[id];
  const f = new ModalFormData().title(id ? `Limit: ${short(id)}` : "Add a limit");
  if (!id) f.textField("Item id", "minecraft:mace");
  f.textField("Most that may exist", "3", { defaultValue: String(l?.max ?? 1) })
    .toggle("Announce in chat when someone gets one", { defaultValue: l?.announce ?? false })
    .toggle("Destroyed items free a place", { defaultValue: l?.freeDestroyed ?? false, tooltip: "an item that burns, falls into the void or despawns lowers the count, so another can be obtained" })
    .slider("Show where the holders are every N minutes (0 = never)", 0, 60, { defaultValue: l?.revealMins ?? 0, valueStep: 1 });
  if (id) f.toggle("Reset the count (every one out there counts as new)", { defaultValue: false })
    .toggle("§cRemove this limit", { defaultValue: false });
  f.submitButton("Save");
  const r = await showForm(player, f);
  if (!r || r.canceled || !r.formValues) return;
  const v = [...r.formValues];
  const target = id ?? normId(v.shift());
  const [maxS, announce, freeDestroyed, revealMins, reset, remove] = v;
  if (!target || !/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(target)) { player.sendMessage(tagged("§cThat is not an item id.")); return; }
  if (remove) { delete limits[target]; save(); audit(player, "removed item limit", short(target)); player.sendMessage(tagged(`The limit for ${short(target)} was removed.`)); return; }
  const max = Math.floor(Number(maxS));
  if (!Number.isFinite(max) || max < 0) { player.sendMessage(tagged("§cThe most that may exist has to be 0 or more.")); return; }
  setLimit(target, max);
  Object.assign(limits[target], { announce: !!announce, freeDestroyed: !!freeDestroyed, revealMins: Number(revealMins) || 0 });
  if (reset) resetLimit(target);
  save();
  audit(player, id ? "changed item limit" : "added item limit", short(target), `${line(target, limits[target])}${reset ? ", count reset" : ""}`);
  player.sendMessage(tagged(`Saved. ${line(target, limits[target])}`));
}

async function openMenu(player) {
  for (let guard = 0; guard < 50; guard++) {
    const ids = Object.keys(limits).sort();
    const f = new ActionFormData().title("Item limits")
      .body(ids.length ? "Pick an item to change its limit." : "No item limits are set yet.");
    for (const id of ids) f.button(`${short(id)}\n§8${limits[id].count} of ${limits[id].max}`);
    f.button("§2Add a limit");
    const r = await showForm(player, f);
    if (!r || r.canceled || r.selection === undefined) return;
    await editLimit(player, ids[r.selection]);
  }
}

export function startItemLimit(on) {
  system.run(load);

  // a counted item a player is about to pick up can always be picked up; an uncounted one only while there is room
  world.beforeEvents.entityItemPickup.subscribe((e) => {
    try {
      pickedUp.add(e.item.id);
      if (!on("item_limiter") || e.entity.typeId !== "minecraft:player" || !checked(e.entity)) return;
      const item = e.item.getComponent("minecraft:item")?.itemStack;
      const lim = item && limits[item.typeId];
      if (!lim || markOf(item) === lim.gen || lim.count < lim.max) return;
      e.cancel = true;
      const player = e.entity;
      system.run(() => tellFull(player, item, lim));
    } catch { }
  });

  // inventory changes: check that player on the next tick (several changes in one tick are checked once)
  const dirty = new Set();
  world.afterEvents.playerInventoryItemChange.subscribe((e) => {
    if (!on("item_limiter") || dirty.has(e.player.id)) return;
    dirty.add(e.player.id);
    const p = e.player;
    system.run(() => { dirty.delete(p.id); checkPlayer(p); });
  });

  // every 2 seconds, check every player (armor and the off hand, and anything the event above missed)
  system.runInterval(() => {
    if (!on("item_limiter") || !Object.keys(limits).length) return;
    world.getAllPlayers().forEach((p, i) => system.runTimeout(() => { if (p.isValid) checkPlayer(p); }, 1 + (i % 20)));
  }, 40);

  // placing a counted block frees its place (breaking it drops a new item that is counted again)
  const placing = new Map(); // player id -> { typeId, tick }
  world.beforeEvents.playerInteractWithBlock.subscribe((e) => {
    const item = e.itemStack;
    if (!item || !limits[item.typeId]) return;
    if (counted(item)) placing.set(e.player.id, { typeId: item.typeId, tick: system.currentTick });
    else placing.delete(e.player.id);
  });
  world.afterEvents.playerPlaceBlock.subscribe((e) => {
    const p = placing.get(e.player.id);
    if (!p || system.currentTick - p.tick > 1) return;
    placing.delete(e.player.id);
    const lim = limits[p.typeId];
    if (!lim || !checked(e.player) || e.block.typeId !== p.typeId) return;
    lim.count = Math.max(0, lim.count - 1);
    save();
  });

  // a counted item entity that goes away without being picked up
  world.beforeEvents.entityRemove.subscribe((e) => {
    try {
      const ent = e.removedEntity;
      if (ent.typeId !== "minecraft:item" || !on("item_limiter")) return;
      if (pickedUp.has(ent.id)) return;
      const item = ent.getComponent("minecraft:item")?.itemStack;
      const lim = item && limits[item.typeId];
      if (!lim?.freeDestroyed || !counted(item)) return;
      const info = { typeId: item.typeId, key: item.localizationKey, amount: item.amount, gen: lim.gen, dim: ent.dimension.id, loc: { ...ent.location } };
      system.runTimeout(() => freeDestroyed(info), 2);
    } catch { }
  });
  system.runInterval(() => pickedUp.clear(), 20);

  system.runInterval(() => { if (on("item_limiter")) reveal(); }, 600);
  world.afterEvents.playerLeave.subscribe((e) => { warned.delete(e.playerId); placing.delete(e.playerId); });

  system.beforeEvents.startup.subscribe((init) => {
    const reg = init.customCommandRegistry;
    reg.registerEnum("zc:itemlimit_action", ["menu", "list", "set", "remove", "reset", "resetall"]);
    reg.registerCommand({
      name: "zc:itemlimit",
      description: "Essentials item limiter: open the menu, or list | set <item> <max> | remove <item> | reset <item> | resetall",
      permissionLevel: mc.CommandPermissionLevel.Any, // checked below: operators and zc:itemlimit
      cheatsRequired: false,
      optionalParameters: [
        { name: "zc:itemlimit_action", type: mc.CustomCommandParamType.Enum },
        { name: "item", type: mc.CustomCommandParamType.ItemType },
        { name: "max", type: mc.CustomCommandParamType.Integer },
      ],
    }, (origin, action, itemType, max) => {
      const src = origin.sourceEntity;
      const isPlayer = src?.typeId === "minecraft:player";
      const ok = (message) => ({ status: mc.CustomCommandStatus.Success, message });
      const fail = (message) => ({ status: mc.CustomCommandStatus.Failure, message });
      if (isPlayer && !canManage(src)) return fail("Only operators and players with the tag zc:itemlimit can change item limits.");
      const id = itemType?.id;
      const who = src ?? origin.initiator;
      switch (action ?? "menu") {
        case "menu":
          if (!isPlayer) return ok(listText());
          system.run(() => { openMenu(src).catch(() => { }); });
          return ok(on("item_limiter") ? "Close the chat to open the item limits." : "Close the chat to open the item limits. The item_limiter module is off; turn it on with /zc:modules Essentials item_limiter on");
        case "list":
          return ok(listText());
        case "set":
          if (!id) return fail("Name an item: /zc:itemlimit set <item> <max>");
          if (max === undefined || max < 0) return fail("Give the most that may exist (0 or more): /zc:itemlimit set <item> <max>");
          system.run(() => setLimit(id, max));
          audit(who, "set item limit", short(id), `max ${max}`);
          return ok(`${short(id)} is now limited to ${max}.`);
        case "remove":
          if (!id || !limits[id]) return fail(id ? `${short(id)} has no limit.` : "Name an item: /zc:itemlimit remove <item>");
          system.run(() => { delete limits[id]; save(); });
          audit(who, "removed item limit", short(id));
          return ok(`The limit for ${short(id)} was removed.`);
        case "reset":
          if (!id || !limits[id]) return fail(id ? `${short(id)} has no limit.` : "Name an item: /zc:itemlimit reset <item>");
          system.run(() => resetLimit(id));
          audit(who, "reset item limit count", short(id));
          return ok(`The count for ${short(id)} starts again from 0.`);
        case "resetall":
          system.run(() => { for (const k of Object.keys(limits)) resetLimit(k); });
          audit(who, "reset every item limit count");
          return ok("Every item limit count starts again from 0.");
      }
      return fail("Unknown action.");
    });
  });
}
