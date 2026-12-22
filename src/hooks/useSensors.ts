import React from 'react';

import { EMPTY_SENSOR_DATA, SensorChipGroup, SensorData } from '../types/sensors';
import { DEFAULT_SENSOR_REFRESH_MS } from './useSensorPreferences';
import { hwmonProvider } from '../lib/providers/hwmon';
import { lmSensorsProvider } from '../lib/providers/lm-sensors';
import { nvmeProvider } from '../lib/providers/nvme';
import { powercapProvider } from '../lib/providers/powercap';
import { smartctlProvider } from '../lib/providers/smartctl';
import { cpufreqProvider } from '../lib/providers/cpufreq';
import { gpufreqProvider } from '../lib/providers/gpufreq';
import { driveNameFromPath, listDrives, type DriveMap } from '../lib/drives';
import { compareChips } from '../utils/chips';
import { getCockpit } from '../utils/cockpit';
import {
    Provider,
    ProviderError,
    SensorSample,
    SENSOR_KIND_TO_CATEGORY,
    SENSOR_KIND_TO_UNIT,
} from '../lib/providers/types';

export type SensorsStatus = 'loading' | 'ready' | 'no-data' | 'no-sources' | 'needs-privileges' | 'error';

interface SampleWithProvider extends SensorSample {
    provider: string;
}

export type { SampleWithProvider };

interface UseSensorsState {
    data: SensorData;
    isLoading: boolean;
    status: SensorsStatus;
    activeProvider?: string;
    lastError?: string;
}

export interface UseSensorsResult extends UseSensorsState {
    availableProviders: string[];
    retry: () => void;
}

// lm-sensors goes first: it reads every chip with a single process and honours
// the labels and `ignore` rules of /etc/sensors.d. hwmon covers the hosts that
// do not have it installed.
const PRIMARY_PROVIDERS: Provider[] = [lmSensorsProvider, hwmonProvider];
const AUXILIARY_PROVIDERS: Provider[] = [
    powercapProvider,
    nvmeProvider,
    smartctlProvider,
    cpufreqProvider,
    gpufreqProvider,
];
const AGGREGATION_ORDER = PRIMARY_PROVIDERS.concat(AUXILIARY_PROVIDERS).map(provider => provider.name);
const DRIVE_PROVIDERS = new Set(['nvme', 'smartctl']);

const NO_DRIVES: DriveMap = new Map();

const aggregateSamples = (
    samplesByProvider: Map<string, SensorSample[]>,
    drives: DriveMap = NO_DRIVES,
): SampleWithProvider[] => {
    const aggregated: SampleWithProvider[] = [];
    const seen = new Set<string>();
    // Up to three tools can read the same drive (lm-sensors, nvme-cli and
    // smartctl): only the first one in the aggregation order reports it.
    const driveOwner = new Map<string, string>();

    for (const providerName of AGGREGATION_ORDER) {
        const samples = samplesByProvider.get(providerName) ?? [];
        for (const sample of samples) {
            const dedupeKey = `${sample.kind}:${sample.id}`;
            if (seen.has(dedupeKey)) {
                continue;
            }

            const chipId = sample.chipId ?? sample.id;
            const drive = drives.get(chipId);
            const driveName = drive?.device
                ?? (DRIVE_PROVIDERS.has(providerName) ? driveNameFromPath(chipId) : undefined);
            if (driveName) {
                const owner = driveOwner.get(driveName) ?? providerName;
                if (owner !== providerName) {
                    continue;
                }
                driveOwner.set(driveName, owner);
            }

            aggregated.push({
                ...sample,
                ...(drive && {
                    chipLabel: drive.model ?? sample.chipLabel,
                    chipName: `/dev/${drive.device}`,
                }),
                provider: providerName,
            });
            seen.add(dedupeKey);
        }
    }

    return aggregated;
};

const samplesToSensorData = (samples: SampleWithProvider[]): SensorData => {
    if (samples.length === 0) {
        return { ...EMPTY_SENSOR_DATA };
    }

    const groups = new Map<string, SensorChipGroup>();

    for (const sample of samples) {
        const category = sample.category ?? SENSOR_KIND_TO_CATEGORY[sample.kind];
        const chipId = sample.chipId ?? sample.id;
        const groupKey = `${chipId}:${category}`;
        const unit = sample.unit ?? SENSOR_KIND_TO_UNIT[sample.kind];

        const reading = {
            label: sample.label,
            input: sample.value,
            min: sample.min,
            max: sample.max,
            critical: sample.critical,
            unit,
        };

        const existing = groups.get(groupKey);
        if (existing) {
            existing.readings.push(reading);
            continue;
        }

        const name = sample.chipName ?? chipId;
        const label = sample.chipLabel ?? name;

        groups.set(groupKey, {
            id: groupKey,
            name,
            label,
            category,
            readings: [reading],
            source: sample.provider,
        });
    }

    return { groups: Array.from(groups.values()).sort(compareChips) };
};

export const __testing = {
    aggregateSamples,
    samplesToSensorData,
};

