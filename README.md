<p align="center"><img src="logo.png" alt="Essentials" width="160"></p>

# Essentials v2.2.0

General server add-on: an activity logger with an in-game viewer, a chest scanner, a TPS monitor, InvSee and EnderSee, anti-dupe, double doors, a join welcome message and sitting on stairs, slabs and carpets. Formerly **ZephyCube Log**; logging originally created by iHarvs (@iharvs). Logs are stored in the world, one set per day. Needs Minecraft 1.26.30 or newer (since 1.9.0, for InvSee) and the Essentials resource pack.

> [!NOTE]
> This add-on is built for, and tuned specifically for, [WhitemaneSMP](https://whitemane.fun/). Every feature is a separate module: run `/zc:essentials` to open a menu where you can turn off anything you do not need (or use `/zc:essentials <module> off`).

## Install

> [!IMPORTANT]
> Updating from ZephyCube Log: the pack keeps the same UUIDs, so your world's pack lists and saved logs stay as they are. Delete the old `ZephyCubeLog` and `ZephyCubeLog-RP` folders before adding `Essentials` and `Essentials-RP`, because two folders with the same UUID conflict.

Download `Essentials-v2.2.0-BP.mcaddon` (behavior pack) and `Essentials-v2.2.0-RP.mcaddon` (resource pack) from the Releases page and open both. Or install by hand: copy the `Essentials` folder into your world's `behavior_packs` folder and `Essentials-RP` into `resource_packs`, then add each pack's `uuid` and `version` (from its `manifest.json`) to the world's `world_behavior_packs.json` / `world_resource_packs.json`. Needs `@minecraft/server` 2.9.0 and `@minecraft/server-ui` 2.1.0.

## Features (modules)
`/zc:essentials` opens a menu with a switch per module (from the console it lists them); `/zc:essentials <module> on|off` also works (the old name `/zc:logmodules` still works too). Saved in the world. Turning a module off stops new lines of that kind; saved lines stay readable.

| Module | What it logs / does |
| --- | --- |
| Player events (`player`) | join, leave, spawn, respawn, death inventory, dimension change, gamemode change, emotes, effects, lag lines |
| Block events (`blocks`) | block break, place, interact, explosions |
| Entity events (`entities`) | entity interact, hurt, death (player kills), projectile hits, taming, mob farm notes |
| Item events (`items`) | item use, craft, drop, pickup, inventory changes, container take/put, cursor grab/release |
| Redstone events (`redstone`) | levers, buttons, pistons, pressure plates, tripwires, target blocks |
| Staff actions (`staff_audit`) | staff actions sent by AdminTools (`scriptevent zc:audit player\|action\|target\|detail`) |
| Movement samples (`movement`) | throttled movement samples (off in the config by default) |
| Chat messages (`chat`) | chat messages |
| Copy to ContentLog file (`console`) | copy of each line to the server console / ContentLog file (needs `content-log-file-enabled=true`), rate limited per player and event type |
| Chest scanner (`scanner`) | chest scanner: right-click a container to see who opened it, what was taken or put in, and who broke or placed it |
| EnderSee (`endersee`) | staff (operators, or players with the tag `admin`, `moderator`, `mod` or `zc:endersee`) open an online player's ender chest as a normal chest screen and change it: `/zc:endersee [player]`, then press the inventory key. Changes go straight to the player's real ender chest (enchantments, names and shulker contents are kept), and every item taken or put is logged as a STAFF line. If both change the same slot at the same moment, the player's ender chest wins. Offline players cannot be opened |
| InvSee (`invsee`) | staff (operators, or players with the tag `admin`, `moderator`, `mod` or `zc:invsee`) open a player's inventory, armor and off hand and change them; for everyone else the command and the item do nothing: `/zc:invsee [player]`, or use the Inventory Viewer item (`/give @s r4isen1920_invsee:inventory`) and pick a player. InvSee v2.0.0 by r4isen1920, merged; needs the Essentials resource pack for its screen |
| Double doors (`doors`) | opening or closing one half of a double door also opens or closes the other half. Wooden doors only (iron doors stay redstone-only). Sneak while clicking to move one half alone |
| Welcome message (`welcome`) | a player who joins gets `[!] Welcome to <server> server, enjoy your stay!` in chat, followed by up to 10 extra rows you add (rules, Discord link, ...). `/zc:welcome` opens an editor: the server name (default WhitemaneSMP), one field per row (empty a field to remove that row) and an empty field to add a row. Rows can use `&` color codes, e.g. `&e` for yellow |
| Sit (`sit`) | right-click stairs, a bottom slab or a carpet with an empty hand to sit on it; sneak to stand up. Stairs turn you to face away from the high step. One player per seat; the block above has to be free. The seat goes away when you stand up, when the block is broken or changed, or when the module is turned off (everyone sitting stands up) |

## Anti-dupe (modules)
Merged from DupeGuard 1.5.0 and Anti Dupe Bundle by GoodmorningDat, rewritten for this pack. They replace the old "possible dupe" and "impossible stack" hints: dupes are now blocked. All are off by default except `disable_bundles`; turn the others on in `/zc:essentials`. Everything they block is logged in the DUPE category of the viewer (the "Anti-dupe" filter) and sent to operators and `zc_logs` players.

| Module | Default | What it does |
| --- | --- | --- |
| Anti-dupe: bundles in hoppers (`anti_bundle`) | off | Bundles put in hoppers, droppers, dispensers or crafters are removed (bundle hopper dupe). Watched: blocks a player opens while carrying a bundle (2 min), and blocks under bundles lying on the ground |
| Disable bundles (`disable_bundles`) | on | Bundles are disabled: using one is cancelled, and every second a bundle in a player's inventory or off hand is removed and its contents are given back (dropped at their feet if the inventory is full). Crafting a bundle cannot be blocked by a script, but the bundle is removed right away |
| Anti-dupe: hopper loops (`anti_loop`) | off | Hoppers, droppers or dispensers that feed into each other cannot be made: placing a hopper into one that points at it is cancelled; a dropper/dispenser loop pops off; a loop pushed together by a piston pops off (only the moved blocks are checked) |
| Anti-dupe: crash drops (`anti_crash_drop`) | off | Items that spawn within 3 blocks of where a player disconnected, in the 3 seconds around it, are removed (crash drop dupe). Drops from a death there (e.g. a combat-log kill) are kept |
| Anti-dupe: explosion protection (`explosion_protect`) | off | Explosions do not destroy containers: the container and its contents drop intact |
| Anti-dupe: portal protection (`portal_protect`) | off | Items thrown into a Nether portal are given back to the nearest player (portal dupe) |
| Anti-dupe: inventory sync (`inventory_sync`) | off | Strict: remembers what each player carries; on join, items above the last saved count are removed. New items count after 15 seconds |

Other built-in behaviour: on join, every player's name and id are saved as the player's dynamic property `player`, so the BedrockToolChest world editor can identify player entities (merged from "BedrockToolChest - Player Name Tagger" by Rob 'myGen'; always on); farm animals killed in bulk are detected as a mob farm and logging stops there; common mob kills and common blocks are kept out of the console file; a LAG line is logged when TPS drops under 15; every player's inventory is snapshotted so a death can list what they carried.

## Commands
| Command | Who | Use |
| --- | --- | --- |
| `/zc:logs` | operators, or players with the `zc_logs` tag | Open the viewer (pick a day, filter Player/Blocks/Entity/Items/Redstone/Dupe/Staff, search) |
| `/zc:tps` | operators | Show server TPS |
| `/zc:essentials [module] [on\|off]` | operators | Open the modules menu, or turn one module on or off (old name `/zc:logmodules` also works) |
| `/zc:welcome` | operators | Open the welcome message editor (from the console: show the message) |
| `/zc:welcome name "<server name>"` | operators | Change the server name in the welcome message |
| `/zc:welcome add "<text>"` | operators | Add a row at the end of the welcome message |
| `/zc:welcome remove <row>` | operators | Remove an extra row (row 1 is the first row after the welcome line) |
| `/zc:welcome list` | operators | Show the welcome message with row numbers |
| `/zc:endersee [player]` | staff (operators, tags `admin` / `moderator` / `mod` / `zc:endersee`) | Open a player's ender chest to view and edit it (EnderSee); without a player, a menu to pick one |
| `/zc:invsee [player]` | staff (operators, tags `admin` / `moderator` / `mod` / `zc:invsee`) | Open a player's inventory to view and edit it (InvSee); without a player, a menu to pick one |
| `/zc:perms [player]` | operators | Permissions menu for all the add-ons: pick a player, then switch each permission tag on or off (from the console it lists who has what) |

## Items
| Item | Use |
| --- | --- |
| Any item renamed `logs` in an anvil | Use it to open the viewer |
| `zc:chest_scanner` (no recipe: `/give @s zc:chest_scanner`) or any item renamed `scanner` | Right-click a chest, barrel, shulker, hopper, furnace and similar to see its history |
| Inventory Viewer `r4isen1920_invsee:inventory` (no recipe: `/give @s r4isen1920_invsee:inventory`) | Use it (staff only) to pick a player and open their inventory, armor and off hand (InvSee) |

## Tags
| Tag | Effect |
| --- | --- |
| `zc_logs` | Non-operators with this tag can open the viewer and the scanner |

## Permissions menu (`/zc:perms`)
Every permission tag that one of the add-ons reads, in one place. Turning one on adds the tag; turning it off removes the tag and also clears its bit in the AdminTools bitmask tag `zc:p.<hex>` where it has one.

| Permission | Tag | AdminTools bit | Add-on |
| --- | --- | --- | --- |
| Open the logs viewer and chest scanner | `zc_logs` | none | Essentials |
| Use EnderSee (also allowed by the tags `admin`, `moderator`, `mod` and by operator permission) | `zc:endersee` | none | Essentials |
| Use InvSee (also allowed by the tags `admin`, `moderator`, `mod` and by operator permission) | `zc:invsee` | none | Essentials |
| Cross the world border | `zc:border_bypass` | 8 | Border |
| Low-TPS and mob cap alerts | `zc:lag_alert` | 10 | Clearlag |
| Never combat tagged | `zc:combat_bypass` | none | Combatlog |
| Can hit and be hit on PvE days | `zc:pvpday_bypass` | none | Combatlog |

## Storage
World properties `zclogs:index`, `zclogs:<day>:<n>` (log pages), `zclog:modules`, `zclog:server_name` (welcome message server name), `zclog:welcome_rows` (extra welcome rows). The keys keep their old names so existing logs and settings carry over.

## Notes

- Times use UTC+8 by default; change `timezoneOffsetHours` at the top of `scripts/main.js`.
- To also get readable lines in the ContentLog file, set `content-log-file-enabled=true` in `server.properties`.
- Logs are kept for 7 days (`keepDays`).

## License

MIT, see `LICENSE` (original author: iHarvs, @iharvs).
