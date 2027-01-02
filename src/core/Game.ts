import { BufferGeometry, Mesh } from 'three';
import { TOOLS, type ToolId } from '../combat/Arsenal';
import { NO_FIGHT, type FightIntent } from '../combat/Combat';
import { CombatView } from '../combat/CombatView';
import { StreetLife } from '../ai/StreetLife';
import { StreetView } from '../ai/StreetView';
import { BustleView } from '../world/BustleView';
import { MetroView } from '../world/MetroView';
import { patrolPool, trafficPool } from '../ai/TrafficPool';
import { PlayerController, type PlayerIntent } from '../characters/PlayerController';
import { PlayerAnimator } from '../characters/PlayerSprite';
import { drawZoya, type ActorArt } from '../characters/ZoyaArt';
import { Zoya } from '../characters/Zoya';
import { CITY, travel } from '../data/city';
import { COATS } from '../data/wardrobe';
import palette from '../data/palette.json';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { PoliceView } from '../police/PoliceView';
import { CameraRig } from '../render/CameraRig';
import { OcclusionFader } from '../render/OcclusionFader';
import { FORWARD, RIGHT } from '../render/PixelGrid';
import { LAYER, PixelPipeline } from '../render/PixelPipeline';
import { SpriteBatch } from '../render/SpriteBatch';
import { DebugPanel } from '../ui/DebugPanel';
import { Hud, type HudState } from '../ui/Hud';
import { TuningPanel } from '../ui/TuningPanel';
import { createVehicle } from '../vehicles/Boat';
import { Damage } from '../vehicles/Damage';
import { DamageView } from '../vehicles/DamageView';
import { Debris } from '../vehicles/Debris';
import { Driving } from '../vehicles/Driving';
import { Headlights } from '../vehicles/Headlights';
import { SkidMarks } from '../vehicles/SkidMarks';
import { NO_CONTROLS, type Vehicle, type VehicleControls } from '../vehicles/Vehicle';
import { DAMAGE, vehicleSpec, type Tuning, type VehicleSpec } from '../vehicles/VehicleData';
import { VehicleFx } from '../vehicles/VehicleFx';
import { buildVehicle } from '../vehicles/VehicleMesh';
import { VehicleView } from '../vehicles/VehicleView';
import type { Area } from '../world/Area';
import { drawFlora, FLORA_ROWS } from '../world/FloraArt';
import { LapTimer } from '../world/LapTimer';
import { LooseProps } from '../world/LooseProps';
import { Sky } from '../world/Sky';
import { Wetness } from '../world/Wetness';
import { EventBus } from './EventBus';
import { Adventure } from '../missions/Adventure';
import { missionPool } from '../missions/Fleet';
import { AdventureView } from '../missions/AdventureView';
import { FLEET } from '../missions/MissionData';
import { SHOPS } from '../missions/Shops';
import { Saves, type SaveData, type Shelf } from '../save/Save';
import { markColors } from '../missions/MarkColors';
import type { Menu } from '../missions/Menu';
import { STATIONS } from '../audio/Radio';
import type { PlaceKind, Source } from '../audio/Places';
import { speak } from './Tongue';
import { EARSHOT } from '../audio/Mixer';
import { Soundscape } from '../audio/Soundscape';
import { Settings, TEXT_SIZES, type SettingsData } from '../save/Settings';
import { drawTown } from '../ui/MapArt';
import { MapView } from '../ui/MapView';
import { Banter } from '../ui/Banter';
import { MenuView } from '../ui/MenuView';
import { MiniMap, type MapState } from '../ui/MiniMap';
import { Screens } from '../ui/Screens';
import { StoryHud } from '../ui/StoryHud';
import { TouchPad, type TouchState } from '../ui/TouchPad';
import { FixedLoop } from './FixedLoop';
import type { Action } from './Bindings';
import { Input } from './Input';
import { Pace } from './Pace';
import { lerp, type Vec3 } from './math';
import { Rng } from './Rng';

const PLAYER_ID = 65000;
const VEHICLE_IDS = 40000;
const SIMULATED_RANGE = 90;
/** Vehicles further than this from the middle of the view are off screen, shadows included. */
const DRAWN_RANGE = 48;
/** How fast time goes while the tool wheel is open. */
const CHOOSING = 0.25;
/** How far from the middle of a phone the view may let its subject drift, as a share of the way to the edge. Small, as the eye expects it in the middle. */
const CLEAR = { x: 0.14, y: 0.16 };
/** Each of her clothes twice: as it is, and with a scarf over her hair for holy places. */
const CLOTHES = COATS.map(({ primary, secondary, legs, accent }) => ({ primary, secondary, ...(legs && { legs }), ...(accent && { accent }) }));
const WORN = [...CLOTHES, ...CLOTHES.map((c) => ({ ...c, hair: '#f08a2a' }))];
const FOAM = '#cfeee6', DUST = '#b9b39a';
/** From the soles to the seat of a sitting figure. */
const HIP_HEIGHT = 0.64;

/** How the page wants the game to begin. */
export interface Opening {
  /** Where the saved game and the settings are kept. Null forgets both. */
  shelf: Shelf | null;
  /** Begin at the title and not in the street. */
  title: boolean;
  /** Teach the basics to whoever has not had them. */
  lessons: boolean;
  /** Called once the player leaves the title, during a press. */
  begun: () => void;
  /** Makes the sound card available, or null for silence. */
  sound: () => BaseAudioContext | null;
}
const QUIET: Opening = { shelf: null, title: false, lessons: false, begun: () => undefined, sound: () => null };

