# The Last Door • interface and gameplay pass

## Guardian presentation and combat checks

Run `node --test tests/combat.test.mjs` with Chromium available. The guardian cases inspect the decoded atlases, exercise the renderers and compare windups and releases with the existing AI. They cover repeated hits, delayed attacks, summons, pillar spacing and expiry, audio gates, reduced motion, the five difficulties, New Game Plus scaling and saving before and after claiming each chest on all four classes.

For visual review, use the following encounters. On each floor, approach the guardian, hold the introduction open, continue, cross half health and finish the encounter. Check the combat phase label, the reward reveal and the journal replay. During a transformation, keep moving and watch any outstanding attack warning.

| Floor | What to watch |
| --- | --- |
| 5 | Move behind the cleave, leave the marked graves and check that the summons happen once. Aldric's existing verdict remains available after the crown drops. |
| 10 | Dodge between volley lanes, leave the roots, wait for a bloom to disperse and back away from Thorn Pulse. Look for the extra caps and delayed spores. |
| 15 | Sidestep the straight punch. Watch for the delayed stomp wave, gaps in fissures and the two punches followed by the double slam. |
| 20 | Watch the second volley and wave. Leave the first prison marker, move between the pillars, then check that the ice clears. Watch the crown fall and snow turn to rain. |
| 25 | Watch the Warden turn, charge past the player and recover. Check the chain highlights, the gaps in the ring, both transformations and the final kneel. |

### Arena and Lift checks

On floors 5, 10, 15, 20 and 25, check the terrain at the room edges. The patterned tiles should disappear into the normal fog. The paintings appear in the introductions and defeat scenes. Check the weapon bar for unobstructed sprites and numbered shortcuts.

Each guardian carries the floor’s Lift Sigil. Defeat the guardian and check the inventory before opening the reward chest. Reload and use the elevator. The next ordinary floor has a loose Sigil again. The automated checks also cover old saves with a Sigil collected before the fight or a guardian defeated before the pickup.

### Attack effect checks

With the player in range, wait for a contact attack from the Matriarch, Colossus or Sovereign. The contact circle should disappear during cooldown and return as the attack becomes available. Check these cases with reduced motion on and off.

- Dodge behind the Regent during a cleave. The fading arc should stay where he swung, even as he moves.
- Move across the Matriarch’s volley. Look for the delayed spore lanes above the boss and follow each projectile as it leaves the crown.
- Cross behind the Colossus late in the fissure windup. The indicated direction should follow the target until release. Look for clear spaces between eruption patches.
- Dodge the first stomp or permafrost wave. A dashed circle marks the source of the delayed wave. A wave that already hit should lose its danger outline.
- Watch each queued ice shard appear on its own launch line. The prison pillars should remain visible until they shatter.
- Move perpendicular to the Warden’s charge. The marked path should shorten from the moving end and disappear on hit. Check for one launch sound per fan.

### Animation verification

All 155 checks passed in Chromium. The tests compare idle cadence at 30, 60 and 120 simulation steps per second, repeat draws without advancing time, check movement settling and exercise hits during attacks. They also check that impact shake cannot displace the fight camera and that introductions and defeats keep normal scale.

A scripted pass on seed 2823 captured each boss at 320 × 640, 390 × 844, 844 × 390, 1366 × 768 and 1920 × 1080. Each size shows the arrival, a windup, a later attack and defeat. Additional 1366 × 768 captures show hit response, recovery, phase change, impact and the end of the defeat animation. The harness selected attacks, raised player health and advanced each fight in fixed steps. It checked camera scale and position against the unshaken player view at each capture. These are browser viewport checks. Actual display frame rates and physical devices were not measured.

### Earlier four-guardian baseline

The following timings predate the five-boss animation update.

A Chromium capture on seed 2823 used 320 × 640, 390 × 844, 844 × 390, 1366 × 768 and 1920 × 1080. The capture advanced the simulation in fixed steps, selected attacks explicitly and set health to reach both phases and defeat. It used the original AI handlers, damage and chest paths. The browser went offline after loading the HTML.

For the class check, each starting weapon attacked for 168 updates in each phase, with extra player health for observation. The melee classes followed retreating bosses with movement keys. All sixteen pairings dealt damage in both phases. Across 5,376 update and draw calls, the per-pair median was 0.5–1.0 ms and the highest per-pair 95th percentile was 3.0 ms. These measurements cover JavaScript and drawing commands in headless Chromium. They exclude display compositing, physical device performance and input latency. The checks sample one generated layout for each guardian and do not establish balance across every seed.

