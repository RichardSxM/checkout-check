import { readFile } from 'node:fs/promises';
import type { Journey, Step } from './types.ts';

const SAFE_KEYS = new Set(['Tab', 'Shift+Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const REQUIRED: Record<Step['action'], string[]> = {
  goto: ['path'],
  click: ['selector'],
  fill: ['selector', 'value'],
  select: ['selector', 'value'],
  press: ['key'],
  waitFor: ['selector'],
  checkpoint: ['name'],
};

export function resolvePath(baseUrl: string, path: string): string {
  const base = new URL(baseUrl);
  const target = new URL(path, base);
  if (target.origin !== base.origin) throw new Error(`"${path}" leaves ${base.origin}; a journey stays on one site`);
  return target.href;
}

export function parseJourney(input: unknown): Journey {
  if (typeof input !== 'object' || input === null) throw new Error('A journey must be a JSON object');
  const j = input as Journey;
  if (typeof j.name !== 'string' || !j.name.trim()) throw new Error('Journey needs a "name"');
  if (typeof j.baseUrl !== 'string' || !/^https?:\/\//.test(j.baseUrl))
    throw new Error('Journey needs an http(s) "baseUrl"');
  if (!['own-site', 'written-permission', 'none'].includes(j.permission)) {
    throw new Error('"permission" must be "own-site", "written-permission" or "none"');
  }
  if (!Array.isArray(j.steps) || !j.steps.some((s) => s?.action === 'checkpoint')) {
    throw new Error('Journey needs at least one checkpoint step');
  }
  if (j.steps[0]?.action !== 'goto') throw new Error('The first step must be a goto');

  j.steps.forEach((step, i) => {
    const at = `Step ${i + 1}`;
    const fields = Object.hasOwn(REQUIRED, step?.action) ? REQUIRED[step.action] : undefined;
    if (!fields) throw new Error(`${at}: unknown action "${step?.action}"`);
    for (const f of fields) {
      if (typeof (step as unknown as Record<string, unknown>)[f] !== 'string')
        throw new Error(`${at}: "${f}" must be text`);
    }
    if (step.action === 'goto') resolvePath(j.baseUrl, step.path);
    if (step.action === 'press' && !SAFE_KEYS.has(step.key)) {
      throw new Error(`${at}: key "${step.key}" is not allowed, because it could submit a form`);
    }
    if (j.permission === 'none' && (step.action === 'fill' || step.action === 'select')) {
      throw new Error(`${at}: filling in forms needs "own-site" or "written-permission"`);
    }
  });
  return j;
}

export async function loadJourney(file: string): Promise<Journey> {
  return parseJourney(JSON.parse(await readFile(file, 'utf8')));
}