/** Owns every system and the frame order: input, fixed simulation, interpolation, render. */
export class Game {
  readonly events = new EventBus();
  readonly input = new Input();
  readonly area: Area;
  readonly player: PlayerController;
  readonly pipeline: PixelPipeline;
  readonly rig: CameraRig;
  readonly driving: Driving;
  readonly zoya: Zoya;
  readonly vehicles: Vehicle[] = [];
  readonly damage: Damage;
  readonly debris: Debris;
  readonly laps: LapTimer | null;
  /** Traffic and people. Only the town has any. */
  readonly street: StreetLife | null = null;
  readonly sky: Sky;
  /** Missions, side jobs and shops. Only the town has them. */
  readonly adventure: Adventure | null = null;
  readonly settings: Settings;
  readonly sound: Soundscape;
  time = 0;
  /** The title, the pause menu or a list opened from them. The game stands still behind it, except behind the title. */
  screen: Menu | null = null;
  private atTitle = false;
  private readonly screens: Screens;
  private readonly miniMap: MiniMap | null = null;
  readonly mapView: MapView | null = null;
  private readonly touchPad: TouchPad | null = null;
  private readonly begin: () => void;

  private readonly loop = new FixedLoop(60);
  private readonly wetness: Wetness;
  private readonly animator = new PlayerAnimator();
  private readonly fader = new OcclusionFader();
  private readonly art: ActorArt = drawZoya();
  private readonly playerSprite: SpriteBatch;
  private readonly views: VehicleView[] = [];
  private readonly props: LooseProps;
  private readonly skids: SkidMarks;
  private readonly headlights: Headlights;
  private readonly vehicleFx: VehicleFx;
  private readonly damageView: DamageView;
  private readonly streetView: StreetView | null = null;
  private readonly bustleView: BustleView | null = null;
  /** Set by the page, which is told by the browser whether the game can be installed. */
  installer: () => { ask: (() => void) | null } | null = () => null;
  private standing: Source[] | null = null;
  private readonly metroView: MetroView | null = null;
  private readonly policeView: PoliceView | null = null;
  private readonly combatView: CombatView | null = null;
  private readonly adventureView: AdventureView | null = null;
  private readonly storyHud: StoryHud | null = null;
  private readonly banter: Banter | null = null;
  private readonly menuView: MenuView;
  private readonly saves: Saves | null;
  private near: Vehicle[] = [];
  private readonly hud: Hud;
  private readonly debug: DebugPanel;
  private readonly tuning: TuningPanel;
  private readonly shown: Vec3 = { x: 0, y: 0, z: 0 };

