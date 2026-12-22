import React from 'react';
import { Icon, Progress, ProgressVariant } from '@patternfly/react-core';
import { ExclamationCircleIcon, ExclamationTriangleIcon } from '@patternfly/react-icons';

import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import type { Reading } from '../types/sensors';
import type { Stats } from '../lib/history';
import { _ } from '../utils/cockpit';
import { limitUsage, type ThresholdState } from '../utils/thresholds';
import { displayUnitFor, formatReading, formatWithUnit } from '../utils/units';

export const ThresholdIcon: React.FC<{ threshold: ThresholdState }> = ({ threshold }) => {
    if (threshold === 'normal') {
        return null;
    }

    return threshold === 'danger'
        ? <Icon status="danger"><ExclamationCircleIcon title={_('Threshold exceeded')} /></Icon>
        : <Icon status="warning"><ExclamationTriangleIcon title={_('Approaching threshold')} /></Icon>;
};

interface SensorValueProps {
    reading: Reading;
    threshold: ThresholdState;
    unit: TemperatureUnit;
}

export const SensorValue: React.FC<SensorValueProps> = ({ reading, threshold, unit }) => (
    <span className="sensor-value" data-threshold={threshold}>
        <span className="sensor-value__number">{formatReading(reading.input, reading.unit, unit)}</span>
        {' '}
        <span className="sensor-value__unit">{displayUnitFor(reading.unit, unit)}</span>
        <ThresholdIcon threshold={threshold} />
    </span>
);

const PROGRESS_VARIANT: Record<ThresholdState, ProgressVariant | undefined> = {
    normal: undefined,
    warning: ProgressVariant.warning,
    danger: ProgressVariant.danger,
};

/** Bar with the share of the limit in use; renders nothing without a limit. */
export const LimitBar: React.FC<SensorValueProps> = ({ reading, threshold, unit }) => {
    const usage = limitUsage(reading);
    if (!usage) {
        return null;
    }

    return (
        <Progress
            className="sensor-limit"
            size="sm"
            measureLocation="outside"
            hideStatusIcon
            value={usage.percent}
            label={formatWithUnit(usage.limit, reading.unit, unit)}
            variant={PROGRESS_VARIANT[threshold]}
            aria-label={_('Share of the limit in use')}
        />
    );
};

/** Session minimum, average and maximum as "38 · 41 · 55". */
export const formatStats = (stats: Stats, unit: string | undefined, preference: TemperatureUnit): string => {
    if (stats.n === 0) {
        return '—';
    }

    return [stats.min, stats.avg, stats.max]
            .map(value => formatReading(value, unit, preference))
            .join(' · ');
};
