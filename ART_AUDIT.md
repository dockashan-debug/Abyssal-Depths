# Abyssal Depths visual asset audit

The game ships as a self-contained HTML file. The audit reviewed the embedded sprite tables, encounter renderers, canvas HUD, menus, loot screens, dialogue, and cutscenes. The baseline artwork includes shaded pixel sprites with dark outlines, warm brass highlights, and distinct biome palettes. The world sprites use the same outline treatment. The arrival panels give each location a full scene beside its existing narration.

## Boss animation

The [joint sampler](art/poses.cjs) generates intermediate poses from the existing character parts. It eases into a change of direction without stopping at every key. The arm, weapon and shoulder paths are sampled before rasterization. The game draws one sharp frame at a time with a fixed foot pivot. It reads the windup and charge lengths from the embedded sheet metadata.

Movement advances by distance and settles at a foot plant over 115 ms. Idle breathing uses elapsed simulation time. An attack retains its aim during follow-through. Hit reactions play between actions, with a brief brightness change during committed attacks if flashes are enabled. The scene and dungeon use the same death clock.

The camera stays at normal scale during introductions, combat, phase changes and defeat. The terrain cache paints the five arena floors beneath the normal exploration fog. Their inlays feature skulls and memorial tablets, mushroom clusters and vines, furnace grates and riveted metal, frost crystals and fractures, or chain links and violet stone. The decoration leaves collision and hazard paths unchanged. The Warden's animated chains draw alternating groups of links together, including the anchor highlights.

## The four guardians

The [guardian art compiler](art/guardians/paint.cjs) builds 1,560 character frames in 64 clips. Each boss uses a separate transparent sheet and a wall painting. Every frame has an explicit source rectangle and foot anchor, measured in pixels from the top left. The bounding box can grow for a raised weapon or falling crown without moving the actor's origin.

| Floor | Combat art | Wall | Animation details |
| --- | --- | --- | --- |
| 5 | [Bone Regent](art/guardians/bone-regent.png) | [Catacombs](art/guardians/bone-regent.webp) | 364 frames. Separate cloak, legs, skull, crown, pauldrons and polearm. The second form adds floating jewels and torn standards. |
| 10 | [Mycelium Matriarch](art/guardians/mycelium-matriarch.png) | [Grotto](art/guardians/mycelium-matriarch.webp) | 416 frames plus the original spore, root and cloud effects. The crown, faces, heart and tendrils move independently. [New portrait](art/guardians/colony.webp) |
| 15 | [Cinder Colossus](art/guardians/cinder-colossus.png) | [Forge](art/guardians/cinder-colossus.webp) | 416 frames. The pistons follow each fist. Armour separates around the core, with a double slam after the second punch. |
| 20 | [Glacial Sovereign](art/guardians/glacial-sovereign.png) | [Frost Vault](art/guardians/glacial-sovereign.webp) | 364 frames. The crown, staff, forearms, mantle, skirt, ice and orbiting records have separate paths. |

The first three guardians use original generated component paintings in `regent.png`, `colony.png` and `furnace.png`. The compiler articulates them and packs the results. Isolde and the Frost Vault are drawn directly in the compiler, including the throne, books, royal portraits and pointed windows. The earlier full-size illustrations remain in the introductions for Aldric, the Colossus and Isolde. The four combat actors use their own sheets.

### Rebuilding

The standalone HTML includes the compiled images and JSON. Playing needs no asset server or package installation. To regenerate from source, use Node 24 with `@napi-rs/canvas` 0.1.100 and `sharp` 0.35.5 available to Node. From the repository root, run `node art/guardians/paint.cjs bone-regent` for a single export, or `node art/guardians/paint.cjs --embed` to rebuild all four and update their embedded entries in place. Run `node art/bosses/paint.cjs --embed` separately to regenerate the Warden. Both compilers write to the same file, so run them in sequence.

### Combat integration

