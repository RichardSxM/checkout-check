import assert from 'node:assert/strict';
import { lookup } from 'node:dns/promises';
import { createServer, request } from 'node:http';
import { type AddressInfo, connect, createServer as createTcpServer, type Socket } from 'node:net';
import { test } from 'node:test';
import { type GuardOptions, isPublicAddress, startAddressGuard } from '../src/address-guard.ts';

const LOCAL = { address: '127.0.0.1', family: 4 };

/** Status the guard gives for a plain request and for a tunnel. */
async function ask(guardUrl: string, host: string, port: number): Promise<{ plain: number; tunnel: number }> {
  const proxy = new URL(guardUrl);
  const plain = await new Promise<number>((done, fail) => {
    request({ host: proxy.hostname, port: proxy.port, path: `http://${host}:${port}/`, agent: false }, (res) => {
      res.resume();
      done(res.statusCode ?? 0);
    })
      .on('error', fail)
      .end();
  });
  const tunnel = await new Promise<number>((done, fail) => {
    const socket = connect(Number(proxy.port), proxy.hostname, () =>
      socket.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\n\r\n`),
    );
    socket.once('data', (data) => {
      done(Number(data.toString().split(' ')[1]));
      socket.destroy();
    });
    socket.once('error', fail);
  });
  return { plain, tunnel };
}

async function withGuard(options: GuardOptions, run: (url: string) => Promise<void>): Promise<void> {
  const guard = await startAddressGuard(options);
  try {
    await run(guard.url);
  } finally {
    await guard.close();
  }
}

test('only public addresses count as public', () => {
  for (const a of ['8.8.8.8', '172.32.0.1', '100.128.0.1', '2606:4700:4700::1111', '2a00:1450:4001:80b::200e'])
    assert.ok(isPublicAddress(a), a);
  for (const a of [
    '0.0.0.0',
    '10.1.2.3',
    '100.64.0.1',
    '127.0.0.1',
    '127.9.9.9',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.1.1',
    '198.18.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '64:ff9b::a9fe:a9fe',
    'fc00::1',
    'fd00:ec2::254',
    'fe80::1',
    'fe80::1%lo0',
    'ff02::1',
    '2002:7f00:1::',
    '2001:db8::1',
    '2001::1',
    'localhost',
    '',
    '1.2.3',
  ])
    assert.ok(!isPublicAddress(a), a);
});

test('refuses metadata, local and private addresses, and names that point to them', async () => {
  const answers: Record<string, { address: string; family: number }[]> = {
    'shop.example': [{ address: '10.0.0.5', family: 4 }],
    'mixed.example': [
      { address: '8.8.8.8', family: 4 },
      { address: '169.254.169.254', family: 4 },
    ],
  };
  // Names without a made up answer go to the real DNS, so "localhost" is tested for real.
  const resolve: GuardOptions['resolve'] = async (host) => answers[host] ?? lookup(host, { all: true });
  await withGuard({ resolve }, async (url) => {
    for (const host of [
      '169.254.169.254',
      'localhost',
      '127.0.0.1',
      '[::1]',
      '[::ffff:127.0.0.1]',
      'shop.example',
      'mixed.example',
    ]) {
      assert.deepEqual(await ask(url, host, 80), { plain: 403, tunnel: 403 }, host);
      assert.equal((await ask(url, host, 443)).tunnel, 403, host);
    }
  });
});

test('refuses every port except 80 and 443, before any lookup', async () => {
  let lookups = 0;
  await withGuard(
    {
      resolve: async () => {
        lookups++;
        return [LOCAL];
      },
    },
    async (url) => {
      for (const port of [22, 5432, 8080])
        assert.deepEqual(await ask(url, 'shop.example', port), { plain: 403, tunnel: 403 }, String(port));
    },
  );
  assert.equal(lookups, 0);
});

test('looks a name up once, so a second DNS answer cannot change the target', async () => {
  const hits: string[] = [];
  const target = createServer((req, res) => {
    hits.push(req.headers.host ?? '');
    res.end('ok');
  });
  await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
  const port = (target.address() as AddressInfo).port;
  let lookups = 0;
  try {
    await withGuard(
      {
        resolve: async () => {
          lookups++;
          return [LOCAL];
        },
        localTestTargets: [`shop.example:${port}`],
      },
      async (url) => {
        assert.deepEqual(await ask(url, 'shop.example', port), { plain: 200, tunnel: 200 });
      },
    );
  } finally {
    target.close();
    target.closeAllConnections();
  }
  assert.deepEqual([lookups, hits], [2, [`shop.example:${port}`]]); // one lookup for the request, one for the tunnel
});

/** Runs a raw server behind the guard, so a test decides every byte of the answer. */
async function withRawServer(
  onSocket: (socket: Socket) => void,
  run: (guardUrl: string, port: number) => Promise<void>,
): Promise<void> {
  const open = new Set<Socket>();
  const server = createTcpServer((socket) => {
    open.add(socket);
    socket.on('error', () => {});
    onSocket(socket);
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const port = (server.address() as AddressInfo).port;
  try {
    await withGuard({ resolve: async () => [LOCAL], localTestTargets: [`shop.example:${port}`] }, (url) =>
      run(url, port),
    );
  } finally {
    server.close();
    for (const socket of open) socket.destroy();
  }
}

/** Sends raw bytes to the guard and returns what came back once `enough` says so. */
async function exchange(
  guardUrl: string,
  first: string,
  enough: (seen: string) => boolean,
  second?: string,
): Promise<string> {
  const proxy = new URL(guardUrl);
  return new Promise((done, fail) => {
    let seen = '';
    const socket = connect(Number(proxy.port), proxy.hostname, () => socket.write(first));
    socket.on('data', (data) => {
      seen += data;
      if (second && seen.includes('\r\n\r\n')) {
        socket.write(second);
        second = undefined;
      }
      if (enough(seen)) {
        done(seen);
        socket.destroy();
      }
    });
    socket.once('error', fail);
    socket.once('close', () => done(seen));
  });
}

test('a broken or hostile server answer becomes a 502 and never stops the guard', { timeout: 20_000 }, async () => {
  const answers = [
    'HTTP/1.1 099 x\r\nContent-Length: 0\r\n\r\n',
    'HTTP/1.1 000 x\r\nContent-Length: 0\r\n\r\n',
    'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: x\r\n\r\n',
    'HTTP/1.1 101 Switching Protocols\r\n\r\n',
    'not http at all\r\n\r\n',
    '',
  ];
  for (const answer of answers) {
    await withRawServer(
      (socket) => socket.once('data', () => socket.end(answer)),
      async (url, port) => {
        // Twice, so the second request proves the guard is still running.
        for (let i = 0; i < 2; i++) {
          const seen = await exchange(url, `GET http://shop.example:${port}/ HTTP/1.1\r\nHost: x\r\n\r\n`, (s) =>
            s.includes('\r\n\r\n'),
          );
          assert.match(seen, /^HTTP\/1\.1 502 /, JSON.stringify(answer));
        }
      },
    );
  }
});

