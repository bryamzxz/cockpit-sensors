/** Turns the chip groups of the active category into what the page renders. */

import { historyKeyFor } from './historyStore';
import type { Reading, SensorChipGroup } from '../types/sensors';
import { chipTitle, sensorTitle } from '../utils/chips';
import { getThresholdState, type ThresholdState } from '../utils/thresholds';
import { _ } from '../utils/cockpit';

export interface SensorRowData {
    /** Identifies the sensor in the history store and in the pinned list. */
    key: string;
    /** What the chip measures: CPU, Motherboard, a drive model… */
    chip: string;
    /** Chip id and data source, for whoever needs to trace a reading. */
    origin: string;
    label: string;
    reading: Reading;
    threshold: ThresholdState;
    isPinned: boolean;
}

export interface SensorSection {
    id: string;
    title: string;
    /** Origin shared by all its rows. */
    detail?: string;
    rows: SensorRowData[];
}

/** Chip and sensor in one line, without saying "CPU · CPU 7". */
export const sensorPath = ({ chip, label }: SensorRowData): string =>
    label.startsWith(chip) ? label : `${chip} · ${label}`;

export const PINNED_SECTION = 'pinned';

const sectionOf = (group: SensorChipGroup, pinned: ReadonlySet<string>): SensorSection => {
    const title = chipTitle(group);
    const origin = Array.from(new Set([group.name, group.source]))
            .filter(part => part && part !== title)
            .join(' · ');
    return {
        id: group.id,
        title,
        detail: origin,
        rows: group.readings.map(reading => {
            const key = historyKeyFor(group.id, reading.label);
            return {
                key,
                chip: title,
                origin,
                label: sensorTitle(reading.label),
                reading,
                threshold: getThresholdState(reading),
                isPinned: pinned.has(key),
            };
        }),
    };
};

/** One section per chip; the pinned sensors move to a section of their own on top. */
export const buildSections = (groups: SensorChipGroup[], pinnedKeys: readonly string[]): SensorSection[] => {
    const pinnedSet = new Set(pinnedKeys);
    const sections = groups.map(group => sectionOf(group, pinnedSet));

    const pinnedRows = sections
            .flatMap(section => section.rows)
            .filter(row => row.isPinned)
            .sort((a, b) => pinnedKeys.indexOf(a.key) - pinnedKeys.indexOf(b.key));
    if (pinnedRows.length === 0) {
        return sections;
    }

    return [
        { id: PINNED_SECTION, title: _('Pinned'), rows: pinnedRows },
        ...sections
                .map(section => ({ ...section, rows: section.rows.filter(row => !row.isPinned) }))
                .filter(section => section.rows.length > 0),
    ];
};

export const filterSections = (sections: SensorSection[], searchTerm: string): SensorSection[] => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) {
        return sections;
    }

    const matches = (text: string | undefined) => text?.toLowerCase().includes(term) ?? false;
    return sections
            .map(section => (matches(section.title) || matches(section.detail)
                ? section
                : {
                    ...section,
                    rows: section.rows.filter(row =>
                        [row.label, row.reading.label, row.chip, row.origin].some(matches)),
                }))
            .filter(section => section.rows.length > 0);
};
