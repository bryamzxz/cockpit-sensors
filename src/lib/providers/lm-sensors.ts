import { getCockpit } from '../../utils/cockpit';
import type { Cockpit } from '../../types/cockpit';
import {
    Provider,
    ProviderContext,
    ProviderError,
    SensorKind,
    SensorSample,
    SENSOR_KIND_TO_CATEGORY,
    SENSOR_KIND_TO_UNIT,
} from './types';
import {
    coerceNumber,
    isRecord,
    spawnJson,
    startPollingInterval,
    usableLimits,
    POLLING_INTERVALS,
} from './utils';

const PROVIDER_NAME = 'lm-sensors';

const INPUT_SUFFIX = '_input';

const sensorKindForKey = (key: string): SensorKind => {
    const match = key.match(/^([a-zA-Z]+)/);
    if (!match) {
        return 'other';
    }

    const prefix = match[1].toLowerCase();
    switch (prefix) {
        case 'temp':
            return 'temp';
        case 'fan':
            return 'fan';
        case 'in':
        case 'vin':
        case 'vcc':
            return 'volt';
        case 'power':
            return 'power';
        default:
            return 'other';
    }
};

/** Units of the features that have no category of their own. */
const OTHER_UNITS: Record<string, string> = {
    curr: 'A',
    energy: 'J',
    humidity: '%',
};

const prettifyLabel = (label: string): string => {
    const trimmed = label.trim();
    if (/^package id\s*\d+$/i.test(trimmed)) {
        return 'CPU Package';
    }

    const coreMatch = trimmed.match(/^core\s*(\d+)$/i);
    if (coreMatch) {
        return `CPU Core ${coreMatch[1]}`;
    }

    return trimmed;
};

/** Reads sensor data using the lm-sensors JSON output format */
const readSensorsJson = (cockpitInstance: Cockpit): Promise<unknown> =>
    spawnJson(
        cockpitInstance,
        ['sensors', '-jA'],
        PROVIDER_NAME,
        'lm-sensors utility is not available on this system',
        'try',
    );

const buildSample = (
    chipId: string,
    chipLabel: string,
    groupKey: string,
    featureKey: string,
    featureValue: unknown,
    featureRecord: Record<string, unknown>,
): SensorSample | null => {
    const input = coerceNumber(featureValue);
    if (typeof input !== 'number') {
        return null;
    }

    const kind = sensorKindForKey(featureKey);
    const baseKey = featureKey.replace(new RegExp(`${INPUT_SUFFIX}$`), '');

    const labelCandidate = featureRecord[`${baseKey}_label`];
    const fallbackLabel =
        typeof groupKey === 'string' && groupKey.trim().length > 0 && groupKey !== chipId ? groupKey : undefined;
    const label =
        (typeof labelCandidate === 'string' && labelCandidate.trim().length > 0
            ? labelCandidate.trim()
            : fallbackLabel) ?? baseKey;

    const limits = usableLimits(kind, {
        min: coerceNumber(featureRecord[`${baseKey}_min`] ?? featureRecord[`${baseKey}_low`]),
        max: coerceNumber(
            featureRecord[`${baseKey}_max`] ?? featureRecord[`${baseKey}_high`] ?? featureRecord[`${baseKey}_crit`],
        ),
        critical: coerceNumber(featureRecord[`${baseKey}_crit`]),
    });

    return {
        kind,
        id: `${chipId}:${baseKey}`,
        label: prettifyLabel(label),
        value: input,
        ...limits,
        unit: SENSOR_KIND_TO_UNIT[kind] ?? OTHER_UNITS[baseKey.replace(/\d+$/, '')],
        chipId,
        chipLabel,
        chipName: chipId,
        category: SENSOR_KIND_TO_CATEGORY[kind],
    };
};

