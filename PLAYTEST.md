# The Last Door • interface and gameplay pass

## Playing this build

Open `ABYSSAL_DEPTHS_v18_Ultimates (1).html` in a modern browser. The game still ships as one HTML file. For a consistent save origin, serve the repository with `python3 -m http.server 3000 --bind 127.0.0.1` and select the HTML file. Saves belong to the browser and origin used to play.

| Control | What changed |
| --- | --- |
| Title or in-game menu → Settings | Switch camera shake, screen flashes, condition edges, atmosphere, game audio, feedback sounds, dungeon ambience and online effects independently. Preferences are local to the browser. |
| F or Menu → Floor map | Mark an explored path, mark your position or clear the beacon. The purple diamond also appears on the minimap. Regenerating the floor, including by reloading a save, clears it with explored terrain. M remains the poison ward shortcut. |
| Menu → Story journal | Pin one active story quest. Its current step follows progression on the HUD and in the log (B). The run remembers the pin and clears it on resolution. |
| I → Inventory | Filter by category or equipped items. Quick salvage is on All when unclaimed gear exists. Drinking a potion closes the pack on success. Healing still requires missing health and a ready cooldown. |
| G / K | Inspect the class portrait and current stats alongside equipment, or switch skill branches and spend points. |
| P | Pause or resume. Opening settings while paused preserves the pause. |

## Implementation record

Reviewed the single-file Canvas 2D game loop, HUD canvas, DOM overlays, embedded art and audio, existing asset audit, narrative bible, saved run and quest restoration, combat timers, biome hazards and Chromium integration suite. The hidden sidebar is still used by the existing HUD synchronization code.

- The HTML contains the interface styles, transitions, class layout, loadout, item filters, map, journal, reward notices, status display and audio changes. Existing procedural generation, combat rules, story outcomes and class progression remain in place. No dependency or asset build was added.
- The condition renderer reads existing timers, stack counts and health. Damage pulses use timestamps keyed by the effect object, outside saved state. The blend has a shared intensity limit. Timers remain visible when edges are disabled. The HUD warns at or below one quarter health. Freeze and terror affect the player. Stars mark enemies while their existing stun timer runs.
- Ambient effects use fixed populations, cached mist and a shared gradient. The renderer does not advance the dungeon random generator. System reduced motion suppresses new movement, shake and pulses. The settings do not remove gameplay telegraphs.
- The embedded music, level-up and sword recordings remain. Other combat effects default to local Web Audio using the existing positional mixer. Online effects opts into SFXMint, which was unreachable in the cloud browser. The remote recordings could not be auditioned.
- `tests/combat.test.mjs` adds seven integration scenarios for overlapping conditions, settings, map restrictions, quest persistence, inventory actions, audio and skill purchases.

## Verification

Run `node --test tests/combat.test.mjs` with Node and Chromium installed. The isolated cloud runner used `CHROMIUM_NO_SANDBOX=1` because its Chromium sandbox helper was unavailable. Use standard sandboxed Chromium on normal installations.

The browser layout sweep covered 320×640, 390×844, 844×390 and 1366×768. Checks included title and settings, class selection, expedition setup, gameplay, menu, inventory, map, equipment, skills, story journal, shops, forge tabs, achievements, archive, dialogue, statistics, overlapping conditions, pause, loot, boss HUD, endgame record and defeat. The sweep checked horizontal overflow and sampled screenshots. The test suite exercises story choices, boss encounters, saves and endings.

No new mana, stamina, player stun or parry mechanics were introduced. Existing elemental combat effects and boss telegraphs remain. Screen feedback uses particles and tints without full-frame distortion. Physical touch devices, other browser engines and sustained performance in crowded battles still need playtesting.

### Timing sample

In headless Chromium at 1280×800 on floor 11, with enemies removed and three conditions active, 90 animation callbacks took 1.505 and 1.489 seconds with atmosphere and edges on, versus 1.502 and 1.475 seconds with them off. This short check measures browser frame pacing in a controlled scene. It does not establish minimum frame rates in combat. The default audio path produced no browser errors during that run.
