import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import {
  createTeamForStudent,
  getClubSettings,
  getStudentByEmail,
  getTeamForStudent,
  joinTeamByCode,
  removeMemberFromTeam,
} from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';
import { getServerStudentSession } from '@/lib/studentAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerStudentSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  const [team, settings] = await Promise.all([
    getTeamForStudent(session.email),
    getClubSettings(),
  ]);
  return NextResponse.json({ team, settings }, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerStudentSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  let body: { action?: unknown; name?: unknown; track?: unknown; joinCode?: unknown };
  try {
    body = (await request.json()) as {
      action?: unknown;
      name?: unknown;
      track?: unknown;
      joinCode?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const student = await getStudentByEmail(session.email);
  if (!student) {
    return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
  }

  try {
    if (body.action === 'create') {
      const name = typeof body.name === 'string' ? body.name : '';
      const track =
        typeof body.track === 'string' && body.track.trim()
          ? body.track.trim().slice(0, 60)
          : student.clubTrack;
      const team = await createTeamForStudent({ name, track, student });
      return NextResponse.json({ ok: true, team }, { status: 201 });
    }

    if (body.action === 'join') {
      const joinCode = typeof body.joinCode === 'string' ? body.joinCode : '';
      const team = await joinTeamByCode({ joinCode, student });
      return NextResponse.json({ ok: true, team }, { status: 200 });
    }

    if (body.action === 'leave') {
      const current = await getTeamForStudent(student.email);
      if (current) {
        await removeMemberFromTeam(current.id, student.email);
      }
      return NextResponse.json({ ok: true, team: null }, { status: 200 });
    }

    return NextResponse.json({ error: 'Unsupported team action.' }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Team operation failed.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
