import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import { listAssignments } from '@/lib/clubStore';
import { resolveForumActor } from '@/lib/forumActor';
import { createForumThread, isForumChannel, listForumThreads } from '@/lib/forumStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Sign in to access the Doubt Forum.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const channel = searchParams.get('channel');
  const status = searchParams.get('status');
  const taskId = searchParams.get('taskId');

  const [threads, tasks] = await Promise.all([
    listForumThreads({
      channel,
      status,
      taskId,
      viewerTeamId: resolved.actor.teamId,
      isAdmin: resolved.isAdmin,
    }),
    listAssignments({ includeUnpublished: false }),
  ]);

  return NextResponse.json(
    {
      threads,
      tasks: tasks.map((t) => ({ id: t.id, title: t.title, moduleKey: t.moduleKey })),
      actor: {
        email: resolved.actor.email,
        role: resolved.actor.role,
        teamId: resolved.actor.teamId,
      },
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'Database is not configured.' }, { status: 503 });
  }

  const resolved = await resolveForumActor();
  if (!resolved) {
    return NextResponse.json({ error: 'Sign in to post a doubt.' }, { status: 401 });
  }

  let body: {
    title?: unknown;
    body?: unknown;
    codeSnippet?: unknown;
    channel?: unknown;
    taskId?: unknown;
  };
  try {
    body = (await request.json()) as {
      title?: unknown;
      body?: unknown;
      codeSnippet?: unknown;
      channel?: unknown;
      taskId?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const channel = isForumChannel(body.channel) ? body.channel : 'general';
    const thread = await createForumThread({
      title: typeof body.title === 'string' ? body.title : '',
      body: typeof body.body === 'string' ? body.body : '',
      codeSnippet: typeof body.codeSnippet === 'string' ? body.codeSnippet : '',
      channel,
      taskId: typeof body.taskId === 'string' ? body.taskId : null,
      actor: resolved.actor,
    });
    return NextResponse.json({ ok: true, thread }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Could not post doubt.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
