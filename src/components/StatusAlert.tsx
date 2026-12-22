import React from 'react';
import { Alert, AlertActionLink, ClipboardCopy } from '@patternfly/react-core';

import type { SensorsStatus } from '../hooks/useSensors';
import { _ } from '../utils/cockpit';

interface StatusAlertProps {
    status: SensorsStatus;
    lastError?: string;
    onRetry: () => void;
}

/** Explains why some or all readings are missing; renders nothing when all is well. */
export const StatusAlert: React.FC<StatusAlertProps> = ({ status, lastError, onRetry }) => {
    switch (status) {
        case 'needs-privileges':
            return (
                <Alert isInline variant="info" title={_('Some sensors need administrative access')}>
                    {_('Turn on administrative access in Cockpit to read them too.')}
                </Alert>
            );
        case 'no-sources':
            return (
                <Alert
                    isInline
                    variant="info"
                    title={_('No sensor backends are available on this system')}
                    actionLinks={<AlertActionLink onClick={onRetry}>{_('Run detection again')}</AlertActionLink>}
                >
                    <p>
                        {_('Install the recommended packages below and rerun the detection to expose hardware monitoring sensors.')}
                    </p>
                    <p>{_('On Fedora, RHEL or CentOS:')}</p>
                    <ClipboardCopy isCode isReadOnly hoverTip={_('Copy command')} clickTip={_('Copied')}>
                        sudo dnf install lm_sensors nvme-cli smartmontools &amp;&amp; sudo sensors-detect --auto
                    </ClipboardCopy>
                    <p>{_('On Debian or Ubuntu:')}</p>
                    <ClipboardCopy isCode isReadOnly hoverTip={_('Copy command')} clickTip={_('Copied')}>
                        sudo apt install lm-sensors nvme-cli smartmontools &amp;&amp; sudo sensors-detect --auto
                    </ClipboardCopy>
                </Alert>
            );
        case 'no-data':
            return (
                <Alert isInline variant="info" title={_('No live sensor readings were reported')}>
                    <p>
                        {_('This environment may not expose physical sensors. Virtual machines commonly omit hardware monitoring interfaces.')}
                    </p>
                </Alert>
            );
        case 'error':
            return (
                <Alert
                    isInline
                    variant="danger"
                    title={_('Unable to collect sensor data')}
                    actionLinks={<AlertActionLink onClick={onRetry}>{_('Try again')}</AlertActionLink>}
                >
                    <p>{_('An unexpected error prevented the Sensors page from retrieving live metrics.')}</p>
                    {lastError && <p>{lastError}</p>}
                </Alert>
            );
        default:
            return null;
    }
};
