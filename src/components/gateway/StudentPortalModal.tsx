'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  GraduationCap,
  LogIn,
  LogOut,
  Save,
  Send,
  User,
  X,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import {
  BIT_MESRA_BRANCHES,
  type AssignmentSubmission,
  type ClubAssignment,
  type StudentProfile,
} from '@/lib/clubTypes';
import { NOTES_MODULES, type NotesModuleKey } from '@/lib/notesTypes';

interface StudentPortalModalProps {
  open: boolean;
  onClose: () => void;
  student: StudentProfile | null;
  oauthConfigured: boolean;
  mongoConfigured: boolean;
  authErrorCode?: string;
  attemptedEmail?: string;
  onStudentUpdated: (next: StudentProfile | null) => void;
}

type ModalTab = 'profile' | 'assignments';

function formatAuthError(code?: string, attempted?: string): string {
  if (!code) return '';
  if (code === 'invalid_domain') {
    return `Access restricted: ${attempted ? `"${attempted}" is` : 'that email is'} not a valid BIT Mesra student ID. Use btechXXXXX.2X@bitmesra.ac.in (e.g. btech10148.25@bitmesra.ac.in).`;
  }
  if (code === 'not_allowlisted') {
    return `Testing mode active: ${attempted ? `"${attempted}" is not on the test allowlist.` : 'this account is not on the test allowlist.'} Only btech10148.25@bitmesra.ac.in is currently enabled.`;
  }
  if (code === 'oauth_unconfigured') {
    return 'Google Sign-In or MongoDB Atlas is not configured yet in server environment variables.';
  }
  if (code === 'google_denied') {
    return 'Google sign-in was cancelled.';
  }
  if (code === 'unverified_email') {
    return 'Google could not verify your email address.';
  }
  if (code === 'invalid_state') {
    return 'Login session expired or invalid state. Please try signing in again.';
  }
  return 'Could not complete Google sign-in. Please try again.';
}

