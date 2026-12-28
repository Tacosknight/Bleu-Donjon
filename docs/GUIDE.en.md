# Full guide

[Home](../README.en.md) · [Français](GUIDE.md) · [Operations and security](OPERATIONS.md#english)

## First game

On the home page, “Try an example game” creates “The Blue Dungeon” with you as its GM. A six-step guide on the map shows the basics. **Show** centres the map or highlights the button to use, **Skip** moves on, and each step ticks itself once done. A closed guide comes back from the Campaign menu, “GM guide”. The scenario is in the Journal, for your eyes only. Under “Other example games”: “The Ferry Bell”, an investigation with almost no fighting, and “The Lighthouse in the Mist”, two scenes with ambushes. Each has its own guide.

## Features

* **Old-School Module Look:** The interface borrows from the blue dungeon plans printed inside 1980s adventure modules: plan blue, white and ink, flat colours, Federo and Hanken Grotesk. Mustard marks the GM and the active turn, nothing else. Styles, fonts and icons are served locally, with no build step.
* **Hero Forge & Party Ledger:** 10 ancestries, 6 classes, 20-point buy or server-rolled valid spread, origin titles, custom color signatures, and real-time vital tracking.
* **Tavern Chat & Polyhedral Dice:** Real-time roleplay ledger, polyhedral runic dice (d4 to d100), rolls for players and GM alike, cinematic critical animations, compound formulas (`/roll 2d20kh1+5`, `1d20+1d4+2`), saved rolls, public, private or blind rolls, and whispers (`/w name message`).
* **Shared Initiative:** Heroes and creatures (own modifier) share one persistent order; the GM can edit, reorder, step back, or end combat. Right-click a token to edit HP, name, size, or art, lock it, or duplicate it.
* **Campaign Settings & GM Notes:** The GM can switch off speed limits, traps, damage, and vision separately, pause player movement, hide creature HP, and pin notes that never reach players.
* **Tactical Battlemap Canvas:** Free exploration outside combat, unrestricted GM moves (hold `Shift` to cross walls), per-scene grid (free or snapped, custom unit, three diagonal rules, calibrated on the image), GM undo (`Ctrl + Z`), direct trajectory ghost pathing, bounded movement radius, manual turn confirmation, and cursor-centered zoom.
* **Dynamic Lighting & Fog of War:** Day/Night cycle (at night the GM's map dims slightly outside the lights, hiding nothing), hero torches (12 m), adjustable light sources, raycasted obstacle shadows, and persistent fog exploration.
* **Walls, Chasms & Doors:** Stone walls (blocking line of sight and movement), chasms and windows (blocking movement, open sight), and interactable doors with key locking.
* **Difficult Terrains & Hazards:** Mud, deep water, webs (-50% speed), fire, poison, and corrosive acid surfaces with one-click clearing.
* **Traps & Secrets:** Pit traps, bear snares, poison darts, secret passages, passive perception checks, and trigger warnings.
* **Conditions Tracker:** Blinded (blackout vision), Restrained, Asleep, Prone, Burning, Poisoned, and Invisible (client-side transparency) with round tracking.
* **Multi-Level Scenes & Teleporters:** 100% local map loading from PC, Universal VTT import (`.dd2vtt`, `.uvtt`: image, walls, doors, lights), starting view, instant scene preloading, and interactable teleporters/stairs connecting dungeon floors.
* **Anchored Keyboard Shortcuts Panel:** Collapsible right-hand panel with dedicated Player and GM tabs, on-screen trigger feedback, and full battlemap keybindings.
* **Phone, Tablet & Keyboard:** Drag your token, pan, pinch to zoom, long-press to ping or edit. On phones, a bottom tab gathers hero, turn, dice and chat. Arrow keys move a token, and a text list describes the map. Text size, contrast and screen-reader announcements are built in.
* **X-Card:** Anyone can ask the table to stop or change the subject, anonymously.
* **Shared Library & Journal:** One GM library across campaigns (creatures, props, notes, maps, images) with folders, tags and search (a creature placed again arrives at full HP, with no conditions); journal pages with per-player rights, links between pages and tokens, and private GM notes; show an image to all or some; tokens visible to chosen players only.
* **Simple Triggers:** Entering a zone sends a message, moves a door, teleports the token, or reveals something. No code, invisible to players.
* **GM's Second Device:** Pair a phone by QR code under the same identity; one-time code, removable device.
* **Sheets for Any Simple Game:** Built-in classic, generic and minimal 5E templates, or build your own without code: text, numbers, counters, checkboxes, lists, computed values, portrait, and rolls that read the sheet. Players edit their own sheet, share it or print it. NPC roster with tokens. Templates export as documented JSON.
* **Sounds & Music:** The GM uploads music and sound effects, then plays them from a phone, to the whole table or the table screen only. Everyone sets their own volume or mutes. Playlists loop or shuffle, with adjustable crossfades.
* **Scene Mood:** Each scene can carry a playlist, a light setting and animated weather. The GM switches scenes from a phone and the table screen follows, with a fade to black and the place name. Everyone can turn animations off.
* **Brick-Built Spells & Living Tokens:** Combine a shape (20), a matter (24) and an ending (18), or start from one of twenty known spells, aim by finger, mouse or keyboard, and the whole table sees it. “Stays on the map” keeps a web, wall or guardians in place for 1 to 20 rounds; the GM or its caster can remove it, and the GM can move it or turn a wall. A spell can require concentration: one at a time per caster, a check with its DC shown when the caster is hurt, and an automatic end at 0 HP, asleep or off the map. Purely visual: never changes rules or results. Lost hit points show a hit, heavier from 40% of the total when HP bars are shown; healing, conditions and falls each have their own sign. Tokens glide and doors swing. The “Aa” button sets effect intensity, map shake (off by default) and “No flashes of light” for this device only.
* **Shapeshifting:** The GM turns any token into a 5E creature, an NPC from the collection or a custom form with its own look, size and hit points. Damage hits the form first; at 0 the token returns to its own form. Players may take the forms the GM allows on their hero's sheet. A disguised creature's true identity is never sent to players.
* **Heroes Made by the GM:** The GM uses the same form as the players, then assigns the hero to one of them or keeps it for later.
* **Boss Fights:** Six ready-to-run bosses, a dragon, a stone guardian, a briar witch, an hourglass lich, a minotaur and a hydra, with thirty-three animated attacks, two phases, three difficulty levels and a ready-made arena each. Major attacks are announced one turn ahead: threatened squares are hatched on every screen, walls and shelters protect. The witch sows buds and the lich leaves echoes that strike on the next turn, unless an adjacent hero destroys them, no roll needed. The minotaur's charge can be stopped by a post, which leaves it staggered; the hydra's three heads have their own hit points and grow back once unless the stump is neutralised. Each hero's die rolls by itself above their token; the GM settles the hit points lost. “My bosses” builds your own, from scratch or from a copy: one to three phases, up to twelve attacks, saved in the library and shared as a file. Players see a bar without numbers unless the campaign shows creature hit points.
* **Monster Attacks:** At least three attacks for each of the 330 5E creatures; those written for Bleu Donjon are marked “added”. “Create an attack” or “Copy” adds up to eight of your own per monster, with a live preview; they can be kept in the library or shared as a file. During combat, the GM clicks a monster, picks an attack, clicks a hero and it goes off. The hero's defence die rolls by itself above the token; on a hit, a small panel lets the GM settle the lost hit points. Charged attacks show a “!” and go off at the start of the monster's next turn. When a player attacks an enemy, the same panel opens with the enemy, its AC and the damage rolled. Players never receive the monster's numbers or the name of a charging attack.
* **Room Assembly:** “Assemble a location” snaps twelve ready-made rooms together on a four by four board. Neighbouring rooms connect by themselves; each side can be closed, open, a door or a locked door. “Create the scene” builds the picture, walls, doors and lights; “Add to the open scene” drops the rooms on the current map, and one undo removes them. Room names, plan and notes stay with the GM.
* **Spell Sandbox:** “Try the spells” on the home page, no table needed. Drag your token, tap the motionless enemy and the chosen spell goes off. Your spells stay in this browser; “Export”, then “Import a spell” on a sheet, brings them into a game.
* **Lockpicking:** Angle the pick, hold to turn, let go before it snaps. Three tries, five difficulties, doors or chests, and a dice alternative. The right angle never leaves the server.
* **Random Tables & Slot Machine:** One result per line, equal odds or ranges (`1-3: nothing`), dice in the text, and links to other tables. The GM draws in secret, then shows the result: a slot machine spins on every screen and prints it on a ticket. Players never receive the other results.
* **Multi-Token Actions:** The GM frames, taps or ticks several tokens to move, damage, heal, mark, hide, delete or copy them, even into another scene. One undo reverts the whole action. `Shift + S`, `Shift + drag`, `Ctrl + C`, `Ctrl + V`, `Delete`.
* **English & French:** Each device picks its own language, from the browser at first, then from the home page link or the “Aa” button. One table can mix both: menus, errors and game announcements are translated on each device, never what players write.
* **5E Content:** 330 creatures, 339 spells and 414 items from the SRD 5.2.1, in English and French. Search, filter, then place up to 20 tokens with hit points, initiative and a filled-in sheet whose attacks roll in one tap. Players browse spells and items and add them to their own hero. The 5E sheet works out armour class from what is worn, keeps spell slots by class and level, and adds the extra dice when a spell is cast with a higher slot.
* **3D Rune Dice:** Carved stone dice with real physics, in ten materials (stone, ember, ice, lightning, brambles, carved bone, starry glass, forged metal, wood and moss, mother-of-pearl), and five optional dice trays (tavern felt, rune slab, old map, ship's deck, night altar). The whole table sees the thrower's dice and tray; private and hidden rolls stay neutral and silent. Players can shake their phone to charge a throw (HTTPS required; rubbing the dice works everywhere). The server always draws the result.
* **Images on the Map:** The GM drops an image on the scene, then moves, resizes, rotates, hides or deletes it in place.
* **Investigation Board (Detective Wall):** Shared conspiracy pinboard with clue cards, evidence linking red strings, and PC image uploads.
* **Chalk Drawing & Animated Pings:** Freehand drawing with 7 colors, 3 stroke widths, ephemeral (5s fade) or permanent mode, eraser tool, and animated pings (`Alt + Click` or `I`).
* **Sandbox Freeform Props & NPCs:** Deposit chests, altars, levers, corpses, or books with PC images; 2m range check; revealable secret documents; linked door toggles; and direct chat improvisation.
* **Requests to the GM & Counted Actions:** Anything a player gains (item, power, healing, ability score, attack) waits for the GM, who sees the value before and after, then accepts or refuses, on the phone too. Spending stays free. A new sheet is filled in freely, sent to the GM, then locked; “Reopen the sheet” serves for level-ups. In combat, the first attack or spell takes the action, the next one the bonus action, and anything more is a request; outside their turn, it becomes a reaction, one per round. The GM clicks the counter to give an action back, and sets “Attacks per action” on each hero. Two campaign settings turn all of this off.

## Security and Anti-Tamper
- **Server Authority:** All vitals, inventory items, dice math, and fog exploration are verified on Node.js.
- **Role Verification:** GM-exclusive actions check session memory on every socket event.
- **Debounced Persistence:** Disk writes are debounced and limited to the campaign that changed, with automatic backups, a trash folder and ZIP archives including images.

## Architecture

A Node.js server (Express 5, Socket.io) is authoritative. The browser only receives what its role may see. Plain JavaScript and CSS, no build step.

| Folder | Contents |
| :--- | :--- |
| `src/sockets/` | Live commands: map, dice, sheets, sounds, spells, locks |
| `src/rules/` | Pure rules: dice, fog, movement, triggers, locks |
| `src/security/` | Permissions, and the filter on everything sent to each device |
| `src/state/`, `src/persistence/` | Campaign state, disk writes, migrations |
| `src/services/`, `src/routes/` | Images, sounds, archives, library, sign-in |
| `public/js/` | `app.js` (core, loaded first), `map-*.js` (map), `network.js` (network); `features/` by feature; `shared/` used by both sides |
| `public/js/i18n/` | English texts; the French text in the code is the key |
| `public/css/` | Colours, components, screens |
| `data/` | Campaigns, images, sounds, library, trash |
