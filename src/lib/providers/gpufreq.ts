import { getCockpit } from '../../utils/cockpit';
import type { Cockpit } from '../../types/cockpit';
import { Provider, ProviderContext, ProviderError, SensorSample } from './types';
import { listPaths, readNumberFile, startPollingInterval, POLLING_INTERVALS } from './utils';

const PROVIDER_NAME = 'gpufreq';
const DRM_ROOT = '/sys/class/drm';
const ACTUAL_FREQ = 'gt_act_freq_mhz';
const MAX_FREQ = 'gt_RP0_freq_mhz';

interface GpuState {
    /** DRM card name, e.g. card0 */
    card: string;
    path: string;
    maxMhz?: number;
}

/** Lists the Intel GPUs (i915) that publish their actual frequency. */
const listGpus = async (cockpitInstance: Cockpit): Promise<GpuState[]> => {
    const paths = await listPaths(cockpitInstance, `${DRM_ROOT}/card*/${ACTUAL_FREQ}`, PROVIDER_NAME)
            .catch(() => []);

    return await Promise.all(paths.map(async path => {
        const directory = path.slice(0, -(ACTUAL_FREQ.length + 1));
        return {
            card: directory.split('/').pop() ?? directory,
            path,
            maxMhz: await readNumberFile(cockpitInstance, `${directory}/${MAX_FREQ}`, PROVIDER_NAME),
        };
    }));
};

const buildSample = (gpu: GpuState, freqMhz: number): SensorSample => ({
    kind: 'other',
    category: 'frequency',
    id: `gpufreq:${gpu.card}`,
    label: gpu.card.replace('card', 'GPU '),
    // The kernel reports 0 while the GPU is powered down (RC6)
    value: freqMhz,
    max: gpu.maxMhz,
    unit: 'MHz',
    chipId: `gpufreq-${gpu.card}`,
    chipLabel: 'i915',
    chipName: 'i915',
});

export class GpuFreqProvider implements Provider {
    readonly name = PROVIDER_NAME;

    async isAvailable(): Promise<boolean> {
        return (await listGpus(getCockpit())).length > 0;
    }

    start(onChange: (samples: SensorSample[]) => void, context?: ProviderContext) {
        const cockpitInstance = getCockpit();
        let disposed = false;
        let gpus: GpuState[] | undefined;

        const poll = async () => {
            try {
                gpus ??= await listGpus(cockpitInstance);
                const values = await Promise.all(gpus.map(gpu =>
                    readNumberFile(cockpitInstance, gpu.path, PROVIDER_NAME)));

                if (disposed) {
                    return;
                }

                const samples: SensorSample[] = [];
                gpus.forEach((gpu, index) => {
                    const value = values[index];
                    if (typeof value === 'number') {
                        samples.push(buildSample(gpu, value));
                    }
                });
                onChange(samples);
            } catch (error) {
                if (!disposed && error instanceof ProviderError) {
                    context?.onError?.(error);
                }
            }
        };

        void poll();

        const interval = Math.max(
            context?.refreshIntervalMs ?? POLLING_INTERVALS.CPUFREQ,
            POLLING_INTERVALS.MINIMUM,
        );
        const stopInterval = startPollingInterval(poll, interval, context?.isPaused);

        return () => {
            disposed = true;
            stopInterval();
        };
    }
}

export const gpufreqProvider = new GpuFreqProvider();
