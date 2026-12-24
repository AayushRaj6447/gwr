'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  GraduationCap,
  HardDrive,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  MessageSquare,
  Paperclip,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  Unlock,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { clearClientNotesCache } from './HandwrittenNotesSection';
import { DoubtForumView } from './DoubtForumView';
import { AdminProfileView } from './AdminProfileView';
import type { AdminRole } from '@/lib/adminAuth';
import {
  BIT_MESRA_BRANCHES,
  formatCategoryLabel,
  SUGGESTED_CLUB_CATEGORIES,
  type AdminProfile,
  type AllowedRollEntry,
  type AssignmentSubmission,
  type AtlasStorageStats,
  type AuditLogEntry,
  type ClubAssignment,
  type ClubSettings,
  type ClubTeam,
  type CoAdminAccount,
  type StudentProfile,
  type SubmissionFormat,
  type SubmissionStatus,
  type TaskMode,
} from '@/lib/clubTypes';
import {
  formatBytes,
  formatFileNameAsTitle,
  inferDeckFormat,
  NOTES_MODULES,
  type DeckFormat,
  type NoteDeckMetadata,
  type NotesMetadataFile,
  type NotesModuleKey,
  type NotesRepoInfo,
  type ResolvedNoteDeck,
} from '@/lib/notesTypes';

interface AdminDashboardProps {
  username: string;
  adminRole: AdminRole;
  expiresAtIso: string;
  upstashEnabled: boolean;
  mongoConfigured: boolean;
  portalPath: string;
  initialDecks: ResolvedNoteDeck[];
  initialMetadata: NotesMetadataFile;
  repoInfo: NotesRepoInfo;
  initialDiscoverySource: 'github' | 'local' | 'manifest';
  initialGithubError?: string;
  initialStudents: StudentProfile[];
  initialAssignments: ClubAssignment[];
  initialSubmissions: AssignmentSubmission[];
  initialCoAdmins: CoAdminAccount[];
  initialAuditLogs: AuditLogEntry[];
  initialSettings: ClubSettings;
  initialAllowedRolls: AllowedRollEntry[];
  initialTeams: ClubTeam[];
  initialStorageStats: AtlasStorageStats | null;
  initialAdminProfile: AdminProfile;
}

type AdminTab =
  | 'overview'
  | 'notes'
  | 'students'
  | 'roster'
  | 'assignments'
  | 'forum'
  | 'profile'
  | 'coadmins'
  | 'audit';

const VALID_ADMIN_TABS = new Set<AdminTab>([
  'overview',
  'notes',
  'students',
  'roster',
  'assignments',
  'forum',
  'profile',
  'coadmins',
  'audit',
]);

interface DraftDeckFields {
  title: string;
  subtitle: string;
  format: DeckFormat;
  slidesCount: string;
  order: string;
  previewImageUrl: string;
  hidden: boolean;
}

interface ReviewDraft {
  score: string;
  feedback: string;
  status: SubmissionStatus;
}

function toDraftMap(
  decks: ResolvedNoteDeck[],
  metadata: NotesMetadataFile
): Record<string, DraftDeckFields> {
  const map: Record<string, DraftDeckFields> = {};
  for (const deck of decks) {
    const meta = metadata.items[deck.id];
    map[deck.id] = {
      title: meta?.title ?? deck.title,
      subtitle: meta?.subtitle ?? '',
      format: meta?.format ?? deck.format,
      slidesCount:
        typeof (meta?.slidesCount ?? deck.slidesCount) === 'number'
          ? String(meta?.slidesCount ?? deck.slidesCount)
          : '',
      order: String(meta?.order ?? deck.order ?? 0),
      previewImageUrl: meta?.previewImageUrl ?? '',
      hidden: meta?.hidden ?? deck.hidden ?? false,
    };
  }
  return map;
}

function serializeDraftsToItems(
  decks: ResolvedNoteDeck[],
  drafts: Record<string, DraftDeckFields>,
  existingMetadata: NotesMetadataFile
): Record<string, NoteDeckMetadata> {
  const items: Record<string, NoteDeckMetadata> = { ...existingMetadata.items };

  for (const deck of decks) {
    const draft = drafts[deck.id];
    if (!draft) continue;

    const entry: NoteDeckMetadata = {};
    const titleTrimmed = draft.title.trim();
    if (titleTrimmed) entry.title = titleTrimmed;

    const subtitleTrimmed = draft.subtitle.trim();
    if (subtitleTrimmed) entry.subtitle = subtitleTrimmed;

    entry.format = draft.format;

    const slidesNum = Number(draft.slidesCount.trim());
    if (draft.slidesCount.trim() && Number.isFinite(slidesNum) && slidesNum > 0) {
      entry.slidesCount = Math.floor(slidesNum);
    }

    const orderNum = Number(draft.order.trim());
    if (draft.order.trim() !== '' && Number.isFinite(orderNum)) {
      entry.order = Math.floor(orderNum);
    } else {
      entry.order = 0;
    }

    const previewTrimmed = draft.previewImageUrl.trim();
    if (previewTrimmed) entry.previewImageUrl = previewTrimmed;

    entry.hidden = draft.hidden;
    items[deck.id] = entry;
  }

  return items;
}

function toReviewDraftMap(subs: AssignmentSubmission[]): Record<string, ReviewDraft> {
  const map: Record<string, ReviewDraft> = {};
  for (const sub of subs) {
    map[sub.id] = {
      score: sub.score !== null ? String(sub.score) : '',
      feedback: sub.feedback,
      status: sub.status,
    };
  }
  return map;
}

