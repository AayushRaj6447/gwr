import { NextResponse } from 'next/server';
import { getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import { getNotesRepoInfo, loadNotesState, saveNotesMetadata } from '@/lib/notesStore';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const [state, repoInfo] = await Promise.all([
    loadNotesState({ fresh: true }),
    Promise.resolve(getNotesRepoInfo()),
  ]);

  return NextResponse.json(
    {
      decks: state.decks,
      metadata: state.metadata,
      repoInfo,
      discoverySource: state.discoverySource,
      githubError: state.githubError,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}

export async function PUT(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  let body: { items?: unknown };
  try {
    body = (await request.json()) as { items?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  if (!body || !body.items || typeof body.items !== 'object' || Array.isArray(body.items)) {
    return NextResponse.json({ error: 'Request must include an items object.' }, { status: 400 });
  }

  try {
    const saved = await saveNotesMetadata(body.items as Record<string, unknown>);
    const state = await loadNotesState({ fresh: true });
    return NextResponse.json(
      {
        ok: true,
        savedTo: saved.savedTo,
        count: saved.count,
        commitSha: saved.commitSha,
        decks: state.decks,
        metadata: state.metadata,
        discoverySource: state.discoverySource,
      },
      { status: 200 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to save metadata.';
    const status = message.includes('GITHUB_TOKEN is not configured') ? 503 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