  private constructor(readonly physics: PhysicsWorld, build: (physics: PhysicsWorld) => Area, canvas: HTMLCanvasElement, private readonly ui: HTMLElement, { shelf, title, sound, lessons, begun }: Opening) {
    this.area = build(physics);
    this.settings = new Settings(shelf);
    this.sound = new Soundscape(this.events, sound);
    const { data } = this.area;
    this.wetness = new Wetness(data.seed);
    // The two test levels keep one hour and one weather, so that handling can be compared from day to day.
    this.sky = this.area.streets ? new Sky(data.seed + 3, this.events) : new Sky(1, this.events, 14.5, 'downpour');
    this.sky.held = !this.area.streets;
    this.pipeline = new PixelPipeline(canvas, this.wetness.texture(), this.wetness.span);
    const { scene, surfaceMaterial, shadowMaterial, instancedSurface, instancedShadow } = this.pipeline;

    for (const part of this.area.meshes) {
      const solids = new Mesh(part.build(), surfaceMaterial);
      solids.layers.set(LAYER.solid);
      solids.matrixAutoUpdate = false;
      scene.add(solids);
    }
    this.addTrees();

    this.playerSprite = new SpriteBatch(1, this.art.atlas, WORN.map((w) => ({ ...palette.actors.zoya, ...w })), this.pipeline.shared, 0.55, false, 0.75);
    this.playerSprite.mesh.layers.set(LAYER.hero);
    this.playerSprite.shadow.layers.set(LAYER.spriteShadow);
    scene.add(this.playerSprite.mesh, this.playerSprite.shadow);

    this.props = new LooseProps(physics, data.props ?? [], instancedSurface, instancedShadow);
    this.skids = new SkidMarks(surfaceMaterial);
    this.skids.mesh.layers.set(LAYER.sprite);
    scene.add(...this.props.meshes, this.skids.mesh);

    const surroundings = {
      surfaceAt: this.area.surfaceAt,
      waterSurfaceAt: this.area.waterSurfaceAt,
      isPuddle: (x: number, z: number) => this.wetness.isPuddle(x, z) && !this.area.raisedAt(x, z),
      wetness: () => this.wetness.level,
    };
    const rng = new Rng(data.seed + 1);
    const show = (vehicle: Vehicle, color = rng.pick(CITY.look?.paint[vehicle.spec.id] ?? vehicle.spec.colors)): void => {
      const view = new VehicleView(vehicle, buildVehicle(vehicle.spec, color, VEHICLE_IDS + this.views.length * 2), color, surfaceMaterial, shadowMaterial);
      this.vehicles.push(vehicle);
      this.views.push(view);
      scene.add(view.root);
    };
    // Vehicles of one model share their tuning, so the panel changes all of them at once.
    const tunings = new Map<string, Tuning>();
    const tuningOf = (spec: VehicleSpec): Tuning => {
      const tuning = tunings.get(spec.id) ?? { ...spec.tuning };
      tunings.set(spec.id, tuning);
      return tuning;
    };
    (data.vehicles ?? []).forEach(({ model, at: [x, z], heading }, i) => {
      const spec = vehicleSpec(model);
      show(createVehicle(physics, spec, tuningOf(spec), surroundings, this.events, { x, y: 0, z }, heading, i));
    });
    const pool = this.area.streets ? trafficPool(physics, surroundings, this.events, rng, this.vehicles.length, tuningOf) : [];
    for (const v of pool) show(v);
    const patrol = this.area.streets ? patrolPool(physics, surroundings, this.events, this.vehicles.length, tuningOf) : [];
    for (const v of patrol) show(v);
    const guests = this.area.streets ? missionPool(physics, surroundings, this.events, this.vehicles.length, tuningOf) : [];
    guests.forEach((v, i) => show(v, FLEET[i]?.color));
    // Vehicles she left outside her houses stand there again.
    this.saves = shelf && this.area.streets ? new Saves(shelf) : null;
    const saved = this.saves?.load() ?? null, kept = new Map<string, Vehicle>();
    for (const [house, { model, color }] of Object.entries(saved?.kept ?? {})) {
      const bay = SHOPS.find((s) => s.id === house)?.bay, spec = vehicleSpec(model);
      if (!bay) continue;
      const v = createVehicle(physics, spec, tuningOf(spec), surroundings, this.events, { x: bay.at[0], y: 0, z: bay.at[1] }, bay.heading, this.vehicles.length);
      show(v, color);
      kept.set(house, v);
    }

    this.pipeline.setLamps(this.area.lamps);
    for (const h of this.area.halos) this.pipeline.fx.addHalo({ ...h, p: h.position });

    this.player = new PlayerController(
      physics,
      { waterSurfaceAt: this.area.waterSurfaceAt, wetnessAt: (x, z) => this.wetness.at(x, z) },
      this.events, this.area.spawn,
    );
    this.driving = new Driving(physics, this.player, this.events);
    this.vehicleFx = new VehicleFx(this.pipeline.fx);
    this.damage = new Damage(physics, this.events, this.vehicles);
    this.zoya = new Zoya(physics, this.events, this.player, this.driving, this.damage, this.area.washing ?? []);
    this.debris = new Debris(physics, scene, new BufferGeometry(), surfaceMaterial, shadowMaterial);
    this.damageView = new DamageView(this.events, this.views, this.damage, this.debris, this.pipeline.fx, this.skids, this.pipeline.options);
    this.headlights = new Headlights(this.views, this.pipeline);
    this.laps = this.area.track
      ? new LapTimer(this.area.track, (seconds, best) => this.events.emit('lap:finished', { seconds, best }))
      : null;
    this.rig = new CameraRig(this.area.spawn);
    this.hud = new Hud(ui, (action) => this.input.label(action), () => this.input.device === 'pad');
    this.menuView = new MenuView(ui);
    this.menuView.onTouch = (what) => this.sound.touch(what === 'move' ? 'menuMove' : what === 'pick' ? 'menuPick' : 'menuBack');
    this.debug = new DebugPanel(ui, this.pipeline.options, this.sky, () => this.startOver());
    this.tuning = new TuningPanel(ui);
    const first = this.vehicles[0];
    if (first) this.tuning.show(first.spec, first.tuning);
    this.connectEffects();
    this.connectNews();
    // Queries need one step before they can see new colliders.
    physics.step();
    if (this.area.streets) {
      this.street = new StreetLife(this.area.streets, physics, this.events, this.damage, pool, patrol, this.zoya, this.area.waterSurfaceAt, data.seed);
      this.streetView = new StreetView(this.street, this.views, this.pipeline, this.events);
      if (this.street.bustle) this.bustleView = new BustleView(this.street, this.pipeline, this.events);
      if (this.area.streets.stations) this.metroView = new MetroView(this.pipeline);
      this.policeView = new PoliceView(this.street, this.views, this.pipeline);
      this.combatView = new CombatView(this.street, this.pipeline, this.events);
      const { art } = this.combatView;
      const pictures = TOOLS.map(({ id, name }) => ({ name, picture: art.icon(id) }));
      this.hud.hang(pictures);
      this.street.populate(this.area.spawn);
      const { area: { waterSurfaceAt: waterAt, streets: { map } }, player, driving, zoya, damage, street: life, sky, vehicles, events } = this, viewOf = (v: Vehicle): VehicleView | undefined => this.views.find((w) => w.vehicle === v);
      this.adventure = new Adventure({ events, physics, player, driving, zoya, damage, life, sky, vehicles, waterAt, rng: new Rng(data.seed + 15) }, guests, map, {
        colorOf: (v) => viewOf(v)?.color ?? '', repaint: (v, color) => viewOf(v)?.repaint(color),
      }, (s) => this.keep(s));
      this.adventureView = new AdventureView(this.adventure, this.views, this.pipeline, this.events);
      this.storyHud = new StoryHud(ui, this.adventure, this.pipeline, this.input);
      if (CITY.look) this.banter = new Banter(ui, this.street, this.pipeline, this.events);
      if (saved) this.adventure.restore(saved, (house) => kept.get(house) ?? null);
      const sheet = drawTown(this.area.streets);
      this.miniMap = new MiniMap(sheet);
      this.hud.mount(this.miniMap.root);
      this.touchPad = new TouchPad(ui, this.input, this.miniMap.root);
      this.touchPad.hang(pictures);
      this.mapView = new MapView(ui, this.area.streets);
      this.mapView.onPin = (at) => {
        this.adventure?.setPin(at);
        const state = this.mapState();
        if (state) this.mapView?.refresh(state);
        this.sound.touch(at ? 'menuPick' : 'menuBack');
      };
    }
    this.screens = new Screens(this.settings, this.input, {
      saved: saved !== null,
      job: () => this.adventure?.missions.running?.spec.name ?? null,
      leaveJob: () => this.adventure?.missions.abandon(),
      lessons: () => this.adventure?.lessons.on ?? null,
      teach: (on) => (on ? this.adventure?.lessons.again() : this.adventure?.lessons.skip()),
      openMap: () => this.openMap(),
      startOver: () => this.startOver(),
      toTitle: () => {
        this.saveNow();
        location.reload();
      },
      travel: () => {
        this.saveNow();
        travel();
      },
      install: () => this.installer(),
      sample: (channel) => this.sound.sample(channel),
    });
    this.settings.watch((data) => this.apply(data, ui));
    this.begin = () => {
      if (lessons) this.adventure?.lessons.begin();
    };
    this.begun = begun;
    if (!title) this.begin();
    if (title) {
      this.atTitle = this.zoya.health.safe = true;
      this.screen = this.screens.title();
    }
    this.pipeline.warm();
  }

  static async create(build: (physics: PhysicsWorld) => Area, canvas: HTMLCanvasElement, ui: HTMLElement, opening: Partial<Opening> = {}): Promise<Game> {
    return new Game(await PhysicsWorld.create(), build, canvas, ui, { ...QUIET, ...opening });
  }

