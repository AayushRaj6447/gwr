import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import { updateStudentProfile } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';
import { getServerStudentSession } from '@/lib/studentAuth';

export const dynamic = 'force-dynamic';

export async function PATCH(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const session = await getServerStudentSession();
  if (!session) {
    return NextResponse.json({ error: 'Sign in with your BIT Mesra account first.' }, { status: 401 });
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

  try {
    const student = await updateStudentProfile(session.email, body);
    if (!student) {
      return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, student }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update profile.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
