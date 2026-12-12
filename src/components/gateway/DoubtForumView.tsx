'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  LogIn,
  MessageSquare,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import {
  FORUM_CHANNELS,
  type ForumChannel,
  type ForumReply,
  type ForumThread,
} from '@/lib/clubTypes';

interface DoubtForumViewProps {
  isAuthenticated: boolean;
  isAdminViewer?: boolean;
  initialTaskId?: string | null;
  onClearInitialTask?: () => void;
}

interface TaskOption {
  id: string;
  title: string;
  moduleKey: string;
}

export function DoubtForumView({
  isAuthenticated,
  isAdminViewer = false,
  initialTaskId,
  onClearInitialTask,
}: DoubtForumViewProps) {
  const [threads, setThreads] = useState<ForumThread[]>([]);
  const [tasks, setTasks] = useState<TaskOption[]>([]);
  const [actorEmail, setActorEmail] = useState('');
  const [actorTeamId, setActorTeamId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(true);

  const [channelFilter, setChannelFilter] = useState<'all' | ForumChannel>(
    initialTaskId ? 'task-doubts' : 'all'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Composer state
  const [composerOpen, setComposerOpen] = useState(Boolean(initialTaskId));
  const [newTitle, setNewTitle] = useState('');
  const [newChannel, setNewChannel] = useState<ForumChannel>(
    initialTaskId ? 'task-doubts' : 'general'
  );
  const [newTaskId, setNewTaskId] = useState(initialTaskId ?? '');
  const [newBody, setNewBody] = useState('');
  const [newCode, setNewCode] = useState('');
  const [postingThread, setPostingThread] = useState(false);
  const [forumMsg, setForumMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Active thread detail state
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [activeThread, setActiveThread] = useState<ForumThread | null>(null);
  const [replies, setReplies] = useState<ForumReply[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyCode, setReplyCode] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  const loadThreads = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingList(true);
    try {
      const params = new URLSearchParams();
      if (channelFilter !== 'all') params.set('channel', channelFilter);
      if (statusFilter !== 'all') params.set('status', statusFilter);

      const res = await fetch(`/api/forum?${params.toString()}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as {
        threads?: ForumThread[];
        tasks?: TaskOption[];
        actor?: { email: string; teamId: string | null };
      };
      setThreads(data.threads ?? []);
      setTasks(data.tasks ?? []);
      if (data.actor) {
        setActorEmail(data.actor.email);
        setActorTeamId(data.actor.teamId);
      }
    } finally {
      setLoadingList(false);
    }
  }, [isAuthenticated, channelFilter, statusFilter]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    const params = new URLSearchParams();
    if (channelFilter !== 'all') params.set('channel', channelFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);

    fetch(`/api/forum?${params.toString()}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          threads?: ForumThread[];
          tasks?: TaskOption[];
          actor?: { email: string; teamId: string | null };
        };
      })
      .then((data) => {
        if (!active || !data) return;
        setThreads(data.threads ?? []);
        setTasks(data.tasks ?? []);
        if (data.actor) {
          setActorEmail(data.actor.email);
          setActorTeamId(data.actor.teamId);
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [isAuthenticated, channelFilter, statusFilter]);

  useEffect(() => {
    if (!selectedThreadId) return;
    let active = true;
    fetch(`/api/forum/${encodeURIComponent(selectedThreadId)}`, {
      cache: 'no-store',
    })
      .then(async (res) =>
        res.ok ? ((await res.json()) as { thread: ForumThread; replies: ForumReply[] }) : null
      )
      .then((data) => {
        if (!active || !data) return;
        setActiveThread(data.thread);
        setReplies(data.replies);
      })
      .finally(() => {
        if (active) setLoadingThread(false);
      });
    return () => {
      active = false;
    };
  }, [selectedThreadId]);

  // Light smart polling (every 10s) ONLY when viewing an open thread and browser tab is visible
  useEffect(() => {
    if (!selectedThreadId || !isAuthenticated) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      fetch(`/api/forum/${encodeURIComponent(selectedThreadId)}`, { cache: 'no-store' })
        .then(async (res) => (res.ok ? ((await res.json()) as { thread: ForumThread; replies: ForumReply[] }) : null))
        .then((data) => {
          if (!data) return;
          setActiveThread(data.thread);
          setReplies(data.replies);
        })
        .catch(() => undefined);
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [selectedThreadId, isAuthenticated]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return threads;
    return threads.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.authorName.toLowerCase().includes(q) ||
        t.taskTitle.toLowerCase().includes(q)
    );
  }, [threads, searchQuery]);

  if (!isAuthenticated) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        <div className="relative max-w-md w-full bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-6 text-center shadow-sm space-y-4">
          <CornerBrackets color="#0D9488" />
          <MessageSquare className="w-9 h-9 text-[#0D9488] mx-auto" />
          <h2 className="text-lg font-extrabold">ROBOLUTION Doubt Forum</h2>
          <p className="text-xs text-[#57534E]">
            Sign in with your BIT Mesra Google account to ask task doubts, share code snippets, and
            collaborate with your team &amp; club mentors.
          </p>
          <a
            href="/api/auth/google"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign In with BIT Mesra Google</span>
          </a>
        </div>
      </div>
    );
  }

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostingThread(true);
    setForumMsg(null);
    try {
      const res = await fetch('/api/forum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          channel: newChannel,
          taskId: newTaskId || null,
          body: newBody,
          codeSnippet: newCode,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; thread?: ForumThread; error?: string };
      if (!res.ok || !data.thread) {
        setForumMsg({ kind: 'error', text: data.error || 'Could not post doubt.' });
        return;
      }
      setThreads((prev) => [data.thread!, ...prev]);
      setNewTitle('');
      setNewBody('');
      setNewCode('');
      setNewTaskId('');
      setComposerOpen(false);
      onClearInitialTask?.();
      setSelectedThreadId(data.thread.id);
      setForumMsg({ kind: 'success', text: 'Doubt posted to forum.' });
    } catch {
      setForumMsg({ kind: 'error', text: 'Network error while posting doubt.' });
    } finally {
      setPostingThread(false);
    }
  };

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyBody.trim()) return;
    setPostingReply(true);
    try {
      const res = await fetch(`/api/forum/${encodeURIComponent(activeThread.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: replyBody, codeSnippet: replyCode }),
      });
      const data = (await res.json()) as { ok?: boolean; reply?: ForumReply; error?: string };
      if (!res.ok || !data.reply) {
        setForumMsg({ kind: 'error', text: data.error || 'Could not post reply.' });
        return;
      }
      setReplies((prev) => [...prev, data.reply!]);
      setActiveThread((prev) => (prev ? { ...prev, replyCount: prev.replyCount + 1 } : prev));
      setThreads((prev) =>
        prev.map((t) =>
          t.id === activeThread.id ? { ...t, replyCount: t.replyCount + 1 } : t
        )
      );
      setReplyBody('');
      setReplyCode('');
    } finally {
      setPostingReply(false);
    }
  };

  const handlePatchThread = async (patch: {
    resolved?: boolean;
    acceptedReplyId?: string | null;
    pinned?: boolean;
    locked?: boolean;
  }) => {
    if (!activeThread) return;
    const res = await fetch(`/api/forum/${encodeURIComponent(activeThread.id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { ok?: boolean; thread?: ForumThread };
    if (res.ok && data.thread) {
      setActiveThread(data.thread);
      setThreads((prev) => prev.map((t) => (t.id === data.thread!.id ? data.thread! : t)));
    }
  };

  const handleDeleteThread = async (threadId: string) => {
    const res = await fetch(`/api/forum/${encodeURIComponent(threadId)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      setThreads((prev) => prev.filter((t) => t.id !== threadId));
      if (selectedThreadId === threadId) {
        setSelectedThreadId(null);
        setActiveThread(null);
      }
    }
  };

  const canModerateActive =
    Boolean(activeThread) &&
    (isAdminViewer || activeThread!.authorEmail.toLowerCase() === actorEmail.toLowerCase());

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5 pb-8">
        {/* Header */}
        <section className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-5 sm:p-6 text-[#F5F0E8] shadow-lg">
          <CornerBrackets color="#0D9488" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#14B8A6]">
                ROBOLUTION // Q&amp;A &amp; TEAM DISCUSSION
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight mt-1">
                Doubt Forum &amp; Club Channels
              </h1>
              <p className="text-xs text-[#A89F96] mt-1">
                Ask doubts about tasks, PID tuning, circuits, or OpenCV pipelines—tagged &amp;
                saved in your ROBOLUTION workspace.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void loadThreads()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#181411] hover:bg-[#2E2722] border border-[#3A322B] eyantra-mono text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setComposerOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold shadow-md cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Ask a Doubt</span>
              </button>
            </div>
          </div>
        </section>

        {forumMsg && (
          <div
            role="status"
            className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
              forumMsg.kind === 'success'
                ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{forumMsg.text}</span>
          </div>
        )}

        {/* Composer */}
        {composerOpen && (
          <form
            onSubmit={handleCreateThread}
            className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2.5">
              <h2 className="text-sm font-extrabold">Post a New Doubt / Discussion</h2>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                aria-label="Close composer"
                className="p-1 rounded-lg border border-[#DED7CB] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Short clear title (e.g. Ball & Beam Ki anti-windup question)"
                className="sm:col-span-2 min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
              />
              <select
                value={newChannel}
                onChange={(e) => setNewChannel(e.target.value as ForumChannel)}
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              >
                {FORUM_CHANNELS.filter(
                  (c) => c.key !== 'team' || Boolean(actorTeamId)
                ).map((c) => (
                  <option key={c.key} value={c.key}>
                    #{c.label}
                  </option>
                ))}
              </select>
            </div>

            {tasks.length > 0 && (
              <select
                value={newTaskId}
                onChange={(e) => setNewTaskId(e.target.value)}
                className="w-full min-h-[38px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              >
                <option value="">Optional: Link to a Club Task...</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    Task: {t.title}
                  </option>
                ))}
              </select>
            )}

            <textarea
              required
              rows={3}
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              placeholder="Explain what you tried, expected behavior, and where you are stuck..."
              className="w-full p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
            />

            <textarea
              rows={2}
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="Optional: paste a small code snippet or error log (no need to upload raw files)"
              className="w-full p-3 rounded-xl bg-[#181411] border border-[#3A322B] text-xs eyantra-mono text-[#5EEAD4]"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={postingThread}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{postingThread ? 'Posting...' : 'Post Doubt'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Filter Bar */}
        <div className="bg-white border border-[#E7E1D6] rounded-2xl p-3 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setChannelFilter('all')}
              className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold cursor-pointer ${
                channelFilter === 'all'
                  ? 'bg-[#221D19] text-[#F5F0E8]'
                  : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
              }`}
            >
              All Channels
            </button>
            {FORUM_CHANNELS.map((c) => {
              if (c.key === 'team' && !actorTeamId && !isAdminViewer) return null;
              return (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setChannelFilter(c.key)}
                  className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold cursor-pointer ${
                    channelFilter === c.key
                      ? 'bg-[#0D9488] text-white'
                      : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                  }`}
                >
                  #{c.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(['all', 'open', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg eyantra-mono text-[10px] font-bold uppercase cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#F26419] text-white'
                      : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search doubts, tasks, authors..."
                className="w-full min-h-[34px] pl-8 pr-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>
          </div>
        </div>

        {/* Split Layout: Thread List & Detail */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Threads List */}
          <div className="lg:col-span-5 space-y-2.5">
            {loadingList ? (
              <div className="rounded-2xl bg-white border border-[#E7E1D6] p-6 flex items-center justify-center gap-2 text-xs eyantra-mono text-[#78716C]">
                <Loader2 className="w-4 h-4 animate-spin text-[#F26419]" />
                <span>Loading doubts...</span>
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E7E1D6] p-6 text-center text-xs text-[#78716C]">
                No doubts in this channel yet. Click <strong>Ask a Doubt</strong> to start!
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = selectedThreadId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThreadId(t.id)}
                    className={`w-full text-left rounded-xl border p-3.5 space-y-1.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#221D19] text-[#F5F0E8] border-[#F26419] shadow-md'
                        : 'bg-white text-[#1C1917] border-[#E7E1D6] hover:border-[#F26419]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {t.pinned && <Pin className="w-3 h-3 text-[#F26419]" />}
                        <span
                          className={`eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            isSelected
                              ? 'bg-[#181411] text-[#14B8A6]'
                              : 'bg-[#FAF7F2] text-[#0D9488] border border-[#E7E1D6]'
                          }`}
                        >
                          #{t.channel}
                        </span>
                        <span
                          className={`eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            t.resolved
                              ? 'bg-[#0D9488]/20 text-[#0D9488]'
                              : 'bg-[#F26419]/20 text-[#F26419]'
                          }`}
                        >
                          {t.resolved ? 'RESOLVED' : 'OPEN'}
                        </span>
                      </div>
                      <span className="eyantra-mono text-[10px] opacity-75">
                        {t.replyCount} {t.replyCount === 1 ? 'reply' : 'replies'}
                      </span>
                    </div>

                    <div className="text-sm font-bold line-clamp-2">{t.title}</div>
                    {t.taskTitle && (
                      <div className="eyantra-mono text-[10px] text-[#F26419] truncate">
                        Task: {t.taskTitle}
                      </div>
                    )}
                    <div className="text-[11px] opacity-75 flex items-center justify-between">
                      <span>
                        {t.authorName} · {t.authorRoll}
                      </span>
                      <span>{new Date(t.lastActivityAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Active Thread Detail */}
          <div className="lg:col-span-7">
            {!selectedThreadId ? (
              <div className="rounded-2xl bg-white border border-[#E7E1D6] p-8 text-center text-xs text-[#78716C]">
                Select a thread on the left to read replies and contribute an answer.
              </div>
            ) : loadingThread && !activeThread ? (
              <div className="rounded-2xl bg-white border border-[#E7E1D6] p-8 flex items-center justify-center gap-2 text-xs eyantra-mono text-[#78716C]">
                <Loader2 className="w-4 h-4 animate-spin text-[#F26419]" />
                <span>Loading discussion...</span>
              </div>
            ) : activeThread ? (
              <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 shadow-sm space-y-4">
                <CornerBrackets color="#0D9488" />
                <div className="border-b border-[#EFEAE1] pb-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                        #{activeThread.channel}
                      </span>
                      <span
                        className={`eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded ${
                          activeThread.resolved
                            ? 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                            : 'bg-[#FFF7ED] text-[#F26419] border border-[#FED7AA]'
                        }`}
                      >
                        {activeThread.resolved ? '✓ RESOLVED' : 'OPEN DOUBT'}
                      </span>
                      {activeThread.locked && (
                        <span className="inline-flex items-center gap-1 eyantra-mono text-[10px] font-bold text-[#E53935]">
                          <Lock className="w-3 h-3" /> LOCKED
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      {canModerateActive && (
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchThread({ resolved: !activeThread.resolved })
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] hover:bg-[#0D9488] text-[#1C1917] hover:text-white border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                        >
                          {activeThread.resolved ? 'Reopen' : 'Mark Resolved'}
                        </button>
                      )}
                      {isAdminViewer && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handlePatchThread({ pinned: !activeThread.pinned })}
                            className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                          >
                            {activeThread.pinned ? 'Unpin' : 'Pin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePatchThread({ locked: !activeThread.locked })}
                            className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
                          >
                            {activeThread.locked ? 'Unlock' : 'Lock'}
                          </button>
                        </>
                      )}
                      {canModerateActive && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteThread(activeThread.id)}
                          aria-label="Delete thread"
                          className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <h2 className="text-base sm:text-lg font-extrabold text-[#1C1917]">
                    {activeThread.title}
                  </h2>
                  {activeThread.taskTitle && (
                    <div className="eyantra-mono text-[11px] font-bold text-[#F26419]">
                      Linked Task: {activeThread.taskTitle}
                    </div>
                  )}
                  <div className="text-[11px] text-[#78716C] eyantra-mono">
                    Asked by <strong>{activeThread.authorName}</strong> ({activeThread.authorRoll})
                    · {new Date(activeThread.createdAt).toLocaleString()}
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-[#1C1917] whitespace-pre-wrap leading-relaxed">
                  {activeThread.body}
                </p>

                {activeThread.codeSnippet && (
                  <pre className="rounded-xl bg-[#181411] border border-[#3A322B] p-3 text-xs eyantra-mono text-[#5EEAD4] overflow-x-auto">
                    {activeThread.codeSnippet}
                  </pre>
                )}

                {/* Replies */}
                <div className="pt-3 border-t border-[#EFEAE1] space-y-3">
                  <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                    Replies ({replies.length})
                  </div>

                  {replies.map((r) => {
                    const isAccepted = activeThread.acceptedReplyId === r.id;
                    const isMentor =
                      r.authorRole === 'superadmin' || r.authorRole === 'coadmin';

                    return (
                      <div
                        key={r.id}
                        className={`rounded-xl border p-3.5 space-y-2 ${
                          isAccepted
                            ? 'bg-[#F0FDFA] border-[#0D9488]'
                            : 'bg-[#FAF7F2] border-[#E7E1D6]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <strong className="text-[#1C1917]">{r.authorName}</strong>
                            <span className="eyantra-mono text-[10px] text-[#78716C]">
                              ({r.authorRoll})
                            </span>
                            {isMentor && (
                              <span className="inline-flex items-center gap-1 eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#221D19] text-[#14B8A6]">
                                <ShieldCheck className="w-3 h-3" />
                                MENTOR
                              </span>
                            )}
                            {isAccepted && (
                              <span className="eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[#0D9488] text-white">
                                ✓ ACCEPTED SOLUTION
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2">
                            {canModerateActive && !isAccepted && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handlePatchThread({ acceptedReplyId: r.id, resolved: true })
                                }
                                className="eyantra-mono text-[10px] font-bold text-[#0D9488] hover:underline cursor-pointer"
                              >
                                Mark Solution
                              </button>
                            )}
                            <span className="eyantra-mono text-[10px] text-[#78716C]">
                              {new Date(r.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <p className="text-xs text-[#1C1917] whitespace-pre-wrap leading-relaxed">
                          {r.body}
                        </p>
                        {r.codeSnippet && (
                          <pre className="rounded-lg bg-[#181411] border border-[#3A322B] p-2.5 text-[11px] eyantra-mono text-[#5EEAD4] overflow-x-auto">
                            {r.codeSnippet}
                          </pre>
                        )}
                      </div>
                    );
                  })}

                  {(!activeThread.locked || isAdminViewer) && (
                    <form onSubmit={handlePostReply} className="space-y-2 pt-2">
                      <textarea
                        required
                        rows={2}
                        value={replyBody}
                        onChange={(e) => setReplyBody(e.target.value)}
                        placeholder="Write your reply or hint..."
                        className="w-full p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyCode}
                          onChange={(e) => setReplyCode(e.target.value)}
                          placeholder="Optional single-line code / formula..."
                          className="flex-1 min-h-[36px] px-3 rounded-xl bg-[#181411] border border-[#3A322B] text-xs eyantra-mono text-[#5EEAD4]"
                        />
                        <button
                          type="submit"
                          disabled={postingReply}
                          className="min-h-[36px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{postingReply ? 'Sending...' : 'Reply'}</span>
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
