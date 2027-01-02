# Monsoon Mile: technical plan

Status: Phases 1 (renderer, camera, player movement), 2 (test track, one vehicle), 3 (the town), 4 (all vehicles, damage, explosions), 5 (traffic and pedestrians), 6 (crime, Heat, police), 7 (weapons and combat), 8 (day, night, weather), 9 (missions, economy, saving) and 10 (maps, menus, sound, accessibility, optimisation) are built.

## Principles

- **Data first.** Tuning, bindings, palettes and layouts live in `src/data/*.json`. Code reads them.
- **Fixed simulation, free rendering.** Physics and gameplay run at 60 Hz (`FixedLoop`). Rendering interpolates between the last two states.
- **Events between systems.** `EventBus` has a typed event map. The player controller does not know about particles, audio or police.
- **Seeded randomness.** World generation uses `Rng`, never `Math.random`.
- **Queries go through `PhysicsWorld`.** Colliders carry tags back to game objects.

## Frame

1. Sun shadow map, 2048², moved in whole shadow texels.
2. Hero layer: the player alone, on a grid that travels with them.
3. World layer: two targets (colour + reflectivity, object id + outline flag) and depth.
4. Finish each layer: screen-space reflections, selective outlines, mist.
5. Rain and effect sprites, tested against world depth.
6. Scale to the window, merging the layers by depth and adding back the sub-texel remainder.

Decisions worth knowing:

- **Why two layers.** With one layer, the world scrolls smoothly but the player snaps to whole texels, so they jitter against each other. Vehicles the player drives will use the hero layer too.
- **Zoom shows more texels.** The visible window grows from 480x270 to 600x337 at full speed. Resizing texels instead would make the picture crawl during every zoom.
- **Texel position is computed, not interpolated.** `surfacePoint` rebuilds world position from the whole-number grid coordinate. Interpolated positions differ in the last bits per frame and make fine patterns flicker.
- **No face is longer than 12 m.** `MeshBuilder` splits long quads. Clipping very long ones shifts their edges slightly each frame.
- **Upscale is nearest-neighbour with a one-pixel blend at texel seams.** At a whole-number scale with no offset the result is identical to nearest.
- **Colours stay in display space** throughout, so palette values in JSON are what appears on screen.
- **Sprites store palette region and normal, not colour.** They can be relit and recoloured without redrawing, which the 30 pedestrian outfits rely on.

## Vehicle handling

One downward ray per wheel carries the vehicle on springs. Each tyre has one grip budget shared between driving, braking and cornering, so asking for too much of one costs the others. On top of that sit deliberate arcade helpers:

- **Counter-steer help** turns the front wheels part-way into a slide.
- **Drift guidance** treats the steering as "how far sideways", so a power slide settles at an angle.
- **Handbrake spin** aims for a set rate of turn, because loose rear tyres alone swing round too lazily.
- **Raised tyre forces** act near the centre of mass, which is why the car leans but does not roll over.

All of it is in `src/data/vehicles.json`. The panel on the backquote key edits the running car; "Copy JSON" gives the block to paste back. Every value must have a slider in `tuningRanges.json`, and a test checks that.

At speed the car is deliberately calm: keys wind the wheel on more slowly the faster you go (`steerCalm`), and letting go stops the turn at once (`straighten`). A quick tap at 78 km/h turns the car about 2 degrees. The camera looks up to 13.5 m ahead.

Tyre grip is at its full slider value (2.5) for every model, so nothing slides in normal cornering; the handbrake gives a quick spin-turn. Lowering "Tyre grip" to about 1.3 and "Grip when sliding" to 0.82 brings long power slides back. Rain still takes 20% and puddles 35%.

If a car ends up in the water it is put back some way inland, facing away from the edge.

## The fleet

`vehicles.json` has a shared `base` tuning; each model lists only what differs. `VehicleMesh` draws each model with the tools in `BodyKit`.

- **Two and three wheels** use the same code with fewer rays. `balance` holds them upright, and the view leans the scooter into turns.
- **Boats** are a subclass, `Boat`, floating on four points.
- **Rarity** is `weight`. `chooseModel` picks among the models that fit a parking bay.