The existing AI still selects targets, applies hits and handles rewards. Windup progress selects frames 0–15. The release event starts frames 16–25. The Colossus and Isolde now finish the entrance on the cinematic stage and breathe during the remaining awakening time. Where several attacks can overlap, live attack cues take priority over cosmetic poses. In particular, Aldric can still swing while his skeletons answer. The warning outlines include the contact allowance used in the original damage tests. The wall paintings appear only in cinematics. Near the lift on these four floors, framing eases toward the player so that corner rooms stay clear of the controls.

The sound layer uses the game's Web Audio mixer. The Matriarch's voices are synthesized from detuned harmonics. The Colossus has a paired entrance beat. Aldric combines metallic partials with a low impact, and Isolde pairs sustained chimes with a short cracking sound. The cinematic clock controls the entrance and defeat accents.

## Legendary weapon evolution

The ten legendary weapons share a single pose atlas and a combat clock. Each icon is a separate 128 × 128 rendering of the same design used for the held weapon. The inventory, equipment card, selector, reward panel, pickups and forge use the existing `WSPR` keys. The original Ultimate seals remain on the forge and R control.

### Art and animation

[Editable art](art/legends/paint.cjs) · [Frame metadata](art/legends/frames.json) · [Held atlas](art/legends/held.png) · [Projectile atlas](art/legends/shots.png)

| Row and icon | Weapon | Attack and passive feedback | Ultimate and release times in seconds |
| --- | --- | --- | --- |
| 0 · [emberbrand](art/legends/emberbrand.png) | Emberbrand | Flame tongues along the edge, fire crescent and lingering burn | Inferno Crescent · 0.20, 0.50, 0.80 |
| 1 · [glacial](art/legends/glacial.png) | Glacial Cleaver | Deliberate overhead lift, fractured ice fan, frost at the feet | Permafrost Rupture · 0.40 |
| 2 · [stormcaller](art/legends/stormcaller.png) | Stormcaller | Orb charge, forked bolt and links to actual chain targets | Chainstorm · 0.50, followed by scheduled jumps |
| 3 · [voidreaper](art/legends/voidreaper.png) | Voidreaper | Dark sickle arc and returning motes on healing | Rift Harvest · 0.62 |
| 4 · [bloodfang](art/legends/bloodfang.png) | Bloodfang Pair | Two independently posed blades, alternating lead hand, bleed cuts | Crimson Requiem · 0.12, 0.23, 0.34, 0.45, 0.56 |
| 5 · [sunhammer](art/legends/sunhammer.png) | Sunhammer | Overhead windup, impact cracks, debris and stun stars | Solar Cataclysm · 0.60 |
| 6 · [soulreaper](art/legends/soulreaper.png) | Soulreaper | Spectral skull with twin wisps and piercing fragments | Soul Severance · 0.45 |
| 7 · [viperspear](art/legends/viperspear.png) | Viperbone Spear | Withdrawn grip, straight thrust and venom droplets | Serpent’s Wake · 0.32 |
| 8 · [runicSword](art/legends/runicSword.png) | Runic Sword | Sequential inscriptions, rune arc and curse mark | Eclipse Brand · 0.20, 0.50, marked detonation at 0.82 |
| 9 · [arcusCaeli](art/legends/arcusCaeli.png) | Arcus Caeli | Bending limbs, drawn string, nocked arrow, star trail and curse | Heavenfall · 0.55 launch, then flight and falling stars |

