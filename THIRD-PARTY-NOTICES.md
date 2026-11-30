# Third-Party Notices

poke-battle is licensed under the GNU Affero General Public License v3.0 only
(`AGPL-3.0-only`, see [`LICENSE`](LICENSE)).

The distributed plugin is `dist/poke-battle.js`. Sections 1 and 2 identify bundled works and runtime assets; section 3 lists build tools.

Upstream revisions used for the build:

| Upstream | Revision |
|---|---|
| Pokémon Showdown (`smogon/pokemon-showdown`) | `c0845f33d381402dfcb18ce324c20a94f18af075` (package 0.11.11) |
| PokeRogue (`pagefaultgames/pokerogue`) | `7d7da4a829258b19e3f1615185fc6dd4d3d815f7` |
| PokeRogue assets (`pagefaultgames/pokerogue-assets`) | `37789817134f881da0a038af21991ccc93a66372` |
| PokeRogue locales (`pagefaultgames/pokerogue-locales`) | `485b48ebcd11b962b303875b9776fad9a844b6f7` |
| PokéAPI (`PokeAPI/pokeapi`, CSV data) | `2bf639e5572812a67d2b94903fdcb9d095f5aeb2` |
| PKHeX (`kwsch/PKHeX`, location name text only) | `6c9583883c7551ac74a4b74180cead249d4277b8` |
| Phaser (npm `phaser`) | 3.90.0 |
| eventemitter3 (npm, dependency of Phaser) | 5.0.4 |
| ts-chacha20 (npm, dependency of Pokémon Showdown) | 1.2.0 |
| Galmuri (npm `galmuri`) | 2.40.3 |

---

## 1. Included in `dist/poke-battle.js`

### 1.1 Pokémon Showdown — MIT

