import os from 'node:os';

/** First non-loopback IPv4 (skip APIPA). */
export function pickLanIPv4() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const iface of list || []) {
      if (iface.family !== 'IPv4' && iface.family !== 4) continue;
      if (iface.internal) continue;
      const addr = iface.address;
      if (addr.startsWith('169.254.')) continue;
      return addr;
    }
  }
  return '';
}

/**
 * Vite dev proxy / Socket.IO must not use localhost or 127.0.0.1:4002 on Windows —
 * Cursor often binds 127.0.0.1:4002; localhost tries ::1 then 127.0.0.1.
 * Node backend listens on 0.0.0.0:4002 → use LAN IP instead.
 */
export function resolveDevProxyTarget(env = {}) {
  const raw = String(env.VITE_DEV_PROXY_TARGET || '').trim().replace(/\/$/, '');
  const port = (() => {
    if (raw) {
      try {
        return new URL(raw).port || '4002';
      } catch {
        /* */
      }
    }
    return '4002';
  })();

  const lan = pickLanIPv4();

  if (raw) {
    try {
      const host = new URL(raw).hostname;
      if ((host === 'localhost' || host === '127.0.0.1') && lan) {
        return `http://${lan}:${port}`;
      }
    } catch {
      /* */
    }
    return raw;
  }

  if (lan) return `http://${lan}:${port}`;
  return `http://localhost:${port}`;
}