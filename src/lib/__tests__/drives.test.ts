import { describe, expect, it } from 'vitest';

import { driveNameFromPath, parseDrives } from '../drives';

describe('parseDrives', () => {
    it('indexes a drive by its hwmon and its lm-sensors chip ids', () => {
        const drives = parseDrives('hwmon1|nvme|0000:01:00.0|nvme0|PNY CS3030 250GB SSD                    \n');
        const drive = { device: 'nvme0', model: 'PNY CS3030 250GB SSD' };

        expect(drives.get('hwmon1')).toEqual(drive);
        expect(drives.get('nvme-pci-0100')).toEqual(drive);
    });

    it('includes the PCI domain and function, and SCSI addresses', () => {
        const drives = parseDrives([
            'hwmon2|nvme|0001:02:03.1|nvme1|X',
            'hwmon3|drivetemp|2:0:1:0|sda|Y',
        ].join('\n'));

        expect(drives.get('nvme-pci-10219')?.device).toBe('nvme1');
        expect(drives.get('drivetemp-scsi-2-10')?.device).toBe('sda');
    });

    it('skips incomplete lines', () => {
        expect(parseDrives('\nhwmon1|nvme|||\n').size).toBe(0);
    });
});

describe('driveNameFromPath', () => {
    it('names the drive, not the namespace', () => {
        expect(driveNameFromPath('/dev/nvme0n1')).toBe('nvme0');
        expect(driveNameFromPath('/dev/nvme0')).toBe('nvme0');
        expect(driveNameFromPath('/dev/sda')).toBe('sda');
    });
});
