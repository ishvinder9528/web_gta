import { it } from 'vitest';
import { canGetAway } from './support/escape';

for (const tier of [1, 2]) it(`can lose the police from tier ${tier}`, () => canGetAway(tier), 120000);
