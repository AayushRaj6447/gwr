import { NextResponse } from 'next/server';
import { getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import { getAdminProfile, logAdminAction, updateAdminProfile } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  const profile = await getAdminProfile(session);
  return NextResponse.json({ profile }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

export async function PATCH(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const profile = await updateAdminProfile(session, body);
  await logAdminAction({
    actor: session.email || session.sub,
    actorRole: session.role,
    action: 'ADMIN_PROFILE_UPDATED',
    target: profile.actorKey,
    details: `Updated admin profile (${profile.name})`,
  });

  return NextResponse.json({ ok: true, profile }, { status: 200 });
}
