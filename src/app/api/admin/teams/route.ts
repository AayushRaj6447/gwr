import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import {
  adminCreateOrUpdateTeam,
  adminDeleteTeam,
  getClubSettings,
  listAllTeams,
  logAdminAction,
} from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';
import { isNotesModuleKey } from '@/lib/notesTypes';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json(
      { teams: [], settings: await getClubSettings(), mongoConfigured: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const [teams, settings] = await Promise.all([listAllTeams(), getClubSettings()]);
  return NextResponse.json(
    { teams, settings, mongoConfigured: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: {
    id?: unknown;
    name?: unknown;
    track?: unknown;
    addEmail?: unknown;
    removeEmail?: unknown;
  };
  try {
    body = (await request.json()) as {
      id?: unknown;
      name?: unknown;
      track?: unknown;
      addEmail?: unknown;
      removeEmail?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const team = await adminCreateOrUpdateTeam({
      id: typeof body.id === 'string' ? body.id : undefined,
      name: typeof body.name === 'string' ? body.name : undefined,
      track: isNotesModuleKey(body.track) ? body.track : undefined,
      addEmail: typeof body.addEmail === 'string' ? body.addEmail.trim() : undefined,
      removeEmail: typeof body.removeEmail === 'string' ? body.removeEmail.trim() : undefined,
    });

    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: body.id ? 'TEAM_UPDATED' : 'TEAM_CREATED',
      target: team?.name ?? String(body.id ?? body.name ?? ''),
      details: body.addEmail
        ? `Added ${String(body.addEmail)}`
        : body.removeEmail
          ? `Removed ${String(body.removeEmail)}`
          : 'Updated team configuration',
      ip: getRequestIp(request),
    });

    return NextResponse.json({ ok: true, team, teams: await listAllTeams() }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update team.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (session.role !== 'superadmin') {
    return NextResponse.json(
      { error: 'Only the Super Admin can delete teams.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() ?? '';
  if (!id) {
    return NextResponse.json({ error: 'Team id is required.' }, { status: 400 });
  }

  const deleted = await adminDeleteTeam(id);
  if (!deleted) {
    return NextResponse.json({ error: 'Team not found.' }, { status: 404 });
  }

  await logAdminAction({
    actor: session.sub,
    actorRole: session.role,
    action: 'TEAM_DELETED',
    target: id,
    details: 'Dissolved team and cleared member assignments',
    ip: getRequestIp(request),
  });

  return NextResponse.json({ ok: true, teams: await listAllTeams() }, { status: 200 });
}
