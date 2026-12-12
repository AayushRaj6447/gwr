'use client';

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Compass,
  Cpu,
  Eye,
  GraduationCap,
  LogIn,
  MessageSquare,
  Play,
  Sliders,
  Users,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import type { ClubAssignment, ClubTeam, ForumThread, StudentProfile, TaskSubmission } from '@/lib/clubTypes';
import type { NotesModuleKey } from '@/lib/notesTypes';

interface DashboardOverviewProps {
  student: StudentProfile | null;
  team: ClubTeam | null;
  oauthConfigured: boolean;
  mongoConfigured: boolean;
  onNavigateSection: (section: 'dashboard' | 'gateway' | 'profile' | 'tasks' | 'forum') => void;
  onOpenModule: (moduleId: NotesModuleKey, subview?: 'module' | 'notes' | 'simulation') => void;
}

const MODULE_CARDS: Array<{
  id: NotesModuleKey;
  tag: string;
  title: string;
  accent: string;
  icon: typeof Compass;
}> = [
  { id: 'kinematics', tag: 'DIR // 01', title: 'Kinematics', accent: '#0D9488', icon: Compass },
  { id: 'control-systems', tag: 'DIR // 02', title: 'Control Systems', accent: '#F26419', icon: Sliders },
  {
    id: 'processor-power',
    tag: 'DIR // 03',
    title: 'Processor & Power',
    accent: '#E53935',
    icon: Cpu,
  },
  { id: 'image-processing', tag: 'DIR // 04', title: 'Image Processing', accent: '#F26419', icon: Eye },
];

