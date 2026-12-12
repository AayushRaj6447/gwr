import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'gtr2_admin_session';
const SESSION_TTL_SECONDS = 60 * 60 * 8; // 8 hours
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export type AdminRole = 'superadmin' | 'coadmin';

export interface AdminSession {
  sub: string;
  role: AdminRole;
  email?: string;
  iat: number;
  exp: number;
}

// In-memory brute-force tracker (per serverless instance; Upstash Redis used if configured)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Burn comparable time before returning false
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isAuthConfigured(): boolean {
  const hash = process.env.ADMIN_PASSWORD_HASH?.trim() ?? '';
  const secret = process.env.AUTH_SECRET?.trim() ?? '';
  return hash.startsWith('scrypt$') && secret.length >= 32;
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = (process.env.ADMIN_USERNAME?.trim() || 'admin');
  const storedHash = process.env.ADMIN_PASSWORD_HASH?.trim() ?? '';

  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, saltHex, keyHex] = parts;
  if (!saltHex || !keyHex) return false;

  const saltBuf = Buffer.from(saltHex, 'hex');
  const expectedKeyBuf = Buffer.from(keyHex, 'hex');
  if (saltBuf.length < 8 || expectedKeyBuf.length !== 64) return false;

  const derivedKey = crypto.scryptSync(password, saltBuf, 64, {
    N: 16384,
    r: 8,
    p: 1,
  });

  const userOk = safeTimingEqualStrings(username.trim(), expectedUser);
  const passOk = crypto.timingSafeEqual(derivedKey, expectedKeyBuf);
  return userOk && passOk;
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function createSessionToken(
  username: string,
  options?: { role?: AdminRole; email?: string }
): { token: string; exp: number } {
  const secret = process.env.AUTH_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    throw new Error('AUTH_SECRET must be at least 32 characters.');
  }
  const now = Math.floor(Date.now() / 1000);
  const exp = now + SESSION_TTL_SECONDS;
  const payload = {
    sub: username,
    role: options?.role ?? 'superadmin',
    ...(options?.email ? { email: options.email } : {}),
    iat: now,
    exp,
    jti: crypto.randomBytes(16).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return { token: `${payloadB64}.${sig}`, exp };
}

export function verifySessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const secret = process.env.AUTH_SECRET?.trim() ?? '';
  if (secret.length < 32) return null;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!payloadB64 || !providedSig) return null;

  const expectedSig = signPayload(payloadB64, secret);
  if (!safeTimingEqualStrings(providedSig, expectedSig)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as Partial<AdminSession>;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed.sub || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return null;
    }
    const role: AdminRole = parsed.role === 'coadmin' ? 'coadmin' : 'superadmin';
    return {
      sub: parsed.sub,
      role,
      email: typeof parsed.email === 'string' ? parsed.email : undefined,
      iat: typeof parsed.iat === 'number' ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function getServerAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function getRequestIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function verifySameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  if (!origin) return true; // Non-browser clients / same-origin without Origin header
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export async function checkRateLimit(ip: string): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  // Optional distributed Upstash Redis rate limit for Vercel multi-instance protection
  if (upstashUrl && upstashToken) {
    try {
      const key = `gtr2:admin_fail:${ip}`;
      const res = await fetch(`${upstashUrl}/get/${encodeURIComponent(key)}`, {
        headers: { Authorization: `Bearer ${upstashToken}` },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as { result: string | null };
        const count = data.result ? Number(data.result) : 0;
        if (count >= MAX_FAILED_ATTEMPTS) {
          return { allowed: false, retryAfterSec: Math.ceil(LOCKOUT_WINDOW_MS / 1000) };
        }
        return { allowed: true, retryAfterSec: 0 };
      }
    } catch {
      // Fall back to in-memory limiter if Upstash is unreachable
    }
  }

  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry) return { allowed: true, retryAfterSec: 0 };
  if (now > entry.resetAt) {
    failedAttempts.delete(ip);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= MAX_FAILED_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export async function recordFailedAttempt(ip: string): Promise<void> {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (upstashUrl && upstashToken) {
    try {
      const key = encodeURIComponent(`gtr2:admin_fail:${ip}`);
      await fetch(`${upstashUrl}/incr/${key}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${upstashToken}` },
      });
      await fetch(`${upstashUrl}/expire/${key}/${Math.ceil(LOCKOUT_WINDOW_MS / 1000)}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${upstashToken}` },
      });
      return;
    } catch {
      // Fall through to memory
    }
  }

  const now = Date.now();
  const current = failedAttempts.get(ip);
  if (!current || now > current.resetAt) {
    failedAttempts.set(ip, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    current.count += 1;
  }
}

export async function clearFailedAttempts(ip: string): Promise<void> {
  failedAttempts.delete(ip);
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    try {
      const key = encodeURIComponent(`gtr2:admin_fail:${ip}`);
      await fetch(`${upstashUrl}/del/${key}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${upstashToken}` },
      });
    } catch {
      // Ignore
    }
  }
}

