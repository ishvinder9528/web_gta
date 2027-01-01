import './support/inDelhi';
import { it } from 'vitest';
import { leaveAlone } from './support/longRun';

it('four minutes of traffic round Connaught Place in the rain never lock up', () => leaveAlone(-100, -225, 240, 0.75), 180000);
it('four minutes of traffic in Old Delhi never lock up', () => leaveAlone(48, -460, 240, 0), 180000);
it('four minutes of traffic round India Gate never lock up', () => leaveAlone(10, -82, 240, 0), 180000);
