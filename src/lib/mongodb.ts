import { MongoClient, type Db } from 'mongodb';

const DEFAULT_DB_NAME = 'robolution_gtr2';

declare global {
  var __gtr2MongoClientPromise: Promise<MongoClient> | undefined;
  var __gtr2MongoIndexesReady: Promise<void> | undefined;
}

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

function getMongoUri(): string {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error(
      'MONGODB_URI is not configured. Add your MongoDB Atlas connection string to environment variables.'
    );
  }
  return uri;
}

export async function getMongoClient(): Promise<MongoClient> {
  if (!globalThis.__gtr2MongoClientPromise) {
    const client = new MongoClient(getMongoUri(), {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    globalThis.__gtr2MongoClientPromise = client.connect().catch((err) => {
      globalThis.__gtr2MongoClientPromise = undefined;
      throw err;
    });
  }
  return globalThis.__gtr2MongoClientPromise;
}

async function ensureIndexes(db: Db): Promise<void> {
  if (!globalThis.__gtr2MongoIndexesReady) {
    globalThis.__gtr2MongoIndexesReady = Promise.all([
      db.collection('students').createIndex({ email: 1 }, { unique: true }),
      db.collection('students').createIndex({ roll: 1, batch: 1 }),
      db.collection('assignments').createIndex({ moduleKey: 1, createdAt: -1 }),
      db
        .collection('submissions')
        .createIndex({ assignmentId: 1, studentEmail: 1 }, { unique: true }),
      db.collection('submissions').createIndex({ assignmentId: 1, teamId: 1 }),
      db.collection('coadmins').createIndex({ email: 1 }, { unique: true }),
      db.collection('admin_profiles').createIndex({ actorKey: 1 }, { unique: true }),
      db.collection('allowed_rolls').createIndex({ email: 1 }, { unique: true }),
      db.collection('teams').createIndex({ joinCode: 1 }, { unique: true }),
      db.collection('teams').createIndex({ memberEmails: 1 }),
      db.collection('forum_threads').createIndex({ channel: 1, pinned: -1, lastActivityAt: -1 }),
      db.collection('forum_threads').createIndex({ teamId: 1, lastActivityAt: -1 }),
      db.collection('forum_replies').createIndex({ threadId: 1, createdAt: 1 }),
      db.collection('audit_logs').createIndex({ createdAt: -1 }),
    ])
      .then(() => undefined)
      .catch((err) => {
        globalThis.__gtr2MongoIndexesReady = undefined;
        throw err;
      });
  }
  return globalThis.__gtr2MongoIndexesReady;
}

export async function getClubDb(): Promise<Db> {
  const client = await getMongoClient();
  const dbName = process.env.MONGODB_DB?.trim() || DEFAULT_DB_NAME;
  const db = client.db(dbName);
  await ensureIndexes(db);
  return db;
}