  /** Advances by real elapsed time and draws one frame. */
  frame(seconds: number): void {
    // Choosing from the wheel takes a thumb off everything else, so the town slows down for it.
    const dt = Math.min(seconds, 0.25) * (this.touchPad?.choosing ? CHOOSING : 1);
    if (this.input.consume('debug')) {
      this.debug.toggle();
      this.tuning.toggle();
    }
    const { adventure } = this;
    if (this.screen || this.mapView?.open) {
      this.stand(dt);
      return;
    }
    if (this.input.consume('pause')) {
      if (!adventure?.menu || !adventure.menu.back) {
        this.pause();
        return;
      }
    }
    if (!adventure?.menu && this.input.consume('map')) {
      this.openMap();
      return;
    }
    if (adventure?.menu) {
      this.sound.hush(true);
      // Everything stands still while there is a choice to make.
      adventure.menu = this.menuView.choose(adventure.menu, this.input);
      this.menuView.show(adventure.menu, this.zoya.cash);
      if (!adventure.menu) this.input.clearPresses();
      this.draw(this.alpha, 0);
      return;
    }
    this.sound.hush(false);
    this.alpha = this.loop.advance(dt, (step) => { if (!adventure?.menu) this.simulate(step); });
    this.menuView.show(adventure?.menu ?? null, this.zoya.cash);
    // Whatever she pressed on the way in was not meant for the menu.
    if (adventure?.menu) this.input.clearPresses();
    this.draw(this.alpha, dt);
    this.listen(dt);
    if (this.pace) this.judge(this.pace, seconds);
    this.debug.update(seconds, () => this.readout());
  }

  private alpha = 0;
  /** Null in scripted runs, whose frames say nothing about the computer. */
  private pace: Pace | null = null;

  /** Starts turning the graphics down by itself if this computer turns out to be slow. */
  watchPace(): void {
    this.pace = new Pace();
  }

  private judge(pace: Pace, seconds: number): void {
    const { settings } = this;
    if (settings.data.graphics !== 'auto') return;
    // Already light from last time: nothing further to try.
    const verdict = settings.data.slow && !this.trying ? null : pace.frame(seconds);
    if (!verdict) return;
    this.trying = true;
    settings.change((d) => { d.slow = verdict === 'light'; });
    if (verdict === 'light') this.hud.say('Graphics turned down to keep things smooth');
  }

  private trying = false;

  /** One frame with a menu or the map over the game. Behind the title the town goes about its day. */
  private stand(dt: number): void {
    const { input, mapView } = this;
    this.sound.hush(!this.atTitle);
    if (mapView?.open) {
      mapView.step(input, dt);
      const shut = [input.consume('map'), input.consume('cancel'), input.consume('pause'), mapView.dismissed].some(Boolean);
      input.clearPresses();
      if (shut) {
        mapView.hide();
        this.sound.touch('menuBack');
      }
    } else if (this.screen) {
      const was = this.screen;
      this.screen = this.menuView.choose(was, input);
      if (this.screen !== was || !this.screen) input.clearPresses();
      // The list may have opened the map in its own place.
      if (!this.screen && this.atTitle) this.leaveTitle();
    }
    const { screen } = this;
    this.menuView.show(screen, null, this.atTitle ? `title ${screen?.title === 'Monsoon Mile' ? 'first' : ''}` : '');
    this.markScreen();
    if (this.atTitle) {
      // A question waiting behind the title does not hold the town up.
      const { adventure } = this, waiting = adventure?.menu ?? null;
      if (adventure) adventure.menu = null;
      this.alpha = this.loop.advance(dt, (step) => this.simulate(step));
      if (adventure) adventure.menu = waiting;
      this.listen(dt);
    }
    this.draw(this.alpha, this.atTitle ? dt : 0);
  }

  private leaveTitle(): void {
    this.atTitle = false;
    this.zoya.health.safe = false;
    this.begin();
    this.begun();
  }

  private readonly begun: () => void;

  /** Opens the pause menu, unless something is open already. */
  pause(): void {
    if (this.screen || this.mapView?.open) return;
    this.input.clearPresses();
    this.screen = this.screens.pause();
    this.sound.touch('menuPick');
    this.stand(0);
  }

  private openMap(): void {
    const state = this.mapState();
    if (!this.mapView || !state) return;
    this.input.clearPresses();
    this.mapView.show(state, this.input.device === 'touch' ? 'Tap to mark a place, drag to move, pinch to zoom' : this.input.device === 'pad'
      ? `Stick moves, ${this.input.label('confirm')} marks a place, ${this.input.label('zoomOut')} and ${this.input.label('zoomIn')} zoom, ${this.input.label('cancel')} closes`
      : `Click to mark a place, drag to move, wheel to zoom, ${this.input.label('map')} to close`);
    this.sound.hush(true);
    this.sound.touch('menuPick');
    this.markScreen();
  }

  /** Lets the style sheet put the rest of the display away. */
  private markScreen(): void {
    const open = this.atTitle ? 'title' : this.screen ? 'menu' : this.mapView?.open ? 'map' : null;
    if (open === this.marked) return;
    this.marked = open;
    if (open) this.ui.dataset['screen'] = open;
    else delete this.ui.dataset['screen'];
  }

  private marked: string | null = null;

  /** Puts the player's preferences to work. */
  private apply(data: SettingsData, ui: HTMLElement): void {
    const { pipeline, hud, storyHud, miniMap, mapView } = this, colors = markColors(data.safeColors);
    this.input.bindings = data.bindings;
    this.sound.apply(data);
    this.rig.steady = !data.shake;
    pipeline.options.flashes = data.flashes;
    pipeline.setDetail(data.graphics === 'light' || (data.graphics === 'auto' && data.slow));
    speak(data.language);
    if (this.street?.bustle) this.street.bustle.choice = data.festivals;
    hud.hints = data.hints;
    hud.textScale = TEXT_SIZES[data.text];
    this.helpAim();
    if (storyHud) Object.assign(storyHud, { colors, subtitles: data.subtitles });
    if (this.banter) this.banter.shown = data.subtitles;
    this.adventureView?.recolor(data.safeColors);
    if (miniMap) Object.assign(miniMap, { colors, safe: data.safeColors });
    if (mapView) Object.assign(mapView, { colors, safe: data.safeColors, textScale: TEXT_SIZES[data.text] });
    ui.style.setProperty('--text', String(TEXT_SIZES[data.text]));
    ui.dataset['colors'] = data.safeColors ? 'safe' : 'usual';
  }

