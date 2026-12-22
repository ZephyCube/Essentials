<p align="center"><img src="logo.png" alt="Essentials" width="160"></p>

# Essentials v2.12.3

General server add-on: an activity logger with an in-game viewer, a chest scanner, a TPS monitor, InvSee and EnderSee, anti-dupe, double doors, a join welcome message, sitting on stairs, slabs and carpets, an anticheat and an item limiter. Formerly **ZephyCube Log**; logging originally created by iHarvs (@iharvs). Logs are stored in the world, one set per day. Needs Minecraft 1.26.70 or newer (since 2.9.0; the craft, cursor and taming logs need its Script API) and the Essentials resource pack.

> [!NOTE]
> This add-on is built for, and tuned specifically for, [WhitemaneSMP](https://whitemane.fun/). Every feature is a separate module: run `/zc:modules Essentials` to open a menu where you can turn off anything you do not need (or use `/zc:modules Essentials <module> off`).

Chat messages from this add-on read `[!] Message` (no add-on name in front, since 2.10.1).

## Install

> [!IMPORTANT]
> Updating from ZephyCube Log: the pack keeps the same UUIDs, so your world's pack lists and saved logs stay as they are. Delete the old `ZephyCubeLog` and `ZephyCubeLog-RP` folders before adding `Essentials` and `Essentials-RP`, because two folders with the same UUID conflict.

Download `Essentials-v2.12.3-BP.mcaddon` (behavior pack) and `Essentials-v2.12.3-RP.mcaddon` (resource pack) from the Releases page and open both. Or install by hand: copy the `Essentials` folder into your world's `behavior_packs` folder and `Essentials-RP` into `resource_packs`, then add each pack's `uuid` and `version` (from its `manifest.json`) to the world's `world_behavior_packs.json` / `world_resource_packs.json`. Needs `@minecraft/server` 2.12.0 and `@minecraft/server-ui` 2.4.0.

## Features (modules)
`/zc:modules Essentials` opens a menu of categories (Logging, Staff tools, Quality of life, Anti-dupe, Anticheat); pick one to get an On and an Off button side by side for each module in it, applied as soon as you tap (from the console it lists them); `/zc:modules Essentials <module> on|off` also works. Since 2.8.0 there is no `/zc:essentials` or `/zc:logmodules`: everything goes through `/zc:modules`. Saved in the world. Turning a module off stops new lines of that kind; saved lines stay readable.

| Module | Default | What it logs / does |
| --- | --- | --- |
| Player events (`player`) | on | join, leave, spawn, respawn, death inventory, dimension change, gamemode change, emotes, effects, lag lines |
| Block events (`blocks`) | on | block break, place, interact, explosions |
| Entity events (`entities`) | on | entity interact, hurt, death (player kills), projectile hits, taming, mob farm notes |
| Item events (`items`) | on | item use, craft, drop, pickup, inventory changes, container take/put, cursor grab/release |
| Redstone events (`redstone`) | on | levers, buttons, pistons, pressure plates, tripwires, target blocks |
| Staff actions (`staff_audit`) | on | staff actions of every ZephyCube add-on: `/zc:perms` changes, item limits, welcome message edits, anticheat settings, module switches (all add-ons), border changes, lag clears and hotspot teleports, combat settings, safezones, the item blacklist and combat-log kills; plus AdminTools (`scriptevent zc:audit player\|action\|target\|detail`). Each line names the add-on, e.g. `STAFF Steve [Border] set the border -> Overworld: radius 5000`. Never rate limited; with `console` on they also go to the ContentLog file |
| Movement samples (`movement`) | on | throttled movement samples (off in the config by default) |
| Copy to ContentLog file (`console`) | on | copy of each line to the server console / ContentLog file (needs `content-log-file-enabled=true`), rate limited per player and event type |
| Chest scanner (`scanner`) | on | chest scanner: right-click a container to see who opened it, what was taken or put in, and who broke or placed it |
| EnderSee (`endersee`) | on | staff (operators, or players with the tag `admin`, `moderator`, `mod` or `zc:endersee`) open an online player's ender chest as a normal chest screen and change it: `/zc:endersee [player]`, then press the inventory key. Changes go straight to the player's real ender chest (enchantments, names and shulker contents are kept), and every item taken or put is logged as a STAFF line. If both change the same slot at the same moment, the player's ender chest wins. Offline players cannot be opened |
| InvSee (`invsee`) | on | staff (operators, or players with the tag `admin`, `moderator`, `mod` or `zc:invsee`) open a player's inventory, armor and off hand and change them; for everyone else the command and the item do nothing: `/zc:invsee [player]`, or use the Inventory Viewer item (`/give @s r4isen1920_invsee:inventory`) and pick a player. InvSee v2.0.0 by r4isen1920, merged; needs the Essentials resource pack for its screen |
| Double doors (`doors`) | on | opening or closing one half of a double door also opens or closes the other half. Wooden doors only (iron doors stay redstone-only). Sneak while clicking to move one half alone |
| Welcome message (`welcome`) | off | a player who joins gets `[!] Welcome to <server> server, enjoy your stay!` in chat, followed by up to 10 extra rows you add (rules, Discord link, ...). `/zc:welcome` opens an editor that shows the current message with its colors at the top, then the server name (default Change Me, and the module starts off), one field per row (empty a field to remove that row) and an empty field to add a row. Press Update to reopen the editor with the preview refreshed; turn off Keep editing to get the final preview, then Save or Edit again. The server name and rows can use `&` color codes, e.g. `&e` for yellow. The message has no add-on tag, just `[!]` |
| Sit (`sit`) | on | right-click stairs, a bottom slab or a carpet with an empty hand to sit on it from within 2.5 blocks; sneak to stand up, which puts you back where you sat down from. Stairs turn you to face away from the high step. One player per seat; the block above has to be free. The seat goes away when you stand up, when the block is broken or changed, or when the module is turned off (everyone sitting stands up) |
| Timed PvP protection (`timed_protection`) | on | staff protect a player from other players for a set time: `/zc:protect <player> 30m` (or `2h`, `1h30m`, `1d`, `45s`; a plain number is minutes; at most 30 days). While it lasts other players cannot hurt or kill them (melee, arrows and other projectiles, and tamed pets are blocked), and the protected player cannot hurt other players either. `/zc:protect <player> off` ends it. The time is real time saved in the world: it survives relogs and restarts and keeps running while the player is offline. The player gets a message when it starts, when they join while protected and when it ends, and carries the tag `zc:protected` meanwhile. Damage with no player behind it (lava, TNT, falling) is not blocked. Category Staff tools, on by default (nothing happens until someone is protected) |

## Anti-dupe (modules)
Merged from DupeGuard 1.5.0 and Anti Dupe Bundle by GoodmorningDat, rewritten for this pack. They replace the old "possible dupe" and "impossible stack" hints: dupes are now blocked. All are off by default except `disable_bundles`; turn the others on in `/zc:modules Essentials`. Everything they block is logged in the DUPE category of the viewer (the "Anti-dupe" filter) and sent to operators and `zc_logs` players.

| Module | Default | What it does |
| --- | --- | --- |
| Anti-dupe: bundles in hoppers (`anti_bundle`) | off | Bundles put in hoppers, droppers, dispensers or crafters are removed (bundle hopper dupe). Watched: blocks a player opens while carrying a bundle (2 min), and blocks under bundles lying on the ground |
| Disable bundles (`disable_bundles`) | on | Bundles are disabled: using one is cancelled, and every second a bundle in a player's inventory or off hand is removed and its contents are given back (dropped at their feet if the inventory is full). Crafting a bundle cannot be blocked by a script, but the bundle is removed right away |
| Anti-dupe: hopper loops (`anti_loop`) | off | Hoppers, droppers or dispensers that feed into each other cannot be made: placing a hopper into one that points at it is cancelled; a dropper/dispenser loop pops off; a loop pushed together by a piston pops off (only the moved blocks are checked) |
| Anti-dupe: crash drops (`anti_crash_drop`) | off | Items that spawn within 3 blocks of where a player disconnected, in the 3 seconds around it, are removed (crash drop dupe). Drops from a death there (e.g. a combat-log kill) are kept |
| Anti-dupe: explosion protection (`explosion_protect`) | off | Explosions do not destroy containers: the container and its contents drop intact. With the ZephyCube build of AdminTools, containers in claims that are safe from explosions stay where they are |
| Anti-dupe: portal protection (`portal_protect`) | off | Items thrown into a Nether portal are given back to the nearest player (portal dupe) |
| Anti-dupe: inventory sync (`inventory_sync`) | off | Strict: remembers what each player carries (inventory, armor, off hand and cursor); on join, items above the last saved count are removed. New items count after 15 seconds |

Other built-in behaviour: on join, every player's name and id are saved as the player's dynamic property `player`, so the BedrockToolChest world editor can identify player entities (merged from "BedrockToolChest - Player Name Tagger" by Rob 'myGen'; always on); farm animals killed in bulk are detected as a mob farm and logging stops there; common mob kills and common blocks are kept out of the console file; a LAG line is logged when TPS drops under 15; every player's inventory is snapshotted so a death can list what they carried.

## Anticheat (modules)
Written for Essentials (the idea came from the add-on "Bedrock Protect" by NexiumLabs; that add-on is All Rights Reserved, so none of its code is used). Each failed check adds violation points (VL) to the player, which go down by 1 every 10 seconds. A flag is logged in the ANTICHEAT category of the viewer (the "Anticheat" filter) and sent to operators, `zc_logs` and `zc:ac_alerts` players (at most once every 3 seconds per player and check). Kicking is off until you set a level in `/zc:anticheat`. Creative and spectator players, players with the tag `zc:ac_bypass` and operators (can be switched off) are never checked.

| Module | Default | What it does |
| --- | --- | --- |
| Anticheat: movement (`ac_movement`) | off | Speed (faster than the ground speed limit, default 12 blocks/s, for 3 samples in a row; more allowed with Speed, on ice and in water) and fly (more than 2 seconds in the air without falling, or rising too fast). A flagged player is put back where they last stood on the ground (can be switched off). Not checked for a while after joining, respawning, a teleport, taking damage, a wind charge burst, ender pearls, chorus fruit, tridents and fireworks, or while gliding, flying (mayfly), riding or sleeping |
| Anticheat: combat (`ac_combat`) | on | More hits per second than the limit (default 16), more than 3 different targets in half a second (kill aura); against players also reach (default 5 blocks from the eyes to the body) and hitting a player behind you |
| Anticheat: blocks (`ac_blocks`) | on | Breaking more blocks per second than the limit (default 25, the extra breaks are cancelled), breaking a block more than 8 blocks away (cancelled), placing more blocks per second than the limit (default 20) |
| Anticheat: items (`ac_items`) | on | Every 2 seconds: stacks above their maximum size are cut down, enchantments above their maximum level are set to the maximum, and creative-only items (bedrock, barrier, command blocks, structure blocks, spawners, light blocks, ...) are taken from survival players (can be switched off) |

`/zc:anticheat` opens the settings: staff alerts, putting flagged players back, operators not checked, taking creative-only items, kick level (0 = never), and the limits for hits per second, reach, blocks broken and placed per second and ground speed. Saved in the world. From the console it shows the settings and everyone's violation points. Combat logging is not part of this: that is the Combatlog add-on.

## Item limiter (module)
Written for Essentials (the idea came from the add-on "Item Limiter" by Cennac, whose terms do not allow redistributing modified versions, so none of its code is used). Caps how many of an item may exist on the server, for example 3 maces or 1 dragon egg. Module `item_limiter` (category Staff tools, on by default; nothing is limited until you add a limit).

- An item is counted the first time a survival or adventure player has it (inventory, armor or off hand). Counted items carry a mark so they are never counted twice: non-stackable items get a hidden item property, stackable items get a lore line `Limited item`.
- Once the limit is reached, picking up another one is blocked, and one that reaches a player's inventory some other way (crafting, a chest) is removed. A stack that only partly fits is cut down to what is left.
- Creative and spectator players and players with the tag `zc:itemlimit_bypass` are not checked; the item is counted when a survival player gets it.
- Placing a counted block (beacon, dragon egg, ...) frees its place; breaking it drops a new item that is counted again.
- Per item options: announce in chat when someone gets one; destroyed items (burnt, void, despawned) free a place (approximate: only counted when a player is within 48 blocks and the item did not merge, go into a hopper or go through a portal); show where the holders are every N minutes.
- Reset starts an item's count again from 0: every one out there counts as new, and the first ones players carry are counted again. Removing a limit takes the marks off as players carry the items.

`/zc:itemlimit` opens the menu (operators and players with the tag `zc:itemlimit`): pick an item to change its limit, options, reset or remove it, or add a new one. Also `/zc:itemlimit list`, `set <item> <max>`, `remove <item>`, `reset <item>`, `resetall` (from chat or the console). Saved in the world.

## Commands
| Command | Who | Use |
| --- | --- | --- |
| `/zc:logs` | operators, or players with the `zc_logs` tag | Open the viewer (pick a day, filter Player/Blocks/Entity/Items/Redstone/Dupe/Anticheat/Staff, search) |
| `/zc:tps` | operators | Show server TPS |
| `/zc:welcome` | operators | Open the welcome message editor (from the console: show the message) |
| `/zc:welcome name "<server name>"` | operators | Change the server name in the welcome message |
| `/zc:welcome add "<text>"` | operators | Add a row at the end of the welcome message |
| `/zc:welcome remove <row>` | operators | Remove an extra row (row 1 is the first row after the welcome line) |
| `/zc:welcome list` | operators | Show the welcome message with row numbers |
| `/zc:endersee [player]` | staff (operators, tags `admin` / `moderator` / `mod` / `zc:endersee`) | Open a player's ender chest to view and edit it (EnderSee); without a player, a menu to pick one |
| `/zc:invsee [player]` | staff (operators, tags `admin` / `moderator` / `mod` / `zc:invsee`) | Open a player's inventory to view and edit it (InvSee); without a player, a menu to pick one |
| `/zc:anticheat` | operators | Anticheat settings (from the console: settings and violation points) |
| `/zc:vanish [player]` | staff, `zc:vanish` | Vanish (module `vanish`, Staff tools): hide yourself or a player, run again to show. While vanished: invisible without particles, no name tag, and players who are not staff get a fake "left the game" line (and "joined the game" when you show again). Invisible players are left off the locator bar. Armor and held items are still drawn by the game, so take them off for full cover; the game's own join line when a vanished player logs in cannot be stopped |
| `/zc:protect [player] [time\|off]` | staff, `zc:protect` (checking yourself: everyone) | Timed PvP protection (module `timed_protection`, Staff tools): `<player> 30m` / `2h` / `1d` protects, `<player> off` ends it, `<player>` shows the time left; with no player it shows your own and, for staff, everyone protected |
| `/zc:itemlimit` | operators, `zc:itemlimit` | Item limits menu; `list`, `set <item> <max>`, `remove <item>`, `reset <item>`, `resetall` |
| `/zc:perms [player]` | operators | Permissions menu for all the installed add-ons: pick a player, then switch each permission tag on or off (from the console it lists who has what) |
| `/zc:modules [addon] [module] [on\|off]` | operators | Modules of every installed add-on: with no arguments a menu (pick an add-on, then a category); `<addon>` opens that add-on's menu (from the console: lists its modules); `<addon> <module> on\|off` turns one module on or off |

## Items
| Item | Use |
| --- | --- |
| Any item renamed `logs` in an anvil | Use it to open the viewer |
| `zc:chest_scanner` (no recipe: `/give @s zc:chest_scanner`) or any item renamed `scanner` | Right-click a chest, barrel, shulker, hopper, furnace and similar to see its history |
| Inventory Viewer `r4isen1920_invsee:inventory` (no recipe: `/give @s r4isen1920_invsee:inventory`) | Use it (staff only) to pick a player and open their inventory, armor and off hand (InvSee) |

## Tags
| Tag | Effect |
| --- | --- |
Since 2.12.0 these permissions are stored as bits inside the single player tag `zc:p.<hex>` instead of one tag each, because players can only carry a limited number of tags. Give and take them in `/zc:perms` (saving also converts an old plain tag). Players who still have an old plain tag keep the permission. The list below shows the permission names.

| `zc_logs` | Non-operators with this tag can open the viewer and the scanner |
| `zc:ac_bypass` | Never checked by the anticheat |
| `zc:ac_alerts` | Gets anticheat alerts in chat |
| `zc:itemlimit` | Can manage item limits (`/zc:itemlimit`) |
| `zc:itemlimit_bypass` | Items this player holds are never limited or counted |
| `zc:vanish` | Can use `/zc:vanish` (the staff tags admin, moderator and mod can too) |
| `zc:vanished` | Set while a player is vanished (kept across a relog) |
| `zc:protect` | Can give, check and remove timed PvP protection (`/zc:protect`; the staff tags admin, moderator and mod can too) |
| `zc:protected` | Set while a player has timed PvP protection (kept across a relog) |

## Permissions menu (`/zc:perms`)
Every permission tag that one of the installed add-ons reads, in one place, grouped by add-on. Essentials does not keep a list of the other add-ons' permissions: each add-on announces its own when the world loads (see "Add-on registry" below), so a new or removed add-on shows up or disappears by itself. Turning one on adds the tag; turning it off removes the tag and also clears its bit in the AdminTools bitmask tag `zc:p.<hex>` where it has one.

What the add-ons announce today:

| Permission | Tag | AdminTools bit | Add-on |
| --- | --- | --- | --- |
| Open the logs viewer and chest scanner | `zc_logs` | none | Essentials |
| Use EnderSee (also allowed by the tags `admin`, `moderator`, `mod` and by operator permission) | `zc:endersee` | none | Essentials |
| Use InvSee (also allowed by the tags `admin`, `moderator`, `mod` and by operator permission) | `zc:invsee` | none | Essentials |
| Never checked by the anticheat | `zc:ac_bypass` | none | Essentials |
| Anticheat alerts in chat | `zc:ac_alerts` | none | Essentials |
| Manage item limits | `zc:itemlimit` | none | Essentials |
| Item limiter bypass | `zc:itemlimit_bypass` | none | Essentials |
| Give and remove timed PvP protection (also allowed by the tags `admin`, `moderator`, `mod` and by operator permission) | `zc:protect` | none | Essentials |
| Cross the world border | `zc:border_bypass` | 8 | Border |
| Low-TPS and mob cap alerts | `zc:lag_alert` | 10 | Clearlag |
| Never combat tagged | `zc:combat_bypass` | none | Combatlog |
| Can hit and be hit on PvE days | `zc:pvpday_bypass` | none | Combatlog |

## All modules menu (`/zc:modules`)
Lists every installed add-on that has a modules menu (Essentials, Border, Clearlag, Harvest, Combatlog); pick one to open its menu. `/zc:modules <addon>` opens one directly and `/zc:modules <addon> <module> on|off` switches one module (for example `/zc:modules Border wall off`). The add-on name is not case sensitive, a unique start of it is enough, and the old names work (`lag`, `ores`, `combat`, `log`). From the console the add-on answers in the server console.

While Essentials is installed, each add-on's own modules command (`/zc:bordermodules`, `/zc:lagmodules`, `/zc:harvest` and `/zc:oresmodules`, `/zc:combatmodules`) is switched off and answers with the `/zc:modules` command to use instead. Without Essentials those commands work as before. (Bedrock registers commands at startup, before the packs can hear each other, so the command still shows up in the list but refuses.)

## Add-on registry (for add-on makers)
Each pack runs on its own and cannot read another pack's world properties, so the add-ons talk through script events in the `zc` namespace (shared file `scripts/registry.js`):

| Event | Message | Meaning |
| --- | --- | --- |
| `zc:registry_hello` | `{"addon":"Border","perms":[{"tag":"zc:border_bypass","label":"Border bypass: can cross the world border","bit":8}],"modules":"zc:bordermodules"}` | An add-on says which permission tags it reads (`bit` is optional) and which command opens its modules menu (optional). Optional `"menu":true` (it has a modules menu) and `"hub":true` (it has `/zc:modules`; the other add-ons then switch their own modules commands off). Sent when the world loads and on every request. |
| `zc:registry_request` | empty | Asks every add-on to send its hello again. Essentials sends it when the world loads, so the load order does not matter. |
| `zc:modules_open` | `{"addon":"Border","player":"<player id>"}` | Asks that add-on to open its modules menu for that player (operators only). |
| `zc:modules_set` | `{"addon":"Border","module":"wall","state":"off","player":"<player id>"}` | Asks that add-on to turn a module on or off (`state` empty: say its state; `module` empty: list them). It answers the player in chat, or the server console without `player` (operators only). |
| `zc:audit` | `Steve\|[Border] set the border\|Overworld\|radius 5000` | A staff action (player, action, target, detail). Essentials logs it as a STAFF line. The add-ons send it through `audit()` in `registry.js`. |

Another add-on can show up in `/zc:perms` and `/zc:modules` by sending the hello (at most 32 permissions, 2048 characters) and answering the request.

## Storage
World properties `zclogs:index`, `zclogs:<day>:<n>` (log pages), `zclog:modules`, `zclog:server_name` (welcome message server name), `zclog:welcome_rows` (extra welcome rows), `zclog:protected` (timed PvP protection: player id, name and end time). The keys keep their old names so existing logs and settings carry over.

## Notes

- Times use UTC+8 by default; change `timezoneOffsetHours` at the top of `scripts/main.js`.
- To also get readable lines in the ContentLog file, set `content-log-file-enabled=true` in `server.properties`.
- Logs are kept for 7 days (`keepDays`).

## License

MIT, see `LICENSE` (original author: iHarvs, @iharvs).
