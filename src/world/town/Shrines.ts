import { CHURCHES } from './holy/Churches';
import { GURDWARAS } from './holy/Gurdwaras';
import { MANDIRS } from './holy/Mandirs';
import { MASJIDS } from './holy/Masjids';
import type { Landmark } from './Landmarks';

/**
 * Places of worship. Each one is drawn by itself, after the real building. People can walk into all of them,
 * and each is marked holy in the town's data.
 */
export const SHRINES: Record<string, Landmark> = { ...GURDWARAS, ...MANDIRS, ...MASJIDS, ...CHURCHES };