## Damage

`Damage` holds the rules and draws nothing. A sudden change of speed costs health in proportion to the model's `strength`. Then, all set in the `damage` block of `vehicles.json`:

| Health | Stage |
|---|---|
| every real knock | dents, which move the mesh corners near the hit |
| 65 | parts come off as physics debris (28 slots, oldest reused) |
| 42 | smoke, 60% power |
| 18 | fire, 35% power, a five-second fuse, and you may jump out at any speed |
| fuse ends | explosion: throws, damages and ignites what is within 8 m; walls take most of it |

A wreck is replaced by a fresh vehicle at its first parking place after 45 seconds, once nobody is near. `DamageView` turns the events into dents, smoke, fire and light. Zoya is thrown by a blast and hurt by it (see Police).

## The town

![Plan of Kesar Ghat](town-plan.png)

`src/data/town.json` holds the layout and `src/data/districts.json` what each district is made of. `buildTown` works in the planned order:

1. **Ground.** Overlapping land patches are cut into cells, so nothing is drawn twice. Everything else is water.
2. **Roads.** `RoadGraph` rounds corners, trims roads back at junctions and works out kerb lines. Traffic and pedestrians use the same graph. Traffic keeps left.
3. **Reserved places.** Car parks with a way out, rails and landmarks claim their squares in `GroundMap`, a one-metre map of what each spot is used for.
4. **Plots.** Buildings go along the roads, then inside the blocks, only on free squares.
5. **Props.** Lamps, lanterns, clutter and trees fill what is left.

Rules worth knowing:

- **Roads stay visible.** `heightLimit` works out how tall a building can be before it hides a main road from the camera. In lanes one storey may cover the near half.
- **Colliders stream.** Every collider costs time on each physics step however far away it is, so only those within about 110 m of the player exist. This cut the step from 0.40 to 0.03 ms.
- **Meshes come in 48 m chunks**, so three.js skips what is off screen. Far vehicles are frozen and hidden.
- **Steps rise at most 0.2 m.** The character controller cannot reliably climb more.
- **A building owns three ids in a row** (walls, awning, sign), so all of it fades together.

## Traffic

`LaneGraph` turns the road graph into one-way lanes joined by curved connectors through each junction. `Signals` runs the lights at the 12 busiest crossroads. `Traffic` drives up to 25 vehicles from a pool of 32 along them; `traffic.json` holds the numbers. Vehicles use the same physics and the same controls as the player. Long vehicles keep out of narrow lanes, and out of any road that leads only to narrow lanes.

- **Something in the way** is anything in `Obstacles`: each vehicle and person is a few circles. A driver obeys whichever one calls for the lowest speed, so a stopped car beyond a moving one still counts.
- **Junctions are booked.** A driver may enter only when nobody holds a conflicting path and there is room beyond for the whole vehicle. Only the front of a queue asks, and whoever has waited longest goes first.
- **Nothing waits for ever.** A booking held by a car that has stood for 25 seconds stops counting. Drivers waiting for each other in a ring are found, and one pushes on while the next backs off. A driver caught halfway round an obstacle backs up and tries again. Five-minute runs in several parts of town test this.
- **Stopping distance depends on what is ahead.** Drivers stop 5.5 m behind an empty vehicle, because they need that much to swing out round it.
- **Come and go out of sight.** Vehicles appear 47 to 84 m away and leave beyond 88 m.

## Pedestrians

`PavementGraph` joins pavements, crossings, lane edges, marsh verges, corners and shop doors. `Pedestrians` moves up to 40 people along it, fewer where there is less pavement; `people.json` holds the numbers.

