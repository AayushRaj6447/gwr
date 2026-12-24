import crypto from 'node:crypto';
import { ObjectId, type WithId, type Document } from 'mongodb';
import { getClubDb, isMongoConfigured } from './mongodb';
import {
  BIT_MESRA_BRANCHES,
  parseBitMesraEmail,
  type AdminProfile,
  type AllowedRollEntry,
  type AssignmentSubmission,
  type AtlasStorageStats,
  type AuditLogEntry,
  type ClubAssignment,
  type ClubSettings,
  type ClubTeam,
  type ClubTeamMember,
  type PlaygroundEvalBreakdown,
  type PlaygroundId,
  type StudentProfile,
  type SubmissionFormat,
  type SubmissionStatus,
  type TaskMode,
  type CoAdminAccount,
} from './clubTypes';
import type { LineFollowerEvalResult } from './lineFollowerEngine';
import { isNotesModuleKey, type NotesModuleKey } from './notesTypes';

function toIsoString(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function sanitizeHttpUrl(raw: unknown, maxLen = 300): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, maxLen);
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Reject invalid URLs
  }
  return '';
}

function sanitizeCategory(raw: unknown, fallback = 'General'): string {
  if (typeof raw !== 'string') return fallback;
  const clean = raw.trim().replace(/\s+/g, ' ').slice(0, 60);
  return clean || fallback;
}

function sanitizeSubmissionFormat(raw: unknown): SubmissionFormat {
  if (
    raw === 'link' ||
    raw === 'text' ||
    raw === 'file' ||
    raw === 'playground' ||
    raw === 'any'
  ) {
    return raw;
  }
  return 'any';
}

function sanitizePlaygroundId(raw: unknown): PlaygroundId | '' {
  if (raw === 'line-follower-pid') return 'line-follower-pid';
  return '';
}

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'text/plain',
  'text/csv',
  'application/json',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function sanitizeSubmissionAttachment(
  nameRaw: unknown,
  dataUrlRaw: unknown
): { name: string; mime: string; dataUrl: string } | null {
  if (typeof dataUrlRaw !== 'string' || !dataUrlRaw.trim()) return null;
  const trimmed = dataUrlRaw.trim();
  if (trimmed.length > 620_000) {
    throw new Error(
      'Uploaded file is too large (max ~450 KB direct upload). For larger files, paste a Drive or GitHub link.'
    );
  }
  const match = /^data:([a-z0-9.+\-\/]+);base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error('Invalid file encoding.');
  }
  const rawMime = match[1].toLowerCase();
  if (rawMime === 'text/html' || rawMime === 'image/svg+xml' || rawMime.includes('javascript')) {
    throw new Error('This file type is not allowed for security reasons.');
  }
  const mime = ALLOWED_ATTACHMENT_MIMES.has(rawMime) ? rawMime : 'application/octet-stream';
  const cleanName =
    (typeof nameRaw === 'string' ? nameRaw : 'attachment')
      .replace(/[^a-zA-Z0-9._\-\s]/g, '_')
      .trim()
      .slice(0, 100) || 'attachment';
  return {
    name: cleanName,
    mime,
    dataUrl: `data:${mime};base64,${match[2]}`,
  };
}

function sanitizeAvatarUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (
    /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/i.test(trimmed) &&
    trimmed.length <= 95_000
  ) {
    return trimmed;
  }
  const http = sanitizeHttpUrl(trimmed, 500);
  return http || null;
}

function serializeStudent(doc: WithId<Document>): StudentProfile {
  const completedRaw = Array.isArray(doc.completedModules) ? doc.completedModules : [];
  const completedModules = completedRaw.filter((m): m is NotesModuleKey => isNotesModuleKey(m));
  const googleAvatarUrl = String(doc.googleAvatarUrl ?? '');
  const avatarUrl = String(doc.avatarUrl ?? '') || googleAvatarUrl;

  return {
    id: doc._id.toString(),
    email: String(doc.email ?? ''),
    roll: String(doc.roll ?? ''),
    batch: String(doc.batch ?? ''),
    batchYear: typeof doc.batchYear === 'number' ? doc.batchYear : 2000 + Number(doc.batch || 0),
    name: String(doc.name ?? 'BIT Mesra Student'),
    avatarUrl,
    googleAvatarUrl,
    branch: String(doc.branch ?? ''),
    clubTrack: sanitizeCategory(doc.clubTrack, 'General'),
    githubUrl: String(doc.githubUrl ?? ''),
    linkedinUrl: String(doc.linkedinUrl ?? ''),
    phone: String(doc.phone ?? ''),
    bio: String(doc.bio ?? ''),
    teamId: typeof doc.teamId === 'string' && doc.teamId ? doc.teamId : null,
    completedModules,
    role: 'student',
    createdAt: toIsoString(doc.createdAt),
    lastLoginAt: toIsoString(doc.lastLoginAt),
  };
}

function serializeAssignment(doc: WithId<Document>): ClubAssignment {
  const taskMode: TaskMode = doc.taskMode === 'team' ? 'team' : 'individual';
  const taskNumber =
    typeof doc.taskNumber === 'number' && Number.isFinite(doc.taskNumber) && doc.taskNumber > 0
      ? Math.floor(doc.taskNumber)
      : undefined;
  const playgroundId = sanitizePlaygroundId(doc.playgroundId);

  return {
    id: doc._id.toString(),
    ...(taskNumber !== undefined ? { taskNumber } : {}),
    ...(playgroundId ? { playgroundId } : {}),
    title: String(doc.title ?? ''),
    moduleKey: sanitizeCategory(doc.moduleKey, 'General'),
    taskMode,
    submissionFormat: sanitizeSubmissionFormat(doc.submissionFormat),
    description: String(doc.description ?? ''),
    dueDate: String(doc.dueDate ?? ''),
    maxMarks: typeof doc.maxMarks === 'number' ? doc.maxMarks : 100,
    resourceUrl: String(doc.resourceUrl ?? ''),
    published: Boolean(doc.published),
    createdAt: toIsoString(doc.createdAt),
    updatedAt: toIsoString(doc.updatedAt),
  };
}

function serializeSubmission(doc: WithId<Document>): AssignmentSubmission {
  const rawStatus = doc.status;
  const status: SubmissionStatus =
    rawStatus === 'reviewed' || rawStatus === 'needs_revision' ? rawStatus : 'submitted';
  const rawEval = doc.evalBreakdown as Record<string, unknown> | undefined;
  const evalBreakdown: PlaygroundEvalBreakdown | null =
    rawEval && typeof rawEval === 'object'
      ? {
          completion: Number(rawEval.completion ?? 0),
          accuracy: Number(rawEval.accuracy ?? 0),
          speed: Number(rawEval.speed ?? 0),
          smoothness: Number(rawEval.smoothness ?? 0),
          elapsedSec: Number(rawEval.elapsedSec ?? 0),
          progressPct: Number(rawEval.progressPct ?? 0),
          maeCm: Number(rawEval.maeCm ?? 0),
        }
      : null;

  return {
    id: doc._id.toString(),
    assignmentId: String(doc.assignmentId ?? ''),
    teamId: typeof doc.teamId === 'string' && doc.teamId ? doc.teamId : null,
    teamName: String(doc.teamName ?? ''),
    studentEmail: String(doc.studentEmail ?? ''),
    studentRoll: String(doc.studentRoll ?? ''),
    studentName: String(doc.studentName ?? ''),
    studentBatch: String(doc.studentBatch ?? ''),
    submissionUrl: String(doc.submissionUrl ?? ''),
    notes: String(doc.notes ?? ''),
    attachmentName: String(doc.attachmentName ?? ''),
    attachmentType: String(doc.attachmentType ?? ''),
    attachmentDataUrl: String(doc.attachmentDataUrl ?? ''),
    ...(typeof doc.attempts === 'number' ? { attempts: doc.attempts } : {}),
    ...(typeof doc.bestScore === 'number' ? { bestScore: doc.bestScore } : {}),
    ...(typeof doc.latestScore === 'number' ? { latestScore: doc.latestScore } : {}),
    ...(typeof doc.code === 'string' ? { code: doc.code } : {}),
    ...(evalBreakdown ? { evalBreakdown } : {}),
    status,
    score: typeof doc.score === 'number' ? doc.score : null,
    feedback: String(doc.feedback ?? ''),
    submittedAt: toIsoString(doc.submittedAt),
    reviewedAt: doc.reviewedAt ? toIsoString(doc.reviewedAt) : null,
  };
}

