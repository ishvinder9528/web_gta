import type { RenderOptions } from '../render/PixelPipeline';
import { WEATHERS, type Sky, type WeatherId } from '../world/Sky';

export interface DebugState {
  zoom: number;
}

/** Renderer switches, so each part of the pixel pipeline can be compared on and off. */
export class DebugPanel {
  readonly state: DebugState = { zoom: 0 };
  private readonly panel = document.createElement('div');
  private readonly readout = document.createElement('pre');
  private frames = 0;
  private elapsed = 0;

  constructor(root: HTMLElement, options: RenderOptions, sky: Sky, startOver: () => void) {
    this.panel.className = 'debug';
    this.panel.hidden = true;
    this.panel.append(this.readout);
    const toggles = { snap: 'Snap camera to grid', carryRemainder: 'Carry sub-pixel remainder', dither: 'Dither', outlines: 'Outlines', reflections: 'Reflections' } as const;
    for (const key of Object.keys(toggles) as (keyof typeof toggles)[]) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = options[key];
      input.addEventListener('change', () => { options[key] = input.checked; input.blur(); });
      this.row(toggles[key], input);
    }
    const weather = document.createElement('select'), hold = document.createElement('input');
    weather.append(...WEATHERS.map((id) => new Option(id, id, false, id === sky.weather)));
    weather.addEventListener('change', () => { sky.turn(weather.value as WeatherId, true); weather.blur(); });
    this.row('Weather', weather);
    this.slider('Hour', sky.hour / 24, (v) => { sky.hour = Math.min(23.99, v * 24); });
    hold.type = 'checkbox';
    hold.checked = sky.held;
    hold.addEventListener('change', () => { sky.held = hold.checked; hold.blur(); });
    this.row('Stop the clock', hold);
    this.slider('Force zoom out', 0, (v) => { this.state.zoom = v; });
    const again = document.createElement('button');
    let sure = false;
    again.textContent = 'Erase the saved game';
    again.addEventListener('click', () => {
      if (sure) startOver();
      sure = true;
      again.textContent = 'Sure? Click again to erase';
    });
    again.addEventListener('blur', () => {
      sure = false;
      again.textContent = 'Erase the saved game';
    });
    this.panel.append(again);
    root.append(this.panel);
  }

  toggle(): void {
    this.panel.hidden = !this.panel.hidden;
  }

  update(dt: number, lines: () => string[]): void {
    this.frames++;
    this.elapsed += dt;
    if (this.elapsed < 0.4) return;
    if (!this.panel.hidden) this.readout.textContent = [`${Math.round(this.frames / this.elapsed)} fps`, ...lines()].join('\n');
    this.frames = this.elapsed = 0;
  }

  private slider(text: string, value: number, onInput: (v: number) => void): void {
    const input = document.createElement('input');
    Object.assign(input, { type: 'range', min: '0', max: '1', step: '0.01', value: String(value) });
    input.addEventListener('input', () => onInput(Number(input.value)));
    input.addEventListener('change', () => input.blur());
    this.row(text, input);
  }

  private row(text: string, control: HTMLElement): void {
    const label = document.createElement('label');
    label.append(text, control);
    this.panel.append(label);
  }
}