export const useSensors = (
    refreshIntervalMs = DEFAULT_SENSOR_REFRESH_MS,
    isPaused = false,
): UseSensorsResult => {
    const [state, setState] = React.useState<UseSensorsState>({
        data: { ...EMPTY_SENSOR_DATA },
        isLoading: true,
        status: 'loading',
    });
    const [availableProviders, setAvailableProviders] = React.useState<string[]>([]);
    const [retryToken, setRetryToken] = React.useState(0);

    // Providers consult this ref before each poll, so pausing never tears
    // down and re-bootstraps the provider stack.
    const pausedRef = React.useRef(isPaused);
    React.useEffect(() => {
        pausedRef.current = isPaused;
    }, [isPaused]);

    React.useEffect(() => {
        let cancelled = false;
        let activeProvider: Provider | undefined;
        let primaryUnsubscribe: (() => void) | undefined;
        const auxiliaryUnsubscribes: Array<() => void> = [];
        const samplesByProvider = new Map<string, SensorSample[]>();
        let drives = NO_DRIVES;
        // Until the primary provider answers, an empty page means "loading"
        let primarySettled = false;
        const failures = new Map<string, ProviderError>();
        let permissionError: ProviderError | undefined;

        const updateState = () => {
            const aggregated = aggregateSamples(samplesByProvider, drives);
            if (cancelled || (aggregated.length === 0 && !primarySettled)) {
                return;
            }

            const primaryFailure = activeProvider && failures.get(activeProvider.name);
            let status: SensorsStatus = 'ready';
            if (primaryFailure) {
                status = 'error';
            } else if (permissionError) {
                status = 'needs-privileges';
            } else if (aggregated.length === 0) {
                status = activeProvider ? 'no-data' : 'no-sources';
            }

            setState({
                data: samplesToSensorData(aggregated),
                isLoading: false,
                status,
                activeProvider: activeProvider?.name ?? aggregated[0]?.provider,
                lastError: (primaryFailure ?? permissionError)?.message,
            });
        };

        const handleSamples = (provider: Provider, samples: SensorSample[]) => {
            failures.delete(provider.name);
            samplesByProvider.set(provider.name, samples);
            primarySettled ||= provider === activeProvider;
            updateState();
        };

        const handleProviderError = (provider: Provider, error: ProviderError) => {
            if (error.code === 'permission-denied') {
                permissionError = error;
            } else {
                failures.set(provider.name, error);
            }

            // Its last readings are no longer true: better missing than frozen
            samplesByProvider.delete(provider.name);
            primarySettled ||= PRIMARY_PROVIDERS.includes(provider);
            updateState();
        };

        const startProvider = (provider: Provider): (() => void) | undefined => {
            setAvailableProviders(prev => Array.from(new Set([...prev, provider.name])));
            try {
                return provider.start(
                    samples => handleSamples(provider, samples),
                    {
                        onError: error => handleProviderError(provider, error),
                        refreshIntervalMs,
                        isPaused: () => pausedRef.current,
                    },
                );
            } catch (error) {
                handleProviderError(
                    provider,
                    error instanceof ProviderError ? error : new ProviderError(String(error), 'unexpected'),
                );
                return undefined;
            }
        };

        const startAuxiliaryProviders = async () => {
            for (const provider of AUXILIARY_PROVIDERS) {
                try {
                    if (!await provider.isAvailable() || cancelled) {
                        continue;
                    }
                } catch (error) {
                    if (error instanceof ProviderError && error.code === 'permission-denied') {
                        handleProviderError(provider, error);
                    }
                    continue;
                }

                const unsubscribe = startProvider(provider);
                if (unsubscribe) {
                    auxiliaryUnsubscribes.push(unsubscribe);
                }
            }
        };

        const startPrimaryProvider = async (index: number): Promise<void> => {
            if (index >= PRIMARY_PROVIDERS.length) {
                primarySettled = true;
                updateState();
                return;
            }

            const provider = PRIMARY_PROVIDERS[index];
            try {
                const available = await provider.isAvailable();
                if (!available) {
                    await startPrimaryProvider(index + 1);
                    return;
                }
            } catch (error) {
                if (error instanceof ProviderError && error.code === 'permission-denied') {
                    handleProviderError(provider, error);
                    return;
                }

                await startPrimaryProvider(index + 1);
                return;
            }

            if (cancelled) {
                return;
            }

            activeProvider = provider;
            primaryUnsubscribe = startProvider(provider);
        };

        void listDrives(getCockpit()).then(result => {
            drives = result;
            updateState();
        });
        void startAuxiliaryProviders();
        void startPrimaryProvider(0);

        return () => {
            cancelled = true;
            primaryUnsubscribe?.();
            auxiliaryUnsubscribes.forEach(unsubscribe => unsubscribe());
        };
    }, [refreshIntervalMs, retryToken]);

    const retry = React.useCallback(() => {
        setState({
            data: { ...EMPTY_SENSOR_DATA },
            isLoading: true,
            status: 'loading',
            lastError: undefined,
        });
        setAvailableProviders([]);
        setRetryToken(token => token + 1);
    }, []);

    return { ...state, availableProviders, retry };
};
