<p align="center">
  <img src="docs/images/cover-en.webp" alt="Bleu Donjon: your roleplaying table, on your own computer. A blue and white dungeon plan with three heroes, a chest and a spider." width="100%">
</p>

<p align="center">
  <a href="https://github.com/Tacosknight/Bleu-Donjon/actions/workflows/ci.yml"><img src="https://github.com/Tacosknight/Bleu-Donjon/actions/workflows/ci.yml/badge.svg?branch=main" alt="Test status"></a>
  <img src="https://img.shields.io/badge/version-2.14.0-1f5f8b" alt="Version 2.14.0">
  <img src="https://img.shields.io/badge/Node.js-20.9%2B-1f5f8b" alt="Node.js 20.9 or later">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-ISC-1f5f8b" alt="ISC license"></a>
</p>

<p align="center">
  <a href="README.md">Français</a> · <b>English</b>
</p>

<h3 align="center">A free, lightweight virtual tabletop that you host yourself.</h3>

<p align="center">
  The game master (GM) starts the server and sends a link.<br>
  Players open it in their browser, on a phone or a computer. They install nothing.<br>
  <i>English or French, chosen on each device.</i>
</p>

<p align="center">
  <a href="#play-in-three-steps"><b>Play in three steps</b></a> · <a href="#what-you-can-do"><b>Features</b></a> · <a href="docs/GUIDE.en.md"><b>Full guide</b></a> · <a href="CHANGELOG.md"><b>Changelog (French)</b></a>
</p>

<br>

<p align="center">
  <img src="docs/images/sort.webp" alt="On the map, the mage Ysolde casts a fireball. It crosses the room and explodes on a skeleton, which falls." width="100%">
</p>

<p align="center"><i>A spell built by a player, seen by the whole table.</i></p>

A shape, a matter, an ending: everyone builds their own, with no code.

<table>
  <tr>
    <td width="50%" align="center"><img src="docs/images/sort-givre.webp" alt="A cone of ice bursts from Ysolde and traps two skeletons in a ring of frost." width="100%"><br><b>Frost breath</b><br><sub>Cone + ice + snare</sub></td>
    <td width="50%" align="center"><img src="docs/images/sort-foudre.webp" alt="A bolt crosses the room and strikes a skeleton, which falls." width="100%"><br><b>Lightning lance</b><br><sub>Ray + lightning + explosion</sub></td>
  </tr>
  <tr>
    <td width="50%" align="center"><img src="docs/images/sort-invocation.webp" alt="A circle of purple runes opens, then a spectral wolf appears at its centre." width="100%"><br><b>Call of the wolf</b><br><sub>Circle + arcane + summoning</sub></td>
    <td width="50%" align="center"><img src="docs/images/sort-ombre.webp" alt="Ysolde vanishes in black smoke and reappears behind a skeleton." width="100%"><br><b>Shadow step</b><br><sub>Teleport + shadow + vanishing</sub></td>
  </tr>
</table>

The spell is an animation: damage, creatures and movement are still decided at the table.

## Everyone sees only what they should

The server sends each player only what their hero can discover. Here, a giant spider waits behind the wall: it appears on the GM's screen alone.

<table>
  <tr>
    <td width="50%"><img src="docs/images/vue-mj.webp" alt="GM screen: the whole map, the turn order and a giant spider hidden behind a wall."></td>
    <td width="50%"><img src="docs/images/vue-joueur.webp" alt="A player's screen at the same moment: only lit rooms appear, with no spider."></td>
  </tr>
  <tr>
    <td align="center"><b>The GM</b> sees the whole dungeon</td>
    <td align="center"><b>The player</b> sees what is lit and in view</td>
  </tr>
</table>

## A phone is a real seat at the table

Move your token, roll dice, aim a spell, pick a lock: everything works by touch. The GM can also run the game from a phone and keep secrets off the shared screen.

<p align="center">
  <img src="docs/images/telephones.webp" alt="Three phones: turn order and dice, a spell being aimed by touch, a lock to pick." width="92%">
</p>

## Dice you want to roll

Carved dice that roll, bounce and knock together. Everyone picks one of ten materials and one of five dice trays, seen by the whole table, and can shake their phone to charge the throw. The server always draws the result.

