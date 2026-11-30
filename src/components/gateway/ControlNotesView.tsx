'use client';

import React, { useState } from 'react';
import { BookOpen, Play, Sliders, Activity, Code2, Gauge } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { ControlSystemsSimulationLab } from './ControlSystemsSimulationLab';
import { HandwrittenNotesSection } from './HandwrittenNotesSection';

interface NoteSection {
  step: string;
  level: number;
  title: string;
  accent: '#F26419' | '#0D9488' | '#E53935';
  formula: string;
  summary: string;
  keyPoints: string[];
}

const CONTROL_NOTES: NoteSection[] = [
  {
    step: '01',
    level: 1,
    title: 'Open-Loop Instability & Plant Dynamics',
    accent: '#F26419',
    formula: 'a = (5/7) · g · sin(θ) − b · v',
    summary:
      'A ball on a tilting beam is a double-integrator plant. Tilting creates acceleration, not instant position — so without active feedback, momentum keeps carrying the ball into the end-stops.',
    keyPoints: [
      'Solid sphere rotational inertia adds the 5/7 rolling factor.',
      'Real actuators have servo lag (τ = 45 ms) and slew limits (120°/s).',
      'Human reaction delay shows why automated closed-loop control is required.',
    ],
  },
  {
    step: '02',
    level: 3,
    title: 'Setpoint, Measurement & Error Signal',
    accent: '#0D9488',
    formula: 'e(t) = Setpoint − Position',
    summary:
      'Seeing motion alone is not enough to regulate a system. Every feedback controller compares the measured output y(t) against a reference target r(t) to compute signed error e(t).',
    keyPoints: [
      'Positive error (Setpoint > Pos) demands positive beam tilt (+θ).',
      'Stability band requires |e| < 5 cm and |v| < 4 cm/s held for > 0.5 s.',
    ],
  },
  {
    step: '03',
    level: 5,
    title: 'Bang-Bang (if / else) & Deadband Limits',
    accent: '#E53935',
    formula: 'u = (e > 0) ? +8° : −8°',
    summary:
      'Discrete threshold switching always injects fixed energy regardless of how close or fast the ball is moving. Even with a ±3 cm deadband, kinetic energy causes persistent overshoot.',
    keyPoints: [
      'Fixed output ignores velocity v(t) at target crossing.',
      'Results in limit-cycle oscillation on the oscilloscope.',
    ],
  },
  {
    step: '04',
    level: 6,
    title: 'Proportional Control (P-Only)',
    accent: '#F26419',
    formula: 'u_P(t) = Kp · e(t)',
    summary:
      'Proportional gain scales restoring tilt linearly with error — acting like a virtual spring. Increasing Kp speeds up response, but without damping the system behaves like a harmonic oscillator.',
    keyPoints: [
      'Zero force when e = 0, yet the ball arrives with peak velocity.',
      'Higher Kp reduces rise time but increases overshoot and ringing.',
    ],
  },
  {
    step: '05',
    level: 7,
    title: 'Derivative Damping (P + D)',
    accent: '#0D9488',
    formula: 'u_PD(t) = Kp · e(t) − Kd · v(t)',
    summary:
      'The derivative term acts as a velocity brake. Differentiating measurement (rather than error) avoids derivative kick when the setpoint steps abruptly.',
    keyPoints: [
      'Opposes motion as the ball approaches the target, absorbing momentum.',
      'Filtered velocity suppresses high-frequency sensor noise.',
    ],
  },
  {
    step: '06',
    level: 8,
    title: 'Full PID & Anti-Windup Bias Rejection',
    accent: '#E53935',
    formula: 'u(t) = Kp·e + Ki·∫e dt − Kd·v',
    summary:
      'Under a constant disturbance (like a +3° tilt bias or wind), P+D settles with steady-state offset. Integral action accumulates persistent error to cancel bias, while conditional anti-windup stops saturation.',
    keyPoints: [
      'Only integrate when actuator output is inside ±20° or error unwinds it.',
      'Compare Underdamped, Well-Tuned, and Overdamped presets in Level 8.',
    ],
  },
];