- `held.png` is 2880 × 1800. Each row has 16 transparent 180 × 180 cells. The player pivot is (90, 90) with aim along positive X. Columns 0–3 are idle, 4–9 prepare, 10 releases and 11–15 follow through and recover. All indices start at zero. The generator draws every pose separately. `ARSENAL` stores row offsets, rotations, lengths, accents and audio pitches.
- `shots.png` is 160 × 120. Stormcaller, Soulreaper and Arcus Caeli each use four 40 × 40 frames, selected by distance travelled. The magic anchor is (20, 20) and the celestial arrow tip is (35, 20). The projectile keeps its firing weapon ID and the equipped arrow accent through weapon changes.
- `armPose` uses the pending attack and its release fraction. Normal attacks release halfway through the animation, or at 56% for Sunhammer. The active weapon and angle stay locked to the attack. `ARM_BEATS` supplies the original Ultimate offsets to both the pose selector and `V18_CAST`. Projectile travel, damage ticks, proc rolls and recovery stay in the existing game simulation.
- `drawUltimateField` paints large effects under combatants. Impact feedback draws before floating damage text. The Warden warning layer draws last among combat effects. `armFx` has a 56-entry limit separate from the damage scheduler. The game clock advances the effects. Reduced motion holds the idle and projectile frames, retains preparation and release poses, reduces particles, and suppresses shake and the decorative forge animation.
- The inventory shows rank, passive, power, base interval, reach, awakening and Ultimate details. The R control distinguishes locked, dormant, busy, ready and remaining cooldown. Awakening still costs 15 Ember Cores and 5 Amethyst Runes at +3. The existing save version, equipment rules and drop tables are unchanged.

### Rebuilding and verification

The standalone `ABYSSAL_DEPTHS_v18_Ultimates (1).html` contains the PNGs and metadata. Gameplay requires no asset server or package install. To edit the sprites, run `node art/legends/paint.cjs --embed` from the project root with Node 24 and `@napi-rs/canvas` 0.1.100 available. Omitting `--embed` regenerates the art directory only.

`node --test tests/combat.test.mjs` exercises all ten legends on their native classes and switches all ten on every class. The new tests check balance constants, atlas transparency, frame uniqueness, inventory sources, release direction and timing, proc feedback, direct hit counts, Ultimate impacts, expiry, forge costs, save round trips, reduced motion and a crowded Warden cast. Additional Chromium captures cover idle, windup, normal attacks, Ultimates, inventory, forge, pickup and controls at desktop and emulated mobile sizes. The release run passed all 139 tests, including 16 new scenarios. A separate Chromium run with networking disabled loaded the packaged HTML from a test response, entered The First Burial and registered a basic attack. The scripted preview arena uses stationary targets. Physical mobile devices and subjective audio mixing still need a human playtest.

Heavenfall retains its original targeting. It assigns one star per surviving hit target, up to three. With no surviving targets it schedules three ground strikes. Eclipse Brand retains two sweeps followed by a detonation on marked survivors. The animation follows these rules, including cases where fewer enemies are hit.

## The Void Warden · The Last Knight of Vael

The Warden previously had a dedicated introduction portrait and shared the generic boss renderer in combat. The new [combat atlas](art/bosses/void-warden.png) is a transparent 4096 × 4028 indexed PNG with 1,228 frames across 67 clips. It uses the portrait as a reference for the faceless helm, dark plate, gold trim and crystal blade. The original portrait still closes the entrance.

| Animation | Frames per clip | Use |
| --- | ---: | --- |
| Idle / walk | 16 each | Three forms. The idle clock moves the cloak, helm, runes and hanging links. Distance travelled advances the stride. |
| Melee / charge | 20 / 26 | Three forms. Twelve preparation frames lead into contact, follow-through and recovery. The moving part of the rush has six travel poses. |
| Fan / hurt | 10 / 4 | Three forms. The raised blade signals the volley. A short recoil plays between committed actions. |
| Pulse / ring | 20 each | The knight points at the selected anchor in forms II and III. He plants the blade for the marked band in form III. |
| Phase II / III | 20 each | A recoil opens cracks in the pauldrons, then the fragments lift away from the helmet. |
| Entrance / death | 26 / 46 | The sword rises before the Door. On release the knight kneels, drops the sword and loses the violet light. |

Directional clips use down, up and right views. Left mirrors the right view. The two transformations and the cinematic clips face the viewer. Every trimmed cell stores its source rectangle and the offset to the same ground contact point, with transparent space between cells. The builder checks for overflow before trimming.

