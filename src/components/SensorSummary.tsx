import React from 'react';
import { Card, CardBody, CardTitle, Flex, FlexItem, Gallery } from '@patternfly/react-core';

import { Sparkline } from './Sparkline';
import { SensorValue } from './SensorValue';
import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import { getHistory } from '../lib/historyStore';
import { sensorPath, type SensorRowData } from '../lib/rows';
import { _ } from '../utils/cockpit';

export interface Highlight {
    title: string;
    row: SensorRowData;
}

interface SensorSummaryProps {
    highlights: Highlight[];
    unit: TemperatureUnit;
    /** Bumped whenever the history store records samples. */
    historyVersion?: number;
}

/** The highest reading of each category, whatever category is open below. */
export const SensorSummary: React.FC<SensorSummaryProps> = ({ highlights, unit }) => {
    if (highlights.length === 0) {
        return null;
    }

    return (
        <Gallery hasGutter className="sensor-summary" aria-label={_('Sensor highlights')}>
            {highlights.map(({ title, row }) => (
                <Card key={title} isCompact data-testid="sensor-summary-card">
                    <CardTitle component="h2">{title}</CardTitle>
                    <CardBody>
                        <Flex
                            justifyContent={{ default: 'justifyContentSpaceBetween' }}
                            alignItems={{ default: 'alignItemsCenter' }}
                            flexWrap={{ default: 'nowrap' }}
                        >
                            <FlexItem>
                                <SensorValue reading={row.reading} threshold={row.threshold} unit={unit} />
                            </FlexItem>
                            <FlexItem>
                                <Sparkline
                                    data={getHistory(row.key)}
                                    threshold={row.threshold}
                                    unit={row.reading.unit}
                                    preference={unit}
                                    width={72}
                                    height={32}
                                />
                            </FlexItem>
                        </Flex>
                        <div className="sensor-detail">{sensorPath(row)}</div>
                    </CardBody>
                </Card>
            ))}
        </Gallery>
    );
};
