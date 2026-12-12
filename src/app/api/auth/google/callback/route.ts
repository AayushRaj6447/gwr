import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createSessionToken, getRequestIp, SESSION_COOKIE_NAME } from '@/lib/adminAuth';
import { parseBitMesraEmail } from '@/lib/clubTypes';
import {
  isAuthorizedCoAdmin,
  logAdminAction,
  recordCoAdminLogin,
  upsertStudentFromGoogle,
} from '@/lib/clubStore';
import {
  createStudentSessionToken,
  isGoogleOAuthConfigured,
  isStudentEmailAllowed,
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

interface OAuthStatePayload {
  state: string;
  intent: 'student' | 'coadmin';
  portalPath: string;
}

function parseStateCookie(raw: string | undefined): OAuthStatePayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OAuthStatePayload>;
    if (typeof parsed.state !== 'string' || !parsed.state) return null;
    const expectedSlug = process.env.ADMIN_PORTAL_SLUG?.trim() || 'robolution-ops-7x4m';
    const expectedPortal = `/portal/${expectedSlug}`;
    const intent =
      parsed.intent === 'coadmin' && parsed.portalPath === expectedPortal ? 'coadmin' : 'student';
    return {
      state: parsed.state,
      intent,
      portalPath: intent === 'coadmin' ? expectedPortal : '',
    };
  } catch {
    return null;
  }
}

function redirectWithError(
  origin: string,
  targetPath: string,
  errorParamName: 'authError' | 'adminError',
  code: string,
  extra?: string
) {
  const url = new URL(targetPath, origin);
  url.searchParams.set(errorParamName, code);
  if (extra) url.searchParams.set('attempted', extra);
  const res = NextResponse.redirect(url.toString());
  res.cookies.delete(OAUTH_STATE_COOKIE_NAME);
  return res;
}

export async function GET(request: Request) {
  const origin = resolveRequestOrigin(request);
  const cookieStore = await cookies();
  const stateData = parseStateCookie(cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value);

  const isCoAdminFlow = stateData?.intent === 'coadmin';
  const targetPath = isCoAdminFlow ? stateData.portalPath : '/';
  const errorKey = isCoAdminFlow ? 'adminError' : 'authError';

  if (!isGoogleOAuthConfigured() || (!isCoAdminFlow && !isMongoConfigured())) {
    return redirectWithError(origin, targetPath, errorKey, 'oauth_unconfigured');
  }

  const reqUrl = new URL(request.url);
  if (reqUrl.searchParams.get('error')) {
    return redirectWithError(origin, targetPath, errorKey, 'google_denied');
  }

  const code = reqUrl.searchParams.get('code') ?? '';
  const state = reqUrl.searchParams.get('state') ?? '';

  if (!code || !state || !stateData || state !== stateData.state) {
    return redirectWithError(origin, targetPath, errorKey, 'invalid_state');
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
      return redirectWithError(origin, targetPath, errorKey, 'token_exchange_failed');
    }

    const userRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      cache: 'no-store',
    });
    const userInfo = (await userRes.json()) as GoogleUserInfo;

    if (!userRes.ok || !userInfo.email || !userInfo.email_verified || !userInfo.sub) {
      return redirectWithError(origin, targetPath, errorKey, 'unverified_email');
    }

    const parsed = parseBitMesraEmail(userInfo.email);
    if (!parsed) {
      return redirectWithError(origin, targetPath, errorKey, 'invalid_domain', userInfo.email);
    }

    if (isCoAdminFlow) {
      const allowed = await isAuthorizedCoAdmin(parsed.email);
      if (!allowed) {
        return redirectWithError(origin, targetPath, 'adminError', 'not_coadmin', parsed.email);
      }

      await recordCoAdminLogin({
        email: parsed.email,
        roll: parsed.roll,
        batch: parsed.batch,
        name: userInfo.name ?? '',
        avatarUrl: userInfo.picture ?? '',
      }).catch(() => undefined);

      const { token } = createSessionToken(parsed.email, {
        role: 'coadmin',
        email: parsed.email,
      });

      await logAdminAction({
        actor: parsed.email,
        actorRole: 'coadmin',
        action: 'COADMIN_LOGIN',
        target: 'portal-auth',
        details: `Co-Admin Roll ${parsed.roll} ('${parsed.batch}) signed in via Google`,
        ip: getRequestIp(request),
      });

      const response = NextResponse.redirect(`${origin}${stateData.portalPath}`);
      response.cookies.delete(OAUTH_STATE_COOKIE_NAME);
      response.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 8,
      });
      return response;
    }

    if (!isStudentEmailAllowed(parsed.email)) {
      return redirectWithError(origin, '/', 'authError', 'not_allowlisted', parsed.email);
    }

    const displayName =
      parsed.email === 'btech10148.25@bitmesra.ac.in'
        ? 'AAYUSH RAJ'
        : (userInfo.name ?? '');

    const student = await upsertStudentFromGoogle({
      email: parsed.email,
      roll: parsed.roll,
      batch: parsed.batch,
      batchYear: parsed.batchYear,
      name: displayName,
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
    return redirectWithError(origin, targetPath, errorKey, 'server_error');
  }
}
