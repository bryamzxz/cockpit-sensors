import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Application } from '../app/Application';
import type { UseSensorsResult } from '../hooks/useSensors';
import { clearHistory } from '../lib/historyStore';
import type { SensorChipGroup } from '../types/sensors';

const useSensorsMock = vi.fn<(refreshMs?: number, isPaused?: boolean) => UseSensorsResult>();

vi.mock('../hooks/useSensors', () => ({
    useSensors: (refreshMs?: number, isPaused?: boolean) => useSensorsMock(refreshMs, isPaused),
}));

const group = (
    category: SensorChipGroup['category'],
    name: string,
    readings: SensorChipGroup['readings'],
): SensorChipGroup => ({ id: `${name}:${category}`, name, label: name, category, readings, source: 'lm-sensors' });

const GROUPS = [
    group('temperature', 'coretemp-isa-0000', [
        { label: 'CPU Package', input: 50, unit: '°C', max: 100, critical: 100 },
        { label: 'CPU Core 0', input: 45, unit: '°C', max: 100, critical: 100 },
    ]),
    group('fan', 'nct6798-isa-0a20', [{ label: 'fan2', input: 900, unit: 'RPM' }]),
];

const mockSensors = (result: Partial<UseSensorsResult>) => {
    // One object for every render, as the hook keeps its state between them
    const value: UseSensorsResult = {
        data: { groups: GROUPS },
        isLoading: false,
        status: 'ready',
        availableProviders: ['lm-sensors'],
        retry: vi.fn(),
        ...result,
    };
    useSensorsMock.mockReturnValue(value);
    return value;
};

const categories = () => within(screen.getByRole('navigation')).getAllByRole('listitem')
        .map(item => item.textContent);

describe('Application', () => {
    beforeEach(() => {
        localStorage.clear();
        clearHistory();
        useSensorsMock.mockReset();
    });

    afterEach(cleanup);

    it('explains how to get sensors when no backends are available', () => {
        const { retry } = mockSensors({ data: { groups: [] }, status: 'no-sources', availableProviders: [] });
        render(<Application />);

        expect(useSensorsMock).toHaveBeenCalledWith(5000, false);
        expect(screen.getByText('No sensor backends are available on this system')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Run detection again' }));
        expect(retry).toHaveBeenCalled();
    });

    it('does not claim that all is well while readings are missing', () => {
        mockSensors({ data: { groups: [GROUPS[1]] }, status: 'error', lastError: 'sensors died' });
        render(<Application />);

        expect(screen.getByText('sensors died')).toBeInTheDocument();
        expect(screen.queryByText('All within range')).not.toBeInTheDocument();
        expect(screen.queryByText('No sensors of this kind')).not.toBeInTheDocument();
    });

    it('offers the categories as links the keyboard can reach', () => {
        mockSensors({});
        render(<Application />);

        fireEvent.click(screen.getByRole('link', { name: /Fans/ }));
        expect(screen.getByRole('grid', { name: 'Motherboard' })).toBeInTheDocument();
    });

    it('counts the sensors of each category and highlights the highest ones', () => {
        mockSensors({});
        render(<Application />);

        expect(categories()).toEqual(['Temperatures2', 'Fans1', 'Voltages0', 'Power0']);
        expect(screen.getByText('All within range')).toBeInTheDocument();
        const cards = screen.getAllByTestId('sensor-summary-card');
        expect(cards.map(card => card.textContent)).toEqual([
            'Hottest sensor50 °CCPU package',
            'Fastest fan900 RPMMotherboard · fan2',
        ]);
    });

    it('switches category and lists frequencies only when there are any', () => {
        mockSensors({
            data: { groups: [...GROUPS, group('frequency', 'cpufreq', [{ label: 'CPU 0', input: 800, unit: 'MHz' }])] },
        });
        render(<Application />);

        fireEvent.click(screen.getByText('Frequencies'));
        expect(screen.getByRole('grid', { name: 'CPU' })).toHaveTextContent('800 MHz');
    });

    it('raises the status of the page and of the category past a threshold', () => {
        const hot = group('temperature', 'coretemp-isa-0000', [
            { label: 'CPU Package', input: 100, unit: '°C', max: 100, critical: 100 },
        ]);
        mockSensors({ data: { groups: [hot] } });
        render(<Application />);

        expect(screen.getByRole('status')).toHaveTextContent('Threshold exceeded');
        expect(within(screen.getByRole('navigation')).getByTitle('Threshold exceeded')).toBeInTheDocument();
    });

    it('keeps showing what it can read without administrative access', () => {
        mockSensors({ status: 'needs-privileges' });
        render(<Application />);

        expect(screen.getByText('Some sensors need administrative access')).toBeInTheDocument();
        expect(screen.getByRole('grid', { name: 'CPU' })).toBeInTheDocument();
    });

    it('answers to the keyboard shortcuts', () => {
        mockSensors({});
        render(<Application />);

        fireEvent.keyDown(document.body, { key: 'u' });
        expect(screen.getByRole('grid', { name: 'CPU' })).toHaveTextContent('122 °F');
        fireEvent.keyDown(document.body, { key: 'v' });
        expect(screen.getAllByTestId('sensor-card')).toHaveLength(2);
        fireEvent.keyDown(document.body, { key: 'p' });
        expect(useSensorsMock).toHaveBeenLastCalledWith(5000, true);
        expect(screen.getByRole('status')).toHaveTextContent('Paused');
        fireEvent.keyDown(document.body, { key: '/' });
        expect(screen.getByRole('textbox', { name: 'Filter sensors' })).toHaveFocus();
    });

    it('filters the sensors and changes the refresh interval from the options menu', async () => {
        mockSensors({});
        render(<Application />);

        fireEvent.change(screen.getByRole('textbox', { name: 'Filter sensors' }), { target: { value: 'core 0' } });
        expect(screen.getByRole('grid', { name: 'CPU' })).not.toHaveTextContent('CPU package');

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Options' }));
            await Promise.resolve();
        });
        fireEvent.click(await screen.findByRole('menuitem', { name: 'Every 10 seconds' }));
        expect(useSensorsMock).toHaveBeenLastCalledWith(10000, false);
    });
});
