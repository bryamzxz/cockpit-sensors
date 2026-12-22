import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProviderError, type Provider, type ProviderContext, type SensorSample } from '../lib/providers/types';

type OnChange = (samples: SensorSample[]) => void;

const { primary, auxiliary } = vi.hoisted(() => {
    const provider = (name: string) => ({
        name,
        isAvailable: vi.fn<Provider['isAvailable']>(),
        start: vi.fn<Provider['start']>(),
    });
    return { primary: provider('lm-sensors'), auxiliary: provider('powercap') };
});

vi.mock('../lib/providers/lm-sensors', () => ({ lmSensorsProvider: primary }));
vi.mock('../lib/providers/powercap', () => ({ powercapProvider: auxiliary }));

const { useSensors } = await import('../hooks/useSensors');

const TEMPERATURE: SensorSample = { kind: 'temp', id: 'chip0:temp1', label: 'Core 0', value: 42 };
const POWER: SensorSample = { kind: 'power', id: 'package-0', label: 'Package', value: 30 };

const channelOf = (provider: typeof primary): { onChange: OnChange; context: ProviderContext } => {
    const [onChange, context] = provider.start.mock.calls[0];
    return { onChange, context: context as ProviderContext };
};

const failure = new ProviderError('sensors died', 'unexpected');

describe('useSensors when a provider fails', () => {
    beforeEach(() => {
        for (const provider of [primary, auxiliary]) {
            provider.isAvailable.mockReset().mockResolvedValue(true);
            provider.start.mockReset().mockReturnValue(() => undefined);
        }
    });

    const mount = async () => {
        const { result } = renderHook(() => useSensors());
        await waitFor(() => {
            expect(primary.start).toHaveBeenCalled();
            expect(auxiliary.start).toHaveBeenCalled();
        });
        return { result, main: channelOf(primary), extra: channelOf(auxiliary) };
    };

    it('drops its readings instead of freezing them, and recovers on its own', async () => {
        const { result, main, extra } = await mount();
        const labels = () => result.current.data.groups.flatMap(group => group.readings.map(({ label }) => label));

        act(() => {
            main.onChange([TEMPERATURE]);
            extra.onChange([POWER]);
        });
        expect(result.current.status).toBe('ready');
        expect(labels().sort()).toEqual(['Core 0', 'Package']);

        act(() => main.context.onError?.(failure));
        expect(result.current.status).toBe('error');
        expect(result.current.lastError).toBe('sensors died');
        expect(labels()).toEqual(['Package']);

        // Other providers go on updating without hiding the failure
        act(() => extra.onChange([POWER]));
        expect(result.current.status).toBe('error');

        act(() => main.onChange([TEMPERATURE]));
        expect(result.current.status).toBe('ready');
        expect(result.current.lastError).toBeUndefined();
        expect(labels()).toHaveLength(2);
    });

    it('does not let an auxiliary failure block the page', async () => {
        const { result, main, extra } = await mount();

        act(() => extra.context.onError?.(failure));
        expect(result.current.status).toBe('loading');

        act(() => main.onChange([TEMPERATURE]));
        expect(result.current.status).toBe('ready');
    });

    it('keeps loading until the primary provider answers', async () => {
        const { result, main, extra } = await mount();

        act(() => extra.onChange([]));
        expect(result.current.status).toBe('loading');

        act(() => main.onChange([]));
        expect(result.current.status).toBe('no-data');
    });
});
