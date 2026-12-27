import type { Input } from '../core/Input';
import type { Vec3 } from '../core/math';
import type { Adventure } from '../missions/Adventure';
import { LESSONS } from '../missions/Lessons';
import { MARK_COLORS, type MarkColors } from '../missions/MarkColors';
import { castMember } from '../missions/MissionData';
import type { Meter } from '../missions/Stage';
import type { PixelPipeline } from '../render/PixelPipeline';

const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = className;
  return e;
};
const write = (e: HTMLElement, text: string): void => { if (e.textContent !== text) e.textContent = text; };
/** Room kept between the arrow and the edge of the page. */
const EDGE = { side: 70, top: 120, bottom: 170 };
/** In the middle it also has to stay clear of the objective and of whoever is talking. */
const MIDDLE = { half: 350, top: 230, bottom: 290 };
const SMALL_EDGE = { side: 40, top: 64, bottom: 48 }, SMALL_MIDDLE = { half: 170, top: 90, bottom: 110 };
/** The corner of a small page that the map and the bars under it take up. */
const MAP_CORNER = { x: 215, y: 150 };
const MOST_METERS = 4;

/** What to do now, who is talking, and which way to go. */
export class StoryHud {
  colors: MarkColors = MARK_COLORS;
  subtitles = true;
  private readonly goal = make('div', 'goal');
  private readonly title = make('b', '');
  private readonly text = make('p', '');
  private readonly note = make('span', '');
  private readonly clock = make('div', 'countdown');
  private readonly meters = Array.from({ length: MOST_METERS }, () => {
    const root = make('div', 'meter'), name = make('span', ''), bar = make('div', ''), fill = make('i', '');
    bar.append(fill);
    root.append(name, bar);
    return { root, name, fill };
  });
  private readonly line = make('div', 'line');
  private readonly speaker = make('b', '');
  private readonly words = make('p', '');
  private readonly arrow = make('div', 'arrow');
  private readonly point = make('i', '');
  private readonly far = make('span', '');
  private readonly banner = make('div', 'banner');
  private readonly bannerTitle = make('h1', '');
  private readonly bannerText = make('p', '');

  constructor(root: HTMLElement, private readonly adventure: Adventure, private readonly pipeline: PixelPipeline, private readonly input: Input) {
    const head = make('p', 'head');
    head.append(this.title, this.note);
    this.goal.append(head, this.text, this.clock, ...this.meters.map((m) => m.root));
    this.line.setAttribute('aria-live', 'polite');
    this.line.append(this.speaker, this.words);
    // With thumbs there is no key for it, so the words themselves are the button.
    this.line.addEventListener('pointerup', () => { if (input.device === 'touch') adventure.talk.skip(); });
    this.arrow.append(this.point, this.far);
    this.banner.append(this.bannerTitle, this.bannerText);
    root.prepend(this.arrow, this.goal, this.line, this.banner);
    // On a phone the passing news goes right under the objective, and the buttons right above the words, however tall those are.
    const sizes = new ResizeObserver(() => {
      root.style.setProperty('--goal', `${this.goal.offsetHeight}px`);
      root.style.setProperty('--line', `${this.line.offsetHeight}px`);
    });
    for (const e of [this.goal, this.line]) sizes.observe(e);
    const { events } = adventure;
    events.on('mission:started', ({ name }) => this.announce(name, 'New job'));
    events.on('mission:passed', ({ name, cash }) => this.announce(name, `Done. Rs ${cash}`));
    events.on('race:count', ({ left }) => this.announce(left > 0 ? String(left) : 'Go', '', left > 0 ? 900 : 700));
  }

  update(subject: Vec3): void {
    const { adventure, input } = this, { clock, meters } = adventure, { current } = adventure.talk, lesson = adventure.objective ? null : adventure.lessons.current;
    const objective = lesson ? { title: 'Getting started', text: input.fill(input.device === 'touch' ? lesson.touch : lesson.text), note: `${LESSONS.indexOf(lesson) + 1} of ${LESSONS.length}` } : adventure.objective;
    this.goal.hidden = objective === null;
    if (objective) {
      write(this.title, objective.title);
      write(this.text, objective.text);
      write(this.note, objective.note);
    }
    this.clock.hidden = clock === null;
    if (clock) {
      const left = Math.ceil(clock.left);
      write(this.clock, `${clock.name}  ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
      this.clock.classList.toggle('bad', clock.left < 30);
    }
    this.meters.forEach((m, i) => this.fill(m, meters[i]));
    this.line.classList.toggle('shown', this.subtitles && current !== null);
    if (current) {
      write(this.speaker, castMember(current.who).name);
      write(this.words, current.text);
      this.line.dataset['who'] = current.who;
    }
    this.aim(subject);
  }

  private fill({ root, name, fill }: (typeof this.meters)[number], meter: Meter | undefined): void {
    root.hidden = meter === undefined;
    if (!meter) return;
    write(name, meter.name);
    fill.style.transform = `scaleX(${meter.value.toFixed(3)})`;
    root.classList.toggle('bad', meter.good ? meter.value < 0.35 : meter.value > 0.6);
  }

  /** An arrow at the edge of the page, once the place itself is out of sight. */
  private aim(from: Vec3): void {
    const mark = this.adventure.marks.find((m) => m.main), at = mark && this.pipeline.over({ x: mark.x, y: mark.y + 1.5, z: mark.z });
    const w = innerWidth, h = innerHeight, seen = at && at.x > 0 && at.x < w && at.y > 0 && at.y < h;
    this.arrow.hidden = !mark || !at || seen === true;
    if (!mark || !at || seen) return;
    const dx = at.x - w / 2, dy = at.y - h / 2;
    // On a small page the same room would leave nowhere to put it.
    const small = h < 520, { side, top, bottom } = small ? SMALL_EDGE : EDGE, middle = small ? SMALL_MIDDLE : MIDDLE;
    const reach = (edge: { top: number; bottom: number }): number => Math.min((w / 2 - side) / Math.max(1, Math.abs(dx)), (h / 2 - (dy < 0 ? edge.top : edge.bottom)) / Math.max(1, Math.abs(dy)));
    const wide = reach({ top, bottom }), k = Math.abs(dx * wide) < middle.half ? reach(middle) : wide;
    const x = w / 2 + dx * k, y = h / 2 + dy * k, covered = this.input.device === 'touch' && x < MAP_CORNER.x && y < MAP_CORNER.y;
    this.arrow.style.transform = `translate(${x.toFixed(1)}px, ${(covered ? MAP_CORNER.y : y).toFixed(1)}px)`;
    this.arrow.style.color = this.colors[mark.kind];
    this.point.style.transform = `rotate(${Math.atan2(dy, dx).toFixed(3)}rad)`;
    write(this.far, `${Math.round(Math.hypot(mark.x - from.x, mark.z - from.z) / 10) * 10} m`);
  }

  private announce(title: string, text: string, duration = 3600): void {
    write(this.bannerTitle, title);
    write(this.bannerText, text);
    this.banner.getAnimations().forEach((a) => a.cancel());
    this.banner.animate([{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration });
  }
}
