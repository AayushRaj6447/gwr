import type { NotesModuleKey } from './notesTypes';

export type SubmissionStatus = 'submitted' | 'reviewed' | 'needs_revision';

export interface StudentProfile {
  id: string;
  email: string;
  roll: string;
  batch: string;
  batchYear: number;
  name: string;
  avatarUrl: string;
  branch: string;
  clubTrack: NotesModuleKey;
  githubUrl: string;
  linkedinUrl: string;
  phone: string;
  bio: string;
  completedModules: NotesModuleKey[];
  role: 'student';
  createdAt: string;
  lastLoginAt: string;
}

export interface ClubAssignment {
  id: string;
  title: string;
  moduleKey: NotesModuleKey;
  description: string;
  dueDate: string;
  maxMarks: number;
  resourceUrl: string;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  studentEmail: string;
  studentRoll: string;
  studentName: string;
  studentBatch: string;
  submissionUrl: string;
  notes: string;
  status: SubmissionStatus;
  score: number | null;
  feedback: string;
  submittedAt: string;
  reviewedAt: string | null;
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
