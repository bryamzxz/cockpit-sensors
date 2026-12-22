import type { TemperatureUnit } from '../hooks/useSensorPreferences';
import { getHistory } from '../lib/historyStore';
import { sensorPath, type SensorSection } from '../lib/rows';
import { buildHistoryCsv } from './csv';
import { saveTextFile } from './download';
import { convertForDisplay, displayUnitFor } from './units';

export interface CsvExport {
    text: string;
    filename: string;
}

/** Session history of the given sections, in the unit shown on screen. */
export const historyCsv = (sections: SensorSection[], preference: TemperatureUnit): CsvExport => {
    const series = sections.flatMap(section => section.rows).map(row => {
        const { unit } = row.reading;
        const displayUnit = displayUnitFor(unit, preference);
        const name = sensorPath(row);
        return {
            key: row.key,
            label: displayUnit ? `${name} (${displayUnit})` : name,
            samples: getHistory(row.key).map(sample => ({
                t: sample.t,
                v: convertForDisplay(sample.v, unit, preference),
            })),
        };
    });

    const timestamp = new Date().toISOString()
            .replace(/[:.]/g, '-');
    return { text: buildHistoryCsv(series), filename: `cockpit-sensors-${timestamp}.csv` };
};

export const downloadCsv = ({ text, filename }: CsvExport): void =>
    saveTextFile(filename, text, 'text/csv;charset=utf-8');
