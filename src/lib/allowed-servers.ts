import { isIP } from 'node:net';
import data from '../../public/data.json';

function isPublicHost(hostname: string): boolean {
  const host = hostname.replace(/\.+$/, '').replace(/^\[|\]$/g, '');

  switch (isIP(host)) {
    case 4: {
      const [a, b, c] = host.split('.').map(Number);
      return !(a === 0 || a === 10 || a === 127 || a >= 224 || host === '168.63.129.16' ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)))) ||
        (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
        (a === 203 && b === 0 && c === 113));
    }
    case 6: {
      // Public unicast only. Exclude special-use, documentation and tunnel ranges.
      const [first, second] = host.split(':').map(part => parseInt(part || '0', 16));
      return (first & 0xe000) === 0x2000 && first !== 0x2002 &&
        !(first === 0x2001 && (second < 0x200 || second === 0xdb8)) &&
        (first & 0xfff0) !== 0x3ff0;
    }
    default:
      return host.includes('.') &&
        !/\.(?:localhost|local|internal|localdomain|home\.arpa)$/.test(host);
  }
}

export function normalizeOrigin(rawUrl: string): string | null {
  const input = rawUrl.trim();
  if (!input || input.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }

  // URL parsing canonicalizes IP literals and rejects ports above 65535.
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') ||
      url.username || url.password || url.port === '0' || !isPublicHost(url.hostname)) {
    return null;
  }
  return url.origin;
}

const allowedOrigins = new Set(
  [
    ...data.map(entry => entry?.server),
    ...(process.env.ALLOWED_EXTRA_SERVERS ?? '').split(','),
  ].map(server => typeof server === 'string' ? normalizeOrigin(server) : null)
    .filter(origin => origin !== null)
);

type ServerCheck =
  | { ok: true; origin: string }
  | { ok: false; reason: 'invalid' | 'not_allowed' };

export function isAllowedServer(rawUrl: unknown): ServerCheck {
  const origin = typeof rawUrl === 'string' ? normalizeOrigin(rawUrl) : null;
  if (!origin) return { ok: false, reason: 'invalid' };
  if (!allowedOrigins.has(origin)) return { ok: false, reason: 'not_allowed' };
  return { ok: true, origin };
}
