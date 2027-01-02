/** How one city paints its streets, and what stands along them. Without it, a city keeps to the plain look. */
export interface Look {
  paving: string;
  /** Kerbstones take turns between these. */
  kerb: readonly [string, string];
  line: string;
  centre: string;
  /** Water tanks on the roofs: side and lid. */
  tank: readonly [string, string];
  /** Canopies of the three-wheelers. */
  hood: string;
  /** How common some models are, in place of the usual. */
  traffic: Record<string, number>;
  /** Colours for some models, in place of the usual ones. */
  paint: Record<string, readonly string[]>;
  /** By style of district. */
  streets: Record<string, StreetLook>;
  /** Districts with a name board: the word on it, by district. */
  names: Record<string, string>;
  /** Who comes to see the sights: what they wear, and for each kind of landmark, which of those and how many. */
  crowds: { wear: Record<string, readonly string[]>; at: Record<string, readonly [string, number]> };
}

export interface StreetLook {
  /** Shortest and longest way between one thing at the roadside and the next. */
  gap: readonly [number, number];
  /** What may stand there. Listed more than once, it turns up more often. */
  kinds: readonly string[];
  wires: boolean;
  bunting: boolean;
}
