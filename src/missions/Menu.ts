import type { Trip } from './MetroMap';

export interface TicketBoard {
  /** The station she is standing in. */
  from: string;
  /** Chosen, with a token still to be bought. Null while looking round. */
  to: string | null;
  /** What a ride would be like. Null for anything that is not a station to go to. */
  trip(to: string): Trip | null;
}

export interface MenuItem {
  label: string;
  /** A second line, smaller. */
  note?: string;
  price?: number;
  /** Shown, but cannot be picked. */
  off?: boolean;
  /** Shown at the end of the row, and read again every frame. */
  value?(): string;
  /** 0 to 1, for a row that slides. */
  bar?(): number;
  /** Left and right on the row, or a click along the bar. */
  slide?(to: number): void;
  step?(by: 1 | -1): void;
  /** What to show next. Null closes the menu. The same menu again leaves it open. */
  pick(): Menu | null;
}

/** A list to choose from. The game stands still while one is open. */
export interface Menu {
  title: string;
  text: string;
  items: MenuItem[];
  /** Drawn as the map on a Metro station wall. Items named after a station stand where it is. */
  board?: TicketBoard;
  /** Rows in small print, for long lists. */
  dense?: boolean;
  /** What backing out does. Without it, the menu has to be answered. */
  back?: () => Menu | null;
}
