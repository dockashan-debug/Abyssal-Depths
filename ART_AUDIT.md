# Abyssal Depths visual asset audit

The game ships as a self-contained HTML file. The audit reviewed the embedded sprite tables, encounter renderers, canvas HUD, menus, loot screens, dialogue, and cutscenes. The baseline artwork includes shaded pixel sprites with dark outlines, warm brass highlights, and distinct biome palettes. The world sprites use the same outline treatment. The arrival panels give each location a full scene beside its existing narration.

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
| Guardians, elites, and the Unwritten Echo | The five guardians have bespoke combat art and intro presentation. Elite affixes already have colored outlines, silhouettes, and overhead labels. The Echo looked like a regular Void Knight. | Retained the guardian sheets, intro images, and elite affix effects. Added guardian scene plates, an Echo sprite and health bar, and a return emblem for the New Game Plus sentinel. |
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
