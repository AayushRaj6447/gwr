import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { parseBitMesraEmail } from '@/lib/clubTypes';
import { upsertStudentFromGoogle } from '@/lib/clubStore';
import {
  createStudentSessionToken,
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  resolveRequestOrigin,
  STUDENT_SESSION_COOKIE_NAME,
} from '@/lib/studentAuth';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface GoogleUserInfo {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

function redirectWithError(origin: string, code: string, extra?: string) {
  const url = new URL('/', origin);
  url.searchParams.set('authError', code);
  if (extra) url.searchParams.set('attempted', extra);
  const res = NextResponse.redirect(url.toString());
  res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return res;
}

export async function GET(request: Request) {
  const origin = resolveRequestOrigin(request);

  if (!isGoogleOAuthConfigured() || !isMongoConfigured()) {
    return redirectWithError(origin, 'oauth_unconfigured');
  }

  const reqUrl = new URL(request.url);
  const oauthErr = reqUrl.searchParams.get('error');
  if (oauthErr) {
    return redirectWithError(origin, 'google_denied');
  }

  const code = reqUrl.searchParams.get('code') ?? '';
  const state = reqUrl.searchParams.get('state') ?? '';
  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value ?? '';

  if (!code || !state || !expectedState || state !== expectedState) {
    return redirectWithError(origin, 'invalid_state');
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: 'authorization_code',
      }),
      cache: 'no-store',
    });

    const tokenJson = (await tokenRes.json()) as GoogleTokenResponse;
    if (!tokenRes.ok || !tokenJson.access_token) {
      return redirectWithError(origin, 'token_exchange_failed');
    }

    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      cache: 'no-store',
    });
    const userInfo = (await userRes.json()) as GoogleUserInfo;

    if (!userRes.ok || !userInfo.email || !userInfo.email_verified || !userInfo.sub) {
      return redirectWithError(origin, 'unverified_email');
    }

    const parsed = parseBitMesraEmail(userInfo.email);
    if (!parsed) {
      return redirectWithError(origin, 'invalid_domain', userInfo.email);
    }

    const student = await upsertStudentFromGoogle({
      email: parsed.email,
      roll: parsed.roll,
      batch: parsed.batch,
      batchYear: parsed.batchYear,
      name: userInfo.name ?? '',
      avatarUrl: userInfo.picture ?? '',
      googleSub: userInfo.sub,
    });

    const { token } = createStudentSessionToken({
      id: student.id,
      email: student.email,
      roll: student.roll,
      batch: student.batch,
    });

    const response = NextResponse.redirect(`${origin}/?welcome=1`);
    response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
    response.cookies.set(STUDENT_SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return response;
  } catch {
    return redirectWithError(origin, 'server_error');
  }
}
