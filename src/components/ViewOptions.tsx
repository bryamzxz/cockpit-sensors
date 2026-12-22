import React from 'react';
import {
    Divider,
    Dropdown,
    DropdownGroup,
    DropdownItem,
    DropdownList,
    MenuToggle,
    type MenuToggleElement,
} from '@patternfly/react-core';

import type { Density } from './SensorTable';
import { SENSOR_REFRESH_OPTIONS, type TemperatureUnit } from '../hooks/useSensorPreferences';
import { _, format } from '../utils/cockpit';

export interface ViewOptionsProps {
    unit: TemperatureUnit;
    onUnitChange: (unit: TemperatureUnit) => void;
    refreshMs: number;
    onRefreshChange: (value: number) => void;
    density: Density;
    onDensityChange: (density: Density) => void;
    canExport: boolean;
    onExport: () => void;
}

/** Settings that are chosen once and then left alone, kept out of the toolbar. */
export const ViewOptions: React.FC<ViewOptionsProps> = ({
    unit,
    onUnitChange,
    refreshMs,
    onRefreshChange,
    density,
    onDensityChange,
    canExport,
    onExport,
}) => {
    const [isOpen, setIsOpen] = React.useState(false);

    return (
        <Dropdown
            isOpen={isOpen}
            onOpenChange={setIsOpen}
            popperProps={{ position: 'end' }}
            toggle={(toggleRef: React.Ref<MenuToggleElement>) => (
                <MenuToggle ref={toggleRef} isExpanded={isOpen} onClick={() => setIsOpen(open => !open)}>
                    {_('Options')}
                </MenuToggle>
            )}
        >
            <DropdownGroup label={_('Refresh')}>
                <DropdownList>
                    {SENSOR_REFRESH_OPTIONS.map(option => (
                        <DropdownItem
                            key={option}
                            isSelected={refreshMs === option}
                            onClick={() => onRefreshChange(option)}
                        >
                            {format(_('Every $0 seconds'), option / 1000)}
                        </DropdownItem>
                    ))}
                </DropdownList>
            </DropdownGroup>
            <Divider />
            <DropdownGroup label={_('Temperature unit')}>
                <DropdownList>
                    <DropdownItem isSelected={unit === 'C'} onClick={() => onUnitChange('C')}>
                        {_('Celsius')}
                    </DropdownItem>
                    <DropdownItem isSelected={unit === 'F'} onClick={() => onUnitChange('F')}>
                        {_('Fahrenheit')}
                    </DropdownItem>
                </DropdownList>
            </DropdownGroup>
            <Divider />
            <DropdownGroup label={_('Table density')}>
                <DropdownList>
                    <DropdownItem isSelected={density === 'compact'} onClick={() => onDensityChange('compact')}>
                        {_('Compact')}
                    </DropdownItem>
                    <DropdownItem
                        isSelected={density === 'comfortable'}
                        onClick={() => onDensityChange('comfortable')}
                    >
                        {_('Comfortable')}
                    </DropdownItem>
                </DropdownList>
            </DropdownGroup>
            <Divider />
            <DropdownList>
                <DropdownItem
                    isDisabled={!canExport}
                    description={_('Session history of this category')}
                    onClick={() => {
                        setIsOpen(false);
                        onExport();
                    }}
                >
                    {_('Export CSV')}
                </DropdownItem>
            </DropdownList>
        </Dropdown>
    );
};