- **An outfit is one row** in `outfits.json`: body, hair, headwear, bag, umbrella and colours. `PeopleArt` draws the layers once at start-up and the sprite shader colours them. There are six bodies, and each outfit is worn in four sets of colours (`streetPalette`), picked by who the person is (`rowFor`). Police and people with a name always look the same.
- **Zoya turns in sixteen steps**, everyone else in eight. Faces are only a few pixels wide, so a blob marked `even` is lit as if it all faced the viewer.
- **Whoever is inside a vehicle shows through the glass.** `BodyKit.crew` draws them once as somebody from the street and once as Zoya. `VehicleView.manned` shows them only while it is being driven.
- **Moods** are walk, wait, idle, chat, shelter, dodge, flee, report, fight, reel, tumble and down.
- **Crimes only announce themselves.** A witness who sees one needs 3.6 seconds to call it in, and gives up if Zoya gets close. That sends `crime:reported`, which raises the Heat.

## Police

Every number is in `police.json`. `Heat` holds the rules and `Police` decides who is sent; both run without a renderer.

- **Only reported crimes count.** A witness has to get through, or an officer has to see it. One crime reported by three people counts once. A car the police shot to pieces is not charged to Zoya.
- **Answers by tier.** 1: constables on foot, who arrest. 2: jeeps, each with a partner who gets out once she stops. 3: armed officers and roadblocks. 4: jeeps ram, and boats come if she is near the river. 5: both bridges shut and the streets half empty.
- **Losing them.** Officers have a range, a cone and need a clear line of sight. Unseen for three seconds, the Heat starts to drain, 2.5 times faster in another coat (swapped with F at five washing lines) or another vehicle. Being seen again updates the description. Reinforcements only come while the last sighting is under four seconds old, so breaking away works.
- **Arrest** takes 1.3 seconds of holding on. Rolling breaks it. While held she cannot climb into a vehicle.
- **Shots** are slow enough to see, spread more against a moving target, pass over a roll, and are at least 0.6 seconds apart however many officers there are.
- `PatrolCar` follows the lane graph until it has a clear run at her, ignores lights, and goes round traffic.
- **Afterwards.** Arrest: a fine, and out of the station door. Knocked out: the clinic, free of charge. Either way the police forget her.

`tests/support/escape.ts` has a plain driver try to get away from tiers 1 to 4, three times each. Every tier must be escapable, and no chase may drag on for four minutes. Tier 5 is meant to be close to hopeless and is not in that test.

## Combat

Every number is in `weapons.json`; where ammunition lies is in `pickups.json`. All of it runs without a renderer except `CombatView` and `WeaponArt`.

- **Aim.** The mouse is projected onto a plane at chest height, so pointing at someone aims at them and not at the ground behind. Aiming turns Zoya but never slows her. A gun is lowered while she sprints.
- **Hands and wrench** hit in combos of three, and the third blow floors them. Early blows push very little, so the next one still reaches.
- **Guns** fire shots that take time to arrive. A flare is lobbed at the spot she points to and burns where it lands. An empty gun reloads by itself.
- **Smoke** blocks the sight of officers and witnesses alike.
- **Nobody dies.** People reel, fall, and get up again later. An armed officer who is knocked out drops a pistol.
- **Gunfire** scares people and holds up traffic, and is a crime if someone reports it.
- **Officers in cover.** When she has a gun out, armed officers look for a van, wall or crate that hides them, crouch behind it, and step out to shoot.
- **Weapon art** is drawn at start-up in 16 directions, and again larger for pickups and the belt.

## Sky and weather

Every number is in `sky.json`. `Sky` is the clock, the weather and the light. It draws nothing: the renderer asks it for `light()` and the streets ask it for `conditions`.

- **A day lasts 18 minutes.** Colours are mixed between keyed hours, so the four toon bands turn grey at dawn, orange at dusk and blue at night.
- **One light throws shadows:** the sun, then the moon. Each fades out before the other takes over. The sun moves in steps of about two seconds, because turning it every frame would make all shadow edges crawl.
- **Weather** is clear, drizzle, downpour or storm, and picks the next kind by chance. Changes take a few seconds. The ground soaks in 24 seconds and dries in just over two minutes, and grip and puddles follow it.
- **Who notices.** Night and storms thin out the crowd and the traffic, and shorten how far officers and witnesses can see.
- **Lamps** each have their own moment to come on. At most eight lamps on screen are real lights. Halos and headlight beams are additive sprites. Lit windows carry their switch-on time in their brightness, so the shader needs no list of them.
- **Lightning** flashes at most once in seven seconds and can be turned off. `sky:lightning` carries the delay for the thunder.
- The two test levels hold one hour and one weather, so handling can be compared.

