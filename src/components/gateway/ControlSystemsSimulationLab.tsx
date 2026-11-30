'use client';

import React, { useState } from 'react';
import { Activity, Compass, Cpu, Scale, Sliders } from 'lucide-react';
import { BallBeamSimulator } from './BallBeamSimulator';
import { PidLineFollowerLab } from './PidLineFollowerLab';
import { CascadedPidBalancerLab } from './CascadedPidBalancerLab';
import { LqrCartPoleLab } from './LqrCartPoleLab';

export type ControlSimStage = 1 | 2 | 3 | 4;

export interface ControlSystemsSimulationLabProps {
  className?: string;
  initialStage?: ControlSimStage;
  initialLevel?: number;
}

const STAGE_DESCRIPTIONS: Record<ControlSimStage, string> = {
  1: 'Stage 1: 120 Hz RK4 · 8 Levels',
  2: 'Stage 2: 50 Hz · 5-IR Differential Drive',
  3: 'Stage 3: 50 Hz · Cascaded RK4 Inverted Pendulum',
  4: 'Stage 4: 120 Hz RK4 · 8-Level State-Space & LQR',
};

export function ControlSystemsSimulationLab({
  className = 'flex-1 min-h-0 w-full',
  initialStage = 1,
  initialLevel = 1,
}: ControlSystemsSimulationLabProps) {
  const [stage, setStage] = useState<ControlSimStage>(initialStage);

  return (
    <div className={`${className} flex flex-col overflow-hidden`}>
      {/* Stage Switcher Bar */}
      <div className="shrink-0 px-3 sm:px-4 py-2 bg-[#FAF7F2] border-b border-[#E7E1D6] flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Control Systems Simulation Stages"
        >
          <button
            type="button"
            role="tab"
            aria-selected={stage === 1}
            onClick={() => setStage(1)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              stage === 1
                ? 'bg-[#221D19] text-[#F5F0E8] shadow-sm'
                : 'bg-white text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
            }`}
          >
            <Sliders className="w-3.5 h-3.5 text-[#F26419]" />
            <span>Stage 01 // Ball &amp; Beam PID</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={stage === 2}
            onClick={() => setStage(2)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              stage === 2
                ? 'bg-[#F26419] text-white shadow-sm'
                : 'bg-white text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>Stage 02 // Line Follower PID</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={stage === 3}
            onClick={() => setStage(3)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              stage === 3
                ? 'bg-[#0D9488] text-white shadow-sm'
                : 'bg-white text-[#57534E] border border-[#DED7CB] hover:border-[#0D9488]'
            }`}
          >
            <Scale className="w-3.5 h-3.5" />
            <span>Stage 03 // Cascaded Self-Balancing</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={stage === 4}
            onClick={() => setStage(4)}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              stage === 4
                ? 'bg-[#E53935] text-white shadow-sm'
                : 'bg-white text-[#57534E] border border-[#DED7CB] hover:border-[#E53935]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Stage 04 // State-Space &amp; LQR</span>
          </button>
        </div>

        <div className="hidden 2xl:flex items-center gap-2 eyantra-mono text-[11px] text-[#78716C]">
          <Activity className="w-3.5 h-3.5 text-[#0D9488]" />
          <span>{STAGE_DESCRIPTIONS[stage]}</span>
        </div>
      </div>

      {/* Active Stage */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {stage === 1 && (
          <BallBeamSimulator initialLevel={initialLevel} className="flex-1 min-h-0 w-full" />
        )}
        {stage === 2 && <PidLineFollowerLab className="flex-1 min-h-0 w-full" />}
        {stage === 3 && <CascadedPidBalancerLab className="flex-1 min-h-0 w-full" />}
        {stage === 4 && <LqrCartPoleLab className="flex-1 min-h-0 w-full" />}
      </div>
    </div>
  );
}