- Source: https://github.com/smogon/pokemon-showdown
- Copyright (c) 2011-2026 Guangcong Luo and other contributors http://pokemonshowdown.com/
- License: MIT (text in [Appendix A](#a1-pokémon-showdown)); upstream file `LICENSE`.
- What is included: the battle simulator (`dist/sim/`, `dist/lib/`) and its data tables
  (`dist/data/`, including the `champions` mod chain), adapted for the browser at build time by
  `build/showdown.mjs` (file-system access replaced by static imports, server-only formats,
  random-team generation and text files left out, some fields unused by battles dropped from the
  data tables). The list of trainer sprite names in `server/chat-commands/avatars.tsx` is read
  by `tools/build-named-trainers.mjs` to build `data/named-trainers.json`. The learnsets are not
  bundled; tables derived from them are (`data/levelup.json` and the older generations' lists in
  `data/levelup-past.json` by `tools/build-levelup.mjs`, and
  `data/learnable.json` - which moves each species can learn - by `tools/build-learnable.mjs`).

### 1.2 ts-chacha20 — MIT (file header: BSD-3-Clause)

- Source: https://github.com/hscrypt/ts-chacha20 (npm `ts-chacha20`), bundled because Pokémon
  Showdown's PRNG (`sim/prng.js`) requires it.
- Package `LICENSE`: MIT, Copyright (c) 2017 Mykola Bubelich.
- The bundled file `build/src/chacha20.js` carries a BSD-3-Clause header,
  Copyright (c) 2017, Bubelich Mykola. Both texts are in [Appendix A](#a2-ts-chacha20).

### 1.3 Phaser — MIT

- Source: https://github.com/phaserjs/phaser
- Copyright (c) 2024 Richard Davey, Phaser Studio Inc. (individual source files also name
  Photon Storm Ltd. and other contributors as authors).
- License: MIT (text in [Appendix A](#a3-phaser)).
- What is included: a partial build of `phaser/src` (see `phaserSlim` in `build/plugins.mjs`;
  physics, tilemaps, loader, sound and the canvas renderer are left out).
- Phaser source files included in the bundle that carry their own notices:
  - `src/geom/polygon/Earcut.js` — based on Earcut, ISC License, Copyright (c) 2016, Mapbox
    ([Appendix A](#a4-earcut-in-phaser)).
  - `src/geom/polygon/Simplify.js` — based on Simplify.js, BSD-2-Clause,
    Copyright (c) 2017, Vladimir Agafonkin ([Appendix A](#a5-simplifyjs-in-phaser)).

### 1.4 eventemitter3 — MIT

- Source: https://github.com/primus/eventemitter3 (dependency of Phaser)
- Copyright (c) 2014 Arnout Kazemier
- License: MIT (text in [Appendix A](#a6-eventemitter3)).

### 1.5 PokeRogue code — AGPL-3.0-only

- Source: https://github.com/pagefaultgames/pokerogue
- Copyright 2024-2026 Pagefault Games (per upstream `REUSE.toml`).
- License: AGPL-3.0-only, the same license as this project ([`LICENSE`](LICENSE)).
- Functions and blocks from PokeRogue's battle scene, UI handlers, phases, battle animation
  player and enemy AI were translated to JavaScript and modified. Every such file starts with
  `// from pokerogue <upstream path> @ 7d7da4a8 (AGPL-3.0-only)`; at this revision these are
  37 files in `view/`, 3 in `ai/`, and 6 build-time extractors in `tools/` (the extractors
  are not part of the plugin file, only their output tables are).
- [`view/LICENSE-NOTE.md`](view/LICENSE-NOTE.md) (Korean) lists, file by file, which upstream
  file each piece comes from and what was changed.

### 1.6 Data from PokeRogue, PokeRogue assets and PokeRogue locales

These are embedded as generated modules (`embedded:anims`, `embedded:view`,
`embedded:pokerogue-boxes`, and tables under `data/`, `director/`, `ai/`).

| Data | Upstream files | License (per upstream `REUSE.toml` / `LICENSE`) |
|---|---|---|
| Move animation data (928 files, re-encoded by `view/anims/codec.js` and gzip-compressed) | assets `battle-anims/*.json` | see below |
| Texture atlas frame data (UI, status/type labels, party icons, trainers, animated arenas) and tables derived from it (`data/pokerogue-boxes.json`, `data/pokerogue-sprite-map.json`, `view/sprites/pokerogue-still.json`, `data/bag-icons.json`) | assets `images/**/*.json` | AGPL-3.0-only, Copyright 2024-2026 Pagefault Games ("JSONs created via our own tooling"). 7 trainer atlases (`player_{m,f}_2`, `player_{m,f}_alternate`, `halloween_rival_{m,f}`, `jacinthe_holo`) carry no annotation upstream. |
| Music loop points and track lists (`data/bgm.json`), cry table (`data/pokerogue-cries.json`) | assets `biome-bgm-loop-points.json`, PokeRogue `src/` | AGPL-3.0-only |
| Korean battle text, names, natures, ability/move descriptions, biome and trainer names (`director/text-*.json`, `data/names/*.json`, `data/story-names.json`, `data/named-trainers.json`); `director/text-move-gens-*.json` and `director/text-ability-gens-*.json` hold the move and ability descriptions edited for other generations' battles, including generation 9 and Champions battles where the locale text does not fit them, after Pokémon Showdown's per-generation notes (`data/text/moves.ts`, `data/text/abilities.ts`, MIT, section 1.1) | locales `ko/*.json`, `en/*.json` | AGPL-3.0-only (locales `LICENSE`) |
| Enemy AI move scores (`ai/pokerogue-moves.json`), growth rates, bag/item data | PokeRogue `src/` | AGPL-3.0-only |

Move animation data, by upstream `battle-anims/REUSE.toml`:

- 785 files: **LicenseRef-POKEMON-REBORN**, The Pokémon Reborn Team
  (https://www.rebornevo.com/). Terms (https://www.rebornevo.com/pr/gamefaq/#borrow): "As long
  as you credit for anything used per any specifics in the Readme, you can borrow whatever you
  need as long as they are not used for the purpose of spreading hate and intolerance." The
  Reborn README credits these animators: Smeargletail, Mde2001, Autumn, VulpesDraconis,
  Amethyst, Crim, andracass, Koyoss, Jan; and notes that battle animations are shared between
  Pokémon Reborn, Rejuvenation and Desolation. Full text: upstream
  `LICENSES/LicenseRef-POKEMON-REBORN.txt` in pokerogue-assets.
- 49 files: **CC-BY-NC-SA-4.0** (https://creativecommons.org/licenses/by-nc-sa/4.0/),
  Gen 8 Animation Project, StCooler, DarrylBD99, WolfPP, ardicoozer, riddlemeree, Drake Baku:
  apple-acid, astral-barrage, aura-wheel, baddy-bad, behemoth-bash, behemoth-blade, bolt-beak,
  common-thunder-cage, core-enforcer, decorate, doom-desire, double-iron-bash, dragon-darts,
  dragon-energy, drum-beating, eerie-spell, expanding-force, false-surrender, fiery-wrath,
  first-impression, fleur-cannon, freezing-glare, fusion-bolt, glacial-lance, grav-apple,
  hold-hands, lands-wrath, lumina-crash, meteor-beam, misty-explosion, moongeist-beam,
  no-retreat, oblivion-wing, obstruct, precipice-blades, pyro-ball, scale-shot, solar-blade,
  spin-out, steel-roller, stone-axe, stuff-cheeks, sunsteel-strike, surging-strikes,
  syrup-bomb, tar-shot, teatime, thunder-cage, triple-axel. The re-encoding by this project is a
  modification of these files.
- The remaining 94 files: AGPL-3.0-only, Copyright 2024-2026 Pagefault Games.

### 1.7 PokéAPI data — BSD-3-Clause

- Source: https://github.com/PokeAPI/pokeapi (`data/v2/csv`), stored in `data/sources/pokeapi/`.
- Copyright (c) © 2013–2023 Paul Hallett and PokéAPI contributors
  (https://github.com/PokeAPI/pokeapi#contributing). Pokémon and Pokémon character names are
  trademarks of Nintendo.
- License: BSD-3-Clause ([Appendix A](#a7-pokéapi); also `data/sources/pokeapi/LICENSE.md`).
- What is included: Korean names, capture rates, effort values, the TM/HM/TR numbers of each region's
  game (with the version group table that names those games) and Korean item descriptions, as converted
  into `data/names/*.json`, `data/catch-rates.json`, `data/exp.json` and `data/items-outside.json`; the
  fishing encounter tables (`encounters.csv` rows of the rod
  and fishing-spot methods, their slots, conditions, locations and English location names —
  stored, trimmed, in `data/sources/fishing/`), as converted into `data/fishing.json` by
  `tools/build-fishing.mjs`; the wild zone's land encounter tables (`encounters.csv` rows of the land
  methods of one game set per region, with their conditions — stored, trimmed, in `data/sources/zone/`),
  as converted into `data/zone.json` by `tools/build-zone.mjs`; item prices and the first generation each shop item appears in
  (`items.csv`, `item_game_indices.csv`), in `data/shop.json`.

### 1.7.1 PKHeX location names — game text, names only

- Source: https://github.com/kwsch/PKHeX at `6c9583883c7551ac74a4b74180cead249d4277b8`,
  `PKHeX.Core/Resources/text/locations/` (the English and Korean location text of the main-series
  games), stored in `data/sources/fishing/pkhex/`.
- License: the PKHeX repository is GPL-3.0 (https://github.com/kwsch/PKHeX/blob/master/LICENSE).
  Only these text files are used — the games' own place names (official English and Korean
  spellings, the same line in both files) — to give the fishing and wild zone places their Korean names in
  `data/fishing.json` and `data/zone.json`. No PKHeX code is used. Pokémon place names are trademarks of Nintendo /
  Creatures Inc. / GAME FREAK inc.
- Also used, **in the plugin file** since 0.1.1: PKHeX's wild encounter
  tables at the same revision (`PKHeX.Core/Resources/legality/wild/` — Omega Ruby / Alpha Sapphire,
  Brilliant Diamond / Shining Pearl, Scarlet / Violet and Legends: Z-A; tables taken from the games), decoded by
  this project's own `tools/build-encounters.mjs` (no PKHeX code) into `data/sources/encounters-*/slots.csv`
  and `data/encounters.json`, with more of the same location text (Let's Go, BDSP, Z-A) in
  `data/sources/encounters-*/`. GPL-3.0 material may be combined with this project's AGPL-3.0-only
  (section 13 of each license). The Let's Go rows of that table come from PokéAPI (section 1.7, `encounters.csv`
  at the same revision, stored trimmed in `data/sources/encounters-lgpe/`).
  `tools/build-zone.mjs` reads `data/encounters.json` into the wild zone tables of `data/zone.json`, which the
  plugin includes (the wild zone card of those games).

### 1.8 Fonts (embedded as base64)

- **PkbPixel** — a subset of **Galmuri11** (Galmuri 2.40.3, https://github.com/quiple/galmuri),
  Copyright (c) 2019–2025 Lee Minseo (quiple@quiple.dev), licensed under the
  **SIL Open Font License 1.1**. Full license text: [`data/fonts/OFL-Galmuri11.txt`](data/fonts/OFL-Galmuri11.txt)
  (identical to upstream `LICENSE.txt`). The subset (`data/fonts/galmuri11.woff2`, made by
  `tools/build-font.mjs`) keeps only the glyphs used and is renamed `PkbPixel`; its name table
  keeps the copyright and license entries. **Modified glyphs:** the outlines (and advance
  widths, kept at 12 px) of ♂ U+2642 and ♀ U+2640 are replaced with our own pixel drawings
  (`view/gender-mark.js` `GENDER_MARK`, drawn in the mainline games' style — ♂ with a
  diagonal arrow); every other glyph is unchanged. This makes the subset a Modified Version
  under the OFL: it stays under the SIL Open Font License 1.1, keeps the copyright notice and
  the license, and is not sold by itself; it does not use the name "Galmuri" (renamed
  `PkbPixel`, see above).
- **BattleViewEmerald** — a subset of **Pokémon Emerald Pro** (`fonts/pokemon-emerald-pro.ttf`
  in PokeRogue assets), Copyright crystalwalrein 2013, made with FontStruct, licensed under
  **CC BY-SA 3.0** (http://creativecommons.org/licenses/by-sa/3.0/). The subset
  (`data/fonts/emerald-ko.woff2`, made by `tools/build-font.mjs`) keeps ASCII, all Hangul
  syllables and the other characters used, drops the unused `rtla` layout table, and keeps the
  glyph outlines, hinting and the full name table — **except two modified glyphs:** the
  outlines of ♂ U+2642 and ♀ U+2640 (and ♂'s advance width, 6 → 9 px) are replaced with our
  own pixel drawings on the font's 16-pixel em (`view/gender-mark.js` `GENDER_MARK_BATTLE`,
  drawn in the mainline games' style — ♂ with a diagonal arrow). The subset, with these
  changes, is an adaptation distributed under the same license (CC BY-SA 3.0, ShareAlike)
  with this attribution and this note of the changes.

### 1.9 PlayNav — MIT

- Source: https://github.com/poooooby/PlayNav (revision `7f1b4dcb8ca1cc85180272c165842374924f1564`)
- Copyright (c) 2026 poooooby
- License: MIT (text in [Appendix A](#a8-playnav)); upstream file `LICENSE`.
- What is included: the petting screen's rules and motions, rewritten in JavaScript —
  the timing numbers of `data/amie_rules.lua` and the logic of `src/amie/session.lua` and
  `src/amie/play.lua` (stroking, the hit, the high five, the wake and dozing off; the breathing,
  hops, flinch and reward motions; feeding in bites, the bites-per-species and non-eater lists of
  `data/amie_rules.lua` PUFF / NON_EATERS), the Poke Puff catalogue of `src/amie/rules.lua`, and the
  minigame rules of `src/amie/games/common.lua` (star thresholds, prizes), `berry_picker.lua`,
  `head_it.lua` with `data/head_it_rules.lua` (plain, crush, purple and giant balls) and `tile_puzzle.lua`, in `story/amie.mjs`,
  `story/amie-games.mjs`, `view/amie.js` and `view/amie-games.js`. No PlayNav pictures, sounds,
  layouts or per-species spot tables are included; the screen's pictures are drawn in code
  (`view/amie-art.js`).
- Also included: Super Training's Core Training rules, rewritten in JavaScript — the training bag
  numbers and Effort-o-Meter steps of `data/training_rules.lua` (LIMITS, BAGS, METER, CORE) and the
  logic of `src/training/rules.lua`, `src/training/session.lua` (punches, a bag bursting, resting and
  the second wind, the effect and Soothing bags, the blank bag's finds and their odds),
  `src/training/core_app.lua` and `src/training/bags_app.lua`, in
  `story/training.mjs` and `view/training.js`. No PlayNav training pictures, sounds or layouts; the
  bags and the meter are drawn in code.

### 1.10 Gen 8 / Gen 9 Move Animation Projects (community pack)

- Source: https://www.pokecommunity.com/threads/the-gen-9-move-animation-project.526189/
  (Pokémon Essentials format `PkmnAnimations.rxdata`, with its pictures and sounds).
- Credits, as the first post asks ("Please include these credits when adding these animations to your game"):

> Thanks to the Reborn team for letting people use their resources. You are awesome.
>
> Gen 8 Animation Project lead by StCooler, with additional contributions by DarrylBD99, WolfPP, ardicoozer, riddlemeree
>
> Thanks to BellBlitzKing for his Pokemon Sound Effects Pack: Gen 1 to Gen 7 - All Attacks SFX.
>
> Gen 9 Animation Project led by KRLW890 and Nut0066, with additional contributions by Toxillian, QuahogTheCreator, Lcorp, and Shashu-Greninja

- What is included (see `view/LICENSE-NOTE.md`):
  - the background timelines (picture names, opacity, position, colour, frames — the pack's own
    values, unchanged) of the moves whose colour was lost in PokeRogue's conversion, in
    `view/anims/tints.js` and `view/anims/bg-names.js` (built by `tools/build-anim-tints.mjs`);
  - foreground timings (picture name, opacity, position, colour, frames) of 45 move animations whose
    PokeRogue conversion dropped them, as a generated table (`view/anims/foregrounds.js`, written by
    `tools/build-anim-fg.mjs` from the pack). The pictures themselves are PokeRogue's (downloaded at runtime);
  - 19 pictures and 101 sounds of the pack that PokeRogue does not have (`view/anims/pack/images/`,
    `view/anims/pack/audio/`), kept for the Z-move animations.

### 1.11 PokéPark 2 voice-line table

- `data/pokepark2-voices.json` (public PR #12): which PokéPark 2 voice stream belongs to which
  Pokémon, and at which moments the game plays it (greeting, hurt, attacking or angry, happy),
  read by hand out of the game's sound-bank cue tables and the scripts that play them. It was made
  outside this repository and cannot be made again with this repository's tools; it is kept as the
  pull request gave it. Numbers only: no audio, names or text of the game. PokéPark 2 belongs to
  Nintendo, Creatures Inc. and GAME FREAK inc. (section 4); the voices themselves are the player's
  own files (section 2).

### 1.12 Item and TM prices read from the pret disassemblies

- Sources: https://github.com/pret/pokered (`data/items/prices.asm`, `data/items/tm_prices.asm`, `data/items/marts.asm`),
  https://github.com/pret/pokecrystal (`data/items/attributes.asm`, `data/items/marts.asm`), https://github.com/pret/pokeemerald
  (`src/data/items.h`, Lilycove Department Store 4F), https://github.com/pret/pokeruby (Lilycove Department Store 4F),
  https://github.com/pret/pokefirered (`src/data/items.json`, Celadon Department Store 2F), https://github.com/pret/pokeplatinum
  (`res/items/data/*.json`, `include/data/mart_items.h`) and https://github.com/pret/pokeheartgold
  (`files/itemtool/itemdata/item_data.csv`, `src/scrcmd_mart.c`).
- What is included: only the item and TM prices of generations 1-4 and which TMs their shops sell, written into
  `data/sources/game-prices.json` and from there into `data/shop.json`; no code or other data from these projects
  (public PR #14).

---

## 2. Downloaded at runtime (not in this repository, not in the plugin file)

The browser loads these directly from their hosts; nothing is copied into this repository or
into `dist/poke-battle.js`, and this project does not relicense them.

- **PokeRogue assets** — `https://raw.githubusercontent.com/pagefaultgames/pokerogue-assets/37789817134f881da0a038af21991ccc93a66372/`:
  arena backgrounds, UI images, Pokémon/trainer/item images, effects, sound effects, cries and
  music. Licenses differ per file and are recorded in that repository's `REUSE.toml` files and
  `LICENSES/`: most original art and music is **CC-BY-NC-SA-4.0** (named artists, non-commercial),
  material from the original games is marked **LicenseRef-FAIR-USE** (Nintendo, Creatures Inc.,
  GAME FREAK inc.), and some files are LicenseRef-POKEMON-REBORN, CC0-1.0 or AGPL-3.0-only. The
  original `pokemon-emerald-pro.ttf` is downloaded only when the embedded subset cannot be loaded.
  The ball sheet `images/pb.png` has six balls; the browser draws the other 21 balls onto it after it loads
  (`view/ball-art.js`, public PR #75: copies of its own closed, opening and open frames in other colours). Nothing
  of it is stored in this repository.
- **Pokémon Showdown sprites** — `https://play.pokemonshowdown.com/sprites/` (`ani`, `gen5ani`,
  `gen5`, `trainers`). These images are not covered by Pokémon Showdown's
  MIT code license; they belong to their respective owners (Nintendo, Creatures Inc.,
  GAME FREAK inc., and the sprite artists credited by Pokémon Showdown).
- **PokéAPI sprites** — `https://raw.githubusercontent.com/PokeAPI/sprites/1dd55c0436d2a5b6e324c0b780e1b1b416fbfb64/sprites/pokemon/`:
  Pokémon battle images, used when the animated Pokémon Showdown images are not available; and
  `…/sprites/badges/` at the same revision: the gym badge pictures of the right panel's badge tab; and
  `…/sprites/items/` at the same revision: the item pictures of the bags, the shop card and the petting screen's foods for the
  items the PokeRogue item images do not draw, and the right panel summary's caught ball for the balls `images/pb.png` does not draw (the Alola trial pictures are the Z-Crystals' bag pictures from there). They are
  fetched when shown and not stored in this repository.
  These images are not covered by the PokéAPI data license (section 1.7); they belong to their
  respective owners (Nintendo, Creatures Inc., GAME FREAK inc.).

Neither downloaded nor included: the **voice packs the player loads** in the settings (Sound > Cry
Pack - voice rips such as the PokéPark 2 voices the player downloaded themselves; the row's "Copy link" button
copies the address of that game's page on The Sounds Resource,
`https://sounds.spriters-resource.com/wii/pokepark2wondersbeyond`, and nothing is fetched from it). They are
read from the player's own files and kept only in that device's browser storage (never in the
plugin's synced storage or in a chat). Their audio belongs to the respective rights holders
(Nintendo, Creatures Inc., GAME FREAK inc.); this project ships only the table of section 1.11 and
does not distribute, host or relicense any of the audio.

---

## 3. Build-only tools (not in the plugin file)

- esbuild 0.28.2 — MIT, Copyright (c) 2020 Evan Wallace. Bundles the plugin; the small module
  helpers it writes into the output come from esbuild.
- sharp 0.35.5 — Apache-2.0. Used by table generators and tests to read PNG images.
- fontTools (Python) — MIT. Only needed when the font subsets must be regenerated.

---

## 4. Pokémon

Pokémon and Pokémon character names are trademarks of Nintendo. Pokémon © Nintendo,
Creatures Inc., GAME FREAK inc. This is an unofficial fan project. It is not affiliated with,
endorsed, sponsored or approved by Nintendo, Creatures Inc., GAME FREAK inc., The Pokémon
Company, Pokémon Showdown or PokeRogue (Pagefault Games).

---

## Appendix A. License texts

The AGPL-3.0 text is in [`LICENSE`](LICENSE). The SIL OFL 1.1 text is in
[`data/fonts/OFL-Galmuri11.txt`](data/fonts/OFL-Galmuri11.txt). Creative Commons licenses are
referenced by URL above.

### A.1 Pokémon Showdown

```
The MIT License (MIT)

Copyright (c) 2011-2026 Guangcong Luo and other contributors http://pokemonshowdown.com/

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### A.2 ts-chacha20

```
MIT License

Copyright (c) 2017 Mykola Bubelich

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Header of `build/src/chacha20.js`:

```
Copyright (c) 2017, Bubelich Mykola
https://www.bubelich.com

All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met, 0x

Redistributions of source code must retain the above copyright notice,
this list of conditions and the following disclaimer.

Redistributions in binary form must reproduce the above copyright notice,
this list of conditions and the following disclaimer in the documentation
and/or other materials provided with the distribution.

Neither the name of the copyright holder nor the names of its contributors
may be used to endorse or promote products derived from this software without
specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDER AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
POSSIBILITY OF SUCH DAMAGE.
```

### A.3 Phaser

```
The MIT License (MIT)

Copyright (c) 2024 Richard Davey, Phaser Studio Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
the Software, and to permit persons to whom the Software is furnished to do so,
subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS
FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER
IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN
CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### A.4 Earcut (in Phaser)

```
ISC License

Copyright (c) 2016, Mapbox

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

### A.5 Simplify.js (in Phaser)

```
Copyright (c) 2017, Vladimir Agafonkin
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are
permitted provided that the following conditions are met:

   1. Redistributions of source code must retain the above copyright notice, this list of
      conditions and the following disclaimer.

   2. Redistributions in binary form must reproduce the above copyright notice, this list
      of conditions and the following disclaimer in the documentation and/or other materials
      provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE
COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR
TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### A.6 eventemitter3

```
The MIT License (MIT)

Copyright (c) 2014 Arnout Kazemier

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### A.7 PokéAPI

```
Copyright (c) © 2013–2023 Paul Hallett and PokéAPI contributors (https://github.com/PokeAPI/pokeapi#contributing). Pokémon and Pokémon character names are trademarks of Nintendo.

All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

* Neither the name of PokéAPI nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

### A.8 PlayNav

```
MIT License

Copyright (c) 2026 poooooby

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
