import type { Stage } from './Stage';

/** What is given for finding a number of something. */
export interface Prize {
  count: number;
  cash: number;
  note: string;
  coat?: string;
}

/** Pays for the newest find, and for the set it completes. */
export function reward(stage: Stage, prizes: readonly Prize[], found: number, all: number, what: string, each: number, news: string, giveCoat: (id: string) => void): void {
  stage.pay(each, what);
  const prize = prizes.find((p) => p.count === found);
  stage.news(`${news} (${found} of ${all})`);
  if (!prize) return;
  stage.news(prize.note);
  stage.pay(prize.cash, what);
  if (prize.coat) giveCoat(prize.coat);
}