`BOSS_SPRITE_SHEETS["void-warden"]` loads through the existing animation cache. `drawEnemy()` selects `drawVoidWarden()` through `BOSS_RENDERERS`. The renderer reads `wardenPose()` and calls `drawAnim()` with smoothing off. The cast, charge, recovery, hit and phase clocks come from the encounter. Only the entrance and release use the scene clock. The last kneeling pose also serves as the resting sprite.

The [Last Door painting](art/bosses/last-watch.webp) is a 600 × 600 WebP. The painting appears in the Warden cinematics. The arena uses violet stone and chain inlays. The three existing anchor models each have a link to the knight. Quieting one breaks its link and removes part of the seal at his feet. Ground outlines follow the actual cast geometry. The HUD also names the attack and the counter. Reduced motion keeps the warnings, progress and facing, uses still transition poses and suppresses afterimages and refraction.

`cinematicAttach()` gives the entrance and defeat a shared stage. `drawWardenFilm()` paints the carved leaves, loosening chains and sprite on that stage. Scene Archive uses the same clock and art. The original defeat prose and reward logic stay in the game. The atlas and Door are embedded once each in the HTML, separate from the small UI icons in `ABYSSAL_ART`.

### Rebuilding the combat atlas

Edit the [transparent parts sheet](art/bosses/warden-parts.png) and [pose and packing script](art/bosses/paint.cjs). The source sheet and Door painting were generated for this encounter. The script articulates the armour, joints, legs, sword, cloak and links, then adds phase damage and packs the poses. With Node 24, `@napi-rs/canvas@0.1.100` and `sharp@0.35.5` available, run `node art/bosses/paint.cjs` to regenerate the PNG. Add `--embed` to refresh the atlas and metadata in the game. These packages are only used for artwork builds. A clean rebuild reproduced the shipped PNG and HTML byte for byte.

## The Unfinished Stories

Morgwen uses the existing cauldron portrait and Rikket uses the Scrapwright bust. The journal and service offers pair the violet-green ward palette with the patient reply icon and warm brass with the casting icon. The ledger, slate, phial evidence and field case reuse the dispatch, stone, patient reply and cache art. Senn and Pell testify through writing and the watch book.

The crossing adds a Canvas lane with brass edging, directional marks and a striped shelter, plus a progress display with touch controls. The existing Ember Forge cart moves toward the Deepwarden gate as each shift crosses. The gate uses the ward asset. Turrets, runners, sparks and impacts use existing renderers. No new external images or dependencies are required.

## The Last Door

Six new 1672×941 WebP paintings occupy 2.56 MiB before base64 encoding. The single-file game embeds these files in `ENDING_PLATES` and decodes the selected picture when its sequence opens. The original `panel_end*` miniatures remain on the full ending pages. The watch and ascension scenes use a cloaked figure seen from behind so the same image works for each class.

| Ending | Composition and camera |
| --- | --- |
| [The Unread Page](art/endings/endSeal.webp) | The view approaches a small amber lantern and the solitary watcher, then settles on the chains across the Last Door. |
| [The Living Record](art/endings/endWitness.webp) | The camera pulls back from the parchment to show Mira and Eldrin working together in the morning sun. |
| [The Empty Register](art/endings/endSever.webp) | The broken binding fills the foreground. The eye follows the departing dead through the open threshold into pale green light. |
| [The Abyssal Ascendant](art/endings/endAscend.webp) | The camera draws close to the figure in violet light, then pulls back to show the crown of the immense shadow. |
| [The Fractured World](art/endings/endFracture.webp) | A lateral pan crosses the ruined bridge and the unmarked ferry between rival standards at sunset. |
| [The Hidden Truth](art/endings/endTruth.webp) | The view travels from the witnesses toward a pen and an open record in the silver-blue archive. |

`ENDING_DIRECTION` stores camera anchors, light, drift, alt text and sentence boundaries. The picture and atmosphere canvas move together. The captions are live HTML sourced from `DEPTHS_ENDINGS` and `STORY_ENDINGS`. Changing the wording may require adjusting sentence boundaries. Reduced motion keeps the full image still and the text opaque. Turning off **Atmosphere** disables the animated lighting and particles.

