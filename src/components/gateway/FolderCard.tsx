'use client';

import React from 'react';
import { ArrowUpRight, Folder } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';

export interface FolderCardProps {
  indexTag: string;
  title: string;
  highlightWord?: string;
  subtitle: string;
  badgeText: string;
  accentColor?: '#F26419' | '#0D9488' | '#E53935';
  icon?: React.ReactNode;
  subItemsPreview?: string[];
  onClick: () => void;
}

export function FolderCard({
  indexTag,
  title,
  highlightWord,
  subtitle,
  badgeText,
  accentColor = '#F26419',
  icon,
  subItemsPreview,
  onClick,
}: FolderCardProps) {
  const renderHighlightedTitle = () => {
    if (!highlightWord || !title.includes(highlightWord)) {
      return title;
    }
    const idx = title.indexOf(highlightWord);
    const before = title.slice(0, idx);
    const after = title.slice(idx + highlightWord.length);
    return (
      <>
        {before}
        <span
          className="border-b-[2.5px] pb-[1px]"
          style={{ color: accentColor, borderColor: accentColor }}
        >
          {highlightWord}
        </span>
        {after}
      </>
    );
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="gateway-folder-card group relative w-full text-left cursor-pointer focus:outline-none"
    >
      {/* Top Folder Tab + Blueprint Paper Sheet Peeking Behind */}
      <div className="relative flex items-end justify-between pr-4">
        <div
          className="relative z-10 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-t-xl bg-white border border-b-0 border-[#E7E1D6] shadow-[0_-2px_8px_rgba(28,25,23,0.03)]"
          style={{ borderTop: `3px solid ${accentColor}` }}
        >
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          />
          <span className="eyantra-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[#57534E]">
            {indexTag}
          </span>
        </div>

        {/* Peeking Blueprint Document Edge on Hover */}
        <div
          aria-hidden="true"
          className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-t-lg bg-[#221D19] text-[#F5F0E8] eyantra-mono text-[9px] tracking-wider uppercase opacity-80 translate-y-2 group-hover:translate-y-0.5 transition-transform duration-200 border border-b-0 border-[#3A322B]"
        >
          <span>{badgeText}</span>
        </div>
      </div>

      {/* Main Folder Body */}
      <div className="relative bg-white border border-[#E7E1D6] rounded-b-xl rounded-tr-xl p-5 sm:p-6 shadow-[0_6px_22px_rgba(28,25,23,0.055)] group-hover:shadow-[0_14px_32px_rgba(28,25,23,0.09)] group-hover:border-[#D6CFC4] transition-all duration-200 overflow-hidden">
        <CornerBrackets color={accentColor} />

        {/* Subtle Inner Blueprint Grid Texture */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(28,25,23,0.025) 1px, transparent 1px), linear-gradient(to bottom, rgba(28,25,23,0.025) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />

        {/* Subtle Accent Spine Line */}
        <div
          aria-hidden="true"
          className="absolute left-0 top-5 bottom-5 w-[3px] rounded-r-full opacity-75 group-hover:opacity-100 transition-opacity"
          style={{ backgroundColor: accentColor }}
        />

        <div className="relative z-10 flex flex-col gap-4">
          {/* Header Row: Folder Icon + Open Arrow */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#E7E1D6] bg-[#FAF7F2] group-hover:bg-[#221D19] group-hover:border-[#221D19] transition-colors duration-200"
                style={{ color: accentColor }}
              >
                {icon ?? <Folder className="w-5 h-5" />}
              </div>
              <span className="sm:hidden eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E7E1D6] text-[#57534E]">
                {badgeText}
              </span>
            </div>

            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[10px] font-semibold text-[#57534E] group-hover:bg-[#221D19] group-hover:text-[#F5F0E8] group-hover:border-[#221D19] transition-colors duration-200">
              OPEN
              <ArrowUpRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </span>
          </div>

          {/* Folder Title & Description */}
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#1C1917] leading-snug">
              {renderHighlightedTitle()}
            </h2>
            <p className="text-xs sm:text-[13px] text-[#57534E] leading-relaxed line-clamp-2">
              {subtitle}
            </p>
          </div>

          {/* Folder Contents Preview Strip */}
          {subItemsPreview && subItemsPreview.length > 0 && (
            <div className="pt-3 border-t border-[#EFEAE1] flex flex-wrap items-center gap-1.5">
              {subItemsPreview.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[10px] font-medium text-[#57534E]"
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: accentColor }}
                    aria-hidden="true"
                  />
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

