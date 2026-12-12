import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import {
  getClubSettings,
  getStudentByEmail,
  getTeamForStudent,
  listAssignments,
  listSubmissionsForStudent,
  upsertSubmission,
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

  try {
    const [student, team, settings] = await Promise.all([
      getStudentByEmail(session.email),
      getTeamForStudent(session.email),
      getClubSettings(),
    ]);

    const [assignments, submissions] = await Promise.all([
      listAssignments({ includeUnpublished: false }),
      listSubmissionsForStudent(session.email, team?.id ?? student?.teamId ?? null),
    ]);

    return NextResponse.json(
      { assignments, submissions, team, settings },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json({ error: 'Failed to load tasks.' }, { status: 500 });
  }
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

  let body: {
    assignmentId?: unknown;
    submissionUrl?: unknown;
    notes?: unknown;
    attachmentName?: unknown;
    attachmentDataUrl?: unknown;
    clearAttachment?: unknown;
  };
  try {
    body = (await request.json()) as {
      assignmentId?: unknown;
      submissionUrl?: unknown;
      notes?: unknown;
      attachmentName?: unknown;
      attachmentDataUrl?: unknown;
      clearAttachment?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const assignmentId = typeof body.assignmentId === 'string' ? body.assignmentId.trim() : '';
  const submissionUrl = typeof body.submissionUrl === 'string' ? body.submissionUrl.trim() : '';
  const notes = typeof body.notes === 'string' ? body.notes : '';
  const attachmentName = typeof body.attachmentName === 'string' ? body.attachmentName : '';
  const attachmentDataUrl =
    typeof body.attachmentDataUrl === 'string' ? body.attachmentDataUrl : '';
  const clearAttachment = body.clearAttachment === true;

  try {
    const student = await getStudentByEmail(session.email);
    if (!student) {
      return NextResponse.json({ error: 'Student profile not found.' }, { status: 404 });
    }

    const submission = await upsertSubmission({
      assignmentId,
      student,
      submissionUrl,
      notes,
      attachmentName,
      attachmentDataUrl,
      clearAttachment,
    });
    return NextResponse.json({ ok: true, submission }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to submit task.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
