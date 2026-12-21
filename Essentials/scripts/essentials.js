// Essentials extras: double doors and the join welcome message. Each is a module in /zc:modules Essentials.
//   doors:   opening or closing one half of a double door also opens or closes the other half
//            (wooden doors only; iron doors stay redstone-only). Sneak while clicking to move one half alone.
//   welcome: a player who joins gets "[!] Welcome to <server> server, enjoy your stay!" in chat, followed by any
//            extra rows the operators added (rules, Discord link, ...). Operators edit it with /zc:welcome:
//              /zc:welcome                      a player gets the editor menu; the console gets the message as it is
//              /zc:welcome name "<server>"      change the server name
//              /zc:welcome add "<text>"         add a row at the end
//              /zc:welcome remove <row>         remove an extra row (1 = the first row after the welcome line)
//              /zc:welcome list                 show the message with row numbers
//            Rows and the server name can use color codes with & or § (for example &e for yellow); rows start white,
//            the name yellow. The editor shows a preview with the colors before saving. The message has no add-on tag:
//            it starts with the "[!]" mark, which every ZephyCube pack's style.js leaves alone.
import * as mc from "@minecraft/server";
import { MessageFormData, ModalFormData } from "@minecraft/server-ui";
import { showForm } from "./modules.js";
import { tagged } from "./style.js";
import { audit } from "./registry.js";

const { world, system } = mc;

export const ESSENTIALS_MODULES = [
  { key: "doors", name: "Double doors", label: "opening one half of a double door opens the other half too (sneak to open one half)" },
  { key: "welcome", name: "Welcome message", defaultOff: true, label: "players who join get a welcome message in chat (/zc:welcome edits the server name and extra rows)" },
];

const SERVER_NAME_KEY = "zclog:server_name";
const DEFAULT_SERVER_NAME = "Change Me";

function serverName() {
  try {
    const v = world.getDynamicProperty(SERVER_NAME_KEY);
    if (typeof v === "string" && v.trim()) return v.trim();
  } catch {}
  return DEFAULT_SERVER_NAME;
}

const ROWS_KEY = "zclog:welcome_rows";
const MAX_ROWS = 10;
const MAX_ROW_LENGTH = 200;

// Extra rows after the welcome line, as the operators typed them.
function extraRows() {
  try {
    const v = JSON.parse(String(world.getDynamicProperty(ROWS_KEY) ?? "[]"));
    if (Array.isArray(v)) return v.filter((r) => typeof r === "string" && r.trim()).slice(0, MAX_ROWS);
  } catch {}
  return [];
}

function saveRows(rows) {
  try { world.setDynamicProperty(ROWS_KEY, JSON.stringify(rows.slice(0, MAX_ROWS))); } catch {}
}

function cleanRow(text) {
  return String(text ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, MAX_ROW_LENGTH);
}

// "&e" works like "§e", so colors can be typed on any keyboard.
function colorRow(text) {
  return "§f" + text.replace(/&([0-9a-fk-or])/gi, "§$1");
}

export function welcomeText(name = serverName(), rows = extraRows()) {
  return [`§7[§e!§7] §fWelcome to ${colorName(name)}§f server, enjoy your stay!`, ...rows.map(colorRow)].join("\n§r");
}

function numberedText(name = serverName(), rows = extraRows()) {
  const lines = [`§7Welcome message (server name: §f${name}§7):`, welcomeText(name, []) ];
  rows.forEach((r, i) => lines.push(`§7${i + 1}.§r ${colorRow(r)}`));
  if (!rows.length) lines.push("§7No extra rows. Add one with /zc:welcome add \"<text>\"");
  return lines.join("\n§r");
}

// "&e" in the server name works like in rows; the name is yellow unless it has its own colors.
function colorName(name) {
  return "§e" + name.replace(/&([0-9a-fk-or])/gi, "§$1") + "§r";
}

