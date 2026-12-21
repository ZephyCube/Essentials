// /zc:perms [player]: one menu for every permission tag the add-ons read.
// Pick an online player (or name one), then switch each permission on or off.
//
// Essentials does not keep a list of the other add-ons' permissions: every pack announces its own through the shared
// registry (registry.js, script event zc:registry_hello) when the world loads, and the menu is built from what was
// announced. An add-on that is not installed announces nothing, so its permissions are not shown.
//
// Players can only carry a limited number of tags, so Essentials' own permissions are stored as bits in the one
// bitmask tag zc:p.<hex> (see permbits.js); saving here moves an old plain tag (zc:invsee, ...) into the bitmask. Other
// packs' permissions are plain tags (for example zc:border_bypass); if a pack announces a bit, a permission given in
// zc:p.<hex> shows as on here too. Turning one off here removes the plain tag and clears its bit.
//
// /zc:modules [addon] [module] [on|off]: one menu that lists every installed add-on that has a modules menu; picking one
// opens that menu. /zc:modules <addon> opens that add-on's menu directly (from the console: lists its modules);
// /zc:modules <addon> <module> on|off turns one module on or off. Because this command exists, the add-ons' own modules
// commands (/zc:bordermodules, /zc:lagmodules, /zc:harvest, /zc:combatmodules) are switched off while Essentials is
// installed, and Essentials has no modules command of its own.
import * as mc from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { showForm } from "./modules.js";
import { addons, announcePerms, announceHub, requestHello, openModules, setModule, audit } from "./registry.js";
import { tagged } from "./style.js";
import { PERM_BITS, maskOf, writeMask } from "./permbits.js";

const { world, system } = mc;

// Essentials' own permissions, announced like every other pack's
announcePerms("Essentials", [
  { tag: "zc_logs", bit: PERM_BITS["zc_logs"], label: "Logs: open the viewer and chest scanner" },
  { tag: "zc:endersee", bit: PERM_BITS["zc:endersee"], label: "EnderSee: view and edit players' ender chests (staff tags admin/moderator/mod also allow it)" },
  { tag: "zc:invsee", bit: PERM_BITS["zc:invsee"], label: "InvSee: view and edit players' inventories (staff tags admin/moderator/mod also allow it)" },
  { tag: "zc:ac_bypass", bit: PERM_BITS["zc:ac_bypass"], label: "Anticheat bypass: never checked by the anticheat" },
  { tag: "zc:ac_alerts", bit: PERM_BITS["zc:ac_alerts"], label: "Anticheat alerts: gets a chat message when a player fails a check" },
  { tag: "zc:itemlimit", bit: PERM_BITS["zc:itemlimit"], label: "Item limiter: manage item limits (/zc:itemlimit)" },
  { tag: "zc:itemlimit_bypass", bit: PERM_BITS["zc:itemlimit_bypass"], label: "Item limiter bypass: items this player holds are never limited or counted" },
  { tag: "zc:vanish", bit: PERM_BITS["zc:vanish"], label: "Vanish: hide from players with /zc:vanish (staff tags admin/moderator/mod also allow it)" },
  { tag: "zc:protect", bit: PERM_BITS["zc:protect"], label: "Timed PvP protection: give, check and remove it with /zc:protect (staff tags admin/moderator/mod also allow it)" },
]);
// this pack has /zc:modules: the other packs switch their own modules commands off
announceHub("Essentials");
// ask the packs that loaded before this one to announce again
requestHello();

// Every announced add-on, Essentials first, then by name.
function addonList() {
  return [...addons.values()].sort((a, b) => (a.addon === "Essentials" ? -1 : b.addon === "Essentials" ? 1 : a.addon.localeCompare(b.addon)));
}
// Every announced permission, grouped by add-on; a tag announced by two packs is shown once.
export function allPerms() {
  const seen = new Set(), out = [];
  for (const a of addonList()) for (const p of a.perms) {
    if (seen.has(p.tag)) continue;
    seen.add(p.tag);
    out.push(p);
  }
  return out;
}

export function hasPerm(player, perm) {
  try {
    if (player.hasTag(perm.tag)) return true;
    if (perm.bit === undefined) return false;
    return ((maskOf(player) >> perm.bit) & 1) === 1;
  } catch { return false; }
}
function setPerm(player, perm, on) {
  // Essentials' own permissions are stored only as a bit in zc:p.<hex> (one tag instead of one per permission)
  const own = PERM_BITS[perm.tag] !== undefined;
  if (on && !own) { player.addTag(perm.tag); return; }
  if (player.hasTag(perm.tag)) player.removeTag(perm.tag);
  if (perm.bit === undefined) return;
  const mask = maskOf(player);
  const next = on ? mask | (1 << perm.bit) : mask & ~(1 << perm.bit);
  if (next !== mask) writeMask(player, next);
}

async function editPlayer(staff, target) {
  const perms = allPerms();
  const form = new ModalFormData().title(`Permissions: ${target.name}`);
  let last;
  for (const p of perms) {
    if (p.addon !== last) { form.header(p.addon); last = p.addon; }
    form.toggle(p.label, { defaultValue: hasPerm(target, p), tooltip: `${p.addon} add-on, ${PERM_BITS[p.tag] !== undefined ? `permission ${p.tag}, stored as bit ${p.bit}` : `tag ${p.tag}${p.bit !== undefined ? `, AdminTools bit ${p.bit}` : ""}`}` });
  }
  form.submitButton("Save");
  const r = await showForm(staff, form);
  if (!r || r.canceled || !r.formValues) return;
  const vals = r.formValues.filter((v) => typeof v === "boolean");
  if (vals.length !== perms.length || !target.isValid) return;
  const changed = [];
  perms.forEach((p, i) => {
    if (vals[i] === hasPerm(target, p)) return;
    try { setPerm(target, p, vals[i]); changed.push(`${p.tag} ${vals[i] ? "§aon" : "§coff"}§r`); } catch { }
  });
  if (changed.length) audit(staff, "changed permissions", target.name, changed.join(", "));
  try { staff.sendMessage(tagged(changed.length ? `Permissions of ${target.name}: ${changed.join(", ")}.` : `No changes for ${target.name}.`)); } catch { }
}

