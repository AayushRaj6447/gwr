'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  GraduationCap,
  Link2,
  LogIn,
  LogOut,
  RotateCcw,
  Save,
  UserPlus,
  Users,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import {
  BIT_MESRA_BRANCHES,
  type ClubSettings,
  type ClubTeam,
  type StudentProfile,
} from '@/lib/clubTypes';
import { NOTES_MODULES, type NotesModuleKey } from '@/lib/notesTypes';

interface StudentProfileViewProps {
  student: StudentProfile | null;
  team: ClubTeam | null;
  settings: ClubSettings | null;
  oauthConfigured: boolean;
  mongoConfigured: boolean;
  authErrorText?: string;
  onStudentUpdated: (next: StudentProfile | null) => void;
  onTeamUpdated: (next: ClubTeam | null) => void;
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

async function compressAvatarFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read image file.'));
      el.src = objectUrl;
    });

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas not supported.');

    const minDim = Math.min(img.width, img.height);
    const sx = (img.width - minDim) / 2;
    const sy = (img.height - minDim) / 2;
    ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);

    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp') && webp.length <= 90_000) {
      return webp;
    }
    const jpeg = canvas.toDataURL('image/jpeg', 0.8);
    if (jpeg.length <= 90_000) {
      return jpeg;
    }
    return canvas.toDataURL('image/jpeg', 0.6);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function StudentProfileView({
  student,
  team,
  settings,
  oauthConfigured,
  mongoConfigured,
  authErrorText,
  onStudentUpdated,
  onTeamUpdated,
}: StudentProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(student?.name ?? '');
  const [avatarUrl, setAvatarUrl] = useState(student?.avatarUrl ?? '');
  const [customAvatarLink, setCustomAvatarLink] = useState('');
  const [showAvatarUrlInput, setShowAvatarUrlInput] = useState(false);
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

  // Team state
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamTrack, setNewTeamTrack] = useState<NotesModuleKey>(
    student?.clubTrack ?? 'control-systems'
  );
  const [joinCode, setJoinCode] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [teamMsg, setTeamMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  if (!student) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-8 flex items-center justify-center">
        <div className="relative w-full max-w-xl bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-6 sm:p-8 shadow-lg space-y-5">
          <CornerBrackets color="#F26419" />
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#221D19] text-[#F26419] flex items-center justify-center shrink-0">
              <GraduationCap className="w-6 h-6" />
            </div>
            <div>
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                ROBOLUTION // MEMBER PORTAL
              </span>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#1C1917]">
                Sign In with BIT Mesra Google
              </h1>
            </div>
          </div>

          {authErrorText && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3.5 text-xs text-[#991B1B] flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935] mt-0.5" />
              <span>{authErrorText}</span>
            </div>
          )}

          <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-5 text-[#F5F0E8] space-y-2.5">
            <div className="eyantra-mono text-[10px] font-bold uppercase tracking-widest text-[#14B8A6]">
              ROBOLUTION VERIFIED ACCESS
            </div>
            <p className="text-xs sm:text-sm text-[#D6CFC4] leading-relaxed">
              Sign in with your college email (
              <code className="eyantra-mono text-[#F26419] font-bold">
                btechXXXXX.2X@bitmesra.ac.in
              </code>
              ). Your name, roll number, and batch are fetched automatically from your BIT Mesra
              Google Workspace account.
            </p>
            <ul className="text-xs text-[#A89F96] space-y-1 pt-1">
              <li>• Customize your ROBOLUTION profile &amp; avatar</li>
              <li>• Form or join project teams &amp; submit club Tasks</li>
              <li>• Ask and answer doubts in the ROBOLUTION Doubt Forum</li>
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
      </div>
    );
  }

  const maxTeamSize = settings?.maxTeamSize ?? 4;
  const allowTeamUp = settings?.allowStudentTeamCreation ?? false;

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarUrl(compressed);
      setProfileMsg({
        kind: 'success',
        text: 'Photo ready — click Save Profile to store your new avatar.',
      });
    } catch (err) {
      setProfileMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not process image.',
      });
    } finally {
      e.target.value = '';
    }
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
          avatarUrl,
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
      setAvatarUrl(data.student.avatarUrl);
      setProfileMsg({ kind: 'success', text: 'Profile saved to MongoDB Atlas.' });
    } catch {
      setProfileMsg({ kind: 'error', text: 'Network error while saving profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleTeamAction = async (
    payload: { action: 'create'; name: string; track: NotesModuleKey } | { action: 'join'; joinCode: string } | { action: 'leave' }
  ) => {
    setTeamBusy(true);
    setTeamMsg(null);
    try {
      const res = await fetch('/api/student/teams', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; team?: ClubTeam | null; error?: string };
      if (!res.ok || !data.ok) {
        setTeamMsg({ kind: 'error', text: data.error || 'Team update failed.' });
        return;
      }
      onTeamUpdated(data.team ?? null);
      if (payload.action === 'create') {
        setNewTeamName('');
        setTeamMsg({ kind: 'success', text: `Created team "${data.team?.name}". Share code ${data.team?.joinCode}!` });
      } else if (payload.action === 'join') {
        setJoinCode('');
        setTeamMsg({ kind: 'success', text: `Joined team "${data.team?.name}".` });
      } else {
        setTeamMsg({ kind: 'success', text: 'You left the team.' });
      }
    } catch {
      setTeamMsg({ kind: 'error', text: 'Network error while updating team.' });
    } finally {
      setTeamBusy(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    onStudentUpdated(null);
    onTeamUpdated(null);
  };

  const toggleModule = (modKey: NotesModuleKey) => {
    setCompletedModules((prev) =>
      prev.includes(modKey) ? prev.filter((k) => k !== modKey) : [...prev, modKey]
    );
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6 pb-8">
        {/* BOLD GREETING HERO CARD */}
        <section className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-6 sm:p-7 text-[#F5F0E8] shadow-lg overflow-hidden">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="relative shrink-0">
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarUrl}
                    alt={student.name}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 border-[#F26419] object-cover bg-[#181411]"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-[#F26419] text-white text-2xl font-black flex items-center justify-center">
                    {student.name.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Change profile photo"
                  aria-label="Upload profile photo"
                  className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white flex items-center justify-center shadow-md border border-[#221D19] cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="min-w-0 space-y-1">
                <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#14B8A6]">
                  {getTimeGreeting()} · ROBOLUTION BIT MESRA
                </span>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white truncate">
                  {student.name}
                </h1>
                <div className="flex flex-wrap items-center gap-2 text-xs eyantra-mono text-[#D6CFC4]">
                  <span className="px-2 py-0.5 rounded bg-[#181411] border border-[#3A322B] text-[#F26419] font-bold">
                    ROLL {student.roll}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#181411] border border-[#3A322B] text-[#5EEAD4] font-bold">
                    BATCH &apos;{student.batch} ({student.batchYear})
                  </span>
                  <span className="truncate text-[#A89F96]">{student.email}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#181411] hover:bg-[#E53935] text-[#F5F0E8] border border-[#3A322B] eyantra-mono text-xs font-bold transition cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleAvatarFile(e)}
            className="hidden"
          />

          {/* Quick Avatar Edit Controls */}
          <div className="mt-4 pt-4 border-t border-[#3A322B] flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181411] hover:bg-[#2E2722] border border-[#3A322B] eyantra-mono text-[11px] font-semibold cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#F26419]" />
              <span>Upload Photo</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAvatarUrlInput((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181411] hover:bg-[#2E2722] border border-[#3A322B] eyantra-mono text-[11px] font-semibold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-[#14B8A6]" />
              <span>Use Image URL</span>
            </button>
            {student.googleAvatarUrl && avatarUrl !== student.googleAvatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarUrl(student.googleAvatarUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#181411] hover:bg-[#2E2722] border border-[#3A322B] eyantra-mono text-[11px] font-semibold text-[#A89F96] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Google Photo</span>
              </button>
            )}

            {showAvatarUrlInput && (
              <div className="w-full sm:w-auto flex-1 flex items-center gap-2 mt-1 sm:mt-0">
                <input
                  type="url"
                  value={customAvatarLink}
                  onChange={(e) => setCustomAvatarLink(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                  className="flex-1 min-h-[32px] px-2.5 rounded-lg bg-[#181411] border border-[#3A322B] text-xs text-[#F5F0E8]"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (customAvatarLink.trim()) {
                      setAvatarUrl(customAvatarLink.trim());
                      setShowAvatarUrlInput(false);
                      setCustomAvatarLink('');
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#F26419] text-white text-xs font-bold cursor-pointer"
                >
                  Apply
                </button>
              </div>
            )}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT: PROFILE FORM */}
          <section className="lg:col-span-7 relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <CornerBrackets color="#F26419" />
            <div className="border-b border-[#EFEAE1] pb-3">
              <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#F26419]">
                CLUB DETAILS
              </span>
              <h2 className="text-lg font-extrabold text-[#1C1917]">Edit Your Profile</h2>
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

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="prof-name" className="text-xs font-bold">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="prof-branch" className="text-xs font-bold">
                    Department / Branch
                  </label>
                  <select
                    id="prof-branch"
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
                  <label htmlFor="prof-track" className="text-xs font-bold">
                    Primary ROBOLUTION Track
                  </label>
                  <select
                    id="prof-track"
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
                  <label htmlFor="prof-phone" className="text-xs font-bold">
                    Phone / WhatsApp
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 ..."
                    className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="prof-gh" className="text-xs font-bold">
                    GitHub Profile URL
                  </label>
                  <input
                    id="prof-gh"
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/..."
                    className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="prof-li" className="text-xs font-bold">
                    LinkedIn URL
                  </label>
                  <input
                    id="prof-li"
                    type="url"
                    value={linkedinUrl}
                    onChange={(e) => setLinkedinUrl(e.target.value)}
                    placeholder="https://linkedin.com/in/..."
                    className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="prof-bio" className="text-xs font-bold">
                    Skills &amp; Interests
                  </label>
                  <textarea
                    id="prof-bio"
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="PID control, ROS2, STM32, CAD, OpenCV..."
                    className="p-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-3.5 space-y-2">
                <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                  Completed Lab Modules ({completedModules.length}/4)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {NOTES_MODULES.map((m) => (
                    <label
                      key={m.key}
                      className="flex items-center gap-2 text-xs font-semibold cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={completedModules.includes(m.key)}
                        onChange={() => toggleModule(m.key)}
                        className="accent-[#0D9488]"
                      />
                      <span>{m.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
                </button>
              </div>
            </form>
          </section>

          {/* RIGHT: TEAM UP PANEL */}
          <section className="lg:col-span-5 relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <CornerBrackets color="#0D9488" />
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-3">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
                  CLUB SQUAD · MAX {maxTeamSize} / TEAM
                </span>
                <h2 className="text-lg font-extrabold text-[#1C1917] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0D9488]" />
                  <span>Team Up</span>
                </h2>
              </div>
              {team && (
                <span className="px-2.5 py-1 rounded-full bg-[#F0FDFA] border border-[#99F6E4] eyantra-mono text-[10px] font-bold text-[#0D9488]">
                  {team.members.length} / {maxTeamSize}
                </span>
              )}
            </div>

            {teamMsg && (
              <div
                role="status"
                className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
                  teamMsg.kind === 'success'
                    ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                    : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{teamMsg.text}</span>
              </div>
            )}

            {team ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-4 text-[#F5F0E8] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-extrabold text-base truncate">{team.name}</div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(team.joinCode).catch(() => undefined);
                        setCopiedCode(true);
                        setTimeout(() => setCopiedCode(false), 1500);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#181411] border border-[#3A322B] eyantra-mono text-xs font-bold text-[#14B8A6] cursor-pointer"
                    >
                      <span>{team.joinCode}</span>
                      {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    </button>
                  </div>
                  <div className="eyantra-mono text-[11px] text-[#A89F96]">
                    Track:{' '}
                    {NOTES_MODULES.find((m) => m.key === team.track)?.shortLabel ?? team.track}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="eyantra-mono text-[10px] font-bold uppercase text-[#78716C]">
                    Team Members
                  </div>
                  {team.members.map((m) => (
                    <div
                      key={m.email}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] px-3 py-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {m.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={m.avatarUrl}
                            alt={m.name}
                            className="w-8 h-8 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded-lg bg-[#221D19] text-[#F26419] text-xs font-bold flex items-center justify-center shrink-0">
                            {m.name.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#1C1917] truncate flex items-center gap-1">
                            <span>{m.name}</span>
                            {team.leaderEmail === m.email && (
                              <Crown className="w-3 h-3 text-[#F26419] shrink-0" />
                            )}
                          </div>
                          <div className="eyantra-mono text-[10px] text-[#78716C]">
                            Roll {m.roll} · &apos;{m.batch}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={teamBusy}
                  onClick={() => void handleTeamAction({ action: 'leave' })}
                  className="w-full py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-50"
                >
                  Leave Team
                </button>
              </div>
            ) : allowTeamUp ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-3.5 space-y-2.5">
                  <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                    Join Existing Team
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      placeholder="ROBO-1234"
                      className="flex-1 min-h-[38px] px-3 rounded-xl bg-white border border-[#DED7CB] text-xs eyantra-mono uppercase"
                    />
                    <button
                      type="button"
                      disabled={teamBusy || !joinCode.trim()}
                      onClick={() => void handleTeamAction({ action: 'join', joinCode })}
                      className="px-3.5 min-h-[38px] rounded-xl bg-[#0D9488] hover:bg-[#0F766E] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Join
                    </button>
                  </div>
                </div>

                <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-3.5 space-y-2.5">
                  <div className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]">
                    Or Create a New Team
                  </div>
                  <input
                    type="text"
                    value={newTeamName}
                    onChange={(e) => setNewTeamName(e.target.value)}
                    placeholder="Team Name (e.g. Rover Squad Alpha)"
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#DED7CB] text-xs"
                  />
                  <select
                    value={newTeamTrack}
                    onChange={(e) => setNewTeamTrack(e.target.value as NotesModuleKey)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white border border-[#DED7CB] text-xs"
                  >
                    {NOTES_MODULES.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={teamBusy || !newTeamName.trim()}
                    onClick={() =>
                      void handleTeamAction({
                        action: 'create',
                        name: newTeamName,
                        track: newTeamTrack,
                      })
                    }
                    className="w-full min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#221D19] hover:bg-[#F26419] text-[#F5F0E8] text-xs font-bold transition cursor-pointer disabled:opacity-50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Create Team</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-4 space-y-1.5 text-xs text-[#57534E]">
                <p className="font-bold text-[#1C1917]">Teaming Up is Currently Disabled</p>
                <p className="leading-relaxed">
                  Team creation and joining are currently turned off. Club Admins can enable teaming
                  up anytime from the ROBOLUTION Admin Panel.
                </p>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
