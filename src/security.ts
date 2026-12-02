import { createHmac, timingSafeEqual } from 'node:crypto';

export function hmacHex(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('hex');
}

export function signInternal(
  secret: string,
  userId: string,
  body: string,
  ts = Math.floor(Date.now() / 1000),
): string {
  return hmacHex(secret, `${ts}.${userId}.${body}`);
}

const MAX_SKEW = 60;

export function verifyInternal(
  secret: string,
  headers: Record<string, string | string[] | undefined>,
  rawBody: string,
): { userId: string } | null {
  const userId = header(headers, 'x-user-id');
  const tsStr = header(headers, 'x-timestamp');
  const sig = header(headers, 'x-internal-signature');
  if (!userId || !tsStr || !sig) return null;

  const ts = Number(tsStr);
  if (!Number.isFinite(ts)) return null;

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > MAX_SKEW) return null;

  const expected = hmacHex(secret, `${ts}.${userId}.${rawBody}`);
  return safeEqual(expected, sig) ? { userId } : null;
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

function header(
  h: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const v = h[name] ?? h[name.toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}
