import React from 'react';
import { getServerAdminSession, isAuthConfigured } from '@/lib/adminAuth';
import { getNotesRepoInfo, loadNotesState } from '@/lib/notesStore';
import { AdminLoginForm } from '@/components/gateway/AdminLoginForm';
import { AdminDashboard } from '@/components/gateway/AdminDashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getServerAdminSession();

  if (!session) {
    return <AdminLoginForm authConfigured={isAuthConfigured()} />;
  }

  const upstashEnabled = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );

  const [notesState, repoInfo] = await Promise.all([
    loadNotesState({ fresh: true }),
    Promise.resolve(getNotesRepoInfo()),
  ]);

  return (
    <AdminDashboard
      username={session.sub}
      expiresAtIso={new Date(session.exp * 1000).toUTCString()}
      upstashEnabled={upstashEnabled}
      initialDecks={notesState.decks}
      initialMetadata={notesState.metadata}
      repoInfo={repoInfo}
      initialDiscoverySource={notesState.discoverySource}
      initialGithubError={notesState.githubError}
    />
  );
}
