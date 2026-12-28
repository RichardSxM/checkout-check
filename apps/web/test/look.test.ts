import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const source = new URL('../src/', import.meta.url);
const css = readFileSync(new URL('styles.css', source), 'utf8');
const colours = new Map([...css.matchAll(/--color-([a-z-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));

const TEXT = ['text', 'muted', 'action', 'action-strong', 'problem', 'problem-strong', 'review', 'success', 'info'];
const BACKGROUND = ['page', 'surface', 'subtle', 'problem-soft', 'review-soft', 'success-soft', 'info-soft'];
const UNDER_ON_ACTION = ['action', 'action-strong', 'problem', 'problem-strong'];

function luminance(role: string): number {
  const hex = colours.get(role);
  assert.ok(hex, `styles.css has no colour "${role}"`);
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, two: string): number {
  const [low = 0, high = 0] = [luminance(one), luminance(two)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

test('every text colour is readable on every background', () => {
  const pairs = [
    ...TEXT.flatMap((text) => BACKGROUND.map((background) => [text, background] as const)),
    ...UNDER_ON_ACTION.map((background) => ['on-action', background] as const),
  ];
  for (const [text, background] of pairs) {
    const found = contrast(text, background);
    assert.ok(found >= 4.5, `${text} on ${background} is ${found.toFixed(2)} to 1`);
  }
});

test('borders of controls stand out from every background', () => {
  for (const background of BACKGROUND) {
    const found = contrast('border', background);
    assert.ok(found >= 3, `border on ${background} is ${found.toFixed(2)} to 1`);
  }
});

test('every colour has a role that is checked here', () => {
  const known = new Set([...TEXT, ...BACKGROUND, 'on-action', 'border', 'divider']);
  assert.deepEqual(
    [...colours.keys()].filter((role) => !known.has(role ?? '')),
    [],
  );
});

test('Tailwind has no colours of its own here, and no component holds a colour code', () => {
  assert.match(css, /--color-\*: initial;/);
  const files = readdirSync(source, { recursive: true, encoding: 'utf8' }).filter(
    (file) => file.endsWith('.tsx') || (file.endsWith('.css') && file !== 'styles.css'),
  );
  assert.ok(files.length > 3);
  for (const file of files) {
    const text = readFileSync(new URL(file, source), 'utf8');
    const loose = text.match(
      /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(?:bg|text|border|outline|fill|stroke|decoration|accent)-(?:white|black|(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d+)\b/i,
    );
    assert.equal(loose, null, `${file} holds the loose colour ${loose?.[0]}`);
    assert.ok(!text.includes('dangerouslySetInnerHTML'), `${file} puts in HTML without escaping`);
  }
});
