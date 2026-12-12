'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ClipboardList,
  Compass,
  LogIn,
  MessageSquare,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import type { ClubAssignment, ClubTeam, ForumThread, StudentProfile, TaskSubmission } from '@/lib/clubTypes';

interface DashboardOverviewProps {
  student: StudentProfile | null;
  team: ClubTeam | null;
  oauthConfigured: boolean;
  mongoConfigured: boolean;
  onNavigateSection: (section: 'dashboard' | 'gateway' | 'profile' | 'tasks' | 'forum') => void;
}

export function DashboardOverview({
  student,
  team,
  oauthConfigured,
  mongoConfigured,
  onNavigateSection,
}: DashboardOverviewProps) {
  const [tasks, setTasks] = useState<ClubAssignment[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [openDoubtsCount, setOpenDoubtsCount] = useState(0);

  useEffect(() => {
    if (!student) return;
    let active = true;

    Promise.all([
      fetch('/api/student/assignments', { cache: 'no-store' }).then(async (r) =>
        r.ok
          ? ((await r.json()) as { assignments?: ClubAssignment[]; submissions?: TaskSubmission[] })
          : null
      ),
      fetch('/api/forum?status=open', { cache: 'no-store' }).then(async (r) =>
        r.ok ? ((await r.json()) as { threads?: ForumThread[] }) : null
      ),
    ])
      .then(([taskData, forumData]) => {
        if (!active) return;
        if (taskData) {
          setTasks(taskData.assignments ?? []);
          setSubmissions(taskData.submissions ?? []);
        }
        if (forumData) {
          setOpenDoubtsCount((forumData.threads ?? []).length);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [student]);

  const submittedIds = new Set(submissions.map((s) => s.assignmentId));
  const pendingCount = student ? Math.max(0, tasks.length - submittedIds.size) : 0;
  const nextTask = tasks.find((t) => !submittedIds.has(t.id)) ?? tasks[0] ?? null;

  return (
    <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Simple Clean Greeting Header */}
        <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-6 sm:p-8 shadow-sm">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                  ROBOLUTION // BIT MESRA
                </span>
                {student && (
                  <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#F0FDFA] border border-[#99F6E4] text-[#0D9488]">
                    {student.roll} · &apos;{student.batch}
                  </span>
                )}
                {team && (
                  <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] text-[#57534E]">
                    Team: {team.name}
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[#1C1917] truncate">
                {student ? (
                  <>
                    Hello, <span className="text-[#F26419]">{student.name}</span>
                  </>
                ) : (
                  <>
                    Welcome to <span className="text-[#F26419]">ROBOLUTION</span> Workspace
                  </>
                )}
              </h1>

              <p className="text-xs sm:text-sm text-[#57534E] max-w-xl">
                {student
                  ? 'Jump into Gateway to Robotics 2 modules, check active club tasks, or ask a question on the forum.'
                  : 'Open interactive robotics modules right away, or sign in with your @bitmesra.ac.in Google account for Tasks & Forum.'}
              </p>
            </div>

            {!student && oauthConfigured && mongoConfigured && (
              <a
                href="/api/auth/google"
                className="shrink-0 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#221D19] hover:bg-[#F26419] text-[#F5F0E8] eyantra-mono text-xs font-bold transition shadow-sm"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In with Google</span>
              </a>
            )}
          </div>
        </section>

        {/* 3 Essential Shortcuts */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* 1. Gateway to Robotics 2 */}
          <button
            type="button"
            onClick={() => onNavigateSection('gateway')}
            className="text-left bg-white hover:border-[#F26419]/60 border border-[#E7E1D6] rounded-2xl p-5 shadow-sm transition cursor-pointer flex flex-col justify-between gap-4 group"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-[#FFF3EB] border border-[#F26419]/25 flex items-center justify-center text-[#F26419]">
                <Compass className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#1C1917]">Gateway to Robotics 2</h2>
                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                  {student
                    ? `${student.completedModules.length} of 4 modules marked complete · Notes & Interactive Simulations.`
                    : 'Kinematics, Control Systems, Processor & Power, and Image Processing labs.'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 eyantra-mono text-[11px] font-bold text-[#F26419] group-hover:translate-x-0.5 transition">
              <span>Open Modules</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* 2. Tasks */}
          <button
            type="button"
            onClick={() => onNavigateSection(student ? 'tasks' : 'profile')}
            className="text-left bg-white hover:border-[#0D9488]/60 border border-[#E7E1D6] rounded-2xl p-5 shadow-sm transition cursor-pointer flex flex-col justify-between gap-4 group"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-[#F0FDFA] border border-[#99F6E4] flex items-center justify-center text-[#0D9488]">
                <ClipboardList className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  {student ? `Tasks (${pendingCount} Pending)` : 'Club Tasks'}
                </h2>
                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                  {student
                    ? nextTask
                      ? `Up next: ${nextTask.title}${nextTask.dueDate ? ` · Due ${nextTask.dueDate}` : ''}`
                      : `${submissions.length} submitted · All current tasks covered.`
                    : 'Sign in with your BIT Mesra email to view tasks, submit work, and check mentor grades.'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 eyantra-mono text-[11px] font-bold text-[#0D9488] group-hover:translate-x-0.5 transition">
              <span>{student ? 'Open Tasks' : 'Sign In to View'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>

          {/* 3. Chat & Doubt Forum */}
          <button
            type="button"
            onClick={() => onNavigateSection('forum')}
            className="text-left bg-white hover:border-[#F26419]/60 border border-[#E7E1D6] rounded-2xl p-5 shadow-sm transition cursor-pointer flex flex-col justify-between gap-4 group"
          >
            <div className="space-y-2">
              <div className="w-9 h-9 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] flex items-center justify-center text-[#1C1917]">
                <MessageSquare className="w-4 h-4 text-[#F26419]" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  {student ? `Doubt Forum (${openDoubtsCount} Open)` : 'Chat & Doubt Forum'}
                </h2>
                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                  {student
                    ? 'Ask questions on tasks, share code snippets, and browse solved answers from mentors.'
                    : 'Collaborate with seniors & teammates on robotics tasks and debugging.'}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 eyantra-mono text-[11px] font-bold text-[#1C1917] group-hover:text-[#F26419] group-hover:translate-x-0.5 transition">
              <span>Open Forum</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </span>
          </button>
        </section>
      </div>
    </main>
  );
}