## Playing this build

Open `ABYSSAL_DEPTHS_v18_Ultimates (1).html` in a modern browser. The game still ships as one HTML file. For a consistent save origin, serve the repository with `python3 -m http.server 3000 --bind 127.0.0.1` and select the HTML file. Saves belong to the browser and origin used to play.

| Control | What changed |
| --- | --- |
| Title or in-game menu → Settings | Switch camera shake, screen flashes, condition edges, atmosphere, game audio, feedback sounds, dungeon ambience and online effects independently. Preferences are local to the browser. |
| F or Menu → Floor map | Mark an explored path, mark your position or clear the beacon. The purple diamond also appears on the minimap. Regenerating the floor, including by reloading a save, clears it with explored terrain. M remains the poison ward shortcut. |
| Menu → Story journal | Pin one active story quest. Its current step follows progression on the HUD and in the log (B). The run remembers the pin and clears it on resolution. |
| I → Inventory | Filter by category or equipped items. Quick salvage is on All when unclaimed gear exists. Drinking a potion closes the pack on success. Healing still requires missing health and a ready cooldown. |
| G | Inspect the class portrait and current stats alongside equipment. |
| K → Class paths | Hover or focus a node to preview its next rank for free. Click once or press Enter to invest one point immediately. Build lists purchased ranks. Reset paths refunds class points for 25 gold each. |
| K → Passives & mastery | Hover or focus a spoke to preview it. Click once or press Enter to invest. Class resets leave these ranks intact. |
| K → Character stats | Expand underlined values for calculation details. Green arrows show the selected rank's projected values. |
| Skill tree navigation | Use the wheel or +/− to zoom and drag to pan. With the tree focused, arrow keys pan and 0 or Fit restores the centered view. Escape closes the screen. |
| P | Pause or resume. Opening settings while paused preserves the pause. |

## Floor 25 · The Void Warden

Approach the Last Door. During the entrance, P pauses the scene and Escape settles on the portrait. Continue starts combat. Return through the Scene Archive to see the entrance or defeat again without granting rewards.

| Form | What to check |
| --- | --- |
| I · The Bound Knight | Sidestep the amber lane after it locks. The rush should end at a wall and deal at most one hit. Move behind the sword arc, then counter. The fan fires seven shards along the preview rays. |
| II · The Broken Oath | Cross below 66% HP. Dash during the brief protected change of form. Three wraiths rise once. Follow the bright chain to the selected Memory, Iron or Name anchor. Use E to cancel its pulse or leave the circle. The fan has nine shards. |
| III · The Final Injunction | Cross below 32% HP. Stand inside the small circle or beyond the outer rim. Both marked rims count as danger. The fan has eleven shards. Quieting all anchors makes the Warden use another ring in place of a pulse. |
| Release | The knight kneels and drops his blade. Check the quiet Door, original defeat text, one reward, one Tier 3 chest and an open route onwards. Reload and replay. The Warden and rewards should stay resolved. |

The Warden keeps his original HP, damage and difficulty rules. His target radius is 20 world pixels to fit his armour. Floor collisions, spawn points and paths are unchanged. A sweep gives 0.49 seconds of warning, or 0.41 in form III, followed by a 0.66 second window before the next special. The existing boss progress entry remembers his HP, form and surviving sentinel health. On re-entry, attacks wind up again. A save from an older build can omit the sentinel data.

### Verification

The Chromium suite passed 123 tests with `node --test tests/combat.test.mjs`. Coverage includes atlas bounds and transparent gutters, distinct frames within each clip, the dedicated renderer, all four classes countering a locked sweep, single-hit charges, projectile avoidance, ring boundaries, threshold equality, player control and protection, anchor cancellation, save and reload, scene replay, audio settings and reduced motion. Existing cases cover the Lift, campaign outcomes, New Game Plus and all five difficulty settings.

In an additional scripted run on Adventurer, the level 25 player used a +3 starting weapon, mastery 3, eight available potions and three ranks each of Quick Hands, Blade Mastery, Arcane Focus, Iron Skin and Vitality. The run used seed 2823, a fixed random sample of 0.42 and 60 simulation steps per second. It isolated the encounter from unrelated enemies, kept the summoned wraiths and targeted the nearest enemy. The controller aimed attacks, used class abilities and potions, sidestepped casts, dashed near release and moved to the inner ring. No boss health was forced in these four fights.