export function StudentPortalModal({
  open,
  onClose,
  student,
  oauthConfigured,
  mongoConfigured,
  authErrorCode,
  attemptedEmail,
  onStudentUpdated,
}: StudentPortalModalProps) {
  const [tab, setTab] = useState<ModalTab>('profile');

  // Profile form state (initialized from student; modal is keyed by student.id)
  const [name, setName] = useState(student?.name ?? '');
  const [branch, setBranch] = useState(student?.branch ?? '');
  const [clubTrack, setClubTrack] = useState<NotesModuleKey>(
    student?.clubTrack ?? 'control-systems'
  );
  const [githubUrl, setGithubUrl] = useState(student?.githubUrl ?? '');
  const [linkedinUrl, setLinkedinUrl] = useState(student?.linkedinUrl ?? '');
  const [phone, setPhone] = useState(student?.phone ?? '');
  const [bio, setBio] = useState(student?.bio ?? '');
  const [completedModules, setCompletedModules] = useState<NotesModuleKey[]>(
    student?.completedModules ?? []
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Assignments state
  const [assignments, setAssignments] = useState<ClubAssignment[]>([]);
  const [submissions, setSubmissions] = useState<AssignmentSubmission[]>([]);
  const [assignmentsLoaded, setAssignmentsLoaded] = useState(false);
  const [subDrafts, setSubDrafts] = useState<Record<string, { url: string; notes: string }>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [assignmentMsg, setAssignmentMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open || !student || tab !== 'assignments') return;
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
        setAssignments(asgList);
        setSubmissions(subList);
        const drafts: Record<string, { url: string; notes: string }> = {};
        for (const asg of asgList) {
          const existing = subList.find((s) => s.assignmentId === asg.id);
          drafts[asg.id] = {
            url: existing?.submissionUrl ?? '',
            notes: existing?.notes ?? '',
          };
        }
        setSubDrafts(drafts);
      })
      .finally(() => {
        if (active) setAssignmentsLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [open, student, tab]);

  const loadingAssignments = tab === 'assignments' && !assignmentsLoaded;

  if (!open) return null;

  const toggleCompleted = (modKey: NotesModuleKey) => {
    setCompletedModules((prev) =>
      prev.includes(modKey) ? prev.filter((k) => k !== modKey) : [...prev, modKey]
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      const res = await fetch('/api/student/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          branch,
          clubTrack,
          githubUrl,
          linkedinUrl,
          phone,
          bio,
          completedModules,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        student?: StudentProfile;
        error?: string;
      };
      if (!res.ok || !data.student) {
        setProfileMsg({ kind: 'error', text: data.error || 'Could not update profile.' });
        return;
      }
      onStudentUpdated(data.student);
      setProfileMsg({ kind: 'success', text: 'Profile saved to MongoDB Atlas.' });
    } catch {
      setProfileMsg({ kind: 'error', text: 'Network error while saving profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSubmitAssignment = async (assignmentId: string) => {
    const draft = subDrafts[assignmentId] ?? { url: '', notes: '' };
    setSubmittingId(assignmentId);
    setAssignmentMsg(null);
    try {
      const res = await fetch('/api/student/assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignmentId,
          submissionUrl: draft.url,
          notes: draft.notes,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        submission?: AssignmentSubmission;
        error?: string;
      };
      if (!res.ok || !data.submission) {
        setAssignmentMsg({ kind: 'error', text: data.error || 'Failed to submit assignment.' });
        return;
      }
      setSubmissions((prev) => {
        const rest = prev.filter((s) => s.assignmentId !== assignmentId);
        return [data.submission!, ...rest];
      });
      setAssignmentMsg({ kind: 'success', text: 'Submission saved! Mentors can review it now.' });
    } catch {
      setAssignmentMsg({ kind: 'error', text: 'Network error while submitting assignment.' });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    onStudentUpdated(null);
    onClose();
  };

  const errorBannerText = formatAuthError(authErrorCode, attemptedEmail);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="ROBOLUTION Student Portal"
        className="relative w-full max-w-2xl max-h-[88vh] flex flex-col bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl shadow-2xl overflow-hidden text-[#1C1917]"
        onClick={(e) => e.stopPropagation()}
      >
        <CornerBrackets color="#F26419" />

        {/* Header */}
        <div className="px-5 py-4 border-b border-[#EFEAE1] flex items-center justify-between gap-3 shrink-0 bg-[#FAF7F2]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#221D19] text-[#F26419] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[#F26419]">
                ROBOLUTION // BIT MESRA STUDENT PORTAL
              </span>
              <h2 className="text-base sm:text-lg font-extrabold truncate">
                {student ? `${student.name} · Roll ${student.roll}` : 'Student Sign In'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close student portal"
            className="p-1.5 rounded-lg bg-white hover:bg-[#E53935] text-[#1C1917] hover:text-white border border-[#DED7CB] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {!student ? (
            <div className="space-y-4">
              {errorBannerText && (
                <div
                  role="alert"
                  className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-xs text-[#991B1B] flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935] mt-0.5" />
                  <span>{errorBannerText}</span>
                </div>
              )}

              <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-5 text-[#F5F0E8] space-y-3">
                <div className="eyantra-mono text-[10px] font-bold uppercase tracking-widest text-[#14B8A6]">
                  VERIFIED BIT MESRA GOOGLE WORKSPACE LOGIN
                </div>
                <p className="text-xs sm:text-sm text-[#D6CFC4] leading-relaxed">
                  Sign in using your official BIT Mesra Google account matching{' '}
                  <code className="eyantra-mono text-[#F26419] font-bold">
                    btechXXXXX.2X@bitmesra.ac.in
                  </code>{' '}
                  (for example{' '}
                  <code className="eyantra-mono text-[#5EEAD4]">
                    btech10148.25@bitmesra.ac.in
                  </code>
                  ). Your Roll Number and Batch are extracted automatically.
                </p>

                <ul className="text-xs text-[#A89F96] space-y-1 pt-1">
                  <li>
                    • <strong className="text-[#F26419]">Testing Mode:</strong> Currently enabled
                    only for <code className="eyantra-mono text-[#5EEAD4]">btech10148.25@bitmesra.ac.in</code>
                  </li>
                  <li>• Store your ROBOLUTION club profile (Branch, Track, GitHub)</li>
                  <li>• View &amp; submit module assignments and track mentor grades</li>
                </ul>
              </div>

              {(!oauthConfigured || !mongoConfigured) && (
                <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3 text-xs text-[#9A3412]">
                  Server setup pending: configure{' '}
                  <code className="eyantra-mono font-bold">MONGODB_URI</code>,{' '}
                  <code className="eyantra-mono font-bold">GOOGLE_CLIENT_ID</code>,{' '}
                  <code className="eyantra-mono font-bold">GOOGLE_CLIENT_SECRET</code>, and{' '}
                  <code className="eyantra-mono font-bold">AUTH_SECRET</code>.
                </div>
              )}

              <a
                href="/api/auth/google"
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-sm font-bold shadow-md transition active:scale-[0.99]"
              >
                <LogIn className="w-4 h-4" />
                <span>Continue with BIT Mesra Google Account</span>
              </a>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Sub-tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFEAE1] pb-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('profile')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold cursor-pointer ${
                      tab === 'profile'
                        ? 'bg-[#221D19] text-[#F5F0E8]'
                        : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                    }`}
                  >
                    <User className="w-3.5 h-3.5 text-[#F26419]" />
                    <span>My Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('assignments')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold cursor-pointer ${
                      tab === 'assignments'
                        ? 'bg-[#221D19] text-[#F5F0E8]'
                        : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB]'
                    }`}
                  >
                    <ClipboardList className="w-3.5 h-3.5 text-[#0D9488]" />
                    <span>Club Assignments</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#E53935] text-[#57534E] hover:text-white border border-[#DED7CB] eyantra-mono text-[11px] font-bold transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>

              {tab === 'profile' && (
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  {/* Verified Identity Banner */}
                  <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-4 text-[#F5F0E8] flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {student.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={student.avatarUrl}
                          alt={student.name}
                          className="w-11 h-11 rounded-full border-2 border-[#F26419] object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#F26419] text-white font-black flex items-center justify-center shrink-0">
                          {student.name.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="eyantra-mono text-[10px] font-bold text-[#14B8A6] uppercase">
                          VERIFIED · ROLL {student.roll} · BATCH &apos;{student.batch} (
                          {student.batchYear})
                        </div>
                        <div className="eyantra-mono text-xs text-[#D6CFC4] truncate">
                          {student.email}
                        </div>
                      </div>
                    </div>
                  </div>

                  {profileMsg && (
                    <div
                      role="status"
                      className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                        profileMsg.kind === 'success'
                          ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                          : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{profileMsg.text}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-name" className="text-xs font-bold">
                        Full Name
                      </label>
                      <input
                        id="st-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-branch" className="text-xs font-bold">
                        Department / Branch
                      </label>
                      <select
                        id="st-branch"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      >
                        <option value="">Select Branch</option>
                        {BIT_MESRA_BRANCHES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-track" className="text-xs font-bold">
                        Primary ROBOLUTION Track
                      </label>
                      <select
                        id="st-track"
                        value={clubTrack}
                        onChange={(e) => setClubTrack(e.target.value as NotesModuleKey)}
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      >
                        {NOTES_MODULES.map((m) => (
                          <option key={m.key} value={m.key}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-phone" className="text-xs font-bold">
                        Contact Number (Optional)
                      </label>
                      <input
                        id="st-phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 ..."
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-gh" className="text-xs font-bold">
                        GitHub Profile URL
                      </label>
                      <input
                        id="st-gh"
                        type="url"
                        value={githubUrl}
                        onChange={(e) => setGithubUrl(e.target.value)}
                        placeholder="https://github.com/username"
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                    </div>

                    <div className="flex flex-col gap-1">
                      <label htmlFor="st-li" className="text-xs font-bold">
                        LinkedIn URL (Optional)
                      </label>
                      <input
                        id="st-li"
                        type="url"
                        value={linkedinUrl}
                        onChange={(e) => setLinkedinUrl(e.target.value)}
                        placeholder="https://linkedin.com/in/username"
                        className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                    </div>

                    <div className="sm:col-span-2 flex flex-col gap-1">
                      <label htmlFor="st-bio" className="text-xs font-bold">
                        Skills / Robotics Interests
                      </label>
                      <textarea
                        id="st-bio"
                        rows={2}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="ROS2, STM32, PID tuning, OpenCV, PCB design..."
                        className="p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                      />
                    </div>
                  </div>

                  {/* Completed Modules Checklist */}
                  <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-3.5 space-y-2">
                    <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                      Completed Lab Modules ({completedModules.length}/4)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {NOTES_MODULES.map((m) => {
                        const checked = completedModules.includes(m.key);
                        return (
                          <label
                            key={m.key}
                            className="flex items-center gap-2 text-xs font-semibold cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCompleted(m.key)}
                              className="accent-[#0D9488]"
                            />
                            <span>{m.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingProfile}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
                    </button>
                  </div>
                </form>
              )}

              {tab === 'assignments' && (
                <div className="space-y-3.5">
                  {assignmentMsg && (
                    <div
                      role="status"
                      className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                        assignmentMsg.kind === 'success'
                          ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                          : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{assignmentMsg.text}</span>
                    </div>
                  )}

                  {loadingAssignments ? (
                    <div className="text-xs eyantra-mono text-[#78716C] py-6 text-center">
                      Loading club assignments...
                    </div>
                  ) : assignments.length === 0 ? (
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-6 text-center text-xs text-[#78716C]">
                      No assignments published yet. Check back after your next ROBOLUTION session!
                    </div>
                  ) : (
                    assignments.map((asg) => {
                      const sub = submissions.find((s) => s.assignmentId === asg.id);
                      const draft = subDrafts[asg.id] ?? { url: '', notes: '' };
                      const modLabel =
                        NOTES_MODULES.find((m) => m.key === asg.moduleKey)?.shortLabel ??
                        asg.moduleKey;

                      return (
                        <article
                          key={asg.id}
                          className="rounded-xl border border-[#E7E1D6] bg-[#FAF7F2] p-4 space-y-3"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                                  {modLabel}
                                </span>
                                <span className="eyantra-mono text-[10px] font-bold text-[#0D9488]">
                                  {asg.maxMarks} PTS
                                </span>
                                {asg.dueDate && (
                                  <span className="eyantra-mono text-[10px] text-[#78716C]">
                                    Due: {asg.dueDate}
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-extrabold text-[#1C1917] mt-1">
                                {asg.title}
                              </h3>
                              {asg.description && (
                                <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
                                  {asg.description}
                                </p>
                              )}
                            </div>

                            {sub && (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full eyantra-mono text-[10px] font-bold ${
                                  sub.status === 'reviewed'
                                    ? 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                                    : sub.status === 'needs_revision'
                                      ? 'bg-[#FEF2F2] text-[#E53935] border border-[#FECACA]'
                                      : 'bg-[#FFF7ED] text-[#F26419] border border-[#FED7AA]'
                                }`}
                              >
                                <Award className="w-3 h-3" />
                                {sub.status === 'reviewed' && sub.score !== null
                                  ? `Graded: ${sub.score}/${asg.maxMarks}`
                                  : sub.status === 'needs_revision'
                                    ? 'Needs Revision'
                                    : 'Submitted'}
                              </span>
                            )}
                          </div>

                          {asg.resourceUrl && (
                            <a
                              href={asg.resourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 eyantra-mono text-[11px] font-bold text-[#0D9488] hover:underline"
                            >
                              <span>Reference / Starter Material</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}

                          {sub?.feedback && (
                            <div className="rounded-lg bg-white border border-[#99F6E4] px-3 py-2 text-xs text-[#115E59]">
                              <strong className="eyantra-mono text-[10px] uppercase">
                                Mentor Feedback:
                              </strong>{' '}
                              {sub.feedback}
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1">
                            <input
                              type="url"
                              placeholder="Submission URL (GitHub repo, Google Drive PDF, video link)..."
                              value={draft.url}
                              onChange={(e) =>
                                setSubDrafts((prev) => ({
                                  ...prev,
                                  [asg.id]: { ...draft, url: e.target.value },
                                }))
                              }
                              className="sm:col-span-6 min-h-[36px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Optional notes..."
                              value={draft.notes}
                              onChange={(e) =>
                                setSubDrafts((prev) => ({
                                  ...prev,
                                  [asg.id]: { ...draft, notes: e.target.value },
                                }))
                              }
                              className="sm:col-span-4 min-h-[36px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                            />
                            <button
                              type="button"
                              disabled={submittingId === asg.id}
                              onClick={() => void handleSubmitAssignment(asg.id)}
                              className="sm:col-span-2 min-h-[36px] inline-flex items-center justify-center gap-1 px-3 rounded-lg bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Send className="w-3 h-3" />
                              <span>{sub ? 'Update' : 'Submit'}</span>
                            </button>
                          </div>
                        </article>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
