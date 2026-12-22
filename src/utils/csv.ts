import type { Sample } from '../lib/history';

export interface HistorySeries {
    key: string;
    label: string;
    samples: Sample[];
}

const escapeCell = (value: string): string => {
    if (/[",\n]/.test(value)) {
        return `"${value.replace(/"/g, '""')}"`;
    }

    return value;
};

/** Half the shortest time between two samples of a sensor: closer ones belong to the same refresh. */
const rowSpan = (series: HistorySeries[]): number => {
    const gaps = series.flatMap(({ samples }) => samples.slice(1).map((sample, index) => sample.t - samples[index].t));
    return gaps.length > 0 ? gaps.reduce((shortest, gap) => Math.min(shortest, gap)) / 2 : 0;
};

/** One row per refresh and one column per sensor; a sensor that was not read then leaves its cell empty. */
export const buildHistoryCsv = (series: HistorySeries[]): string => {
    const span = rowSpan(series);
    const samples = series
            .flatMap((item, column) => item.samples.map(sample => ({ ...sample, column })))
            .sort((a, b) => a.t - b.t);

    const rows: Array<{ t: number; cells: string[] }> = [];
    for (const { t, v, column } of samples) {
        let row = rows[rows.length - 1];
        if (!row || t - row.t > span || row.cells[column] !== '') {
            row = { t, cells: series.map(() => '') };
            rows.push(row);
        }
        row.cells[column] = escapeCell(String(v));
    }

    return [
        ['timestamp', ...series.map(item => escapeCell(item.label))],
        ...rows.map(({ t, cells }) => [new Date(t).toISOString(), ...cells]),
    ].map(cells => cells.join(',')).join('\n');
};
