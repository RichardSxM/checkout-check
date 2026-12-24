# Review, feat/stack-and-architecture, 2026-12-24

**Reviewed by**: Claude Sonnet 5.6 (author on Claude Opus 5.6)
**Scope**: 41 files, branch vs main
**Verdict**: Changes requested

## Summary
The change moves the scanner into a pnpm workspace, adds the address guard and hardened browser launch, adds CI, and adds an empty web app that reads from Neon. The quality is high and I found no way to reach a private address through the guard. The main problem is that a hostile (or broken) web server can crash the whole guard process with one response line.

## Major
### 🟠 An upstream status code below 100 crashes the process, `apps/jobs/src/address-guard.ts:96`
**Problem**: `res.writeHead(answer.statusCode ?? 502, ...)` runs inside the `response` event handler, outside any `try`. Node accepts `HTTP/1.1 099 x` or `000` from upstream, but `writeHead` throws `ERR_HTTP_INVALID_STATUS_CODE`. The exception is uncaught.
**Confirmed**: yes. With a local upstream sending `099` or `000`, the Node process exited with code 1 (Node 24.11).
**Why it matters**: the guard runs inside the scan job, so any page that loads one plain `http://` resource from such a server kills the job. No result and no reason are sent, and the scan would only be failed later as stuck. It fails closed (no private access), but it breaks "a partial scan says so".
**Suggested fix**: treat a status outside the valid range as a bad gateway, and make sure nothing thrown in this handler can escape (wrap it and destroy both sides). Add a test with a hostile upstream.

### 🟠 The new web server logic has no tests, `apps/web/src/server/status.functions.ts:5`
**Problem**: the connected and unavailable branches, the error cause handling, and the `DATABASE_URL` check in `apps/web/src/server/db.server.ts:11` are untested. `apps/web` has no test folder.
**Why it matters**: this is the error handling that must never print the database address. The review rubric rates untested error handling as Major. The code is small and reads correctly, and the scope already lists `/test stack & architecture` as the next step, which can cover this.
**Suggested fix**: cover a missing or wrong address (message holds no value) and a failing query (returns `unavailable`).

## Minor
### 🟡 An upstream `101` with an `Upgrade` header leaves the request hanging, `apps/jobs/src/address-guard.ts:91`
**Problem**: the upstream request has no `upgrade` listener, so Node destroys the socket and emits neither `response` nor `error`. The browser side is never answered.
**Confirmed**: yes, the client got nothing within 3 seconds. A `101` without that header is passed on to the client as a status `101`, which is also wrong for a plain request.
**Why it matters**: a hostile or broken server can hold browser connections open until the scan times out.
**Suggested fix**: answer 502 and destroy the socket on `upgrade`, and on any other `101`. A final guard for "upstream closed without a response" would cover both.

### 🟡 A chunked body on a GET is forwarded without framing, `apps/jobs/src/address-guard.ts:91`
**Problem**: `transfer-encoding` is removed as a hop by hop header. For GET, HEAD, DELETE and OPTIONS, Node then writes the body raw, with no length and no chunking, so upstream reads it as a second request.
**Confirmed**: yes. A chunked GET whose body was `GET /smuggled HTTP/1.1 ...` arrived upstream as two requests.
**Why it matters**: this is a request smuggling shape. The risk here is low, because the connection is new for each request, goes only to the already checked address, and is not reused. I do not know of a way for a page in Chrome to send such a request.
**Suggested fix**: when the incoming request was chunked, set chunked encoding on the upstream request (or refuse such requests for methods without a body).

### 🟡 Guard tests miss the successful tunnel and hostile upstreams, `apps/jobs/test/address-guard.test.ts:88`
**Problem**: `ask()` returns the tunnel status, but the success test asserts only `.plain`. No direct test sends bytes through an allowed CONNECT tunnel, which is the path all HTTPS traffic takes (the browser tests use an `http://` demo shop). Nothing tests odd upstream answers. Also, the "cannot reach a local server" browser test uses a random port, so the guard refuses on the port rule, not the address rule. It proves that traffic goes through the guard, and only the unit test proves the address rule.
**Why it matters**: this is a security boundary, and HTTPS tunnelling could break with the suite still green.
**Suggested fix**: assert a 200 tunnel with a round trip of data, add the hostile upstream cases above, and note in the browser test what it proves.

## Nits
- ⚪ `apps/jobs/src/address-guard.ts:133`, from reading only: a lookup still pending when `close()` runs can open a new upstream socket afterwards that nothing destroys.
- ⚪ `apps/jobs/src/address-guard.ts:34`, the spec says the local test setting must not be in the production image. `localTestTargets` is compiled into the guard and is only unused by convention, so decide whether that is acceptable or update the spec.
- ⚪ `AGENTS.md:7`, the Stack section still says there is no framework and lists only the scanner's dependencies (already queued under feature 2).

## Strengths
- The guard resolves once, rejects the name if any answer is not public, and connects to exactly the checked answers. This closes DNS rebinding cleanly.
- IPv6 is allow listed (`2000::/3` minus exceptions), so mapped, NAT64, link local, unique local and future special forms fail closed.
- In real Chrome through `guardedLaunch`, I saw no UDP from WebTransport and no direct TCP from a TURN over TCP server. Chrome's own background connection was also sent to the guard and refused.
- The WebRTC test first proves that it can fail, and the sandbox test inspects the running renderer process.
- Tunnel data up to 10 MB arrived complete, also with a slow or paused reader (macOS loopback only).

## Test coverage
Covered: address classification, refusal of private names and other ports, single lookup, real browser traffic through the guard, WebRTC, the sandbox on Linux, and a full scan of the correct shop through the guard. Untested: web app server logic, hostile upstream responses, data through an allowed CONNECT tunnel. I ran my own experiments only and did not rerun the project's test suite or typecheck.

## Follow up by the author, 2026-12-24
The verdict above is the reviewer's, on commit `9ae22a5`. No second review was run after these fixes.

- **Fixed, with tests**: both Major findings and all three Minor findings. A `Connection: content-length` header could cause the same request smuggling, so that is fixed too.
- **Fixed, without its own test**: the lookup that is still pending when the guard closes.
- **Still open**: `localTestTargets` in the production image (decide in feature 7) and the old Stack section in `AGENTS.md` (feature 2).
- **Not tested automatically**: the `connected` answer of the web app. It was checked by hand against the Neon development branch.
