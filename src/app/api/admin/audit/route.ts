import { NextResponse } from 'next/server';
import { getServerAdminSession } from '@/lib/adminAuth';
import { listAuditLogs } from '@/lib/clubStore';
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
    const logs = await listAuditLogs(250);
    return NextResponse.json(
      { logs, mongoConfigured: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load audit logs.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
