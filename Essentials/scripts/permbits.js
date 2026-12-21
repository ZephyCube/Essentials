// Essentials' own permissions live as bits inside ONE player tag, zc:p.<hex> (the AdminTools bitmask tag), not as one
// tag each, because a player can only carry a limited number of tags. /zc:perms is the only place that sets them.
// A player who still has the old plain tag (zc_logs, zc:invsee, ...) keeps the permission; saving in /zc:perms
// moves it into the bitmask and removes the plain tag.
export const PERM_BITS = {
  "zc_logs": 20,
  "zc:endersee": 21,
  "zc:invsee": 22,
  "zc:ac_bypass": 23,
  "zc:ac_alerts": 24,
  "zc:itemlimit": 25,
  "zc:itemlimit_bypass": 26,
  "zc:vanish": 27,
  "zc:protect": 28,
};

export function maskTag(player) {
  try { return player.getTags().find((t) => /^zc:p\.[0-9a-f]+$/i.test(t)); } catch { return undefined; }
}
export function maskOf(player) {
  const t = maskTag(player);
  return t ? parseInt(t.slice(5), 16) || 0 : 0;
}
export function bitSet(player, bit) {
  return bit !== undefined && ((maskOf(player) >> bit) & 1) === 1;
}
// true when the player has the plain tag or the permission's bit
export function hasPermTag(player, tag) {
  try { return player.hasTag(tag) || bitSet(player, PERM_BITS[tag]); } catch { return false; }
}
export function writeMask(player, mask) {
  const old = maskTag(player);
  const next = mask ? `zc:p.${mask.toString(16)}` : undefined;
  if (old === next) return;
  if (old) player.removeTag(old);
  if (next) player.addTag(next);
}
