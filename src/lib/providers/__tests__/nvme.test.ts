import { describe, expect, it } from 'vitest';

import { convertTemperature, buildSample } from '../nvme';

describe('convertTemperature', () => {
    it('returns undefined for non-number values', () => {
        expect(convertTemperature(undefined)).toBeUndefined();
        expect(convertTemperature(NaN)).toBeUndefined();
        expect(convertTemperature(Infinity)).toBeUndefined();
    });

    it('converts Kelvin temperatures (> 200) to Celsius', () => {
        // 300K = 27°C
        expect(convertTemperature(300)).toBe(27);
        // 273K = 0°C
        expect(convertTemperature(273)).toBe(0);
        // 373K = 100°C
        expect(convertTemperature(373)).toBe(100);
    });

    it('returns Celsius values as-is when <= 200', () => {
        expect(convertTemperature(45)).toBe(45);
        expect(convertTemperature(70)).toBe(70);
        expect(convertTemperature(200)).toBe(200);
    });

    it('handles edge case at boundary (201)', () => {
        // 201K would be -72°C, which is below absolute zero being unrealistic
        // but the function treats > 200 as Kelvin
        expect(convertTemperature(201)).toBe(201 - 273);
    });
});

describe('buildSample', () => {
    it('titles the drive by its model and keeps the path as its name', () => {
        const sample = buildSample({ name: '/dev/x0', model: 'PNY CS900', serial: 'S123' }, 42);

        expect(sample).toMatchObject({
            kind: 'temp',
            id: '/dev/x0:temperature',
            label: 'Temperature',
            value: 42,
            unit: '°C',
            chipId: '/dev/x0',
            chipLabel: 'PNY CS900',
            chipName: '/dev/x0',
        });
    });

    it('falls back to the path when the model is unknown', () => {
        expect(buildSample({ name: '/dev/x1' }, 38).chipLabel).toBe('/dev/x1');
    });
});
