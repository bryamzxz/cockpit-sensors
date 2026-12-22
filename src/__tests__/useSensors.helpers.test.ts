import { describe, expect, it } from 'vitest';

import { __testing, SampleWithProvider } from '../hooks/useSensors';
import { parseDrives } from '../lib/drives';
import { SENSOR_KIND_TO_UNIT, SensorSample } from '../lib/providers/types';

const { aggregateSamples, samplesToSensorData } = __testing;

describe('useSensors helpers', () => {
    it('prefers earlier providers when aggregating samples', () => {
        const samplesByProvider = new Map<string, SensorSample[]>();

        samplesByProvider.set('lm-sensors', [
            {
                kind: 'temp',
                id: 'chip0:temp1',
                label: 'Temp 1',
                value: 48,
            },
        ]);

        samplesByProvider.set('hwmon', [
            {
                kind: 'temp',
                id: 'chip0:temp1',
                label: 'Temp 1',
                value: 50,
            },
        ]);

        const result = aggregateSamples(samplesByProvider);
        expect(result).toHaveLength(1);
        expect(result[0]).toMatchObject({ provider: 'lm-sensors', value: 48 });
    });

    it('reports once a drive that three tools can read, under its model name', () => {
        const temp = (id: string, chipId: string, label: string, value: number): SensorSample =>
            ({ kind: 'temp', id, label, value, chipId, chipLabel: chipId, chipName: chipId });
        const samplesByProvider = new Map<string, SensorSample[]>([
            ['lm-sensors', [temp('nvme-pci-0100:temp1', 'nvme-pci-0100', 'Composite', 35.85)]],
            ['nvme', [temp('/dev/nvme0n1:temperature', '/dev/nvme0n1', 'Temperature', 36)]],
            ['smartctl', [
                temp('/dev/nvme0:temperature', '/dev/nvme0', 'Temperature', 36),
                temp('/dev/sda:temperature', '/dev/sda', 'Temperature', 43),
            ]],
        ]);
        const drives = parseDrives('hwmon1|nvme|0000:01:00.0|nvme0|PNY CS3030');

        const result = aggregateSamples(samplesByProvider, drives);
        expect(result.map(sample => [sample.provider, sample.chipName, sample.value])).toEqual([
            ['lm-sensors', '/dev/nvme0', 35.85],
            ['smartctl', '/dev/sda', 43],
        ]);
        expect(result[0].chipLabel).toBe('PNY CS3030');

        // Without a kernel sensor, nvme-cli takes over from smartctl
        samplesByProvider.delete('lm-sensors');
        expect(aggregateSamples(samplesByProvider, drives).map(sample => sample.provider)).toEqual(['nvme', 'smartctl']);
    });

    it('keeps nvme-cli samples when hwmon does not expose the drives', () => {
        const samplesByProvider = new Map<string, SensorSample[]>();

        samplesByProvider.set('hwmon', [
            {
                kind: 'temp',
                id: 'hwmon0:temp1',
                label: 'Core 0',
                value: 50,
                chipId: 'hwmon0',
                chipName: 'coretemp',
            },
        ]);

        samplesByProvider.set('nvme', [
            {
                kind: 'temp',
                id: '/dev/nvme0:temperature',
                label: 'Samsung SSD',
                value: 38,
                chipId: '/dev/nvme0',
                chipName: 'Samsung SSD',
            },
        ]);

        const result = aggregateSamples(samplesByProvider);
        expect(result).toHaveLength(2);
    });

    it('converts samples into sensor data grouped by chip and category', () => {
        const samples: SampleWithProvider[] = [
            {
                provider: 'hwmon',
                kind: 'temp',
                id: 'chip0:temp1',
                label: 'Core 0',
                value: 54.5,
                chipId: 'chip0',
                chipLabel: 'CPU sensors',
                chipName: 'k10temp',
                unit: SENSOR_KIND_TO_UNIT.temp,
            },
            {
                provider: 'hwmon',
                kind: 'volt',
                id: 'chip0:in1',
                label: '+12V',
                value: 12.04,
                chipId: 'chip0',
                chipLabel: 'CPU sensors',
                chipName: 'k10temp',
                unit: SENSOR_KIND_TO_UNIT.volt,
            },
            {
                provider: 'powercap',
                kind: 'power',
                id: 'package-0:power',
                label: 'Package-0',
                value: 28.3,
                chipId: 'package-0',
                chipLabel: 'Package 0',
                chipName: 'intel-rapl:0',
                unit: SENSOR_KIND_TO_UNIT.power,
                category: 'power',
            },
            {
                provider: 'nvme',
                kind: 'temp',
                id: '/dev/nvme0:temperature',
                label: 'NVMe 0',
                value: 37,
                chipId: '/dev/nvme0',
                chipLabel: 'NVMe 0',
                chipName: 'NVMe',
            },
        ];

        const data = samplesToSensorData(samples);
        expect(data.groups).toHaveLength(4);

        const cpuTemperature = data.groups.find(group => group.id === 'chip0:temperature');
        expect(cpuTemperature).toMatchObject({
            label: 'CPU sensors',
            source: 'hwmon',
        });
        expect(cpuTemperature?.readings).toEqual([
            expect.objectContaining({ label: 'Core 0', unit: SENSOR_KIND_TO_UNIT.temp }),
        ]);

        const cpuVoltage = data.groups.find(group => group.id === 'chip0:voltage');
        expect(cpuVoltage?.readings[0]).toMatchObject({ label: '+12V', unit: SENSOR_KIND_TO_UNIT.volt });

        const packagePower = data.groups.find(group => group.category === 'power');
        expect(packagePower?.readings[0]).toMatchObject({ label: 'Package-0', unit: SENSOR_KIND_TO_UNIT.power });

        const nvmeGroup = data.groups.find(group => group.id?.startsWith('/dev/nvme0'));
        expect(nvmeGroup).toMatchObject({ source: 'nvme' });
    });
});
