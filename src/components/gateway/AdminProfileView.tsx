'use client';

import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Link2,
  RotateCcw,
  Save,
  ShieldCheck,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { compressAvatarFile, getTimeGreeting } from '@/lib/avatarUtils';
import { BIT_MESRA_BRANCHES, SUGGESTED_CLUB_CATEGORIES, type AdminProfile } from '@/lib/clubTypes';

interface AdminProfileViewProps {
  profile: AdminProfile;
  mongoConfigured: boolean;
  onProfileUpdated: (next: AdminProfile) => void;
}

export function AdminProfileView({
  profile,
  mongoConfigured,
  onProfileUpdated,
}: AdminProfileViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(profile.name);
  const [designation, setDesignation] = useState(profile.designation);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl);
  const [showAvatarUrlInput, setShowAvatarUrlInput] = useState(false);
  const [customAvatarLink, setCustomAvatarLink] = useState('');
  const [branch, setBranch] = useState(profile.branch);
  const [clubTrack, setClubTrack] = useState<string>(profile.clubTrack);
  const [githubUrl, setGithubUrl] = useState(profile.githubUrl);
  const [linkedinUrl, setLinkedinUrl] = useState(profile.linkedinUrl);
  const [phone, setPhone] = useState(profile.phone);
  const [bio, setBio] = useState(profile.bio);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const greeting = getTimeGreeting();
  const isSuper = profile.role === 'superadmin';

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMsg(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarUrl(compressed);
      setMsg({
        kind: 'success',
        text: 'Photo ready — click Save Profile to store your admin avatar.',
      });
    } catch (err) {
      setMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Could not process image.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          designation,
          avatarUrl,
          branch,
          clubTrack,
          githubUrl,
          linkedinUrl,
          phone,
          bio,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: AdminProfile;
        error?: string;
      };
      if (!res.ok || !data.profile) {
        setMsg({ kind: 'error', text: data.error || 'Could not save admin profile.' });
        return;
      }
      onProfileUpdated(data.profile);
      setAvatarUrl(data.profile.avatarUrl);
      setMsg({ kind: 'success', text: 'Admin profile saved to MongoDB Atlas.' });
    } catch {
      setMsg({ kind: 'error', text: 'Network error while saving admin profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Greeting & Avatar Hero */}
      <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-6 shadow-sm">
        <CornerBrackets color={isSuper ? '#F26419' : '#0D9488'} />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={name || profile.username}
                  className="w-16 h-16 rounded-2xl object-cover border-2 border-[#0D9488]"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-[#FAF7F2] border border-[#DED7CB] flex items-center justify-center text-xl font-black text-[#F26419]">
                  {(name || profile.username).slice(0, 1).toUpperCase()}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Change admin profile photo"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-[#221D19] hover:bg-[#F26419] text-white border border-white flex items-center justify-center shadow cursor-pointer transition"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded eyantra-mono text-[10px] font-bold uppercase ${
                    isSuper
                      ? 'bg-[#FFF3EB] text-[#F26419] border border-[#F26419]/30'
                      : 'bg-[#F0FDFA] text-[#0D9488] border border-[#99F6E4]'
                  }`}
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>{isSuper ? 'SUPER ADMIN' : 'CO-ADMIN'}</span>
                </span>
                {profile.email && (
                  <span className="eyantra-mono text-[10px] text-[#78716C] truncate">
                    {profile.email}
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#1C1917] mt-1 truncate">
                {greeting}, <span className="text-[#F26419]">{name || profile.username}</span>
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5 truncate">
                {designation || (isSuper ? 'Club Coordinator' : 'Mentor & Co-Admin')} · Shown on Doubt Forum replies
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => void handleAvatarFile(e)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#F26419]" />
              <span>Upload Photo</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAvatarUrlInput((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>Image URL</span>
            </button>
            {profile.googleAvatarUrl && avatarUrl !== profile.googleAvatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarUrl(profile.googleAvatarUrl)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#57534E] cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Google Photo</span>
              </button>
            )}
          </div>
        </div>

        {showAvatarUrlInput && (
          <div className="mt-4 pt-3 border-t border-[#EFEAE1] flex items-center gap-2">
            <input
              type="url"
              value={customAvatarLink}
              onChange={(e) => setCustomAvatarLink(e.target.value)}
              placeholder="https://example.com/avatar.png"
              className="flex-1 min-h-[36px] px-3 rounded-lg bg-[#FAF7F2] border border-[#DED7CB] text-xs"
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
              className="px-3.5 py-2 rounded-lg bg-[#F26419] text-white text-xs font-bold cursor-pointer"
            >
              Apply
            </button>
          </div>
        )}
      </section>

      {/* Profile Editor Form */}
      <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-2xl p-6 shadow-sm space-y-4">
        <CornerBrackets color="#0D9488" />
        <div className="border-b border-[#EFEAE1] pb-3">
          <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#0D9488]">
            ADMIN &amp; MENTOR PROFILE
          </span>
          <h3 className="text-base sm:text-lg font-extrabold text-[#1C1917]">
            Customize Your Club Coordinator Details
          </h3>
        </div>

        {msg && (
          <div
            role="status"
            className={`rounded-xl p-3 text-xs flex items-center gap-2 ${
              msg.kind === 'success'
                ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
            }`}
          >
            {msg.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
            )}
            <span>{msg.text}</span>
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="adm-name" className="text-xs font-bold">
                Display Name *
              </label>
              <input
                id="adm-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-desig" className="text-xs font-bold">
                Club Role / Designation
              </label>
              <input
                id="adm-desig"
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                placeholder="e.g. Control Systems Lead / Coordinator"
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-branch" className="text-xs font-bold">
                Branch
              </label>
              <select
                id="adm-branch"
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
              <label htmlFor="adm-track" className="text-xs font-bold">
                Primary Domain / Mentorship Area
              </label>
              <input
                id="adm-track"
                type="text"
                list="admin-profile-categories"
                value={clubTrack}
                onChange={(e) => setClubTrack(e.target.value)}
                placeholder="e.g. General, Control Systems, Mechanical..."
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-github" className="text-xs font-bold">
                GitHub URL
              </label>
              <input
                id="adm-github"
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/..."
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-linkedin" className="text-xs font-bold">
                LinkedIn URL
              </label>
              <input
                id="adm-linkedin"
                type="url"
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                placeholder="https://linkedin.com/in/..."
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-phone" className="text-xs font-bold">
                Phone / Contact
              </label>
              <input
                id="adm-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 ..."
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs eyantra-mono"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="adm-bio" className="text-xs font-bold">
                Mentor Note / Areas of Expertise
              </label>
              <input
                id="adm-bio"
                type="text"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="PID tuning, ROS 2, PCB power rails..."
                className="min-h-[40px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !mongoConfigured}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Admin Profile'}</span>
            </button>
          </div>
        </form>
      </section>

      <datalist id="admin-profile-categories">
        {SUGGESTED_CLUB_CATEGORIES.map((c) => (
          <option key={c.key} value={c.key}>
            {c.label}
          </option>
        ))}
      </datalist>
    </div>
  );
}