// The editor shows the message as players will see it, colors and all, at the top of the form. Bedrock forms
// cannot update while you type, so "Update" reopens the editor with the preview refreshed. Turning "Keep editing"
// off shows a final preview: "Save" keeps it, "Edit again" goes back, closing the screen saves nothing.
async function openWelcomeEditor(player, draft) {
  const savedName = serverName();
  const name = draft?.name ?? savedName;
  const rows = draft?.rows ?? extraRows();
  const form = new ModalFormData().title("Welcome message");
  form.label(`§7Preview (what players see):\n§r${welcomeText(name, rows)}`);
  form.textField("Server name\n§7& color codes work here and in rows, e.g. &a green, &l bold", "server name", { defaultValue: name });
  rows.forEach((r, i) => form.textField(`Row ${i + 1}§7 (empty it to remove the row)`, "text", { defaultValue: r }));
  if (rows.length < MAX_ROWS) form.textField("Add a row§7 (& color codes work, e.g. &e yellow)", "text");
  form.toggle("Keep editing§7 (on: the preview above refreshes after you press Update; off: go to Save)", { defaultValue: true });
  form.submitButton("Update");
  const r = await showForm(player, form);
  if (!r || r.canceled || !r.formValues) return;
  // labels have no value; the text fields are the strings, in order
  const keepEditing = r.formValues.filter((v) => typeof v === "boolean").pop() !== false;
  const vals = r.formValues.filter((v) => typeof v === "string").map((v) => cleanRow(v));
  const newName = vals[0]?.slice(0, 48) || name;
  const newRows = vals.slice(1).filter((v) => v).slice(0, MAX_ROWS);

  // Bedrock forms cannot change while they are open, so the editor reopens with the preview refreshed
  if (keepEditing) return openWelcomeEditor(player, { name: newName, rows: newRows });

  const preview = new MessageFormData()
    .title("Welcome message preview")
    .body(`§7Players who join will see:\n\n§r${welcomeText(newName, newRows)}`)
    .button1("Save")
    .button2("Edit again");
  const p = await showForm(player, preview);
  if (!p || p.canceled) {
    try { player.sendMessage(tagged("§7Welcome message not saved.")); } catch {}
    return;
  }
  if (p.selection === 1) return openWelcomeEditor(player, { name: newName, rows: newRows });
  try { world.setDynamicProperty(SERVER_NAME_KEY, newName); } catch {}
  saveRows(newRows);
  audit(player, "changed the welcome message", "", `server name "${newName}", ${newRows.length} extra row(s)`);
  try {
    player.sendMessage(tagged("Welcome message saved. Players who join will see:"));
    player.sendMessage(tagged(welcomeText(newName, newRows))); // starts with the [!] mark, so it is sent as it is, colors kept
  } catch {}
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
      try { if (player.isValid) player.sendMessage(tagged(welcomeText())); } catch {}
    }, 40);
  });

  system.beforeEvents.startup.subscribe((init) => {
    const ok = (message) => ({ status: mc.CustomCommandStatus.Success, message });
    const fail = (message) => ({ status: mc.CustomCommandStatus.Failure, message });
    init.customCommandRegistry.registerCommand(
      {
        name: "zc:welcome",
        description: "Essentials: edit the join welcome message (name <server> | add <text> | remove <row> | list)",
        permissionLevel: mc.CommandPermissionLevel.GameDirectors,
        cheatsRequired: false,
        optionalParameters: [
          { name: "action", type: mc.CustomCommandParamType.String },
          { name: "text", type: mc.CustomCommandParamType.String },
        ],
      },
      (origin, action, text) => {
        const act = typeof action === "string" ? action.trim().toLowerCase() : "";
        const arg = cleanRow(text);
        if (!act) {
          const src = origin.sourceEntity;
          if (src?.typeId === "minecraft:player") {
            system.run(() => { openWelcomeEditor(src).catch(() => {}); });
            return ok("Close the chat to open the welcome message editor.");
          }
          return ok(numberedText());
        }
        if (act === "list") return ok(numberedText());
        if (act === "add") {
          if (!arg) return fail('Write the row in quotes: /zc:welcome add "<text>"');
          const rows = extraRows();
          if (rows.length >= MAX_ROWS) return fail(`The welcome message can have at most ${MAX_ROWS} extra rows. Remove one first.`);
          rows.push(arg);
          system.run(() => saveRows(rows));
          audit(origin.sourceEntity ?? origin.initiator, "added a welcome row", "", arg);
          return ok(`Row ${rows.length} added. Players who join will see:\n${welcomeText(serverName(), rows)}`);
        }
        if (act === "remove") {
          const rows = extraRows();
          const n = Number.parseInt(arg, 10);
          if (!rows.length) return fail("There are no extra rows to remove.");
          if (!(n >= 1 && n <= rows.length)) return fail(`Pick a row from 1 to ${rows.length}: /zc:welcome remove <row>. See the rows with /zc:welcome list`);
          const [gone] = rows.splice(n - 1, 1);
          system.run(() => saveRows(rows));
          audit(origin.sourceEntity ?? origin.initiator, "removed a welcome row", "", gone);
          return ok(`Row ${n} removed (${colorRow(gone)}§r).`);
        }
        // "name <server>", or the old form /zc:welcome "<server name>"
        const v = act === "name" ? arg : cleanRow(`${action} ${text ?? ""}`);
        if (!v) return fail('Write the server name in quotes: /zc:welcome name "<server name>"');
        if (v.length > 48) return fail("The server name can be at most 48 characters.");
        system.run(() => { try { world.setDynamicProperty(SERVER_NAME_KEY, v); } catch {} });
        audit(origin.sourceEntity ?? origin.initiator, "set the welcome server name", "", v);
        return ok(`Server name set. Players who join will see:\n${welcomeText(v)}`);
      }
    );
  });
}
