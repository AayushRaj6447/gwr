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
    action?: unknown;
    id?: unknown;
    teamId?: unknown;
    name?: unknown;
    track?: unknown;
    leaderEmail?: unknown;
    memberEmail?: unknown;
    addEmail?: unknown;
    removeEmail?: unknown;
  };
  try {
    body = (await request.json()) as {
      action?: unknown;
      id?: unknown;
      teamId?: unknown;
      name?: unknown;
      track?: unknown;
      leaderEmail?: unknown;
      memberEmail?: unknown;
      addEmail?: unknown;
      removeEmail?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const teamId =
    typeof body.id === 'string'
      ? body.id
      : typeof body.teamId === 'string'
        ? body.teamId
        : undefined;
  const action = typeof body.action === 'string' ? body.action : '';
  const addEmail =
    typeof body.addEmail === 'string'
      ? body.addEmail.trim()
      : action === 'removeMember'
        ? undefined
        : typeof body.memberEmail === 'string'
          ? body.memberEmail.trim()
          : typeof body.leaderEmail === 'string'
            ? body.leaderEmail.trim()
            : undefined;
  const removeEmail =
    typeof body.removeEmail === 'string'
      ? body.removeEmail.trim()
      : action === 'removeMember' && typeof body.memberEmail === 'string'
        ? body.memberEmail.trim()
        : undefined;

  try {
    const team = await adminCreateOrUpdateTeam({
      id: teamId,
      name: typeof body.name === 'string' ? body.name : undefined,
      track: typeof body.track === 'string' ? body.track.trim() : undefined,
      addEmail,
      removeEmail,
    });

    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: teamId ? 'TEAM_UPDATED' : 'TEAM_CREATED',
      target: team?.name ?? String(teamId ?? body.name ?? ''),
      details: addEmail
        ? `Added ${addEmail}`
        : removeEmail
          ? `Removed ${removeEmail}`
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
  const id = (searchParams.get('id') || searchParams.get('teamId') || '').trim();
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
