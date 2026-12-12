import crypto from 'node:crypto';
import React from 'react';
import { notFound } from 'next/navigation';
import { getServerAdminSession, isAuthConfigured } from '@/lib/adminAuth';
import {
  getAdminProfile,
  getAtlasStorageStats,
  getClubSettings,
  isAuthorizedCoAdmin,
  listAllStudents,
  listAllSubmissions,
  listAllTeams,
  listAllowedRolls,
  listAssignments,
  listAuditLogs,
  listCoAdmins,
} from '@/lib/clubStore';
import type {
  AdminProfile,
  AllowedRollEntry,
  AssignmentSubmission,
  AtlasStorageStats,
  AuditLogEntry,
  ClubAssignment,
  ClubSettings,
  ClubTeam,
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
  const stillAuthorized =
    session &&
    (session.role === 'superadmin' ||
      (session.email ? await isAuthorizedCoAdmin(session.email) : false));
  if (!session || !stillAuthorized) {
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

  const defaultSettings: ClubSettings = {
    restrictToRoster: true,
    maxTeamSize: 4,
    allowStudentTeamCreation: false,
    updatedAt: new Date(0).toISOString(),
  };

  const [notesState, repoInfo, initialCoAdmins, initialAdminProfile, clubData] = await Promise.all([
    loadNotesState({ fresh: true }),
    Promise.resolve(getNotesRepoInfo()),
    listCoAdmins().catch(() => [] as CoAdminAccount[]),
    getAdminProfile(session),
    mongoConfigured
      ? Promise.all([
          listAllStudents().catch(() => [] as StudentProfile[]),
          listAssignments({ includeUnpublished: true }).catch(() => [] as ClubAssignment[]),
          listAllSubmissions().catch(() => [] as AssignmentSubmission[]),
          session.role === 'superadmin'
            ? listAuditLogs(250).catch(() => [] as AuditLogEntry[])
            : Promise.resolve([] as AuditLogEntry[]),
          getClubSettings().catch(() => defaultSettings),
          listAllowedRolls().catch(() => [] as AllowedRollEntry[]),
          listAllTeams().catch(() => [] as ClubTeam[]),
          getAtlasStorageStats().catch(() => null as AtlasStorageStats | null),
        ])
      : Promise.resolve([[], [], [], [], defaultSettings, [], [], null] as [
          StudentProfile[],
          ClubAssignment[],
          AssignmentSubmission[],
          AuditLogEntry[],
          ClubSettings,
          AllowedRollEntry[],
          ClubTeam[],
          AtlasStorageStats | null,
        ]),
  ]);

  const [
    initialStudents,
    initialAssignments,
    initialSubmissions,
    initialAuditLogs,
    initialSettings,
    initialAllowedRolls,
    initialTeams,
    initialStorageStats,
  ] = clubData;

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
      initialSettings={initialSettings}
      initialAllowedRolls={initialAllowedRolls}
      initialTeams={initialTeams}
      initialStorageStats={initialStorageStats}
      initialAdminProfile={initialAdminProfile as AdminProfile}
    />
  );
}
