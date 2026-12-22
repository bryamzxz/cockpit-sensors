/**
 * Links the drives the kernel exposes through hwmon (nvme and drivetemp) with
 * their block devices, so each drive is shown once and under its model name
 * instead of once per tool (lm-sensors, nvme-cli and smartctl).
 */

import type { Cockpit } from '../types/cockpit';

export interface Drive {
    /** Kernel name of the device: nvme0, sda… */
    device: string;
    model?: string;
}

/** Drives indexed by every chip id a provider may use for them. */
export type DriveMap = ReadonlyMap<string, Drive>;

// One line per drive: hwmon1|nvme|0000:01:00.0|nvme0|MODEL
const LIST_DRIVES = `
for h in /sys/class/hwmon/hwmon*; do
    name= model= address= device=
    read -r name < "$h/name"
    d=$(readlink -f "$h/device")
    case "$name" in
        nvme) read -r address < "$d/address"; device=\${d##*/} ;;
        drivetemp) address=\${d##*/}; device=$(ls "$d/block") ;;
        *) continue ;;
    esac
    read -r model < "$d/model"
    printf '%s|%s|%s|%s|%s\\n' "\${h##*/}" "$name" "$address" "$device" "$model"
done 2>/dev/null
exit 0
`;

/** Chip id lm-sensors gives to the device at that PCI or SCSI address. */
const lmSensorsChipId = (name: string, address: string): string | undefined => {
    const pci = /^([\da-f]+):([\da-f]+):([\da-f]+)\.([\da-f])$/i.exec(address);
    if (pci) {
        const [domain, bus, slot, fn] = pci.slice(1).map(part => Number.parseInt(part, 16));
        const id = domain * 0x10000 + bus * 0x100 + slot * 8 + fn;
        return `${name}-pci-${id.toString(16).padStart(4, '0')}`;
    }

    const scsi = /^(\d+):(\d+):(\d+):([\da-f]+)$/i.exec(address);
    if (scsi) {
        const [host, channel, target] = scsi.slice(1, 4).map(Number);
        const id = channel * 0x100 + target * 0x10 + Number.parseInt(scsi[4], 16);
        return `${name}-scsi-${host}-${id.toString(16)}`;
    }

    return undefined;
};

export const parseDrives = (output: string): DriveMap => {
    const drives = new Map<string, Drive>();

    for (const line of output.split('\n')) {
        const [hwmon, name, address, device, model] = line.split('|');
        if (!hwmon || !device) {
            continue;
        }

        const drive: Drive = { device: device.trim(), model: model?.trim() || undefined };
        drives.set(hwmon, drive);
        const chipId = lmSensorsChipId(name, address);
        if (chipId) {
            drives.set(chipId, drive);
        }
    }

    return drives;
};

export const listDrives = async (cockpitInstance: Cockpit): Promise<DriveMap> => {
    try {
        return parseDrives(await cockpitInstance.spawn(['/bin/sh', '-c', LIST_DRIVES], { err: 'ignore' }));
    } catch {
        return new Map();
    }
};

/** Kernel name of a drive from its path: /dev/nvme0n1 and /dev/nvme0 are the same drive. */
export const driveNameFromPath = (path: string): string =>
    path.replace(/^\/dev\//, '').replace(/^(nvme\d+)n\d+$/, '$1');