// ============================================================================
// CLUB SETTINGS & ROBOLUTION ROSTER ALLOWLIST
// ============================================================================
const DEFAULT_SEED_EMAIL = 'btech10148.25@bitmesra.ac.in';

export async function getClubSettings(): Promise<ClubSettings> {
  if (!isMongoConfigured()) {
    return {
      restrictToRoster: true,
      maxTeamSize: 4,
      allowStudentTeamCreation: false,
      updatedAt: new Date(0).toISOString(),
    };
  }
  const db = await getClubDb();
  const doc = await db.collection('club_settings').findOne({ _id: 'global' as unknown as ObjectId });
  if (!doc) {
    return {
      restrictToRoster: true,
      maxTeamSize: 4,
      allowStudentTeamCreation: false,
      updatedAt: new Date().toISOString(),
    };
  }
  return {
    restrictToRoster: doc.restrictToRoster !== false,
    maxTeamSize:
      typeof doc.maxTeamSize === 'number' && doc.maxTeamSize >= 1 && doc.maxTeamSize <= 10
        ? Math.floor(doc.maxTeamSize)
        : 4,
    allowStudentTeamCreation: doc.allowStudentTeamCreation === true,
    updatedAt: toIsoString(doc.updatedAt),
  };
}

export async function updateClubSettings(raw: Record<string, unknown>): Promise<ClubSettings> {
  const db = await getClubDb();
  const current = await getClubSettings();
  const patch: Record<string, unknown> = {
    restrictToRoster:
      typeof raw.restrictToRoster === 'boolean' ? raw.restrictToRoster : current.restrictToRoster,
    allowStudentTeamCreation:
      typeof raw.allowStudentTeamCreation === 'boolean'
        ? raw.allowStudentTeamCreation
        : current.allowStudentTeamCreation,
    maxTeamSize: current.maxTeamSize,
    updatedAt: new Date(),
  };

  if (raw.maxTeamSize !== undefined) {
    const n = Number(raw.maxTeamSize);
    if (Number.isFinite(n) && n >= 1 && n <= 10) {
      patch.maxTeamSize = Math.floor(n);
    }
  }

  await db
    .collection('club_settings')
    .updateOne(
      { _id: 'global' as unknown as ObjectId },
      { $set: patch },
      { upsert: true }
    );
  return getClubSettings();
}

async function ensureDefaultAllowedRollSeed(): Promise<void> {
  const db = await getClubDb();
  const settingsDoc = await db
    .collection('club_settings')
    .findOne({ _id: 'global' as unknown as ObjectId });
  if (settingsDoc?.rosterSeeded) return;

  const count = await db.collection('allowed_rolls').countDocuments();
  if (count === 0) {
    const parsed = parseBitMesraEmail(DEFAULT_SEED_EMAIL);
    if (parsed) {
      await db.collection('allowed_rolls').updateOne(
        { email: parsed.email },
        {
          $setOnInsert: {
            email: parsed.email,
            roll: parsed.roll,
            batch: parsed.batch,
            note: 'Initial club seed',
            addedBy: 'system',
            createdAt: new Date(),
          },
        },
        { upsert: true }
      );
    }
  }

  await db
    .collection('club_settings')
    .updateOne(
      { _id: 'global' as unknown as ObjectId },
      { $set: { rosterSeeded: true } },
      { upsert: true }
    );
}

export async function listAllowedRolls(): Promise<AllowedRollEntry[]> {
  if (!isMongoConfigured()) return [];
  await ensureDefaultAllowedRollSeed();
  const db = await getClubDb();
  const docs = await db
    .collection('allowed_rolls')
    .find({})
    .sort({ batch: -1, roll: 1 })
    .limit(1000)
    .toArray();
  return docs.map((doc) => ({
    id: doc._id.toString(),
    email: String(doc.email ?? ''),
    roll: String(doc.roll ?? ''),
    batch: String(doc.batch ?? ''),
    note: String(doc.note ?? ''),
    addedBy: String(doc.addedBy ?? 'admin'),
    createdAt: toIsoString(doc.createdAt),
  }));
}

export async function addAllowedRolls(
  entries: Array<{ email: string; note?: string }>,
  addedBy: string
): Promise<{ addedCount: number; list: AllowedRollEntry[] }> {
  const db = await getClubDb();
  const now = new Date();
  let addedCount = 0;

  for (const item of entries) {
    const parsed = parseBitMesraEmail(item.email);
    if (!parsed) continue;
    const res = await db.collection('allowed_rolls').updateOne(
      { email: parsed.email },
      {
        $setOnInsert: {
          email: parsed.email,
          roll: parsed.roll,
          batch: parsed.batch,
          note: (item.note ?? '').trim().slice(0, 120),
          addedBy,
          createdAt: now,
        },
      },
      { upsert: true }
    );
    if (res.upsertedCount > 0) addedCount += 1;
  }

  return { addedCount, list: await listAllowedRolls() };
}

export async function removeAllowedRoll(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const db = await getClubDb();
  const res = await db.collection('allowed_rolls').deleteOne({ _id: new ObjectId(id) });
  return res.deletedCount > 0;
}

export async function isStudentAllowedInRoster(rawEmail: string): Promise<boolean> {
  const parsed = parseBitMesraEmail(rawEmail);
  if (!parsed) return false;

  const envAllow = process.env.STUDENT_ALLOWLIST_EMAILS?.trim();
  if (envAllow === '*') return true;

  if (!isMongoConfigured()) {
    return parsed.email === DEFAULT_SEED_EMAIL;
  }

  const settings = await getClubSettings();
  if (!settings.restrictToRoster) {
    return true;
  }

  await ensureDefaultAllowedRollSeed();
  const db = await getClubDb();
  const match = await db.collection('allowed_rolls').findOne({ email: parsed.email });
  return Boolean(match);
}

// ============================================================================
// STUDENTS
// ============================================================================
export async function upsertStudentFromGoogle(params: {
  email: string;
  roll: string;
  batch: string;
  batchYear: number;
  name: string;
  avatarUrl: string;
  googleSub: string;
}): Promise<StudentProfile> {
  const db = await getClubDb();
  const students = db.collection('students');
  const now = new Date();
  const googleName = params.name.trim().slice(0, 100) || `Roll ${params.roll}`;

  const existing = await students.findOne({ email: params.email });
  if (!existing) {
    const insertDoc = {
      email: params.email,
      roll: params.roll,
      batch: params.batch,
      batchYear: params.batchYear,
      name: googleName,
      avatarUrl: params.avatarUrl,
      googleAvatarUrl: params.avatarUrl,
      googleSub: params.googleSub,
      branch: '',
      clubTrack: 'General',
      githubUrl: '',
      linkedinUrl: '',
      phone: '',
      bio: '',
      teamId: null as string | null,
      completedModules: [] as NotesModuleKey[],
      role: 'student' as const,
      createdAt: now,
      lastLoginAt: now,
    };
    const res = await students.insertOne(insertDoc);
    return serializeStudent({ _id: res.insertedId, ...insertDoc });
  }

  const existingName = String(existing.name ?? '').trim();
  const shouldHydrateGoogleName =
    !existingName || existingName === 'BIT Mesra Student' || existingName.startsWith('Roll ');

  await students.updateOne(
    { _id: existing._id },
    {
      $set: {
        googleSub: params.googleSub,
        googleAvatarUrl: params.avatarUrl || String(existing.googleAvatarUrl ?? ''),
        ...(!existing.avatarUrl && params.avatarUrl ? { avatarUrl: params.avatarUrl } : {}),
        ...(shouldHydrateGoogleName ? { name: googleName } : {}),
        lastLoginAt: now,
      },
    }
  );

  const updated = await students.findOne({ _id: existing._id });
  return serializeStudent(updated ?? existing);
}

