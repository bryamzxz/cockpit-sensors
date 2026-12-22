import type { Reading } from '../types/sensors';
import { CELSIUS_UNIT } from './units';

export type ThresholdState = 'normal' | 'warning' | 'danger';

export const SEVERITY_RANK: Record<ThresholdState, number> = { normal: 0, warning: 1, danger: 2 };

const WARNING_MARGIN_CELSIUS = 5;

/**
 * For power and frequencies the maximum is what the part can do, not a limit
 * to stay below. A critical value is a limit whatever the unit.
 */
const UNITS_WITH_LIMITS = new Set<string | undefined>([CELSIUS_UNIT, 'RPM', 'V', 'A']);

export const getThresholdState = (reading: Reading): ThresholdState => {
    const { input, min, max, critical, unit } = reading;

    if (!Number.isFinite(input)) {
        return 'normal';
    }

    if (critical !== undefined && input >= critical) {
        return 'danger';
    }

    if (!UNITS_WITH_LIMITS.has(unit)) {
        return 'normal';
    }

    if (max !== undefined && input >= max) {
        // Past the high mark but still short of the critical one
        return critical !== undefined ? 'warning' : 'danger';
    }

    if (unit === CELSIUS_UNIT) {
        const limit = Math.min(max ?? Infinity, critical ?? Infinity);
        return input >= limit - WARNING_MARGIN_CELSIUS ? 'warning' : 'normal';
    }

    // A rail below its range or a fan slower than its minimum
    return min !== undefined && input < min ? 'danger' : 'normal';
};

/** Share of the limit already used, as a percentage, or undefined without a limit. */
export const limitUsage = ({ input, max, critical }: Reading): { percent: number; limit: number } | undefined => {
    const limit = max ?? critical;
    if (!Number.isFinite(input) || limit === undefined || limit <= 0) {
        return undefined;
    }

    return { percent: Math.max(0, Math.min(100, (input / limit) * 100)), limit };
};