## Character and environment artwork

[Lysa’s sprite sheet](art/lysa.png) contains five rows of eight 32×44 cells. The first two rows show her resting and walking. The other three show her speaking while worried, relieved or grieving. Her sage hood, brass clasp and sealed statement connect the sprite to the existing portraits. Her short walk stays at Bed Four. The encounter still uses the original tile and line of sight. Reduced motion leaves her in a static pose.

Three 3×3 WebP sheets contain the floor illustrations in reading order. Each cell is 418×418 pixels. The standalone game embeds the same files, so it works offline.

| Chapter | Floors | Scene references |
| --- | --- | --- |
| The Name on the Stone | 1 | [The burial slab and a brass tag in candlelight](art/arrivals/scenes-1.webp) |
| The Whispers Beneath | 2–5 | [An empty ferry, the torn ledger, kneeling statues and Aldric’s throne](art/arrivals/scenes-1.webp) |
| The Borrowed Dead | 6–10 | [Root-bound bells, abandoned beds and laboratory glass](art/arrivals/scenes-1.webp), then [the colony’s heart](art/arrivals/scenes-2.webp) |
| A Promise in Iron | 11–15 | [The smiths’ gate, fallen star, engraved chains and furnace](art/arrivals/scenes-2.webp) |
| The Mercy of Winter | 16–20 | [Frozen shelves, royal portrait and Isolde’s diary](art/arrivals/scenes-2.webp), then [the sealed decree and crown](art/arrivals/scenes-3.webp) |
| The Last Witness | 21–25 | [Impossible stairs, the watch, a torn page, broken chains and the Last Door](art/arrivals/scenes-3.webp) |

Beyond floor 25 the abandoned lift and candlelit ruins alternate. Replays use the same images. The existing door, boss and ending sequences retain their own artwork.

## Special enemy animation

The five transparent PNG sheets each contain 24 rows of six 64×56 cells. The foot anchor is (32, 51). Each action has down, up, right and left rows. The left profile mirrors the right in the sheet. Front, rear and profile poses use separate pixel drawings. The game renders each cell at its native aspect ratio and selects windup, release and recovery frames from combat time.

The groups appear in idle, walk, attack, skill, hurt and death order. One frame from the idle group also supplies the lifetime Bestiary portrait.

| Sprite sheet | Attack and ability poses |
| --- | --- |
| [Skeletal Archer](art/specials/skeletalArcher.png) | Draw, loose and recover with a separate bright charged draw |
| [Abyssal Bomber](art/specials/abyssalBomber.png) | Raised arms, widening cracks and a hot core bursting through the ribs |
| [Bloodshade Assassin](art/specials/bloodshade.png) | Twin blades and a low dash, with a strip distortion while hidden and crimson afterimages on reveal |
| [Ironshield Undead Goblin](art/specials/ironshield.png) | Shield withdrawn, bash, lowered recovery and a braced impact pose |
| [Undead Cleric](art/specials/undeadCleric.png) | Staff thrust for bolts and a raised hand drawing embers during a healing chant |

The [pixel art source](art/specials/paint.cjs) uses the Node standard library. Run `node art/specials/paint.cjs --embed` with Node 24 to rebuild all five PNGs and refresh the embedded table in the standalone HTML. Omitting the flag only regenerates the PNGs. The existing arrow and spell atlases supply projectile flight and fire effects.

## Asset inventory

