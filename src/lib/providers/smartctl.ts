import { getCockpit } from '../../utils/cockpit';
import type { Cockpit } from '../../types/cockpit';
import { Provider, ProviderContext, ProviderError, SensorSample, SENSOR_KIND_TO_UNIT } from './types';
import { isRecord, isValidDevicePath, spawnJson, startPollingInterval, POLLING_INTERVALS } from './utils';

const PROVIDER_NAME = 'smartctl';
const UNAVAILABLE_MESSAGE = 'smartmontools is not available on this system';

export interface SmartctlDeviceInfo {
    name: string;
    model?: string;
    serial?: string;
    protocol?: string;
}

interface SmartctlScanResult {
    devices?: Array<{
        name?: string;
        info_name?: string;
        type?: string;
        protocol?: string;
    }>;
}

interface SmartctlDeviceData {
    device?: {
        name?: string;
        info_name?: string;
        type?: string;
        protocol?: string;
    };
    model_name?: string;
    serial_number?: string;
    temperature?: {
        current?: number;
    };
    ata_smart_attributes?: {
        table?: Array<{
            id: number;
            name: string;
            value: number;
            raw?: {
                value: number;
                string: string;
            };
        }>;
    };
}

/**
 * The exit status of smartctl also carries the health of the disk (an attribute
 * that once failed, errors in its log…), with a perfectly good JSON on stdout.
 * Only 127, a missing command, is an error for us.
 */
const RUN_SMARTCTL = 'smartctl "$@"; [ $? -ne 127 ] || exit 127';

const runSmartctl = (cockpitInstance: Cockpit, args: string[]): Promise<unknown> =>
    spawnJson(
        cockpitInstance,
        ['/bin/sh', '-c', RUN_SMARTCTL, 'smartctl', ...args],
        PROVIDER_NAME,
        UNAVAILABLE_MESSAGE,
    );

const listSmartctlDevices = async (cockpitInstance: Cockpit): Promise<SmartctlDeviceInfo[]> => {
    const payload = await runSmartctl(cockpitInstance, ['--scan', '-j']);
    if (!isRecord(payload)) {
        return [];
    }

    const result = payload as SmartctlScanResult;
    if (!Array.isArray(result.devices)) {
        return [];
    }

    const devices: SmartctlDeviceInfo[] = [];
    for (const entry of result.devices) {
        if (!isRecord(entry) || typeof entry.name !== 'string') {
            continue;
        }

        if (!isValidDevicePath(entry.name)) {
            continue;
        }

        devices.push({
            name: entry.name,
            protocol: typeof entry.protocol === 'string' ? entry.protocol : undefined,
        });
    }

    return devices;
};

const readDeviceData = async (cockpitInstance: Cockpit, devicePath: string): Promise<SmartctlDeviceData> => {
    // -i for device info, -A for attributes; -n standby avoids spinning up
    // disks that are sleeping just to read their temperature.
    const payload = await runSmartctl(cockpitInstance, ['-i', '-A', '-n', 'standby', '-j', devicePath]);
    if (!isRecord(payload)) {
        return {};
    }

    return payload;
};

/**
 * Extract temperature from smartctl data.
 * Priority: temperature.current > ata_smart_attributes id 194 > id 190
 */
export const extractTemperature = (data: SmartctlDeviceData): number | undefined => {
    // First try the direct temperature field
    if (data.temperature?.current !== undefined && Number.isFinite(data.temperature.current)) {
        return data.temperature.current;
    }

    // Fall back to SMART attributes
    const table = data.ata_smart_attributes?.table;
    if (!Array.isArray(table)) {
        return undefined;
    }

    // Try attribute 194 (Temperature_Celsius) first, then 190 (Airflow_Temperature_Cel)
    for (const attrId of [194, 190]) {
        // The normalised value is a health score (often 100 - °C); the reading
        // is the low byte of the raw value, the rest packs min/max history.
        const raw = table.find(a => a.id === attrId)?.raw?.value;
        if (raw !== undefined && Number.isFinite(raw)) {
            return raw % 256;
        }
    }

    return undefined;
};

export const buildSample = (device: SmartctlDeviceInfo, temperature: number): SensorSample => {
    return {
        kind: 'temp',
        id: `${device.name}:temperature`,
        label: 'Temperature',
        value: temperature,
        unit: SENSOR_KIND_TO_UNIT.temp,
        chipId: device.name,
        chipLabel: device.model ?? device.name,
        chipName: device.name,
    };
};

export class SmartctlProvider implements Provider {
    readonly name = 'smartctl';

    async isAvailable(): Promise<boolean> {
        const cockpitInstance = getCockpit();
        const devices = await listSmartctlDevices(cockpitInstance).catch(error => {
            if (error instanceof ProviderError) {
                if (error.code === 'permission-denied') {
                    throw error;
                }

                if (error.code === 'unavailable') {
                    return [];
                }
            }

            return [];
        });

        return devices.length > 0;
    }

    start(onChange: (samples: SensorSample[]) => void, context?: ProviderContext) {
        const cockpitInstance = getCockpit();
        let disposed = false;
        let devices: SmartctlDeviceInfo[] = [];
        let lastScanAt = 0;

        const poll = async () => {
            try {
                // Device topology changes rarely; keep the list cached and
                // only re-scan on a slow schedule instead of every poll.
                const now = Date.now();
                if (devices.length === 0 || now - lastScanAt >= POLLING_INTERVALS.DEVICE_RESCAN) {
                    devices = await listSmartctlDevices(cockpitInstance);
                    lastScanAt = now;
                }

                if (disposed) {
                    return;
                }

                if (devices.length === 0) {
                    onChange([]);
                    return;
                }

                const results = await Promise.all(devices.map(async device => {
                    try {
                        const data = await readDeviceData(cockpitInstance, device.name);

                        // Enrich device info with model and serial from response
                        if (data.model_name) {
                            device.model = data.model_name.trim();
                        }
                        if (data.serial_number) {
                            device.serial = data.serial_number.trim();
                        }

                        const temperature = extractTemperature(data);
                        return typeof temperature === 'number' ? buildSample(device, temperature) : null;
                    } catch (error) {
                        if (error instanceof ProviderError && error.code === 'permission-denied') {
                            throw error;
                        }

                        return null;
                    }
                }));

                if (disposed) {
                    return;
                }

                onChange(results.filter((sample): sample is SensorSample => sample !== null));
            } catch (error) {
                if (disposed) {
                    return;
                }

                if (error instanceof ProviderError) {
                    context?.onError?.(error);
                }
            }
        };

        void poll();

        // SMART data changes slowly; never let a fast dashboard refresh
        // preference drive per-disk wake-ups below the disk interval.
        const interval = Math.max(context?.refreshIntervalMs ?? POLLING_INTERVALS.NVME, POLLING_INTERVALS.NVME);
        const stopInterval = startPollingInterval(poll, interval, context?.isPaused);

        return () => {
            disposed = true;
            stopInterval();
        };
    }
}

export const smartctlProvider = new SmartctlProvider();
