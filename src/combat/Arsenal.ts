import data from '../data/weapons.json';

export type ToolId = 'wrench' | 'flare' | 'pistol' | 'shotgun' | 'rifle' | 'smoke';

export interface Melee {
  /** Damage of each blow in a combo. The last one knocks people down. */
  blows: number[];
  reach: number;
  /** Degrees either side of the aim. */
  arc: number;
  every: number;
  /** Seconds from the swing to the blow. */
  lands: number;
  push: number[];
  vehicle: number;
}

export interface Gun {
  kind: 'bullet' | 'flare';
  damage: number;
  vehicle: number;
  speed: number;
  gravity: number;
  range: number;
  spread: number;
  pellets: number;
  burst: number;
  gap: number;
  every: number;
  magazine: number;
  reload: number;
  most: number;
  /** Rounds in one pickup. */
  pack: number;
  push: number;
  kick: number;
  shake: number;
}

export interface Thrown {
  range: number;
  airtime: number;
  every: number;
  most: number;
  pack: number;
  radius: number;
  seconds: number;
}

export interface Tool {
  id: ToolId;
  name: string;
  melee?: Melee;
  gun?: Gun;
  thrown?: Thrown;
}

/** In the order they hang on the belt. */
export const TOOLS = data.tools as Tool[];
export const FISTS: Melee = data.fists;

interface Slot {
  owned: boolean;
  /** Rounds in the magazine, and rounds in the pouch. Throwables only use the pouch. */
  loaded: number;
  spare: number;
}

/** What hangs on Zoya's belt, and how much is left of it. */
export class Arsenal {
  /** Null for bare hands. */
  current: ToolId | null = null;
  /** Seconds of reloading left. */
  reloading = 0;
  private readonly slots = new Map<ToolId, Slot>(TOOLS.map(({ id }) => [id, { owned: id === 'wrench', loaded: 0, spare: 0 }]));

  constructor() {
    for (const [id, rounds] of Object.entries(data.start)) this.add(id as ToolId, rounds);
  }

  get tool(): Tool | null {
    return TOOLS.find((t) => t.id === this.current) ?? null;
  }

  has(id: ToolId): boolean {
    return this.slot(id).owned;
  }

  loaded(id: ToolId): number {
    return this.slot(id).loaded;
  }

  spare(id: ToolId): number {
    return this.slot(id).spare;
  }

  /** Picking up what is already in hand puts it away. */
  select(id: ToolId | null): boolean {
    if (id !== null && !this.has(id)) return false;
    this.current = id === this.current ? null : id;
    this.reloading = 0;
    return true;
  }

  /** The next one owned along the belt, bare hands included. */
  cycle(by: number): void {
    const owned: (ToolId | null)[] = [null, ...TOOLS.filter((t) => this.has(t.id)).map((t) => t.id)], i = owned.indexOf(this.current);
    this.current = owned[(i + by + owned.length * 2) % owned.length] ?? null;
    this.reloading = 0;
  }

  /** Adds rounds, and the tool itself if she had none. Returns how many fitted. */
  add(id: ToolId, rounds: number): number {
    const slot = this.slot(id), tool = TOOLS.find((t) => t.id === id) as Tool, most = tool.gun?.most ?? tool.thrown?.most ?? 0, fresh = !slot.owned;
    const taken = Math.min(rounds, Math.max(0, most - slot.spare - slot.loaded));
    slot.owned = true;
    slot.spare += taken;
    if (fresh && tool.gun) this.fill(slot, tool.gun);
    return taken;
  }

  /** Uses one round. False when there is none ready. */
  use(): boolean {
    const { tool } = this;
    if (!tool || this.reloading > 0) return false;
    const slot = this.slot(tool.id);
    if (tool.thrown) {
      if (slot.spare === 0) return false;
      slot.spare--;
      return true;
    }
    if (slot.loaded === 0) return false;
    slot.loaded--;
    return true;
  }

  /** Starts a reload if there is anything to put in. */
  reload(): boolean {
    const gun = this.tool?.gun;
    if (!gun || this.reloading > 0) return false;
    const slot = this.slot(this.current as ToolId);
    if (slot.spare === 0 || slot.loaded === gun.magazine) return false;
    this.reloading = gun.reload;
    return true;
  }

  step(dt: number): void {
    if (this.reloading <= 0) return;
    this.reloading -= dt;
    const gun = this.tool?.gun;
    if (this.reloading > 0 || !gun) return;
    this.reloading = 0;
    this.fill(this.slot(this.current as ToolId), gun);
  }

  /** Everything on the belt, for saving. */
  get contents(): Record<string, [loaded: number, spare: number]> {
    return Object.fromEntries([...this.slots].filter(([, s]) => s.owned).map(([id, s]) => [id, [s.loaded, s.spare]]));
  }

  set contents(saved: Record<string, [loaded: number, spare: number]>) {
    this.current = null;
    this.reloading = 0;
    for (const [id, slot] of this.slots) {
      const [loaded, spare] = saved[id] ?? [0, 0];
      Object.assign(slot, { owned: id === 'wrench' || saved[id] !== undefined, loaded, spare });
    }
  }

  private fill(slot: Slot, gun: Gun): void {
    const moved = Math.min(slot.spare, gun.magazine - slot.loaded);
    slot.loaded += moved;
    slot.spare -= moved;
  }

  private slot(id: ToolId): Slot {
    return this.slots.get(id) as Slot;
  }
}
