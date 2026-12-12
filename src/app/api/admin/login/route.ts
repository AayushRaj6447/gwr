import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  clearFailedAttempts,
  createSessionToken,
  getRequestIp,
  isAuthConfigured,
  recordFailedAttempt,
  SESSION_COOKIE_NAME,
  verifyAdminCredentials,
  verifySameOrigin,
} from '@/lib/adminAuth';
import { logAdminAction } from '@/lib/clubStore';

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          'Server admin credentials are not configured. Set ADMIN_PASSWORD_HASH and AUTH_SECRET in environment variables.',
      },
      { status: 503 }
    );
  }

  const ip = getRequestIp(request);
  const rate = await checkRateLimit(ip);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Too many failed attempts. Try again in ${rate.retryAfterSec} seconds.` },
      {
        status: 429,
        headers: { 'Retry-After': String(rate.retryAfterSec) },
      }
    );
  }

  let username = '';
  let password = '';
  try {
    const body = (await request.json()) as { username?: unknown; password?: unknown };
    username = typeof body.username === 'string' ? body.username : '';
    password = typeof body.password === 'string' ? body.password : '';
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }

  if (!username || !password) {
    return NextResponse.json({ error: 'Username and password are required.' }, { status: 400 });
  }

  const valid = verifyAdminCredentials(username, password);
  if (!valid) {
    await recordFailedAttempt(ip);
    await logAdminAction({
      actor: username.trim() || 'unknown',
      actorRole: 'superadmin',
      action: 'ADMIN_LOGIN_FAILED',
      target: 'portal-auth',
      details: 'Invalid Super Admin credentials attempted',
      ip,
    });
    return NextResponse.json({ error: 'Invalid username or password.' }, { status: 401 });
  }

  await clearFailedAttempts(ip);
  const cleanUser = username.trim();
  const { token, exp } = createSessionToken(cleanUser, { role: 'superadmin' });
  await logAdminAction({
    actor: cleanUser,
    actorRole: 'superadmin',
    action: 'ADMIN_LOGIN',
    target: 'portal-auth',
    details: 'Super Admin signed in',
    ip,
  });

  const response = NextResponse.json({ ok: true, user: cleanUser, exp }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 8,
  });
  return response;
}
