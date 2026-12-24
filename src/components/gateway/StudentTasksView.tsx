'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  ClipboardList,
  Code2,
  Loader2,
  LogIn,
  Paperclip,
  Play,
  Send,
  X,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import type {
  AssignmentSubmission,
  ClubAssignment,
  ClubTeam,
  StudentProfile,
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

export function StudentTasksView({
  student,
  onAskDoubtForTask,
}: StudentTasksViewProps) {
  const [tasks, setTasks] = useState<ClubAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeManualTask, setActiveManualTask] = useState<ClubAssignment | null>(null);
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

  if (!student) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center p-6">
        <div className="relative max-w-md w-full bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-6 text-center shadow-sm space-y-4">
          <CornerBrackets color="#F26419" />
          <ClipboardList className="w-9 h-9 text-[#F26419] mx-auto" />
          <h2 className="text-lg font-extrabold">Sign in to view your Club Tasks</h2>
          <p className="text-xs text-[#57534E]">
            Sign in with your BIT Mesra Google account to access ROBOLUTION tasks, open Playground
            challenges, and view your scores.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <a
              href="/api/auth/google"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold"
            >
              <LogIn className="w-4 h-4" />
              <span>Sign In with BIT Mesra Google</span>
            </a>
            <Link
              href="/instructions"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D6CEC0] bg-[#FAF7F2] text-[#1C1917] text-xs font-bold hover:border-[#F26419]"
            >
              <BookOpen className="w-4 h-4 text-[#F26419]" />
              <span>Instruction Book</span>
            </Link>
          </div>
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
        text: 'Direct file upload limit is 450 KB. For larger files, paste a Drive or GitHub link.',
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
      setTaskMsg({ kind: 'success', text: 'Submission saved successfully.' });
      setActiveManualTask(null);
    } catch {
      setTaskMsg({ kind: 'error', text: 'Network error while submitting task.' });
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-5 pb-8">
        {/* Compact Header */}
        <section className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-5 sm:p-6 text-[#F5F0E8] shadow-lg">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                ROBOLUTION // CHALLENGES
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight mt-1">Tasks</h1>
              <p className="text-xs text-[#A89F96] mt-1">
                Read task guidelines in the Instruction Book, then write and submit your code in
                ROBOLUTION Playground.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href="/instructions"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#181411] hover:bg-[#3A322B] border border-[#473E36] text-[#F5F0E8] text-xs font-bold transition-colors"
              >
                <BookOpen className="w-4 h-4 text-[#F26419]" />
                <span>Instruction Book</span>
              </Link>
              <Link
                href="/playground"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#F26419] hover:bg-[#d9530e] text-white text-xs font-bold transition-colors"
              >
                <Code2 className="w-4 h-4" />
                <span>ROBOLUTION Playground</span>
              </Link>
            </div>
          </div>
        </section>

        {taskMsg && !activeManualTask && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              taskMsg.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {taskMsg.text}
          </div>
        )}

        {/* Minimal Tasks Table: ONLY Task Number, Task Name, Score, Attempts, Submission */}
        <section className="relative rounded-2xl bg-white border border-[#E7E1D6] shadow-sm overflow-hidden">
          <CornerBrackets color="#F26419" />
          {!loaded ? (
            <div className="p-8 text-center text-xs text-[#78716C] flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin text-[#F26419]" />
              <span>Loading tasks...</span>
            </div>
          ) : tasks.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#78716C]">
              No active tasks published yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E7E1D6] bg-[#FAF7F2] eyantra-mono text-[10.5px] font-bold uppercase tracking-wider text-[#78716C]">
                    <th className="py-3.5 px-4 sm:px-5 w-24">Task No.</th>
                    <th className="py-3.5 px-4">Task Name</th>
                    <th className="py-3.5 px-4 w-32">Score</th>
                    <th className="py-3.5 px-4 w-28">Attempts</th>
                    <th className="py-3.5 px-4 sm:px-5 text-right w-48">Submission</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC] text-xs sm:text-sm">
                  {tasks.map((task, idx) => {
                    const sub = submissions.find((s) => s.assignmentId === task.id);
                    const displayNum = task.taskNumber ?? idx + 1;
                    const bestScore = sub?.bestScore ?? sub?.score ?? null;
                    const isPlayground = task.submissionFormat === 'playground';
                    const attemptsDisplay = isPlayground
                      ? sub?.attempts ?? 0
                      : sub
                        ? 1
                        : 0;

                    return (
                      <tr
                        key={task.id}
                        className="hover:bg-[#FAF7F2]/70 transition-colors"
                      >
                        <td className="py-4 px-4 sm:px-5 eyantra-mono font-bold text-[#F26419]">
                          #{String(displayNum).padStart(2, '0')}
                        </td>
                        <td className="py-4 px-4 font-bold text-[#1C1917]">
                          {task.title}
                        </td>
                        <td className="py-4 px-4 eyantra-mono font-semibold">
                          {bestScore !== null ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
                              {bestScore} / {task.maxMarks}
                            </span>
                          ) : (
                            <span className="text-[#78716C] text-xs">-- / {task.maxMarks}</span>
                          )}
                        </td>
                        <td className="py-4 px-4 eyantra-mono text-xs font-semibold text-[#57534E]">
                          {attemptsDisplay}
                        </td>
                        <td className="py-4 px-4 sm:px-5 text-right">
                          {isPlayground ? (
                            <Link
                              href={`/playground?taskId=${encodeURIComponent(task.id)}`}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#d9530e] text-white text-xs font-bold transition-colors"
                            >
                              <Play className="w-3.5 h-3.5" />
                              <span>{sub ? 'Open Playground' : 'Write Code'}</span>
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setTaskMsg(null);
                                setActiveManualTask(task);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#221D19] hover:bg-[#F26419] text-white text-xs font-bold transition-colors cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{sub ? 'Update' : 'Submit'}</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Clean Modal for non-playground tasks */}
      {activeManualTask && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="relative w-full max-w-lg rounded-2xl bg-white border border-[#E7E1D6] p-5 shadow-xl space-y-4">
            <CornerBrackets color="#F26419" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase text-[#F26419]">
                  Task Submission
                </span>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  {activeManualTask.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setActiveManualTask(null)}
                aria-label="Close submission modal"
                className="p-1.5 rounded-lg border border-[#E7E1D6] text-[#57534E] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {taskMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  taskMsg.kind === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {taskMsg.text}
              </div>
            )}

            <div className="space-y-3 text-xs">
              {(activeManualTask.submissionFormat === 'any' ||
                activeManualTask.submissionFormat === 'link') && (
                <div>
                  <label className="block font-bold text-[#57534E] mb-1">
                    Submission Link (GitHub / Drive / Video)
                  </label>
                  <input
                    type="url"
                    value={subDrafts[activeManualTask.id]?.url ?? ''}
                    onChange={(e) =>
                      setSubDrafts((prev) => ({
                        ...prev,
                        [activeManualTask.id]: {
                          ...(prev[activeManualTask.id] ?? {
                            url: '',
                            notes: '',
                            attachmentName: '',
                            attachmentDataUrl: '',
                          }),
                          url: e.target.value,
                        },
                      }))
                    }
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF7F2] px-3 py-2 text-xs"
                  />
                </div>
              )}

              {(activeManualTask.submissionFormat === 'any' ||
                activeManualTask.submissionFormat === 'text') && (
                <div>
                  <label className="block font-bold text-[#57534E] mb-1">
                    Notes / Text Response
                  </label>
                  <textarea
                    rows={4}
                    value={subDrafts[activeManualTask.id]?.notes ?? ''}
                    onChange={(e) =>
                      setSubDrafts((prev) => ({
                        ...prev,
                        [activeManualTask.id]: {
                          ...(prev[activeManualTask.id] ?? {
                            url: '',
                            notes: '',
                            attachmentName: '',
                            attachmentDataUrl: '',
                          }),
                          notes: e.target.value,
                        },
                      }))
                    }
                    placeholder="Write your notes or solution summary..."
                    className="w-full rounded-xl border border-[#DED7CB] bg-[#FAF7F2] px-3 py-2 text-xs"
                  />
                </div>
              )}

              {(activeManualTask.submissionFormat === 'any' ||
                activeManualTask.submissionFormat === 'file') && (
                <div>
                  <label className="block font-bold text-[#57534E] mb-1">
                    Attachment (&lt;= 450 KB)
                  </label>
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#DED7CB] bg-[#FAF7F2] text-xs font-semibold cursor-pointer hover:border-[#F26419]">
                    <Paperclip className="w-3.5 h-3.5 text-[#F26419]" />
                    <span>
                      {subDrafts[activeManualTask.id]?.attachmentName || 'Choose File'}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      onChange={(e) =>
                        handlePickSubmissionFile(activeManualTask.id, e.target.files?.[0])
                      }
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => {
                  const tid = activeManualTask.id;
                  setActiveManualTask(null);
                  onAskDoubtForTask(tid);
                }}
                className="text-xs font-semibold text-[#57534E] hover:text-[#F26419] cursor-pointer"
              >
                Ask doubt about this task →
              </button>

              <button
                type="button"
                disabled={submittingId === activeManualTask.id}
                onClick={() => void handleSubmitTask(activeManualTask.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#d9530e] text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
              >
                {submittingId === activeManualTask.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Save Submission</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
