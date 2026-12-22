import React from 'react';
import { Button } from '@patternfly/react-core';
import { OutlinedStarIcon, StarIcon } from '@patternfly/react-icons';

import { _, format } from '../utils/cockpit';

interface PinButtonProps {
    sensorKey: string;
    label: string;
    isPinned: boolean;
    onToggle: (key: string) => void;
}

export const PinButton: React.FC<PinButtonProps> = ({ sensorKey, label, isPinned, onToggle }) => (
    <Button
        variant="plain"
        size="sm"
        className="sensor-pin"
        icon={isPinned ? <StarIcon /> : <OutlinedStarIcon />}
        aria-label={format(isPinned ? _('Unpin $0') : _('Pin $0'), label)}
        aria-pressed={isPinned}
        onClick={() => onToggle(sensorKey)}
    />
);
