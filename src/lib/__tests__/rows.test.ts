import { describe, expect, it } from 'vitest';

import type { SensorChipGroup } from '../../types/sensors';
import { buildSections, filterSections, PINNED_SECTION, sensorPath } from '../rows';

const GROUPS: SensorChipGroup[] = [
    {
        id: 'coretemp-isa-0000:temperature',
        name: 'coretemp-isa-0000',
        label: 'coretemp-isa-0000',
        category: 'temperature',
        source: 'lm-sensors',
        readings: [
            { label: 'CPU Package', input: 50, unit: '°C' },
            { label: 'CPU Core 4', input: 45, unit: '°C' },
        ],
    },
    {
        id: 'nvme-pci-0100:temperature',
        name: '/dev/nvme0',
        label: 'PNY CS3030',
        category: 'temperature',
        source: 'lm-sensors',
        readings: [{ label: 'Composite', input: 40, unit: '°C' }],
    },
];

describe('buildSections', () => {
    it('titles chips by what they measure and drives by their model', () => {
        const sections = buildSections(GROUPS, []);

        expect(sections.map(({ title, detail }) => [title, detail])).toEqual([
            ['CPU', 'coretemp-isa-0000 · lm-sensors'],
            ['PNY CS3030', '/dev/nvme0 · lm-sensors'],
        ]);
        expect(sections.flatMap(section => section.rows.map(sensorPath))).toEqual([
            'CPU package',
            'CPU · Core 4',
            'PNY CS3030 · Temperature',
        ]);
    });

    it('moves the pinned sensors to their own section, in the order they were pinned', () => {
        const sections = buildSections(GROUPS, [
            'nvme-pci-0100:temperature:Composite',
            'coretemp-isa-0000:temperature:CPU Core 4',
            'gone:temperature:temp1',
        ]);

        expect(sections.map(section => section.id)).toEqual([PINNED_SECTION, 'coretemp-isa-0000:temperature']);
        expect(sections[0].rows.map(row => row.reading.label)).toEqual(['Composite', 'CPU Core 4']);
        expect(sections[1].rows.map(row => row.reading.label)).toEqual(['CPU Package']);
    });
});

describe('filterSections', () => {
    const sections = buildSections(GROUPS, []);

    it('keeps a whole chip when its title or its id matches', () => {
        expect(filterSections(sections, 'pny')).toHaveLength(1);
        expect(filterSections(sections, 'CORETEMP')[0].rows).toHaveLength(2);
    });

    it('keeps only the sensors that match by label', () => {
        const [section, ...rest] = filterSections(sections, 'core 4');
        expect(rest).toHaveLength(0);
        expect(section.rows).toHaveLength(1);
    });

    it('finds a pinned sensor by the id of its chip', () => {
        const pinned = buildSections(GROUPS, ['coretemp-isa-0000:temperature:CPU Core 4']);
        const [first] = filterSections(pinned, 'coretemp');
        expect(first.id).toBe(PINNED_SECTION);
        expect(first.rows).toHaveLength(1);
    });
});
