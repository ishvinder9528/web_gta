import { it } from 'vitest';
import { leaveAlone } from './support/longRun';

it('five minutes of traffic around busy lights in the rain never lock up', () => leaveAlone(-405, -135, 300, 0.75), 180000);