const collectGroupSamples = (
    chipId: string,
    chipLabel: string,
    groupKey: string,
    groupValue: Record<string, unknown>,
): SensorSample[] => {
    const samples: SensorSample[] = [];
    let emitted = false;

    for (const [featureKey, featureValue] of Object.entries(groupValue)) {
        if (!featureKey.endsWith(INPUT_SUFFIX)) {
            continue;
        }

        const sample = buildSample(chipId, chipLabel, groupKey, featureKey, featureValue, groupValue);
        if (sample) {
            samples.push(sample);
            emitted = true;
        }
    }

    // sensors -j may expose feature blocks as objects that only contain an `input` field
    // (e.g. { fan1: { input: 2900 } }). In that case the actual key describing the feature
    // is carried by the parent, so generate the synthetic *_input name required by
    // buildSample to preserve consistent base key parsing.
    if (!emitted && 'input' in groupValue) {
        const sample = buildSample(
            chipId,
            chipLabel,
            groupKey,
            `${groupKey}${INPUT_SUFFIX}`,
            groupValue.input,
            groupValue,
        );

        if (sample) {
            samples.push(sample);
        }
    }

    return samples;
};

export const normalizeLmSensors = (payload: unknown): SensorSample[] => {
    if (!isRecord(payload)) {
        return [];
    }

    const samples: SensorSample[] = [];

    for (const [chipId, chipValue] of Object.entries(payload)) {
        if (!isRecord(chipValue)) {
            continue;
        }

        const adapter = chipValue.Adapter;
        const adapterLabel = typeof adapter === 'string' && adapter.trim().length > 0 ? adapter.trim() : undefined;
        const chipLabel = adapterLabel ? `${chipId} (${adapterLabel})` : chipId;

        for (const [sensorKey, sensorValue] of Object.entries(chipValue)) {
            if (sensorKey === 'Adapter') {
                continue;
            }

            if (sensorKey.endsWith(INPUT_SUFFIX)) {
                const featureRecord = chipValue;
                const sample = buildSample(chipId, chipLabel, chipId, sensorKey, sensorValue, featureRecord);
                if (sample) {
                    samples.push(sample);
                }
                continue;
            }

            if (!isRecord(sensorValue)) {
                continue;
            }

            const groupSamples = collectGroupSamples(chipId, chipLabel, sensorKey, sensorValue);
            for (const sample of groupSamples) {
                samples.push(sample);
            }
        }
    }

    return samples;
};

export class LmSensorsProvider implements Provider {
    readonly name = 'lm-sensors';

    async isAvailable(): Promise<boolean> {
        const cockpitInstance = getCockpit();
        const payload = await readSensorsJson(cockpitInstance).catch(error => {
            if (error instanceof ProviderError) {
                if (error.code === 'permission-denied') {
                    throw error;
                }

                if (error.code === 'unavailable') {
                    return {};
                }
            }

            return {};
        });

        const samples = normalizeLmSensors(payload);
        return samples.length > 0;
    }

    start(onChange: (samples: SensorSample[]) => void, context?: ProviderContext) {
        const cockpitInstance = getCockpit();
        let disposed = false;

        const poll = async () => {
            try {
                const payload = await readSensorsJson(cockpitInstance);
                if (disposed) {
                    return;
                }

                const samples = normalizeLmSensors(payload);
                onChange(samples);
            } catch (error) {
                if (disposed) {
                    return;
                }

                if (error instanceof ProviderError) {
                    context?.onError?.(error);
                    if (error.code === 'permission-denied') {
                        return;
                    }
                }
            }
        };

        void poll();

        const interval = Math.max(
            context?.refreshIntervalMs ?? POLLING_INTERVALS.DEFAULT,
            POLLING_INTERVALS.MINIMUM,
        );
        const stopInterval = startPollingInterval(poll, interval, context?.isPaused);

        return () => {
            disposed = true;
            stopInterval();
        };
    }
}

export const lmSensorsProvider = new LmSensorsProvider();
