import { _, format } from './cockpit';
import type { SensorChipGroup } from '../types/sensors';

/**
 * What each chip driver measures, in the order the dashboard shows them.
 * Drivers not listed here keep their own name and go last.
 */
const CHIP_KINDS: ReadonlyArray<{ match: RegExp; title?: string }> = [
    { match: /^(coretemp|k10temp|zenpower|cpu_?thermal|cpufreq|\w+-rapl)/, title: _('CPU') },
    { match: /^(i915|xe|amdgpu|radeon|nouveau)\b/, title: _('Graphics') },
    // Super I/O and vendor board controllers
    { match: /^(nct|it8|w83|f71|sch|asus|gigabyte|dell|thinkpad|hp|pch)/, title: _('Motherboard') },
    { match: /^(jc42|spd5118)/, title: _('Memory') },
    // Drives are titled by their model
    { match: /^\/dev\// },
    { match: /^(nvme|drivetemp)/, title: _('Drive') },
    { match: /^(mt7|iwlwifi|ath|rtw)/, title: _('Wi-Fi') },
    { match: /^acpitz/, title: _('ACPI thermal zone') },
];

const kindIndex = (name: string): number => {
    const index = CHIP_KINDS.findIndex(kind => kind.match.test(name));
    return index === -1 ? CHIP_KINDS.length : index;
};

/** Human title of a chip: what it measures, or its own label when unknown. */
export const chipTitle = (group: Pick<SensorChipGroup, 'name' | 'label'>): string =>
    CHIP_KINDS[kindIndex(group.name)]?.title ?? group.label;

/** What the usual labels mean; any other label is shown as the driver names it. */
const SENSOR_TITLES: Record<string, string> = {
    'CPU Package': _('CPU package'),
    // The only temperature NVMe drives are required to report
    Composite: _('Temperature'),
    Temperature: _('Temperature'),
    // RAPL domains; on client processors "uncore" is the graphics plane
    core: _('CPU cores'),
    uncore: _('Integrated graphics'),
    dram: _('Memory'),
    psys: _('Whole platform'),
};

export const sensorTitle = (label: string): string => {
    const core = /^(?:CPU )?Core (\d+)$/.exec(label);
    if (core) {
        return format(_('Core $0'), core[1]);
    }

    return /^(package-|Package id )\d+$/.test(label) ? _('CPU package') : SENSOR_TITLES[label] ?? label;
};

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

export const compareChips = (a: SensorChipGroup, b: SensorChipGroup): number =>
    kindIndex(a.name) - kindIndex(b.name) || collator.compare(a.name, b.name);