export function ControlNotesView() {
  const [activeTab, setActiveTab] = useState<'notes' | 'simulation'>('notes');
  const [simStartLevel, setSimStartLevel] = useState<number>(1);
  const [simKey, setSimKey] = useState<number>(0);

  const launchLevelInNotesSim = (lvl: number) => {
    setSimStartLevel(lvl);
    setSimKey((k) => k + 1);
    setActiveTab('simulation');
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Sub-navigation Switcher inside Control Systems -> Notes */}
      <div className="shrink-0 px-4 py-2.5 bg-white/85 backdrop-blur border-b border-[#E7E1D6] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2" role="tablist" aria-label="Control Systems Notes Sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'notes'}
            onClick={() => setActiveTab('notes')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              activeTab === 'notes'
                ? 'bg-[#221D19] text-[#F5F0E8] shadow-sm'
                : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#F26419]" />
            <span>01 // Study Notes</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'simulation'}
            onClick={() => setActiveTab('simulation')}
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg eyantra-mono text-xs font-bold transition cursor-pointer ${
              activeTab === 'simulation'
                ? 'bg-[#F26419] text-white shadow-sm'
                : 'bg-[#FAF7F2] text-[#57534E] border border-[#DED7CB] hover:border-[#F26419]'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>02 // Simulation Lab (4 Stages)</span>
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-3 text-[11px] eyantra-mono text-[#78716C]">
          <span className="inline-flex items-center gap-1">
            <Gauge className="w-3.5 h-3.5 text-[#F26419]" />
            Ball &amp; Beam · Line Follower
          </span>
          <span className="inline-flex items-center gap-1">
            <Activity className="w-3.5 h-3.5 text-[#0D9488]" />
            Self-Balancing · LQR
          </span>
        </div>
      </div>

      {/* Tab Panel Content */}
      {activeTab === 'simulation' ? (
        <div className="flex-1 min-h-0 flex flex-col">
          <ControlSystemsSimulationLab
            key={simKey}
            initialStage={1}
            initialLevel={simStartLevel}
            className="flex-1 min-h-0 w-full"
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          <div className="max-w-6xl mx-auto space-y-5">
            {/* Hero Summary Banner with Direct Launch */}
            <div className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-5 sm:p-6 text-[#F5F0E8] shadow-lg overflow-hidden">
              <CornerBrackets color="#F26419" />
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1.5 max-w-2xl">
                  <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                    CONTROL SYSTEMS // LECTURE & LAB COMPANION
                  </span>
                  <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                    From Open-Loop Instability to{' '}
                    <span className="text-[#F26419] border-b-2 border-[#F26419]">Full PID</span> Control
                  </h2>
                  <p className="text-xs sm:text-sm text-[#A89F96] leading-relaxed">
                    Follow each stage below and launch the interactive Ball & Beam PID Lab directly
                    inside these notes to test your intuition at 120 Hz.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => launchLevelInNotesSim(8)}
                  className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-bold shadow-md transition active:scale-95 cursor-pointer"
                >
                  <Sliders className="w-4 h-4" />
                  Open PID Simulation in Notes
                </button>
              </div>
            </div>

            {/* Handwritten Notes & PPTs FIRST */}
            <HandwrittenNotesSection moduleKey="control-systems" moduleLabel="Control Systems" />

            {/* Structured Notes AFTER PPTs */}
            <div className="flex items-center justify-between pt-2 px-1">
              <span className="eyantra-mono text-xs font-bold tracking-[0.14em] uppercase text-[#57534E]">
                SECTION 02 // REFERENCE NOTES &amp; EQUATIONS
              </span>
            </div>

            {/* Quick PID Gain Matrix */}
            <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-4 shadow-sm overflow-x-auto">
              <CornerBrackets color="#0D9488" />
              <h3 className="eyantra-mono text-xs font-bold uppercase tracking-wider text-[#1C1917] mb-3">
                PID Gain Tuning Cheat Sheet
              </h3>
              <table className="w-full text-left text-xs border-collapse min-w-[540px]">
                <thead>
                  <tr className="border-b border-[#E7E1D6] eyantra-mono text-[10px] uppercase text-[#78716C]">
                    <th scope="col" className="py-2 pr-4">Term</th>
                    <th scope="col" className="py-2 pr-4">Physical Analogy</th>
                    <th scope="col" className="py-2 pr-4">Rise Time</th>
                    <th scope="col" className="py-2 pr-4">Overshoot</th>
                    <th scope="col" className="py-2">Steady-State Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEAE1]">
                  <tr>
                    <th scope="row" className="py-2.5 pr-4 eyantra-mono font-bold text-[#F26419]">
                      Kp (Proportional)
                    </th>
                    <td className="py-2.5 pr-4 text-[#57534E]">Stiffness / Virtual Spring</td>
                    <td className="py-2.5 pr-4 font-medium text-[#0D9488]">Decreases</td>
                    <td className="py-2.5 pr-4 font-medium text-[#E53935]">Increases</td>
                    <td className="py-2.5 text-[#57534E]">Reduces (never zero under bias)</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2.5 pr-4 eyantra-mono font-bold text-[#E53935]">
                      Ki (Integral)
                    </th>
                    <td className="py-2.5 pr-4 text-[#57534E]">Memory / Bias Eliminator</td>
                    <td className="py-2.5 pr-4 font-medium text-[#0D9488]">Decreases</td>
                    <td className="py-2.5 pr-4 font-medium text-[#E53935]">Increases</td>
                    <td className="py-2.5 font-semibold text-[#0D9488]">Eliminates completely</td>
                  </tr>
                  <tr>
                    <th scope="row" className="py-2.5 pr-4 eyantra-mono font-bold text-[#0D9488]">
                      Kd (Derivative)
                    </th>
                    <td className="py-2.5 pr-4 text-[#57534E]">Viscous Damper / Brake</td>
                    <td className="py-2.5 pr-4 text-[#57534E]">Minor change</td>
                    <td className="py-2.5 pr-4 font-semibold text-[#0D9488]">Decreases strongly</td>
                    <td className="py-2.5 text-[#57534E]">No direct effect</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 6 Note Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {CONTROL_NOTES.map((note) => (
                <article
                  key={note.step}
                  className="relative bg-white border border-[#E7E1D6] rounded-xl p-5 shadow-[0_4px_16px_rgba(28,25,23,0.04)] flex flex-col justify-between gap-3"
                  style={{ borderTop: `3px solid ${note.accent}` }}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E7E1D6]"
                        style={{ color: note.accent }}
                      >
                        NOTE {note.step} · LAB L0{note.level}
                      </span>
                      <button
                        type="button"
                        onClick={() => launchLevelInNotesSim(note.level)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#221D19] hover:bg-[#3A322B] text-[#F5F0E8] eyantra-mono text-[10px] font-semibold transition cursor-pointer"
                      >
                        <Code2 className="w-3 h-3 text-[#F26419]" />
                        Run L0{note.level} Sim →
                      </button>
                    </div>

                    <h3 className="text-base font-extrabold text-[#1C1917]">{note.title}</h3>

                    <div className="rounded-lg bg-[#221D19] text-[#F5F0E8] px-3 py-2 eyantra-mono text-xs font-semibold">
                      <span style={{ color: note.accent }}>{note.formula}</span>
                    </div>

                    <p className="text-xs sm:text-[13px] text-[#57534E] leading-relaxed">
                      {note.summary}
                    </p>
                  </div>

                  <ul className="pt-2.5 border-t border-[#EFEAE1] space-y-1 text-xs text-[#57534E]">
                    {note.keyPoints.map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <span
                          className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: note.accent }}
                          aria-hidden="true"
                        />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