export function DashboardOverview({
  student,
  team,
  oauthConfigured,
  mongoConfigured,
  onNavigateSection,
  onOpenModule,
}: DashboardOverviewProps) {
  const [tasks, setTasks] = useState<ClubAssignment[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [openThreads, setOpenThreads] = useState<ForumThread[]>([]);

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
          setOpenThreads(forumData.threads ?? []);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [student]);

  const submittedIds = new Set(submissions.map((s) => s.assignmentId));
  const gradedCount = submissions.filter((s) => s.status === 'reviewed').length;
  const pendingCount = student ? Math.max(0, tasks.length - submittedIds.size) : 0;

  return (
    <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-7 py-5 sm:py-7">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Hero Greeting Card */}
        <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-5 sm:p-7 shadow-sm">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-[#FAF7F2] border border-[#DED7CB] overflow-hidden flex items-center justify-center shrink-0">
                {student?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={student.avatarUrl}
                    alt={student.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <GraduationCap className="w-7 h-7 text-[#F26419]" />
                )}
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                    ROBOLUTION // LAB DASHBOARD
                  </span>
                  {student && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-[#F0FDFA] border border-[#99F6E4] eyantra-mono text-[10px] font-bold text-[#0D9488]">
                      ROLL {student.roll} · BATCH &apos;{student.batch}
                    </span>
                  )}
                </div>
                <h1 className="text-xl sm:text-3xl font-black tracking-tight text-[#1C1917] mt-1 truncate">
                  {student ? (
                    <>
                      Welcome back, <span className="text-[#F26419]">{student.name}</span>
                    </>
                  ) : (
                    <>
                      Gateway to <span className="text-[#F26419]">Robotics 2</span> Dashboard
                    </>
                  )}
                </h1>
                <p className="text-xs sm:text-sm text-[#57534E] mt-1 max-w-2xl">
                  {student
                    ? 'Track your robotics modules, submit individual or team tasks, and solve engineering doubts with ROBOLUTION peers & mentors.'
                    : 'Explore interactive robotics labs and handwritten notes right away, or sign in with your @bitmesra.ac.in Google account to unlock Tasks, Teams, and Doubt Forum.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!student && oauthConfigured && mongoConfigured && (
                <a
                  href="/api/auth/google"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#221D19] hover:bg-[#F26419] text-[#F5F0E8] eyantra-mono text-[11px] font-bold transition shadow-sm"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>BIT Mesra Sign In</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onNavigateSection('gateway')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white eyantra-mono text-[11px] font-bold transition shadow-sm cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
                <span>Explore Curriculum</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('forum')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#F2EBE0] text-[#1C1917] border border-[#DED7CB] eyantra-mono text-[11px] font-bold transition cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#0D9488]" />
                <span>Ask Doubt</span>
              </button>
            </div>
          </div>
        </section>

        {/* 4 Summary Tiles */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigateSection('gateway')}
            className="text-left bg-white hover:border-[#F26419]/60 border border-[#E7E1D6] rounded-xl p-4 shadow-sm transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                Modules
              </span>
              <Compass className="w-4 h-4 text-[#F26419]" />
            </div>
            <p className="text-xl font-black text-[#1C1917] mt-1.5">
              {student ? `${student.completedModules.length} / 4` : '4 Labs'}
            </p>
            <p className="text-[11px] text-[#57534E] mt-0.5 flex items-center gap-1 group-hover:text-[#F26419]">
              <span>{student ? 'Completed tracks' : 'Notes & interactive sims'}</span>
              <ArrowRight className="w-3 h-3" />
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('tasks')}
            className="text-left bg-white hover:border-[#0D9488]/60 border border-[#E7E1D6] rounded-xl p-4 shadow-sm transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                Tasks
              </span>
              <ClipboardList className="w-4 h-4 text-[#0D9488]" />
            </div>
            <p className="text-xl font-black text-[#1C1917] mt-1.5">
              {student ? `${pendingCount} Pending` : 'Sign In'}
            </p>
            <p className="text-[11px] text-[#57534E] mt-0.5 flex items-center gap-1 group-hover:text-[#0D9488]">
              <span>
                {student ? `${submissions.length} submitted · ${gradedCount} graded` : 'View & submit tasks'}
              </span>
              <ArrowRight className="w-3 h-3" />
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('profile')}
            className="text-left bg-white hover:border-[#F26419]/60 border border-[#E7E1D6] rounded-xl p-4 shadow-sm transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                My Team
              </span>
              <Users className="w-4 h-4 text-[#F26419]" />
            </div>
            <p className="text-xl font-black text-[#1C1917] mt-1.5 truncate">
              {team ? team.name : student ? 'No Team' : 'Team Up'}
            </p>
            <p className="text-[11px] text-[#57534E] mt-0.5 flex items-center gap-1 group-hover:text-[#F26419]">
              <span>
                {team ? `${team.members.length} members · ${team.joinCode}` : 'Create or join in Profile'}
              </span>
              <ArrowRight className="w-3 h-3 shrink-0" />
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigateSection('forum')}
            className="text-left bg-white hover:border-[#0D9488]/60 border border-[#E7E1D6] rounded-xl p-4 shadow-sm transition cursor-pointer group"
          >
            <div className="flex items-center justify-between">
              <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                Doubt Forum
              </span>
              <MessageSquare className="w-4 h-4 text-[#0D9488]" />
            </div>
            <p className="text-xl font-black text-[#1C1917] mt-1.5">
              {student ? `${openThreads.length} Open` : 'Q&A Hub'}
            </p>
            <p className="text-[11px] text-[#57534E] mt-0.5 flex items-center gap-1 group-hover:text-[#0D9488]">
              <span>Task help &amp; mentor replies</span>
              <ArrowRight className="w-3 h-3" />
            </p>
          </button>
        </section>

        {/* Bottom 2-Column Grid: Curriculum Quick Launch + Tasks & Forum Activity */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Curriculum Shortcuts */}
          <section className="lg:col-span-7 bg-white border border-[#E7E1D6] rounded-2xl p-5 shadow-sm space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2.5">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#F26419]">
                  GATEWAY TO ROBOTICS 2
                </span>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  Quick Launch Modules
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection('gateway')}
                className="eyantra-mono text-[11px] font-bold text-[#0D9488] hover:underline cursor-pointer"
              >
                Open All Folders →
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MODULE_CARDS.map((mod) => {
                const Icon = mod.icon;
                const isDone = student?.completedModules.includes(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-3.5 flex flex-col justify-between gap-3 hover:border-[#F26419]/50 transition"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="w-8 h-8 rounded-lg bg-white border border-[#DED7CB] flex items-center justify-center shrink-0"
                          style={{ color: mod.accent }}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <span className="eyantra-mono text-[9.5px] font-bold text-[#78716C] block">
                            {mod.tag}
                          </span>
                          <h3 className="text-xs font-extrabold text-[#1C1917] truncate">
                            {mod.title}
                          </h3>
                        </div>
                      </div>
                      {isDone && (
                        <CheckCircle2
                          className="w-4 h-4 text-[#0D9488] shrink-0"
                          aria-label="Completed"
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenModule(mod.id, 'notes')}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white hover:bg-[#221D19] hover:text-white border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#1C1917] transition cursor-pointer"
                      >
                        <BookOpen className="w-3 h-3 text-[#0D9488]" />
                        <span>Notes</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenModule(mod.id, 'simulation')}
                        className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg bg-white hover:bg-[#F26419] hover:text-white border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#1C1917] transition cursor-pointer"
                      >
                        <Play className="w-3 h-3 text-[#F26419]" />
                        <span>Lab Sim</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Right Column: Recent Tasks + Recent Doubts */}
          <section className="lg:col-span-5 bg-white border border-[#E7E1D6] rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2.5">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
                  CLUB FEED
                </span>
                <h2 className="text-base font-extrabold text-[#1C1917]">
                  Tasks &amp; Open Doubts
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigateSection(student ? 'tasks' : 'profile')}
                className="eyantra-mono text-[11px] font-bold text-[#F26419] hover:underline cursor-pointer"
              >
                {student ? 'All Tasks →' : 'Sign In →'}
              </button>
            </div>

            {!student ? (
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-4 space-y-2.5">
                <p className="text-xs font-bold text-[#1C1917]">
                  BIT Mesra Student Login Required for Feed
                </p>
                <p className="text-[11px] text-[#57534E] leading-relaxed">
                  Sign in with your <code className="eyantra-mono">btechXXXXX.2X@bitmesra.ac.in</code>{' '}
                  Google account to view your assigned club tasks, team members, and Q&amp;A doubts.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigateSection('profile')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#221D19] hover:bg-[#F26419] text-[#F5F0E8] eyantra-mono text-[10px] font-bold transition cursor-pointer"
                >
                  <LogIn className="w-3 h-3" />
                  <span>Go to Profile &amp; Sign In</span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                      Active Tasks
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateSection('tasks')}
                      className="eyantra-mono text-[10px] font-bold text-[#0D9488] cursor-pointer hover:underline"
                    >
                      Open Tasks Tab
                    </button>
                  </div>
                  {tasks.length === 0 ? (
                    <p className="text-xs text-[#78716C] italic">No published tasks yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {tasks.slice(0, 3).map((t) => {
                        const sub = submissions.find((s) => s.assignmentId === t.id);
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onNavigateSection('tasks')}
                            className="w-full text-left rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#E7E1D6] px-3 py-2 flex items-center justify-between gap-2 transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#1C1917] truncate">{t.title}</p>
                              <p className="eyantra-mono text-[9.5px] text-[#78716C]">
                                {t.taskMode === 'team' ? 'Team Task' : 'Individual'} · {t.maxMarks} pts
                                {t.dueDate ? ` · Due ${t.dueDate}` : ''}
                              </p>
                            </div>
                            <span
                              className={`eyantra-mono text-[9.5px] font-bold px-2 py-0.5 rounded shrink-0 ${
                                sub?.status === 'reviewed'
                                  ? 'bg-[#F0FDFA] text-[#0D9488]'
                                  : sub
                                    ? 'bg-[#FFF3EB] text-[#F26419]'
                                    : 'bg-white border border-[#DED7CB] text-[#57534E]'
                              }`}
                            >
                              {sub ? (sub.status === 'reviewed' ? 'Graded' : 'Submitted') : 'Pending'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                      Recent Open Doubts
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigateSection('forum')}
                      className="eyantra-mono text-[10px] font-bold text-[#F26419] cursor-pointer hover:underline"
                    >
                      Open Forum
                    </button>
                  </div>
                  {openThreads.length === 0 ? (
                    <p className="text-xs text-[#78716C] italic">No open doubts right now.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {openThreads.slice(0, 3).map((th) => (
                        <button
                          key={th.id}
                          type="button"
                          onClick={() => onNavigateSection('forum')}
                          className="w-full text-left rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#E7E1D6] px-3 py-2 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#1C1917] truncate">{th.title}</p>
                            <p className="eyantra-mono text-[9.5px] text-[#78716C] truncate">
                              #{th.channel} · {th.authorName} · {th.replyCount} replies
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
