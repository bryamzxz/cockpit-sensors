import { describe, expect, it } from 'vitest';

import { extractTemperature, buildSample } from '../smartctl';

describe('extractTemperature', () => {
    it('returns undefined for empty data', () => {
        expect(extractTemperature({})).toBeUndefined();
    });

    it('extracts temperature from temperature.current field', () => {
        const data = {
            temperature: {
                current: 36,
            },
        };

        expect(extractTemperature(data)).toBe(36);
    });

    it('falls back to SMART attribute 194 when temperature.current is missing', () => {
        const data = {
            ata_smart_attributes: {
                table: [
                    {
                        id: 194,
                        name: 'Temperature_Celsius',
                        value: 42,
                        raw: { value: 42, string: '42' },
                    },
                ],
            },
        };

        expect(extractTemperature(data)).toBe(42);
    });

    it('reads the raw value of the attribute, not its health score', () => {
        // PNY CS900 at 43 °C: normalised 57 (100 - 43), raw 0x3A0021002B
        const data = {
            ata_smart_attributes: {
                table: [
                    { id: 194, name: 'Temperature_Celsius', value: 57, raw: { value: 249110265899, string: '43' } },
                ],
            },
        };

        expect(extractTemperature(data)).toBe(43);
    });

    it('falls back to SMART attribute 190 when 194 is missing', () => {
        const data = {
            ata_smart_attributes: {
                table: [
                    {
                        id: 190,
                        name: 'Airflow_Temperature_Cel',
                        value: 38,
                        raw: { value: 38, string: '38' },
                    },
                ],
            },
        };

        expect(extractTemperature(data)).toBe(38);
    });

    it('prefers temperature.current over SMART attributes', () => {
        const data = {
            temperature: {
                current: 36,
            },
            ata_smart_attributes: {
                table: [
                    {
                        id: 194,
                        name: 'Temperature_Celsius',
                        value: 99,
                        raw: { value: 99, string: '99' },
                    },
                ],
            },
        };

        expect(extractTemperature(data)).toBe(36);
    });

    it('prefers attribute 194 over 190', () => {
        const data = {
            ata_smart_attributes: {
                table: [
                    {
                        id: 190,
                        name: 'Airflow_Temperature_Cel',
                        value: 30,
                        raw: { value: 30, string: '30' },
                    },
                    {
                        id: 194,
                        name: 'Temperature_Celsius',
                        value: 36,
                        raw: { value: 36, string: '36' },
                    },
                ],
            },
        };

        expect(extractTemperature(data)).toBe(36);
    });

    it('returns undefined for non-finite temperature values', () => {
        const data = {
            temperature: {
                current: NaN,
            },
        };

        expect(extractTemperature(data)).toBeUndefined();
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
