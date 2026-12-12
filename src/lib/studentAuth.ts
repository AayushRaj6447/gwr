import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const STUDENT_SESSION_COOKIE_NAME = 'gtr2_student_session';
export const OAUTH_STATE_COOKIE_NAME = 'gtr2_google_oauth_state';
const STUDENT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface StudentSession {
  sub: string;
  email: string;
  roll: string;
  batch: string;
  role: 'student';
  iat: number;
  exp: number;
}

function getSigningSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim() ?? '';
  if (secret.length < 32) {
    throw new Error('AUTH_SECRET must be set and at least 32 characters.');
  }
  return secret;
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
}

export function isGoogleOAuthConfigured(): boolean {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? '';
  const secret = process.env.AUTH_SECRET?.trim() ?? '';
  return Boolean(clientId && clientSecret && secret.length >= 32);
}

export function createStudentSessionToken(params: {
  id: string;
  email: string;
  roll: string;
  batch: string;
}): { token: string; exp: number } {
  const secret = getSigningSecret();
  const now = Math.floor(Date.now() / 1000);
  const exp = now + STUDENT_SESSION_TTL_SECONDS;
  const payload: StudentSession = {
    sub: params.id,
    email: params.email,
    roll: params.roll,
    batch: params.batch,
    role: 'student',
    iat: now,
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signPayload(payloadB64, secret);
  return { token: `${payloadB64}.${sig}`, exp };
}

export function verifyStudentSessionToken(token: string | undefined): StudentSession | null {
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
    ) as StudentSession;
    const now = Math.floor(Date.now() / 1000);
    if (
      !parsed.sub ||
      !parsed.email ||
      !parsed.roll ||
      parsed.role !== 'student' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function getServerStudentSession(): Promise<StudentSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STUDENT_SESSION_COOKIE_NAME)?.value;
  return verifyStudentSessionToken(token);
}

const DEFAULT_ALLOWED_STUDENT_EMAILS = ['btech10148.25@bitmesra.ac.in'];

/**
 * Returns the email allowlist, or null when open to all valid BIT Mesra student IDs
 * (set STUDENT_ALLOWLIST_EMAILS=* in env to open to everyone).
 */
export function getAllowedStudentEmails(): string[] | null {
  const raw = process.env.STUDENT_ALLOWLIST_EMAILS?.trim();
  if (raw === '*') return null;
  if (raw) {
    return raw
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
  }
  return DEFAULT_ALLOWED_STUDENT_EMAILS;
}

export function isStudentEmailAllowed(email: string): boolean {
  const allowlist = getAllowedStudentEmails();
  if (!allowlist) return true;
  return allowlist.includes(email.trim().toLowerCase());
}

export function resolveRequestOrigin(request: Request): string {
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const fwdProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim();
  if (fwdHost) {
    return `${fwdProto || 'https'}://${fwdHost}`;
  }
  return new URL(request.url).origin;
}
