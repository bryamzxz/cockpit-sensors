/*
 * This file is part of Cockpit.
 *
 * Copyright (C) 2017 Red Hat, Inc.
 *
 * Cockpit is free software; you can redistribute it and/or modify it
 * under the terms of the GNU Lesser General Public License as published by
 * the Free Software Foundation; either version 2.1 of the License, or
 * (at your option) any later version.
 *
 * Cockpit is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public License
 * along with Cockpit; If not, see <http://www.gnu.org/licenses/>.
 */

import React from 'react';
import {
    Button,
    EmptyState,
    Flex,
    FlexItem,
    Label,
    Nav,
    NavItem,
    NavList,
    Page,
    PageSection,
    SearchInput,
    Spinner,
    Stack,
    StackItem,
    ToggleGroup,
    ToggleGroupItem,
    Toolbar,
    ToolbarContent,
    ToolbarGroup,
    ToolbarItem,
} from '@patternfly/react-core';
import { PauseIcon, PlayIcon } from '@patternfly/react-icons';

import { CsvModalViewer } from '../components/CsvModalViewer';
import { LastUpdated } from '../components/LastUpdated';
import { SensorSummary, type Highlight } from '../components/SensorSummary';
import { SensorTable, type Density, type ViewMode } from '../components/SensorTable';
import { ThresholdIcon } from '../components/SensorValue';
import { StatusAlert } from '../components/StatusAlert';
import { ViewOptions } from '../components/ViewOptions';
import { useSensors } from '../hooks/useSensors';
import { useSensorPreferences } from '../hooks/useSensorPreferences';
import { getHistory, recordSamples } from '../lib/historyStore';
import { buildSections, filterSections, type SensorRowData } from '../lib/rows';
import type { SensorCategory } from '../types/sensors';
import { groupsForCategory } from '../utils/grouping';
import { downloadCsv, historyCsv, type CsvExport } from '../utils/exportCsv';
import { SEVERITY_RANK, type ThresholdState } from '../utils/thresholds';
import { _ } from '../utils/cockpit';

import '../app.scss';

interface CategoryDefinition {
    category: SensorCategory;
    title: string;
    /** Title of its highlight card; categories without one have no headline value. */
    highlight?: string;
    /** Always listed, even on hosts without a single reading of this kind. */
    isPermanent?: boolean;
}

const CATEGORIES: readonly CategoryDefinition[] = [
    { category: 'temperature', title: _('Temperatures'), highlight: _('Hottest sensor'), isPermanent: true },
    { category: 'fan', title: _('Fans'), highlight: _('Fastest fan'), isPermanent: true },
    { category: 'voltage', title: _('Voltages'), isPermanent: true },
    { category: 'power', title: _('Power'), highlight: _('Highest power draw'), isPermanent: true },
    { category: 'frequency', title: _('Frequencies'), highlight: _('Highest frequency') },
    { category: 'unknown', title: _('Other') },
];

const worstOf = (rows: SensorRowData[]): ThresholdState =>
    rows.reduce<ThresholdState>(
        (worst, row) => (SEVERITY_RANK[row.threshold] > SEVERITY_RANK[worst] ? row.threshold : worst),
        'normal',
    );

const highestOf = (rows: SensorRowData[]): SensorRowData | undefined =>
    rows.reduce<SensorRowData | undefined>(
        (highest, row) => (!highest || row.reading.input > highest.reading.input ? row : highest),
        undefined,
    );

const STATUS_LABELS: Record<ThresholdState, { text: string; status: 'success' | 'warning' | 'danger' }> = {
    normal: { text: _('All within range'), status: 'success' },
    warning: { text: _('Approaching threshold'), status: 'warning' },
    danger: { text: _('Threshold exceeded'), status: 'danger' },
};

