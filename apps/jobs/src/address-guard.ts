import { lookup as dnsLookup } from 'node:dns/promises';
import { createServer, request as httpRequest, type IncomingMessage } from 'node:http';
import { type AddressInfo, BlockList, connect, isIP, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';

/** Every IPv4 range that is not ordinary public internet (IANA special purpose registry, plus multicast). */
const SPECIAL_V4: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];
/** Exceptions inside 2000::/3. Some of these can carry a hidden IPv4 address. */
const SPECIAL_V6: [string, number][] = [
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
];

const special = new BlockList();
for (const [net, prefix] of SPECIAL_V4) special.addSubnet(net, prefix, 'ipv4');
for (const [net, prefix] of SPECIAL_V6) special.addSubnet(net, prefix, 'ipv6');
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !special.check(address, 'ipv4');
  // Only 2000::/3 is public, so loopback, link local, private and IPv4 mapped addresses all fall outside it.
  if (family === 6) return globalV6.check(address, 'ipv6') && !special.check(address, 'ipv6');
  return false;
}

export interface Resolved {
  address: string;
  family: number;
}

export interface GuardOptions {
  resolve?: (host: string) => Promise<Resolved[]>;
  /** For local tests only: exact "host:port" values that skip the checks. The scan job must never pass this. */
  localTestTargets?: string[];
  log?: (line: string) => void;
}

const CONNECT_TIMEOUT = 15_000;
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

class Refused extends Error {}

/** A proxy that only reaches public addresses on ports 80 and 443. All browser traffic must go through it. */
export async function startAddressGuard(
  options: GuardOptions = {},
): Promise<{ url: string; close: () => Promise<void> }> {
  const resolve = options.resolve ?? ((host: string) => dnsLookup(host, { all: true }));
  const testTargets = new Set(options.localTestTargets);
  const log = options.log ?? (() => {});
  const sockets = new Set<Duplex>();
  let closed = false;
  const track = <T extends Duplex>(socket: T): T => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
    return socket;
  };

  /** Looks the name up once, checks every answer, and connects to exactly those answers. */
  async function open(hostname: string, port: number): Promise<Socket> {
    const host = hostname.replace(/^\[|\]$/g, '');
    const isTest = testTargets.has(`${host}:${port}`);
    if (!isTest && port !== 80 && port !== 443) throw new Refused(`port ${port} is not allowed`);
    const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await resolve(host);
    if (closed) throw new Error('the guard is closed');
    if (!addresses.length) throw new Error(`${host} has no address`);
    const hidden = isTest ? undefined : addresses.find((a) => !isPublicAddress(a.address));
    if (hidden) throw new Refused(`${host} points to ${hidden.address}, which is not a public address`);

    return new Promise((done, fail) => {
      const socket = track(
        connect({
          // The lookup below always answers with the checked addresses, so no second DNS answer can slip in.
          host: 'checked.invalid',
          port,
          autoSelectFamily: true,
          lookup: (_name, _opts, reply) => reply(null, addresses),
        }),
      );
      const timer = setTimeout(() => socket.destroy(new Error(`${host} did not answer in time`)), CONNECT_TIMEOUT);
      socket.once('close', () => clearTimeout(timer));
      socket.once('error', fail);
      socket.once('connect', () => {
        clearTimeout(timer);
        socket.off('error', fail);
        done(socket);
      });
    });
  }

  const explain = (target: string, error: unknown): number => {
    const refused = error instanceof Refused;
    log(`${refused ? 'refused' : 'failed'} ${target}: ${error instanceof Error ? error.message : error}`);
    return refused ? 403 : 502;
  };

  const server = createServer(async (req, res) => {
    let url: URL;
    try {
      url = new URL(req.url ?? '');
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (url.protocol !== 'http:') {
      res.writeHead(400).end();
      return;
    }
    /** Safe to call more than once, whatever the other server does. */
    const giveUp = (error: unknown): void => {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) res.destroy();
      else res.writeHead(explain(url.host, error)).end();
    };
    try {
      const socket = await open(url.hostname, Number(url.port || 80));
      if (res.destroyed) {
        socket.destroy();
        return;
      }
      res.once('close', () => socket.destroy());
      // The last safety net: a connection that ends without any answer must not leave the browser waiting.
      socket.once('close', () => {
        if (!res.headersSent) giveUp(new Error('closed without an answer'));
      });
      const upstream = httpRequest({
        method: req.method,
        path: url.pathname + url.search,
        headers: { ...forwardable(req), ...framing(req), host: url.host },
        createConnection: () => socket,
      });
      upstream.once('response', (answer) => {
        answer.on('error', () => res.destroy());
        try {
          const status = answer.statusCode ?? 0;
          if (status < 200) throw new Error(`answered with status ${status}`); // nobody asked to switch protocols
          res.writeHead(status, forwardable(answer));
          answer.pipe(res);
        } catch (error) {
          giveUp(error);
          socket.destroy();
        }
      });
      upstream.on('upgrade', () => {
        giveUp(new Error('tried to switch protocols'));
        socket.destroy();
      });
      upstream.on('error', giveUp);
      req.pipe(upstream);
    } catch (error) {
      giveUp(error);
    }
  });

  server.on('connection', track);
  server.on('connect', async (req: IncomingMessage, client: Duplex, head: Buffer) => {
    client.on('error', () => client.destroy());
    const target = req.url ?? '';
    const [, host, port] = /^(\[[0-9a-f:.]+\]|[^:[\]/@\s]+):(\d{1,5})$/i.exec(target) ?? [];
    if (!host || !port) {
      client.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    try {
      const upstream = await open(host, Number(port));
      upstream.on('error', () => client.destroy());
      upstream.once('close', () => client.destroy());
      client.once('close', () => upstream.destroy());
      if (client.destroyed) {
        upstream.destroy();
        return;
      }
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length) upstream.write(head);
      upstream.pipe(client).pipe(upstream);
    } catch (error) {
      client.end(
        explain(target, error) === 403 ? 'HTTP/1.1 403 Forbidden\r\n\r\n' : 'HTTP/1.1 502 Bad Gateway\r\n\r\n',
      );
    }
  });

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: () =>
      new Promise((done) => {
        closed = true;
        server.close(() => done());
        for (const socket of sockets) socket.destroy();
      }),
  };
}

/** How long the body is. Without this the other server could read a body as a second request. */
function framing({ headers }: IncomingMessage): Record<string, string> {
  if (headers['transfer-encoding']) return { 'transfer-encoding': 'chunked' };
  return headers['content-length'] ? { 'content-length': headers['content-length'] } : {};
}

/** Headers that belong to the whole route, without the ones meant only for the next stop. */
function forwardable(message: IncomingMessage): Record<string, string | string[]> {
  const named = new Set((message.headers.connection ?? '').split(',').map((h) => h.trim().toLowerCase()));
  return Object.fromEntries(
    Object.entries(message.headers).filter(
      (entry): entry is [string, string | string[]] =>
        entry[1] !== undefined && !HOP_BY_HOP.has(entry[0]) && !named.has(entry[0]),
    ),
  );
}