async function pickPlayer(staff) {
  const perms = allPerms();
  const players = world.getAllPlayers().sort((a, b) => a.name.localeCompare(b.name));
  const form = new ActionFormData().title("Permissions").body(`Pick a player. Add-ons: ${addonList().filter((a) => a.perms.length).map((a) => a.addon).join(", ")}.`);
  for (const p of players) {
    const n = perms.filter((x) => hasPerm(p, x)).length;
    form.button(`${p.name}\n§8${n} permission${n === 1 ? "" : "s"}`);
  }
  const r = await showForm(staff, form);
  if (!r || r.canceled || r.selection === undefined) return;
  const target = players[r.selection];
  if (target?.isValid) await editPlayer(staff, target);
}

const withMenu = () => addonList().filter((a) => a.menu);
// old and short names people type for an add-on
const ALIASES = { log: "Essentials", logs: "Essentials", ores: "Harvest", lag: "Clearlag", antilag: "Clearlag", combat: "Combatlog", anticombat: "Combatlog" };
function findAddon(name) {
  const n = String(name).toLowerCase().replace(/^\/?(zc:)?/, "").replace(/modules$/, "");
  const list = withMenu();
  const exact = list.find((a) => a.addon.toLowerCase() === n || a.addon.toLowerCase().replace(/\s+/g, "") === n);
  if (exact) return exact;
  if (ALIASES[n]) return list.find((a) => a.addon === ALIASES[n]);
  const pre = list.filter((a) => a.addon.toLowerCase().startsWith(n));
  return pre.length === 1 ? pre[0] : undefined;
}

async function modulesHub(player) {
  const list = withMenu();
  if (!list.length) { try { player.sendMessage(tagged("No add-on has a modules menu.")); } catch { } return; }
  const form = new ActionFormData().title("Modules").body("Pick an add-on.");
  for (const a of list) form.button(`${a.addon}\n§8/zc:modules ${a.addon}`);
  const r = await showForm(player, form);
  if (!r || r.canceled || r.selection === undefined || !list[r.selection]) return;
  openModules(list[r.selection].addon, player);
}

export function registerPerms(init) {
  init.customCommandRegistry.registerCommand(
    {
      name: "zc:perms",
      description: "Permissions menu for every add-on (bypass and alert tags)",
      permissionLevel: mc.CommandPermissionLevel.GameDirectors,
      cheatsRequired: false,
      optionalParameters: [{ name: "player", type: mc.CustomCommandParamType.PlayerSelector }],
    },
    (origin, targets) => {
      const staff = origin.sourceEntity;
      const list = Array.isArray(targets) ? targets : [];
      if (staff?.typeId !== "minecraft:player") {
        const perms = allPerms();
        const ps = list.length ? list : world.getAllPlayers();
        const text = ps.map((p) => `${p.name}: ${perms.filter((x) => hasPerm(p, x)).map((x) => x.tag).join(", ") || "none"}`).join("\n");
        return { status: mc.CustomCommandStatus.Success, message: text || "No players online." };
      }
      system.run(() => {
        (list.length === 1 ? editPlayer(staff, list[0]) : pickPlayer(staff)).catch(() => { });
      });
      return { status: mc.CustomCommandStatus.Success, message: "Close the chat to open the permissions menu." };
    }
  );
  init.customCommandRegistry.registerCommand(
    {
      name: "zc:modules",
      description: "Modules of every add-on: menu, or <addon> [<module> on|off]",
      permissionLevel: mc.CommandPermissionLevel.GameDirectors,
      cheatsRequired: false,
      optionalParameters: [
        { name: "addon", type: mc.CustomCommandParamType.String },
        { name: "module", type: mc.CustomCommandParamType.String },
        { name: "state", type: mc.CustomCommandParamType.String },
      ],
    },
    (origin, addon, mod, state) => {
      const src = origin.sourceEntity;
      const isPlayer = src?.typeId === "minecraft:player";
      if (addon === undefined || addon === null || addon === "") {
        if (!isPlayer) {
          const text = withMenu().map((a) => `${a.addon}: /zc:modules ${a.addon} [<module> on|off]`).join("\n");
          return { status: mc.CustomCommandStatus.Success, message: text || "No add-on has a modules menu." };
        }
        system.run(() => { modulesHub(src).catch(() => { }); });
        return { status: mc.CustomCommandStatus.Success, message: "Close the chat to open the modules menu." };
      }
      const a = findAddon(addon);
      if (!a) return { status: mc.CustomCommandStatus.Failure, message: `No add-on "${addon}". Add-ons: ${withMenu().map((x) => x.addon).join(", ") || "none"}` };
      if ((mod === undefined || mod === null || mod === "") && isPlayer) {
        openModules(a.addon, src);
        return { status: mc.CustomCommandStatus.Success, message: `Close the chat to open the ${a.addon} modules menu.` };
      }
      // the add-on answers itself: in chat for a player, in the server console otherwise
      setModule(a.addon, mod ?? "", state ?? "", isPlayer ? src : undefined);
      return { status: mc.CustomCommandStatus.Success, message: isPlayer ? "" : `Sent to ${a.addon}; its answer is in the console.` };
    }
  );
}
