import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { gpufreqProvider } from '../gpufreq';
import type { SensorSample } from '../types';

const CARD = '/sys/class/drm/card0';

describe('gpufreqProvider', () => {
    let files: Map<string, string>;

    beforeEach(() => {
        vi.useFakeTimers();
        files = new Map([
            [`${CARD}/gt_act_freq_mhz`, '0\n'],
            [`${CARD}/gt_RP0_freq_mhz`, '1450\n'],
        ]);
        vi.stubGlobal('cockpit', {
            spawn: () => Promise.resolve(files.has(`${CARD}/gt_act_freq_mhz`) ? `${CARD}/gt_act_freq_mhz\n` : ''),
            file: (path: string) => ({
                read: () => Promise.resolve(files.get(path) ?? null),
                close: () => undefined,
            }),
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('reports the actual frequency, also while the GPU sleeps', async () => {
        const onChange = vi.fn<(samples: SensorSample[]) => void>();
        const stop = gpufreqProvider.start(onChange, { refreshIntervalMs: 1000 });

        await vi.advanceTimersByTimeAsync(0);
        expect(onChange).toHaveBeenLastCalledWith([
            expect.objectContaining({ label: 'GPU 0', value: 0, max: 1450, unit: 'MHz', category: 'frequency' }),
        ]);

        files.set(`${CARD}/gt_act_freq_mhz`, '1450\n');
        await vi.advanceTimersByTimeAsync(1000);
        expect(onChange.mock.lastCall?.[0][0].value).toBe(1450);

        stop();
    });

    it('is unavailable without an Intel GPU', async () => {
        files.clear();
        await expect(gpufreqProvider.isAvailable()).resolves.toBe(false);
    });
});
