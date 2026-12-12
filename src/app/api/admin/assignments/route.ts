import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import {
  createAssignment,
  deleteAssignment,
  listAllSubmissions,
  listAssignments,
  logAdminAction,
  updateAssignment,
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
      { assignments: [], submissions: [], mongoConfigured: false },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const [assignments, submissions] = await Promise.all([
      listAssignments({ includeUnpublished: true }),
      listAllSubmissions(),
    ]);
    return NextResponse.json(
      { assignments, submissions, mongoConfigured: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load assignments.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const assignment = await createAssignment(body);
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'ASSIGNMENT_CREATED',
      target: assignment.title,
      details: `Track: ${assignment.moduleKey} · Max Marks: ${assignment.maxMarks}${assignment.dueDate ? ` · Due: ${assignment.dueDate}` : ''}`,
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true, assignment }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to create assignment.';
    return NextResponse.json({ error: message }, { status: 400 });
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

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!id) {
    return NextResponse.json({ error: 'Assignment id is required.' }, { status: 400 });
  }

  try {
    const assignment = await updateAssignment(id, body);
    if (!assignment) {
      return NextResponse.json({ error: 'Assignment not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'ASSIGNMENT_UPDATED',
      target: assignment.title,
      details: `Published: ${assignment.published ? 'Yes' : 'Draft'} · Track: ${assignment.moduleKey} · Max Marks: ${assignment.maxMarks}`,
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true, assignment }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update assignment.';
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
      { error: 'Only the Super Admin can delete assignments.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  let id = searchParams.get('id')?.trim() ?? '';
  if (!id) {
    try {
      const body = (await request.json()) as { id?: unknown };
      if (typeof body.id === 'string') id = body.id.trim();
    } catch {
      // Ignore missing body
    }
  }

  if (!id) {
    return NextResponse.json({ error: 'Assignment id is required.' }, { status: 400 });
  }

  try {
    const deleted = await deleteAssignment(id);
    if (!deleted) {
      return NextResponse.json({ error: 'Assignment not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'ASSIGNMENT_DELETED',
      target: id,
      details: 'Permanently deleted assignment and its submissions',
      ip: getRequestIp(request),
    });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to delete assignment.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
