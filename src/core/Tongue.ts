import hindi from '../data/tongues/hindi.json';
import punjabi from '../data/tongues/punjabi.json';

/** Each language by its own name, so that anybody can find theirs. */
export const TONGUES = { en: 'English', hi: 'हिन्दी', pa: 'ਪੰਜਾਬੀ' } as const;
export type Tongue = keyof typeof TONGUES;

interface Pattern {
  like: RegExp;
  says: string;
  /** How much of it is fixed words. The most particular one wins. */
  sure: number;
}
interface Book {
  words: Record<string, string>;
  patterns: Pattern[];
}

/** `{}` stands for anything. What is put there is translated as well, if it can be. */
function open(words: Record<string, string>): Book {
  const patterns = Object.entries(words).filter(([en]) => en.includes('{}')).map(([en, says]): Pattern => ({
    like: new RegExp(`^${en.split('{}').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`), says, sure: en.replaceAll('{}', '').length,
  }));
  return { words, patterns: patterns.sort((a, b) => b.sure - a.sure) };
}

const BOOKS: Record<Tongue, Book | null> = { en: null, hi: open(hindi), pa: open(punjabi) };
/** Clocks and counters would fill the memory for ever. */
const MOST = 3000;
const known = new Map<string, string>();
const fixed = new Map<HTMLElement, string>();
let tongue: Tongue = 'en';

/** The text in the language of the player. Whatever has no translation stays in English. */
export function tr(text: string): string {
  const book = BOOKS[tongue];
  if (!book || !text) return text;
  const had = known.get(text);
  if (had !== undefined) return had;
  const said = find(book, text);
  if (known.size > MOST) known.clear();
  known.set(text, said);
  return said;
}

function find({ words, patterns }: Book, text: string): string {
  if (Object.hasOwn(words, text)) return words[text] as string;
  // A key and what it does, or a name and its clock.
  if (text.includes('  ')) return text.split('  ').map(tr).join('  ');
  // A list of names, when every one of them is known.
  const list = text.split(', ');
  if (list.length > 1 && list.every((w) => Object.hasOwn(words, w))) return list.map(tr).join(', ');
  for (const { like, says } of patterns) {
    const found = like.exec(text);
    if (!found) continue;
    let i = 1;
    return says.replace(/\{\}/g, () => tr(found[i++] ?? ''));
  }
  return text;
}

/** The same words in one language, whatever the player reads. For signs that carry two. */
export const inHindi = (text: string): string => BOOKS.hi?.words[text] ?? text;

/** Writes text that changes often. Does nothing when it is already there. */
export function write(e: HTMLElement, text: string): void {
  const said = tr(text);
  if (e.textContent !== said) e.textContent = said;
}

/** Writes text that is set once and has to follow when the language changes. */
export function label(e: HTMLElement, text: string): void {
  // Without words there is nothing to follow, and there may be a drawing in it.
  if (!text) return;
  fixed.set(e, text);
  e.textContent = tr(text);
}

export const speaking = (): Tongue => tongue;

export function speak(to: Tongue): void {
  if (to === tongue) return;
  tongue = to;
  known.clear();
  if (typeof document !== 'undefined') document.documentElement.lang = to;
  for (const [e, text] of fixed) e.textContent = tr(text);
}