| Class | Time to defeat | Potions used | Dashes |
| --- | ---: | ---: | ---: |
| Vanguard | 63.3 s | 4 | 28 |
| Arcanist | 67.6 s | 3 | 25 |
| Ranger | 50.7 s | 2 | 19 |
| Nightblade (`rogue`) | 56.1 s | 3 | 33 |

These are single scripted clears for comparison. They do not measure human reaction time or establish balance across every build and difficulty. Nightblade is the fourth class in this build. There is no selectable Reaper.

The visual pass used Chromium at 320 × 640, 390 × 844, 844 × 390, 1366 × 768 and 1920 × 1080. The screenshot fixture set HP and advanced the simulation to capture specific attacks and transition frames. The entrance and defeat fit without scrolling at these sizes. A separate run disconnected the browser after loading the local page. Both embedded images decoded, the audio context ran and there were no uncaught JavaScript errors. The browser attempted to fetch its own favicon while offline. Physical devices and subjective audio balance still need human testing.

## Implementation record

### Floor arrivals, menus and equipment

Each campaign floor opens with its own illustrated scene. Later floors alternate between an abandoned lift and candlelit ruins. The new effects respect reduced motion. Continue and Skip remain available throughout the introduction.

On desktop, expedition details open alongside the event grid so the event controls stay in place. The inventory compares selected items with equipped gear. Swapping equipment keeps its unique identity, enchantments and upgrades. Mira shows the current gold balance and disables purchases of weapons already owned. Equipment changes and purchases save immediately.

### Skill trees and character stats

The class emblem anchors three branches. Each path has three skills with three ranks apiece. Rank one of a parent opens the next tier. The six passives and Class Mastery connect directly to the emblem in a second view because they have no prerequisites. Every rank still costs one point. The game uses the original purchase, save, load and refund routines.

SVG paths and HTML controls share one coordinate system and transform. Unlocks trace the incoming path and light the node. System reduced motion disables the animated effects. The tree fits its panel on opening and supports up to 250% zoom.

The panel reads 15 offensive, defensive and utility values. It shows progress bars only for health and level experience. Previewing a skill applies the next rank to a temporary copy of the character. Combat and previews share calculations for weapon power, critical hits, recovery, movement and Last Stand. Weapon power is measured before ammunition, curse and target effects. The skill hit shows the opening hit or a single arrow, with a dash for an incompatible weapon. Enemy-specific bonuses appear in the skill description.

### Earlier interface and gameplay changes

Reviewed the single-file Canvas 2D game loop, HUD canvas, DOM overlays, embedded art and audio, existing asset audit, narrative bible, saved run and quest restoration, combat timers, biome hazards and Chromium integration suite. The hidden sidebar is still used by the existing HUD synchronization code.

- The HTML contains the interface styles, transitions, class layout, loadout, item filters, map, journal, reward notices, status display and audio changes. Existing procedural generation, combat rules, story outcomes and class progression remain in place. No dependency or asset build was added.
- The condition renderer reads existing timers, stack counts and health. Damage pulses use timestamps keyed by the effect object, outside saved state. The blend has a shared intensity limit. Timers remain visible when edges are disabled. The HUD warns at or below one quarter health. Freeze and terror affect the player. Stars mark enemies while their existing stun timer runs.
- Ambient effects use fixed populations, cached mist and a shared gradient. The renderer does not advance the dungeon random generator. System reduced motion suppresses new movement, shake and pulses. The settings do not remove gameplay telegraphs.
- The embedded music, level-up and sword recordings remain. Other combat effects default to local Web Audio using the existing positional mixer. Online effects opts into SFXMint, which was unreachable in the cloud browser. The remote recordings could not be auditioned.
- `tests/combat.test.mjs` adds seven integration scenarios for overlapping conditions, settings, map restrictions, quest persistence, inventory actions, audio and skill purchases.

## The Unquiet

Open **Statistics → Bestiary · The Unquiet** to read discovered entries. The first visible encounter unlocks a record. A hidden assassin needs to attack or take damage before it appears in the book.

