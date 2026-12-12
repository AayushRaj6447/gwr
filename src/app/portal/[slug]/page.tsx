import crypto from 'node:crypto';
import React from 'react';
import { notFound } from 'next/navigation';
import { getServerAdminSession, isAuthConfigured } from '@/lib/adminAuth';
import {
  listAllStudents,
  listAllSubmissions,
  listAssignments,
  listAuditLogs,
  listCoAdmins,
} from '@/lib/clubStore';
import type {
  AssignmentSubmission,
  AuditLogEntry,
  ClubAssignment,
  CoAdminAccount,
  StudentProfile,
} from '@/lib/clubTypes';
import { isMongoConfigured } from '@/lib/mongodb';
import { getNotesRepoInfo, loadNotesState } from '@/lib/notesStore';
import { isGoogleOAuthConfigured } from '@/lib/studentAuth';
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
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ adminError?: string; attempted?: string }>;
}) {
  const { slug } = await params;
  const expectedSlug = process.env.ADMIN_PORTAL_SLUG?.trim() || DEFAULT_PORTAL_SLUG;

  if (!matchesPortalSlug(slug, expectedSlug)) {
    notFound();
  }

  const portalPath = `/portal/${expectedSlug}`;
  const session = await getServerAdminSession();
  if (!session) {
    const query = await searchParams;
    return (
      <AdminLoginForm
        authConfigured={isAuthConfigured()}
        portalPath={portalPath}
        googleOAuthConfigured={isGoogleOAuthConfigured()}
        adminError={query.adminError}
        attemptedEmail={query.attempted}
      />
    );
  }

  const upstashEnabled = Boolean(
    process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim()
  );
  const mongoConfigured = isMongoConfigured();

  const [notesState, repoInfo, initialCoAdmins, clubData] = await Promise.all([
    loadNotesState({ fresh: true }),
    Promise.resolve(getNotesRepoInfo()),
    listCoAdmins().catch(() => [] as CoAdminAccount[]),
    mongoConfigured
      ? Promise.all([
          listAllStudents().catch(() => []),
          listAssignments({ includeUnpublished: true }).catch(() => []),
          listAllSubmissions().catch(() => []),
          session.role === 'superadmin' ? listAuditLogs(250).catch(() => []) : Promise.resolve([]),
        ])
      : Promise.resolve([[], [], [], []] as [
          StudentProfile[],
          ClubAssignment[],
          AssignmentSubmission[],
          AuditLogEntry[],
        ]),
  ]);

  const [initialStudents, initialAssignments, initialSubmissions, initialAuditLogs] = clubData;

  return (
    <AdminDashboard
      username={session.sub}
      adminRole={session.role}
      expiresAtIso={new Date(session.exp * 1000).toUTCString()}
      upstashEnabled={upstashEnabled}
      mongoConfigured={mongoConfigured}
      portalPath={portalPath}
      initialDecks={notesState.decks}
      initialMetadata={notesState.metadata}
      repoInfo={repoInfo}
      initialDiscoverySource={notesState.discoverySource}
      initialGithubError={notesState.githubError}
      initialStudents={initialStudents}
      initialAssignments={initialAssignments}
      initialSubmissions={initialSubmissions}
      initialCoAdmins={initialCoAdmins}
      initialAuditLogs={initialAuditLogs}
    />
  );
}
