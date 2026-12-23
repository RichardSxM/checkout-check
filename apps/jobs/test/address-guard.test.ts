import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { lookup } from 'node:dns/promises';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, request } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium, type Browser } from 'playwright-core';
import { demoJourney, startDemoShop } from '@checkout-check/scanner/demo-shop.ts';
import { parseJourney } from '@checkout-check/scanner/journey.ts';
import { scan } from '@checkout-check/scanner/scanner.ts';
import { isPublicAddress, startAddressGuard, type GuardOptions } from '../src/address-guard.ts';
import { guardedLaunch } from '../src/browser.ts';

const LOCAL = { address: '127.0.0.1', family: 4 };

/** Status the guard gives for a plain request and for a tunnel. */
async function ask(guardUrl: string, host: string, port: number): Promise<{ plain: number; tunnel: number }> {
  const proxy = new URL(guardUrl);
  const plain = await new Promise<number>((done, fail) => {
    request({ host: proxy.hostname, port: proxy.port, path: `http://${host}:${port}/`, agent: false }, (res) => { res.resume(); done(res.statusCode ?? 0); })
      .on('error', fail).end();
  });
  const tunnel = await new Promise<number>((done, fail) => {
    const socket = connect(Number(proxy.port), proxy.hostname, () => socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n\r\n`));
    socket.once('data', (data) => { done(Number(data.toString().split(' ')[1])); socket.destroy(); });
    socket.once('error', fail);
  });
  return { plain, tunnel };
}

async function withGuard(options: GuardOptions, run: (url: string) => Promise<void>): Promise<void> {
  const guard = await startAddressGuard(options);
  try { await run(guard.url); } finally { await guard.close(); }
}

test('only public addresses count as public', () => {
  for (const a of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001:80b::200e']) assert.ok(isPublicAddress(a), a);
  for (const a of [
    '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '127.9.9.9', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '198.18.0.1', '224.0.0.1', '255.255.255.255',
    '::', '::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', '64:ff9b::a9fe:a9fe', 'fc00::1', 'fd00:ec2::254', 'fe80::1', 'fe80::1%lo0', 'ff02::1', '2002:7f00:1::', '2001:db8::1', '2001::1',
    'localhost', '', '1.2.3',
  ]) assert.ok(!isPublicAddress(a), a);
});

test('refuses metadata, local and private addresses, and names that point to them', async () => {
  const answers: Record<string, { address: string; family: number }[]> = {
    'shop.example': [{ address: '10.0.0.5', family: 4 }],
    'mixed.example': [{ address: '8.8.8.8', family: 4 }, { address: '169.254.169.254', family: 4 }],
  };
  // Names without a made up answer go to the real DNS, so "localhost" is tested for real.
  const resolve: GuardOptions['resolve'] = async (host) => answers[host] ?? lookup(host, { all: true });
  await withGuard({ resolve }, async (url) => {
    for (const host of ['169.254.169.254', 'localhost', '127.0.0.1', '[::1]', '[::ffff:127.0.0.1]', 'shop.example', 'mixed.example']) {
      assert.deepEqual(await ask(url, host, 80), { plain: 403, tunnel: 403 }, host);
      assert.equal((await ask(url, host, 443)).tunnel, 403, host);
    }
  });
});

test('refuses every port except 80 and 443, before any lookup', async () => {
  let lookups = 0;
  await withGuard({ resolve: async () => { lookups++; return [LOCAL]; } }, async (url) => {
    for (const port of [22, 5432, 8080]) assert.deepEqual(await ask(url, 'shop.example', port), { plain: 403, tunnel: 403 }, String(port));
  });
  assert.equal(lookups, 0);
});

test('looks a name up once, so a second DNS answer cannot change the target', async () => {
  const hits: string[] = [];
  const target = createServer((req, res) => { hits.push(req.headers.host ?? ''); res.end('ok'); });
  await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
  const port = (target.address() as AddressInfo).port;
  let lookups = 0;
  try {
    await withGuard({ resolve: async () => { lookups++; return [LOCAL]; }, localTestTargets: [`shop.example:${port}`] }, async (url) => {
      assert.equal((await ask(url, 'shop.example', port)).plain, 200);
    });
  } finally { target.close(); target.closeAllConnections(); }
  assert.deepEqual([lookups, hits], [2, [`shop.example:${port}`]]); // one lookup for the request, one for the tunnel
});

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
after(async () => { await browser?.close(); await guard?.close(); await shop?.close(); if (dir) await rm(dir, { recursive: true, force: true }); });

test('a page in the real browser cannot reach a local server', async () => {
  const hits: string[] = [];
  const secret = createServer((req, res) => { hits.push(req.url ?? ''); res.setHeader('access-control-allow-origin', '*').end('secret'); });
  await new Promise<void>((done) => secret.listen(0, '127.0.0.1', done));
  const port = (secret.address() as AddressInfo).port;
  const page = await browser.newPage();
  try {
    await page.goto(`${shop.url}/good/product`);
    for (const host of ['127.0.0.1', 'localhost', '[::1]']) {
      const answer = await page.evaluate(async (url) => fetch(url).then((r) => r.text(), () => 'blocked'), `http://${host}:${port}/`);
      assert.notEqual(answer, 'secret', host);
      await page.evaluate((url) => new Promise((done) => { const s = new WebSocket(url); s.onerror = s.onclose = done; }), `ws://${host}:${port}/`);
    }
    assert.deepEqual(hits, []);
    assert.ok(refusals.some((line) => line.includes(`127.0.0.1:${port}`)), 'the guard saw the request');
  } finally { await page.close(); secret.close(); secret.closeAllConnections(); }
});

/** Counts UDP packets that reach a local port when a page starts a WebRTC connection. */
async function udpPackets(target: Browser): Promise<number> {
  const stun = createSocket('udp4');
  let packets = 0;
  stun.on('message', () => { packets++; });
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
  } finally { await page.close(); stun.close(); }
}

test('WebRTC cannot send UDP around the guard', async () => {
  // Without our settings the packets do arrive, which proves this test can fail.
  const open = await chromium.launch({ channel: 'chrome' });
  try { assert.ok(await udpPackets(open) > 0, 'expected packets from an unguarded browser'); } finally { await open.close(); }
  assert.equal(await udpPackets(browser), 0);
});

test('a scan through the guard still finds nothing on the correct shop', async () => {
  const result = await scan(parseJourney(demoJourney(shop.url, 'good')), dir, undefined, { channel: 'chrome', ...guardedLaunch(guard.url) });
  assert.equal(result.error, undefined);
  assert.deepEqual(result.findings.map((f) => f.rule), []);
});