  /** A thumb hides what it points at, so it always gets some help. */
  private helpAim(): void {
    if (this.street) Object.assign(this.street.combat, { assist: this.settings.data.aimAssist, thumbs: this.input.device === 'touch' });
  }

  private mapState(): MapState | null {
    const { street, adventure, driving: { vehicle }, player } = this;
    if (!street || !adventure) return null;
    const from = vehicle?.current.position ?? player.position;
    return { here: from, heading: vehicle?.heading ?? player.heading, speed: vehicle?.speed ?? 0, marks: adventure.marks, police: street.police,
      route: adventure.guide.line, street: adventure.guide.street,
      lanterns: adventure.lanterns.tracker };
  }

  /** Tells the sound what there is to hear. */
  private listen(dt: number): void {
    if (!this.sound.mixer) return;
    const { street, near, input, driving: { vehicle }, sky } = this;
    this.sound.update({
      dt, here: (vehicle?.current ?? this.player).position, driven: vehicle, throttle: input.value('accelerate'), handbrake: vehicle !== null && input.held('handbrake'),
      others: near.filter((v) => v !== vehicle && (street?.traffic.carOf(v)?.state === 'driven' || street?.police.manned(v) || this.adventure?.driverOf(v) != null)),
      sirens: street ? near.filter((v) => v !== vehicle && street.police.beaconOf(v)) : [],
      places: this.audible(), hour: sky.hour,
      rain: sky.rain, wind: sky.wind, wet: sky.wet, tool: street?.combat.arsenal.current ?? null, sick: vehicle ? 1 - vehicle.power : 0,
    });
  }

  /** Places that make themselves heard. The ones that stay put are listed once. */
  private audible(): Source[] {
    const { street, adventure } = this, bustle = street?.bustle;
    if (!street || !adventure || !bustle) return [];
    const { streets } = street, { x, z } = this.zoya.here, hour = this.sky.hour;
    this.standing ??= [
      ...adventure.devotions.places.flatMap(({ kind, min, max }): Source[] => {
        const as = ({ gurdwara: 'gurdwara', mandir: 'mandir', masjid: 'masjid', dargah: 'masjid', church: 'church' } as Record<string, PlaceKind>)[kind];
        return as ? [{ kind: as, x: (min[0] + max[0]) / 2, z: (min[1] + max[1]) / 2 }] : [];
      }),
      ...(streets.stations ?? []).map(({ at }): Source => ({ kind: 'station', x: at[0], z: at[1] })),
      ...streets.plan.stalls.filter((_, i) => i % 3 === 0).map(({ at }): Source => ({ kind: 'hawker', x: at[0], z: at[1] })),
    ];
    const found = this.standing.filter((s) => Math.abs(s.x - x) < EARSHOT && Math.abs(s.z - z) < EARSHOT && (s.kind !== 'hawker' || (hour > 8 && hour < 21.5)));
    for (const [kind, column] of [['wedding', bustle.wedding], ['parade', bustle.parade]] as const) {
      const lead = column?.members[Math.floor(column.members.length / 3)]?.actor;
      if (lead) found.push({ kind, x: lead.x, z: lead.z });
    }
    return found;
  }

  private useRadio(): void {
    this.settings.change((d) => { d.station = (d.station + 1) % (STATIONS.length + 1); });
    const station = STATIONS[this.settings.data.station - 1];
    this.sound.touch('tune');
    this.hud.say(station ? `${station.name}. ${station.motto}` : 'Radio off');
  }

  private keep(data: SaveData): void {
    this.saves?.store(data);
  }

  /** Saves at once, for when the page is about to go. */
  saveNow(): void {
    if (this.adventure && !this.adventure.menu && !this.zoya.fate) this.keep(this.adventure.snapshot());
  }

  /** Throws the saved game away and begins again. */
  private startOver(): void {
    this.saves?.erase();
    this.saves?.close();
    location.reload();
  }

  private simulate(step: number): void {
    this.sky.step(step);
    this.wetness.level = this.sky.wet;
    if (this.zoya.fate) this.input.clearPresses();
    if (this.input.consume('enter')) this.useDoor();
    if (this.input.consume('interact') && !this.adventure?.act()) this.zoya.swapCoat();
    const driven = this.driving.vehicle;
    this.driving.urgent = driven !== null && this.damage.of(driven).stage === 'burning';
    const here = (driven ? driven.current : this.player).position;
    this.physics.focus(here.x, here.z);
    const able = !driven && !this.zoya.fate;
    this.helpAim();
    this.street?.fight(step, able ? this.readFight() : NO_FIGHT, able, this.near);
    if (driven) {
      if (this.input.consume('horn') && !driven.wrecked) this.events.emit('vehicle:horn', { id: driven.id, ...driven.current.position });
      if (this.input.consume('radio')) this.useRadio();
      this.input.clearPresses();
    }
    else this.player.step(this.zoya.fate ? STILL : this.readIntent(), step);
    const near = this.near = this.vehicles.filter((v) => v.wake(v === driven || this.isNear(v)));
    if (this.street) this.street.clock = { hour: this.sky.hour, day: this.sky.day };
    this.street?.step(step, this.rig.focus, near, driven, this.sky.conditions);
    for (const v of near) v.step(v === driven ? (this.adventure?.held ? PARKED : this.readControls()) : this.street?.controlsFor(v) ?? PARKED, step);
    this.physics.step();
    for (const v of near) {
      v.afterStep();
      this.skids.update(v);
      this.vehicleFx.step(v, this.wetness.level, step);
    }
    this.zoya.step(step, near);
    this.street?.police.barriers.afterStep();
    this.damage.step(step, (v) => this.isNear(v));
    this.damageView.step(step);
    this.debris.afterStep(step);
    this.props.afterStep();
    if (driven) {
      const { x, z } = driven.current.position;
      this.laps?.update(x, z, step);
    }
    this.time += step;
  }

