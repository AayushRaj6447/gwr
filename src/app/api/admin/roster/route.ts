import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import {
  addAllowedRolls,
  getClubSettings,
  listAllowedRolls,
  logAdminAction,
  removeAllowedRoll,
  updateClubSettings,
} from '@/lib/clubStore';
import { buildBitMesraEmail, parseBitMesraEmail } from '@/lib/clubTypes';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json(
      { settings: await getClubSettings(), allowedRolls: [], mongoConfigured: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const [settings, allowedRolls] = await Promise.all([
    getClubSettings(),
    listAllowedRolls(),
  ]);
  return NextResponse.json(
    { settings, allowedRolls, mongoConfigured: true },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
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
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const settings = await updateClubSettings(body);
  await logAdminAction({
    actor: session.sub,
    actorRole: session.role,
    action: 'CLUB_SETTINGS_UPDATED',
    target: 'club_settings',
    details: `RosterOnly: ${settings.restrictToRoster} · MaxTeamSize: ${settings.maxTeamSize} · AllowTeamCreate: ${settings.allowStudentTeamCreation}`,
    ip: getRequestIp(request),
  });
  return NextResponse.json({ ok: true, settings }, { status: 200 });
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
    roll?: unknown;
    batch?: unknown;
    bulkText?: unknown;
    defaultBatch?: unknown;
    note?: unknown;
  };
  try {
    body = (await request.json()) as {
      roll?: unknown;
      batch?: unknown;
      bulkText?: unknown;
      defaultBatch?: unknown;
      note?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const singleRoll = typeof body.roll === 'string' ? body.roll.trim() : '';
  const bulkText = typeof body.bulkText === 'string' ? body.bulkText : singleRoll;
  const rawBatch =
    typeof body.batch === 'string' && body.batch.trim()
      ? body.batch.trim()
      : typeof body.defaultBatch === 'string' && body.defaultBatch.trim()
        ? body.defaultBatch.trim()
        : '25';
  const defaultBatch = rawBatch;
  const note = typeof body.note === 'string' ? body.note.trim() : '';

  const tokens = bulkText
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const entries: Array<{ email: string; note?: string }> = [];
  for (const tok of tokens) {
    const direct = parseBitMesraEmail(tok);
    if (direct) {
      entries.push({ email: direct.email, note });
      continue;
    }
    const built = buildBitMesraEmail(tok, defaultBatch);
    if (built) {
      entries.push({ email: built.email, note });
    }
  }

  if (entries.length === 0) {
    return NextResponse.json(
      {
        error:
          'No valid roll numbers (3–6 digits) or btechXXX.2X@bitmesra.ac.in emails found.',
      },
      { status: 400 }
    );
  }

  const result = await addAllowedRolls(entries, session.sub);
  await logAdminAction({
    actor: session.sub,
    actorRole: session.role,
    action: 'ROSTER_ROLLS_ADDED',
    target: `${entries.length} roll(s)`,
    details: `Added ${result.addedCount} new roll(s) to ROBOLUTION allowlist (batch '${defaultBatch})`,
    ip: getRequestIp(request),
  });

  return NextResponse.json(
    { ok: true, addedCount: result.addedCount, list: result.list, allowedRolls: result.list },
    { status: 201 }
  );
}

export async function DELETE(request: Request) {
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

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() ?? '';
  if (!id) {
    return NextResponse.json({ error: 'Roll entry id is required.' }, { status: 400 });
  }

  const removed = await removeAllowedRoll(id);
  if (!removed) {
    return NextResponse.json({ error: 'Roster entry not found.' }, { status: 404 });
  }

  await logAdminAction({
    actor: session.sub,
    actorRole: session.role,
    action: 'ROSTER_ROLL_REMOVED',
    target: id,
    details: 'Removed roll entry from ROBOLUTION login allowlist',
    ip: getRequestIp(request),
  });

  return NextResponse.json({ ok: true, allowedRolls: await listAllowedRolls() }, { status: 200 });
}
