'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Check, Copy, LogOut, Presentation, ShieldCheck } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { MODULE_PPT_DECKS, type NotesModuleKey } from './HandwrittenNotesSection';

interface AdminDashboardProps {
  username: string;
  expiresAtIso: string;
  upstashEnabled: boolean;
}

const MODULE_OPTIONS: { key: NotesModuleKey; label: string }[] = [
  { key: 'kinematics', label: '01 · Kinematics' },
  { key: 'control-systems', label: '02 · Control Systems' },
  { key: 'processor-power', label: '03 · Processor & Power' },
  { key: 'image-processing', label: '04 · Image Processing' },
];

export function AdminDashboard({
  username,
  expiresAtIso,
  upstashEnabled,
}: AdminDashboardProps) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  // Deck snippet builder for HandwrittenNotesSection.tsx
  const [moduleKey, setModuleKey] = useState<NotesModuleKey>('kinematics');
  const [deckTitle, setDeckTitle] = useState('Lecture 01 — Introduction & Notes');
  const [deckSubtitle, setDeckSubtitle] = useState('ROBOLUTION Gateway to Robotics 2');
  const [deckFormat, setDeckFormat] = useState<'PPTX' | 'PPT' | 'PDF' | 'NOTES'>('PDF');
  const [fileName, setFileName] = useState('lecture-01.pdf');
  const [slidesCount, setSlidesCount] = useState('24');
  const [copied, setCopied] = useState(false);

  const slug =
    deckTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'deck';

  const generatedSnippet = `{
  id: '${moduleKey}-${slug}',
  title: '${deckTitle.replace(/'/g, "\\'")}',
  subtitle: '${deckSubtitle.replace(/'/g, "\\'")}',
  format: '${deckFormat}',
  fileUrl: '/notes/${moduleKey}/${fileName.replace(/'/g, "\\'")}',
  slidesCount: ${Number(slidesCount) || 1},
},`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedSnippet);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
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
                  Gateway to Robotics 2 — Admin Console
                </h1>
                <p className="text-xs sm:text-sm text-[#57534E] mt-1">
                  Session expires at <span className="eyantra-mono font-semibold">{expiresAtIso}</span>.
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
              </div>
            </div>
          </section>

          {/* Module Deck Status */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {MODULE_OPTIONS.map((mod) => {
              const count = MODULE_PPT_DECKS[mod.key].length;
              return (
                <div
                  key={mod.key}
                  className="relative bg-white border border-[#E7E1D6] rounded-xl p-4 shadow-sm"
                >
                  <CornerBrackets color="#F26419" />
                  <div className="eyantra-mono text-[10px] font-bold text-[#78716C]">{mod.label}</div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-2xl font-black text-[#1C1917]">{count}</span>
                    <span className="eyantra-mono text-[10px] text-[#F26419] font-bold">
                      {count === 1 ? 'DECK' : 'DECKS'}
                    </span>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Static PPT Entry Generator */}
          <section className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-6 shadow-sm space-y-4">
            <CornerBrackets color="#F26419" />
            <div className="flex items-center gap-2.5 border-b border-[#EFEAE1] pb-3">
              <Presentation className="w-5 h-5 text-[#F26419]" />
              <div>
                <h2 className="text-lg font-extrabold">PPT &amp; Handwritten Notes Entry Builder</h2>
                <p className="text-xs text-[#57534E]">
                  Place static files under <code className="eyantra-mono">public/notes/&lt;module&gt;/</code> and
                  paste the entry into <code className="eyantra-mono">MODULE_PPT_DECKS</code> in{' '}
                  <code className="eyantra-mono">src/components/gateway/HandwrittenNotesSection.tsx</code>.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <label htmlFor="adm-mod" className="text-xs font-bold">Module Folder</label>
                <select
                  id="adm-mod"
                  value={moduleKey}
                  onChange={(e) => setModuleKey(e.target.value as NotesModuleKey)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm"
                >
                  {MODULE_OPTIONS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="adm-fmt" className="text-xs font-bold">Format</label>
                <select
                  id="adm-fmt"
                  value={deckFormat}
                  onChange={(e) => setDeckFormat(e.target.value as 'PPTX' | 'PPT' | 'PDF' | 'NOTES')}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm"
                >
                  <option value="PDF">PDF (In-Browser Preview + Download)</option>
                  <option value="PPTX">PPTX (Download)</option>
                  <option value="PPT">PPT (Download)</option>
                  <option value="NOTES">NOTES (Handwritten PDF / Image)</option>
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="adm-title" className="text-xs font-bold">Deck Title</label>
                <input
                  id="adm-title"
                  type="text"
                  value={deckTitle}
                  onChange={(e) => setDeckTitle(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="adm-sub" className="text-xs font-bold">Subtitle</label>
                <input
                  id="adm-sub"
                  type="text"
                  value={deckSubtitle}
                  onChange={(e) => setDeckSubtitle(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="adm-file" className="text-xs font-bold">Filename in public/notes/{moduleKey}/</label>
                <input
                  id="adm-file"
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm eyantra-mono"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="adm-slides" className="text-xs font-bold">Slides / Pages Count</label>
                <input
                  id="adm-slides"
                  type="text"
                  inputMode="numeric"
                  value={slidesCount}
                  onChange={(e) => setSlidesCount(e.target.value)}
                  className="min-h-[42px] px-3 rounded-xl bg-[#FAF7F2] border border-[#DED7CB] text-sm eyantra-mono"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-4 text-[#F5F0E8] space-y-2">
              <div className="flex items-center justify-between">
                <span className="eyantra-mono text-[10px] font-bold text-[#F26419] uppercase">
                  GENERATED MODULE_PPT_DECKS ENTRY
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2E2722] hover:bg-[#F26419] text-xs font-bold transition cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy Snippet'}</span>
                </button>
              </div>
              <pre className="eyantra-mono text-xs text-[#5EEAD4] overflow-x-auto">{generatedSnippet}</pre>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

