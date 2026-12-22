import React from 'react';
import {
    Button,
    Card,
    CardBody,
    CardHeader,
    CardTitle,
    EmptyState,
    EmptyStateActions,
    EmptyStateBody,
    EmptyStateFooter,
    Gallery,
    Stack,
    StackItem,
} from '@patternfly/react-core';
import { Table, Tbody, Td, Th, Thead, Tr } from '@patternfly/react-table';
import { SearchIcon } from '@patternfly/react-icons';

import { PinButton } from './PinButton';
import { SensorCard } from './SensorCard';
import { formatStats, LimitBar, SensorValue } from './SensorValue';
import { Sparkline } from './Sparkline';
import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import { calcStats } from '../lib/history';
import { getHistory } from '../lib/historyStore';
import { PINNED_SECTION, type SensorRowData, type SensorSection } from '../lib/rows';
import { _ } from '../utils/cockpit';
import { limitUsage } from '../utils/thresholds';

export type ViewMode = 'table' | 'cards';
export type Density = 'compact' | 'comfortable';

export interface SensorTableProps {
    /** Sections left after applying the search filter. */
    sections: SensorSection[];
    /** Whether the category has any reading at all, filtered or not. */
    hasReadings: boolean;
    unit: TemperatureUnit;
    viewMode: ViewMode;
    density: Density;
    /** Bumped whenever the history store records samples. */
    historyVersion?: number;
    onTogglePinned: (key: string) => void;
    onClearSearch: () => void;
}

interface SensorRowProps {
    row: SensorRowData;
    unit: TemperatureUnit;
    showChip: boolean;
    showLimit: boolean;
    onTogglePinned: (key: string) => void;
}

const SensorRow: React.FC<SensorRowProps> = ({ row, unit, showChip, showLimit, onTogglePinned }) => {
    const { reading, threshold } = row;
    const history = getHistory(row.key);

    return (
        <Tr data-threshold={threshold}>
            <Td dataLabel={_('Sensor')}>
                <span title={reading.label}>{row.label}</span>
                {showChip && <div className="sensor-detail">{row.chip}</div>}
            </Td>
            <Td dataLabel={_('Current')}>
                <SensorValue reading={reading} threshold={threshold} unit={unit} />
            </Td>
            {showLimit && (
                <Td dataLabel={_('Limit')}>
                    <LimitBar reading={reading} threshold={threshold} unit={unit} />
                </Td>
            )}
            <Td dataLabel={_('Min · avg · max')}>
                {formatStats(calcStats(history), reading.unit, unit)}
            </Td>
            <Td dataLabel={_('Trend')}>
                <Sparkline data={history} threshold={threshold} unit={reading.unit} preference={unit} />
            </Td>
            <Td isActionCell>
                <PinButton
                    sensorKey={row.key}
                    label={row.label}
                    isPinned={row.isPinned}
                    onToggle={onTogglePinned}
                />
            </Td>
        </Tr>
    );
};

export const SensorTable: React.FC<SensorTableProps> = ({
    sections,
    hasReadings,
    unit,
    viewMode,
    density,
    onTogglePinned,
    onClearSearch,
}) => {
    if (sections.length === 0) {
        return hasReadings
            ? (
                <EmptyState titleText={_('No matches found')} icon={SearchIcon} headingLevel="h2" variant="sm">
                    <EmptyStateBody>
                        {_('Try a different filter or clear the search to view all sensors.')}
                    </EmptyStateBody>
                    <EmptyStateFooter>
                        <EmptyStateActions>
                            <Button variant="link" onClick={onClearSearch}>{_('Clear filter')}</Button>
                        </EmptyStateActions>
                    </EmptyStateFooter>
                </EmptyState>
            )
            : (
                <EmptyState titleText={_('No sensors of this kind')} headingLevel="h2" variant="sm">
                    <EmptyStateBody>
                        {_('The hardware of this system does not report any reading in this category.')}
                    </EmptyStateBody>
                </EmptyState>
            );
    }

    // Decided for the whole category so the columns line up across the cards
    const showLimit = sections.some(section => section.rows.some(row => limitUsage(row.reading)));

    return (
        <Stack hasGutter>
            {sections.map(section => {
                const isPinnedSection = section.id === PINNED_SECTION;
                return (
                    <StackItem key={section.id}>
                        <Card isCompact className="sensor-section">
                            <CardHeader>
                                <CardTitle component="h2">{section.title}</CardTitle>
                                {section.detail && <span className="sensor-detail">{section.detail}</span>}
                            </CardHeader>
                            {viewMode === 'cards'
                                ? (
                                    <CardBody>
                                        <Gallery hasGutter minWidths={{ default: '13rem' }}>
                                            {section.rows.map(row => (
                                                <SensorCard
                                                    key={row.key}
                                                    row={row}
                                                    unit={unit}
                                                    showChip={isPinnedSection}
                                                    onTogglePin={onTogglePinned}
                                                />
                                            ))}
                                        </Gallery>
                                    </CardBody>
                                )
                                : (
                                    <Table
                                        className="sensor-table"
                                        aria-label={section.title}
                                        gridBreakPoint="grid-md"
                                        variant={density === 'compact' ? 'compact' : undefined}
                                    >
                                        <Thead>
                                            <Tr>
                                                <Th className="sensor-table__name">{_('Sensor')}</Th>
                                                <Th className="sensor-table__value">{_('Current')}</Th>
                                                {showLimit && <Th>{_('Limit')}</Th>}
                                                <Th className="sensor-table__stats">{_('Min · avg · max')}</Th>
                                                <Th className="sensor-table__trend">{_('Trend')}</Th>
                                                <Th className="sensor-table__pin" screenReaderText={_('Pin')} />
                                            </Tr>
                                        </Thead>
                                        <Tbody>
                                            {section.rows.map(row => (
                                                <SensorRow
                                                    key={row.key}
                                                    row={row}
                                                    unit={unit}
                                                    showChip={isPinnedSection}
                                                    showLimit={showLimit}
                                                    onTogglePinned={onTogglePinned}
                                                />
                                            ))}
                                        </Tbody>
                                    </Table>
                                )}
                        </Card>
                    </StackItem>
                );
            })}
        </Stack>
    );
};
