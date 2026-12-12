import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import { logAdminAction, reviewSubmission } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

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

  let body: { id?: unknown; score?: unknown; feedback?: unknown; status?: unknown };
  try {
    body = (await request.json()) as {
      id?: unknown;
      score?: unknown;
      feedback?: unknown;
      status?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ error: 'Submission id is required.' }, { status: 400 });
  }

  try {
    const submission = await reviewSubmission(id, body);
    if (!submission) {
      return NextResponse.json({ error: 'Submission not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'SUBMISSION_GRADED',
      target: `${submission.studentName} (${submission.studentRoll})`,
      details: `Assignment: ${submission.assignmentId} · Status: ${submission.status} · Score: ${submission.score ?? '—'}${submission.feedback ? ` · Feedback: "${submission.feedback}"` : ''}`,
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true, submission }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to review submission.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