## Missions

The five missions are lists of steps in `missions.json`; the cast is in `cast.json`. `Adventure` ties the story, the side jobs and the shops together, and all of it runs without a renderer.

- **A step is one of eleven kinds:** go, talk, board, collect, use, deliver, signal, chase, defend, steer, escape. Each kind is one class in `Tasks`. A new mission made of these needs no code.
- **Checkpoints** record the place, the vehicles, the clock and the cargo. A clock comes back with a fair share of its time, and cargo with at least 60%. After a failure the player may go back to the checkpoint, start again or leave it.
- **`Fleet`** owns the vehicles missions bring along and drives them with `PatrolCar` and `PatrolBoat`. A ram by the player hurts a mission foe far more than an ordinary crash, and costs the player's own car a third of the usual damage. Jeeps hit, fall back and come again.
- **The escorted truck waits** when Zoya falls behind, and pulls itself free when caught on something.
- **`paid`** missions keep the constables away, so that harbour men are the only trouble.
- **Spoken lines** are under 18 words, and a test counts them.

**Side jobs** are in `sideJobs.json`: rickshaw fares, three races and twenty lanterns. Race rivals beyond 90 m are not simulated; they are moved from gate to gate at 86% of their top speed. Two that come back at the same spot are set one behind the other.

## Money and saving

- **Prices** are in `shops.json` and `coats.json`. Garages repair, respray and upgrade; upgrades belong to a model, not to one car. The two houses heal, pass eight hours, and keep one vehicle each.
- **The save** is one entry in localStorage. It is written shortly after anything that matters, every 20 seconds, and when the page closes. At sea it remembers the last dry ground.
- **Reading a save** checks every field and drops what it does not know. A save that cannot be read at all is kept under `monsoon-mile.save.unreadable`.
- **To change its shape,** raise `VERSION` in `Save.ts` and add an entry to `MIGRATIONS` that turns the old version into the next.

## Maps

`MapArt` draws the town once, north up, at two pixels per metre. Both maps use that picture and the same marks.

- **The small map** is turned 45 degrees, because the view looks north-west: up on the map is up on the screen. It zooms out with speed. The mark that matters stays at the edge when it is further off.
- **Police** show with their true range and cone, straight from `Police.watchers`, so night, storms and a change of coat shrink them.
- **The whole map** (M) is north up. Names are left out where there is no room.

The large map redraws the town as shapes at every zoom, so it stays sharp. A click or a tap marks a place; `Guide` finds the way
there along the lane graph and both maps draw it. Her own mark comes before the job's. Lanterns are counted by district, and once
half are found each of the rest gets a circle that contains it, off centre.

## Delhi

A second city, chosen on the title or from the pause menu, or with `?city=delhi`. `data/city.ts` is the only place that knows which one
is open: it hands the same systems another town, cast, set of jobs and save key. Each city has its own saved game.

- **The map follows the real one, shrunk.** Ring Road, Connaught Place, Kartavya Path, the Yamuna and its bridges lie in their real order and
  directions, and districts, roads and monuments have their real names. Distances are squeezed, more so towards the edges. People, firms and jobs are invented.
- **Holy places** are landmarks with `holy: true`: gurdwaras, mandirs, mosques, a dargah, churches, the Lotus Temple, Akshardham and Raj Ghat. All
  can be walked into. Inside, tools go into the bag, blows are refused, shots from outside vanish at the wall and smoke does not burst.
  Officers never cross the boundary; they wait on the pavement, and the Heat cools as usual once she is out of sight.
- **Gates** have bollards with a barrier between them in a collision group that only vehicles look for, as a scooter is no wider than a person.
- **Each holy place has a design of its own**, after the real building: one kind of landmark each, in `town/holy/` (Gurdwaras, Mandirs, Masjids,
  Churches), from shared pieces in `Parts` (onion domes, curved and stepped towers, minarets, pavilions). All keep the free middle bay on every
  side. A test compares the outlines of their roofs, so no two can be alike.
