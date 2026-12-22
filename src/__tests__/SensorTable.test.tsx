import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SensorTable, type SensorTableProps } from '../components/SensorTable';
import { buildSections } from '../lib/rows';
import type { SensorChipGroup } from '../types/sensors';

const GROUPS: SensorChipGroup[] = [
    {
        id: 'coretemp-isa-0000:temperature',
        name: 'coretemp-isa-0000',
        label: 'coretemp-isa-0000',
        category: 'temperature',
        readings: [
            { label: 'CPU Package', input: 42, unit: '°C', max: 80, critical: 90 },
            { label: 'CPU Core 0', input: 95, unit: '°C', max: 80, critical: 90 },
        ],
        source: 'lm-sensors',
    },
];

const renderTable = (props: Partial<SensorTableProps> = {}) => render(
    <SensorTable
        sections={buildSections(GROUPS, [])}
        hasReadings
        unit="C"
        viewMode="table"
        density="compact"
        onTogglePinned={() => {}}
        onClearSearch={() => {}}
        {...props}
    />,
);

afterEach(cleanup);

describe('SensorTable component', () => {
    it('renders one table per chip with value, limit and severity', () => {
        renderTable();

        const rows = within(screen.getByRole('grid', { name: 'CPU' })).getAllByRole('row');
        expect(rows).toHaveLength(3);
        expect(rows[1]).toHaveTextContent('CPU package');
        expect(rows[1]).toHaveTextContent('42 °C');
        expect(within(rows[1]).getByRole('progressbar')).toHaveAttribute('aria-valuenow', '52.5');
        expect(within(rows[1]).queryByTitle('Threshold exceeded')).toBeNull();
        expect(within(rows[2]).getByTitle('Threshold exceeded')).toBeInTheDocument();
    });

    it('leaves the limit column out when no sensor has one', () => {
        const groups = [{ ...GROUPS[0], readings: [{ label: 'temp1', input: 30, unit: '°C' }] }];
        renderTable({ sections: buildSections(groups, []) });

        expect(screen.queryByRole('columnheader', { name: 'Limit' })).toBeNull();
    });

    it('shows pinned sensors first and lets them be unpinned', () => {
        const onTogglePinned = vi.fn();
        const key = 'coretemp-isa-0000:temperature:CPU Core 0';
        renderTable({ sections: buildSections(GROUPS, [key]), onTogglePinned });

        expect(screen.getAllByRole('grid').map(table => table.getAttribute('aria-label'))).toEqual(['Pinned', 'CPU']);
        screen.getByRole('button', { name: 'Unpin Core 0' }).click();
        expect(onTogglePinned).toHaveBeenCalledWith(key);
    });

    it('renders cards on request', () => {
        renderTable({ viewMode: 'cards', unit: 'F' });

        expect(screen.queryByRole('grid')).toBeNull();
        const cards = screen.getAllByTestId('sensor-card');
        expect(cards).toHaveLength(2);
        expect(cards[0]).toHaveTextContent(/107[.,]6 °F/);
    });

    it('offers to clear the filter when nothing matches', () => {
        const onClearSearch = vi.fn();
        renderTable({ sections: [], onClearSearch });

        screen.getByRole('button', { name: 'Clear filter' }).click();
        expect(onClearSearch).toHaveBeenCalled();
    });

    it('explains an empty category', () => {
        renderTable({ sections: [], hasReadings: false });
        expect(screen.getByRole('heading', { name: 'No sensors of this kind' })).toBeInTheDocument();
    });
});