export const Application: React.FC = () => {
    const [activeCategory, setActiveCategory] = React.useState<SensorCategory>('temperature');
    const [viewMode, setViewMode] = React.useState<ViewMode>('table');
    const [density, setDensity] = React.useState<Density>('compact');
    const [isPaused, setIsPaused] = React.useState<boolean>(false);
    const [searchTerm, setSearchTerm] = React.useState<string>('');
    const [lastUpdate, setLastUpdate] = React.useState<number | null>(null);
    const [historyVersion, setHistoryVersion] = React.useState(0);
    const [csvExport, setCsvExport] = React.useState<CsvExport | null>(null);
    const autoPausedRef = React.useRef(false);

    const { unit, setUnit, refreshMs, setRefreshMs, pinned, togglePinned } = useSensorPreferences();
    const { data, isLoading, status, lastError, retry } = useSensors(refreshMs, isPaused);

    React.useEffect(() => {
        if (data.groups.length > 0) {
            setLastUpdate(Date.now());
        }
    }, [data]);

    React.useEffect(() => {
        if (isPaused || data.groups.length === 0) {
            return;
        }

        // Collapse the bursts caused by several providers reporting within
        // the same refresh cycle into a single history sample per sensor.
        if (recordSamples(data.groups, refreshMs * 0.8)) {
            setHistoryVersion(version => version + 1);
        }
    }, [data, isPaused, refreshMs]);

    React.useEffect(() => {
        const handler = () => {
            if (document.hidden) {
                setIsPaused(prev => {
                    if (!prev) {
                        autoPausedRef.current = true;
                    }
                    return true;
                });
            } else if (autoPausedRef.current) {
                autoPausedRef.current = false;
                setIsPaused(false);
            }
        };
        document.addEventListener('visibilitychange', handler);
        return () => document.removeEventListener('visibilitychange', handler);
    }, []);

    const togglePause = React.useCallback(() => {
        autoPausedRef.current = false;
        setIsPaused(prev => !prev);
    }, []);

    React.useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            const target = event.target as HTMLElement | null;
            if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
                return;
            }
            if (event.metaKey || event.ctrlKey || event.altKey) {
                return;
            }

            switch (event.key.toLowerCase()) {
                case '/':
                    event.preventDefault();
                    document.querySelector<HTMLInputElement>('.sensor-search input')?.focus();
                    break;
                case 'p':
                    togglePause();
                    break;
                case 'u':
                    setUnit(unit === 'C' ? 'F' : 'C');
                    break;
                case 'v':
                    setViewMode(mode => (mode === 'table' ? 'cards' : 'table'));
                    break;
                default:
            }
        };

        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [setUnit, togglePause, unit]);

    const categories = React.useMemo(
        () => CATEGORIES
                .map(definition => {
                    const sections = buildSections(groupsForCategory(data.groups, definition.category), pinned);
                    const rows = sections.flatMap(section => section.rows);
                    return { ...definition, sections, rows, worst: worstOf(rows) };
                })
                .filter(({ isPermanent, rows }) => isPermanent || rows.length > 0),
        [data.groups, pinned],
    );
    const active = categories.find(({ category }) => category === activeCategory) ?? categories[0];

    const highlights = React.useMemo<Highlight[]>(
        () => categories.flatMap(({ highlight, rows }) => {
            const row = highestOf(rows);
            return highlight && row ? [{ title: highlight, row }] : [];
        }),
        [categories],
    );

    const visibleSections = React.useMemo(
        () => filterSections(active.sections, searchTerm),
        [active.sections, searchTerm],
    );

    const hasData = data.groups.length > 0;
    const overall = STATUS_LABELS[worstOf(categories.flatMap(({ rows }) => rows))];

    const handleExport = () => {
        const csv = historyCsv(active.sections, unit);
        downloadCsv(csv);
        setCsvExport(csv);
    };

    return (
        <Page className="pf-m-no-sidebar">
            <PageSection hasBodyWrapper={false} className="sensor-header">
                <h1 className="pf-v6-screen-reader">{_('Sensors')}</h1>
                <Flex>
                    <Nav
                        variant="horizontal-subnav"
                        aria-label={_('Sensor category list')}
                        onSelect={(_event, { itemId }) => setActiveCategory(itemId as SensorCategory)}
                    >
                        <NavList>
                            {categories.map(({ category, title, rows, worst }) => (
                                <NavItem
                                    key={category}
                                    itemId={category}
                                    preventDefault
                                    isActive={category === active.category}
                                >
                                    <Button variant="link" component="a" href="#">
                                        {title}
                                        {hasData && <span className="sensor-header__count">{rows.length}</span>}
                                        <ThresholdIcon threshold={worst} />
                                    </Button>
                                </NavItem>
                            ))}
                        </NavList>
                    </Nav>
                    {hasData && (
                        <FlexItem align={{ default: 'alignRight' }}>
                            <Flex spaceItems={{ default: 'spaceItemsSm' }} alignItems={{ default: 'alignItemsCenter' }}>
                                <LastUpdated timestamp={lastUpdate} />
                                <span role="status">
                                    {isPaused && <Label color="grey">{_('Paused')}</Label>}
                                    {/* With readings missing there is no telling whether all is well */}
                                    {!isPaused && status !== 'error' &&
                                        <Label status={overall.status}>{overall.text}</Label>}
                                </span>
                            </Flex>
                        </FlexItem>
                    )}
                </Flex>
            </PageSection>

            <PageSection hasBodyWrapper={false}>
                <Stack hasGutter>
                    {status !== 'ready' && status !== 'loading' && (
                        <StackItem>
                            <StatusAlert status={status} lastError={lastError} onRetry={retry} />
                        </StackItem>
                    )}

                    {isLoading && (
                        <StackItem isFilled>
                            <EmptyState titleText={_('Loading sensor data...')} headingLevel="h2" icon={Spinner} />
                        </StackItem>
                    )}

                    {hasData && (
                        <>
                            <StackItem>
                                <SensorSummary highlights={highlights} unit={unit} historyVersion={historyVersion} />
                            </StackItem>
                            <StackItem>
                                <Toolbar hasNoPadding>
                                    <ToolbarContent>
                                        <ToolbarItem>
                                            <SearchInput
                                                className="sensor-search"
                                                placeholder={_('Filter by chip or sensor')}
                                                aria-label={_('Filter sensors')}
                                                value={searchTerm}
                                                onChange={(_event, value) => setSearchTerm(value)}
                                                onClear={() => setSearchTerm('')}
                                            />
                                        </ToolbarItem>
                                        <ToolbarItem>
                                            <ToggleGroup aria-label={_('Select view mode')}>
                                                <ToggleGroupItem
                                                    buttonId="sensor-view-table"
                                                    text={_('Table')}
                                                    isSelected={viewMode === 'table'}
                                                    onChange={() => setViewMode('table')}
                                                />
                                                <ToggleGroupItem
                                                    buttonId="sensor-view-cards"
                                                    text={_('Cards')}
                                                    isSelected={viewMode === 'cards'}
                                                    onChange={() => setViewMode('cards')}
                                                />
                                            </ToggleGroup>
                                        </ToolbarItem>
                                        <ToolbarGroup align={{ default: 'alignEnd' }}>
                                            <ToolbarItem>
                                                <Button
                                                    variant="secondary"
                                                    icon={isPaused ? <PlayIcon /> : <PauseIcon />}
                                                    onClick={togglePause}
                                                >
                                                    {isPaused ? _('Resume') : _('Pause')}
                                                </Button>
                                            </ToolbarItem>
                                            <ToolbarItem>
                                                <ViewOptions
                                                    unit={unit}
                                                    onUnitChange={setUnit}
                                                    refreshMs={refreshMs}
                                                    onRefreshChange={setRefreshMs}
                                                    density={density}
                                                    onDensityChange={setDensity}
                                                    canExport={active.rows.some(row => getHistory(row.key).length > 0)}
                                                    onExport={handleExport}
                                                />
                                            </ToolbarItem>
                                        </ToolbarGroup>
                                    </ToolbarContent>
                                </Toolbar>
                            </StackItem>
                            {/* An empty category says nothing about the hardware if its backend failed */}
                            {(status !== 'error' || active.rows.length > 0) && (
                                <StackItem>
                                    <SensorTable
                                        sections={visibleSections}
                                        hasReadings={active.rows.length > 0}
                                        unit={unit}
                                        viewMode={viewMode}
                                        density={density}
                                        historyVersion={historyVersion}
                                        onTogglePinned={togglePinned}
                                        onClearSearch={() => setSearchTerm('')}
                                    />
                                </StackItem>
                            )}
                            <StackItem className="sensor-shortcuts">
                                <span><kbd>/</kbd> {_('Search')}</span>
                                <span><kbd>P</kbd> {_('Pause / resume')}</span>
                                <span><kbd>U</kbd> {_('Switch °C / °F')}</span>
                                <span><kbd>V</kbd> {_('Toggle table / cards')}</span>
                            </StackItem>
                        </>
                    )}
                </Stack>
            </PageSection>

            <CsvModalViewer
                isOpen={csvExport !== null}
                text={csvExport?.text ?? ''}
                filename={csvExport?.filename ?? ''}
                onClose={() => setCsvExport(null)}
                onRetryDownload={csvExport ? () => downloadCsv(csvExport) : undefined}
            />
        </Page>
    );
};