- **Crowds** (`ai/Visitors`) come to the holy places and the famous sights, as listed under `crowds` in `data/delhi/look.json`. When Zoya comes near,
  each place feels out where the floor and walls are, one metre at a time, over a few frames. Visitors then stroll, talk, queue, take pictures,
  sit and pray within it. They step aside for her and run from shots. Where fighting is allowed, one who is threatened, or about to be run over, becomes an
  ordinary passer-by, so all the usual rules apply. They are gone once she is 80 metres away.
- **No figures are shown** in any of them: a canopy and covered throne in the gurdwaras, a closed curtain and lamps in the mandirs.
- **Lamp posts stand back** on bends and at corners in both cities, where cars that cut it fine used to hit them.

### Its streets

`data/delhi/look.json` is what makes a street in Delhi look like one, and Kesar Ghat has no such file, so it is unchanged. It holds the colours
of the pavements, kerbstones, tanks and three-wheelers, and for each style of district what stands at the roadside, how close together, and
whether there are wires and bunting. Everything drawn from it has dice of its own.

- `StallPlanner` puts tapris, carts, cows and name boards just behind the pavement before the buildings are planned, which then fit round them.
  It keeps off the corners, the holy ground and the places a story needs, and never hides a road. `Bazaar` draws them, in a frame (`Spot`) where
  every stall faces the same way, and says who stands there. Those people never move; `StreetView` draws the ones in view.
- `Facades` adds ledges, balconies, coolers, painted walls and hoardings to a building. `Overhead` hangs wires and bunting. `RoadPainter`
  adds patches, speed breakers and the word for "slowly".
- `Homes` builds the houses, by the `home` of each recipe in `styles.json`: shops with flats over them, havelis, builder floors on stilts, blocks
  of flats of three to seven floors, and bungalows. Parts fixed to a wall are drawn without the sides that the camera never sees, which halves them.
- `Signs` writes in Hindi from `words.json`, where each word is rows of pixels, so no font is needed.
- `missions/Tapris` lets her stop at a stall. `tapris.json` has the price, the health it gives back and what is said about it.

### What goes on there

None of this exists in Kesar Ghat. It is switched on by `look.json`, and its numbers are in `data/delhi/`.

- **Metro** (`metro.json`, `town/Metro`, `MetroView`, `missions/MetroRide`): trains on raised tracks beside the map's edges, where no road is hidden, and
  entrances everywhere else. Rides cost a little, move the clock on, and are refused during a chase or a timed round.
  The ticket window (`ui/MetroBoard`) is a line map drawn from `map` in `metro.json`; `missions/MetroMap` finds the way and the changes.
- **Foot over bridges** (`town/FootBridge`): one over each busy road with room for its stairs. Stairs are slopes to the physics. `PavementGraph` adds
  four stops for each, so people use them; `heightAt` tells those on top from those underneath by the height they came from.
- **Cinemas** (`films.json`, `town/Cinema`, `missions/Cinema`) and film posters (`town/Posters`), on the halls, on walls of their own and on houses.
  Every film and hall is made up.
- **Street talk** (`slang.json`, `ui/Banter`): short lines over people's heads, switched off with the subtitles.
- **Bustle** (`bustle.json`, `ai/Bustle`): cows, dogs and monkeys (`Animals`), cricket, wedding processions and the parade (`Gatherings`), and queues
  at bus shelters. Buses stop for them. Traffic sees all of it as obstacles. `render/Stock` draws it from a few shared meshes.
- **Festivals** (`world/Festivals`) follow a cycle of days, or the player's choice in the settings: Diwali, Holi, Republic Day.
- **Holy places** have things to do (`devotions.json`, `missions/Devotions`). They heal, and cool the Heat a little. Her hair is covered while she is inside.
- **Keepsakes, pictures, lunches** (`Relics`, `Photos`, `Tiffins`) and the motor market and clothes in `Shops` and `data/wardrobe`.
- **Sounds of places** (`audio/Places`): hymns, bells, the call to prayer at five hours, hawkers, stations and bands, played by instruments or by voices
  without words. At most two are heard at once. `tests/audio.test.ts` keeps count of the notes.

