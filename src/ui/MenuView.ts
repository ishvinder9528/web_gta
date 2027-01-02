import type { Input } from '../core/Input';
import { speaking, tr, write } from '../core/Tongue';
import type { Menu, MenuItem } from '../missions/Menu';
import { MetroBoard } from './MetroBoard';

interface Row {
  item: MenuItem;
  button: HTMLButtonElement;
  value: HTMLElement | null;
  bar: HTMLElement | null;
}

/** Shows a list to choose from, for the keyboard, the mouse and the gamepad alike. */
export class MenuView {
  /** Hears about every move and choice, for the sake of sound. */
  onTouch: (what: 'move' | 'pick' | 'back') => void = () => undefined;
  private readonly root = document.createElement('div');
  private readonly title = document.createElement('h2');
  private readonly text = document.createElement('p');
  private readonly cash = document.createElement('p');
  private readonly list = document.createElement('div');
  private board: MetroBoard | null = null;
  private shown: Menu | null = null;
  private spoken = speaking();
  private rows: Row[] = [];
  private at = 0;
  private clicked: number | null = null;
  private listened = false;
  /** Where each list was left, for coming back to it from a longer one. */
  private readonly left = new Map<string, number>();

  constructor(parent: HTMLElement) {
    const panel = document.createElement('div'), head = document.createElement('header');
    this.root.className = 'menu';
    this.root.hidden = true;
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.title.id = 'menu-title';
    this.root.setAttribute('aria-labelledby', this.title.id);
    this.text.setAttribute('aria-live', 'polite');
    head.append(this.title, this.cash);
    panel.append(head, this.text, this.list);
    this.root.append(panel);
    parent.append(this.root);
  }

  /** `kind` picks the look. Leave `cash` out where money has nothing to do with it. */
  show(menu: Menu | null, cash: number | null = null, kind = ''): void {
    if (menu === this.shown && this.spoken === speaking()) {
      if (menu) this.refresh(menu);
      return;
    }
    // The same list again after a purchase keeps its place, and so does one gone back to.
    this.spoken = speaking();
    if (this.shown) this.left.set(this.shown.title, this.at);
    if (!menu) this.left.clear();
    const kept = menu && this.left.get(menu.title);
    this.shown = menu;
    this.root.hidden = menu === null;
    this.root.className = `menu ${kind}${menu?.board ? 'metro' : ''}`;
    this.board = null;
    this.clicked = null;
    if (!menu) return;
    this.list.className = menu.dense ? 'dense' : '';
    this.title.textContent = tr(menu.title);
    this.cash.textContent = cash === null ? '' : `Rs ${cash}`;
    this.rows = menu.items.map((item, i) => this.row(item, i));
    if (menu.board) {
      this.board = new MetroBoard(menu.board, this.rows.map((r) => r.button), menu.items);
      this.title.replaceChildren(...this.board.sign);
      this.list.replaceChildren(...this.board.parts);
    } else this.list.replaceChildren(...this.rows.map((r) => r.button));
    this.refresh(menu);
    this.list.scrollTo(0, 0);
    this.mark(this.board ? this.board.start : kept !== null && kept !== undefined ? Math.min(kept, this.rows.length - 1) : Math.max(0, menu.items.findIndex((i) => !i.off)));
  }

  /** Reads one frame of input. Returns the menu to show next. */
  choose(menu: Menu, input: Input): Menu | null {
    if (menu !== this.shown) return menu;
    // While a key is being asked for, presses mean nothing here, nor does the one that answers.
    if (input.listening || this.listened) {
      this.listened = input.listening;
      this.clicked = null;
      input.clearPresses();
      return menu;
    }
    let by = (input.consume('menuDown') ? 1 : 0) - (input.consume('menuUp') ? 1 : 0) - input.scroll(), side = (input.consume('menuRight') ? 1 : 0) - (input.consume('menuLeft') ? 1 : 0);
    if (this.board && (by !== 0 || side !== 0)) {
      this.mark(this.board.next(this.at, Math.sign(side), Math.sign(by)));
      this.onTouch('move');
      by = 0;
    }
    if (by !== 0) {
      this.mark((this.at - (by < 0 ? 1 : -1) + this.rows.length) % this.rows.length);
      this.onTouch('move');
    }
    if (side !== 0 && this.rows[this.at]?.item.step) {
      this.rows[this.at]?.item.step?.(side > 0 ? 1 : -1);
      this.onTouch('move');
    }
    // Several actions share a key or a button, so each has to be read.
    const yes = [input.consume('confirm'), input.consume('interact')].some(Boolean), no = [input.consume('cancel'), input.consume('pause')].some(Boolean);
    input.clearPresses();
    const picked = this.clicked ?? (yes ? this.at : null), item = picked === null ? undefined : menu.items[picked];
    this.clicked = null;
    if (no && menu.back) {
      this.onTouch('back');
      return menu.back();
    }
    if (!item || item.off) return menu;
    this.onTouch('pick');
    const next = item.pick();
    this.listened = input.listening;
    return next;
  }

  private row(item: MenuItem, i: number): Row {
    const button = document.createElement('button'), name = document.createElement('span'), row: Row = { item, button, value: null, bar: null };
    button.type = 'button';
    name.textContent = tr(item.label);
    button.append(name);
    if (item.price !== undefined || item.value) {
      row.value = document.createElement('b');
      if (item.price !== undefined) row.value.textContent = `Rs ${item.price}`;
      button.append(row.value);
    }
    if (item.bar) {
      const track = document.createElement('div');
      row.bar = document.createElement('i');
      track.append(row.bar);
      button.append(track);
      button.setAttribute('role', 'slider');
      button.setAttribute('aria-valuemin', '0');
      button.setAttribute('aria-valuemax', '100');
      const slide = (e: PointerEvent): void => {
        const box = track.getBoundingClientRect();
        if (e.buttons & 1) item.slide?.(Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)));
      };
      track.addEventListener('pointerdown', (e) => {
        track.setPointerCapture(e.pointerId);
        slide(e);
      });
      track.addEventListener('pointermove', slide);
    }
    if (item.note) {
      const note = document.createElement('small');
      note.textContent = tr(item.note);
      button.append(note);
    }
    if (item.off) button.setAttribute('aria-disabled', 'true');
    button.addEventListener('click', () => { this.clicked = i; });
    button.addEventListener('mousemove', () => { if (this.at !== i) this.mark(i); });
    return row;
  }

  /** Text and values may change while the list stays open. */
  private refresh(menu: Menu): void {
    write(this.text, menu.text);
    for (const { item, button, value, bar } of this.rows) {
      const text = item.value?.();
      if (value && text !== undefined) write(value, text);
      if (!bar || !item.bar) continue;
      const share = item.bar();
      bar.style.transform = `scaleX(${share.toFixed(3)})`;
      button.setAttribute('aria-valuenow', String(Math.round(share * 100)));
    }
  }

  private mark(i: number): void {
    this.at = i;
    this.rows.forEach((r, k) => r.button.classList.toggle('on', k === i));
    this.board?.look(i);
    const b = this.rows[i]?.button;
    if (b && document.activeElement !== b) b.focus({ preventScroll: false });
  }
}
