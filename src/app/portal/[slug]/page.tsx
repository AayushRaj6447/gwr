import crypto from 'node:crypto';
import React from 'react';
import { notFound } from 'next/navigation';
import { getServerAdminSession, isAuthConfigured } from '@/lib/adminAuth';
import { listAllStudents, listAllSubmissions, listAssignments } from '@/lib/clubStore';
import type {
  AssignmentSubmission,
  ClubAssignment,
  StudentProfile,
} from '@/lib/clubTypes';
import { isMongoConfigured } from '@/lib/mongodb';
import { getNotesRepoInfo, loadNotesState } from '@/lib/notesStore';
import { AdminLoginForm } from '@/components/gateway/AdminLoginForm';
import { AdminDashboard } from '@/components/gateway/AdminDashboard';

export const dynamic = 'force-dynamic';

const DEFAULT_PORTAL_SLUG = 'robolution-ops-7x4m';

function matchesPortalSlug(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    crypto.timingSafeEqual(a, a);
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export default async function SecretAdminPortalPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const expectedSlug = process.env.ADMIN_PORTAL_SLUG?.trim() || DEFAULT_PORTAL_SLUG;

  if (!matchesPortalSlug(slug, expectedSlug)) {
    notFound();
  }

  const session = await getServerAdminSession();
  if (!session) {
    return <AdminLoginForm authConfigured={isAuthConfigured()} />;
  }

  const upstashEnabled = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const mongoConfigured = isMongoConfigured();

  const [notesState, repoInfo, clubData] = await Promise.all([
    loadNotesState({ fresh: true }),
    Promise.resolve(getNotesRepoInfo()),
    mongoConfigured
      ? Promise.all([
          listAllStudents().catch(() => []),
          listAssignments({ includeUnpublished: true }).catch(() => []),
          listAllSubmissions().catch(() => []),
        ])
      : Promise.resolve([[], [], []] as [
          StudentProfile[],
          ClubAssignment[],
          AssignmentSubmission[],
        ]),
  ]);

  const [initialStudents, initialAssignments, initialSubmissions] = clubData;

  return (
    <AdminDashboard
      username={session.sub}
      expiresAtIso={new Date(session.exp * 1000).toUTCString()}
      upstashEnabled={upstashEnabled}
      mongoConfigured={mongoConfigured}
      portalPath={`/portal/${expectedSlug}`}
      initialDecks={notesState.decks}
      initialMetadata={notesState.metadata}
      repoInfo={repoInfo}
      initialDiscoverySource={notesState.discoverySource}
      initialGithubError={notesState.githubError}
      initialStudents={initialStudents}
      initialAssignments={initialAssignments}
      initialSubmissions={initialSubmissions}
    />
  );
}