| Enemy | First possible floor | What to watch for |
| --- | --- | --- |
| Skeletal Archer | 2 | The aim line locks during the draw. Every third shot takes longer to prepare and hits harder. Move across the line or take cover. |
| Ironshield Undead Goblin | 3 | The green arc marks its guard. A frontal hit loses about 82% of its damage. Allies directly behind it also take reduced damage. Flank it or punish the 0.86-second bash preparation and 1.08-second recovery. |
| Undead Cleric | 6 | Interrupt the golden circle with damage or a stun. A completed chant restores up to 24% of each eligible ally’s maximum health within four tiles. It has two casts and a nine-second cooldown. |
| Abyssal Bomber | 7 | The red circle marks a 55-pixel blast. Move out, break sight behind a wall, or kill it during the 1.43-second fuse. An explosion also hurts nearby enemies. Player damage is capped at 42% of maximum health, rounded up. |
| Bloodshade Assassin | 9 | Look for a shimmer and the first red sweep. Manual attacks and area damage can break stealth. Automatic targeting becomes available after the first damaging hit. Expect an evasive dash. |

Each eligible floor rolls once for at most one extra enemy. The chance starts at 9.2% on Floor 2 and caps at 22%. Placement requires a reachable tile at least eight tiles from the start. Boss floors and the first floor are excluded. A separate seeded roll preserves the random stream for ordinary enemies and loot. For a repeatable encounter, use expedition seed `00000001` and reach Floor 7 to find a cleric.

Timed world events keep their objectives, counts and final elite slots. Special enemies share the existing wave budget with ordinary foes. The Veil-Hunter remains a single elite. The Starless Tide can draw the rare bomber, assassin and cleric combination alongside an ordinary enemy.

## Verification

Run `node --test tests/combat.test.mjs` with Node and Chromium installed. The isolated cloud runner used `CHROMIUM_NO_SANDBOX=1` because its Chromium sandbox helper was unavailable. Use standard sandboxed Chromium on normal installations.

### The Unfinished Stories

The full Chromium suite passed all 108 tests with `node --test tests/combat.test.mjs`. The new paths use the story fixtures to reach the relevant floors. For the evacuation tests, the fixture clears unrelated enemies and traps, advances the normal update loop and applies controlled player damage to isolate each outcome.

- On 4, open Morgwen’s service offer. Try both promises, refusing, and leaving 6 without the ledger. Test the slate on 7, both replies on 8, the closed tube on 9, and the case before and after the Matriarch on 10. Check all three accounts on 12, the potion count, the pin, trust and memory after reload.
- In Rikket’s shop choose **A Safe Line of Fire**. Check **Y** for inspection and signals, **T** for the bay and the matching HUD buttons. Test a loan and a modified Mk II nest. Compare the two cutoffs with a runner in the shelter. Recall the nest and allow three breaches to check retreat. Interrupt both crossings and check that the first cart and rule survive once recorded. Leave the floor early to check failure.
- The combined path checks both memories and the shared epilogue. Migration removes the new fields from a late save. A separate Plus check verifies that Morgwen’s promise survives a reload without changing the standard save.
- In a separate sweep of seeds 1–24, all 96 ward clue placements were walkable. The 72 scheduled workshops had a clear passage, sampled every three pixels. Reviewed stores, dialogue, deployment and crossing HUD at 320×640, 390×844, 844×390, 1366×768 and 1920×1080 in headless Chromium.
- In a 1366×768 browser fixture on floor 14, 180 fixed steps of game update, crossing HUD and draw took 0.6 ms median and 1.5 ms at the 95th percentile for synchronous work. This excludes presentation and GPU completion. Physical device performance and live difficulty across builds still need player feedback.

### Ending cinematics

The Chromium suite passed all 101 tests with `node --test tests/combat.test.mjs`. The ending tests exercise the real verdict, Scene archive and Endgame record. For coverage of every illustration in one run, the archive test supplies six unlocked scene IDs. It compares the entire story, player and standard save before and after replay. Existing campaign scenarios cover the decision requirements, sacrifice, rewards, legacy saves and New Game Plus.

1. Choose a verdict after the Warden. Verify that the decision waits for input and that the first passage starts after image decoding. Watch the text fade in, hold, then fade out.
2. Press **P** during a fade. The passage becomes fully legible, and the picture and progress stop. Use **←** and **→** to read other passages. Resume with the button.
3. Let the sequence finish, then check **Continue exploring** and **Read the epilogue**. Replay the scene and try **Esc** or **Skip**. Confirm that the full ending stays available and the reward is unchanged.
4. In reduced motion, check for an uncropped, static image, opaque captions and usable controls. With normal motion and **Atmosphere** disabled, the camera still moves.
5. Review the six paintings at 320×640, 390×844, 844×390, 1366×768 and 1920×1080. The layout sweep used Chromium viewports and checked every passage. The automated reduced-motion test uses The Abyssal Ascendant at all five sizes.

