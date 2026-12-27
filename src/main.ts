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

async function start(): Promise<void> {
  const canvas = document.querySelector<HTMLCanvasElement>('#view');
  const ui = document.querySelector<HTMLElement>('#ui');
  if (!canvas || !ui) throw new Error('Page is missing its canvas or UI root');
  const query = new URLSearchParams(location.search);
  const level = LEVELS[query.get('level') ?? 'town'] ?? buildTown;
  const manual = query.has('test');
  // Scripted runs always begin the same way, unless they ask for the saved game.
  const game = await Game.create(level, canvas, ui, {
    shelf: !manual || query.has('save') ? shelf() : null,
    title: manual ? query.has('title') : level === buildTown,
    sound: () => (manual && !query.has('sound') ? null : soundCard()),
  });
  addEventListener('pagehide', () => game.saveNow());
  if (import.meta.env.DEV || manual) window.monsoon = game;

  const resize = (): void => game.pipeline.resize(innerWidth, innerHeight, devicePixelRatio);
  addEventListener('resize', resize);
  resize();
  game.input.attach(window, canvas);
  // Browsers allow no sound before the player has touched something.
  for (const touch of ['keydown', 'pointerdown'] as const) addEventListener(touch, () => game.sound.wake(), { capture: true });
  // Clicking another window leaves this one in view but without its keys.
  if (!manual) {
    addEventListener('blur', () => game.pause());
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
  const box = document.createElement('div');
  box.className = 'failure';
  box.textContent = 'Monsoon Mile could not start. It needs a browser with WebGL 2 and hardware acceleration turned on.';
  document.querySelector('#ui')?.append(box);
});
