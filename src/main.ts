import './ui/ui.css';
import { Game } from './core/Game';
import testTrack from './data/testTrack.json';
import testYard from './data/testYard.json';
import type { PhysicsWorld } from './physics/PhysicsWorld';
import { buildArea, type Area, type AreaData } from './world/Area';
import { buildTown } from './world/town/Town';

const from = (data: unknown) => (physics: PhysicsWorld): Area => buildArea(data as AreaData, physics);

/** The town, plus two small development levels, chosen with ?level=. */
const LEVELS: Record<string, (physics: PhysicsWorld) => Area> = { town: buildTown, track: from(testTrack), yard: from(testYard) };

declare global {
  interface Window {
    /** Present only in development or with ?test, for the automated browser checks. */
    monsoon?: Game;
  }
}

/** Some browsers refuse storage altogether. The game still runs, and forgets. */
function shelf(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function soundCard(): AudioContext | null {
  try {
    return new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
}

/** Puts the browser's own bars away, where it allows that. The game goes on either way. */
function fillScreen(): void {
  const { orientation } = screen as { orientation?: { lock?: (to: string) => Promise<void> } };
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => orientation?.lock?.('landscape')).catch(() => undefined);
}

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('Page is missing its canvas or UI root');
  const query = new URLSearchParams(location.search);
  const level = LEVELS[query.get('level') ?? 'town'] ?? buildTown;
  const manual = query.has('test');
  // Scripted runs always begin the same way, unless they ask for the saved game.
  // A phone or a tablet, with nothing to point with but fingers.
  const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
  // Building the town keeps the page busy, so the loading screen has to be up before it begins.
  if (!manual) await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
  const game = await Game.create(level, canvas, ui, {
    shelf: !manual || query.has('save') ? shelf() : null,
    title: manual ? query.has('title') : level === buildTown,
    lessons: !manual || query.has('lessons'),
    begun: () => { if (game.input.device === 'touch') fillScreen(); },
    sound: () => (manual && !query.has('sound') ? null : soundCard()),
  });
  if (phone) {
    game.input.device = 'touch';
    // Small screens lose little by it, and batteries gain a lot.
    if (game.settings.data.graphics === 'auto' && !game.settings.data.slow) game.settings.change((d) => { d.slow = true; });
    const upright = matchMedia('(orientation: portrait)');
    upright.addEventListener('change', () => { if (upright.matches) game.pause(); });
  }
  document.querySelector('.loading')?.remove();
  addEventListener('pagehide', () => game.saveNow());
  if (import.meta.env.DEV || manual) window.monsoon = game;

  const resize = (): void => game.pipeline.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', resize);
  resize();
  game.input.attach(window, canvas);
  // Browsers allow no sound before the player has touched something.
  // Phones count a touch only once the finger is up again.
  for (const touch of ['keydown', 'pointerdown', 'pointerup', 'touchend'] as const) addEventListener(touch, () => game.sound.wake(), { capture: true });
  // Clicking another window leaves this one in view but without its keys.
  if (!manual) {
    if (!phone) addEventListener('blur', () => game.pause());
    game.watchPace();
  }
  document.addEventListener('visibilitychange', () => {
    game.sound.hide(document.hidden);
    if (document.hidden && !manual) game.pause();
  });

  let last = performance.now();
  const tick = (now: number): void => {
    game.input.pollGamepad(navigator.getGamepads());
    // A gamepad button is no gesture to a browser, but an earlier click on the page still counts.
    if (game.input.device === 'pad' && !game.sound.mixer && navigator.userActivation?.hasBeenActive) game.sound.wake();
    game.frame(Math.max(0, now - last) / 1000);
    last = now;
    requestAnimationFrame(tick);
  };
  // With ?test the script drives frames itself, so every run is repeatable.
  if (!manual) requestAnimationFrame(tick);
}

start().catch((error: unknown) => {
  console.error(error);
  document.querySelector('.loading')?.remove();
  const box = document.createElement('div');
  box.className = 'failure';
  box.textContent = 'Monsoon Mile could not start. It needs a browser with WebGL 2 and hardware acceleration turned on.';
  document.querySelector('#ui')?.append(box);
});
