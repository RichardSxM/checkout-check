import type { LaunchOptions } from 'playwright-core';

/** Launch settings for pages we do not control: sandbox on, and every request through the address guard. */
export const guardedLaunch = (guardUrl: string): LaunchOptions => ({
  chromiumSandbox: true,
  // Without <-loopback> Chromium skips the proxy for local addresses.
  proxy: { server: guardUrl, bypass: '<-loopback>' },
  // QUIC and direct WebRTC traffic use UDP, which would go around the proxy.
  args: [
    '--disable-quic',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--webrtc-ip-handling-policy=disable_non_proxied_udp',
  ],
});
