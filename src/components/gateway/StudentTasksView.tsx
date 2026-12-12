'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  ClipboardList,
  Download,
  ExternalLink,
  HelpCircle,
  Loader2,
  LogIn,
  Paperclip,
  Send,
  Users,
  X,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import {
  formatCategoryLabel,
  type AssignmentSubmission,
  type ClubAssignment,
  type ClubTeam,
  type StudentProfile,
} from '@/lib/clubTypes';

interface SubmissionDraft {
  url: string;
  notes: string;
  attachmentName: string;
  attachmentDataUrl: string;
  clearAttachment?: boolean;
}

interface StudentTasksViewProps {
  student: StudentProfile | null;
  team: ClubTeam | null;
  onAskDoubtForTask: (taskId: string) => void;
  onGoToProfile: () => void;
}

type StatusFilter = 'all' | 'pending' | 'submitted' | 'reviewed' | 'needs_revision';

export function StudentTasksView({
  student,
  team,
  onAskDoubtForTask,
  onGoToProfile,
}: StudentTasksViewProps) {
  const [tasks, setTasks] = useState<ClubAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [moduleFilter, setModuleFilter] = useState<string>('all');
  const [subDrafts, setSubDrafts] = useState<Record<string, SubmissionDraft>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [taskMsg, setTaskMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!student) return;
    let active = true;

    fetch('/api/student/assignments', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          assignments?: ClubAssignment[];
          submissions?: AssignmentSubmission[];
        };
      })
      .then((data) => {
        if (!active || !data) return;
        const asgList = data.assignments ?? [];
        const subList = data.submissions ?? [];
        setTasks(asgList);
        setSubmissions(subList);
        const drafts: Record<string, SubmissionDraft> = {};
        for (const asg of asgList) {
          const existing = subList.find((s) => s.assignmentId === asg.id);
          drafts[asg.id] = {
            url: existing?.submissionUrl ?? '',
            notes: existing?.notes ?? '',
            attachmentName: existing?.attachmentName ?? '',
            attachmentDataUrl: existing?.attachmentDataUrl ?? '',
            clearAttachment: false,
          };
        }
        setSubDrafts(drafts);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [student]);

  const categories = useMemo(
    () => Array.from(new Set(tasks.map((t) => t.moduleKey).filter(Boolean))),
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (moduleFilter !== 'all' && t.moduleKey !== moduleFilter) return false;
      const sub = submissions.find((s) => s.assignmentId === t.id);
      if (statusFilter === 'pending') return !sub;
      if (statusFilter === 'submitted') return sub?.status === 'submitted';
      if (statusFilter === 'reviewed') return sub?.status === 'reviewed';
      if (statusFilter === 'needs_revision') return sub?.status === 'needs_revision';
      return true;
    });
  }, [tasks, submissions, statusFilter, moduleFilter]);

  if (!student) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        <div className="relative max-w-md w-full bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-6 text-center shadow-sm space-y-4">
          <CornerBrackets color="#F26419" />
          <ClipboardList className="w-9 h-9 text-[#F26419] mx-auto" />
          <h2 className="text-lg font-extrabold">Sign in to view your Club Tasks</h2>
          <p className="text-xs text-[#57534E]">
            Sign in with your BIT Mesra Google account to view module tasks, submit solutions, and
            track mentor feedback.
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

  const handlePickSubmissionFile = (taskId: string, file: File | undefined) => {
    if (!file) return;
    setTaskMsg(null);
    if (file.size > 450 * 1024) {
      setTaskMsg({
        kind: 'error',
        text: 'Direct file upload limit is 450 KB. For larger files (PPTs, videos, big PDFs), upload to Google Drive / GitHub and paste the link.',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setSubDrafts((prev) => {
        const cur = prev[taskId] ?? {
          url: '',
          notes: '',
          attachmentName: '',
          attachmentDataUrl: '',
        };
        return {
          ...prev,
          [taskId]: {
            ...cur,
            attachmentName: file.name,
            attachmentDataUrl: dataUrl,
            clearAttachment: false,
          },
        };
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmitTask = async (taskId: string) => {
    const draft = subDrafts[taskId] ?? {
      url: '',
      notes: '',
      attachmentName: '',
      attachmentDataUrl: '',
    };
    setSubmittingId(taskId);
    setTaskMsg(null);
    try {
      const res = await fetch('/api/student/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId: taskId,
          submissionUrl: draft.url,
          notes: draft.notes,
          attachmentName: draft.attachmentName,
          attachmentDataUrl: draft.attachmentDataUrl,
          clearAttachment: Boolean(draft.clearAttachment),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        submission?: AssignmentSubmission;
        error?: string;
      };
      if (!res.ok || !data.submission) {
        setTaskMsg({ kind: 'error', text: data.error || 'Failed to submit task.' });
        return;
      }
      setSubmissions((prev) => [
        data.submission!,
        ...prev.filter((s) => s.assignmentId !== taskId),
      ]);
      setSubDrafts((prev) => ({
        ...prev,
        [taskId]: {
          url: data.submission!.submissionUrl,
          notes: data.submission!.notes,
          attachmentName: data.submission!.attachmentName,
          attachmentDataUrl: data.submission!.attachmentDataUrl,
          clearAttachment: false,
        },
      }));
      setTaskMsg({ kind: 'success', text: 'Task submission saved! Mentors can review it now.' });
    } catch {
      setTaskMsg({ kind: 'error', text: 'Network error while submitting task.' });
    } finally {
      setSubmittingId(null);
    }
  };

  const reviewedCount = submissions.filter((s) => s.status === 'reviewed').length;
  const submittedCount = submissions.length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5 pb-8">
        {/* Header Banner */}
        <section className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-5 sm:p-6 text-[#F5F0E8] shadow-lg">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                ROBOLUTION // DELIVERABLES &amp; SUBMISSIONS
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight mt-1">Club Tasks</h1>
              <p className="text-xs text-[#A89F96] mt-1">
                Submit GitHub repos, Google Drive reports, or demo links for individual and team
                tasks.
              </p>
            </div>
            <div className="flex items-center gap-3 eyantra-mono text-xs shrink-0">
              <div className="rounded-xl bg-[#181411] border border-[#3A322B] px-3.5 py-2 text-center">
                <div className="text-[9px] text-[#8C8279] uppercase">Submitted</div>
                <div className="text-base font-bold text-[#F26419]">
                  {submittedCount}/{tasks.length}
                </div>
              </div>
              <div className="rounded-xl bg-[#181411] border border-[#3A322B] px-3.5 py-2 text-center">
                <div className="text-[9px] text-[#8C8279] uppercase">Reviewed</div>
                <div className="text-base font-bold text-[#14B8A6]">{reviewedCount}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-[#E7E1D6] rounded-2xl p-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: 'all', label: 'All Tasks' },
                { key: 'pending', label: 'Pending' },
                { key: 'submitted', label: 'Submitted' },
                { key: 'reviewed', label: 'Reviewed' },
                { key: 'needs_revision', label: 'Needs Revision' },
              ] as const
            ).map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-3 py-1.5 rounded-lg eyantra-mono text-[11px] font-bold transition cursor-pointer ${
                  statusFilter === f.key
                    ? 'bg-[#221D19] text-[#F5F0E8]'
                    : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            aria-label="Filter tasks by category"
            className="min-h-[36px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {formatCategoryLabel(cat)}
              </option>
            ))}
          </select>
        </div>

        {taskMsg && (
          <div
            role="status"
            className={`rounded-xl p-3.5 text-xs flex items-center gap-2 ${
              taskMsg.kind === 'success'
                ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{taskMsg.text}</span>
          </div>
        )}

        {!loaded ? (
          <div className="rounded-2xl bg-white border border-[#E7E1D6] p-8 flex items-center justify-center gap-2 text-xs eyantra-mono text-[#78716C]">
            <Loader2 className="w-4 h-4 animate-spin text-[#F26419]" />
            <span>Loading tasks...</span>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-2xl bg-white border border-[#E7E1D6] p-8 text-center text-xs text-[#78716C]">
            No tasks match this filter right now.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredTasks.map((task) => {
              const sub = submissions.find((s) => s.assignmentId === task.id);
              const draft: SubmissionDraft = subDrafts[task.id] ?? {
                url: '',
                notes: '',
                attachmentName: '',
                attachmentDataUrl: '',
              };
              const modLabel = formatCategoryLabel(task.moduleKey);
              const format = task.submissionFormat ?? 'any';
              const missingTeamForTeamTask = task.taskMode === 'team' && !team;

              return (
                <article
                  key={task.id}
                  className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 shadow-sm space-y-3"
                >
                  <CornerBrackets color="#0D9488" />
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                          {modLabel}
                        </span>
                        <span
                          className={`eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded inline-flex items-center gap-1 ${
                            task.taskMode === 'team'
                              ? 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                              : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                          }`}
                        >
                          {task.taskMode === 'team' && <Users className="w-3 h-3" />}
                          {task.taskMode === 'team' ? 'TEAM TASK' : 'INDIVIDUAL'}
                        </span>
                        <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-white border border-[#DED7CB] text-[#57534E] uppercase">
                          {format === 'link'
                            ? 'LINK'
                            : format === 'text'
                              ? 'TEXT / CODE'
                              : format === 'file'
                                ? 'FILE (<=450KB)'
                                : 'LINK / TEXT / FILE'}
                        </span>
                        <span className="eyantra-mono text-[10px] font-bold text-[#F26419]">
                          {task.maxMarks} PTS
                        </span>
                        {task.dueDate && (
                          <span className="eyantra-mono text-[10px] text-[#78716C]">
                            Due: {task.dueDate}
                          </span>
                        )}
                      </div>
                      <h2 className="text-base font-extrabold text-[#1C1917]">{task.title}</h2>
                      {task.description && (
                        <p className="text-xs text-[#57534E] leading-relaxed">{task.description}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {sub && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full eyantra-mono text-[10px] font-bold ${
                            sub.score !== null || sub.status === 'reviewed'
                              ? 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                              : sub.status === 'needs_revision'
                                ? 'bg-[#FEF2F2] text-[#E53935] border border-[#FECACA]'
                                : 'bg-[#FFF7ED] text-[#F26419] border border-[#FED7AA]'
                          }`}
                        >
                          <Award className="w-3 h-3" />
                          {sub.score !== null
                            ? sub.status === 'needs_revision'
                              ? `Needs Revision · ${sub.score}/${task.maxMarks}`
                              : `Graded: ${sub.score}/${task.maxMarks}`
                            : sub.status === 'reviewed'
                              ? 'Reviewed'
                              : sub.status === 'needs_revision'
                                ? 'Needs Revision'
                                : 'Submitted'}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onAskDoubtForTask(task.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold transition cursor-pointer"
                      >
                        <HelpCircle className="w-3 h-3 text-[#F26419]" />
                        <span>Ask Doubt</span>
                      </button>
                    </div>
                  </div>

                  {task.resourceUrl && (
                    <a
                      href={task.resourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 eyantra-mono text-[11px] font-bold text-[#0D9488] hover:underline"
                    >
                      <span>Reference / Starter Material</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {sub && task.taskMode === 'team' && (
                    <div className="text-[11px] eyantra-mono text-[#57534E]">
                      Team submission ({sub.teamName || team?.name}) · last updated by{' '}
                      <strong>{sub.studentName}</strong>
                    </div>
                  )}

                  {sub?.feedback && (
                    <div className="rounded-xl bg-[#F0FDFA] border border-[#99F6E4] px-3.5 py-2.5 text-xs text-[#115E59]">
                      <strong className="eyantra-mono text-[10px] uppercase">
                        Mentor Feedback:
                      </strong>{' '}
                      {sub.feedback}
                    </div>
                  )}

                  {missingTeamForTeamTask ? (
                    <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#9A3412]">
                      <span>
                        This is a <strong>Team Task</strong>. Create or join a team first to submit.
                      </span>
                      <button
                        type="button"
                        onClick={onGoToProfile}
                        className="px-3 py-1 rounded-lg bg-[#F26419] text-white text-xs font-bold cursor-pointer"
                      >
                        Go to Team Up →
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                        {(format === 'any' || format === 'link') && (
                          <input
                            type="url"
                            placeholder={
                              format === 'link'
                                ? 'Submission Link (GitHub repo, Google Drive, video link) *'
                                : 'Link / URL (optional — GitHub, Drive, Colab, video)...'
                            }
                            value={draft.url}
                            onChange={(e) =>
                              setSubDrafts((prev) => ({
                                ...prev,
                                [task.id]: { ...draft, url: e.target.value },
                              }))
                            }
                            className={`${
                              format === 'link' ? 'sm:col-span-6' : 'sm:col-span-12'
                            } min-h-[38px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs`}
                          />
                        )}

                        {format === 'link' && (
                          <input
                            type="text"
                            placeholder="Optional notes..."
                            value={draft.notes}
                            onChange={(e) =>
                              setSubDrafts((prev) => ({
                                ...prev,
                                [task.id]: { ...draft, notes: e.target.value },
                              }))
                            }
                            className="sm:col-span-4 min-h-[38px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                          />
                        )}

                        {format !== 'link' && (
                          <textarea
                            rows={format === 'text' ? 3 : 2}
                            placeholder={
                              format === 'text'
                                ? 'Write your solution, observations, or code snippet here *'
                                : format === 'file'
                                  ? 'Optional description / notes for your attached file...'
                                  : 'Written answer, observations, code snippet, or notes (optional)...'
                            }
                            value={draft.notes}
                            onChange={(e) =>
                              setSubDrafts((prev) => ({
                                ...prev,
                                [task.id]: { ...draft, notes: e.target.value },
                              }))
                            }
                            className="sm:col-span-12 p-2.5 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {(format === 'any' || format === 'file') ? (
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#1C1917] cursor-pointer">
                              <Paperclip className="w-3.5 h-3.5 text-[#F26419]" />
                              <span>
                                {draft.attachmentName ? 'Replace File' : 'Attach File (<= 450 KB)'}
                              </span>
                              <input
                                type="file"
                                accept=".pdf,.txt,.csv,.json,.zip,.ino,.py,.c,.cpp,.png,.jpg,.jpeg,.webp"
                                onChange={(e) => {
                                  handlePickSubmissionFile(task.id, e.target.files?.[0]);
                                  e.target.value = '';
                                }}
                                className="hidden"
                              />
                            </label>

                            {draft.attachmentName && !draft.clearAttachment && (
                              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0FDFA] border border-[#99F6E4] text-[10px] eyantra-mono font-bold text-[#0D9488]">
                                <span className="max-w-[150px] truncate">{draft.attachmentName}</span>
                                {draft.attachmentDataUrl && (
                                  <a
                                    href={draft.attachmentDataUrl}
                                    download={draft.attachmentName}
                                    title="Download attached file"
                                    className="hover:text-[#1C1917]"
                                  >
                                    <Download className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  title="Remove attachment"
                                  onClick={() =>
                                    setSubDrafts((prev) => ({
                                      ...prev,
                                      [task.id]: {
                                        ...draft,
                                        attachmentName: '',
                                        attachmentDataUrl: '',
                                        clearAttachment: true,
                                      },
                                    }))
                                  }
                                  className="hover:text-[#E53935] cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span />
                        )}

                        <button
                          type="button"
                          disabled={submittingId === task.id}
                          onClick={() => void handleSubmitTask(task.id)}
                          className="ml-auto min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{sub ? 'Update Submission' : 'Submit Task'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