A separate browser check used the live game clock for The Fractured World. With the network disabled after startup, pause, resume, automatic return and archive replay all worked. Chromium retried the local test server’s favicon while offline. No JavaScript exceptions or missing game assets were observed. Physical phones and other browser engines were outside this check.

### Special enemy checks

- Chromium decoded all five sheets and checked all 720 cells for visible pixels and transparent margins. The suite exercises combat, cover, status effects, dodges, special abilities, seeded selection, difficulty, lifetime discoveries, the two Ledger waves and saved attack resources.
- Across 10,000 floor rolls from Floor 1 through 25, 1,229 selected an extra enemy before the placement check. All five types appeared.
- A separate browser exercise started each of the 14 world events with four seeds on generated maps. All 56 starts produced the intended count on walkable tiles at least three tiles from the player. All five types appeared. The exercise also ran the first 200 simulation steps for one seed per event.
- The spatial mixer created no sources while muted. The ten cues created 22 audio sources when enabled. This verifies routing and mute behaviour. Perceived volume and long-run difficulty still need player feedback.

### Floor and menu checks

- All 95 tests passed in Chromium. The suite checks distinct floor illustrations and opening text, equipment swaps across reloads, salvage, shop prices, insufficient funds and duplicate charges.
- Checked every introduction slide on floors 1–27 at ten viewport sizes from 320×640 to 1920×1080. The cards fit without scrolling. At 1280×720, the class selector and expedition setup fit on one screen. Long stock and achievement lists scroll inside their panels.
- With browser mouse and keyboard input, verified that hovering and dragging spend no points, a double-click spends one point and holding Enter does not buy additional ranks.

### Character and combat checks

- Drew all 16 walking frames for each class at three preview heights. Verified that all 192 sprite draws fit inside their canvases.
- Checked the sword, dagger and great axe while moving. A single trail follows the player during each basic attack and disappears when the swing ends. Multi-hit abilities retain their own effects.
- Checked that first meetings with Mira and Eldrin have full dialogue, static camera framing and archive entries. Each floor shows one illustration. Lysa paces at Bed Four and gestures during dialogue. Reduced motion holds her still. Level gains appear near the top and stay in the log without a second lower toast.

### Skill tree playtest

- Ran all four classes through all 16 nodes and three ranks per node, for 192 purchases. Checked locked nodes, one-rank prerequisites, insufficient points, rank caps, free previews, one-click purchases, double-click protection, forecasts against the resulting values, saved ranks and class-only refunds. A fully invested reset returned 27 points for 675 gold.
- Verified that Vitality previews the loss of Last Stand mitigation when its heal carries a Vanguard above 35% health. Confirmed the new health and mitigation after purchase.
- Checked that SVG path ends stayed within one CSS pixel of their nodes after zooming, dragging, resizing and using Fit. Inspected hover previews, unlock animation, energy flow, reduced motion and both expanded and collapsed stats.
- Checked the skill panel in Chromium at 1920×1080, 1366×768, 1080×720, 900×650, 768×550, 680×650, 390×844 and 320×640. Small-screen checks used browser viewport resizing.

### Broader playtest

The browser layout sweep covered 320×640, 390×844, 844×390 and 1366×768. Checks included title and settings, class selection, expedition setup, gameplay, menu, inventory, map, equipment, skills, story journal, shops, forge tabs, achievements, archive, dialogue, statistics, overlapping conditions, pause, loot, boss HUD, endgame record and defeat. The sweep checked horizontal overflow and sampled screenshots. The test suite exercises story choices, boss encounters, saves and endings.

No new mana, stamina, player stun or parry mechanics were introduced. Existing elemental combat effects and boss telegraphs remain. Screen feedback uses particles and tints without full-frame distortion. Physical touch devices, other browser engines and sustained performance in crowded battles still need playtesting.

### Timing sample

In headless Chromium at 1280×800 on floor 11, with enemies removed and three conditions active, 90 animation callbacks took 1.505 and 1.489 seconds with atmosphere and edges on, versus 1.502 and 1.475 seconds with them off. This short check measures browser frame pacing in a controlled scene. It does not establish minimum frame rates in combat. The default audio path produced no browser errors during that run.

