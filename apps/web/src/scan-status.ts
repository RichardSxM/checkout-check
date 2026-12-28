import type { Tone } from './components/StatusLabel.tsx';
import type { SCAN_STATUSES } from './server/schema/scans.ts';

/** The word and tone of each status a scan can have. */
export const SCAN_STATUS: Record<(typeof SCAN_STATUSES)[number], { word: string; tone: Tone }> = {
  queued: { word: 'Wacht', tone: 'neutral' },
  running: { word: 'Bezig', tone: 'info' },
  finished: { word: 'Afgerond', tone: 'success' },
  partial: { word: 'Niet afgerond', tone: 'review' },
  failed: { word: 'Mislukt', tone: 'problem' },
  cancelled: { word: 'Gestopt', tone: 'neutral' },
};