| Area | Finding | Implementation |
| --- | --- | --- |
| Playable classes | All four classes have distinct character art, walk and signature ability sheets. Class portraits and emblems are already defined. The signature HUD buttons used font glyphs. | Retained the classes and animation sheets. Added four signature ability badges to class selection and desktop and mobile controls. The skill tree reuses the existing class emblems. |
| Mira, Eldrin, and service NPCs | Mira’s dialogue cropped her world strip and varied frame and color. Eldrin used a static full-body asset. Orin and Morgwen already have distinctive service art. The workshop has its own interior and machinery. | Added eight drawn dialogue expressions apiece for Mira and Eldrin. Kept their world assets, player-uploaded sprite support, forge and witch animation, and workshop art. |
| Lysa and faction envoys | Bed Four used the same diamond as a ledger. All five delegation NPCs used a floating symbol in the dungeon and another copy in dialogue. | Lysa now appears in person in the ward and dialogue. Her existing portrait art remains in the epilogue. Each envoy displays a full-body sprite with a crest at their side. A crest never stands in for an envoy while their sprite loads. Each crest follows its faction through the world, minimap, dialogue, journal, and political epilogue. |
| Guardians, elites, and the Unwritten Echo | All five guardians had introduction art. Four had their own combat sheets. Elite affixes already had colored outlines, silhouettes, and overhead labels. The Echo looked like a regular Void Knight. | Added the Warden combat sheet and renderer detailed above. Retained the other four sheets, intro images, guardian scene plates, elite affix effects, Echo sprite and health bar, and the return emblem for the New Game Plus sentinel. |
| Biomes and scenery | The five biomes already have specific floors, props, lighting, chests, and combat hazards. Secret entrances were small colored squares. The Lift and the Last Door used the same simple geometry. | Retained biome assets and dungeon generation. Added a proximity hint and carved doorway for secret rooms, dormant and charged Lift art, and sealed and opened versions of the Last Door. |
| Records and interactables | Early investigation props shared an outline. Late chapter records were purple diamonds, and faction pickup types appeared identical. | Added distinct books, letters, ledger and stone silhouettes, three active anchor models and a quieted version, ward vial, reliquaries, supply caches, and ending-specific caches. Corresponding art appears in inspection panels and the late journal. |
| Gear, loot, and crafting | Standard weapons, armour, keys, Lift Sigils, and legendary relics already have authored assets. The Witness Thread and Key of the Last Door fell back to glyphs, and the Last Witness Plate shared a generic chest icon. The inventory fell back to text symbols for two existing materials. | Added art for both endgame relics and the Last Witness Plate. Connected it to the reward, inventory, equipment, and forge views. Reused existing Forge Shard and Ember Core icons in inventory. |
| HUD, journal, and choices | Major relationship signals were text, quest categories were visually identical, and recent ending achievements shared one symbol. The status HUD used system glyphs. | Added compact relationship and quest icons, distinct ending choice and achievement emblems, status badges, and New Game Plus art. Visible labels still communicate the meaning. |
| Combat feedback | Basic strikes, projectiles, abilities, ultimate effects, and biome hazards already have feedback. The Warden’s telegraphs used colored geometry alone. | Kept the established combat effects and attack geometry. Added separate charge, fan, pulse, and ring marks, a seal-break effect for the quieted anchors and hidden chamber, a sponsor-colored ward crest, and distinct ending effects. |
| Cinematics | The scene engine already provides camera motion, captions, audio, actor staging, and replay. Much of the added narrative relied on captions alone for its scene identity. | Added illustrated plates for six chapters, five guardians, five factions, six endings, the final decision, and New Game Plus. Artefacts have dedicated close-up art. Existing pause, skip, replay, and reduced-motion behavior remain available. |

[View the asset sheet](art/asset-sheet.png) · [Download the original PNGs](art/artwork-pngs.zip)

## Technical integration

The HTML contains 139 transparent PNGs in `ABYSSAL_ART`, with approximately 246 KiB of inline data. Screens use decorative images alongside visible labels. Canvas art uses cached decodes and the existing redraw loop, and it is scaled without smoothing. World markers obey the existing visibility rules. Game rules, map seeds, and save formats are unaffected by the art pass.

## Verification

The Chromium suite checks all 27 scene selections and the five envoy sprites, samples Lysa’s animation cells and both walk directions, and follows her rescue, escort and farewell choices. The reduced-motion check covers both her world and dialogue poses. The layout sweep checks slides from 320×640 to 1920×1080. Physical devices and other rendering engines were not tested.
