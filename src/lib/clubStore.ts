import { ObjectId, type WithId, type Document } from 'mongodb';
import { getClubDb, isMongoConfigured } from './mongodb';
import {
  BIT_MESRA_BRANCHES,
  parseBitMesraEmail,
  type AssignmentSubmission,
  type AuditLogEntry,
  type ClubAssignment,
  type CoAdminAccount,
  type StudentProfile,
  type SubmissionStatus,
} from './clubTypes';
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

function serializeStudent(doc: WithId<Document>): StudentProfile {
  const completedRaw = Array.isArray(doc.completedModules) ? doc.completedModules : [];
  const completedModules = completedRaw.filter((m): m is NotesModuleKey => isNotesModuleKey(m));

  return {
    id: doc._id.toString(),
    email: String(doc.email ?? ''),
    roll: String(doc.roll ?? ''),
    batch: String(doc.batch ?? ''),
    batchYear: typeof doc.batchYear === 'number' ? doc.batchYear : 2000 + Number(doc.batch || 0),
    name: String(doc.name ?? 'BIT Mesra Student'),
    avatarUrl: String(doc.avatarUrl ?? ''),
    branch: String(doc.branch ?? ''),
    clubTrack: isNotesModuleKey(doc.clubTrack) ? doc.clubTrack : 'control-systems',
    githubUrl: String(doc.githubUrl ?? ''),
    linkedinUrl: String(doc.linkedinUrl ?? ''),
    phone: String(doc.phone ?? ''),
    bio: String(doc.bio ?? ''),
    completedModules,
    role: 'student',
    createdAt: toIsoString(doc.createdAt),
    lastLoginAt: toIsoString(doc.lastLoginAt),
  };
}

