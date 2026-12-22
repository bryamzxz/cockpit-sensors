/**
 * Module-level history store shared by every sensor category.
 *
 * Keeping the buffers outside React components means history keeps
 * accumulating for all categories regardless of which tab is mounted,
 * and gives the app a single push site per data refresh instead of one
 * per rendered table.
 */

import { pushSample, type Sample } from './history';
import type { SensorChipGroup } from '../types/sensors';

const buffers = new Map<string, Sample[]>();

/** A sensor that stops answering keeps its history this long in case it returns. */
const FORGET_AFTER_MS = 5 * 60 * 1000;

/** Builds the buffer key for a reading; must match the table row keys. */
export const historyKeyFor = (groupId: string, readingLabel: string): string =>
    `${groupId}:${readingLabel}`;

/**
 * Records the current reading of every group into the history buffers
 * and prunes the buffers of readings that disappeared a while ago.
 *
 * @param groups - All sensor groups from the latest refresh
 * @param minIntervalMs - Update the last sample instead of adding one if it
 *   is newer than this window; collapses the bursts caused by several
 *   providers reporting within the same refresh cycle
 * @returns true when any buffer changed
 */
export const recordSamples = (groups: SensorChipGroup[], minIntervalMs = 0): boolean => {
    const now = Date.now();
    const activeKeys = new Set<string>();
    let changed = false;

    for (const group of groups) {
        for (const reading of group.readings) {
            const key = historyKeyFor(group.id, reading.label);
            activeKeys.add(key);

            if (!Number.isFinite(reading.input)) {
                continue;
            }

            let buffer = buffers.get(key);
            if (!buffer) {
                buffer = [];
                buffers.set(key, buffer);
            }

            const last = buffer[buffer.length - 1];
            if (last && minIntervalMs > 0 && now - last.t < minIntervalMs) {
                // Each provider reports at its own moment within the cycle:
                // the sample keeps the value shown on screen, not a stale one.
                if (last.v !== reading.input) {
                    last.v = reading.input;
                    changed = true;
                }
                continue;
            }

            pushSample(buffer, reading.input, undefined, now);
            changed = true;
        }
    }

    for (const [key, buffer] of Array.from(buffers)) {
        const last = buffer[buffer.length - 1];
        if (!activeKeys.has(key) && (!last || now - last.t >= FORGET_AFTER_MS)) {
            buffers.delete(key);
            changed = true;
        }
    }

    return changed;
};

export const getHistory = (key: string): Sample[] => buffers.get(key) ?? [];

export const hasAnyHistory = (): boolean => {
    for (const buffer of buffers.values()) {
        if (buffer.length > 0) {
            return true;
        }
    }
    return false;
};

export const clearHistory = (): void => {
    buffers.clear();
};
