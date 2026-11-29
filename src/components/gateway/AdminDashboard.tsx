'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FolderGit2,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { clearClientNotesCache } from './HandwrittenNotesSection';
import {
  formatBytes,
  formatFileNameAsTitle,
  inferDeckFormat,
  NOTES_MODULES,
  type DeckFormat,
  type NoteDeckMetadata,
  type NotesMetadataFile,
  type NotesModuleKey,
  type NotesRepoInfo,
  type ResolvedNoteDeck,
} from '@/lib/notesTypes';

interface AdminDashboardProps {
  username: string;
  expiresAtIso: string;
  upstashEnabled: boolean;
  initialDecks: ResolvedNoteDeck[];
  initialMetadata: NotesMetadataFile;
  repoInfo: NotesRepoInfo;
  initialDiscoverySource: 'github' | 'local' | 'manifest';
  initialGithubError?: string;
}

interface DraftDeckFields {
  title: string;
  subtitle: string;
  format: DeckFormat;
  slidesCount: string;
  order: string;
  previewImageUrl: string;
  hidden: boolean;
}

function toDraftMap(
  decks: ResolvedNoteDeck[],
  metadata: NotesMetadataFile
): Record<string, DraftDeckFields> {
  const map: Record<string, DraftDeckFields> = {};
  for (const deck of decks) {
    const meta = metadata.items[deck.id];
    map[deck.id] = {
      title: meta?.title ?? deck.title,
      subtitle: meta?.subtitle ?? '',
      format: meta?.format ?? deck.format,
      slidesCount:
        typeof (meta?.slidesCount ?? deck.slidesCount) === 'number'
          ? String(meta?.slidesCount ?? deck.slidesCount)
          : '',
      order: String(meta?.order ?? deck.order ?? 0),
      previewImageUrl: meta?.previewImageUrl ?? '',
      hidden: meta?.hidden ?? deck.hidden ?? false,
    };
  }
  return map;
}

function serializeDraftsToItems(
  decks: ResolvedNoteDeck[],
  drafts: Record<string, DraftDeckFields>,
  existingMetadata: NotesMetadataFile
): Record<string, NoteDeckMetadata> {
  const items: Record<string, NoteDeckMetadata> = { ...existingMetadata.items };

  for (const deck of decks) {
    const draft = drafts[deck.id];
    if (!draft) continue;

    const entry: NoteDeckMetadata = {};
    const titleTrimmed = draft.title.trim();
    if (titleTrimmed) entry.title = titleTrimmed;

    const subtitleTrimmed = draft.subtitle.trim();
    if (subtitleTrimmed) entry.subtitle = subtitleTrimmed;

    entry.format = draft.format;

    const slidesNum = Number(draft.slidesCount.trim());
    if (draft.slidesCount.trim() && Number.isFinite(slidesNum) && slidesNum > 0) {
      entry.slidesCount = Math.floor(slidesNum);
    }

    const orderNum = Number(draft.order.trim());
    if (draft.order.trim() !== '' && Number.isFinite(orderNum)) {
      entry.order = Math.floor(orderNum);
    } else {
      entry.order = 0;
    }

    const previewTrimmed = draft.previewImageUrl.trim();
    if (previewTrimmed) entry.previewImageUrl = previewTrimmed;

    entry.hidden = draft.hidden;
    items[deck.id] = entry;
  }

  return items;
}

