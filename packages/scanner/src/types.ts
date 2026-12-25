export type Permission = 'own-site' | 'written-permission' | 'none';

export type Step =
  | { action: 'goto'; path: string }
  | { action: 'click'; selector: string; expectStatus?: boolean; notFinal?: boolean }
  | { action: 'fill'; selector: string; value: string }
  | { action: 'select'; selector: string; value: string }
  | { action: 'press'; key: string }
  | { action: 'waitFor'; selector: string }
  | { action: 'checkpoint'; name: string };

export interface Journey {
  name: string;
  baseUrl: string;
  permission: Permission;
  steps: Step[];
}

export type Severity = 'critical' | 'serious' | 'moderate' | 'minor';

export interface FindingElement {
  selector: string;
  html: string;
  detail?: string;
}

export interface Finding {
  checkpoint: string;
  rule: string;
  /** WCAG success criteria, such as "4.1.2". */
  criteria: string[];
  title: string;
  fix: string;
  severity: Severity;
  /** "review" means a person must confirm it before it goes to a client. */
  certainty: 'detected' | 'review';
  /** Only required by WCAG 2.2, not by the 2.1 AA level ACM tested against. */
  wcag22Only: boolean;
  helpUrl?: string;
  elements: FindingElement[];
}

export interface Checkpoint {
  name: string;
  url: string;
  title: string;
  screenshot: string;
  tabStops: number /** The page has more tab stops than we checked. */;
  tabLimitReached: boolean;
}

export interface ScanResult {
  journey: string;
  baseUrl: string;
  startedAt: string;
  completed: boolean;
  error?: string;
  checkpoints: Checkpoint[];
  findings: Finding[];
}
