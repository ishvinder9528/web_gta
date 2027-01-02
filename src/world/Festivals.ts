import cfg from '../data/delhi/bustle.json';

export const FESTIVALS = ['diwali', 'holi', 'republic'] as const;
export type Festival = (typeof FESTIVALS)[number];
/** What the player may ask for: the calendar's choice, none at all, or one of them every day. */
export const FESTIVAL_CHOICES = ['auto', 'none', ...FESTIVALS] as const;
export type FestivalChoice = (typeof FESTIVAL_CHOICES)[number];

export const festivalNews = (f: Festival): string => cfg.festivals[f].news;
export const festivalName = (f: Festival): string => cfg.festivals[f].name;

/** What is celebrated on a day, whatever the hour. */
export function festivalOf(day: number, choice: FestivalChoice): Festival | null {
  const { cycle } = cfg.festivals, today = choice === 'auto' ? cycle[((day % cycle.length) + cycle.length) % cycle.length] : choice;
  return FESTIVALS.find((f) => f === today) ?? null;
}

/** Whether it is under way at an hour. Diwali goes on past midnight, into the next day. */
export function celebrating(day: number, hour: number, choice: FestivalChoice): Festival | null {
  const late = hour < cfg.festivals.diwali.to ? festivalOf(day - 1, choice) : null;
  if (late === 'diwali') return late;
  const f = festivalOf(day, choice);
  if (!f) return null;
  const { from, to } = cfg.festivals[f];
  return f === 'diwali' ? (hour >= from ? f : null) : hour >= from && hour < to ? f : null;
}
