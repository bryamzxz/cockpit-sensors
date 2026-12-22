import { describe, expect, it } from 'vitest';

import { normalizeLmSensors } from '../lm-sensors';

describe('normalizeLmSensors', () => {
    it('flattens features from multiple chips', () => {
        const payload = {
            'mt7921_phy0-virtual-0': {
                Adapter: 'Virtual device',
                temp1: {
                    temp1_input: 30.0,
                },
            },
            'coretemp-isa-0000': {
                Adapter: 'ISA adapter',
                'Package id 0': {
                    temp1_input: 55.5,
                    temp1_label: 'Package id 0',
                    temp1_max: 100,
                },
                'Core 0': {
                    temp2_input: 44.25,
                    temp2_label: 'Core 0',
                },
                'Core 1': {
                    temp3_input: 47.75,
                    temp3_label: 'Core 1',
                },
            },
        };

        const samples = normalizeLmSensors(payload);
        const temperatureSamples = samples.filter(sample => sample.kind === 'temp');

        expect(temperatureSamples).toHaveLength(4);
        expect(temperatureSamples.map(sample => sample.label)).toEqual(
            expect.arrayContaining(['CPU Package', 'CPU Core 0', 'CPU Core 1'])
        );
        const mt7921Sample = temperatureSamples.find(sample => sample.chipId === 'mt7921_phy0-virtual-0');
        expect(mt7921Sample?.label.toLowerCase()).toContain('temp1');
        expect(mt7921Sample?.value).toBeCloseTo(30);
    });

    it('supports feature groups that expose only an input value', () => {
        const payload = {
            'thinkpad-isa-0000': {
                Adapter: 'ISA adapter',
                fan1: {
                    input: 3069,
                    min: 2000,
                },
                in0: {
                    input: 1.032,
                    crit: 1.5,
                },
                temp1: {
                    input: 44.0,
                },
            },
        };

        const samples = normalizeLmSensors(payload);
        expect(samples.find(sample => sample.kind === 'fan')?.value).toBeCloseTo(3069);
        expect(samples.find(sample => sample.kind === 'volt')?.value).toBeCloseTo(1.032);
        expect(samples.find(sample => sample.kind === 'temp')?.value).toBeCloseTo(44);
    });

    it('ignores the limits a Super I/O chip never had programmed', () => {
        const samples = normalizeLmSensors({
            'nct6798-isa-0a20': {
                in0: { in0_input: 0.416, in0_min: 0, in0_max: 1.744 },
                in2: { in2_input: 3.328, in2_min: 0, in2_max: 0, in2_alarm: 1 },
                fan2: { fan2_input: 2300, fan2_min: 0 },
            },
        });

        expect(samples.find(sample => sample.id.endsWith(':in0'))).toMatchObject({ min: 0, max: 1.744 });
        const unset = samples.filter(sample => !sample.id.endsWith(':in0'));
        expect(unset).toHaveLength(2);
        for (const sample of unset) {
            expect(sample.min).toBeUndefined();
            expect(sample.max).toBeUndefined();
        }
    });

    it('gives a unit to the features without a category', () => {
        const [sample] = normalizeLmSensors({ 'ina219-i2c-1-40': { curr1: { curr1_input: 1.5 } } });
        expect(sample).toMatchObject({ kind: 'other', unit: 'A', value: 1.5 });
    });

    it('classifies power inputs as power sensors', () => {
        const payload = {
            'nct6775-isa-0290': {
                Adapter: 'ISA adapter',
                power1: {
                    power1_input: 4.5,
                    power1_label: 'CPU Package',
                },
            },
        };

        const samples = normalizeLmSensors(payload);
        const powerSample = samples.find(sample => sample.kind === 'power');

        expect(powerSample?.label).toBe('CPU Package');
        expect(powerSample?.value).toBeCloseTo(4.5);
        expect(powerSample?.category).toBe('power');
        expect(powerSample?.unit).toBe('W');
    });
});
