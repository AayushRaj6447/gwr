import { ObjectId, type WithId, type Document } from 'mongodb';
import { getClubDb } from './mongodb';
import {
  FORUM_CHANNELS,
  type ForumChannel,
  type ForumReply,
  type ForumThread,
} from './clubTypes';

const VALID_CHANNELS = new Set<ForumChannel>(FORUM_CHANNELS.map((c) => c.key));

export function isForumChannel(val: unknown): val is ForumChannel {
  return typeof val === 'string' && VALID_CHANNELS.has(val as ForumChannel);
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function serializeThread(doc: WithId<Document>): ForumThread {
  const roleRaw = doc.authorRole;
  const authorRole: ForumThread['authorRole'] =
    roleRaw === 'superadmin' || roleRaw === 'coadmin' ? roleRaw : 'student';

  return {
    id: doc._id.toString(),
    title: String(doc.title ?? ''),
    body: String(doc.body ?? ''),
    codeSnippet: String(doc.codeSnippet ?? ''),
    channel: isForumChannel(doc.channel) ? doc.channel : 'general',
    teamId: typeof doc.teamId === 'string' && doc.teamId ? doc.teamId : null,
    taskId: typeof doc.taskId === 'string' && doc.taskId ? doc.taskId : null,
    taskTitle: String(doc.taskTitle ?? ''),
    authorEmail: String(doc.authorEmail ?? ''),
    authorRoll: String(doc.authorRoll ?? ''),
    authorBatch: String(doc.authorBatch ?? ''),
    authorName: String(doc.authorName ?? ''),
    authorAvatar: String(doc.authorAvatar ?? ''),
    authorRole,
    resolved: Boolean(doc.resolved),
    acceptedReplyId:
      typeof doc.acceptedReplyId === 'string' && doc.acceptedReplyId ? doc.acceptedReplyId : null,
    pinned: Boolean(doc.pinned),
    locked: Boolean(doc.locked),
    replyCount: typeof doc.replyCount === 'number' ? doc.replyCount : 0,
    createdAt: toIso(doc.createdAt),
    lastActivityAt: toIso(doc.lastActivityAt ?? doc.createdAt),
  };
}

function serializeReply(doc: WithId<Document>): ForumReply {
  const roleRaw = doc.authorRole;
  const authorRole: ForumReply['authorRole'] =
    roleRaw === 'superadmin' || roleRaw === 'coadmin' ? roleRaw : 'student';

  return {
    id: doc._id.toString(),
    threadId: String(doc.threadId ?? ''),
    body: String(doc.body ?? ''),
    codeSnippet: String(doc.codeSnippet ?? ''),
    authorEmail: String(doc.authorEmail ?? ''),
    authorRoll: String(doc.authorRoll ?? ''),
    authorBatch: String(doc.authorBatch ?? ''),
    authorName: String(doc.authorName ?? ''),
    authorAvatar: String(doc.authorAvatar ?? ''),
    authorRole,
    createdAt: toIso(doc.createdAt),
  };
}

export async function listForumThreads(params: {
  channel?: string | null;
  status?: string | null;
  taskId?: string | null;
  viewerTeamId?: string | null;
  isAdmin: boolean;
}): Promise<ForumThread[]> {
  const db = await getClubDb();
  const filter: Record<string, unknown> = {};

  if (params.channel && isForumChannel(params.channel)) {
    if (params.channel === 'team') {
      filter.channel = 'team';
      if (!params.isAdmin) {
        if (!params.viewerTeamId) return [];
        filter.teamId = params.viewerTeamId;
      }
    } else {
      filter.channel = params.channel;
    }
  } else if (!params.isAdmin) {
    filter.$or = params.viewerTeamId
      ? [{ channel: { $ne: 'team' } }, { channel: 'team', teamId: params.viewerTeamId }]
      : [{ channel: { $ne: 'team' } }];
  }

  if (params.status === 'open') filter.resolved = false;
  if (params.status === 'resolved') filter.resolved = true;
  if (params.taskId && ObjectId.isValid(params.taskId)) filter.taskId = params.taskId;

  const docs = await db
    .collection('forum_threads')
    .find(filter)
    .sort({ pinned: -1, lastActivityAt: -1 })
    .limit(120)
    .toArray();
  return docs.map(serializeThread);
}

export async function getForumThreadWithReplies(
  threadId: string,
  opts: { viewerTeamId?: string | null; isAdmin: boolean; afterIso?: string | null }
): Promise<{ thread: ForumThread; replies: ForumReply[] } | null> {
  if (!ObjectId.isValid(threadId)) return null;
  const db = await getClubDb();
  const threadDoc = await db
    .collection('forum_threads')
    .findOne({ _id: new ObjectId(threadId) });
  if (!threadDoc) return null;

  const thread = serializeThread(threadDoc);
  if (thread.channel === 'team' && !opts.isAdmin && thread.teamId !== opts.viewerTeamId) {
    return null;
  }

  const replyFilter: Record<string, unknown> = { threadId };
  if (opts.afterIso) {
    const afterDate = new Date(opts.afterIso);
    if (!Number.isNaN(afterDate.getTime())) {
      replyFilter.createdAt = { $gt: afterDate };
    }
  }

  const replyDocs = await db
    .collection('forum_replies')
    .find(replyFilter)
    .sort({ createdAt: 1 })
    .limit(300)
    .toArray();

  return {
    thread,
    replies: replyDocs.map(serializeReply),
  };
}

export interface ForumActor {
  email: string;
  roll: string;
  batch: string;
  name: string;
  avatarUrl: string;
  role: 'student' | 'coadmin' | 'superadmin';
  teamId: string | null;
}

export async function createForumThread(params: {
  title: string;
  body: string;
  codeSnippet?: string;
  channel: ForumChannel;
  taskId?: string | null;
  actor: ForumActor;
}): Promise<ForumThread> {
  const title = params.title.trim().slice(0, 140);
  const body = params.body.trim().slice(0, 3000);
  const codeSnippet = (params.codeSnippet ?? '').trim().slice(0, 2000);

  if (title.length < 3) throw new Error('Doubt title must be at least 3 characters.');
  if (body.length < 5) throw new Error('Please describe your doubt in at least 5 characters.');

  let teamId: string | null = null;
  if (params.channel === 'team') {
    if (!params.actor.teamId) {
      throw new Error('Join or create a team first to post in Team discussion.');
    }
    teamId = params.actor.teamId;
  }

  const db = await getClubDb();
  let taskId: string | null = null;
  let taskTitle = '';
  if (params.taskId && ObjectId.isValid(params.taskId)) {
    const taskDoc = await db
      .collection('assignments')
      .findOne({ _id: new ObjectId(params.taskId) });
    if (taskDoc) {
      taskId = taskDoc._id.toString();
      taskTitle = String(taskDoc.title ?? '');
    }
  }

  const now = new Date();
  const doc = {
    title,
    body,
    codeSnippet,
    channel: params.channel,
    teamId,
    taskId,
    taskTitle,
    authorEmail: params.actor.email,
    authorRoll: params.actor.roll,
    authorBatch: params.actor.batch,
    authorName: params.actor.name,
    authorAvatar: params.actor.avatarUrl,
    authorRole: params.actor.role,
    resolved: false,
    acceptedReplyId: null as string | null,
    pinned: false,
    locked: false,
    replyCount: 0,
    createdAt: now,
    lastActivityAt: now,
  };

  const res = await db.collection('forum_threads').insertOne(doc);
  return serializeThread({ _id: res.insertedId, ...doc });
}

export async function createForumReply(params: {
  threadId: string;
  body: string;
  codeSnippet?: string;
  actor: ForumActor;
}): Promise<ForumReply> {
  if (!ObjectId.isValid(params.threadId)) throw new Error('Invalid thread ID.');
  const body = params.body.trim().slice(0, 1500);
  const codeSnippet = (params.codeSnippet ?? '').trim().slice(0, 1500);
  if (!body) throw new Error('Reply text cannot be empty.');

  const db = await getClubDb();
  const threadOid = new ObjectId(params.threadId);
  const threadDoc = await db.collection('forum_threads').findOne({ _id: threadOid });
  if (!threadDoc) throw new Error('Doubt thread not found.');

  const isAdmin = params.actor.role === 'superadmin' || params.actor.role === 'coadmin';
  if (threadDoc.locked && !isAdmin) {
    throw new Error('This thread is locked by a mentor.');
  }
  if (threadDoc.channel === 'team' && !isAdmin && threadDoc.teamId !== params.actor.teamId) {
    throw new Error('You do not belong to this team thread.');
  }

  const now = new Date();
  const replyDoc = {
    threadId: params.threadId,
    body,
    codeSnippet,
    authorEmail: params.actor.email,
    authorRoll: params.actor.roll,
    authorBatch: params.actor.batch,
    authorName: params.actor.name,
    authorAvatar: params.actor.avatarUrl,
    authorRole: params.actor.role,
    createdAt: now,
  };

  const res = await db.collection('forum_replies').insertOne(replyDoc);
  await db.collection('forum_threads').updateOne(
    { _id: threadOid },
    {
      $inc: { replyCount: 1 },
      $set: { lastActivityAt: now },
    }
  );

  return serializeReply({ _id: res.insertedId, ...replyDoc });
}

export async function updateForumThread(params: {
  threadId: string;
  resolved?: boolean;
  acceptedReplyId?: string | null;
  pinned?: boolean;
  locked?: boolean;
  actorEmail: string;
  isAdmin: boolean;
}): Promise<ForumThread | null> {
  if (!ObjectId.isValid(params.threadId)) return null;
  const db = await getClubDb();
  const oid = new ObjectId(params.threadId);
  const doc = await db.collection('forum_threads').findOne({ _id: oid });
  if (!doc) return null;

  const isAuthor = String(doc.authorEmail ?? '').toLowerCase() === params.actorEmail.toLowerCase();
  if (!isAuthor && !params.isAdmin) {
    throw new Error('Only the thread author or a mentor/admin can update this thread.');
  }

  const patch: Record<string, unknown> = {};
  if (typeof params.resolved === 'boolean') patch.resolved = params.resolved;
  if (params.acceptedReplyId !== undefined) {
    patch.acceptedReplyId = params.acceptedReplyId;
    if (params.acceptedReplyId) patch.resolved = true;
  }
  if (params.isAdmin) {
    if (typeof params.pinned === 'boolean') patch.pinned = params.pinned;
    if (typeof params.locked === 'boolean') patch.locked = params.locked;
  }

  if (Object.keys(patch).length > 0) {
    await db.collection('forum_threads').updateOne({ _id: oid }, { $set: patch });
  }
  const updated = await db.collection('forum_threads').findOne({ _id: oid });
  return updated ? serializeThread(updated) : null;
}

export async function deleteForumThread(params: {
  threadId: string;
  actorEmail: string;
  isAdmin: boolean;
}): Promise<boolean> {
  if (!ObjectId.isValid(params.threadId)) return false;
  const db = await getClubDb();
  const oid = new ObjectId(params.threadId);
  const doc = await db.collection('forum_threads').findOne({ _id: oid });
  if (!doc) return false;

  const isAuthor = String(doc.authorEmail ?? '').toLowerCase() === params.actorEmail.toLowerCase();
  if (!isAuthor && !params.isAdmin) {
    throw new Error('Forbidden.');
  }

  const res = await db.collection('forum_threads').deleteOne({ _id: oid });
  if (res.deletedCount > 0) {
    await db.collection('forum_replies').deleteMany({ threadId: params.threadId });
    return true;
  }
  return false;
}