## Languages

`core/Tongue` turns English text into Hindi or Punjabi as it is written to the page. The English text is the key, in `data/tongues/`, and `{}` stands
for whatever is filled in, which is translated too. Text without an entry stays in English: for now the lessons, the jobs in Kesar Ghat, the facts about
monuments and some shop notes. A test fails when a job in Delhi has a line without a translation. Signs, street names and the debug panel are left as they are.

## Offline

`tools/offline.ts` writes `sw.js` at the end of a build. It keeps a copy of every file, under a name that changes with them. The page itself is asked
for from the internet first, for three seconds, so a new version shows at once. It only runs over https or on localhost, which browsers insist on.

## Lessons

`Lessons` gives a new player six small things to do, one at a time, in `lessons.json`. Each is done once and saved. The text names
actions in braces, which `Input.fill` turns into the key, button or thumb that does them now. They wait while a job is under way.

## Touch

`TouchPad` lies over the view on a touch screen: a stick wherever the left thumb lands (at the wheel, a left and a right arrow instead), buttons under the right one, and a button that
names whatever there is to do here. It feeds `Input.touch`, which `Input` reads along with keys and gamepads, so nothing else knows
about it. `Input.device` follows whatever was used last. The style sheet moves the display round the thumbs under `data-touch`.
Phones start with light graphics, pause when held upright, and get help with aiming. `npm run phone` serves the build to the local network.

## Menus and settings

`Screens` describes the title, the pause menu and the settings as plain lists, and `MenuView` shows them for keyboard, mouse and gamepad.

- **Settings** are stored apart from the saved game under `monsoon-mile.settings`, with their own version. A bad entry goes back to its standard value and the rest are kept.
- **Bindings.** A key may mean one thing on foot and another at the wheel. Taking a key that is in use swaps the two, so nothing loses its key. Escape and the gamepad's Menu button cannot be given away.
- **Comfort:** subtitles, screen shake, flashes (lightning, muzzle flashes, blasts; police lamps change slowly), three text sizes, markers for colour-blind eyes, aim assist, key list. A test simulates two kinds of colour blindness and measures how far apart the markers are.
- **Aim assist** only helps against people who are after Zoya, within 16 degrees and with nothing solid between.
- **Light graphics** leaves out reflections and halves the shadow map, the rain and the output resolution on dense screens.
- The town goes on behind the title, and nobody can hurt Zoya there. Everywhere else a menu stops the game.

Graphics are automatic unless chosen: `Pace` watches the middle frame time in play, turns the picture down once if it is slow, and
turns it back up if that did not help. Clicking another window pauses, as leaving the tab does.

## Sound

Everything is made from oscillators and noise. `sounds.json` holds the effects, engines and voices, and `radio.json` the music.

- **Nothing exists until the first key or click,** as browsers require. Scripted runs are silent unless `&sound` is added.
- **`Mixer`** has one channel per slider, each with a way in for the game, which menus silence, and one for the menus. A limiter catches peaks. At most 26 short sounds play at once. What gets past the limiter has 2 dB of room above it, so nothing clips with every slider full.
- **Engines.** The physics has no gears, so `Revs` works out gear and revs from speed and pedal. The nearest four other engines and two sirens are heard.
- **Radio.** Songs are written as notes in bars. `arrange` turns them into times, and `Radio` hands them to the sound card a third of a second ahead. Stations go on while nobody listens.
- **Voices** are babble at a pitch for each person. Biju's comes through a handset.

## Folders

