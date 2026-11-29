'use client';

import React, { useId, useRef, useState } from 'react';
import { Download, Eye, FileText, Presentation, X } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';

export type NotesModuleKey =
  | 'kinematics'
  | 'control-systems'
  | 'processor-power'
  | 'image-processing';

export interface StaticPptDeck {
  id: string;
  title: string;
  subtitle?: string;
  format: 'PPTX' | 'PPT' | 'PDF' | 'NOTES';
  fileUrl?: string;
  slidesCount?: number;
  previewImageUrl?: string;
}

/**
 * Static frontend registry for club PPTs & handwritten notes per module.
 * Populated directly in code when decks/notes are provided.
 */
export const MODULE_PPT_DECKS: Record<NotesModuleKey, StaticPptDeck[]> = {
  kinematics: [],
  'control-systems': [],
  'processor-power': [],
  'image-processing': [],
};

interface HandwrittenNotesSectionProps {
  moduleKey: NotesModuleKey;
  moduleLabel: string;
}

export function HandwrittenNotesSection({
  moduleKey,
  moduleLabel,
}: HandwrittenNotesSectionProps) {
  const decks = MODULE_PPT_DECKS[moduleKey];
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const dialogTitleId = useId();
  const [activeDeck, setActiveDeck] = useState<StaticPptDeck | null>(null);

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
        <span className="self-start sm:self-auto px-2.5 py-1 rounded-full bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[10px] font-bold text-[#57534E]">
          {decks.length} {decks.length === 1 ? 'DECK' : 'DECKS'}
        </span>
      </div>

      {decks.length === 0 ? (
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
          {decks.map((deck) => (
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
                  <div className="flex items-center gap-2">
                    <span className="eyantra-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-white border border-[#E7E1D6] text-[#F26419]">
                      {deck.format}
                    </span>
                    {typeof deck.slidesCount === 'number' && (
                      <span className="eyantra-mono text-[10px] text-[#78716C]">
                        {deck.slidesCount} slides
                      </span>
                    )}
                  </div>
                  <h4 className="text-sm font-bold text-[#1C1917] truncate mt-0.5">{deck.title}</h4>
                  {deck.subtitle && (
                    <p className="text-xs text-[#57534E] truncate">{deck.subtitle}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {(deck.fileUrl || deck.previewImageUrl) && (
                  <button
                    type="button"
                    onClick={() => openDeckPreview(deck)}
                    aria-label={`Preview ${deck.title}`}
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
                    className="p-2 rounded-lg bg-white hover:bg-[#F26419] text-[#1C1917] hover:text-white border border-[#DED7CB] transition"
                  >
                    <Download className="w-4 h-4" />
                  </a>
                )}
              </div>
            </article>
          ))}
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
              <button
                type="button"
                onClick={closeDeckPreview}
                aria-label="Close preview"
                className="p-1.5 rounded-lg bg-[#2E2722] hover:bg-[#E53935] text-[#F5F0E8] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 p-3 bg-[#181411] flex items-center justify-center overflow-auto">
              {activeDeck.previewImageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeDeck.previewImageUrl}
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
