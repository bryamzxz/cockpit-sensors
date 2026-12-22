import React from 'react';

import { _, format } from '../utils/cockpit';

const describe = (timestamp: number | null): string => {
    if (!timestamp) {
        return _('Not updated yet');
    }

    const delta = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
    if (delta < 5) return _('Updated just now');
    if (delta < 60) return format(_('Updated $0s ago'), delta);
    if (delta < 3600) return format(_('Updated $0m ago'), Math.round(delta / 60));
    return format(_('Updated $0h ago'), Math.round(delta / 3600));
};

/**
 * Isolated one-second clock: keeping the tick inside a memoized leaf
 * means the rest of the dashboard does not re-render every second.
 */
export const LastUpdated: React.FC<{ timestamp: number | null }> = React.memo(({ timestamp }) => {
    const [, setTick] = React.useState(0);

    React.useEffect(() => {
        const interval = window.setInterval(() => setTick(tick => tick + 1), 1000);
        return () => window.clearInterval(interval);
    }, []);

    return <span className="sensor-detail">{describe(timestamp)}</span>;
});
LastUpdated.displayName = 'LastUpdated';
