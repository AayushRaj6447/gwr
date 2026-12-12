import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import {
  deleteStudentByEmail,
  listAllStudents,
  listAllSubmissions,
  logAdminAction,
  updateStudentProfile,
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

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!email) {
    return NextResponse.json({ error: 'Student email is required.' }, { status: 400 });
  }

  try {
    const updated = await updateStudentProfile(email, body);
    if (!updated) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'STUDENT_UPDATED',
      target: updated.email,
      details: `Updated ${updated.name} (Roll ${updated.roll}) · Branch: ${updated.branch || '—'} · Track: ${updated.clubTrack} · Completed: ${updated.completedModules.length}/4`,
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true, student: updated }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update student.';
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
      { error: 'Only the Super Admin can delete student records.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const email = searchParams.get('email')?.trim().toLowerCase() ?? '';
  if (!email) {
    return NextResponse.json({ error: 'Student email is required.' }, { status: 400 });
  }

  try {
    const deleted = await deleteStudentByEmail(email);
    if (!deleted) {
      return NextResponse.json({ error: 'Student not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'STUDENT_DELETED',
      target: email,
      details: 'Permanently removed student profile and submissions',
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete student.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