  /** Vehicles far from the player are frozen in place. */
  private isNear(v: Vehicle): boolean {
    const a = v.current.position, b = this.driving.vehicle?.current.position ?? this.player.position;
    return Math.hypot(a.x - b.x, a.z - b.z) < SIMULATED_RANGE;
  }

  private draw(alpha: number, dt: number): void {
    const driven = this.driving.vehicle;
    for (const view of this.views) {
      const p = view.vehicle.current.position;
      view.root.visible = view.vehicle === driven || Math.hypot(p.x - this.rig.focus.x, p.z - this.rig.focus.z) < DRAWN_RANGE;
      if (view.root.visible) view.update(alpha, dt);
    }
    this.debris.update(alpha);
    this.props.update(alpha);
    const { previous: a, position: b } = this.player;
    this.shown.x = lerp(a.x, b.x, alpha);
    this.shown.y = lerp(a.y, b.y, alpha);
    this.shown.z = lerp(a.z, b.z, alpha);
    const shownTime = this.time + alpha * this.loop.step;

    const ridden = this.views.find((v) => v.vehicle === driven), subject = ridden?.shown ?? this.shown;
    const velocity = driven?.velocity ?? this.player.velocity;
    const forced = this.debug.state.zoom, { reach } = this.pipeline;
    this.rig.room = this.input.device === 'touch' ? { x: reach.x * CLEAR.x, y: reach.y * CLEAR.y } : null;
    this.rig.update({ ...subject, y: subject.y + 0.8 }, velocity, dt, forced > 0 ? 1 + forced * 0.25 : null, driven !== null);
    this.fader.update(this.physics, subject, dt, driven ? 2.4 : 1);
    this.pipeline.setFades(this.fader.opacity);

    const seat = driven?.spec.seat;
    this.playerSprite.count = driven && !seat ? 0 : 1;
    if (driven && seat && ridden) {
      // Open vehicles show the driver, hips on the seat.
      const at = ridden.point(seat[0], seat[1] - HIP_HEIGHT, seat[2]);
      this.animator.ride(driven.heading);
      const { clip, index, direction } = this.animator;
      this.playerSprite.set(0, at.x, at.y, at.z, this.art.frame(clip, index, direction), this.worn, PLAYER_ID);
    } else if (!driven) {
      this.animator.update(this.player, shownTime, this.zoya.fate === 'arrested' ? 'caught' : this.zoya.fate, this.street?.combat ?? null);
      const { clip, index, direction } = this.animator;
      this.playerSprite.set(0, this.shown.x, this.shown.y, this.shown.z, this.art.frame(clip, index, direction), this.worn, PLAYER_ID);
    }
    this.streetView?.update(alpha, dt, this.rig.focus, shownTime, this.pipeline.fx);
    this.metroView?.update(this.rig.focus, shownTime);
    this.bustleView?.update(alpha, dt, this.rig.focus, subject, shownTime, this.darkness, this.sky.wind, this.pipeline.fx);
    if (this.policeView) {
      this.policeView.update(this.rig.focus, shownTime, this.pipeline.fx);
      this.combatView?.update(driven ? null : this.shown, dt, this.rig.focus, shownTime, this.pipeline.fx);
    }
    this.adventureView?.update(this.rig.focus, dt, shownTime, this.pipeline.fx);
    this.shine(driven);
    this.pipeline.fx.update(dt, this.rig.focus);
    this.pipeline.render(this.rig.view, subject, this.rig.zoom, shownTime, driven ? 1.7 : 1);

    this.thumbs(driven);
    this.storyHud?.update(subject);
    this.banter?.update(dt, subject, driven?.speed ?? 0, driven !== null, this.adventure?.menu !== null || this.screen !== null || this.adventure.talk.current !== null);
    const map = this.miniMap && this.mapState();
    if (map) this.miniMap?.update(map, dt);
    this.hud.update({
      stamina: this.player.stamina,
      speed: driven ? driven.speed * 3.6 : null,
      condition: driven ? this.damage.of(driven) : null,
      prompt: this.promptText(),
      laps: this.laps,
      place: this.area.placeAt?.(subject.x, subject.z) ?? null,
      health: this.zoya.health.fraction,
      cash: this.zoya.cash,
      clock: this.street ? { time: this.sky.clock, weather: this.sky.name } : null,
      heat: this.street ? { value: this.street.police.heat.value, tier: this.street.police.heat.tier, status: this.wantedText() } : null,
      hold: this.street?.police.hold ?? 0,
      fate: this.zoya.fate,
      belt: this.beltState(),
      mark: this.aimingMark(),
    });
  }

  private get worn(): number {
    return this.zoya.coat + (this.adventure?.devotions.covered ? CLOTHES.length : 0);
  }

  /** Hour, weather and every light that moves. */
  private shine(driven: Vehicle | null): void {
    const { pipeline, sky, street } = this, { options } = pipeline, light = sky.light(options.flashes);
    options.rain = sky.rain;
    options.wetness = sky.wet;
    options.mist = sky.mist;
    this.darkness = light.dark;
    pipeline.light(light);
    if (!street) pipeline.fx.glints.length = 0;
    this.headlights.update(light, driven, (v) => street !== null && (street.traffic.carOf(v)?.state === 'driven' || street.police.manned(v)), pipeline.fx);
    // A little of the lamplight clings to her after dark, or she would be hard to find.
    const { x, y, z } = this.shown, dim = (light.dark - 0.55) * 0.75, own = driven || dim <= 0 ? [] : [{ position: { x: x + 0.6, y: y + 1.5, z: z + 0.6 }, radius: 3.4, color: grey(dim) }];
    pipeline.glows = [...own, ...this.headlights.lights, ...this.damageView.lights, ...(this.policeView?.lights ?? []), ...(this.combatView?.lights ?? [])];
  }

  private darkness = 0;

  private beltState(): HudState['belt'] {
    const arsenal = this.street?.combat.arsenal;
    if (!arsenal) return null;
    return {
      slots: TOOLS.map(({ id, gun, thrown }) => ({ owned: arsenal.has(id), count: !arsenal.has(id) ? '' : gun ? `${arsenal.loaded(id)}/${arsenal.spare(id)}` : thrown ? String(arsenal.spare(id)) : '' })),
      current: TOOLS.findIndex((t) => t.id === arsenal.current),
      reloading: arsenal.reloading > 0 ? 1 - arsenal.reloading / (arsenal.tool?.gun?.reload ?? 1) : 0,
    };
  }

