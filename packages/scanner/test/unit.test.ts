import assert from 'node:assert/strict';
import { test } from 'node:test';
import axe from 'axe-core';
import { AXE_TAGS, criteriaFromTags } from '../src/checks.ts';
import { parseJourney } from '../src/journey.ts';
import { renderReport } from '../src/report.ts';
import { RULES_NL } from '../src/rules-nl.ts';
import { clickRisk, isPaymentHost } from '../src/safety.ts';

const journey = (steps: unknown[], permission = 'none') => ({
  name: 'Shop',
  baseUrl: 'https://shop.example',
  permission,
  steps: [{ action: 'goto', path: '/' }, ...steps, { action: 'checkpoint', name: 'Home' }],
});

test('order and payment buttons are recognised', () => {
  for (const l of ['Betalen', 'Bestelling plaatsen', 'Plaats je bestelling', 'Pay now', 'Doorgaan naar betaling'])
    assert.equal(clickRisk([l]), 'final', l);
  for (const l of ['Bestellen', 'Afronden']) assert.equal(clickRisk([l]), 'ambiguous', l);
  for (const l of ['In winkelwagen', 'Verder naar bestellen', 'Naar gegevens']) assert.equal(clickRisk([l]), 'ok', l);
});

test('payment hosts match on domain boundaries', () => {
  assert.ok(isPaymentHost('www.mollie.com'));
  assert.ok(!isPaymentHost('notmollie.com'));
});

test('journeys refuse unsafe steps', () => {
  assert.ok(parseJourney(journey([])));
  assert.throws(() => parseJourney(journey([{ action: 'fill', selector: '#a', value: 'x' }])), /needs/);
  assert.ok(parseJourney(journey([{ action: 'fill', selector: '#a', value: 'x' }], 'written-permission')));
  assert.throws(() => parseJourney(journey([{ action: 'press', key: 'Enter' }])), /not allowed/);
  assert.throws(() => parseJourney(journey([{ action: 'goto', path: 'https://other.example/' }])), /leaves/);
  assert.throws(() => parseJourney(journey([{ action: 'toString' }])), /unknown action/);
});

test('every axe rule we run has Dutch text', () => {
  assert.deepEqual(
    axe
      .getRules(AXE_TAGS)
      .map((r) => r.ruleId)
      .filter((id) => !RULES_NL[id]),
    [],
  );
});

test('axe tags become WCAG criteria', () => {
  assert.deepEqual(criteriaFromTags(['wcag2aa', 'wcag143', 'wcag1410']), ['1.4.3', '1.4.10']);
});

test('page content cannot inject markup into a report', () => {
  const html = renderReport({
    journey: '<script>x</script>',
    baseUrl: 'https://shop.example',
    startedAt: '2026-12-22T10:00:00Z',
    completed: false,
    error: '<b>',
    checkpoints: [],
    findings: [
      {
        checkpoint: 'Home',
        rule: 'r',
        criteria: ['4.1.2'],
        title: 't',
        fix: 'f',
        severity: 'minor',
        certainty: 'review',
        wcag22Only: false,
        elements: [{ selector: 'a', html: '<img onerror=x>' }],
      },
    ],
  });
  assert.ok(!html.includes('<script>x') && !html.includes('<img onerror') && !html.includes('<b>'));
  assert.match(html, /niet afgerond/);
});
