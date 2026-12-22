import { describe, expect, it } from 'vitest';

import { buildHistoryCsv } from '../csv';

const mockDate = new Date('2024-01-01T00:00:00.000Z').valueOf();

describe('CSV exporter', () => {
    it('builds a CSV table with aligned samples', () => {
        const csv = buildHistoryCsv([
            {
                key: 'sensor-a',
                label: 'Sensor A',
                samples: [
                    { t: mockDate, v: 1 },
                    { t: mockDate + 1000, v: 2 },
                ],
            },
            {
                key: 'sensor-b',
                label: 'Sensor B',
                samples: [{ t: mockDate, v: 10 }],
            },
        ]);

        const lines = csv.split('\n');
        expect(lines[0]).toBe('timestamp,Sensor A,Sensor B');
        expect(lines[1]).toBe('2024-01-01T00:00:00.000Z,1,10');
        expect(lines[2]).toBe('2024-01-01T00:00:01.000Z,2,');
    });

    it('puts every sample in the row of its own refresh', () => {
        const at = (seconds: number, v: number) => ({ t: mockDate + (seconds * 1000), v });
        const csv = buildHistoryCsv([
            { key: 'a', label: 'CPU', samples: [at(0, 1), at(5, 2), at(10, 3)] },
            // Its first reading arrives one refresh later and half a second after the others
            { key: 'b', label: 'SATA', samples: [at(5.5, 40), at(10.5, 41)] },
        ]);

        expect(csv.split('\n').slice(1)).toEqual([
            '2024-01-01T00:00:00.000Z,1,',
            '2024-01-01T00:00:05.000Z,2,40',
            '2024-01-01T00:00:10.000Z,3,41',
        ]);
    });

    it('returns only the header when there is no data', () => {
        expect(buildHistoryCsv([])).toBe('timestamp');
    });
});