```
src/
  core/        Game (frame order), FixedLoop, EventBus, Input, Bindings, Rng, math
  render/      PixelPipeline, PixelGrid, CameraRig, MeshBuilder, SpriteRaster, SpriteBatch, Fx, OcclusionFader
    shaders/   common, surface, sprite, beam, post
  physics/     PhysicsWorld
  world/       Area (levels from data), TrackPath, LapTimer, LooseProps, FloraArt, Wetness, Sky, Kit (building parts)
    town/      Town, RoadGraph, RoadPainter, GroundMap, PlotPlanner, Landmarks, Clutter,
               Monuments and Shrines (Delhi), Shapes (domes, halls, stairs they share), Holy (where nobody fights)
      holy/    Gurdwaras, Mandirs, Masjids, Churches, and the Parts they are made of
  characters/  PlayerController, Zoya (health, cash, coat, arrests), Health, VaultProbe, Stamina, PlayerSprite, ZoyaArt, PeopleArt, Pose
  ui/          Hud, StoryHud (objective, dialogue, arrow), Screens (title, pause, settings), MenuView,
               MiniMap, MapView, MapArt, TouchPad, DebugPanel, TuningPanel
  data/        render, camera, player, bindings, palette, vehicles, tuningRanges, testTrack, testYard, town, districts,
               traffic, people, outfits, uniforms, coats, police, weapons, pickups, sky,
               missions, cast, sideJobs, shops, sounds, radio, city (which city is open)
    delhi/     town, missions, cast, sideJobs, shops, pickups, styles
  vehicles/    Vehicle and Boat (physics), Driving (doors), VehicleMesh, BodyKit, VehicleView, VehicleFx, SkidMarks,
               Headlights, Damage (rules), DamageView, Dents, Debris
  ai/          LaneGraph, Path, Signals, Obstacles, Traffic, TrafficPool, PavementGraph, Pedestrians, Emotes,
               StreetLife (runs them all), StreetView (draws them)
  police/      Heat, officers, patrol cars and boats, roadblocks, bridge gates, cover
  combat/      Arsenal (belt and ammunition), Combat (Zoya's side), Shots, Smoke, Pickups, WeaponArt, CombatView
  missions/    Adventure (ties it together), Missions, Tasks, Stage, Fleet, Talk, Cast, Fares, Races, Lanterns, Shops, Menu,
               Guide (way on the maps), Lessons,
               AdventureView, ItemArt, MarkColors
  save/        Save (schema, migrations, checks), Settings
  audio/       Mixer, Engine, Radio, Soundscape (events and town to sound)
tests/         Vitest, including simulations against the real physics world
tools/         verify.mjs, browser checks; offline.ts, the service worker
```

## Phases

| # | Adds | Main risk and answer |
|---|---|---|
| 2 | Test track, one car, ray suspension, tuning panel | Handling that is dull. Tune by driving before adding more vehicles. |
| 3 | Kesar Ghat: road graph, plots, props, chunks, culling | Traffic that cannot fit. The lane graph is authored first and buildings are placed around it. |
| 4 | Ten vehicles, damage, explosions | Debris cost. Pool it and cap active bodies. |
| 5 | Traffic and pedestrians | Deadlock. Junction reservations with a timeout, checked by a long headless run. |
| 6 | Crime, Heat, police | Heat that cannot be shaken. Simulated escapes from tiers 1 to 4 as a test. |
| 7 | Weapons and combat | Readability at 24 px. Large tells and strong hit feedback. |
| 8 | Day, night, weather | Light count. Eight real lights nearest the camera, halos for the rest. |
| 9 | Missions, economy, saving | Broken saves. Versioned schema with migrations and round-trip tests. |
| 10 | Full HUD, audio, menus, accessibility, optimisation | Integrated graphics. Measure on a real target laptop. |

## Commands

```
npm run dev         play at http://localhost:5173, or add ?level=track or ?level=yard for the test levels
npm run typecheck
npm test
npm run build
npm run phone       builds, then serves the game to phones on the same network
npm run verify      browser checks against the build; needs Google Chrome; screenshots go to .verify/
                    (node tools/verify.mjs town runs one section: yard, track, fleet, town, streets, police, combat, sky, story, menus, maps,
                    delhi, touch, sound, page; a scripted run, ?test, takes &save to let it save, &title for the title and &sound for sound)
```