## Story progression and notifications

- Leave floor 1 with a local quest in progress. Check that canceling the warning preserves the sigil and the quest.
- Open the floor 5 verdict with each witness requirement absent in turn. Verify the missing item is named and the joint choice is unavailable.
- On floor 6 accept The Last Berth. Check the three icon rows under the HUD, then open the journal. Pin the quarantine roll and check that it updates after reading.
- For each later chapter, try the decision before the guardian and again in a separate run after victory. Reload between steps and verify standing changes only once.
- Revisit an unfinished commission late. Begin a defection, save and load, descend, then complete the oath. Check that the fee is paid once.

## Vanguard Ascension — Phase 1

Open **K → Ascension**. The three requirements are a recorded victory over the Mycelium Matriarch on Floor 10, Class Mastery 3/3 and 12 ranks in original Vanguard paths. Previewing or canceling an oath costs nothing. Once confirmed, the path lasts for this run, including after a class-path refund.

Equip a melee weapon and press **U** or click the icon beside the skill-point medal. **C** still uses the Potion of Awareness. **Q** casts Earthshatter and **R** triggers an awakened weapon’s ultimate.

| Path | Base skill | Branches |
| --- | --- | --- |
| Berserker | Rage lasts 8 seconds with a 36-second cooldown. Gain 20% melee damage and 10% movement speed. Melee recovery takes 18% less time. Take 10% extra damage. | Ragecraft and Bloodsteel |
| Warden | Aegis absorbs 120 damage after mitigation and faction wards. At 7 seconds it pulses for 100% weapon damage. Breaking it early instead pulses for 140%. Cooldown is 34 seconds. | Fortress and Counterforce |

Every branch has three skills with three ranks each. Each rank costs one skill point. One rank in a skill opens the next tier. The Ascension cap is 18 ranks, separate from the 27 original class ranks.

### Save and combat checks

- Schema 12 stores the oath, unlock status, six ranks, cooldown, duration and combat counters under `player.ascension`. Older saves derive eligibility from the original run. Missing choices stay unselected. Corrupt ranks and timers are bounded on load.
- Load mid-Rage after two kills. Check remaining duration and the three-second extension limit. Swap to a bow and verify arrow damage and recovery are unchanged.
- Test Aegis with a faction ward, then a hit larger than the remaining shield. Verify overflow and one retaliation. Let a separate barrier expire with exactly a quarter remaining for Guarded Recovery.
- Pause, inspect the skill tree and resume. Verify both timers freeze and resume. Descending clears active effects without granting free retaliation or resetting cooldown.
- The six Vanguard scenarios in `tests/combat.test.mjs` exercise progression, migration, skill purchases, active abilities, timers, healing and damage. Run the entire suite with `node --test tests/combat.test.mjs` in an environment with Chromium.

## Arcanist Ascension — Phase 2

Defeat the Mycelium Matriarch on Floor 10, reach Class Mastery 3/3 and invest 12 ranks in Arcanist class paths. Open **K → Ascension** and confirm one permanent path for the run. The new tree starts at 0/18. Each of its two branches contains three skills, each costing one skill point per rank up to rank 3. One rank opens the next tier.

Equip a magic weapon and press **U** or click the new icon beside the skill-point medal. **Q** keeps Arcane Lance, **R** keeps the weapon ultimate and **C** keeps the Potion of Awareness.

| Path | At selection | At 18 ranks |
| --- | --- | --- |
| Astral Seeker | Astral Missile fires three stars 0.25 seconds apart. Each deals 75% weapon damage. Range is 450 px and cooldown is 32 seconds. | Four stars deal 108% each. Nova hits other enemies within 48 px for 60% of the direct hit. Range is 630 px and cooldown is 26 seconds. |
| Chronomancer | Time Rift lasts 6 seconds in a 110 px radius. One pulse deals 50% weapon damage. Movement slows by 45% for ordinary foes and 20% for bosses. Cooldown is 36 seconds. | The field lasts 9 seconds in a 155 px radius. The pulse deals 110% and subsequent player hits gain 12% inside. Slows reach 60% and 26%. Cooldown is 30 seconds. |

### Combat and persistence checks

