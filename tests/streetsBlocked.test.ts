import { it } from 'vitest';
import { leaveAlone } from './support/longRun';

// Zoya stands in the road just before a junction the whole time, and the mix of vehicles is a different one.
it('four minutes of traffic round someone standing near a junction never lock up', () => leaveAlone(-240, -80, 240, 1, 6), 180000);
