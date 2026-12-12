import { NextResponse } from 'next/server';
import { getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import { clearAuditLogs, getAtlasStorageStats, listAuditLogs } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (session.role !== 'superadmin') {
    return NextResponse.json(
      { error: 'Only the Super Admin can view the activity audit log.' },
      { status: 403 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { logs: [], mongoConfigured: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [logs, storageStats] = await Promise.all([listAuditLogs(250), getAtlasStorageStats()]);
    return NextResponse.json(
      { logs, storageStats, mongoConfigured: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load audit logs.';
    return NextResponse.json({ error: message }, { status: 500 });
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
      { error: 'Only the Super Admin can clear activity audit logs.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const daysParam = searchParams.get('olderThanDays');
  const olderThanDays = daysParam ? Number(daysParam) : undefined;

  try {
    const { deletedCount } = await clearAuditLogs(
      olderThanDays && Number.isFinite(olderThanDays) && olderThanDays > 0
        ? olderThanDays
        : undefined
    );
    const [logs, storageStats] = await Promise.all([listAuditLogs(250), getAtlasStorageStats()]);
    return NextResponse.json(
      { ok: true, deletedCount, logs, storageStats },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to clear audit logs.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
