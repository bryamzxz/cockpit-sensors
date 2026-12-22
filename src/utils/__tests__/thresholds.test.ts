import { describe, expect, it } from 'vitest';

import type { Reading } from '../../types/sensors';
import { getThresholdState, limitUsage } from '../thresholds';

describe('threshold evaluation', () => {
    const baseReading: Reading = {
        label: 'CPU Temp',
        input: 60,
        unit: '°C',
        max: 80,
        critical: 90,
    };

    it('returns normal when no thresholds are crossed', () => {
        expect(getThresholdState({ ...baseReading, input: 40 })).toBe('normal');
    });

    it('returns warning when approaching the high threshold', () => {
        expect(getThresholdState({ ...baseReading, input: 76 })).toBe('warning');
    });

    it('stays at warning between the high and the critical thresholds', () => {
        expect(getThresholdState({ ...baseReading, input: 82 })).toBe('warning');
    });

    it('returns danger past the high threshold when there is no critical one', () => {
        expect(getThresholdState({ ...baseReading, input: 82, critical: undefined })).toBe('danger');
    });

    it('flags voltages outside their range and stalled fans', () => {
        const rail: Reading = { label: '+3.3V', input: 3.3, unit: 'V', min: 3, max: 3.6 };
        expect(getThresholdState(rail)).toBe('normal');
        expect(getThresholdState({ ...rail, input: 2.8 })).toBe('danger');
        expect(getThresholdState({ ...rail, input: 3.7 })).toBe('danger');
        expect(getThresholdState({ label: 'fan1', input: 0, unit: 'RPM', min: 600 })).toBe('danger');
    });

    it('does not take the top frequency of a CPU for a limit', () => {
        const turbo: Reading = { label: 'CPU 0', input: 5000, unit: 'MHz', max: 5000 };
        expect(getThresholdState(turbo)).toBe('normal');
        expect(limitUsage(turbo)).toEqual({ percent: 100, limit: 5000 });
    });

    it('takes a critical value for a limit whatever the unit', () => {
        const supply: Reading = { label: 'power1', input: 700, unit: 'W', max: 650, critical: 800 };
        expect(getThresholdState(supply)).toBe('normal');
        expect(getThresholdState({ ...supply, input: 900 })).toBe('danger');
        expect(getThresholdState({ label: 'curr1', input: 12, unit: 'A', max: 10 })).toBe('danger');
    });

    it('has no usage without a limit and never goes below zero', () => {
        expect(limitUsage({ label: 'Vbat', input: 3, unit: 'V' })).toBeUndefined();
        expect(limitUsage({ ...baseReading, input: -20 })?.percent).toBe(0);
    });

    it('returns danger when critical threshold is crossed', () => {
        expect(getThresholdState({ ...baseReading, input: 95 })).toBe('danger');
    });
});