<p align="center">
  <img src="docs/images/des.webp" alt="Five 3D dice rolls: stone, ember, ice, lightning and brambles." width="100%">
  <img src="docs/images/plateaux.webp" alt="Five dice trays: carved bone on the night altar, starry glass on tavern felt, forged metal on the rune slab, wood and moss on the old map, mother-of-pearl on the ship's deck." width="100%">
</p>

<p align="center"><i>Stone, Ember, Ice, Lightning, Brambles.</i></p>

## What you can do

| To | Your tools |
| :--- | :--- |
| **Explore** | Walls, doors, windows, lights, torches, fog, traps, teleporters, Universal VTT map import |
| **Fight** | Shared initiative, conditions, movement range, hazard zones, tokens that react to hits |
| **Play a role** | Built-in sheets or your own without code, rolls linked to the sheet, brick-built spells |
| **Set the scene** | Music, sound effects, animated weather, transitions, a slot machine for table draws, a table screen for the TV |
| **Investigate** | Shared journal, clue board, images to show, chests and locks to pick |
| **Prepare** | 330 creatures, 339 spells and 414 items for 5E, ready to place or to drag onto a sheet with their rolls, armour class and spell slots worked out, encounters rated and placed in one go, one library for all campaigns, random tables, NPC roster, triggers, multi-token actions, undo, automatic backups |

Every feature is described in the [full guide](docs/GUIDE.en.md).

## Play in three steps

Nothing to install first: on its first start, Bleu Donjon downloads what it needs into its own folder.

**1. Download the project**

[Download the ZIP](https://github.com/Tacosknight/Bleu-Donjon/archive/refs/heads/main.zip), then unzip it.

**2. Start it**

- **Windows:** double-click `start.bat`. If Windows shows a warning, click **More info**, then **Run anyway**.
- **macOS:** double-click `start.command`. If it is blocked, allow it in System Settings, Privacy & Security, **Open Anyway**.
- **Linux:** in the project folder, run:

```bash
bash start.sh
```

Your browser opens `http://localhost:3000`. Click **Try an example game** to explore a ready-made dungeon, or tick **Create this table and be its GM** to start from scratch. Keep the black window open during the game.

**3. Invite your players**

Click **Campaign**, then **Invite**, and send the link. It works once and expires after 24 hours.

- **Same Wi-Fi:** it works right away. Allow Node.js through the firewall if asked.
- **Remote play:** first click **Campaign**, **Play over the Internet**. Your players install nothing Prefer not to use a public relay? See the [step-by-step guide, in French](docs/JOUER-ENSEMBLE.md).

<details>
<summary><b>With Docker</b></summary>
<br>

```bash
docker compose up -d --build
```

The table is at `http://localhost:3000` and your campaigns live in a volume.

</details>

<details>
<summary><b>By hand, for development</b></summary>
<br>

```bash
npm install
```

```bash
npm run dev
```

Server tests:

```bash
npm test
```

Browser tests:

```bash
npm run test:e2e
```

Settings (port, data folder, allowed addresses) are in [`.env.example`](.env.example).

</details>

## Made for every table

- **At home:** campaigns, images and sounds stay on your computer. A local table works without Internet.
- **Up to twelve players,** plus co-GMs, observers and a table screen.
- **Touch, mouse or keyboard,** with larger text, stronger contrast, screen-reader announcements and animations you can turn off.
- **X-Card:** anyone can ask for a pause or a change of subject without being named.

**Good to know:** wall outlines are sent to players' browsers to compute vision. A very technical player could recover the floor plan, but not hidden creatures or GM notes.

## Documentation

| Document | What for |
| :--- | :--- |
| [Full guide](docs/GUIDE.en.md) | Every feature, and the architecture |
| [Operations and security](docs/OPERATIONS.md#english) | Hosting, backups, migration |
| [Sheet templates (French)](docs/MODELES-DE-FICHE.md) | Build your game's sheet |

A bug, an idea? [Open an issue](https://github.com/Tacosknight/Bleu-Donjon/issues).

## Licences

The code is under the [ISC](LICENSE) license. 5E compatible.

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

---

<p align="center">
  <a href="LICENSE">ISC</a> license. Icons from <a href="https://game-icons.net">Game-icons.net</a>, <a href="https://creativecommons.org/licenses/by/3.0/">CC BY 3.0</a>.<br>
  Federo and Hanken Grotesk fonts, <a href="public/fonts/LICENSES.txt">SIL OFL 1.1</a>.<br>
  <sub>The project was called Foundry Lite until v1.8. It is not affiliated with Foundry VTT.</sub>
</p>
