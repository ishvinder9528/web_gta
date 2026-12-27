/** Page pixels from the middle of the wheel to the middle of each tool on it. */
const RADIUS = 84;
/** Nearer the middle than this points at nothing, and so does further out than this. */
const INNER = 30, OUTER = 150;

export interface WheelItem {
  owned: boolean;
  count: string;
}

/** Which of `count` places round a circle a point is over, the first at the top and the rest clockwise. */
export function sector(dx: number, dy: number, count: number): number | null {
  const far = Math.hypot(dx, dy);
  if (far < INNER || far > OUTER) return null;
  const turn = Math.atan2(dx, -dy) / (Math.PI * 2);
  return Math.round((turn + 1) * count) % count;
}

/** Everything on the belt in a circle under the thumb, bare hands at the top. Slide to one and let go, or tap it. */
export class ToolWheel {
  readonly root = document.createElement('div');
  private readonly items: { root: HTMLElement; name: string; count: HTMLElement; owned: boolean }[] = [];
  private readonly title = document.createElement('p');
  private at: number | null = null;
  private held = 0;

  constructor() {
    this.root.className = 'picker';
    this.root.hidden = true;
    this.root.append(this.title);
  }

  hang(tools: readonly { name: string; picture: string }[]): void {
    for (const [i, { name, picture }] of [{ name: 'Fists', picture: '' }, ...tools].entries()) {
      const root = document.createElement('div'), count = document.createElement('span'), angle = (i / (tools.length + 1)) * Math.PI * 2;
      root.className = 'tool';
      root.style.transform = `translate(${(Math.sin(angle) * RADIUS).toFixed(1)}px, ${(-Math.cos(angle) * RADIUS).toFixed(1)}px)`;
      if (picture) {
        const image = document.createElement('img');
        image.src = picture;
        image.alt = name;
        root.append(image);
      } else root.append('Fists');
      root.append(count);
      this.root.append(root);
      this.items.push({ root, name, count, owned: true });
    }
  }

  get open(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.point(null);
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** `current` counts along the belt, with -1 for bare hands. */
  update(belt: readonly WheelItem[], current: number): void {
    this.held = current + 1;
    this.items.forEach((item, i) => {
      const slot = belt[i - 1];
      item.owned = i === 0 || Boolean(slot?.owned);
      item.root.classList.toggle('missing', !item.owned);
      item.root.classList.toggle('held', i === this.held);
      if (item.count.textContent !== (slot?.count ?? '')) item.count.textContent = slot?.count ?? '';
    });
    const text = this.items[this.at ?? this.held]?.name ?? '';
    if (this.title.textContent !== text) this.title.textContent = text;
  }

  /** Lights up whatever is under a finger. */
  over(x: number, y: number): void {
    const box = this.root.getBoundingClientRect(), i = sector(x - box.left - box.width / 2, y - box.top - box.height / 2, this.items.length);
    this.point(i !== null && this.items[i]?.owned ? i : null);
  }

  /** What is lit up: a place along the belt, -1 for bare hands, or null for nothing. */
  get choice(): number | null {
    return this.at === null ? null : this.at - 1;
  }

  private point(i: number | null): void {
    this.at = i;
    this.items.forEach(({ root }, n) => root.classList.toggle('on', n === i));
  }
}
