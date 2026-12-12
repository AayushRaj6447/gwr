import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import { logAdminAction } from '@/lib/clubStore';
import { resolveForumActor } from '@/lib/forumActor';
import {
  createForumReply,
  deleteForumThread,
  getForumThreadWithReplies,
  updateForumThread,
} from '@/lib/forumStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }
  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { threadId } = await params;
  const { searchParams } = new URL(request.url);
  const after = searchParams.get('after');

  const data = await getForumThreadWithReplies(threadId, {
    viewerTeamId: resolved.actor.teamId,
    isAdmin: resolved.isAdmin,
    afterIso: after,
  });
  if (!data) {
    return NextResponse.json({ error: 'Thread not found.' }, { status: 404 });
  }
  return NextResponse.json(data, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }
  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { threadId } = await params;
  let body: { body?: unknown; codeSnippet?: unknown };
  try {
    body = (await request.json()) as { body?: unknown; codeSnippet?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const reply = await createForumReply({
      threadId,
      body: typeof body.body === 'string' ? body.body : '',
      codeSnippet: typeof body.codeSnippet === 'string' ? body.codeSnippet : '',
      actor: resolved.actor,
    });
    return NextResponse.json({ ok: true, reply }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not post reply.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }
  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { threadId } = await params;
  let body: {
    resolved?: unknown;
    acceptedReplyId?: unknown;
    pinned?: unknown;
    locked?: unknown;
  };
  try {
    body = (await request.json()) as {
      resolved?: unknown;
      acceptedReplyId?: unknown;
      pinned?: unknown;
      locked?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const thread = await updateForumThread({
      threadId,
      resolved: typeof body.resolved === 'boolean' ? body.resolved : undefined,
      acceptedReplyId:
        body.acceptedReplyId === null || typeof body.acceptedReplyId === 'string'
          ? body.acceptedReplyId
          : undefined,
      pinned: typeof body.pinned === 'boolean' ? body.pinned : undefined,
      locked: typeof body.locked === 'boolean' ? body.locked : undefined,
      actorEmail: resolved.actor.email,
      isAdmin: resolved.isAdmin,
    });
    if (!thread) {
      return NextResponse.json({ error: 'Thread not found.' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, thread }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update thread.';
    return NextResponse.json({ error: message }, { status: 403 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ threadId: string }> }
) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }
  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { threadId } = await params;
  try {
    const deleted = await deleteForumThread({
      threadId,
      actorEmail: resolved.actor.email,
      isAdmin: resolved.isAdmin,
    });
    if (!deleted) {
      return NextResponse.json({ error: 'Thread not found.' }, { status: 404 });
    }
    if (resolved.isAdmin) {
      await logAdminAction({
        actor: resolved.actor.email,
        actorRole: resolved.actor.role === 'superadmin' ? 'superadmin' : 'coadmin',
        action: 'FORUM_THREAD_DELETED',
        target: threadId,
        details: 'Deleted forum thread',
      });
    }
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Forbidden.';
    return NextResponse.json({ error: message }, { status: 403 });
  }
}