  /** The place a stick or a thumb points to. With something to throw, a thumb also says how far. */
  private lookingAt(look: { x: number; y: number }): { x: number; z: number } {
    const p = this.player.position, reach = this.input.device === 'touch' ? (this.street?.combat.arsenal.tool?.thrown?.range ?? 9) : 9;
    return { x: p.x + (RIGHT.x * look.x + FORWARD.x * look.y) * reach, z: p.z + (RIGHT.z * look.x + FORWARD.z * look.y) * reach };
  }

  /** Where to draw the aiming mark on the page: at the mouse, or on what a thumb is going to hit. */
  private aimingMark(): HudState['mark'] {
    const { street, input: { look, pointer, device }, player: { position: p } } = this, tool = street?.combat.arsenal.tool;
    if (!street || this.driving.vehicle) return null;
    if (device !== 'touch') return look || !pointer ? null : { ...pointer, locked: false };
    const { target } = street.combat;
    if (target && tool?.gun) return { ...this.pipeline.over({ x: target.x, y: target.y + 0.95, z: target.z }), locked: true };
    return look && (tool?.gun || tool?.thrown) ? { ...this.pipeline.over({ ...this.lookingAt(look), y: p.y + (tool.gun ? 0.95 : 0.1) }), locked: false } : null;
  }

  private readFight(): FightIntent {
    const { input, player: { position: p } } = this, { look, pointer } = input;
    let aim: FightIntent['aim'] = null;
    if (look) aim = this.lookingAt(look);
    // Measured at chest height, so that pointing at someone points at them and not at the ground behind.
    else if (pointer) aim = this.pipeline.under(pointer.x, pointer.y, p.y + 0.85);
    let select: ToolId | null = null;
    TOOLS.forEach(({ id }, i) => { if (input.consume(`tool${i + 1}` as Action)) select = id; });
    return { aim, attack: input.held('attack'), pressed: input.consume('attack'), reload: input.consume('reload'), select, cycle: input.scroll() + (input.consume('nextTool') ? 1 : 0) };
  }

  private wantedText(): string {
    const police = this.street?.police;
    if (!police || police.heat.value === 0) return '';
    if (police.spotted) return 'They can see you';
    if (police.heat.tier === 0) return 'Someone talked';
    return police.heat.disguised ? 'Looking for someone else' : 'Searching';
  }

  private promptText(): string {
    if (this.zoya.fate) return '';
    const key = (action: Action): string => this.input.label(action);
    if (this.driving.urgent) return `On fire!  ${key('enter')}  Jump out`;
    const near = this.driving.candidate(this.vehicles);
    if (near) return `${key('enter')}  Drive the ${near.spec.name}`;
    const deed = this.deedText();
    return deed ? `${key('interact')}  ${deed}` : '';
  }

  /** What the interact button would do here. */
  private deedText(): string {
    const { line } = this.zoya;
    return this.adventure?.prompt() || (line ? `Swap coats: ${line.name}` : '');
  }

  /** What the thumb controls should say. */
  private thumbs(driven: Vehicle | null): void {
    const { touchPad, miniMap, input: { device }, street, zoya } = this;
    if (!touchPad || !miniMap) return;
    miniMap.small = device === 'touch';
    const on = device === 'touch' && this.marked === null && !this.adventure?.menu, arsenal = street?.combat.arsenal;
    if ((device === 'touch') !== ('touch' in this.ui.dataset)) this.ui.toggleAttribute('data-touch', device === 'touch');
    if (!on) {
      touchPad.update(AWAY);
      return;
    }
    const near = driven || zoya.fate ? null : this.driving.candidate(this.vehicles), tool = arsenal?.tool, belt = this.beltState();
    touchPad.update({
      on, driving: driven !== null, urgent: this.driving.urgent, gun: Boolean(tool?.gun), locked: Boolean(arsenal && street?.combat.target), belt: belt?.slots ?? [], current: belt?.current ?? -1,
      verb: tool?.gun ? 'Fire' : tool?.thrown ? 'Throw' : 'Hit',
      door: near ? `Drive the ${near.spec.name}` : null,
      // Tapping the words themselves skips them.
      deed: zoya.fate || this.adventure?.prompt() === 'Skip' ? null : this.deedText(),
    });
  }

  private useDoor(): void {
    const before = this.driving.vehicle;
    if (before) {
      const { x, z } = before.velocity, fast = before.speed > 4;
      if (!this.driving.leave()) return;
      if (fast) this.player.throwBy({ x: x * 0.7, y: 2.5, z: z * 0.7 });
    } else {
      const near = this.driving.candidate(this.vehicles);
      if (!near) return;
      this.driving.enter(near);
      this.tuning.show(near.spec, near.tuning);
    }
  }

  private changedSeats(): void {
    if (!this.driving.vehicle) this.laps?.stop();
    this.input.clearPresses();
    for (const view of this.views) view.setHero(view.vehicle === this.driving.vehicle);
  }

  /** What a blast does to Zoya and to loose things nearby. */
  private feelBlast(id: number, at: Vec3): void {
    if (this.driving.vehicle?.id === id) {
      this.driving.eject();
    }
    const p = (this.driving.vehicle?.current ?? this.player).position;
    this.rig.shake(1.15 - Math.hypot(p.x - at.x, p.z - at.z) / 45);
    this.props.blast(at, DAMAGE.blastRadius, DAMAGE.blastSpeed);
    const share = this.damage.blastShare(at, { ...p, y: p.y + 0.9 });
    if (this.driving.vehicle || share <= 0) return;
    const dx = p.x - at.x, dz = p.z - at.z, d = Math.hypot(dx, dz) || 1;
    this.player.throwBy({ x: dx / d, y: 3 + share * 5, z: dz / d });
  }

