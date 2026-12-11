import { NextResponse } from 'next/server';
import { getServerAdminSession } from '@/lib/adminAuth';
import { listAllStudents, listAllSubmissions } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { students: [], submissionsCountByEmail: {}, mongoConfigured: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [students, submissions] = await Promise.all([
      listAllStudents(),
      listAllSubmissions(),
    ]);

    const submissionsCountByEmail: Record<string, number> = {};
    for (const sub of submissions) {
      submissionsCountByEmail[sub.studentEmail] =
        (submissionsCountByEmail[sub.studentEmail] || 0) + 1;
    }

    return NextResponse.json(
      { students, submissionsCountByEmail, mongoConfigured: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load students.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