export function AdminDashboard({
  username,
  expiresAtIso,
  upstashEnabled,
  initialDecks,
  initialMetadata,
  repoInfo,
  initialDiscoverySource,
  initialGithubError,
}: AdminDashboardProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const [decks, setDecks] = useState<ResolvedNoteDeck[]>(initialDecks);
  const [metadata, setMetadata] = useState<NotesMetadataFile>(initialMetadata);
  const [drafts, setDrafts] = useState<Record<string, DraftDeckFields>>(() =>
    toDraftMap(initialDecks, initialMetadata)
  );
  const [baselineJson, setBaselineJson] = useState<string>(() =>
    JSON.stringify(toDraftMap(initialDecks, initialMetadata))
  );

  const [discoverySource, setDiscoverySource] = useState(initialDiscoverySource);
  const [githubError, setGithubError] = useState<string | undefined>(initialGithubError);

  const [selectedModule, setSelectedModule] = useState<'all' | NotesModuleKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const hasUnsavedChanges = useMemo(
    () => JSON.stringify(drafts) !== baselineJson,
    [drafts, baselineJson]
  );

  const filteredDecks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return decks.filter((deck) => {
      if (selectedModule !== 'all' && deck.moduleKey !== selectedModule) return false;
      if (!q) return true;
      const draftTitle = drafts[deck.id]?.title ?? deck.title;
      return (
        deck.fileName.toLowerCase().includes(q) ||
        draftTitle.toLowerCase().includes(q) ||
        (drafts[deck.id]?.subtitle ?? '').toLowerCase().includes(q)
      );
    });
  }, [decks, selectedModule, searchQuery, drafts]);

  const updateDraft = <K extends keyof DraftDeckFields>(
    id: string,
    field: K,
    value: DraftDeckFields[K]
  ) => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      return {
        ...prev,
        [id]: { ...current, [field]: value },
      };
    });
  };

  const resetDeckToFilenameDefault = (deck: ResolvedNoteDeck) => {
    setDrafts((prev) => ({
      ...prev,
      [deck.id]: {
        title: formatFileNameAsTitle(deck.fileName),
        subtitle: '',
        format: inferDeckFormat(deck.fileName),
        slidesCount: '',
        order: '0',
        previewImageUrl: '',
        hidden: false,
      },
    }));
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    setStatusMessage(null);
    try {
      const res = await fetch('/api/admin/notes', { cache: 'no-store' });
      const data = (await res.json()) as {
        decks?: ResolvedNoteDeck[];
        metadata?: NotesMetadataFile;
        discoverySource?: 'github' | 'local' | 'manifest';
        githubError?: string;
        error?: string;
      };
      if (!res.ok || !data.decks || !data.metadata) {
        setStatusMessage({
          kind: 'error',
          text: data.error || 'Could not refresh files from GitHub.',
        });
        return;
      }

      const nextDrafts = toDraftMap(data.decks, data.metadata);
      setDecks(data.decks);
      setMetadata(data.metadata);
      setDrafts(nextDrafts);
      setBaselineJson(JSON.stringify(nextDrafts));
      if (data.discoverySource) setDiscoverySource(data.discoverySource);
      setGithubError(data.githubError);
      setStatusMessage({
        kind: 'success',
        text: `Synced ${data.decks.length} file(s) from ${data.discoverySource ?? 'repo'}.`,
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Network error while refreshing files.' });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    setStatusMessage(null);
    try {
      const items = serializeDraftsToItems(decks, drafts, metadata);
      const res = await fetch('/api/admin/notes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        savedTo?: 'github' | 'local';
        commitSha?: string;
        decks?: ResolvedNoteDeck[];
        metadata?: NotesMetadataFile;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        setStatusMessage({
          kind: 'error',
          text: data.error || 'Failed to save metadata changes.',
        });
        return;
      }

      const nextDecks = data.decks ?? decks;
      const nextMeta = data.metadata ?? { version: 1 as const, items };
      clearClientNotesCache();
      const nextDrafts = toDraftMap(nextDecks, nextMeta);
      setDecks(nextDecks);
      setMetadata(nextMeta);
      setDrafts(nextDrafts);
      setBaselineJson(JSON.stringify(nextDrafts));

      setStatusMessage({
        kind: 'success',
        text:
          data.savedTo === 'github'
            ? `Saved to GitHub (${data.commitSha?.slice(0, 7) ?? 'committed'}). Website titles updated.`
            : 'Saved locally to public/notes/metadata.json.',
      });
    } catch {
      setStatusMessage({ kind: 'error', text: 'Network error while saving metadata.' });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    await fetch('/api/admin/logout', { method: 'POST' });
    router.refresh();
  };

  return (
    <div className="eyantra-bg min-h-screen w-full flex flex-col text-[#1C1917]">
      <header className="h-[54px] shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#1C1917] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#F26419]" />
            <span>Lab Home</span>
          </Link>
          <span className="eyantra-mono text-xs font-bold text-[#1C1917] hidden sm:inline">
            ADMIN CONSOLE · <span className="text-[#0D9488]">{username}</span>
          </span>
        </div>

        <button
          type="button"
          disabled={signingOut}
          onClick={() => void handleLogout()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#221D19] hover:bg-[#E53935] text-[#F5F0E8] eyantra-mono text-xs font-bold transition cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{signingOut ? 'Signing Out...' : 'Sign Out'}</span>
        </button>
      </header>

      <main className="flex-1 p-4 sm:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Authenticated Hero */}
          <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-6 shadow-sm">
            <CornerBrackets color="#0D9488" />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#0D9488]">
                  AUTHENTICATED SESSION ACTIVE
                </span>
                <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
                  Gateway to Robotics 2 — Notes &amp; PPT Manager
                </h1>
                <p className="text-xs sm:text-sm text-[#57534E] mt-1">
                  Session expires at{' '}
                  <span className="eyantra-mono font-semibold">{expiresAtIso}</span>.
                </p>
              </div>
              <div className="rounded-xl bg-[#221D19] border border-[#3A322B] px-4 py-3 text-[#F5F0E8] space-y-1 text-xs eyantra-mono">
                <div className="flex items-center gap-2 text-[#14B8A6]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>HttpOnly HMAC Cookie Verified</span>
                </div>
                <div className="text-[11px] text-[#A89F96]">
                  Rate Limiter: {upstashEnabled ? 'Upstash Redis (Global)' : 'Per-Instance Memory'}
                </div>
                <div className="text-[11px] text-[#A89F96]">
                  GitHub Sync:{' '}
                  <span className={repoInfo.tokenConfigured ? 'text-[#14B8A6]' : 'text-[#F26419]'}>
                    {repoInfo.tokenConfigured
                      ? `Connected (${repoInfo.owner}/${repoInfo.repo})`
                      : 'Token Not Set (Read/Local Only)'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Module Deck Status (Click to filter) */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {NOTES_MODULES.map((mod) => {
              const modDecks = decks.filter((d) => d.moduleKey === mod.key);
              const visibleCount = modDecks.filter((d) => !(drafts[d.id]?.hidden ?? d.hidden)).length;
              const isSelected = selectedModule === mod.key;
              return (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setSelectedModule(isSelected ? 'all' : mod.key)}
                  className={`relative text-left bg-white border rounded-xl p-4 shadow-sm transition cursor-pointer ${
                    isSelected
                      ? 'border-[#F26419] ring-2 ring-[#F26419]/20'
                      : 'border-[#E7E1D6] hover:border-[#F26419]'
                  }`}
                >
                  <CornerBrackets color={isSelected ? '#0D9488' : '#F26419'} />
                  <div className="eyantra-mono text-[10px] font-bold text-[#78716C]">{mod.label}</div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-2xl font-black text-[#1C1917]">{visibleCount}</span>
                    <span className="eyantra-mono text-[10px] text-[#F26419] font-bold">
                      {modDecks.length} IN GITHUB
                    </span>
                  </div>
                </button>
              );
            })}
          </section>

          {/* GitHub Upload Folders Guide */}
          <section className="relative bg-white border border-[#E7E1D6] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <CornerBrackets color="#0D9488" />
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-3">
              <div className="flex items-start gap-2.5">
                <FolderGit2 className="w-5 h-5 text-[#0D9488] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base sm:text-lg font-extrabold">
                    Step 1 — Upload PDF / PPT Files Directly on GitHub
                  </h2>
                  <p className="text-xs text-[#57534E]">
                    Drop files up to 100 MB directly into the matching folder on{' '}
                    <code className="eyantra-mono font-semibold">
                      {repoInfo.owner}/{repoInfo.repo} ({repoInfo.branch})
                    </code>
                    . No Vercel 4.5 MB limit.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={refreshing}
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-xs font-bold transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                <span>{refreshing ? 'Syncing...' : 'Refresh from GitHub'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {NOTES_MODULES.map((mod) => (
                <a
                  key={mod.key}
                  href={repoInfo.folders[mod.key]}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#E7E1D6] transition group"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1917]">{mod.label}</div>
                    <div className="eyantra-mono text-[11px] text-[#78716C] truncate">
                      {mod.folderPath}/
                    </div>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 eyantra-mono text-[10px] font-bold text-[#F26419] group-hover:underline">
                    <span>Open Folder</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </a>
              ))}
            </div>

            {!repoInfo.tokenConfigured && (
              <div className="rounded-xl bg-[#FFF7ED] border border-[#FED7AA] p-3.5 flex items-start gap-2.5 text-xs text-[#9A3412]">
                <AlertTriangle className="w-4 h-4 text-[#F26419] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold">GITHUB_TOKEN is not set.</span> On Vercel, add{' '}
                  <code className="eyantra-mono font-semibold">GITHUB_TOKEN</code> (Fine-Grained PAT
                  with <span className="font-semibold">Contents: Read &amp; Write</span> on{' '}
                  <code className="eyantra-mono">{repoInfo.owner}/{repoInfo.repo}</code>) so{' '}
                  <code className="eyantra-mono">/admin</code> can fetch private repo files and save
                  renamed titles straight to GitHub.
                </div>
              </div>
            )}

            {githubError && (
              <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] p-3 text-xs text-[#991B1B] eyantra-mono">
                GitHub warning ({discoverySource} fallback active): {githubError}
              </div>
            )}
          </section>

          {/* Step 2: Rename & Configure Detected Files */}
          <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
            <CornerBrackets color="#F26419" />
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-[#EFEAE1] pb-4">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold">
                  Step 2 — Rename Display Titles &amp; Website Details
                </h2>
                <p className="text-xs text-[#57534E]">
                  Edit how each GitHub file appears on the site. Saving commits only{' '}
                  <code className="eyantra-mono">public/notes/metadata.json</code>.
                </p>
              </div>

              <button
                type="button"
                disabled={saving || decks.length === 0 || !hasUnsavedChanges}
                onClick={() => void handleSaveAll()}
                className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] disabled:bg-[#D6CFC4] text-white text-xs sm:text-sm font-bold shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                <span>
                  {saving
                    ? 'Saving...'
                    : hasUnsavedChanges
                      ? 'Save Changes to GitHub'
                      : 'All Changes Saved'}
                </span>
              </button>
            </div>

            {statusMessage && (
              <div
                role="status"
                className={`rounded-xl p-3.5 text-xs flex items-center gap-2 ${
                  statusMessage.kind === 'success'
                    ? 'bg-[#F0FDFA] border border-[#99F6E4] text-[#115E59]'
                    : 'bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B]'
                }`}
              >
                {statusMessage.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#0D9488]" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-[#E53935]" />
                )}
                <span>{statusMessage.text}</span>
              </div>
            )}

            {/* Section Filter & Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedModule('all')}
                  className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold transition cursor-pointer ${
                    selectedModule === 'all'
                      ? 'bg-[#221D19] text-[#F5F0E8]'
                      : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
                  }`}
                >
                  All ({decks.length})
                </button>
                {NOTES_MODULES.map((mod) => {
                  const count = decks.filter((d) => d.moduleKey === mod.key).length;
                  return (
                    <button
                      key={mod.key}
                      type="button"
                      onClick={() => setSelectedModule(mod.key)}
                      className={`px-2.5 py-1 rounded-lg eyantra-mono text-[11px] font-bold transition cursor-pointer ${
                        selectedModule === mod.key
                          ? 'bg-[#F26419] text-white'
                          : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
                      }`}
                    >
                      {mod.shortLabel} ({count})
                    </button>
                  );
                })}
              </div>

              <div className="relative sm:w-64">
                <Search className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by filename or title..."
                  className="w-full min-h-[36px] pl-8 pr-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-xs"
                />
              </div>
            </div>

            {/* File Cards */}
            {filteredDecks.length === 0 ? (
              <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-6 text-[#F5F0E8] space-y-2">
                <div className="text-sm font-bold">No uploaded files found in this view</div>
                <p className="text-xs text-[#A89F96] leading-relaxed">
                  Upload a <code className="eyantra-mono text-[#5EEAD4]">.pdf</code>,{' '}
                  <code className="eyantra-mono text-[#5EEAD4]">.ppt</code>, or{' '}
                  <code className="eyantra-mono text-[#5EEAD4]">.pptx</code> file into one of the{' '}
                  <code className="eyantra-mono">public/notes/&lt;section&gt;/</code> folders on
                  GitHub, then click <span className="font-semibold">Refresh from GitHub</span>.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredDecks.map((deck) => {
                  const draft = drafts[deck.id];
                  if (!draft) return null;
                  const modInfo = NOTES_MODULES.find((m) => m.key === deck.moduleKey);
                  const sizeLabel = formatBytes(deck.sizeBytes);

                  return (
                    <article
                      key={deck.id}
                      className={`rounded-xl border p-4 space-y-3 transition ${
                        draft.hidden
                          ? 'bg-[#F5F2EC] border-[#DED7CB] opacity-75'
                          : 'bg-[#FAF7F2] border-[#E7E1D6]'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#E7E1D6] pb-2.5">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#221D19] text-[#F5F0E8]">
                            {modInfo?.label ?? deck.moduleKey}
                          </span>
                          <code className="eyantra-mono text-xs font-bold text-[#1C1917] truncate">
                            {deck.fileName}
                          </code>
                          {sizeLabel && (
                            <span className="eyantra-mono text-[10px] text-[#78716C]">
                              {sizeLabel}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <a
                            href={deck.fileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] eyantra-mono text-[10px] font-bold transition"
                          >
                            <span>Test File URL</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() => updateDraft(deck.id, 'hidden', !draft.hidden)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border eyantra-mono text-[10px] font-bold transition cursor-pointer ${
                              draft.hidden
                                ? 'bg-white text-[#78716C] border-[#DED7CB]'
                                : 'bg-[#F0FDFA] text-[#0D9488] border-[#99F6E4]'
                            }`}
                          >
                            {draft.hidden ? (
                              <>
                                <EyeOff className="w-3 h-3" />
                                <span>Hidden</span>
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" />
                                <span>Visible</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => resetDeckToFilenameDefault(deck)}
                            title="Reset fields to filename defaults"
                            className="p-1.5 rounded-lg bg-white hover:bg-[#FEE2E2] text-[#57534E] hover:text-[#E53935] border border-[#DED7CB] transition cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="sm:col-span-2 flex flex-col gap-1">
                          <label
                            htmlFor={`title-${deck.id}`}
                            className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                          >
                            Website Display Title
                          </label>
                          <input
                            id={`title-${deck.id}`}
                            type="text"
                            value={draft.title}
                            onChange={(e) => updateDraft(deck.id, 'title', e.target.value)}
                            className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs font-semibold"
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <label
                            htmlFor={`fmt-${deck.id}`}
                            className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                          >
                            Format Badge
                          </label>
                          <select
                            id={`fmt-${deck.id}`}
                            value={draft.format}
                            onChange={(e) =>
                              updateDraft(deck.id, 'format', e.target.value as DeckFormat)
                            }
                            className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          >
                            <option value="PDF">PDF (Preview + Download)</option>
                            <option value="PPTX">PPTX (Download)</option>
                            <option value="PPT">PPT (Download)</option>
                            <option value="NOTES">NOTES (Handwritten / Image)</option>
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor={`slides-${deck.id}`}
                              className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                            >
                              Slides
                            </label>
                            <input
                              id={`slides-${deck.id}`}
                              type="text"
                              inputMode="numeric"
                              placeholder="24"
                              value={draft.slidesCount}
                              onChange={(e) => updateDraft(deck.id, 'slidesCount', e.target.value)}
                              className="min-h-[38px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                            />
                          </div>
                          <div className="flex flex-col gap-1">
                            <label
                              htmlFor={`order-${deck.id}`}
                              className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                            >
                              Order
                            </label>
                            <input
                              id={`order-${deck.id}`}
                              type="text"
                              inputMode="numeric"
                              value={draft.order}
                              onChange={(e) => updateDraft(deck.id, 'order', e.target.value)}
                              className="min-h-[38px] px-2.5 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-2 flex flex-col gap-1">
                          <label
                            htmlFor={`sub-${deck.id}`}
                            className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                          >
                            Subtitle / Notes Summary
                          </label>
                          <input
                            id={`sub-${deck.id}`}
                            type="text"
                            placeholder="e.g. Week 02 Lecture Slides · Prof. / Lead Name"
                            value={draft.subtitle}
                            onChange={(e) => updateDraft(deck.id, 'subtitle', e.target.value)}
                            className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs"
                          />
                        </div>

                        <div className="sm:col-span-2 flex flex-col gap-1">
                          <label
                            htmlFor={`prev-${deck.id}`}
                            className="eyantra-mono text-[10px] font-bold uppercase text-[#57534E]"
                          >
                            Optional Preview Image URL (for PPT/PPTX cover)
                          </label>
                          <input
                            id={`prev-${deck.id}`}
                            type="text"
                            placeholder={`/notes/${deck.moduleKey}/cover.png`}
                            value={draft.previewImageUrl}
                            onChange={(e) =>
                              updateDraft(deck.id, 'previewImageUrl', e.target.value)
                            }
                            className="min-h-[38px] px-3 rounded-lg bg-white border border-[#DED7CB] text-xs eyantra-mono"
                          />
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
