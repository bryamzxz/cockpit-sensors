import React from 'react';
import './Sparkline.scss';

import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import type { Sample } from '../lib/history';
import type { ThresholdState } from '../utils/thresholds';
import { _, format } from '../utils/cockpit';
import { formatWithUnit } from '../utils/units';

export interface SparklineProps {
    data: Sample[];
    width?: number;
    height?: number;
    threshold?: ThresholdState;
    unit?: string;
    preference?: TemperatureUnit;
}

const DEFAULT_WIDTH = 140;
const DEFAULT_HEIGHT = 28;
const INSET = 2;

/**
 * Smallest vertical span per unit: jitter of a stable sensor must read as a
 * flat line, not as full-amplitude waves.
 */
const MIN_SPAN: Record<string, number> = { V: 0.1, RPM: 200, MHz: 400 };
const DEFAULT_MIN_SPAN = 4;

export const Sparkline: React.FC<SparklineProps> = ({
    data,
    width = DEFAULT_WIDTH,
    height = DEFAULT_HEIGHT,
    threshold = 'normal',
    unit,
    preference = 'C',
}) => {
    const [hoverIndex, setHoverIndex] = React.useState<number | null>(null);

    if (data.length < 2) {
        return <svg className="sensor-sparkline" width={width} height={height} aria-hidden="true" />;
    }

    const values = data.map(sample => sample.v);
    const low = Math.min(...values);
    const high = Math.max(...values);
    const span = Math.max(high - low, (unit && MIN_SPAN[unit]) || DEFAULT_MIN_SPAN);
    const bottom = (low + high - span) / 2;

    const xOf = (index: number) => INSET + (index / (data.length - 1)) * (width - INSET * 2);
    const yOf = (value: number) => height - INSET - ((value - bottom) / span) * (height - INSET * 2);

    const points = values.map((value, index) => `${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`);
    const area = `M${xOf(0).toFixed(1)},${height} L${points.join(' L')} L${xOf(data.length - 1).toFixed(1)},${height} Z`;

    const handlePointerMove: React.PointerEventHandler<SVGSVGElement> = event => {
        const { left } = event.currentTarget.getBoundingClientRect();
        const ratio = (event.clientX - left - INSET) / (width - INSET * 2);
        setHoverIndex(Math.round(Math.max(0, Math.min(1, ratio)) * (data.length - 1)));
    };

    // The buffer may have been pruned since the pointer moved
    const hovered = hoverIndex === null ? undefined : data[hoverIndex];

    return (
        <svg
            role="img"
            className="sensor-sparkline"
            data-threshold={threshold}
            width={width}
            height={height}
            aria-label={format(_('Trend with $0 samples'), data.length)}
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIndex(null)}
        >
            <path className="sensor-sparkline__area" d={area} />
            <polyline className="sensor-sparkline__line" points={points.join(' ')} />
            {hovered && hoverIndex !== null && (
                <>
                    <circle className="sensor-sparkline__dot" cx={xOf(hoverIndex)} cy={yOf(hovered.v)} r={3} />
                    <text
                        className="sensor-sparkline__tooltip"
                        x={Math.min(Math.max(xOf(hoverIndex), 28), width - 28)}
                        y={yOf(hovered.v) < 16 ? height - 2 : 10}
                        textAnchor="middle"
                    >
                        {formatWithUnit(hovered.v, unit, preference)}
                    </text>
                </>
            )}
        </svg>
    );
};
