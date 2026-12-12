import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  isGoogleOAuthConfigured,
  OAUTH_STATE_COOKIE_NAME,
  resolveRequestOrigin,
} from '@/lib/studentAuth';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

function resolveSafePortalPath(rawPortal: string | null): string | null {
  if (!rawPortal) return null;
  const expectedSlug = process.env.ADMIN_PORTAL_SLUG?.trim() || 'robolution-ops-7x4m';
  const expectedPath = `/portal/${expectedSlug}`;
  return rawPortal === expectedPath ? expectedPath : null;
}

export async function GET(request: Request) {
  const origin = resolveRequestOrigin(request);
  const reqUrl = new URL(request.url);
  const intentParam = reqUrl.searchParams.get('intent');
  const portalPath = resolveSafePortalPath(reqUrl.searchParams.get('portal'));
  const intent: 'student' | 'coadmin' =
    intentParam === 'coadmin' && portalPath ? 'coadmin' : 'student';

  if (!isGoogleOAuthConfigured() || (intent === 'student' && !isMongoConfigured())) {
    const fallback = intent === 'coadmin' && portalPath ? portalPath : '/';
    return NextResponse.redirect(`${origin}${fallback}?authError=oauth_unconfigured`);
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!.trim();
  const redirectUri = `${origin}/api/auth/google/callback`;
  const state = crypto.randomBytes(24).toString('base64url');

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('hd', 'bitmesra.ac.in');
  authUrl.searchParams.set('prompt', 'select_account');
  authUrl.searchParams.set('state', state);

  const cookiePayload = JSON.stringify({
    state,
    intent,
    portalPath: portalPath ?? '',
  });

  const response = NextResponse.redirect(authUrl.toString());
  response.cookies.set(OAUTH_STATE_COOKIE_NAME, cookiePayload, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 10,
  });
  return response;
}
