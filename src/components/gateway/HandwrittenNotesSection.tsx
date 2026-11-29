'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { Download, Eye, FileText, Loader2, Presentation, X } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import {
  formatBytes,
  isImageFileName,
  isPreviewableDeck,
  type DeckFormat,
  type NotesModuleKey,
  type ResolvedNoteDeck,
} from '@/lib/notesTypes';

export type { NotesModuleKey };

export interface StaticPptDeck {
  id: string;
  title: string;
  subtitle?: string;
  format: DeckFormat;
  fileUrl?: string;
  slidesCount?: number;
  previewImageUrl?: string;
  sizeBytes?: number;
}

/**
 * Optional static fallback registry. Files uploaded to public/notes/<module>/
 * are automatically discovered via /api/notes and merged here.
 */
export const MODULE_PPT_DECKS: Record<NotesModuleKey, StaticPptDeck[]> = {
  kinematics: [],
  'control-systems': [],
  'processor-power': [],
  'image-processing': [],
};

const CLIENT_CACHE_TTL_MS = 15_000;
const clientNotesCache = new Map<
  NotesModuleKey,
  { fetchedAt: number; decks: ResolvedNoteDeck[] }
>();

export function clearClientNotesCache(): void {
  clientNotesCache.clear();
}

interface HandwrittenNotesSectionProps {
  moduleKey: NotesModuleKey;
  moduleLabel: string;
}

