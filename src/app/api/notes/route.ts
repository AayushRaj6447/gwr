import { NextResponse } from 'next/server';
import { loadNotesState } from '@/lib/notesStore';
import { isNotesModuleKey } from '@/lib/notesTypes';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const moduleParam = searchParams.get('module');

  if (moduleParam && !isNotesModuleKey(moduleParam)) {
    return NextResponse.json({ error: 'Invalid module key.' }, { status: 400 });
  }

  const state = await loadNotesState();
  const visible = state.decks.filter(
    (deck) => !deck.hidden && (!moduleParam || deck.moduleKey === moduleParam)
  );

  return NextResponse.json(
    {
      decks: visible,
      discoverySource: state.discoverySource,
    },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
    }
  );
}
