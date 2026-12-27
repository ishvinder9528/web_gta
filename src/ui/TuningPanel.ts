import ranges from '../data/tuningRanges.json';
import { BASE_TUNING, type Tuning, type TuningKey, type VehicleSpec } from '../vehicles/VehicleData';

type Range = [label: string, min: number, max: number, step: number];

const BOAT_GROUPS = new Set(['Engine and brakes', 'Boat']);
/** Only what differs from the shared base, which is how vehicles.json stores a model. */
const ownValues = (tuning: Tuning): Partial<Tuning> =>
  Object.fromEntries(Object.entries(tuning).filter(([key, value]) => BASE_TUNING[key as TuningKey] !== value));

/** Live sliders for the handling of the model last driven. "Copy JSON" gives its `tuning` block for vehicles.json. */
export class TuningPanel {
  readonly root = document.createElement('div');
  private shown: Tuning | null = null;

  constructor(parent: HTMLElement) {
    this.root.className = 'tuning';
    this.root.hidden = true;
    parent.append(this.root);
  }

  /** Switches the sliders to another model. */
  show(spec: VehicleSpec, tuning: Tuning): void {
    if (tuning === this.shown) return;
    this.shown = tuning;
    this.root.replaceChildren();
    const title = document.createElement('h2');
    title.textContent = spec.name;
    this.root.append(title);
    const refresh: (() => void)[] = [];

    const groups = Object.entries(ranges).filter(([group]) => (spec.wheels ? group !== 'Boat' : BOAT_GROUPS.has(group)));
    for (const [group, entries] of groups) {
      const section = document.createElement('details');
      section.open = group === 'Grip' || group === 'Drift';
      const summary = document.createElement('summary');
      summary.textContent = group;
      section.append(summary);
      for (const [key, range] of Object.entries(entries)) {
        const [text, min, max, step] = range as Range;
        const name = key as TuningKey;
        const label = document.createElement('label'), slider = document.createElement('input'), value = document.createElement('output');
        Object.assign(slider, { type: 'range', min: String(min), max: String(max), step: String(step) });
        const show = (): void => {
          slider.value = String(tuning[name]);
          value.textContent = String(tuning[name]);
          label.classList.toggle('changed', tuning[name] !== spec.tuning[name]);
        };
        slider.addEventListener('input', () => {
          tuning[name] = Number(slider.value);
          show();
        });
        slider.addEventListener('change', () => slider.blur());
        label.append(text, slider, value);
        section.append(label);
        refresh.push(show);
        show();
      }
      this.root.append(section);
    }

    const buttons = document.createElement('div');
    const button = (text: string, action: (b: HTMLButtonElement) => void): void => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('click', () => {
        action(b);
        b.blur();
      });
      buttons.append(b);
    };
    button('Copy JSON', (b) => {
      navigator.clipboard.writeText(JSON.stringify(ownValues(tuning), null, 2))
        .then(() => { b.textContent = 'Copied'; }, () => { b.textContent = 'Copy blocked by browser'; })
        .finally(() => setTimeout(() => { b.textContent = 'Copy JSON'; }, 1500));
    });
    button('Reset', () => {
      Object.assign(tuning, spec.tuning);
      for (const show of refresh) show();
    });
    this.root.append(buttons);
  }

  toggle(): void {
    this.root.hidden = !this.root.hidden;
  }
}