export function HandwrittenNotesSection({
  moduleKey,
  moduleLabel,
}: HandwrittenNotesSectionProps) {
  const [notesState, setNotesState] = useState<{
    moduleKey: NotesModuleKey;
    decks: ResolvedNoteDeck[];
    loaded: boolean;
  }>(() => {
    const hit = clientNotesCache.get(moduleKey);
    return {
      moduleKey,
      decks: hit?.decks ?? [],
      loaded: Boolean(hit),
    };
  });
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const dialogTitleId = useId();
  const [activeDeck, setActiveDeck] = useState<StaticPptDeck | null>(null);

  useEffect(() => {
    const entry = clientNotesCache.get(moduleKey);
    if (entry && Date.now() - entry.fetchedAt < CLIENT_CACHE_TTL_MS) {
      return;
    }

    const controller = new AbortController();

    fetch(`/api/notes?module=${encodeURIComponent(moduleKey)}`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as { decks?: ResolvedNoteDeck[] };
      })
      .then((data) => {
        if (!data || !Array.isArray(data.decks)) return;
        clientNotesCache.set(moduleKey, { fetchedAt: Date.now(), decks: data.decks });
        setNotesState({ moduleKey, decks: data.decks, loaded: true });
      })
      .catch(() => {
        // Keep cached/static decks on transient fetch error
        setNotesState((prev) =>
          prev.moduleKey === moduleKey ? { ...prev, loaded: true } : { moduleKey, decks: [], loaded: true }
        );
      });

    return () => controller.abort();
  }, [moduleKey]);

  const cached = clientNotesCache.get(moduleKey);
  const dynamicDecks =
    notesState.moduleKey === moduleKey ? notesState.decks : (cached?.decks ?? []);
  const loading =
    notesState.moduleKey === moduleKey ? !notesState.loaded : !cached;

  const staticDecks = MODULE_PPT_DECKS[moduleKey];
  const seenIds = new Set(dynamicDecks.map((d) => d.id));
  const decks: StaticPptDeck[] = [
    ...dynamicDecks,
    ...staticDecks.filter((d) => !seenIds.has(d.id)),
  ];

  const openDeckPreview = (deck: StaticPptDeck) => {
    setActiveDeck(deck);
    requestAnimationFrame(() => {
      dialogRef.current?.showModal();
    });
  };

  const closeDeckPreview = () => {
    dialogRef.current?.close();
    setActiveDeck(null);
  };

  const activePreviewImage =
    activeDeck?.previewImageUrl ||
    (activeDeck?.fileUrl && isImageFileName(activeDeck.fileUrl.split('?')[0])
      ? activeDeck.fileUrl
      : undefined);

  return (
    <section
      aria-label={`${moduleLabel} PPTs and Handwritten Notes`}
      className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl p-5 sm:p-6 shadow-[0_6px_22px_rgba(28,25,23,0.05)] space-y-4"
    >
      <CornerBrackets color="#F26419" />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#EFEAE1] pb-3">
        <div>
          <span className="eyantra-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[#F26419]">
            SECTION 01 // PPTs &amp; HANDWRITTEN NOTES
          </span>
          <h3 className="text-lg font-extrabold text-[#1C1917] mt-0.5">
            {moduleLabel} — Slides &amp; Handwritten Notes
          </h3>
        </div>
        <span className="self-start sm:self-auto px-2.5 py-1 rounded-full bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[10px] font-bold text-[#57534E] inline-flex items-center gap-1.5">
          {loading && <Loader2 className="w-3 h-3 animate-spin text-[#F26419]" aria-hidden="true" />}
          {decks.length} {decks.length === 1 ? 'DECK' : 'DECKS'}
        </span>
      </div>

      {loading && decks.length === 0 ? (
        <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E1D6] p-5 flex items-center gap-3 text-xs eyantra-mono text-[#78716C]">
          <Loader2 className="w-4 h-4 animate-spin text-[#F26419]" aria-hidden="true" />
          <span>Loading {moduleLabel} slides &amp; notes...</span>
        </div>
      ) : decks.length === 0 ? (
        <div className="rounded-xl bg-[#221D19] border border-[#3A322B] p-5 text-[#F5F0E8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-[#181411] border border-[#3A322B] flex items-center justify-center shrink-0 text-[#F26419]">
              <Presentation className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#F5F0E8]">
                {moduleLabel} PPT &amp; Handwritten Notes Slot Ready
              </div>
              <p className="text-xs text-[#A89F96] leading-relaxed">
                This frontend section is reserved for your official {moduleLabel} PPT slides and
                handwritten notes. Structured summary notes follow right below.
              </p>
            </div>
          </div>
          <span className="shrink-0 self-start sm:self-center px-3 py-1 rounded-lg bg-[#181411] border border-[#322B25] eyantra-mono text-[10px] font-bold text-[#14B8A6] tracking-wider">
            DECK SLOT READY
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {decks.map((deck) => {
            const canPreview = isPreviewableDeck(deck);
            const sizeLabel = formatBytes(deck.sizeBytes);
            return (
              <article
                key={deck.id}
                className="relative bg-[#FAF7F2] border border-[#E7E1D6] rounded-xl p-4 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-white border border-[#E7E1D6] flex items-center justify-center shrink-0 text-[#F26419]">
                    {deck.format === 'NOTES' ? (
                      <FileText className="w-5 h-5" />
                    ) : (
                      <Presentation className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#E7E1D6] text-[#F26419]">
                        {deck.format}
                      </span>
                      {typeof deck.slidesCount === 'number' && (
                        <span className="eyantra-mono text-[10px] text-[#78716C]">
                          {deck.slidesCount} {deck.slidesCount === 1 ? 'slide' : 'slides'}
                        </span>
                      )}
                      {sizeLabel && (
                        <span className="eyantra-mono text-[10px] text-[#A89F96]">{sizeLabel}</span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-[#1C1917] truncate mt-0.5">
                      {deck.title}
                    </h4>
                    {deck.subtitle && (
                      <p className="text-xs text-[#57534E] truncate">{deck.subtitle}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {canPreview && (
                    <button
                      type="button"
                      onClick={() => openDeckPreview(deck)}
                      aria-label={`Preview ${deck.title}`}
                      title="Preview"
                      className="p-2 rounded-lg bg-white hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] transition cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  )}
                  {deck.fileUrl && (
                    <a
                      href={deck.fileUrl}
                      download
                      aria-label={`Download ${deck.title}`}
                      title="Download"
                      className="p-2 rounded-lg bg-white hover:bg-[#F26419] text-[#1C1917] hover:text-white border border-[#DED7CB] transition"
                    >
                      <Download className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={dialogTitleId}
        onCancel={(e) => {
          e.preventDefault();
          closeDeckPreview();
        }}
        className="m-auto w-[92vw] max-w-4xl h-[82vh] rounded-2xl bg-[#221D19] text-[#F5F0E8] border border-[#3A322B] p-0 shadow-2xl backdrop:bg-black/60"
      >
        {activeDeck && (
          <div className="h-full flex flex-col">
            <div className="px-4 py-3 border-b border-[#3A322B] flex items-center justify-between gap-3">
              <h4 id={dialogTitleId} className="eyantra-mono text-xs font-bold truncate">
                {activeDeck.title}
              </h4>
              <div className="flex items-center gap-2">
                {activeDeck.fileUrl && (
                  <a
                    href={activeDeck.fileUrl}
                    download
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#2E2722] hover:bg-[#F26419] text-xs font-bold text-[#F5F0E8] transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={closeDeckPreview}
                  aria-label="Close preview"
                  className="p-1.5 rounded-lg bg-[#2E2722] hover:bg-[#E53935] text-[#F5F0E8] transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 p-3 bg-[#181411] flex items-center justify-center overflow-auto">
              {activePreviewImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activePreviewImage}
                  alt={activeDeck.title}
                  className="max-w-full max-h-full object-contain rounded-lg"
                />
              ) : activeDeck.fileUrl ? (
                <iframe
                  title={activeDeck.title}
                  src={activeDeck.fileUrl}
                  className="w-full h-full rounded-lg bg-white"
                />
              ) : null}
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