export function AdminDashboard({
  username,
  adminRole,
  expiresAtIso,
  upstashEnabled,
  mongoConfigured,
  portalPath,
  initialDecks,
  initialMetadata,
  repoInfo,
  initialDiscoverySource,
  initialGithubError,
  initialStudents,
  initialAssignments,
  initialSubmissions,
  initialCoAdmins,
  initialAuditLogs,
  initialSettings,
  initialAllowedRolls,
  initialTeams,
  initialStorageStats,
  initialAdminProfile,
}: AdminDashboardProps) {
  const isSuperAdmin = adminRole === 'superadmin';
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [adminProfile, setAdminProfile] = useState<AdminProfile>(initialAdminProfile);
  const activeTabRef = useRef<AdminTab>('overview');

  const navigateTab = useCallback(
    (nextTab: AdminTab) => {
      if (!isSuperAdmin && (nextTab === 'coadmins' || nextTab === 'audit')) return;
      if (nextTab === activeTabRef.current) return;
      activeTabRef.current = nextTab;
      setActiveTab(nextTab);
      if (typeof window !== 'undefined') {
        window.history.pushState({ __gwrAdminTab: nextTab }, '', `#${nextTab}`);
      }
    },
    [isSuperAdmin]
  );

  useEffect(() => {
    const rawHash = window.location.hash.replace(/^#\/?/, '') as AdminTab;
    const initialTab: AdminTab =
      VALID_ADMIN_TABS.has(rawHash) &&
      (isSuperAdmin || (rawHash !== 'coadmins' && rawHash !== 'audit'))
        ? rawHash
        : 'overview';
    activeTabRef.current = initialTab;
    window.history.replaceState(
      { __gwrAdminTab: initialTab },
      '',
      `${window.location.pathname}#${initialTab}`
    );
    if (initialTab !== 'overview') {
      Promise.resolve().then(() => setActiveTab(initialTab));
    }

    const onPopState = (e: PopStateEvent) => {
      const stateTab = (e.state as { __gwrAdminTab?: AdminTab } | null)?.__gwrAdminTab;
      const hashTab = window.location.hash.replace(/^#\/?/, '') as AdminTab;
      const target =
        stateTab && VALID_ADMIN_TABS.has(stateTab)
          ? stateTab
          : VALID_ADMIN_TABS.has(hashTab)
            ? hashTab
            : 'overview';
      const safeTarget =
        !isSuperAdmin && (target === 'coadmins' || target === 'audit') ? 'overview' : target;
      activeTabRef.current = safeTarget;
      setActiveTab(safeTarget);
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isSuperAdmin]);

  // Notes state
  const [decks, setDecks] = useState<ResolvedNoteDeck[]>(initialDecks);
  const [metadata, setMetadata] = useState<NotesMetadataFile>(initialMetadata);
  const [drafts, setDrafts] = useState<Record<string, DraftDeckFields>>(() =>
    toDraftMap(initialDecks, initialMetadata)
  );
  const [baselineJson, setBaselineJson] = useState<string>(() =>
    JSON.stringify(toDraftMap(initialDecks, initialMetadata))
  );
  const [discoverySource, setDiscoverySource] = useState(initialDiscoverySource);
  const [githubError, setGithubError] = useState<string | undefined>(initialGithubError);
  const [selectedModule, setSelectedModule] = useState<'all' | NotesModuleKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Students roster & edit state
  const [students, setStudents] = useState<StudentProfile[]>(initialStudents);
  const [studentSearch, setStudentSearch] = useState('');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [studentMsg, setStudentMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Assignments & grading state
  const [assignments, setAssignments] = useState<ClubAssignment[]>(initialAssignments);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>(initialSubmissions);
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, ReviewDraft>>(() =>
    toReviewDraftMap(initialSubmissions)
  );
  const [editingAssignment, setEditingAssignment] = useState<ClubAssignment | null>(null);
  const [savingAssignmentEdit, setSavingAssignmentEdit] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newModule, setNewModule] = useState<string>('General');
  const [newTaskMode, setNewTaskMode] = useState<TaskMode>('individual');
  const [newSubmissionFormat, setNewSubmissionFormat] = useState<SubmissionFormat>('any');
  const [newDueDate, setNewDueDate] = useState('');
  const [newMaxMarks, setNewMaxMarks] = useState('100');
  const [newResourceUrl, setNewResourceUrl] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [creatingAssignment, setCreatingAssignment] = useState(false);
  const [assignmentMsg, setAssignmentMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);

  // Roster Allowlist, Club Settings, Teams & Atlas Storage state
  const [clubSettings, setClubSettings] = useState<ClubSettings>(initialSettings);
  const [allowedRolls, setAllowedRolls] = useState<AllowedRollEntry[]>(initialAllowedRolls);
  const [teams, setTeams] = useState<ClubTeam[]>(initialTeams);
  const [storageStats, setStorageStats] = useState<AtlasStorageStats | null>(initialStorageStats);
  const [rollInput, setRollInput] = useState('');
  const [rollBatchInput, setRollBatchInput] = useState('25');
  const [rollNoteInput, setRollNoteInput] = useState('');
  const [bulkRollsInput, setBulkRollsInput] = useState('');
  const [savingRoster, setSavingRoster] = useState(false);
  const [rosterMsg, setRosterMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamTrack, setNewTeamTrack] = useState<string>('General');
  const [newTeamLeaderEmail, setNewTeamLeaderEmail] = useState('');
  const [addMemberInputs, setAddMemberInputs] = useState<Record<string, string>>({});
  const [savingTeam, setSavingTeam] = useState(false);
  const [teamMsg, setTeamMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Co-Admins state (Super Admin only)
  const [coAdmins, setCoAdmins] = useState<CoAdminAccount[]>(initialCoAdmins);
  const [newCoAdminEmail, setNewCoAdminEmail] = useState('');
  const [newCoAdminName, setNewCoAdminName] = useState('');
  const [savingCoAdmin, setSavingCoAdmin] = useState(false);
  const [coAdminMsg, setCoAdminMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // Audit Log state (Super Admin only)
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initialAuditLogs);
  const [auditRoleFilter, setAuditRoleFilter] = useState<'all' | 'superadmin' | 'coadmin'>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [clearingAudit, setClearingAudit] = useState(false);
  const [confirmClearAudit, setConfirmClearAudit] = useState(false);
  const [auditMsg, setAuditMsg] = useState<string | null>(null);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(drafts) !== baselineJson,
    [drafts, baselineJson]
  );

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return decks.filter((deck) => {
      if (selectedModule !== 'all' && deck.moduleKey !== selectedModule) return false;
      if (!q) return true;
      const draftTitle = drafts[deck.id]?.title ?? deck.title;
      return (
        deck.fileName.toLowerCase().includes(q) ||
        draftTitle.toLowerCase().includes(q) ||
        (drafts[deck.id]?.subtitle ?? '').toLowerCase().includes(q)
      );
    });
  }, [decks, selectedModule, searchQuery, drafts]);

  const availableBatches = useMemo(() => {
    const set = new Set(students.map((s) => s.batch).filter(Boolean));
    return Array.from(set).sort().reverse();
  }, [students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return students.filter((s) => {
      if (batchFilter !== 'all' && s.batch !== batchFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.roll.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.branch.toLowerCase().includes(q)
      );
    });
  }, [students, studentSearch, batchFilter]);

  const submissionsByEmail = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of submissions) {
      counts[sub.studentEmail] = (counts[sub.studentEmail] || 0) + 1;
    }
    return counts;
  }, [submissions]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return auditLogs.filter((log) => {
      if (auditRoleFilter !== 'all' && log.actorRole !== auditRoleFilter) return false;
      if (!q) return true;
      return (
        log.actor.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.target.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditRoleFilter, auditSearch]);

  const updateDraft = <K extends keyof DraftDeckFields>(
    id: string,
    field: K,
    value: DraftDeckFields[K]
  ) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return {
        ...prev,
        [id]: { ...current, [field]: value },
      };
    });
  };

  const resetDeckToFilenameDefault = (deck: ResolvedNoteDeck) => {
    setDrafts((prev) => ({
      ...prev,
      [deck.id]: {
        title: formatFileNameAsTitle(deck.fileName),
        subtitle: '',
        format: inferDeckFormat(deck.fileName),
        slidesCount: '',
        order: '0',
        previewImageUrl: '',
        hidden: false,
      },
    }));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/notes', { cache: 'no-store' });
      const data = (await res.json()) as {
        decks?: ResolvedNoteDeck[];
        metadata?: NotesMetadataFile;
        discoverySource?: 'github' | 'local' | 'manifest';
        githubError?: string;
        error?: string;
      };
      if (!res.ok || !data.decks || !data.metadata) {
        setStatusMessage({
          kind: 'error',
          text: data.error || 'Could not refresh files from GitHub.',
        });
        return;
      }

      const nextDrafts = toDraftMap(data.decks, data.metadata);
      setDecks(data.decks);
      setMetadata(data.metadata);
      setDrafts(nextDrafts);
      setBaselineJson(JSON.stringify(nextDrafts));
      if (data.discoverySource) setDiscoverySource(data.discoverySource);
      setGithubError(data.githubError);
      setStatusMessage({
        kind: 'success',
        text: `Synced ${data.decks.length} file(s) from ${data.discoverySource ?? 'repo'}.`,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Network error while refreshing files.' });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const items = serializeDraftsToItems(decks, drafts, metadata);
      const res = await fetch('/api/admin/notes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        savedTo?: 'github' | 'local';
        commitSha?: string;
        decks?: ResolvedNoteDeck[];
        metadata?: NotesMetadataFile;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setStatusMessage({
          kind: 'error',
          text: data.error || 'Failed to save metadata changes.',
        });
        return;
      }

      const nextDecks = data.decks ?? decks;
      const nextMeta = data.metadata ?? { version: 1 as const, items };
      clearClientNotesCache();
      const nextDrafts = toDraftMap(nextDecks, nextMeta);
      setDecks(nextDecks);
      setMetadata(nextMeta);
      setDrafts(nextDrafts);
      setBaselineJson(JSON.stringify(nextDrafts));

      setStatusMessage({
        kind: 'success',
        text:
          data.savedTo === 'github'
            ? `Saved to GitHub (${data.commitSha?.slice(0, 7) ?? 'committed'}). Website titles updated.`
            : 'Saved locally to public/notes/metadata.json.',
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Network error while saving metadata.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshStudents = async () => {
    setLoadingStudents(true);
    try {
      const res = await fetch('/api/admin/students', { cache: 'no-store' });
      const data = (await res.json()) as { students?: StudentProfile[] };
      if (res.ok && Array.isArray(data.students)) {
        setStudents(data.students);
      }
    } finally {
      setLoadingStudents(false);
    }
  };

  const handleSaveStudentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;
    setSavingStudent(true);
    setStudentMsg(null);
    try {
      const res = await fetch('/api/admin/students', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: editingStudent.email,
          name: editingStudent.name,
          branch: editingStudent.branch,
          clubTrack: editingStudent.clubTrack,
          githubUrl: editingStudent.githubUrl,
          linkedinUrl: editingStudent.linkedinUrl,
          phone: editingStudent.phone,
          bio: editingStudent.bio,
          completedModules: editingStudent.completedModules,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        student?: StudentProfile;
        error?: string;
      };
      if (!res.ok || !data.student) {
        setStudentMsg({ kind: 'error', text: data.error || 'Could not update student.' });
        return;
      }
      setStudents((prev) => prev.map((s) => (s.email === data.student!.email ? data.student! : s)));
      setEditingStudent(null);
      setStudentMsg({
        kind: 'success',
        text: `Updated ${data.student.name} (Roll ${data.student.roll}).`,
      });
    } catch {
      setStudentMsg({ kind: 'error', text: 'Network error while updating student.' });
    } finally {
      setSavingStudent(false);
    }
  };

  const handleDeleteStudent = async (st: StudentProfile) => {
    setStudentMsg(null);
    const res = await fetch(`/api/admin/students?email=${encodeURIComponent(st.email)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (res.ok && data.ok) {
      setStudents((prev) => prev.filter((s) => s.email !== st.email));
      if (editingStudent?.email === st.email) setEditingStudent(null);
      setStudentMsg({ kind: 'success', text: `Deleted student record ${st.email}.` });
    } else {
      setStudentMsg({ kind: 'error', text: data.error || 'Could not delete student.' });
    }
  };

  const handleSaveAssignmentEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssignment) return;
    setSavingAssignmentEdit(true);
    setAssignmentMsg(null);
    try {
      const res = await fetch('/api/admin/assignments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editingAssignment.id,
          title: editingAssignment.title,
          moduleKey: editingAssignment.moduleKey,
          taskMode: editingAssignment.taskMode,
          submissionFormat: editingAssignment.submissionFormat,
          dueDate: editingAssignment.dueDate,
          maxMarks: editingAssignment.maxMarks,
          resourceUrl: editingAssignment.resourceUrl,
          description: editingAssignment.description,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        assignment?: ClubAssignment;
        error?: string;
      };
      if (!res.ok || !data.assignment) {
        setAssignmentMsg({ kind: 'error', text: data.error || 'Failed to update assignment.' });
        return;
      }
      setAssignments((prev) =>
        prev.map((a) => (a.id === data.assignment!.id ? data.assignment! : a))
      );
      setEditingAssignment(null);
      setAssignmentMsg({ kind: 'success', text: `Updated "${data.assignment.title}".` });
    } catch {
      setAssignmentMsg({ kind: 'error', text: 'Network error while updating assignment.' });
    } finally {
      setSavingAssignmentEdit(false);
    }
  };

  const handleRefreshAuditLogs = async () => {
    setLoadingAudit(true);
    setAuditMsg(null);
    try {
      const res = await fetch('/api/admin/audit', { cache: 'no-store' });
      const data = (await res.json()) as {
        logs?: AuditLogEntry[];
        storageStats?: AtlasStorageStats | null;
      };
      if (res.ok && Array.isArray(data.logs)) {
        setAuditLogs(data.logs);
        if (data.storageStats !== undefined) setStorageStats(data.storageStats);
      }
    } finally {
      setLoadingAudit(false);
    }
  };

  const handleClearAuditLogs = async (olderThanDays?: number) => {
    setClearingAudit(true);
    setAuditMsg(null);
    try {
      const query = olderThanDays ? `?olderThanDays=${olderThanDays}` : '';
      const res = await fetch(`/api/admin/audit${query}`, { method: 'DELETE' });
      const data = (await res.json()) as {
        ok?: boolean;
        deletedCount?: number;
        logs?: AuditLogEntry[];
        storageStats?: AtlasStorageStats | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setAuditMsg(data.error || 'Could not clear logs.');
        return;
      }
      setAuditLogs(data.logs ?? []);
      if (data.storageStats !== undefined) setStorageStats(data.storageStats);
      setConfirmClearAudit(false);
      setAuditMsg(
        `Cleared ${data.deletedCount ?? 0} log entry${data.deletedCount === 1 ? '' : ' entries'} from MongoDB Atlas.`
      );
    } finally {
      setClearingAudit(false);
    }
  };

  const handleRefreshAssignments = async () => {
    const res = await fetch('/api/admin/assignments', { cache: 'no-store' });
    const data = (await res.json()) as {
      assignments?: ClubAssignment[];
      submissions?: AssignmentSubmission[];
    };
    if (res.ok && Array.isArray(data.assignments) && Array.isArray(data.submissions)) {
      setAssignments(data.assignments);
      setSubmissions(data.submissions);
      setReviewDrafts(toReviewDraftMap(data.submissions));
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) {
      setAssignmentMsg({ kind: 'error', text: 'Enter an assignment title.' });
      return;
    }
    setCreatingAssignment(true);
    setAssignmentMsg(null);
    try {
      const res = await fetch('/api/admin/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          moduleKey: newModule,
          taskMode: newTaskMode,
          submissionFormat: newSubmissionFormat,
          dueDate: newDueDate.trim(),
          maxMarks: Number(newMaxMarks) || 100,
          resourceUrl: newResourceUrl.trim(),
          description: newDescription.trim(),
          published: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        assignment?: ClubAssignment;
        error?: string;
      };
      if (!res.ok || !data.assignment) {
        setAssignmentMsg({ kind: 'error', text: data.error || 'Failed to create assignment.' });
        return;
      }
      setAssignments((prev) => [data.assignment!, ...prev]);
      setNewTitle('');
      setNewDueDate('');
      setNewResourceUrl('');
      setNewDescription('');
      setAssignmentMsg({ kind: 'success', text: `Published "${data.assignment.title}".` });
    } catch {
      setAssignmentMsg({ kind: 'error', text: 'Network error while creating assignment.' });
    } finally {
      setCreatingAssignment(false);
    }
  };

  const handleTogglePublished = async (assignment: ClubAssignment) => {
    const res = await fetch('/api/admin/assignments', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: assignment.id, published: !assignment.published }),
    });
    const data = (await res.json()) as { ok?: boolean; assignment?: ClubAssignment };
    if (res.ok && data.assignment) {
      setAssignments((prev) => prev.map((a) => (a.id === assignment.id ? data.assignment! : a)));
    }
  };

  const handleDeleteAssignment = async (id: string) => {
    const res = await fetch(`/api/admin/assignments?id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setAssignments((prev) => prev.filter((a) => a.id !== id));
      setSubmissions((prev) => prev.filter((s) => s.assignmentId !== id));
    }
  };

  const handleSaveReview = async (submissionId: string) => {
    const draft = reviewDrafts[submissionId];
    if (!draft) return;
    setSavingReviewId(submissionId);
    setAssignmentMsg(null);
    const trimmedScore = draft.score.trim();
    const numericScore = trimmedScore === '' ? null : Number(trimmedScore);
    const effectiveStatus: SubmissionStatus =
      draft.status === 'submitted' && (numericScore !== null || draft.feedback.trim().length > 0)
        ? 'reviewed'
        : draft.status;
    try {
      const res = await fetch('/api/admin/submissions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: submissionId,
          score: numericScore,
          feedback: draft.feedback,
          status: effectiveStatus,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        submission?: AssignmentSubmission;
        error?: string;
      };
      if (!res.ok || !data.submission) {
        setAssignmentMsg({ kind: 'error', text: data.error || 'Failed to save review.' });
        return;
      }
      setSubmissions((prev) => prev.map((s) => (s.id === submissionId ? data.submission! : s)));
      setReviewDrafts((prev) => ({
        ...prev,
        [submissionId]: {
          score: data.submission!.score !== null ? String(data.submission!.score) : '',
          feedback: data.submission!.feedback,
          status: data.submission!.status,
        },
      }));
      setAssignmentMsg({
        kind: 'success',
        text: `Saved grade/feedback for ${data.submission.studentName} (${data.submission.studentRoll}).`,
      });
    } catch {
      setAssignmentMsg({ kind: 'error', text: 'Network error while saving review.' });
    } finally {
      setSavingReviewId(null);
    }
  };

  const handleRefreshRosterAndStorage = async () => {
    setSavingRoster(true);
    setRosterMsg(null);
    try {
      const [rosterRes, teamsRes] = await Promise.all([
        fetch('/api/admin/roster', { cache: 'no-store' }),
        fetch('/api/admin/teams', { cache: 'no-store' }),
      ]);
      if (rosterRes.ok) {
        const rd = (await rosterRes.json()) as {
          settings?: ClubSettings;
          allowedRolls?: AllowedRollEntry[];
          storageStats?: AtlasStorageStats | null;
        };
        if (rd.settings) setClubSettings(rd.settings);
        if (Array.isArray(rd.allowedRolls)) setAllowedRolls(rd.allowedRolls);
        if (rd.storageStats !== undefined) setStorageStats(rd.storageStats);
      }
      if (teamsRes.ok) {
        const td = (await teamsRes.json()) as { teams?: ClubTeam[] };
        if (Array.isArray(td.teams)) setTeams(td.teams);
      }
    } finally {
      setSavingRoster(false);
    }
  };

  const handleUpdateClubSettings = async (patch: Partial<ClubSettings>) => {
    setSavingRoster(true);
    setRosterMsg(null);
    try {
      const res = await fetch('/api/admin/roster', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = (await res.json()) as { settings?: ClubSettings; error?: string };
      if (!res.ok || !data.settings) {
        setRosterMsg({ kind: 'error', text: data.error || 'Could not save club settings.' });
        return;
      }
      setClubSettings(data.settings);
      setRosterMsg({ kind: 'success', text: 'Club access & team settings updated.' });
    } catch {
      setRosterMsg({ kind: 'error', text: 'Network error while updating settings.' });
    } finally {
      setSavingRoster(false);
    }
  };

  const handleAddAllowedRoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rollInput.trim()) return;
    setSavingRoster(true);
    setRosterMsg(null);
    try {
      const res = await fetch('/api/admin/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roll: rollInput.trim(),
          batch: rollBatchInput.trim() || '25',
          note: rollNoteInput.trim(),
        }),
      });
      const data = (await res.json()) as {
        allowedRolls?: AllowedRollEntry[];
        addedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.allowedRolls) {
        setRosterMsg({ kind: 'error', text: data.error || 'Could not add roll number.' });
        return;
      }
      setAllowedRolls(data.allowedRolls);
      setRollInput('');
      setRollNoteInput('');
      setRosterMsg({ kind: 'success', text: 'Roll number added to ROBOLUTION roster.' });
    } finally {
      setSavingRoster(false);
    }
  };

  const handleBulkImportRolls = async () => {
    if (!bulkRollsInput.trim()) return;
    setSavingRoster(true);
    setRosterMsg(null);
    try {
      const res = await fetch('/api/admin/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bulkText: bulkRollsInput,
          defaultBatch: rollBatchInput.trim() || '25',
        }),
      });
      const data = (await res.json()) as {
        allowedRolls?: AllowedRollEntry[];
        addedCount?: number;
        error?: string;
      };
      if (!res.ok || !data.allowedRolls) {
        setRosterMsg({ kind: 'error', text: data.error || 'Bulk import failed.' });
        return;
      }
      setAllowedRolls(data.allowedRolls);
      setBulkRollsInput('');
      setRosterMsg({
        kind: 'success',
        text: `Imported ${data.addedCount ?? 0} roll numbers into ROBOLUTION allowlist.`,
      });
    } finally {
      setSavingRoster(false);
    }
  };

  const handleDeleteAllowedRoll = async (entry: AllowedRollEntry) => {
    setRosterMsg(null);
    const res = await fetch(`/api/admin/roster?id=${encodeURIComponent(entry.id)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { allowedRolls?: AllowedRollEntry[]; error?: string };
    if (res.ok && data.allowedRolls) {
      setAllowedRolls(data.allowedRolls);
    } else {
      setRosterMsg({ kind: 'error', text: data.error || 'Could not remove roll number.' });
    }
  };

  const handleAdminCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim() || !newTeamLeaderEmail.trim()) return;
    setSavingTeam(true);
    setTeamMsg(null);
    try {
      const res = await fetch('/api/admin/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'upsert',
          name: newTeamName.trim(),
          track: newTeamTrack,
          leaderEmail: newTeamLeaderEmail.trim(),
        }),
      });
      const data = (await res.json()) as { teams?: ClubTeam[]; error?: string };
      if (!res.ok || !data.teams) {
        setTeamMsg({ kind: 'error', text: data.error || 'Could not create team.' });
        return;
      }
      setTeams(data.teams);
      setNewTeamName('');
      setNewTeamLeaderEmail('');
      setTeamMsg({ kind: 'success', text: 'Team created successfully.' });
    } finally {
      setSavingTeam(false);
    }
  };

  const handleAdminAddTeamMember = async (teamId: string) => {
    const email = (addMemberInputs[teamId] ?? '').trim();
    if (!email) return;
    setSavingTeam(true);
    setTeamMsg(null);
    try {
      const res = await fetch('/api/admin/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'addMember', teamId, memberEmail: email }),
      });
      const data = (await res.json()) as { teams?: ClubTeam[]; error?: string };
      if (!res.ok || !data.teams) {
        setTeamMsg({ kind: 'error', text: data.error || 'Could not add member to team.' });
        return;
      }
      setTeams(data.teams);
      setAddMemberInputs((prev) => ({ ...prev, [teamId]: '' }));
    } finally {
      setSavingTeam(false);
    }
  };

  const handleAdminRemoveTeamMember = async (teamId: string, memberEmail: string) => {
    setSavingTeam(true);
    setTeamMsg(null);
    try {
      const res = await fetch('/api/admin/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'removeMember', teamId, memberEmail }),
      });
      const data = (await res.json()) as { teams?: ClubTeam[]; error?: string };
      if (res.ok && data.teams) {
        setTeams(data.teams);
      } else {
        setTeamMsg({ kind: 'error', text: data.error || 'Could not remove member.' });
      }
    } finally {
      setSavingTeam(false);
    }
  };

  const handleAdminDissolveTeam = async (teamId: string) => {
    setSavingTeam(true);
    setTeamMsg(null);
    try {
      const res = await fetch(`/api/admin/teams?teamId=${encodeURIComponent(teamId)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { teams?: ClubTeam[]; error?: string };
      if (res.ok && data.teams) {
        setTeams(data.teams);
        setTeamMsg({ kind: 'success', text: 'Team dissolved.' });
      } else {
        setTeamMsg({ kind: 'error', text: data.error || 'Could not dissolve team.' });
      }
    } finally {
      setSavingTeam(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    await fetch('/api/admin/logout', { method: 'POST' });
    router.refresh();
  };

  const handleAddCoAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCoAdminEmail.trim()) return;
    setSavingCoAdmin(true);
    setCoAdminMsg(null);
    try {
      const res = await fetch('/api/admin/coadmins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: newCoAdminEmail.trim(),
          name: newCoAdminName.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        coadmins?: CoAdminAccount[];
        error?: string;
      };
      if (!res.ok || !data.coadmins) {
        setCoAdminMsg({ kind: 'error', text: data.error || 'Could not add Co-Admin.' });
        return;
      }
      setCoAdmins(data.coadmins);
      setNewCoAdminEmail('');
      setNewCoAdminName('');
      setCoAdminMsg({ kind: 'success', text: 'Co-Admin added and activated.' });
    } catch {
      setCoAdminMsg({ kind: 'error', text: 'Network error while adding Co-Admin.' });
    } finally {
      setSavingCoAdmin(false);
    }
  };

  const handleDeleteCoAdmin = async (ca: CoAdminAccount) => {
    setCoAdminMsg(null);
    const res = await fetch(`/api/admin/coadmins?id=${encodeURIComponent(ca.id)}`, {
      method: 'DELETE',
    });
    const data = (await res.json()) as { coadmins?: CoAdminAccount[]; error?: string };
    if (res.ok && data.coadmins) {
      setCoAdmins(data.coadmins);
      setCoAdminMsg({
        kind: 'success',
        text: `Revoked Co-Admin access and removed ${ca.email} from the list.`,
      });
    } else {
      setCoAdminMsg({ kind: 'error', text: data.error || 'Could not revoke Co-Admin.' });
    }
  };

  const adminTabs: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    sub: string;
    icon: typeof LayoutDashboard;
  }> = [
    {
      id: 'overview',
      label: 'Dashboard',
      shortLabel: 'Home',
      sub: 'Overview & Storage',
      icon: LayoutDashboard,
    },
    {
      id: 'notes',
      label: 'Notes & PPTs',
      shortLabel: 'Notes',
      sub: `${decks.length} files`,
      icon: Presentation,
    },
    {
      id: 'students',
      label: 'ROBOLUTION Cadets',
      shortLabel: 'Cadets',
      sub: `${allowedRolls.length} allowed · ${students.length} joined`,
      icon: Users,
    },
    {
      id: 'roster',
      label: 'Teams',
      shortLabel: 'Teams',
      sub: `${teams.length} teams · max ${clubSettings.maxTeamSize}`,
      icon: UserCheck,
    },
    {
      id: 'assignments',
      label: 'Tasks & Grading',
      shortLabel: 'Tasks',
      sub: `${assignments.length} tasks · ${submissions.length} subs`,
      icon: ClipboardList,
    },
    {
      id: 'forum',
      label: 'Doubt Forum',
      shortLabel: 'Forum',
      sub: 'Mentor Q&A',
      icon: MessageSquare,
    },
    ...(isSuperAdmin
      ? [
          {
            id: 'coadmins' as AdminTab,
            label: 'Co-Admins',
            shortLabel: 'Co-Admins',
            sub: `${coAdmins.filter((c) => c.active).length} active`,
            icon: Shield,
          },
          {
            id: 'audit' as AdminTab,
            label: 'Activity Log',
            shortLabel: 'Audit',
            sub: `${auditLogs.length} events`,
            icon: History,
          },
        ]
      : []),
    {
      id: 'profile',
      label: 'Admin Profile',
      shortLabel: 'Profile',
      sub: adminProfile.name || username,
      icon: User,
    },
  ];

  const activeTabMeta = adminTabs.find((t) => t.id === activeTab);

  return (
    <div className="eyantra-bg h-screen w-screen overflow-hidden flex flex-col text-[#1C1917]">
      {/* Compact In-Theme Top Persistent Header */}
      <header className="h-[40px] shrink-0 bg-white/95 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#1C1917] transition shrink-0"
          >
            <ArrowLeft className="w-3 h-3 text-[#F26419]" />
            <span>Lab Home</span>
          </Link>
          <span className="eyantra-mono text-[10px] font-bold tracking-[0.1em] uppercase text-[#0D9488] truncate hidden sm:inline">
            {`${isSuperAdmin ? 'SUPER ADMIN' : 'CO-ADMIN'} // ${activeTabMeta?.label ?? 'Dashboard'}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => navigateTab('profile')}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#F0FDFA] hover:bg-[#0D9488] text-[#0D9488] hover:text-white border border-[#99F6E4] eyantra-mono text-[9.5px] font-bold uppercase transition cursor-pointer"
          >
            <ShieldCheck className="w-3 h-3" />
            <span className="max-w-[120px] truncate">{adminProfile.name || username}</span>
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleLogout()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#221D19] hover:bg-[#E53935] text-[#F5F0E8] eyantra-mono text-[10px] font-bold transition cursor-pointer"
          >
            <LogOut className="w-3 h-3" />
            <span>{signingOut ? 'Out...' : 'Sign Out'}</span>
          </button>
        </div>
      </header>

      {/* Workspace Body: Compact In-Theme Hover-Collapsible Left Vertical Taskbar + Main View */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Collapsible Left Vertical Sidebar (shrinks to icons when not hovered) */}
        <aside
          aria-label="Admin Portal sections"
          onMouseEnter={() => setSidebarExpanded(true)}
          onMouseLeave={() => setSidebarExpanded(false)}
          onFocusCapture={() => setSidebarExpanded(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setSidebarExpanded(false);
            }
          }}
          className={`hidden md:flex flex-col shrink-0 bg-white/95 backdrop-blur text-[#1C1917] border-r border-[#E7E1D6] transition-[width] duration-200 ease-out overflow-hidden z-20 select-none ${
            sidebarExpanded ? 'w-[192px]' : 'w-[46px]'
          }`}
        >
          <div className="px-2 py-2 border-b border-[#EFEAE1] flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#F0FDFA] border border-[#0D9488]/30 flex items-center justify-center shrink-0">
              <span className="eyantra-mono text-[10px] font-extrabold text-[#0D9488]">
                {isSuperAdmin ? 'SA' : 'CA'}
              </span>
            </div>
            <div
              className={`min-w-0 transition-opacity duration-150 ${
                sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <p className="eyantra-mono text-[9px] font-bold tracking-[0.12em] uppercase text-[#0D9488] truncate">
                ROBOLUTION OPS
              </p>
              <p className="text-[9.5px] text-[#78716C] truncate">
                {isSuperAdmin ? 'Super Admin' : 'Co-Admin'}
              </p>
            </div>
          </div>

          <nav className="flex-1 py-2 px-1.5 space-y-1 overflow-y-auto">
            {adminTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.label}
                  onClick={() => navigateTab(tab.id)}
                  className={`w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-left transition cursor-pointer relative ${
                    isActive
                      ? 'bg-[#FFF3EB] text-[#F26419] border border-[#F26419]/35 shadow-2xs'
                      : 'text-[#57534E] border border-transparent hover:bg-[#FAF7F2] hover:text-[#1C1917]'
                  }`}
                >
                  <div className="w-5 h-5 flex items-center justify-center shrink-0">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  </div>
                  <div
                    className={`min-w-0 flex-1 transition-opacity duration-150 ${
                      sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <p className="text-[11px] font-bold leading-tight truncate">{tab.label}</p>
                    <p
                      className={`eyantra-mono text-[8.5px] leading-tight truncate ${
                        isActive ? 'text-[#F26419]/80' : 'text-[#78716C]'
                      }`}
                    >
                      {tab.sub}
                    </p>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Compact Admin Identity Footer inside Sidebar */}
          <div className="p-1.5 border-t border-[#EFEAE1]">
            <button
              type="button"
              onClick={() => navigateTab('profile')}
              title={`${adminProfile.name || username} · Edit Profile`}
              className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg hover:bg-[#FAF7F2] transition cursor-pointer text-left"
            >
              <div className="w-6 h-6 rounded-md bg-[#FAF7F2] border border-[#DED7CB] overflow-hidden flex items-center justify-center shrink-0">
                {adminProfile.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={adminProfile.avatarUrl}
                    alt={adminProfile.name || username}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
                )}
              </div>
              <div
                className={`min-w-0 flex-1 transition-opacity duration-150 ${
                  sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <p className="text-[10px] font-bold text-[#1C1917] truncate">
                  {adminProfile.name || username}
                </p>
                <p className="eyantra-mono text-[8.5px] text-[#78716C] truncate">
                  {adminProfile.designation || (isSuperAdmin ? 'Super Admin' : 'Co-Admin')}
                </p>
              </div>
            </button>
          </div>
        </aside>

        {/* Active Admin Tab View */}
        {activeTab === 'forum' ? (
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            <DoubtForumView isAuthenticated isAdminViewer />
          </div>
        ) : (
          <main className="flex-1 min-w-0 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 sm:py-7">
            <div className="max-w-5xl mx-auto space-y-6 pb-8">
              {!isSuperAdmin && activeTab !== 'profile' && (
                <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] px-4 py-2.5 text-xs text-[#115E59] flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-[#0D9488]" />
                  <span>
                    Signed in as <strong>Co-Admin</strong>: you can edit Notes/PPTs, Student
                    profiles, Roster/Teams, Tasks/Grading, and Forum answers. Permanent deletions and
                    Co-Admin access are Super Admin only.
                  </span>
                </div>
              )}

              {/* ============================================================ */}
              {/* TAB 0: ADMIN OVERVIEW DASHBOARD                              */}
              {/* ============================================================ */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-6 shadow-sm">
                    <CornerBrackets color="#0D9488" />
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div>
                        <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#0D9488]">
                          {isSuperAdmin ? 'SUPER ADMIN' : 'CO-ADMIN'} · PRIVATE PORTAL ·{' '}
                          {portalPath}
                        </span>
                        <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
                          Hello, <span className="text-[#F26419]">{adminProfile.name || username}</span>
                        </h1>
                        <p className="text-xs sm:text-sm text-[#57534E] mt-1">
                          {adminProfile.designation || 'ROBOLUTION Club Control Center'} · Session
                          expires <span className="eyantra-mono font-semibold">{expiresAtIso}</span>
                        </p>
                      </div>
                      <div className="rounded-xl bg-[#221D19] border border-[#3A322B] px-4 py-3 text-[#F5F0E8] space-y-1.5 text-xs eyantra-mono min-w-[270px]">
                        <div className="flex items-center gap-2 text-[#14B8A6]">
                          <ShieldCheck className="w-4 h-4" />
                          <span>HttpOnly HMAC Cookie Verified</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#A89F96]">
                          <Database className="w-3.5 h-3.5 text-[#F26419]" />
                          <span>
                            MongoDB Atlas:{' '}
                            <strong
                              className={mongoConfigured ? 'text-[#14B8A6]' : 'text-[#F26419]'}
                            >
                              {mongoConfigured ? 'Connected' : 'Not Configured'}
                            </strong>
                          </span>
                        </div>
                        {storageStats && (
                          <div className="space-y-1 pt-0.5">
                            <div className="flex items-center justify-between text-[10px] text-[#D6CFC7]">
                              <span className="inline-flex items-center gap-1">
                                <HardDrive className="w-3 h-3 text-[#14B8A6]" />
                                Atlas M0 Storage
                              </span>
                              <span>
                                {(storageStats.totalUsedBytes / (1024 * 1024)).toFixed(2)} /{' '}
                                {Math.round(storageStats.limitBytes / (1024 * 1024))} MB
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#3A322B] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  storageStats.totalUsedBytes / storageStats.limitBytes > 0.85
                                    ? 'bg-[#EF4444]'
                                    : storageStats.totalUsedBytes / storageStats.limitBytes > 0.65
                                      ? 'bg-[#F59E0B]'
                                      : 'bg-[#14B8A6]'
                                }`}
                                style={{
                                  width: `${Math.min(
                                    100,
                                    Math.max(
                                      2,
                                      (storageStats.totalUsedBytes / storageStats.limitBytes) * 100
                                    )
                                  )}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                        <div className="text-[11px] text-[#A89F96]">
                          Rate Limiter: {upstashEnabled ? 'Upstash Redis' : 'Instance Memory'} ·
                          GitHub:{' '}
                          <span
                            className={
                              repoInfo.tokenConfigured ? 'text-[#14B8A6]' : 'text-[#F26419]'
                            }
                          >
                            {repoInfo.tokenConfigured ? 'Connected' : 'Token Not Set'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {[
                      {
                        id: 'notes' as AdminTab,
                        title: `Notes & PPTs (${decks.length})`,
                        desc: 'Rename lecture decks, update order, or hide slides fetched from GitHub.',
                        color: '#F26419',
                      },
                      {
                        id: 'students' as AdminTab,
                        title: `ROBOLUTION Cadets (${students.length})`,
                        desc: 'Whitelist rolls/emails before login and manage cadet profiles.',
                        color: '#0D9488',
                      },
                      {
                        id: 'roster' as AdminTab,
                        title: `Teams (${teams.length})`,
                        desc: 'Control max team size, toggle teaming up, and manage club teams.',
                        color: '#F26419',
                      },
                      {
                        id: 'assignments' as AdminTab,
                        title: `Tasks & Grading (${assignments.length})`,
                        desc: 'Publish individual or team tasks and review member submissions.',
                        color: '#0D9488',
                      },
                      {
                        id: 'forum' as AdminTab,
                        title: 'Doubt Forum',
                        desc: 'Answer student doubts, accept solutions, and pin helpful threads.',
                        color: '#F26419',
                      },
                      {
                        id: 'profile' as AdminTab,
                        title: 'Admin Profile',
                        desc: 'Set your display name, role title, avatar photo, and mentor links.',
                        color: '#0D9488',
                      },
                    ].map((card) => (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => navigateTab(card.id)}
                        className="text-left bg-white hover:border-[#F26419]/60 border border-[#E7E1D6] rounded-2xl p-5 shadow-sm transition cursor-pointer space-y-1.5"
                      >
                        <h2
                          className="text-sm font-extrabold"
                          style={{ color: card.color }}
                        >
                          {card.title}
                        </h2>
                        <p className="text-xs text-[#57534E] leading-relaxed">{card.desc}</p>
                      </button>
                    ))}
                  </section>
                </div>
              )}

              {/* ============================================================ */}
              {/* TAB: ADMIN PROFILE                                           */}
              {/* ============================================================ */}
              {activeTab === 'profile' && (
                <AdminProfileView
                  key={adminProfile.actorKey}
                  profile={adminProfile}
                  mongoConfigured={mongoConfigured}
                  onProfileUpdated={setAdminProfile}
                />
              )}

          {/* ============================================================== */}
          {/* TAB 1: NOTES & PPT MANAGER                                     */}
          {/* ============================================================== */}
          {activeTab === 'notes' && (
            <>
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {NOTES_MODULES.map((mod) => {
                  const modDecks = decks.filter((d) => d.moduleKey === mod.key);
                  const visibleCount = modDecks.filter(
                    (d) => !(drafts[d.id]?.hidden ?? d.hidden)
                  ).length;
                  const isSelected = selectedModule === mod.key;
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => setSelectedModule(isSelected ? 'all' : mod.key)}
                      className={`relative text-left bg-white border rounded-xl p-4 shadow-sm transition cursor-pointer ${
                        isSelected
                          ? 'border-[#F26419] ring-2 ring-[#F26419]/20'
                          : 'border-[#E7E1D6] hover:border-[#F26419]'
                      }`}
                    >
                      <CornerBrackets color={isSelected ? '#0D9488' : '#F26419'} />
                      <div className="eyantra-mono text-[10px] font-bold text-[#78716C]">
                        {mod.label}
                      </div>
                      <div className="mt-1 flex items-baseline justify-between">
                        <span className="text-2xl font-black text-[#1C1917]">{visibleCount}</span>
                        <span className="eyantra-mono text-[10px] text-[#F26419] font-bold">
                          {modDecks.length} IN GITHUB
                        </span>
                      </div>
                    </button>
                  );
                })}
              </section>

              <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#0D9488" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-3">
                  <div className="flex items-start gap-2.5">
                    <FolderGit2 className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold">
                        Step 1 — Upload PDF / PPT Files Directly on GitHub
                      </h2>
                      <p className="text-xs text-[#57534E]">
                        Drop files up to 100 MB directly into the matching folder on{' '}
                        <code className="eyantra-mono font-semibold">
                          {repoInfo.owner}/{repoInfo.repo} ({repoInfo.branch})
                        </code>
                        .
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    disabled={refreshing}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>{refreshing ? 'Syncing...' : 'Refresh from GitHub'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {NOTES_MODULES.map((mod) => (
                    <a
                      key={mod.key}
                      href={repoInfo.folders[mod.key]}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#E7E1D6] transition group"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1C1917]">{mod.label}</div>
                        <div className="eyantra-mono text-[11px] text-[#78716C] truncate">
                          {mod.folderPath}/
                        </div>
                      </div>
                      <span className="shrink-0 inline-flex items-center gap-1 eyantra-mono text-[10px] font-bold text-[#F26419] group-hover:underline">
                        <span>Open Folder</span>
                        <ExternalLink className="w-3 h-3" />
                      </span>
                    </a>
                  ))}
                </div>

                {!repoInfo.tokenConfigured && (
                  <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3.5 flex items-start gap-2.5 text-xs text-[#9A3412]">
                    <AlertTriangle className="w-4 h-4 text-[#F26419] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">GITHUB_TOKEN is not set.</span> Add{' '}
                      <code className="eyantra-mono font-semibold">GITHUB_TOKEN</code> in Vercel to
                      commit renamed titles directly to GitHub.
                    </div>
                  </div>
                )}

                {githubError && (
                  <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B] eyantra-mono">
                    GitHub warning ({discoverySource} fallback active): {githubError}
                  </div>
                )}
              </section>

              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#F26419" />
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-4">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold">
                      Step 2 — Rename Display Titles &amp; Website Details
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Edit how each GitHub file appears on the site. Saving commits only{' '}
                      <code className="eyantra-mono">public/notes/metadata.json</code>.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={saving || decks.length === 0 || !hasUnsavedChanges}
                    onClick={() => void handleSaveAll()}
                    className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] disabled:bg-[#D6CFC4] text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Save className="w-4 h-4" />
                    <span>
                      {saving
                        ? 'Saving...'
                        : hasUnsavedChanges
                          ? 'Save Changes to GitHub'
                          : 'All Changes Saved'}
                    </span>
                  </button>
                </div>

                {statusMessage && (
                  <div
                    role="status"
                    className={`rounded-xl p-3.5 text-xs flex items-center gap-2 ${
                      statusMessage.kind === 'success'
                        ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {statusMessage.kind === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                    )}
                    <span>{statusMessage.text}</span>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedModule('all')}
                      className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold transition cursor-pointer ${
                        selectedModule === 'all'
                          ? 'bg-[#221D19] text-[#F5F0E8]'
                          : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
                      }`}
                    >
                      All ({decks.length})
                    </button>
                    {NOTES_MODULES.map((mod) => {
                      const count = decks.filter((d) => d.moduleKey === mod.key).length;
                      return (
                        <button
                          key={mod.key}
                          type="button"
                          onClick={() => setSelectedModule(mod.key)}
                          className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold transition cursor-pointer ${
                            selectedModule === mod.key
                              ? 'bg-[#F26419] text-white'
                              : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
                          }`}
                        >
                          {mod.shortLabel} ({count})
                        </button>
                      );
                    })}
                  </div>

                  <div className="relative sm:w-64">
                    <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter by filename or title..."
                      className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                    />
                  </div>
                </div>

                {filteredDecks.length === 0 ? (
                  <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-6 text-[#F5F0E8] space-y-2">
                    <div className="text-sm font-bold">No uploaded files found in this view</div>
                    <p className="text-xs text-[#A89F96] leading-relaxed">
                      Upload a <code className="eyantra-mono text-[#5EEAD4]">.pdf</code>,{' '}
                      <code className="eyantra-mono text-[#5EEAD4]">.ppt</code>, or{' '}
                      <code className="eyantra-mono text-[#5EEAD4]">.pptx</code> file into one of
                      the <code className="eyantra-mono">public/notes/&lt;section&gt;/</code>{' '}
                      folders on GitHub, then click{' '}
                      <span className="font-semibold">Refresh from GitHub</span>.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredDecks.map((deck) => {
                      const draft = drafts[deck.id];
                      if (!draft) return null;
                      const modInfo = NOTES_MODULES.find((m) => m.key === deck.moduleKey);
                      const sizeLabel = formatBytes(deck.sizeBytes);

                      return (
                        <article
                          key={deck.id}
                          className={`rounded-xl border p-4 space-y-3 transition ${
                            draft.hidden
                              ? 'bg-[#F5F2EC] border-[#DED7CB] opacity-75'
                              : 'bg-[#FAF7F2] border-[#E7E1D6]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E7E1D6] pb-2.5">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                                {modInfo?.label ?? deck.moduleKey}
                              </span>
                              <code className="eyantra-mono text-xs font-bold text-[#1C1917] truncate">
                                {deck.fileName}
                              </code>
                              {sizeLabel && (
                                <span className="eyantra-mono text-[10px] text-[#78716C]">
                                  {sizeLabel}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={deck.fileUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold transition"
                              >
                                <span>Test File URL</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => updateDraft(deck.id, 'hidden', !draft.hidden)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border eyantra-mono text-[10px] font-bold transition cursor-pointer ${
                                  draft.hidden
                                    ? 'bg-white text-[#78716C] border-[#DED7CB]'
                                    : 'bg-[#F0FDFA] text-[#0D9488] border-[#99F6E4]'
                                }`}
                              >
                                {draft.hidden ? (
                                  <>
                                    <EyeOff className="w-3 h-3" />
                                    <span>Hidden</span>
                                  </>
                                ) : (
                                  <>
                                    <Eye className="w-3 h-3" />
                                    <span>Visible</span>
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => resetDeckToFilenameDefault(deck)}
                                title="Reset fields to filename defaults"
                                className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] transition cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            <div className="sm:col-span-2 flex flex-col gap-1">
                              <label
                                htmlFor={`title-${deck.id}`}
                                className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                              >
                                Website Display Title
                              </label>
                              <input
                                id={`title-${deck.id}`}
                                type="text"
                                value={draft.title}
                                onChange={(e) => updateDraft(deck.id, 'title', e.target.value)}
                                className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs font-semibold"
                              />
                            </div>

                            <div className="flex flex-col gap-1">
                              <label
                                htmlFor={`fmt-${deck.id}`}
                                className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                              >
                                Format Badge
                              </label>
                              <select
                                id={`fmt-${deck.id}`}
                                value={draft.format}
                                onChange={(e) =>
                                  updateDraft(deck.id, 'format', e.target.value as DeckFormat)
                                }
                                className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                              >
                                <option value="PDF">PDF (Preview + Download)</option>
                                <option value="PPTX">PPTX (Download)</option>
                                <option value="PPT">PPT (Download)</option>
                                <option value="NOTES">NOTES (Handwritten / Image)</option>
                              </select>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor={`slides-${deck.id}`}
                                  className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                                >
                                  Slides
                                </label>
                                <input
                                  id={`slides-${deck.id}`}
                                  type="text"
                                  inputMode="numeric"
                                  placeholder="24"
                                  value={draft.slidesCount}
                                  onChange={(e) =>
                                    updateDraft(deck.id, 'slidesCount', e.target.value)
                                  }
                                  className="min-h-[38px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                                />
                              </div>
                              <div className="flex flex-col gap-1">
                                <label
                                  htmlFor={`order-${deck.id}`}
                                  className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                                >
                                  Order
                                </label>
                                <input
                                  id={`order-${deck.id}`}
                                  type="text"
                                  inputMode="numeric"
                                  value={draft.order}
                                  onChange={(e) => updateDraft(deck.id, 'order', e.target.value)}
                                  className="min-h-[38px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                                />
                              </div>
                            </div>

                            <div className="sm:col-span-2 flex flex-col gap-1">
                              <label
                                htmlFor={`sub-${deck.id}`}
                                className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                              >
                                Subtitle / Notes Summary
                              </label>
                              <input
                                id={`sub-${deck.id}`}
                                type="text"
                                placeholder="e.g. Week 02 Lecture Slides · Prof. / Lead Name"
                                value={draft.subtitle}
                                onChange={(e) => updateDraft(deck.id, 'subtitle', e.target.value)}
                                className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                              />
                            </div>

                            <div className="sm:col-span-2 flex flex-col gap-1">
                              <label
                                htmlFor={`prev-${deck.id}`}
                                className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                              >
                                Optional Preview Image URL (for PPT/PPTX cover)
                              </label>
                              <input
                                id={`prev-${deck.id}`}
                                type="text"
                                placeholder={`/notes/${deck.moduleKey}/cover.png`}
                                value={draft.previewImageUrl}
                                onChange={(e) =>
                                  updateDraft(deck.id, 'previewImageUrl', e.target.value)
                                }
                                className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                              />
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}

          {/* ============================================================== */}
          {/* TAB 2: ROBOLUTION CADETS (PRE-LOGIN WHITELIST + PROFILES)      */}
          {/* ============================================================== */}
          {activeTab === 'students' && (
            <div className="space-y-6">
              {/* Pre-Login Cadet Whitelist Control */}
              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#F26419" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold">
                      ROBOLUTION Cadet Login Whitelist ({allowedRolls.length})
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Only cadets whose roll number or <code className="eyantra-mono">@bitmesra.ac.in</code>{' '}
                      email is whitelisted here can sign in via Google OAuth. Cadets are never
                      auto-whitelisted on login.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={savingRoster || !mongoConfigured}
                      onClick={() =>
                        void handleUpdateClubSettings({
                          restrictToRoster: !clubSettings.restrictToRoster,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                        clubSettings.restrictToRoster
                          ? 'bg-[#F26419] text-white'
                          : 'bg-[#221D19] text-[#F5F0E8]'
                      }`}
                    >
                      {clubSettings.restrictToRoster ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {clubSettings.restrictToRoster ? 'Whitelist Only: ON' : 'Whitelist Only: OFF'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={savingRoster || !mongoConfigured}
                      onClick={() => void handleRefreshRosterAndStorage()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${savingRoster ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {rosterMsg && (
                  <div
                    role="status"
                    className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                      rosterMsg.kind === 'success'
                        ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {rosterMsg.kind === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                    )}
                    <span>{rosterMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <form
                    onSubmit={handleAddAllowedRoll}
                    className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-4 space-y-3"
                  >
                    <h3 className="text-xs font-extrabold uppercase eyantra-mono text-[#1C1917]">
                      Whitelist Cadet Roll or Email
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        required
                        value={rollInput}
                        onChange={(e) => setRollInput(e.target.value)}
                        placeholder="Roll or email (e.g. 10148)"
                        className="sm:col-span-2 min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                      />
                      <input
                        type="text"
                        value={rollBatchInput}
                        onChange={(e) => setRollBatchInput(e.target.value)}
                        placeholder="Batch (25)"
                        className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                      />
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={rollNoteInput}
                        onChange={(e) => setRollNoteInput(e.target.value)}
                        placeholder="Optional note (e.g. Kinematics Core)"
                        className="flex-1 min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                      />
                      <button
                        type="submit"
                        disabled={savingRoster || !mongoConfigured}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#221D19] hover:bg-[#F26419] text-[#F5F0E8] text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Whitelist</span>
                      </button>
                    </div>
                  </form>

                  <div className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-4 space-y-2.5">
                    <h3 className="text-xs font-extrabold uppercase eyantra-mono text-[#1C1917]">
                      Bulk Import Cadet Rolls / Emails
                    </h3>
                    <textarea
                      rows={2}
                      value={bulkRollsInput}
                      onChange={(e) => setBulkRollsInput(e.target.value)}
                      placeholder="Paste roll numbers or btechXXX.2X@bitmesra.ac.in emails separated by commas/newlines..."
                      className="w-full p-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={savingRoster || !bulkRollsInput.trim() || !mongoConfigured}
                        onClick={() => void handleBulkImportRolls()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Import Cadets</span>
                      </button>
                    </div>
                  </div>
                </div>

                {allowedRolls.length === 0 ? (
                  <p className="text-xs text-[#78716C] italic">
                    No ROBOLUTION cadets whitelisted yet. Add allowed roll numbers or emails above.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
                    {allowedRolls.map((entry) => (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="eyantra-mono font-bold text-[#1C1917] truncate">
                            {entry.roll} · &apos;{entry.batch}
                          </p>
                          <p className="eyantra-mono text-[10px] text-[#78716C] truncate">
                            {entry.email}
                            {entry.note ? ` · ${entry.note}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleDeleteAllowedRoll(entry)}
                          title={`Remove ${entry.email} from whitelist`}
                          className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#78716C] hover:text-[#E53935] border border-[#DED7CB] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Signed-In ROBOLUTION Cadets Directory */}
              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#0D9488" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-4">
                  <div className="flex items-start gap-2.5">
                    <GraduationCap className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-base sm:text-lg font-extrabold">
                        Registered ROBOLUTION Cadets ({students.length})
                      </h2>
                      <p className="text-xs text-[#57534E]">
                        Cadets who have signed in via Google OAuth (<code>btechXXXXX.2X@bitmesra.ac.in</code>)
                        and synced with MongoDB Atlas.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleRefreshStudents()}
                    disabled={loadingStudents || !mongoConfigured}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingStudents ? 'animate-spin' : ''}`} />
                    <span>Refresh Cadets</span>
                  </button>
                </div>

              {!mongoConfigured ? (
                <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-4 text-xs text-[#9A3412]">
                  Add <code className="eyantra-mono font-bold">MONGODB_URI</code> to Vercel
                  environment variables to view student registrations.
                </div>
              ) : (
                <>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setBatchFilter('all')}
                        className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold cursor-pointer ${
                          batchFilter === 'all'
                            ? 'bg-[#221D19] text-[#F5F0E8]'
                            : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                        }`}
                      >
                        All Batches ({students.length})
                      </button>
                      {availableBatches.map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setBatchFilter(b)}
                          className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold cursor-pointer ${
                            batchFilter === b
                              ? 'bg-[#0D9488] text-white'
                              : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                          }`}
                        >
                          Batch &apos;{b}
                        </button>
                      ))}
                    </div>

                    <div className="relative sm:w-64">
                      <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={studentSearch}
                        onChange={(e) => setStudentSearch(e.target.value)}
                        placeholder="Search roll, name, branch..."
                        className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                    </div>
                  </div>

                  {studentMsg && (
                    <div
                      role="status"
                      className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                        studentMsg.kind === 'success'
                          ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                          : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      {studentMsg.kind === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                      )}
                      <span>{studentMsg.text}</span>
                    </div>
                  )}

                  {editingStudent && (
                    <form
                      onSubmit={handleSaveStudentEdit}
                      className="rounded-xl bg-[#FAF7F2] border border-[#F26419] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between border-b border-[#E7E1D6] pb-2">
                        <div>
                          <span className="eyantra-mono text-[10px] font-bold uppercase text-[#F26419]">
                            Editing Student Profile
                          </span>
                          <div className="text-xs font-bold text-[#1C1917]">
                            {editingStudent.email} (Roll {editingStudent.roll} · &apos;
                            {editingStudent.batch})
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEditingStudent(null)}
                          aria-label="Cancel student edit"
                          className="p-1 rounded-lg bg-white border border-[#DED7CB] cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">Full Name</label>
                          <input
                            type="text"
                            required
                            value={editingStudent.name}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, name: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">Branch</label>
                          <select
                            value={editingStudent.branch}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, branch: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          >
                            <option value="">Select Branch</option>
                            {BIT_MESRA_BRANCHES.map((b) => (
                              <option key={b} value={b}>
                                {b}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">Domain / Category</label>
                          <input
                            type="text"
                            list="admin-club-categories"
                            value={editingStudent.clubTrack}
                            onChange={(e) =>
                              setEditingStudent({
                                ...editingStudent,
                                clubTrack: e.target.value,
                              })
                            }
                            placeholder="General or custom domain..."
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">Phone</label>
                          <input
                            type="text"
                            value={editingStudent.phone}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, phone: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">GitHub URL</label>
                          <input
                            type="url"
                            value={editingStudent.githubUrl}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, githubUrl: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label className="text-[11px] font-bold">LinkedIn URL</label>
                          <input
                            type="url"
                            value={editingStudent.linkedinUrl}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, linkedinUrl: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>

                        <div className="sm:col-span-2 lg:col-span-3 flex flex-col gap-1">
                          <label className="text-[11px] font-bold">Skills / Notes</label>
                          <input
                            type="text"
                            value={editingStudent.bio}
                            onChange={(e) =>
                              setEditingStudent({ ...editingStudent, bio: e.target.value })
                            }
                            className="min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-3">
                          {NOTES_MODULES.map((m) => {
                            const checked = editingStudent.completedModules.includes(m.key);
                            return (
                              <label
                                key={m.key}
                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = checked
                                      ? editingStudent.completedModules.filter((k) => k !== m.key)
                                      : [...editingStudent.completedModules, m.key];
                                    setEditingStudent({
                                      ...editingStudent,
                                      completedModules: next,
                                    });
                                  }}
                                  className="accent-[#0D9488]"
                                />
                                <span>{m.shortLabel}</span>
                              </label>
                            );
                          })}
                        </div>

                        <button
                          type="submit"
                          disabled={savingStudent}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>{savingStudent ? 'Saving...' : 'Save Student'}</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {filteredStudents.length === 0 ? (
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-6 text-center text-xs text-[#78716C]">
                      No students found yet. Students will appear here as soon as they sign in with
                      their <code>btechXXXXX.2X@bitmesra.ac.in</code> Google account.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse min-w-[740px]">
                        <thead>
                          <tr className="border-b border-[#E7E1D6] eyantra-mono text-[10px] uppercase text-[#78716C]">
                            <th className="py-2 pr-3">Cadet</th>
                            <th className="py-2 pr-3">Roll · Batch</th>
                            <th className="py-2 pr-3">Branch · Track</th>
                            <th className="py-2 pr-3">Modules</th>
                            <th className="py-2 pr-3">Submissions</th>
                            <th className="py-2 pr-3">Last Login</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFEAE1]">
                          {filteredStudents.map((st) => (
                            <tr key={st.id} className="hover:bg-[#FAF7F2]/60">
                              <td className="py-2.5 pr-3">
                                <div className="font-bold text-[#1C1917]">{st.name}</div>
                                <div className="eyantra-mono text-[11px] text-[#78716C]">
                                  {st.email}
                                </div>
                              </td>
                              <td className="py-2.5 pr-3 eyantra-mono font-bold text-[#F26419]">
                                {st.roll} · &apos;{st.batch}
                              </td>
                              <td className="py-2.5 pr-3">
                                <span className="font-semibold text-[#1C1917]">
                                  {st.branch || '—'}
                                </span>
                                <span className="block text-[11px] text-[#57534E]">
                                  {formatCategoryLabel(st.clubTrack)}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 eyantra-mono text-[11px] font-bold text-[#57534E]">
                                {st.completedModules.length}/4
                              </td>
                              <td className="py-2.5 pr-3 eyantra-mono font-bold text-[#0D9488]">
                                {submissionsByEmail[st.email] || 0}
                              </td>
                              <td className="py-2.5 pr-3 eyantra-mono text-[11px] text-[#78716C]">
                                {new Date(st.lastLoginAt).toLocaleDateString()}
                              </td>
                              <td className="py-2.5 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {st.githubUrl && (
                                    <a
                                      href={st.githubUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#0D9488] hover:underline"
                                    >
                                      GH
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setEditingStudent(st)}
                                    aria-label={`Edit ${st.name}`}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                                  >
                                    <Pencil className="w-3 h-3" />
                                    <span>Edit</span>
                                  </button>
                                  {isSuperAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => void handleDeleteStudent(st)}
                                      aria-label={`Delete ${st.name}`}
                                      className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: CLUB ASSIGNMENTS & SUBMISSIONS GRADING                  */}
          {/* ============================================================== */}
          {activeTab === 'assignments' && (
            <div className="space-y-6">
              {!mongoConfigured && (
                <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-4 text-xs text-[#9A3412]">
                  Add <code className="eyantra-mono font-bold">MONGODB_URI</code> to Vercel
                  environment variables to create assignments and grade student submissions.
                </div>
              )}

              {assignmentMsg && (
                <div
                  role="status"
                  className={`rounded-xl p-3.5 text-xs flex items-center gap-2 ${
                    assignmentMsg.kind === 'success'
                      ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                      : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  {assignmentMsg.kind === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                  )}
                  <span>{assignmentMsg.text}</span>
                </div>
              )}

              {/* Create New Assignment */}
              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#F26419" />
                <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold">Create Club Assignment</h2>
                    <p className="text-xs text-[#57534E]">
                      Published assignments appear immediately inside signed-in students&apos; Club
                      Portal.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRefreshAssignments()}
                    disabled={!mongoConfigured}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Sync</span>
                  </button>
                </div>

                <form onSubmit={handleCreateAssignment} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="asg-title" className="text-xs font-bold">
                      Assignment Title *
                    </label>
                    <input
                      id="asg-title"
                      type="text"
                      required
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="e.g. Lab 01: Ball & Beam PID Tuning Report"
                      className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="asg-mod" className="text-xs font-bold">
                      Task Category (Type Anything or Pick) &amp; Mode
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        id="asg-mod"
                        type="text"
                        list="admin-club-categories"
                        value={newModule}
                        onChange={(e) => setNewModule(e.target.value)}
                        placeholder="e.g. General, PCB Design, ROS 2..."
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                      <select
                        aria-label="Task mode"
                        value={newTaskMode}
                        onChange={(e) => setNewTaskMode(e.target.value as TaskMode)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                      >
                        <option value="individual">Individual Task</option>
                        <option value="team">Team Task</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="asg-due" className="text-xs font-bold">
                      Submission Material &amp; Due Date
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        aria-label="Accepted submission material"
                        value={newSubmissionFormat}
                        onChange={(e) => setNewSubmissionFormat(e.target.value as SubmissionFormat)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                      >
                        <option value="any">Submit: Any (Link, Text, or File)</option>
                        <option value="link">Submit: Link / URL Only</option>
                        <option value="text">Submit: Written Text / Code</option>
                        <option value="file">Submit: File Upload (&lt;= 450 KB)</option>
                        <option value="playground">Submit: ROBOLUTION Playground (Auto-Scored)</option>
                      </select>
                      <input
                        id="asg-due"
                        type="date"
                        value={newDueDate}
                        onChange={(e) => setNewDueDate(e.target.value)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="asg-marks" className="text-xs font-bold">
                        Max Marks
                      </label>
                      <input
                        id="asg-marks"
                        type="number"
                        min={1}
                        max={1000}
                        value={newMaxMarks}
                        onChange={(e) => setNewMaxMarks(e.target.value)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <label htmlFor="asg-res" className="text-xs font-bold">
                        Resource Link
                      </label>
                      <input
                        id="asg-res"
                        type="url"
                        value={newResourceUrl}
                        onChange={(e) => setNewResourceUrl(e.target.value)}
                        placeholder="https://..."
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                    </div>
                  </div>

                  <div className="sm:col-span-2 flex flex-col gap-1">
                    <label htmlFor="asg-desc" className="text-xs font-bold">
                      Instructions / Deliverables
                    </label>
                    <textarea
                      id="asg-desc"
                      rows={3}
                      value={newDescription}
                      onChange={(e) => setNewDescription(e.target.value)}
                      placeholder="Describe what students should submit (GitHub repo, simulation screenshot PDF, report link)..."
                      className="p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={creatingAssignment || !mongoConfigured}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{creatingAssignment ? 'Publishing...' : 'Publish Assignment'}</span>
                    </button>
                  </div>
                </form>
              </section>

              {/* Existing Assignments + Submissions Grading */}
              <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#0D9488" />
                <h2 className="text-base sm:text-lg font-extrabold border-b border-[#EFEAE1] pb-3">
                  Manage Assignments &amp; Review Submissions
                </h2>

                {assignments.length === 0 ? (
                  <p className="text-xs text-[#78716C]">No assignments created yet.</p>
                ) : (
                  <div className="space-y-4">
                    {assignments.map((asg) => {
                      const asgSubs = submissions.filter((s) => s.assignmentId === asg.id);
                      const modLabel = formatCategoryLabel(asg.moduleKey);

                      return (
                        <article
                          key={asg.id}
                          className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-4 space-y-3"
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E7E1D6] pb-2.5">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                                  {modLabel}
                                </span>
                                <span
                                  className={`eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded uppercase ${
                                    asg.taskMode === 'team'
                                      ? 'bg-[#FFF3EB] text-[#F26419] border border-[#FED7AA]'
                                      : 'bg-white text-[#57534E] border border-[#DED7CB]'
                                  }`}
                                >
                                  {asg.taskMode === 'team' ? 'Team Task' : 'Individual'}
                                </span>
                                <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#DED7CB] text-[#57534E] uppercase">
                                  {asg.submissionFormat === 'link'
                                    ? 'Link Only'
                                    : asg.submissionFormat === 'text'
                                      ? 'Text / Code'
                                      : asg.submissionFormat === 'file'
                                        ? 'File Upload'
                                        : asg.submissionFormat === 'playground'
                                          ? 'Playground PID'
                                          : 'Any Format'}
                                </span>
                                <span className="eyantra-mono text-[10px] font-bold text-[#0D9488]">
                                  {asg.maxMarks} PTS
                                </span>
                                {asg.dueDate && (
                                  <span className="eyantra-mono text-[10px] text-[#78716C]">
                                    Due: {asg.dueDate}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-extrabold text-[#1C1917] mt-1">
                                {asg.title}
                              </h3>
                              {asg.description && (
                                <p className="text-xs text-[#57534E] mt-0.5">{asg.description}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingAssignment(asg)}
                                aria-label={`Edit ${asg.title}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleTogglePublished(asg)}
                                className={`px-2.5 py-1 rounded-lg border eyantra-mono text-[10px] font-bold cursor-pointer ${
                                  asg.published
                                    ? 'bg-[#F0FDFA] text-[#0D9488] border-[#99F6E4]'
                                    : 'bg-white text-[#78716C] border-[#DED7CB]'
                                }`}
                              >
                                {asg.published ? 'Published' : 'Draft'}
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteAssignment(asg.id)}
                                  aria-label={`Delete ${asg.title}`}
                                  className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {editingAssignment?.id === asg.id && (
                            <form
                              onSubmit={handleSaveAssignmentEdit}
                              className="rounded-lg bg-white border border-[#F26419] p-3 space-y-2.5"
                            >
                              <div className="flex items-center justify-between">
                                <span className="eyantra-mono text-[10px] font-bold uppercase text-[#F26419]">
                                  Edit Assignment
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingAssignment(null)}
                                  aria-label="Cancel assignment edit"
                                  className="p-1 rounded border border-[#DED7CB] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <input
                                  type="text"
                                  required
                                  value={editingAssignment.title}
                                  onChange={(e) =>
                                    setEditingAssignment({
                                      ...editingAssignment,
                                      title: e.target.value,
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="text"
                                    list="admin-club-categories"
                                    value={editingAssignment.moduleKey}
                                    onChange={(e) =>
                                      setEditingAssignment({
                                        ...editingAssignment,
                                        moduleKey: e.target.value,
                                      })
                                    }
                                    placeholder="Category (General, PCB...)"
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                                  />
                                  <select
                                    value={editingAssignment.taskMode ?? 'individual'}
                                    onChange={(e) =>
                                      setEditingAssignment({
                                        ...editingAssignment,
                                        taskMode: e.target.value as TaskMode,
                                      })
                                    }
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                                  >
                                    <option value="individual">Individual Task</option>
                                    <option value="team">Team Task</option>
                                  </select>
                                </div>
                                <select
                                  value={editingAssignment.submissionFormat ?? 'any'}
                                  onChange={(e) =>
                                    setEditingAssignment({
                                      ...editingAssignment,
                                      submissionFormat: e.target.value as SubmissionFormat,
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                                >
                                  <option value="any">Submit: Any (Link, Text, or File)</option>
                                  <option value="link">Submit: Link / URL Only</option>
                                  <option value="text">Submit: Written Text / Code</option>
                                  <option value="file">Submit: File Upload (&lt;= 450 KB)</option>
                                  <option value="playground">Submit: ROBOLUTION Playground (Auto-Scored)</option>
                                </select>
                                <input
                                  type="date"
                                  value={editingAssignment.dueDate}
                                  onChange={(e) =>
                                    setEditingAssignment({
                                      ...editingAssignment,
                                      dueDate: e.target.value,
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                                />
                                <div className="grid grid-cols-2 gap-2">
                                  <input
                                    type="number"
                                    min={1}
                                    max={1000}
                                    value={editingAssignment.maxMarks}
                                    onChange={(e) =>
                                      setEditingAssignment({
                                        ...editingAssignment,
                                        maxMarks: Number(e.target.value) || 100,
                                      })
                                    }
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                                  />
                                  <input
                                    type="url"
                                    placeholder="Resource URL"
                                    value={editingAssignment.resourceUrl}
                                    onChange={(e) =>
                                      setEditingAssignment({
                                        ...editingAssignment,
                                        resourceUrl: e.target.value,
                                      })
                                    }
                                    className="min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                                  />
                                </div>
                                <textarea
                                  rows={2}
                                  value={editingAssignment.description}
                                  onChange={(e) =>
                                    setEditingAssignment({
                                      ...editingAssignment,
                                      description: e.target.value,
                                    })
                                  }
                                  className="sm:col-span-2 p-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                                />
                              </div>
                              <div className="flex justify-end">
                                <button
                                  type="submit"
                                  disabled={savingAssignmentEdit}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  <Save className="w-3 h-3" />
                                  <span>{savingAssignmentEdit ? 'Saving...' : 'Save'}</span>
                                </button>
                              </div>
                            </form>
                          )}

                          <div className="space-y-2">
                            <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                              Student Submissions ({asgSubs.length})
                            </div>

                            {asgSubs.length === 0 ? (
                              <div className="text-xs text-[#78716C] italic">
                                No student submissions yet.
                              </div>
                            ) : (
                              <div className="space-y-2.5">
                                {asgSubs.map((sub) => {
                                  const rDraft = reviewDrafts[sub.id] ?? {
                                    score: '',
                                    feedback: '',
                                    status: 'submitted' as SubmissionStatus,
                                  };
                                  return (
                                    <div
                                      key={sub.id}
                                      className="rounded-lg bg-white border border-[#DED7CB] p-3 space-y-2"
                                    >
                                      <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1 space-y-1">
                                          <div>
                                            <span className="text-xs font-bold text-[#1C1917]">
                                              {sub.studentName}
                                            </span>{' '}
                                            <span className="eyantra-mono text-[11px] font-bold text-[#F26419]">
                                              ({sub.studentRoll} · &apos;{sub.studentBatch})
                                            </span>
                                            {sub.teamName && (
                                              <span className="ml-2 inline-flex items-center px-1.5 py-0.5 rounded bg-[#FFF3EB] border border-[#FED7AA] eyantra-mono text-[10px] font-bold text-[#F26419]">
                                                Team: {sub.teamName}
                                              </span>
                                            )}
                                          </div>
                                          {sub.notes && (
                                            <div className="rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] px-2.5 py-2 text-[11px] text-[#1C1917] whitespace-pre-wrap break-words">
                                              {typeof sub.attempts === 'number' && (
                                                <div className="eyantra-mono text-[10px] font-bold text-[#F26419] mb-1">
                                                  Attempts: {sub.attempts} · Best Score: {sub.bestScore ?? sub.score ?? 0}
                                                </div>
                                              )}
                                              {sub.notes}
                                            </div>
                                          )}
                                          {sub.code && (
                                            <details className="rounded-lg bg-[#1C1917] border border-[#3B332D] px-2.5 py-1.5 text-[11px] text-[#F5F5F4]">
                                              <summary className="cursor-pointer eyantra-mono text-[10px] font-bold text-[#F26419]">
                                                View Submitted Python Code ({sub.code.length} chars)
                                              </summary>
                                              <pre className="mt-2 max-h-48 overflow-auto font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap">
                                                {sub.code}
                                              </pre>
                                            </details>
                                          )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                          {sub.submissionUrl && (
                                            <a
                                              href={sub.submissionUrl}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold transition"
                                            >
                                              <span>Open Link</span>
                                              <ExternalLink className="w-3 h-3" />
                                            </a>
                                          )}
                                          {sub.attachmentDataUrl && (
                                            <a
                                              href={sub.attachmentDataUrl}
                                              download={sub.attachmentName || 'submission-file'}
                                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0FDFA] hover:bg-[#0D9488] text-[#0D9488] hover:text-white border border-[#99F6E4] eyantra-mono text-[10px] font-bold transition"
                                            >
                                              <Paperclip className="w-3 h-3" />
                                              <span className="max-w-[140px] truncate">
                                                {sub.attachmentName || 'Attachment'}
                                              </span>
                                              <Download className="w-3 h-3" />
                                            </a>
                                          )}
                                        </div>
                                      </div>

                                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                        <input
                                          type="number"
                                          min={0}
                                          max={asg.maxMarks}
                                          step={0.5}
                                          placeholder={`Score / ${asg.maxMarks}`}
                                          value={rDraft.score}
                                          onChange={(e) => {
                                            const val = e.target.value;
                                            setReviewDrafts((prev) => ({
                                              ...prev,
                                              [sub.id]: {
                                                ...rDraft,
                                                score: val,
                                                status:
                                                  val.trim() !== '' && rDraft.status === 'submitted'
                                                    ? 'reviewed'
                                                    : rDraft.status,
                                              },
                                            }));
                                          }}
                                          className="sm:col-span-2 min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                                        />
                                        <select
                                          value={rDraft.status}
                                          onChange={(e) =>
                                            setReviewDrafts((prev) => ({
                                              ...prev,
                                              [sub.id]: {
                                                ...rDraft,
                                                status: e.target.value as SubmissionStatus,
                                              },
                                            }))
                                          }
                                          className="sm:col-span-3 min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                                        >
                                          <option value="submitted">Submitted</option>
                                          <option value="reviewed">Reviewed / Graded</option>
                                          <option value="needs_revision">Needs Revision</option>
                                        </select>
                                        <input
                                          type="text"
                                          placeholder="Mentor feedback..."
                                          value={rDraft.feedback}
                                          onChange={(e) =>
                                            setReviewDrafts((prev) => ({
                                              ...prev,
                                              [sub.id]: { ...rDraft, feedback: e.target.value },
                                            }))
                                          }
                                          className="sm:col-span-5 min-h-[34px] px-2.5 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                                        />
                                        <button
                                          type="button"
                                          disabled={savingReviewId === sub.id}
                                          onClick={() => void handleSaveReview(sub.id)}
                                          className="sm:col-span-2 min-h-[34px] px-3 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                                        >
                                          {savingReviewId === sub.id ? 'Saving...' : 'Save Grade'}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2B: TEAMS & TEAMING UP CONTROLS                            */}
          {/* ============================================================== */}
          {activeTab === 'roster' && (
            <div className="space-y-6">
              {/* Team Size & Teaming Policy Card */}
              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#F26419" />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-3">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold">
                      Team Limits &amp; Student Teaming Up
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Control max cadets allowed per team and allow or pause student self-teaming.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingRoster || !mongoConfigured}
                    onClick={() => void handleRefreshRosterAndStorage()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${savingRoster ? 'animate-spin' : ''}`} />
                    <span>Refresh Teams</span>
                  </button>
                </div>

                {rosterMsg && (
                  <div
                    role="status"
                    className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                      rosterMsg.kind === 'success'
                        ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    {rosterMsg.kind === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                    )}
                    <span>{rosterMsg.text}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-4 space-y-2">
                    <span className="text-xs font-extrabold text-[#1C1917] block">
                      Max Cadets Per Team
                    </span>
                    <p className="text-[11px] text-[#57534E]">
                      Controls how many members can join each ROBOLUTION team (2 – 10).
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={clubSettings.maxTeamSize}
                        onChange={(e) =>
                          setClubSettings((prev) => ({
                            ...prev,
                            maxTeamSize: Math.max(2, Math.min(10, Number(e.target.value) || 4)),
                          }))
                        }
                        className="w-20 min-h-[36px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs font-bold eyantra-mono"
                      />
                      <button
                        type="button"
                        disabled={savingRoster || !mongoConfigured}
                        onClick={() =>
                          void handleUpdateClubSettings({
                            maxTeamSize: clubSettings.maxTeamSize,
                          })
                        }
                        className="flex-1 py-2 px-3 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Save Team Limit
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-4 space-y-2">
                    <span className="text-xs font-extrabold text-[#1C1917] block">
                      Cadet Teaming Up
                    </span>
                    <p className="text-[11px] text-[#57534E]">
                      {clubSettings.allowStudentTeamCreation
                        ? 'Cadets can create teams and join teammates via join code.'
                        : 'Teaming up is currently paused for cadets; enable here when ready.'}
                    </p>
                    <button
                      type="button"
                      disabled={savingRoster || !mongoConfigured}
                      onClick={() =>
                        void handleUpdateClubSettings({
                          allowStudentTeamCreation: !clubSettings.allowStudentTeamCreation,
                        })
                      }
                      className={`w-full py-2 px-3 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                        clubSettings.allowStudentTeamCreation
                          ? 'bg-[#0D9488] text-white'
                          : 'bg-white border border-[#DED7CB] text-[#57534E]'
                      }`}
                    >
                      {clubSettings.allowStudentTeamCreation
                        ? 'Teaming Up: ALLOWED'
                        : 'Teaming Up: DISABLED'}
                    </button>
                  </div>
                </div>
              </section>

              {/* Teams Management Card */}
              <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <CornerBrackets color="#0D9488" />
                <div className="border-b border-[#EFEAE1] pb-3">
                  <h2 className="text-base sm:text-lg font-extrabold">
                    Club Teams ({teams.length}) · Max Size {clubSettings.maxTeamSize}
                  </h2>
                  <p className="text-xs text-[#57534E]">
                    Create official project teams, assign or remove members, and inspect join codes.
                  </p>
                </div>

                {teamMsg && (
                  <div
                    role="status"
                    className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                      teamMsg.kind === 'success'
                        ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                        : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                    }`}
                  >
                    <span>{teamMsg.text}</span>
                  </div>
                )}

                <form
                  onSubmit={handleAdminCreateTeam}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 bg-[#FAF7F2] border border-[#E7E1D6] rounded-xl p-3.5"
                >
                  <input
                    type="text"
                    required
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Team Name (e.g. MechBots Alpha)"
                    className="sm:col-span-4 min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs font-semibold"
                  />
                  <input
                    type="text"
                    list="admin-club-categories"
                    value={newTeamTrack}
                    onChange={(e) => setNewTeamTrack(e.target.value)}
                    placeholder="Category / Track (General, ROS 2...)"
                    className="sm:col-span-3 min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                  />
                  <input
                    type="email"
                    required
                    value={newTeamLeaderEmail}
                    onChange={(e) => setNewTeamLeaderEmail(e.target.value)}
                    placeholder="Leader email (btech...@bitmesra.ac.in)"
                    className="sm:col-span-3 min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                  />
                  <button
                    type="submit"
                    disabled={savingTeam || !mongoConfigured}
                    className="sm:col-span-2 min-h-[38px] px-3 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Create Team
                  </button>
                </form>

                {teams.length === 0 ? (
                  <p className="text-xs text-[#78716C] italic">No teams formed yet.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {teams.map((tm) => (
                      <article
                        key={tm.id}
                        className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2 border-b border-[#E7E1D6] pb-2">
                          <div>
                            <h3 className="text-sm font-extrabold text-[#1C1917]">{tm.name}</h3>
                            <p className="eyantra-mono text-[10px] text-[#78716C]">
                              Code: <strong className="text-[#F26419]">{tm.joinCode}</strong> ·{' '}
                              {tm.members.length}/{clubSettings.maxTeamSize} members
                            </p>
                          </div>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleAdminDissolveTeam(tm.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#78716C] hover:text-[#E53935] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Dissolve</span>
                            </button>
                          )}
                        </div>

                        <div className="space-y-1.5">
                          {tm.members.map((m) => (
                            <div
                              key={m.email}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white border border-[#E7E1D6] px-2.5 py-1.5 text-xs"
                            >
                              <span className="truncate font-medium">
                                <strong>{m.name}</strong>{' '}
                                <span className="eyantra-mono text-[10px] text-[#78716C]">
                                  ({m.roll})
                                </span>
                                {tm.leaderEmail === m.email && (
                                  <span className="ml-1.5 eyantra-mono text-[9px] font-bold text-[#0D9488] uppercase">
                                    Leader
                                  </span>
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleAdminRemoveTeamMember(tm.id, m.email)}
                                className="text-[#78716C] hover:text-[#E53935] p-1 cursor-pointer"
                                title="Remove member"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>

                        {tm.members.length < clubSettings.maxTeamSize && (
                          <div className="flex gap-2 pt-1">
                            <input
                              type="email"
                              value={addMemberInputs[tm.id] ?? ''}
                              onChange={(e) =>
                                setAddMemberInputs((prev) => ({ ...prev, [tm.id]: e.target.value }))
                              }
                              placeholder="Add member email (btech...@bitmesra.ac.in)"
                              className="flex-1 min-h-[34px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                            />
                            <button
                              type="button"
                              disabled={savingTeam}
                              onClick={() => void handleAdminAddTeamMember(tm.id)}
                              className="px-3 py-1.5 rounded-lg bg-[#221D19] hover:bg-[#0D9488] text-[#F5F0E8] text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              Add
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3B: ATLAS DOUBT FORUM HANDLED FULL-HEIGHT ABOVE            */}
          {/* ============================================================== */}

          {/* ============================================================== */}
          {/* TAB 4: CO-ADMINS MANAGEMENT (SUPER ADMIN ONLY)                 */}
          {/* ============================================================== */}
          {activeTab === 'coadmins' && isSuperAdmin && (
            <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <CornerBrackets color="#0D9488" />
              <div className="border-b border-[#EFEAE1] pb-3">
                <h2 className="text-base sm:text-lg font-extrabold">
                  Manage Club Co-Admins (BIT Mesra Google Auth)
                </h2>
                <p className="text-xs text-[#57534E]">
                  Authorized Co-Admins sign in at <code className="eyantra-mono">{portalPath}</code>{' '}
                  using their <code className="eyantra-mono">btechXXX.2X@bitmesra.ac.in</code>{' '}
                  Google account. They can manage Notes, Students, and Assignments/Grading, but only
                  Super Admin can add or revoke Co-Admins.
                </p>
              </div>

              {coAdminMsg && (
                <div
                  role="status"
                  className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                    coAdminMsg.kind === 'success'
                      ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                      : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                  }`}
                >
                  {coAdminMsg.kind === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                  )}
                  <span>{coAdminMsg.text}</span>
                </div>
              )}

              <form onSubmit={handleAddCoAdmin} className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <input
                  type="email"
                  required
                  value={newCoAdminEmail}
                  onChange={(e) => setNewCoAdminEmail(e.target.value)}
                  placeholder="btech10326.25@bitmesra.ac.in"
                  className="sm:col-span-5 min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                />
                <input
                  type="text"
                  value={newCoAdminName}
                  onChange={(e) => setNewCoAdminName(e.target.value)}
                  placeholder="Optional Name (e.g. Co-Admin Lead)"
                  className="sm:col-span-4 min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                />
                <button
                  type="submit"
                  disabled={savingCoAdmin || !mongoConfigured}
                  className="sm:col-span-3 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{savingCoAdmin ? 'Adding...' : 'Add Co-Admin'}</span>
                </button>
              </form>

              <div className="space-y-2.5 pt-2">
                {coAdmins.length === 0 ? (
                  <p className="text-xs text-[#78716C] italic">
                    No active Co-Admins configured right now. Add a BIT Mesra email above to grant
                    Co-Admin permissions.
                  </p>
                ) : (
                  coAdmins.map((ca) => (
                    <div
                      key={ca.id}
                      className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold text-[#1C1917]">{ca.name}</span>
                          <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                            Roll {ca.roll} · &apos;{ca.batch}
                          </span>
                          {ca.isDefaultEnv && (
                            <span className="eyantra-mono text-[10px] font-bold text-[#0D9488]">
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <div className="eyantra-mono text-xs text-[#57534E] truncate mt-0.5">
                          {ca.email}
                        </div>
                        <div className="eyantra-mono text-[10px] text-[#78716C] mt-0.5">
                          {ca.lastLoginAt
                            ? `Last login: ${new Date(ca.lastLoginAt).toLocaleString()}`
                            : 'Has not signed in yet'}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={!mongoConfigured}
                          onClick={() => void handleDeleteCoAdmin(ca)}
                          aria-label={`Revoke and remove ${ca.email}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#E53935] border border-[#FECACA] eyantra-mono text-[10px] font-bold cursor-pointer disabled:opacity-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Revoke &amp; Remove</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {/* ============================================================== */}
          {/* TAB 5: CONSTANT ACTIVITY AUDIT LOG (SUPER ADMIN ONLY)          */}
          {/* ============================================================== */}
          {activeTab === 'audit' && isSuperAdmin && (
            <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
              <CornerBrackets color="#F26419" />
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-3">
                <div className="flex items-start gap-2.5">
                  <History className="w-5 h-5 text-[#F26419] shrink-0 mt-0.5" />
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold">
                      Admin &amp; Co-Admin Activity Audit Log
                    </h2>
                    <p className="text-xs text-[#57534E]">
                      Persistent MongoDB Atlas record of logins, notes edits, student updates,
                      assignment changes, and grading actions.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleRefreshAuditLogs()}
                    disabled={loadingAudit || clearingAudit || !mongoConfigured}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingAudit ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>

                  {auditLogs.length > 0 && (
                    <>
                      <button
                        type="button"
                        disabled={clearingAudit || !mongoConfigured}
                        onClick={() => void handleClearAuditLogs(7)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#FFF3EB] text-[#57534E] hover:text-[#F26419] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                      >
                        <span>Prune &gt;7d</span>
                      </button>

                      {confirmClearAudit ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={clearingAudit || !mongoConfigured}
                            onClick={() => void handleClearAuditLogs()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E53935] hover:bg-[#DC2626] text-white eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{clearingAudit ? 'Clearing...' : 'Confirm Clear All'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearAudit(false)}
                            className="px-2.5 py-2 rounded-xl bg-white border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#57534E] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={clearingAudit || !mongoConfigured}
                          onClick={() => setConfirmClearAudit(true)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#FEE2E2] text-[#E53935] border border-[#FECACA] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear Logs</span>
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {auditMsg && (
                <div
                  role="status"
                  className="rounded-xl p-3 text-xs flex items-center gap-2 bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                  <span>{auditMsg}</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: 'all', label: `All (${auditLogs.length})` },
                      { key: 'coadmin', label: 'Co-Admins' },
                      { key: 'superadmin', label: 'Super Admin' },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setAuditRoleFilter(item.key)}
                      className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold cursor-pointer ${
                        auditRoleFilter === item.key
                          ? 'bg-[#221D19] text-[#F5F0E8]'
                          : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Filter by actor, action, target..."
                    className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                  />
                </div>
              </div>

              {filteredAuditLogs.length === 0 ? (
                <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-6 text-center text-xs text-[#78716C]">
                  No activity logged yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse min-w-[760px]">
                    <thead>
                      <tr className="border-b border-[#E7E1D6] eyantra-mono text-[10px] uppercase text-[#78716C]">
                        <th className="py-2 pr-3">When</th>
                        <th className="py-2 pr-3">Actor &amp; Role</th>
                        <th className="py-2 pr-3">Action</th>
                        <th className="py-2 pr-3">Target</th>
                        <th className="py-2">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFEAE1]">
                      {filteredAuditLogs.map((log) => (
                        <tr key={log.id} className="hover:bg-[#FAF7F2]/60 align-top">
                          <td className="py-2.5 pr-3 eyantra-mono text-[11px] text-[#78716C] whitespace-nowrap">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="font-bold text-[#1C1917]">{log.actor}</div>
                            <span
                              className={`inline-block mt-0.5 eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                log.actorRole === 'superadmin'
                                  ? 'bg-[#221D19] text-[#F26419]'
                                  : 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                              }`}
                            >
                              {log.actorRole === 'superadmin' ? 'SUPER ADMIN' : 'CO-ADMIN'}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 eyantra-mono text-[11px] font-bold text-[#1C1917]">
                            {log.action}
                          </td>
                          <td className="py-2.5 pr-3 text-xs font-semibold text-[#57534E]">
                            {log.target}
                          </td>
                          <td className="py-2.5 text-xs text-[#57534E]">
                            <div>{log.details || '—'}</div>
                            {log.ip && (
                              <div className="eyantra-mono text-[10px] text-[#A89F96] mt-0.5">
                                IP: {log.ip}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
            </div>
          </main>
        )}
      </div>

      <datalist id="admin-club-categories">
        {SUGGESTED_CLUB_CATEGORIES.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </datalist>

      {/* Compact In-Theme Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile admin sections"
        className="md:hidden shrink-0 bg-white/95 backdrop-blur text-[#1C1917] border-t border-[#E7E1D6] flex overflow-x-auto z-30"
      >
        {adminTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateTab(tab.id)}
              className={`min-w-[66px] flex-1 py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition shrink-0 ${
                isActive ? 'text-[#F26419] bg-[#FFF3EB]' : 'text-[#57534E]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="eyantra-mono text-[8.5px] font-bold truncate max-w-full">
                {tab.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