export async function getStudentByEmail(email: string): Promise<StudentProfile | null> {
  const db = await getClubDb();
  const doc = await db.collection('students').findOne({ email: email.trim().toLowerCase() });
  return doc ? serializeStudent(doc) : null;
}

export async function updateStudentProfile(
  email: string,
  raw: Record<string, unknown>
): Promise<StudentProfile | null> {
  const db = await getClubDb();
  const patch: Record<string, unknown> = {};

  if (typeof raw.name === 'string') {
    const name = raw.name.trim().slice(0, 100);
    if (name.length >= 2) patch.name = name;
  }
  if ('avatarUrl' in raw) {
    const sanitized = sanitizeAvatarUrl(raw.avatarUrl);
    if (sanitized !== null) {
      patch.avatarUrl = sanitized;
    }
  }
  if (typeof raw.branch === 'string') {
    const upper = raw.branch.trim().toUpperCase().slice(0, 24);
    if (!upper || (BIT_MESRA_BRANCHES as readonly string[]).includes(upper)) {
      patch.branch = upper;
    }
  }
  if (typeof raw.clubTrack === 'string' && raw.clubTrack.trim()) {
    patch.clubTrack = sanitizeCategory(raw.clubTrack);
  }
  if ('githubUrl' in raw) {
    patch.githubUrl = sanitizeHttpUrl(raw.githubUrl);
  }
  if ('linkedinUrl' in raw) {
    patch.linkedinUrl = sanitizeHttpUrl(raw.linkedinUrl);
  }
  if (typeof raw.phone === 'string') {
    patch.phone = raw.phone.replace(/[^\d+\-\s()]/g, '').trim().slice(0, 20);
  }
  if (typeof raw.bio === 'string') {
    patch.bio = raw.bio.trim().slice(0, 320);
  }
  if (Array.isArray(raw.completedModules)) {
    patch.completedModules = Array.from(
      new Set(raw.completedModules.filter((m): m is NotesModuleKey => isNotesModuleKey(m)))
    );
  }

  if (Object.keys(patch).length > 0) {
    await db
      .collection('students')
      .updateOne({ email: email.trim().toLowerCase() }, { $set: patch });
  }

  return getStudentByEmail(email);
}

export async function listAllStudents(): Promise<StudentProfile[]> {
  const db = await getClubDb();
  const docs = await db
    .collection('students')
    .find({})
    .sort({ batch: -1, roll: 1 })
    .limit(500)
    .toArray();
  return docs.map(serializeStudent);
}

export async function deleteStudentByEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const db = await getClubDb();
  const student = await getStudentByEmail(normalized);
  if (student?.teamId) {
    await removeMemberFromTeam(student.teamId, normalized).catch(() => undefined);
  }
  const res = await db.collection('students').deleteOne({ email: normalized });
  if (res.deletedCount > 0) {
    await db.collection('submissions').deleteMany({ studentEmail: normalized });
    return true;
  }
  return false;
}

// ============================================================================
// TEAMS
// ============================================================================
async function hydrateTeams(teamDocs: WithId<Document>[]): Promise<ClubTeam[]> {
  if (teamDocs.length === 0) return [];
  const db = await getClubDb();
  const allEmails = Array.from(
    new Set(
      teamDocs.flatMap((t) =>
        Array.isArray(t.memberEmails) ? t.memberEmails.map((e) => String(e).toLowerCase()) : []
      )
    )
  );
  const studentDocs = allEmails.length
    ? await db
        .collection('students')
        .find({ email: { $in: allEmails } })
        .toArray()
    : [];
  const studentMap = new Map<string, StudentProfile>();
  for (const doc of studentDocs) {
    const s = serializeStudent(doc);
    studentMap.set(s.email, s);
  }

  return teamDocs.map((doc) => {
    const memberEmails = Array.isArray(doc.memberEmails)
      ? doc.memberEmails.map((e) => String(e).toLowerCase())
      : [];
    const members: ClubTeamMember[] = memberEmails.map((email) => {
      const s = studentMap.get(email);
      if (s) {
        return {
          email: s.email,
          roll: s.roll,
          batch: s.batch,
          name: s.name,
          avatarUrl: s.avatarUrl,
        };
      }
      const parsed = parseBitMesraEmail(email);
      return {
        email,
        roll: parsed?.roll ?? '',
        batch: parsed?.batch ?? '',
        name: email.split('@')[0],
        avatarUrl: '',
      };
    });

    return {
      id: doc._id.toString(),
      name: String(doc.name ?? ''),
      joinCode: String(doc.joinCode ?? ''),
      track: sanitizeCategory(doc.track, 'General'),
      leaderEmail: String(doc.leaderEmail ?? ''),
      memberEmails,
      members,
      createdAt: toIsoString(doc.createdAt),
      updatedAt: toIsoString(doc.updatedAt),
    };
  });
}

export async function getTeamById(teamId: string): Promise<ClubTeam | null> {
  if (!ObjectId.isValid(teamId)) return null;
  const db = await getClubDb();
  const doc = await db.collection('teams').findOne({ _id: new ObjectId(teamId) });
  if (!doc) return null;
  const [hydrated] = await hydrateTeams([doc]);
  return hydrated ?? null;
}

export async function getTeamForStudent(email: string): Promise<ClubTeam | null> {
  const db = await getClubDb();
  const doc = await db.collection('teams').findOne({ memberEmails: email.trim().toLowerCase() });
  if (!doc) return null;
  const [hydrated] = await hydrateTeams([doc]);
  return hydrated ?? null;
}

export async function listAllTeams(): Promise<ClubTeam[]> {
  const db = await getClubDb();
  const docs = await db.collection('teams').find({}).sort({ createdAt: -1 }).limit(300).toArray();
  return hydrateTeams(docs);
}

function generateTeamJoinCode(): string {
  return `ROBO-${crypto.randomInt(1000, 9999)}`;
}