- Fire at a group and then at a lone guardian. Check distinct targets where possible, one direct hit per star, and no cooldown when no target is available. Kill a target in flight. A missile can acquire a replacement within 220 px or coast until a wall or its four-second lifetime.
- Aim Time Rift with the mouse. Without an aim point it casts in the facing direction. Try a wall and a distant room. The center must be on valid ground within 350 px. Walk enemies in and out and check that the initial pulse never repeats. A pre-existing frost slow must survive the field.
- Schema 12 shares the Vanguard save structure. Arcanist choices use `astralSeeker` or `chronomancer` in `player.ascension.specialization`. The remaining fields are `unlocked`, `tree`, `cd`, `time` and `state`. Older runs without a choice retain their class progress. A choice belonging to another class is discarded.
- Reload during a volley. The cooldown persists and pending or flying stars are discarded. Reload during a rift. The field resumes on valid ground with its remaining time and no new pulse. A blocked center clears the field. Death, a new run and floor changes clear temporary effects.

## Nightblade Ascension — Rogue and Ranger update, Phase 1

Only Nightblade gains new paths in this phase. Defeat the Mycelium Matriarch on Floor 10, reach Mastery 3/3 and spend at least 12 ranks in Assassin, Shadow and Venom combined. Open **K → Ascension**. Confirming either path commits the run to that path. The six new skills have three ranks apiece. Each costs one skill point per rank and one rank opens the next skill in that branch.

Equip a melee weapon. Use **U** or the icon beside the skill-point medal. **Q** remains Shadowstep and **R** remains the weapon ultimate.

### Reaper

Aim Death Sentence with the mouse, or face your intended target without a pointer. The nearest foe to your aim point within range and clear sight gets a red eye. The line beneath it shrinks as time runs out. Casting without a target costs no cooldown. Try a boss and check that the mark itself deals no damage.

- The Sentence increases reach from 450 to 630 px, duration from 7 to 10 seconds and the damage bonus from 15% to 24%.
- The Harvest increases the kill refund from 6 to 10.5 seconds, adds up to 18 percentage points at or below 30% health and lowers cooldown from 30 to 24 seconds. Only killing the marked foe yourself earns the refund. A kill from your lingering bleed counts.

### Phantom

Mirror Image draws a translucent copy of the current hero frame. Two lit diamonds represent the two charges. Test a melee hit followed by an enemy projectile. The next hit should hurt normally. Trap darts, pools and bleeding bypass the mirror.

- Mirrorcraft extends the window from 3 to 4.5 seconds. At full ranks each block has a 15% chance to retain a charge and empowers one basic melee hit by 30% for two seconds. A second block refreshes the window. Shadowstep cannot spend it.
- Shadow Footwork adds up to 15% movement speed and 9 percentage points of dodge until the mirror breaks or expires. Its final skill lowers cooldown from 30 to 24 seconds.

Schema 12 keeps the existing `player.ascension` structure. Loading restores the choice, six ranks and remaining cooldown. It clears the target, active mark, mirror protection and counter window. Changing floors also clears these effects. Pre-update Nightblade saves retain original progression without a preselected path.

## Ranger Ascension — Phase 2

Defeat the Mycelium Matriarch on Floor 10, reach Ranger Class Mastery 3/3 and invest 12 ranks in the original Ranger tree. Open K → Ascension. Cancel a choice to inspect the other path, then confirm one for the run. Each path starts at 0/18 with two branches of three skills. Each rank costs one point.

Equip a bow and press U or click the ability beside the skill points icon. With another weapon equipped the cast should fail without starting cooldown. Q still fires Fan of Arrows and R still uses the weapon ultimate.

- **Windstalker** grants three Lethal Focus charges for six seconds. Fire a Fan, then four basic attacks. The Fan should leave all three pips lit. Only the first three basic releases gain blue trails, 35% extra damage, one additional pierce and 15 percentage points of critical damage. Spectral arrows share their release's charge. Full investment raises the damage bonus to 59% and reduces cooldown from 32 to 26 seconds.
- **Wildwarden** places Briarfall on valid ground up to 350 px away. Walk an enemy across the vines. The 140 px zone slows ordinary enemies by 35% and bosses by 15%, dealing 25% bow damage each second for six seconds. At full ranks, expect 185 px, nine ticks of 40%, slows of 50% and 21%, and 12% extra bow damage against targets inside. Cooldown drops from 34 to 28 seconds.

Reload during either skill. The choice, ranks and remaining cooldown should persist. Active charges and vines should clear on reload or descent.
