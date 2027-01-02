import type { MarkKind } from './Stage';

export type MarkColors = Readonly<Record<MarkKind, string>>;

/** One colour and one shape for each kind of place, so that neither has to be told apart alone. */
export const MARK_COLORS: MarkColors = {
  story: '#ffc53a', goal: '#ffc53a', item: '#ffe7a0', gate: '#7fe0d4', shop: '#5fc7bc', house: '#8f9cf0', race: '#ff7a5a', fare: '#f3ead0', pin: '#f58fd0', metro: '#ff6a5a', food: '#9ad86a', cinema: '#ff6fae',
};
/** The same, in colours that differ in brightness and along blue to yellow, which nearly everyone can see. */
export const SAFE_COLORS: MarkColors = {
  story: '#f7e63b', goal: '#f7e63b', item: '#ffffff', gate: '#8fd8ff', shop: '#7cc8ff', house: '#4f6bff', race: '#e0700f', fare: '#ffffff', pin: '#ff9ad8', metro: '#ffb000', food: '#b8e0ff', cinema: '#ffd9a0',
};
export const markColors = (safe: boolean): MarkColors => (safe ? SAFE_COLORS : MARK_COLORS);