function serializeAssignment(doc: WithId<Document>): ClubAssignment {
  return {
    id: doc._id.toString(),
    title: String(doc.title ?? ''),
    moduleKey: isNotesModuleKey(doc.moduleKey) ? doc.moduleKey : 'control-systems',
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

  return {
    id: doc._id.toString(),
    assignmentId: String(doc.assignmentId ?? ''),
    studentEmail: String(doc.studentEmail ?? ''),
    studentRoll: String(doc.studentRoll ?? ''),
    studentName: String(doc.studentName ?? ''),
    studentBatch: String(doc.studentBatch ?? ''),
    submissionUrl: String(doc.submissionUrl ?? ''),
    notes: String(doc.notes ?? ''),
    status,
    score: typeof doc.score === 'number' ? doc.score : null,
    feedback: String(doc.feedback ?? ''),
    submittedAt: toIsoString(doc.submittedAt),
    reviewedAt: doc.reviewedAt ? toIsoString(doc.reviewedAt) : null,
  };
}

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
  const safeName = params.name.trim().slice(0, 100) || `Roll ${params.roll}`;

  const existing = await students.findOne({ email: params.email });
  if (!existing) {
    const insertDoc = {
      email: params.email,
      roll: params.roll,
      batch: params.batch,
      batchYear: params.batchYear,
      name: safeName,
      avatarUrl: params.avatarUrl,
      googleSub: params.googleSub,
      branch: '',
      clubTrack: 'control-systems' as NotesModuleKey,
      githubUrl: '',
      linkedinUrl: '',
      phone: '',
      bio: '',
      completedModules: [] as NotesModuleKey[],
      role: 'student' as const,
      createdAt: now,
      lastLoginAt: now,
    };
    const res = await students.insertOne(insertDoc);
    return serializeStudent({ _id: res.insertedId, ...insertDoc });
  }

  await students.updateOne(
    { _id: existing._id },
    {
      $set: {
        googleSub: params.googleSub,
        avatarUrl: params.avatarUrl || existing.avatarUrl || '',
        lastLoginAt: now,
        ...(!existing.name ? { name: safeName } : {}),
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
  if (typeof raw.branch === 'string') {
    const upper = raw.branch.trim().toUpperCase().slice(0, 24);
    if (!upper || (BIT_MESRA_BRANCHES as readonly string[]).includes(upper)) {
      patch.branch = upper;
    }
  }
  if (isNotesModuleKey(raw.clubTrack)) {
    patch.clubTrack = raw.clubTrack;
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

export async function listAssignments(options?: {
  includeUnpublished?: boolean;
}): Promise<ClubAssignment[]> {
  const db = await getClubDb();
  const filter = options?.includeUnpublished ? {} : { published: true };
  const docs = await db
    .collection('assignments')
    .find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .toArray();
  return docs.map(serializeAssignment);
}

export async function createAssignment(raw: Record<string, unknown>): Promise<ClubAssignment> {
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
  if (!title) {
    throw new Error('Assignment title is required.');
  }
  const moduleKey: NotesModuleKey = isNotesModuleKey(raw.moduleKey)
    ? raw.moduleKey
    : 'control-systems';
  const description =
    typeof raw.description === 'string' ? raw.description.trim().slice(0, 2000) : '';
  const dueDate = typeof raw.dueDate === 'string' ? raw.dueDate.trim().slice(0, 40) : '';
  const maxMarksRaw = typeof raw.maxMarks === 'number' ? raw.maxMarks : Number(raw.maxMarks);
  const maxMarks =
    Number.isFinite(maxMarksRaw) && maxMarksRaw > 0 && maxMarksRaw <= 1000
      ? Math.round(maxMarksRaw)
      : 100;
  const resourceUrl = sanitizeHttpUrl(raw.resourceUrl, 500);
  const published = typeof raw.published === 'boolean' ? raw.published : true;

  const db = await getClubDb();
  const now = new Date();
  const doc = {
    title,
    moduleKey,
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
  if (isNotesModuleKey(raw.moduleKey)) {
    patch.moduleKey = raw.moduleKey;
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
  if ('resourceUrl' in raw) {
    patch.resourceUrl = sanitizeHttpUrl(raw.resourceUrl, 500);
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
  studentEmail: string
): Promise<AssignmentSubmission[]> {
  const db = await getClubDb();
  const docs = await db
    .collection('submissions')
    .find({ studentEmail: studentEmail.trim().toLowerCase() })
    .sort({ submittedAt: -1 })
    .toArray();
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
}): Promise<AssignmentSubmission> {
  if (!ObjectId.isValid(params.assignmentId)) {
    throw new Error('Invalid assignment ID.');
  }
  const safeUrl = sanitizeHttpUrl(params.submissionUrl, 500);
  if (!safeUrl) {
    throw new Error('Enter a valid http(s) link (GitHub repo, Google Drive, or demo link).');
  }

  const db = await getClubDb();
  const assignment = await db
    .collection('assignments')
    .findOne({ _id: new ObjectId(params.assignmentId), published: true });
  if (!assignment) {
    throw new Error('Assignment not found or not currently published.');
  }

  const now = new Date();
  const safeNotes = params.notes.trim().slice(0, 1000);

  await db.collection('submissions').updateOne(
    {
      assignmentId: params.assignmentId,
      studentEmail: params.student.email,
    },
    {
      $set: {
        studentRoll: params.student.roll,
        studentName: params.student.name,
        studentBatch: params.student.batch,
        submissionUrl: safeUrl,
        notes: safeNotes,
        status: 'submitted' as SubmissionStatus,
        submittedAt: now,
      },
      $setOnInsert: {
        assignmentId: params.assignmentId,
        studentEmail: params.student.email,
        score: null,
        feedback: '',
        reviewedAt: null,
      },
    },
    { upsert: true }
  );

  const doc = await db.collection('submissions').findOne({
    assignmentId: params.assignmentId,
    studentEmail: params.student.email,
  });
  if (!doc) throw new Error('Failed to save submission.');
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
    raw.status === 'submitted' ||
    raw.status === 'reviewed' ||
    raw.status === 'needs_revision'
  ) {
    patch.status = raw.status;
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

  await db.collection('coadmins').updateOne(
    { email: params.email },
    {
      $set: {
        avatarUrl: params.avatarUrl,
        lastLoginAt: now,
        ...(params.name.trim() ? { name: safeName } : {}),
      },
      $setOnInsert: {
        email: params.email,
        roll: params.roll,
        batch: params.batch,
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
  const list = docs.map((d) => serializeCoAdmin(d, defaultSet));
  const seen = new Set(list.map((c) => c.email));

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
    // Keep a deactivated tombstone so env default doesn't immediately re-enable it
    await db.collection('coadmins').updateOne({ _id: doc._id }, { $set: { active: false } });
    return true;
  }

  const res = await db.collection('coadmins').deleteOne({ _id: doc._id });
  return res.deletedCount > 0;
}

export async function deleteStudentByEmail(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const db = await getClubDb();
  const res = await db.collection('students').deleteOne({ email: normalized });
  if (res.deletedCount > 0) {
    await db.collection('submissions').deleteMany({ studentEmail: normalized });
    return true;
  }
  return false;
}

// ============================================================================
// AUDIT LOGGING (PERSISTENT IN MONGODB ATLAS)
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