export async function createTeamForStudent(params: {
  name: string;
  track: string;
  student: StudentProfile;
}): Promise<ClubTeam> {
  const settings = await getClubSettings();
  if (!settings.allowStudentTeamCreation) {
    throw new Error('Team creation is currently disabled.');
  }
  const existingTeam = await getTeamForStudent(params.student.email);
  if (existingTeam) {
    throw new Error('You are already in a team. Leave your current team first.');
  }

  const cleanName = params.name.trim().slice(0, 60);
  if (cleanName.length < 2) {
    throw new Error('Team name must be at least 2 characters.');
  }

  const db = await getClubDb();
  const now = new Date();
  let joinCode = generateTeamJoinCode();
  for (let i = 0; i < 5; i++) {
    const dup = await db.collection('teams').findOne({ joinCode });
    if (!dup) break;
    joinCode = generateTeamJoinCode();
  }

  const doc = {
    name: cleanName,
    joinCode,
    track: sanitizeCategory(params.track, 'General'),
    leaderEmail: params.student.email,
    memberEmails: [params.student.email],
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection('teams').insertOne(doc);
  const teamId = res.insertedId.toString();
  await db
    .collection('students')
    .updateOne({ email: params.student.email }, { $set: { teamId } });

  const created = await getTeamById(teamId);
  if (!created) throw new Error('Failed to create team.');
  return created;
}

export async function joinTeamByCode(params: {
  joinCode: string;
  student: StudentProfile;
}): Promise<ClubTeam> {
  const settings = await getClubSettings();
  if (!settings.allowStudentTeamCreation) {
    throw new Error('Teaming up is currently disabled.');
  }
  const existingTeam = await getTeamForStudent(params.student.email);
  if (existingTeam) {
    throw new Error('You are already in a team. Leave your current team first.');
  }

  const cleanCode = params.joinCode.trim().toUpperCase();
  if (!cleanCode) throw new Error('Enter a team join code.');

  const db = await getClubDb();
  const teamDoc = await db.collection('teams').findOne({ joinCode: cleanCode });
  if (!teamDoc) {
    throw new Error('Team code not found. Double check the code from your teammate.');
  }

  const currentMembers = Array.isArray(teamDoc.memberEmails)
    ? teamDoc.memberEmails.map((e) => String(e).toLowerCase())
    : [];
  if (currentMembers.length >= settings.maxTeamSize) {
    throw new Error(
      `This team is already full (max ${settings.maxTeamSize} member${settings.maxTeamSize === 1 ? '' : 's'} allowed).`
    );
  }

  await db.collection('teams').updateOne(
    { _id: teamDoc._id },
    {
      $addToSet: { memberEmails: params.student.email },
      $set: { updatedAt: new Date() },
    }
  );
  const teamId = teamDoc._id.toString();
  await db
    .collection('students')
    .updateOne({ email: params.student.email }, { $set: { teamId } });

  const updated = await getTeamById(teamId);
  if (!updated) throw new Error('Failed to join team.');
  return updated;
}

export async function removeMemberFromTeam(teamId: string, email: string): Promise<ClubTeam | null> {
  if (!ObjectId.isValid(teamId)) return null;
  const db = await getClubDb();
  const oid = new ObjectId(teamId);
  const teamDoc = await db.collection('teams').findOne({ _id: oid });
  if (!teamDoc) return null;

  const cleanEmail = email.trim().toLowerCase();
  const remaining = (Array.isArray(teamDoc.memberEmails) ? teamDoc.memberEmails : [])
    .map((e) => String(e).toLowerCase())
    .filter((e) => e !== cleanEmail);

  await db.collection('students').updateOne({ email: cleanEmail }, { $set: { teamId: null } });

  if (remaining.length === 0) {
    await db.collection('teams').deleteOne({ _id: oid });
    return null;
  }

  const nextLeader =
    String(teamDoc.leaderEmail ?? '').toLowerCase() === cleanEmail
      ? remaining[0]
      : String(teamDoc.leaderEmail ?? '');

  await db.collection('teams').updateOne(
    { _id: oid },
    {
      $set: {
        memberEmails: remaining,
        leaderEmail: nextLeader,
        updatedAt: new Date(),
      },
    }
  );

  return getTeamById(teamId);
}

export async function adminCreateOrUpdateTeam(raw: {
  id?: string;
  name?: string;
  track?: string;
  addEmail?: string;
  removeEmail?: string;
}): Promise<ClubTeam | null> {
  const db = await getClubDb();
  if (!raw.id) {
    const cleanName = (raw.name ?? '').trim().slice(0, 60);
    if (cleanName.length < 2) throw new Error('Team name is required.');
    const firstEmail = raw.addEmail ? parseBitMesraEmail(raw.addEmail)?.email : undefined;
    if (raw.addEmail && !firstEmail) {
      throw new Error('Member email must follow btechXXX.2X@bitmesra.ac.in.');
    }
    if (firstEmail) {
      const existing = await getTeamForStudent(firstEmail);
      if (existing) throw new Error(`${firstEmail} is already in team "${existing.name}".`);
    }
    const now = new Date();
    const doc = {
      name: cleanName,
      joinCode: generateTeamJoinCode(),
      track: sanitizeCategory(raw.track, 'General'),
      leaderEmail: firstEmail ?? '',
      memberEmails: firstEmail ? [firstEmail] : [],
      createdAt: now,
      updatedAt: now,
    };
    const res = await db.collection('teams').insertOne(doc);
    const teamId = res.insertedId.toString();
    if (firstEmail) {
      await db.collection('students').updateOne({ email: firstEmail }, { $set: { teamId } });
    }
    return getTeamById(teamId);
  }

  if (!ObjectId.isValid(raw.id)) return null;
  const oid = new ObjectId(raw.id);
  const existing = await db.collection('teams').findOne({ _id: oid });
  if (!existing) return null;

  if (raw.removeEmail) {
    return removeMemberFromTeam(raw.id, raw.removeEmail);
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (typeof raw.name === 'string' && raw.name.trim().length >= 2) {
    patch.name = raw.name.trim().slice(0, 60);
  }
  if (typeof raw.track === 'string' && raw.track.trim()) {
    patch.track = sanitizeCategory(raw.track);
  }

  if (raw.addEmail) {
    const parsed = parseBitMesraEmail(raw.addEmail);
    if (!parsed) throw new Error('Member email must follow btechXXX.2X@bitmesra.ac.in.');
    const otherTeam = await getTeamForStudent(parsed.email);
    if (otherTeam && otherTeam.id !== raw.id) {
      throw new Error(`${parsed.email} is already in team "${otherTeam.name}".`);
    }
    const settings = await getClubSettings();
    const curMembers = Array.isArray(existing.memberEmails) ? existing.memberEmails : [];
    if (curMembers.length >= settings.maxTeamSize && !curMembers.includes(parsed.email)) {
      throw new Error(`Team already at max size (${settings.maxTeamSize}). Increase limit first.`);
    }
    await db.collection('teams').updateOne(
      { _id: oid },
      {
        $addToSet: { memberEmails: parsed.email },
        $set: {
          ...patch,
          ...(!existing.leaderEmail ? { leaderEmail: parsed.email } : {}),
        },
      }
    );
    await db.collection('students').updateOne({ email: parsed.email }, { $set: { teamId: raw.id } });
  } else {
    await db.collection('teams').updateOne({ _id: oid }, { $set: patch });
  }

  return getTeamById(raw.id);
}

export async function adminDeleteTeam(teamId: string): Promise<boolean> {
  if (!ObjectId.isValid(teamId)) return false;
  const db = await getClubDb();
  const oid = new ObjectId(teamId);
  const res = await db.collection('teams').deleteOne({ _id: oid });
  if (res.deletedCount > 0) {
    await db.collection('students').updateMany({ teamId }, { $set: { teamId: null } });
    return true;
  }
  return false;
}

// ============================================================================
// TASKS & SUBMISSIONS
// ============================================================================
async function ensureDefaultTask1Seed(): Promise<void> {
  if (!isMongoConfigured()) return;
  const db = await getClubDb();
  const settingsDoc = await db
    .collection('club_settings')
    .findOne({ _id: 'global' as unknown as ObjectId });
  if (settingsDoc?.task1Seeded) return;

  const existing = await db
    .collection('assignments')
    .findOne({ playgroundId: 'line-follower-pid' });

  if (!existing) {
    const now = new Date();
    await db.collection('assignments').insertOne({
      taskNumber: 1,
      playgroundId: 'line-follower-pid',
      title: 'Autonomous Line Follower Bot (PID)',
      moduleKey: 'Control Systems',
      taskMode: 'individual' as TaskMode,
      submissionFormat: 'playground' as SubmissionFormat,
      description:
        'Program the 5-sensor differential-drive PID controller in Python inside ROBOLUTION Playground to navigate the official track from Start T-bar to Finish T-bar.',
      dueDate: '',
      maxMarks: 100,
      resourceUrl: '/instructions',
      published: true,
      createdAt: now,
      updatedAt: now,
    });
  }

  await db
    .collection('club_settings')
    .updateOne(
      { _id: 'global' as unknown as ObjectId },
      { $set: { task1Seeded: true }, $setOnInsert: { restrictToRoster: true, maxTeamSize: 4, allowStudentTeamCreation: false, updatedAt: new Date() } },
      { upsert: true }
    );
}

export async function getPlaygroundTask(
  playgroundId: PlaygroundId = 'line-follower-pid'
): Promise<ClubAssignment | null> {
  if (!isMongoConfigured()) return null;
  await ensureDefaultTask1Seed();
  const db = await getClubDb();
  const doc = await db.collection('assignments').findOne({ playgroundId, published: true });
  return doc ? serializeAssignment(doc) : null;
}

export async function listAssignments(options?: {
  includeUnpublished?: boolean;
}): Promise<ClubAssignment[]> {
  await ensureDefaultTask1Seed();
  const db = await getClubDb();
  const filter = options?.includeUnpublished ? {} : { published: true };
  const docs = await db
    .collection('assignments')
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  const serialized = docs.map(serializeAssignment);
  return serialized.sort((a, b) => {
    const na = a.taskNumber ?? Number.MAX_SAFE_INTEGER;
    const nb = b.taskNumber ?? Number.MAX_SAFE_INTEGER;
    if (na !== nb) return na - nb;
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export async function createAssignment(raw: Record<string, unknown>): Promise<ClubAssignment> {
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
  if (!title) {
    throw new Error('Task title is required.');
  }
  const moduleKey = sanitizeCategory(raw.moduleKey, 'General');
  const taskMode: TaskMode = raw.taskMode === 'team' ? 'team' : 'individual';
  const submissionFormat = sanitizeSubmissionFormat(raw.submissionFormat);
  const playgroundId =
    submissionFormat === 'playground'
      ? sanitizePlaygroundId(raw.playgroundId) || 'line-follower-pid'
      : '';
  const taskNumRaw = Number(raw.taskNumber);
  const taskNumber =
    Number.isFinite(taskNumRaw) && taskNumRaw >= 1 && taskNumRaw <= 999
      ? Math.floor(taskNumRaw)
      : undefined;
  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 2000) : '';
  const dueDate = typeof raw.dueDate === 'string' ? raw.dueDate.trim().slice(0, 40) : '';
  const maxMarksRaw = typeof raw.maxMarks === 'number' ? raw.maxMarks : Number(raw.maxMarks);
  const maxMarks =
    Number.isFinite(maxMarksRaw) && maxMarksRaw > 0 && maxMarksRaw <= 1000
      ? Math.round(maxMarksRaw)
      : 100;
  const resourceUrl =
    typeof raw.resourceUrl === 'string' && raw.resourceUrl.trim().startsWith('/')
      ? raw.resourceUrl.trim().slice(0, 200)
      : sanitizeHttpUrl(raw.resourceUrl, 500);
  const published = typeof raw.published === 'boolean' ? raw.published : true;

  const db = await getClubDb();
  const now = new Date();
  const doc = {
    ...(taskNumber !== undefined ? { taskNumber } : {}),
    ...(playgroundId ? { playgroundId } : {}),
    title,
    moduleKey,
    taskMode,
    submissionFormat,
    description,
    dueDate,
    maxMarks,
    resourceUrl,
    published,
    createdAt: now,
    updatedAt: now,
  };
  const res = await db.collection('assignments').insertOne(doc);
  return serializeAssignment({ _id: res.insertedId, ...doc });
}

export async function updateAssignment(
  id: string,
  raw: Record<string, unknown>
): Promise<ClubAssignment | null> {
  if (!ObjectId.isValid(id)) return null;
  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (typeof raw.title === 'string' && raw.title.trim()) {
    patch.title = raw.title.trim().slice(0, 140);
  }
  if (typeof raw.moduleKey === 'string' && raw.moduleKey.trim()) {
    patch.moduleKey = sanitizeCategory(raw.moduleKey);
  }
  if (raw.taskMode === 'team' || raw.taskMode === 'individual') {
    patch.taskMode = raw.taskMode;
  }
  if (raw.submissionFormat !== undefined) {
    patch.submissionFormat = sanitizeSubmissionFormat(raw.submissionFormat);
  }
  if (typeof raw.description === 'string') {
    patch.description = raw.description.trim().slice(0, 2000);
  }
  if (typeof raw.dueDate === 'string') {
    patch.dueDate = raw.dueDate.trim().slice(0, 40);
  }
  if (raw.maxMarks !== undefined) {
    const n = Number(raw.maxMarks);
    if (Number.isFinite(n) && n > 0 && n <= 1000) patch.maxMarks = Math.round(n);
  }
  if (raw.taskNumber !== undefined) {
    const n = Number(raw.taskNumber);
    if (Number.isFinite(n) && n >= 1 && n <= 999) patch.taskNumber = Math.floor(n);
  }
  if (raw.playgroundId !== undefined) {
    patch.playgroundId = sanitizePlaygroundId(raw.playgroundId);
  }
  if ('resourceUrl' in raw) {
    patch.resourceUrl =
      typeof raw.resourceUrl === 'string' && raw.resourceUrl.trim().startsWith('/')
        ? raw.resourceUrl.trim().slice(0, 200)
        : sanitizeHttpUrl(raw.resourceUrl, 500);
  }
  if (typeof raw.published === 'boolean') {
    patch.published = raw.published;
  }

  const db = await getClubDb();
  const oid = new ObjectId(id);
  await db.collection('assignments').updateOne({ _id: oid }, { $set: patch });
  const doc = await db.collection('assignments').findOne({ _id: oid });
  return doc ? serializeAssignment(doc) : null;
}

export async function deleteAssignment(id: string): Promise<boolean> {
  if (!ObjectId.isValid(id)) return false;
  const db = await getClubDb();
  const oid = new ObjectId(id);
  const res = await db.collection('assignments').deleteOne({ _id: oid });
  if (res.deletedCount > 0) {
    await db.collection('submissions').deleteMany({ assignmentId: id });
    return true;
  }
  return false;
}

export async function listSubmissionsForStudent(
  studentEmail: string,
  teamId?: string | null
): Promise<AssignmentSubmission[]> {
  const db = await getClubDb();
  const normalized = studentEmail.trim().toLowerCase();
  const filter = teamId
    ? { $or: [{ studentEmail: normalized }, { teamId }] }
    : { studentEmail: normalized };
  const docs = await db.collection('submissions').find(filter).sort({ submittedAt: -1 }).toArray();
  return docs.map(serializeSubmission);
}

export async function listAllSubmissions(
  assignmentId?: string
): Promise<AssignmentSubmission[]> {
  const db = await getClubDb();
  const filter = assignmentId ? { assignmentId } : {};
  const docs = await db
    .collection('submissions')
    .find(filter)
    .sort({ submittedAt: -1 })
    .limit(500)
    .toArray();
  return docs.map(serializeSubmission);
}

export async function upsertSubmission(params: {
  assignmentId: string;
  student: StudentProfile;
  submissionUrl: string;
  notes: string;
  attachmentName?: string;
  attachmentDataUrl?: string;
  clearAttachment?: boolean;
}): Promise<AssignmentSubmission> {
  if (!ObjectId.isValid(params.assignmentId)) {
    throw new Error('Invalid task ID.');
  }

  const db = await getClubDb();
  const assignment = await db
    .collection('assignments')
    .findOne({ _id: new ObjectId(params.assignmentId), published: true });
  if (!assignment) {
    throw new Error('Task not found or not currently published.');
  }

  const format = sanitizeSubmissionFormat(assignment.submissionFormat);
  if (format === 'playground') {
    throw new Error('Playground coding tasks must be evaluated and submitted from ROBOLUTION Playground.');
  }
  const rawUrl = params.submissionUrl.trim();
  const safeUrl = rawUrl ? sanitizeHttpUrl(rawUrl, 500) : '';
  if (rawUrl && !safeUrl) {
    throw new Error('Submission link must be a valid http(s) URL.');
  }
  const safeNotes = params.notes.trim().slice(0, 4000);
  const newAttachment = params.clearAttachment
    ? { name: '', mime: '', dataUrl: '' }
    : sanitizeSubmissionAttachment(params.attachmentName, params.attachmentDataUrl);

  let teamId: string | null = null;
  let teamName = '';
  const team = await getTeamForStudent(params.student.email);
  if (assignment.taskMode === 'team') {
    if (!team) {
      throw new Error('This is a Team Task — create or join a team in your Profile tab first.');
    }
    teamId = team.id;
    teamName = team.name;
  } else if (team) {
    teamId = team.id;
    teamName = team.name;
  }

  const filter =
    assignment.taskMode === 'team' && teamId
      ? { assignmentId: params.assignmentId, teamId }
      : { assignmentId: params.assignmentId, studentEmail: params.student.email };

  const existing = await db.collection('submissions').findOne(filter);
  const finalAttachmentName = newAttachment
    ? newAttachment.name
    : String(existing?.attachmentName ?? '');
  const finalAttachmentType = newAttachment
    ? newAttachment.mime
    : String(existing?.attachmentType ?? '');
  const finalAttachmentDataUrl = newAttachment
    ? newAttachment.dataUrl
    : String(existing?.attachmentDataUrl ?? '');

  if (format === 'link' && !safeUrl) {
    throw new Error('This task requires a valid http(s) Link / URL.');
  }
  if (format === 'text' && safeNotes.length < 2) {
    throw new Error('This task requires a written Text Answer / Notes.');
  }
  if (format === 'file' && !finalAttachmentDataUrl) {
    throw new Error('This task requires uploading a file attachment (<= 450 KB).');
  }
  if (format === 'any' && !safeUrl && !safeNotes && !finalAttachmentDataUrl) {
    throw new Error('Provide a link, written text/code, or attach a file to submit.');
  }

  const now = new Date();

  await db.collection('submissions').updateOne(
    filter,
    {
      $set: {
        teamId,
        teamName,
        studentEmail: params.student.email,
        studentRoll: params.student.roll,
        studentName: params.student.name,
        studentBatch: params.student.batch,
        submissionUrl: safeUrl,
        notes: safeNotes,
        attachmentName: finalAttachmentName,
        attachmentType: finalAttachmentType,
        attachmentDataUrl: finalAttachmentDataUrl,
        status: 'submitted' as SubmissionStatus,
        submittedAt: now,
      },
      $setOnInsert: {
        assignmentId: params.assignmentId,
        score: null,
        feedback: '',
        reviewedAt: null,
      },
    },
    { upsert: true }
  );

  const doc = await db.collection('submissions').findOne(filter);
  if (!doc) throw new Error('Failed to save submission.');
  return serializeSubmission(doc);
}

export async function recordPlaygroundSubmission(params: {
  assignmentId: string;
  student: StudentProfile;
  code: string;
  evalResult: LineFollowerEvalResult;
}): Promise<AssignmentSubmission> {
  if (!ObjectId.isValid(params.assignmentId)) {
    throw new Error('Invalid task ID.');
  }

  const db = await getClubDb();
  const assignment = await db
    .collection('assignments')
    .findOne({ _id: new ObjectId(params.assignmentId), published: true });
  if (!assignment) {
    throw new Error('Task not found or not currently published.');
  }

  let teamId: string | null = null;
  let teamName = '';
  const team = await getTeamForStudent(params.student.email);
  if (team) {
    teamId = team.id;
    teamName = team.name;
  }

  const filter =
    assignment.taskMode === 'team' && teamId
      ? { assignmentId: params.assignmentId, teamId }
      : { assignmentId: params.assignmentId, studentEmail: params.student.email };

  const existing = await db.collection('submissions').findOne(filter);
  const prevAttempts = typeof existing?.attempts === 'number' ? existing.attempts : 0;
  const attempts = prevAttempts + 1;
  const prevBest =
    typeof existing?.bestScore === 'number'
      ? existing.bestScore
      : typeof existing?.score === 'number'
        ? existing.score
        : 0;
  const latestScore = Math.round(params.evalResult.totalScore * 10) / 10;
  const bestScore = Math.round(Math.max(prevBest, latestScore) * 10) / 10;

  const trimmedCode = params.code.slice(0, 16000);
  const now = new Date();
  const evalBreakdown: PlaygroundEvalBreakdown = {
    completion: params.evalResult.breakdown.completion,
    accuracy: params.evalResult.breakdown.accuracy,
    speed: params.evalResult.breakdown.speed,
    smoothness: params.evalResult.breakdown.smoothness,
    elapsedSec: params.evalResult.elapsedSec,
    progressPct: params.evalResult.progressPct,
    maeCm: params.evalResult.maeCm,
  };

  await db.collection('submissions').updateOne(
    filter,
    {
      $set: {
        teamId,
        teamName,
        studentEmail: params.student.email,
        studentRoll: params.student.roll,
        studentName: params.student.name,
        studentBatch: params.student.batch,
        submissionUrl: '',
        notes: params.evalResult.summaryMessage,
        attachmentName: 'controller.py',
        attachmentType: 'text/x-python',
        attachmentDataUrl: '',
        code: trimmedCode,
        attempts,
        latestScore,
        bestScore,
        score: bestScore,
        evalBreakdown,
        status: 'reviewed' as SubmissionStatus,
        feedback: params.evalResult.summaryMessage,
        submittedAt: now,
        reviewedAt: now,
      },
      $setOnInsert: {
        assignmentId: params.assignmentId,
      },
    },
    { upsert: true }
  );

  const doc = await db.collection('submissions').findOne(filter);
  if (!doc) throw new Error('Failed to record playground evaluation.');
  return serializeSubmission(doc);
}

export async function reviewSubmission(
  submissionId: string,
  raw: { score?: unknown; feedback?: unknown; status?: unknown }
): Promise<AssignmentSubmission | null> {
  if (!ObjectId.isValid(submissionId)) return null;
  const patch: Record<string, unknown> = { reviewedAt: new Date() };

  if (raw.score === null || raw.score === '') {
    patch.score = null;
  } else if (raw.score !== undefined) {
    const n = Number(raw.score);
    if (Number.isFinite(n) && n >= 0 && n <= 1000) {
      patch.score = Math.round(n * 10) / 10;
    }
  }

  if (typeof raw.feedback === 'string') {
    patch.feedback = raw.feedback.trim().slice(0, 1000);
  }

  if (
    raw.status === 'reviewed' ||
    raw.status === 'needs_revision'
  ) {
    patch.status = raw.status;
  } else if (
    (patch.score !== undefined && patch.score !== null) ||
    (typeof patch.feedback === 'string' && patch.feedback.length > 0)
  ) {
    patch.status = 'reviewed';
  } else if (raw.status === 'submitted') {
    patch.status = 'submitted';
  } else {
    patch.status = 'reviewed';
  }

  const db = await getClubDb();
  const oid = new ObjectId(submissionId);
  await db.collection('submissions').updateOne({ _id: oid }, { $set: patch });
  const doc = await db.collection('submissions').findOne({ _id: oid });
  return doc ? serializeSubmission(doc) : null;
}

// ============================================================================
// CO-ADMIN MANAGEMENT
// ============================================================================
const DEFAULT_COADMIN_EMAILS = [
  'btech10326.25@bitmesra.ac.in',
  'btech368.25@bitmesra.ac.in',
  'btech00368.25@bitmesra.ac.in',
] as const;

export function getEnvCoAdminEmails(): string[] {
  const raw = process.env.COADMIN_EMAILS?.trim();
  if (raw) {
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((e) => e.trim().toLowerCase())
          .filter((e) => Boolean(parseBitMesraEmail(e)))
      )
    );
  }
  return [...DEFAULT_COADMIN_EMAILS];
}

function serializeCoAdmin(
  doc: WithId<Document>,
  defaultEmails: Set<string>
): CoAdminAccount {
  const email = String(doc.email ?? '').toLowerCase();
  return {
    id: doc._id.toString(),
    email,
    roll: String(doc.roll ?? ''),
    batch: String(doc.batch ?? ''),
    name: String(doc.name ?? `Co-Admin (${doc.roll ?? ''})`),
    avatarUrl: String(doc.avatarUrl ?? ''),
    active: doc.active !== false,
    isDefaultEnv: defaultEmails.has(email),
    addedBy: String(doc.addedBy ?? 'system'),
    createdAt: toIsoString(doc.createdAt),
    lastLoginAt: doc.lastLoginAt ? toIsoString(doc.lastLoginAt) : null,
  };
}

export async function isAuthorizedCoAdmin(rawEmail: string): Promise<boolean> {
  const parsed = parseBitMesraEmail(rawEmail);
  if (!parsed) return false;
  const email = parsed.email;
  const envAllowed = getEnvCoAdminEmails().includes(email);

  if (!isMongoConfigured()) {
    return envAllowed;
  }

  try {
    const db = await getClubDb();
    const doc = await db.collection('coadmins').findOne({ email });
    if (doc) {
      return doc.active !== false;
    }
  } catch {
    // Fall back to env allowlist if DB lookup fails
  }

  return envAllowed;
}

export async function recordCoAdminLogin(params: {
  email: string;
  roll: string;
  batch: string;
  name: string;
  avatarUrl: string;
}): Promise<void> {
  if (!isMongoConfigured()) return;
  const db = await getClubDb();
  const now = new Date();
  const safeName = params.name.trim().slice(0, 100) || `Co-Admin ${params.roll}`;
  const existing = await db.collection('coadmins').findOne({ email: params.email });
  const hasCustomAvatar =
    typeof existing?.avatarUrl === 'string' && existing.avatarUrl.startsWith('data:image/');

  await db.collection('coadmins').updateOne(
    { email: params.email },
    {
      $set: {
        googleAvatarUrl: params.avatarUrl,
        lastLoginAt: now,
        ...(!hasCustomAvatar && !existing?.avatarUrl && params.avatarUrl
          ? { avatarUrl: params.avatarUrl }
          : {}),
        ...(!existing?.name && params.name.trim() ? { name: safeName } : {}),
      },
      $setOnInsert: {
        email: params.email,
        roll: params.roll,
        batch: params.batch,
        name: safeName,
        avatarUrl: params.avatarUrl,
        active: true,
        addedBy: 'env-default',
        createdAt: now,
      },
    },
    { upsert: true }
  );
}

export async function listCoAdmins(): Promise<CoAdminAccount[]> {
  const envEmails = getEnvCoAdminEmails();
  const defaultSet = new Set(envEmails);

  if (!isMongoConfigured()) {
    return envEmails.map((email) => {
      const parsed = parseBitMesraEmail(email)!;
      return {
        id: `env:${email}`,
        email,
        roll: parsed.roll,
        batch: parsed.batch,
        name: `Co-Admin (${parsed.roll})`,
        avatarUrl: '',
        active: true,
        isDefaultEnv: true,
        addedBy: 'env-default',
        createdAt: new Date(0).toISOString(),
        lastLoginAt: null,
      };
    });
  }

  const db = await getClubDb();
  const docs = await db.collection('coadmins').find({}).sort({ batch: -1, roll: 1 }).toArray();
  const allDocs = docs.map((d) => serializeCoAdmin(d, defaultSet));
  const seen = new Set(allDocs.map((c) => c.email));
  const list = allDocs.filter((c) => c.active);

  for (const email of envEmails) {
    if (seen.has(email)) continue;
    const parsed = parseBitMesraEmail(email);
    if (!parsed) continue;
    list.push({
      id: `env:${email}`,
      email,
      roll: parsed.roll,
      batch: parsed.batch,
      name: `Co-Admin (${parsed.roll})`,
      avatarUrl: '',
      active: true,
      isDefaultEnv: true,
      addedBy: 'env-default',
      createdAt: new Date(0).toISOString(),
      lastLoginAt: null,
    });
  }

  return list;
}

export async function addOrActivateCoAdmin(params: {
  email: string;
  name?: string;
  addedBy: string;
}): Promise<CoAdminAccount> {
  const parsed = parseBitMesraEmail(params.email);
  if (!parsed) {
    throw new Error('Co-admin email must follow btechXXX.2X@bitmesra.ac.in format.');
  }

  const db = await getClubDb();
  const now = new Date();
  const safeName = params.name?.trim().slice(0, 100) || `Co-Admin (${parsed.roll})`;

  await db.collection('coadmins').updateOne(
    { email: parsed.email },
    {
      $set: {
        active: true,
        ...(params.name?.trim() ? { name: safeName } : {}),
      },
      $setOnInsert: {
        email: parsed.email,
        roll: parsed.roll,
        batch: parsed.batch,
        name: safeName,
        avatarUrl: '',
        addedBy: params.addedBy,
        createdAt: now,
        lastLoginAt: null,
      },
    },
    { upsert: true }
  );

  const doc = await db.collection('coadmins').findOne({ email: parsed.email });
  if (!doc) throw new Error('Failed to save co-admin.');
  return serializeCoAdmin(doc, new Set(getEnvCoAdminEmails()));
}

export async function setCoAdminActiveByEmailOrId(params: {
  idOrEmail: string;
  active: boolean;
  actor: string;
}): Promise<CoAdminAccount | null> {
  const db = await getClubDb();
  const raw = params.idOrEmail.trim();

  if (raw.startsWith('env:')) {
    const email = raw.slice(4);
    const parsed = parseBitMesraEmail(email);
    if (!parsed) return null;
    await db.collection('coadmins').updateOne(
      { email: parsed.email },
      {
        $set: { active: params.active },
        $setOnInsert: {
          email: parsed.email,
          roll: parsed.roll,
          batch: parsed.batch,
          name: `Co-Admin (${parsed.roll})`,
          avatarUrl: '',
          addedBy: params.actor,
          createdAt: new Date(),
          lastLoginAt: null,
        },
      },
      { upsert: true }
    );
    const doc = await db.collection('coadmins').findOne({ email: parsed.email });
    return doc ? serializeCoAdmin(doc, new Set(getEnvCoAdminEmails())) : null;
  }

  if (!ObjectId.isValid(raw)) return null;
  const oid = new ObjectId(raw);
  await db.collection('coadmins').updateOne({ _id: oid }, { $set: { active: params.active } });
  const doc = await db.collection('coadmins').findOne({ _id: oid });
  return doc ? serializeCoAdmin(doc, new Set(getEnvCoAdminEmails())) : null;
}

export async function removeCoAdmin(idOrEmail: string): Promise<boolean> {
  const db = await getClubDb();
  const raw = idOrEmail.trim();

  if (raw.startsWith('env:')) {
    const res = await setCoAdminActiveByEmailOrId({
      idOrEmail: raw,
      active: false,
      actor: 'superadmin',
    });
    return Boolean(res);
  }

  if (!ObjectId.isValid(raw)) return false;
  const doc = await db.collection('coadmins').findOne({ _id: new ObjectId(raw) });
  if (!doc) return false;

  const email = String(doc.email ?? '').toLowerCase();
  if (getEnvCoAdminEmails().includes(email)) {
    await db.collection('coadmins').updateOne({ _id: doc._id }, { $set: { active: false } });
    return true;
  }

  const res = await db.collection('coadmins').deleteOne({ _id: doc._id });
  return res.deletedCount > 0;
}

// ============================================================================
// AUDIT LOGGING & ATLAS STORAGE METER
// ============================================================================
export async function logAdminAction(params: {
  actor: string;
  actorRole: 'superadmin' | 'coadmin';
  action: string;
  target: string;
  details?: string;
  ip?: string;
}): Promise<void> {
  if (!isMongoConfigured()) return;
  try {
    const db = await getClubDb();
    await db.collection('audit_logs').insertOne({
      actor: params.actor.trim().slice(0, 140),
      actorRole: params.actorRole,
      action: params.action.trim().slice(0, 80),
      target: params.target.trim().slice(0, 200),
      details: (params.details ?? '').trim().slice(0, 600),
      ip: (params.ip ?? '').trim().slice(0, 80),
      createdAt: new Date(),
    });
  } catch {
    // Never break an admin operation if audit logging fails
  }
}

export async function listAuditLogs(limit = 200): Promise<AuditLogEntry[]> {
  if (!isMongoConfigured()) return [];
  const db = await getClubDb();
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
  const docs = await db
    .collection('audit_logs')
    .find({})
    .sort({ createdAt: -1 })
    .limit(safeLimit)
    .toArray();

  return docs.map((doc) => ({
    id: doc._id.toString(),
    actor: String(doc.actor ?? ''),
    actorRole: doc.actorRole === 'coadmin' ? 'coadmin' : 'superadmin',
    action: String(doc.action ?? ''),
    target: String(doc.target ?? ''),
    details: String(doc.details ?? ''),
    ip: String(doc.ip ?? ''),
    createdAt: toIsoString(doc.createdAt),
  }));
}

export async function clearAuditLogs(olderThanDays?: number): Promise<{ deletedCount: number }> {
  if (!isMongoConfigured()) return { deletedCount: 0 };
  const db = await getClubDb();
  if (typeof olderThanDays === 'number' && olderThanDays > 0) {
    const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
    const res = await db.collection('audit_logs').deleteMany({ createdAt: { $lt: cutoff } });
    return { deletedCount: res.deletedCount ?? 0 };
  }
  const res = await db.collection('audit_logs').deleteMany({});
  return { deletedCount: res.deletedCount ?? 0 };
}

export async function getAtlasStorageStats(): Promise<AtlasStorageStats | null> {
  if (!isMongoConfigured()) return null;
  try {
    const db = await getClubDb();
    const stats = (await db.stats()) as {
      dataSize?: number;
      storageSize?: number;
      indexSize?: number;
      collections?: number;
    };
    const dataSizeBytes = Number(stats.dataSize ?? 0);
    const storageSizeBytes = Number(stats.storageSize ?? 0);
    const indexSizeBytes = Number(stats.indexSize ?? 0);
    return {
      dataSizeBytes,
      storageSizeBytes,
      indexSizeBytes,
      totalUsedBytes: dataSizeBytes + indexSizeBytes,
      limitBytes: 512 * 1024 * 1024,
      collectionsCount: Number(stats.collections ?? 0),
    };
  } catch {
    return null;
  }
}

// ============================================================================
// ADMIN & CO-ADMIN PROFILES
// ============================================================================
function resolveAdminActorKey(session: {
  sub: string;
  role: 'superadmin' | 'coadmin';
  email?: string;
}): string {
  if (session.role === 'coadmin' && session.email) {
    return `coadmin:${session.email.trim().toLowerCase()}`;
  }
  return `superadmin:${session.sub.trim().toLowerCase()}`;
}

export async function getAdminProfile(session: {
  sub: string;
  role: 'superadmin' | 'coadmin';
  email?: string;
}): Promise<AdminProfile> {
  const actorKey = resolveAdminActorKey(session);
  const parsed = session.email ? parseBitMesraEmail(session.email) : null;
  const fallback: AdminProfile = {
    actorKey,
    role: session.role,
    username: session.sub,
    email: parsed?.email ?? session.email ?? '',
    roll: parsed?.roll ?? (session.role === 'superadmin' ? 'SUPER' : 'COADM'),
    batch: parsed?.batch ?? '',
    name:
      session.role === 'superadmin'
        ? session.sub === 'admin'
          ? 'Super Admin'
          : session.sub
        : `Co-Admin (${parsed?.roll ?? session.sub})`,
    designation: session.role === 'superadmin' ? 'Club Coordinator / Super Admin' : 'Club Co-Admin',
    avatarUrl: '',
    googleAvatarUrl: '',
    branch: '',
    clubTrack: 'General',
    githubUrl: '',
    linkedinUrl: '',
    phone: '',
    bio: '',
    updatedAt: new Date(0).toISOString(),
  };

  if (!isMongoConfigured()) return fallback;

  const db = await getClubDb();
  const [doc, coAdminDoc] = await Promise.all([
    db.collection('admin_profiles').findOne({ actorKey }),
    parsed?.email ? db.collection('coadmins').findOne({ email: parsed.email }) : Promise.resolve(null),
  ]);

  const googleAvatarUrl = String(
    doc?.googleAvatarUrl ?? coAdminDoc?.googleAvatarUrl ?? coAdminDoc?.avatarUrl ?? ''
  );

  return {
    actorKey,
    role: session.role,
    username: session.sub,
    email: String(doc?.email ?? fallback.email),
    roll: String(doc?.roll ?? coAdminDoc?.roll ?? fallback.roll),
    batch: String(doc?.batch ?? coAdminDoc?.batch ?? fallback.batch),
    name: String(doc?.name ?? coAdminDoc?.name ?? fallback.name),
    designation: String(doc?.designation ?? fallback.designation),
    avatarUrl: String(doc?.avatarUrl ?? coAdminDoc?.avatarUrl ?? fallback.avatarUrl),
    googleAvatarUrl,
    branch: String(doc?.branch ?? ''),
    clubTrack: sanitizeCategory(doc?.clubTrack, 'General'),
    githubUrl: String(doc?.githubUrl ?? ''),
    linkedinUrl: String(doc?.linkedinUrl ?? ''),
    phone: String(doc?.phone ?? ''),
    bio: String(doc?.bio ?? ''),
    updatedAt: doc?.updatedAt ? toIsoString(doc.updatedAt) : new Date().toISOString(),
  };
}

export async function updateAdminProfile(
  session: { sub: string; role: 'superadmin' | 'coadmin'; email?: string },
  raw: Record<string, unknown>
): Promise<AdminProfile> {
  const db = await getClubDb();
  const current = await getAdminProfile(session);
  const now = new Date();
  const updates: Record<string, unknown> = {
    role: session.role,
    username: session.sub,
    email: current.email,
    roll: current.roll,
    batch: current.batch,
    googleAvatarUrl: current.googleAvatarUrl,
    updatedAt: now,
  };

  if (typeof raw.name === 'string') {
    const clean = raw.name.trim().slice(0, 100);
    if (clean.length >= 2) updates.name = clean;
  }
  if (typeof raw.designation === 'string') {
    updates.designation = raw.designation.trim().slice(0, 80);
  }
  if (typeof raw.branch === 'string') {
    const clean = raw.branch.trim().slice(0, 80);
    if (!clean || (BIT_MESRA_BRANCHES as readonly string[]).includes(clean)) {
      updates.branch = clean;
    }
  }
  if (typeof raw.clubTrack === 'string' && raw.clubTrack.trim()) {
    updates.clubTrack = sanitizeCategory(raw.clubTrack);
  }
  if (raw.avatarUrl !== undefined) {
    const safeAvatar = sanitizeAvatarUrl(raw.avatarUrl);
    if (safeAvatar !== null) updates.avatarUrl = safeAvatar;
  }
  if (raw.githubUrl !== undefined) updates.githubUrl = sanitizeHttpUrl(raw.githubUrl);
  if (raw.linkedinUrl !== undefined) updates.linkedinUrl = sanitizeHttpUrl(raw.linkedinUrl);
  if (typeof raw.phone === 'string') {
    updates.phone = raw.phone.trim().slice(0, 24);
  }
  if (typeof raw.bio === 'string') {
    updates.bio = raw.bio.trim().slice(0, 500);
  }

  await db
    .collection('admin_profiles')
    .updateOne({ actorKey: current.actorKey }, { $set: updates }, { upsert: true });

  if (session.role === 'coadmin' && current.email) {
    const coPatch: Record<string, unknown> = {};
    if (typeof updates.name === 'string') coPatch.name = updates.name;
    if (typeof updates.avatarUrl === 'string') coPatch.avatarUrl = updates.avatarUrl;
    if (Object.keys(coPatch).length > 0) {
      await db.collection('coadmins').updateOne({ email: current.email }, { $set: coPatch });
    }
  }

  return getAdminProfile(session);
}
