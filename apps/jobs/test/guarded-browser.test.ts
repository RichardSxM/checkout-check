import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { demoJourney, startDemoShop } from '@checkout-check/scanner/demo-shop.ts';
import { parseJourney } from '@checkout-check/scanner/journey.ts';
import { scan } from '@checkout-check/scanner/scanner.ts';
import { type Browser, chromium } from 'playwright-core';
import { startAddressGuard } from '../src/address-guard.ts';
import { guardedLaunch } from '../src/browser.ts';

let browser: Browser;
let guard: Awaited<ReturnType<typeof startAddressGuard>>;
let shop: Awaited<ReturnType<typeof startDemoShop>>;
let dir: string;
const refusals: string[] = [];
before(async () => {
  shop = await startDemoShop();
  dir = await mkdtemp(join(tmpdir(), 'checkout-check-jobs-'));
  guard = await startAddressGuard({ localTestTargets: [new URL(shop.url).host], log: (line) => refusals.push(line) });
  browser = await chromium.launch({ channel: 'chrome', ...guardedLaunch(guard.url) });
});
after(async () => {
  await browser?.close();
  await guard?.close();
  await shop?.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

// The random port is refused by the port rule. This proves that browser traffic goes through the guard,
// and address-guard.test.ts proves the address rule.
test('a page in the real browser cannot reach a local server', async () => {
  const hits: string[] = [];
  const secret = createServer((req, res) => {
    hits.push(req.url ?? '');
    res.setHeader('access-control-allow-origin', '*').end('secret');
  });
  await new Promise<void>((done) => secret.listen(0, '127.0.0.1', done));
  const port = (secret.address() as AddressInfo).port;
  const page = await browser.newPage();
  try {
    await page.goto(`${shop.url}/good/product`);
    for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
      const answer = await page.evaluate(
        async (url) =>
          fetch(url).then(
            (r) => r.text(),
            () => 'blocked',
          ),
        `http://${host}:${port}/`,
      );
      assert.notEqual(answer, 'secret', host);
      await page.evaluate(
        (url) =>
          new Promise((done) => {
            const s = new WebSocket(url);
            s.onerror = s.onclose = done;
          }),
        `ws://${host}:${port}/`,
      );
    }
    assert.deepEqual(hits, []);
    assert.ok(
      refusals.some((line) => line.includes(`127.0.0.1:${port}`)),
      'the guard saw the request',
    );
  } finally {
    await page.close();
    secret.close();
    secret.closeAllConnections();
  }
});

/** Counts UDP packets that reach a local port when a page starts a WebRTC connection. */
async function udpPackets(target: Browser): Promise<number> {
  const stun = createSocket('udp4');
  let packets = 0;
  stun.on('message', () => {
    packets++;
  });
  await new Promise<void>((done) => stun.bind(0, '127.0.0.1', done));
  const page = await target.newPage();
  try {
    await page.goto(`${shop.url}/good/product`);
    await page.evaluate(async (port) => {
      const peer = new RTCPeerConnection({ iceServers: [{ urls: `stun:127.0.0.1:${port}` }] });
      peer.createDataChannel('x');
      await peer.setLocalDescription(await peer.createOffer());
      await new Promise((done) => setTimeout(done, 2000));
      peer.close();
    }, stun.address().port);
    return packets;
  } finally {
    await page.close();
    stun.close();
  }
}

test('WebRTC cannot send UDP around the guard', async () => {
  // Without our settings the packets do arrive, which proves this test can fail.
  const open = await chromium.launch({ channel: 'chrome' });
  try {
    assert.ok((await udpPackets(open)) > 0, 'expected packets from an unguarded browser');
  } finally {
    await open.close();
  }
  assert.equal(await udpPackets(browser), 0);
});

test('a scan through the guard still finds nothing on the correct shop', async () => {
  const result = await scan(parseJourney(demoJourney(shop.url, 'good')), dir, undefined, {
    channel: 'chrome',
    ...guardedLaunch(guard.url),
  });
  assert.equal(result.error, undefined);
  assert.deepEqual(
    result.findings.map((f) => f.rule),
    [],
  );
});
