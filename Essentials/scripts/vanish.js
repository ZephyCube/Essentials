// Staff vanish: /zc:vanish hides a staff member from players. The module is "vanish" in /zc:modules Essentials.
//   /zc:vanish                 toggles vanish for yourself
//   /zc:vanish <player>        toggles it for another player (staff only); from the console a player is required
// Who may use it: operators, the staff tags admin / moderator / mod, or the tag zc:vanish (set in /zc:perms).
// While vanished: invisible (no particles), no name tag above the head, and everyone who is not staff gets a fake
// "<name> left the game" line when you vanish and "<name> joined the game" when you come back. Invisible players are
// not shown on the locator bar. Armor and held items are still drawn by the game, so take them off for full cover.
// The tag zc:vanished stays on the player, so vanish survives a relog. Every change is a staff action (audit).
import * as mc from "@minecraft/server";
import { tagged } from "./style.js";
import { hasPermTag } from "./permbits.js";
import { audit } from "./registry.js";

const { world, system } = mc;

export const VANISH_MODULES = [
  { key: "vanish", name: "Staff vanish", label: "staff hide from players with /zc:vanish: invisible, no name tag, fake leave/join message (tag zc:vanish or admin/moderator/mod)" },
];

const TAG = "zc:vanished";
const EFFECT_TICKS = 600; // refreshed before it runs out, so it never blinks

function isOperator(p) {
  try { const l = p.playerPermissionLevel; return l === (mc.PlayerPermissionLevel?.Operator ?? 2) || l === "Operator"; } catch { return false; }
}
export function mayVanish(p) {
  try { return (["admin", "moderator", "mod"].some((t) => p.hasTag(t)) || hasPermTag(p, "zc:vanish")) || isOperator(p); } catch { return false; }
}
const isVanished = (p) => { try { return p.hasTag(TAG); } catch { return false; } };

function hide(p) {
  try {
    const e = p.getEffect("invisibility");
    if (!e || e.duration < 200) p.addEffect("invisibility", EFFECT_TICKS, { amplifier: 0, showParticles: false });
  } catch { }
  try { if (p.nameTag !== "") p.nameTag = ""; } catch { }
}
function show(p) {
  try { p.removeEffect("invisibility"); } catch { }
  try { p.nameTag = p.name; } catch { }
}
// the fake vanilla-looking line goes to everyone except staff (staff see the real state in the action bar)
function fakeLine(p, joined) {
  for (const o of world.getAllPlayers()) {
    if (o.id === p.id || mayVanish(o)) continue;
    try { o.sendMessage({ rawtext: [{ text: "§e" }, { translate: joined ? "multiplayer.player.joined" : "multiplayer.player.left", with: [p.name] }] }); } catch { }
  }
}
export function setVanish(target, on, by) {
  if (on === isVanished(target)) return;
  try { if (on) target.addTag(TAG); else target.removeTag(TAG); } catch { return; }
  if (on) hide(target); else show(target);
  fakeLine(target, !on);
  try { target.sendMessage(tagged(on ? "§7You are vanished. Players cannot see you; armor and held items still show." : "§aYou are visible again.")); } catch { }
  audit(by ?? target, on ? "vanished" : "unvanished", target.name);
}

export function startVanish(modOn) {
  let wasOn = true;
  system.runInterval(() => {
    const on = modOn("vanish");
    for (const p of world.getAllPlayers()) {
      if (!isVanished(p)) continue;
      if (!on) { if (wasOn) show(p); continue; }
      hide(p);
      try { p.onScreenDisplay.setActionBar("§7Vanished (/zc:vanish to show yourself)"); } catch { }
    }
    wasOn = on;
  }, 40);
  // a vanished player who joins again stays hidden: no "joined" line from us (the game's own line cannot be stopped)
  world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
    if (initialSpawn && isVanished(player)) system.run(() => (modOn("vanish") ? hide(player) : show(player)));
  });

  system.beforeEvents.startup.subscribe((init) => {
    init.customCommandRegistry.registerCommand({
      name: "zc:vanish",
      description: "Essentials: hide yourself (or <player>) from players, or show again",
      permissionLevel: mc.CommandPermissionLevel.Any,
      cheatsRequired: false,
      optionalParameters: [{ name: "player", type: mc.CustomCommandParamType.PlayerSelector }],
    }, (origin, targets) => {
      const fail = (message) => ({ status: mc.CustomCommandStatus.Failure, message });
      if (!modOn("vanish")) return fail("Vanish is turned off. Turn it on with /zc:modules Essentials vanish on");
      const src = origin.sourceEntity;
      const fromPlayer = src?.typeId === "minecraft:player";
      // someone who was vanished and is no longer staff can still show themselves again
      if (fromPlayer && !mayVanish(src) && !(isVanished(src) && !targets?.length)) return fail("Only staff can vanish.");
      const list = targets?.length ? targets : fromPlayer ? [src] : [];
      if (!list.length) return fail("Usage from the console: /zc:vanish <player>");
      const names = [];
      for (const t of list) {
        if (t?.typeId !== "minecraft:player") continue;
        const on = !isVanished(t);
        names.push(`${t.name} ${on ? "vanished" : "visible"}`);
        system.run(() => setVanish(t, on, src ?? origin.initiator));
      }
      return { status: mc.CustomCommandStatus.Success, message: names.join(", ") || "No player found." };
    });
  });
}