  /** Turns screen-relative input into a world direction. */
  private readIntent(): PlayerIntent {
    const m = this.input.move();
    return {
      x: RIGHT.x * m.x + FORWARD.x * m.y,
      z: RIGHT.z * m.x + FORWARD.z * m.y,
      sprint: this.input.held('sprint'),
      roll: this.input.consume('roll'),
    };
  }

  private readControls(): VehicleControls {
    return {
      throttle: this.input.value('accelerate'),
      brake: this.input.value('brake'),
      steer: -this.input.steer(),
      handbrake: this.input.held('handbrake'),
    };
  }

  private addTrees(): void {
    const flora = drawFlora(this.area.data.seed), list = this.area.trees;
    const trees = new SpriteBatch(Math.max(1, list.length), flora.atlas, FLORA_ROWS.map((r) => r.colors), this.pipeline.shared, 1.1, true);
    list.forEach((t, i) => {
      const frame = flora.frames[t.kind][t.variant];
      if (!frame) throw new Error(`No sprite for ${t.kind} ${t.variant}`);
      trees.set(i, t.position.x, t.position.y, t.position.z, frame, flora.rowOf(t.kind), t.id);
    });
    trees.count = list.length;
    trees.mesh.layers.set(LAYER.sprite);
    trees.shadow.layers.set(LAYER.spriteShadow);
    this.pipeline.scene.add(trees.mesh, trees.shadow);
  }

  private readout(): string[] {
    const info = this.pipeline.renderer.info.render, car = this.driving.vehicle;
    const p = car?.current.position ?? this.player.position;
    const state = car
      ? [`slip ${((car.slipAngle * 180) / Math.PI).toFixed(0)}°  drift ${car.drift.toFixed(2)}`, `on ${car.wheels.map((w) => (w.grounded ? (w.puddle ? 'puddle' : w.surface) : 'air')).join(' ')}`]
      : [`${this.player.state}  ${this.player.speed.toFixed(1)} m/s`];
    return [
      ...state,
      `x ${p.x.toFixed(1)}  y ${p.y.toFixed(2)}  z ${p.z.toFixed(1)}`,
      `${info.calls} draws  ${(info.triangles / 1000).toFixed(1)}k tris`,
    ];
  }

  private connectNews(): void {
    this.events.on('heat:tier', ({ tier, was }) => {
      if (tier > was || (tier === 0 && !this.zoya.fate)) this.hud.say(TIER_NEWS[tier] ?? '');
    });
    const nameOf = (id: ToolId): string => TOOLS.find((t) => t.id === id)?.name ?? '';
    this.events.on('pickup:taken', ({ tool, rounds, fresh }) => this.hud.say(fresh ? `Found: ${nameOf(tool)}` : `${nameOf(tool)} +${rounds}`));
    this.events.on('weapon:empty', ({ tool }) => this.hud.say(`${nameOf(tool)}: nothing left`));
    this.events.on('person:struck', ({ out }) => this.hud.hit(out));
    this.events.on('weapon:fired', ({ shake }) => this.rig.shake(shake));
    this.events.on('blow:landed', ({ heavy }) => this.rig.shake(heavy ? 0.3 : 0.14));
    this.events.on('player:coat', ({ coat }) => this.hud.say(`Now wearing ${COATS[coat]?.worn}`));
    this.events.on('player:pulled', () => this.hud.say('Dragged out. Roll to get loose'));
    this.events.on('news', ({ text }) => this.hud.say(text));
    this.events.on('cash:earned', ({ amount, what }) => this.hud.earn(amount, what));
    this.events.on('cash:spent', ({ amount, what }) => this.hud.earn(-amount, what));
    this.events.on('player:moved', () => this.rig.cut({ ...this.zoya.here, y: this.zoya.here.y + 0.8 }));
    for (const door of ['vehicle:entered', 'vehicle:left'] as const) this.events.on(door, () => this.changedSeats());
    this.events.on('player:released', ({ from, paid }) => {
      this.rig.cut({ ...this.player.position, y: this.player.position.y + 0.8 });
      this.hud.say(from === 'clinic' ? 'Patched up at the clinic' : `Released from the station. Fine: Rs ${paid}`);
    });
    this.events.on('player:hurt', ({ amount }) => this.rig.shake(Math.min(0.5, amount / 40)));
  }

  private connectEffects(): void {
    const fx = this.pipeline.fx;
    this.events.on('player:footstep', (e) => {
      if (e.wet >= 1) fx.burst(e, e.speed > 4.4 ? 7 : 4, FOAM, 1.3, 2.2, 1.6);
    });
    this.events.on('player:roll', (e) => fx.burst(e, 9, e.wet >= 1 ? FOAM : DUST, 2, e.wet >= 1 ? 2.6 : 1.2, 2, 6));
    this.events.on('player:land', (e) => fx.burst(e, 8, e.wet >= 1 ? FOAM : DUST, 1.8, 1.5, 2, 6));
    this.events.on('player:splash', (e) => fx.burst(e, Math.round(14 + 16 * e.size), FOAM, 2.4, 4.6, 2.2));
    this.events.on('vehicle:exploded', ({ id, ...at }) => this.feelBlast(id, at));
    this.events.on('vehicle:impact', ({ id, force }) => {
      if (id === this.driving.vehicle?.id && force > 5) this.rig.shake(force / 30);
    });
  }
}

/** Warm grey of a given strength. */
const grey = (v: number): string => `#${[1, 0.88, 0.68].map((c) => Math.round(255 * c * v).toString(16).padStart(2, '0')).join('')}`;
const STILL: PlayerIntent = { x: 0, z: 0, sprint: false, roll: false };
/** What the town hears as each tier begins. */
const TIER_NEWS = ['You lost them', 'Constables are looking for you', 'Patrol jeeps are on their way', 'Roadblocks up, and they are armed', 'River patrol is out, and jeeps will ram', 'Lockdown. The bridges are closed'];

const AWAY: TouchState = { on: false, driving: false, door: null, urgent: false, deed: null, belt: [], current: -1, verb: '', gun: false, locked: false };
/** Parked cars hold still on the handbrake. */
const PARKED: VehicleControls = { ...NO_CONTROLS, handbrake: true };
