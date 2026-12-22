import React from 'react';
import { Card, CardBody, CardHeader, CardTitle } from '@patternfly/react-core';

import { PinButton } from './PinButton';
import { formatStats, LimitBar, SensorValue } from './SensorValue';
import { Sparkline } from './Sparkline';
import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import { calcStats } from '../lib/history';
import { getHistory } from '../lib/historyStore';
import type { SensorRowData } from '../lib/rows';
import { _ } from '../utils/cockpit';

export interface SensorCardProps {
    row: SensorRowData;
    unit: TemperatureUnit;
    showChip: boolean;
    onTogglePin: (key: string) => void;
}

export const SensorCard: React.FC<SensorCardProps> = ({ row, unit, showChip, onTogglePin }) => {
    const { reading, threshold } = row;
    const history = getHistory(row.key);

    return (
        <Card isCompact data-testid="sensor-card">
            <CardHeader
                actions={{
                    actions: (
                        <PinButton
                            sensorKey={row.key}
                            label={row.label}
                            isPinned={row.isPinned}
                            onToggle={onTogglePin}
                        />
                    ),
                    hasNoOffset: true,
                }}
            >
                <CardTitle component="h3">
                    <span title={reading.label}>{row.label}</span>
                    {showChip && <div className="sensor-detail">{row.chip}</div>}
                </CardTitle>
            </CardHeader>
            <CardBody className="sensor-card__body">
                <SensorValue reading={reading} threshold={threshold} unit={unit} />
                <LimitBar reading={reading} threshold={threshold} unit={unit} />
                <Sparkline data={history} threshold={threshold} unit={reading.unit} preference={unit} />
                <div className="sensor-detail" title={_('Min · avg · max')}>
                    {formatStats(calcStats(history), reading.unit, unit)}
                </div>
            </CardBody>
        </Card>
    );
};
