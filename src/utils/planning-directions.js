// Server-side only. Keep the dated entry records out of the client bundle.
import { DIRECTIONS } from '../data/directions.js';
import { getVisaCatalogueEntry } from '../data/entry-requirements.js';

export function planningDirections(today) {
  return DIRECTIONS.map(d => {
    const entry = getVisaCatalogueEntry(d, today);
    return { ...d, visa: entry.mode, entryLabel: entry.label };
  });
}
