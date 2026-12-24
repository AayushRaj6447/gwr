import type { NotesModuleKey } from './notesTypes';

export type SubmissionStatus = 'submitted' | 'reviewed' | 'needs_revision';
export type TaskMode = 'individual' | 'team';
export type SubmissionFormat = 'any' | 'link' | 'text' | 'file' | 'playground';
export type PlaygroundId = 'line-follower-pid';
export type ForumChannel =
  | 'general'
  | 'task-doubts'
  | 'kinematics'
  | 'control-systems'
  | 'processor-power'
  | 'image-processing'
  | 'team';

export interface StudentProfile {
  id: string;
  email: string;
  roll: string;
  batch: string;
  batchYear: number;
  name: string;
  avatarUrl: string;
  googleAvatarUrl: string;
  branch: string;
  clubTrack: string;
  githubUrl: string;
  linkedinUrl: string;
  phone: string;
  bio: string;
  teamId: string | null;
  completedModules: NotesModuleKey[];
  role: 'student';
  createdAt: string;
  lastLoginAt: string;
}

export interface ClubTask {
  id: string;
  taskNumber?: number;
  playgroundId?: PlaygroundId | '';
  title: string;
  moduleKey: string;
  taskMode: TaskMode;
  submissionFormat: SubmissionFormat;
  description: string;
  dueDate: string;
  maxMarks: number;
  resourceUrl: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Backwards-compatible alias */
export type ClubAssignment = ClubTask;

export interface PlaygroundEvalBreakdown {
  completion: number;
  accuracy: number;
  speed: number;
  smoothness: number;
  elapsedSec: number;
  progressPct: number;
  maeCm: number;
}

export interface TaskSubmission {
  id: string;
  assignmentId: string;
  teamId: string | null;
  teamName: string;
  studentEmail: string;
  studentRoll: string;
  studentName: string;
  studentBatch: string;
  submissionUrl: string;
  notes: string;
  attachmentName: string;
  attachmentType: string;
  attachmentDataUrl: string;
  attempts?: number;
  bestScore?: number | null;
  latestScore?: number | null;
  code?: string;
  evalBreakdown?: PlaygroundEvalBreakdown | null;
  status: SubmissionStatus;
  score: number | null;
  feedback: string;
  submittedAt: string;
  reviewedAt: string | null;
}

/** Backwards-compatible alias */
export type AssignmentSubmission = TaskSubmission;

export interface ClubTeamMember {
  email: string;
  roll: string;
  batch: string;
  name: string;
  avatarUrl: string;
}

export interface ClubTeam {
  id: string;
  name: string;
  joinCode: string;
  track: string;
  leaderEmail: string;
  memberEmails: string[];
  members: ClubTeamMember[];
  createdAt: string;
  updatedAt: string;
}

export interface ClubSettings {
  restrictToRoster: boolean;
  maxTeamSize: number;
  allowStudentTeamCreation: boolean;
  updatedAt: string;
}

export interface AllowedRollEntry {
  id: string;
  email: string;
  roll: string;
  batch: string;
  note: string;
  addedBy: string;
  createdAt: string;
}

export interface CoAdminAccount {
  id: string;
  email: string;
  roll: string;
  batch: string;
  name: string;
  avatarUrl: string;
  active: boolean;
  isDefaultEnv: boolean;
  addedBy: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminProfile {
  actorKey: string;
  role: 'superadmin' | 'coadmin';
  username: string;
  email: string;
  roll: string;
  batch: string;
  name: string;
  designation: string;
  avatarUrl: string;
  googleAvatarUrl: string;
  branch: string;
  clubTrack: string;
  githubUrl: string;
  linkedinUrl: string;
  phone: string;
  bio: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  actorRole: 'superadmin' | 'coadmin';
  action: string;
  target: string;
  details: string;
  ip: string;
  createdAt: string;
}

export interface ForumThread {
  id: string;
  title: string;
  body: string;
  codeSnippet: string;
  channel: ForumChannel;
  teamId: string | null;
  taskId: string | null;
  taskTitle: string;
  authorEmail: string;
  authorRoll: string;
  authorBatch: string;
  authorName: string;
  authorAvatar: string;
  authorRole: 'student' | 'coadmin' | 'superadmin';
  resolved: boolean;
  acceptedReplyId: string | null;
  pinned: boolean;
  locked: boolean;
  replyCount: number;
  createdAt: string;
  lastActivityAt: string;
}

export interface ForumReply {
  id: string;
  threadId: string;
  body: string;
  codeSnippet: string;
  authorEmail: string;
  authorRoll: string;
  authorBatch: string;
  authorName: string;
  authorAvatar: string;
  authorRole: 'student' | 'coadmin' | 'superadmin';
  createdAt: string;
}

export interface AtlasStorageStats {
  dataSizeBytes: number;
  storageSizeBytes: number;
  indexSizeBytes: number;
  totalUsedBytes: number;
  limitBytes: number;
  collectionsCount: number;
}

export const SUGGESTED_CLUB_CATEGORIES = [
  { key: 'General', label: 'General' },
  { key: 'kinematics', label: 'Kinematics' },
  { key: 'control-systems', label: 'Control Systems' },
  { key: 'processor-power', label: 'Processor and Power Architecture' },
  { key: 'image-processing', label: 'Image Processing' },
  { key: 'Mechanical & CAD', label: 'Mechanical & CAD' },
  { key: 'Embedded & PCB', label: 'Embedded & PCB' },
  { key: 'ROS 2 & Software', label: 'ROS 2 & Software' },
  { key: 'Workshop & Ops', label: 'Workshop & Ops' },
] as const;

export function formatCategoryLabel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return 'General';
  const match = SUGGESTED_CLUB_CATEGORIES.find(
    (c) => c.key.toLowerCase() === trimmed.toLowerCase()
  );
  return match ? match.label : trimmed;
}

export const FORUM_CHANNELS: readonly { key: ForumChannel; label: string }[] = [
  { key: 'general', label: 'General Club' },
  { key: 'task-doubts', label: 'Task Doubts' },
  { key: 'kinematics', label: 'Kinematics' },
  { key: 'control-systems', label: 'Control Systems' },
  { key: 'processor-power', label: 'Processor & Power' },
  { key: 'image-processing', label: 'Image Processing' },
  { key: 'team', label: 'My Team' },
] as const;

export const BIT_MESRA_BRANCHES = [
  'CSE',
  'AIML',
  'ECE',
  'EEE',
  'MECH',
  'PIE',
  'CHEM',
  'CIVIL',
  'BIOTECH',
  'QEDS',
  'OTHER',
] as const;

export const BIT_MESRA_EMAIL_REGEX = /^btech(\d{3,6})\.(2\d)@bitmesra\.ac\.in$/i;

export interface ParsedBitMesraEmail {
  email: string;
  roll: string;
  batch: string;
  batchYear: number;
}

/**
 * Validates and parses BIT Mesra student/co-admin email format:
 * btechXXX..XXXXXX.2X@bitmesra.ac.in (e.g. btech10148.25@bitmesra.ac.in, btech368.25@bitmesra.ac.in).
 */
export function parseBitMesraEmail(rawEmail: string): ParsedBitMesraEmail | null {
  const email = rawEmail.trim().toLowerCase();
  const match = BIT_MESRA_EMAIL_REGEX.exec(email);
  if (!match) return null;
  const roll = match[1];
  const batch = match[2];
  return {
    email,
    roll,
    batch,
    batchYear: 2000 + Number(batch),
  };
}

export function buildBitMesraEmail(roll: string, batch: string): ParsedBitMesraEmail | null {
  const cleanRoll = roll.trim().replace(/^btech/i, '');
  const cleanBatch = batch.trim().replace(/^20/, '');
  return parseBitMesraEmail(`btech${cleanRoll}.${cleanBatch}@bitmesra.ac.in`);
}