test('a request body can never become a second request', { timeout: 10_000 }, async () => {
  const hidden = 'GET /hidden HTTP/1.1\r\nHost: x\r\n\r\n';
  const framed = [
    `Transfer-Encoding: chunked\r\n\r\n${hidden.length.toString(16)}\r\n${hidden}\r\n0\r\n\r\n`,
    `Connection: content-length\r\nContent-Length: ${hidden.length}\r\n\r\n${hidden}`,
  ];
  for (const rest of framed) {
    const paths: string[] = [];
    const target = createServer((req, res) => {
      paths.push(req.url ?? '');
      req.resume().once('end', () => res.end('ok'));
    });
    await new Promise<void>((done) => target.listen(0, '127.0.0.1', done));
    const port = (target.address() as AddressInfo).port;
    try {
      await withGuard({ resolve: async () => [LOCAL], localTestTargets: [`shop.example:${port}`] }, async (url) => {
        await exchange(url, `GET http://shop.example:${port}/seen HTTP/1.1\r\nHost: x\r\n${rest}`, (s) =>
          s.includes('ok'),
        );
        await new Promise((done) => setTimeout(done, 100)); // time for a hidden request to show up
      });
    } finally {
      target.close();
      target.closeAllConnections();
    }
    assert.deepEqual(paths, ['/seen']);
  }
});

test('an allowed tunnel carries data both ways', { timeout: 10_000 }, async () => {
  await withRawServer(
    (socket) => socket.pipe(socket),
    async (url, port) => {
      const seen = await exchange(
        url,
        `CONNECT shop.example:${port} HTTP/1.1\r\nHost: x\r\n\r\n`,
        (s) => s.endsWith('ping'),
        'ping',
      );
      assert.match(seen, /^HTTP\/1\.1 200 [\s\S]*\r\n\r\nping$/);
    },
  );
});
