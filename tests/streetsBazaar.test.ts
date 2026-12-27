import { it } from 'vitest';
import { leaveAlone } from './support/longRun';

it('five minutes of traffic in the tight lanes of the Bazaar never lock up', () => leaveAlone(-158, -45, 300, 0), 180000);
