import { NextResponse } from 'next/server';
import {
  getRequestIp,
  getServerAdminSession,
  SESSION_COOKIE_NAME,
  verifySameOrigin,
} from '@/lib/adminAuth';
import { logAdminAction } from '@/lib/clubStore';

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const session = await getServerAdminSession();
  if (session) {
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'ADMIN_LOGOUT',
      target: 'portal-auth',
      details: `${session.role === 'superadmin' ? 'Super Admin' : 'Co-Admin'} signed out`,
      ip: getRequestIp(request),
    });
  }

  const response = NextResponse.json({ ok: true }, { status: 200 });
  response.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
