'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  Compass,
  Cpu,
  Gauge,
  MapPin,
  Play,
  Sliders,
  Trophy,
} from 'lucide-react';
import {
  LF_FRAME_DT,
  LF_HALF_TRACK,
  LF_LINE_HALF_WIDTH,
  LF_MAX_EVAL_TIME_S,
  LF_MAX_WHEEL_RAD_S,
  LF_SENSOR_X_OFFSET,
  LF_SENSOR_Y_OFFSETS,
  LF_WHEEL_RADIUS,
  TASK1_END_TBAR,
  TASK1_START_TBAR,
  TASK1_TOTAL_LENGTH_M,
  TASK1_WAYPOINTS,
} from '@/lib/lineFollowerEngine';
import { CornerBrackets } from './CornerBrackets';

function toSvgCoords(wx: number, wy: number): [number, number] {
  // Map world meters [-1.7, +1.7] x [-1.55, +1.55] -> SVG [0..520] x [0..480]
  const scale = 142;
  const x = 260 + wx * scale;
  const y = 240 - wy * scale;
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

const SVG_POINTS_STR = TASK1_WAYPOINTS.map(([wx, wy]) => toSvgCoords(wx, wy).join(',')).join(' ');
const SVG_START_TBAR = [
  toSvgCoords(TASK1_START_TBAR[0][0], TASK1_START_TBAR[0][1]),
  toSvgCoords(TASK1_START_TBAR[1][0], TASK1_START_TBAR[1][1]),
];
const SVG_END_TBAR = [
  toSvgCoords(TASK1_END_TBAR[0][0], TASK1_END_TBAR[0][1]),
  toSvgCoords(TASK1_END_TBAR[1][0], TASK1_END_TBAR[1][1]),
];
const SVG_START_LABEL = toSvgCoords(TASK1_WAYPOINTS[0][0], TASK1_WAYPOINTS[0][1]);
const SVG_END_LABEL = toSvgCoords(
  TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1][0],
  TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1][1]
);

const TOC_ITEMS = [
  { id: 'workflow', label: '01 · Mission Workflow' },
  { id: 'task-1-map', label: '02 · Task 01 Arena Map' },
  { id: 'hardware-specs', label: '03 · Robot & Sensor Specs' },
  { id: 'python-api', label: '04 · Python Bridge API' },
  { id: 'pid-tuning', label: '05 · PID Tuning Playbook' },
  { id: 'scoring-rubric', label: '06 · 100-Pt Scoring Rubric' },
];

export function InstructionBookView() {
  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#1C1917]">
      {/* Top Sticky Navigation */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur border-b border-[#E5DDD0] px-4 sm:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/?tab=tasks"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6CEC0] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#F26419] hover:text-[#F26419] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Tasks
            </Link>
            <div>
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#F26419] font-bold block">
                ROBOLUTION TECHNICAL MANUAL
              </span>
              <h1 className="text-base sm:text-lg font-extrabold text-[#1C1917]">
                Official Task Instruction Book
              </h1>
            </div>
          </div>

          <Link
            href="/playground"
            className="inline-flex items-center gap-2 rounded-xl bg-[#F26419] px-4 py-2 text-xs font-bold text-white hover:bg-[#d9530e] transition-colors shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            Open ROBOLUTION Playground
          </Link>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Sticky Table of Contents */}
        <aside className="lg:col-span-3">
          <div className="lg:sticky lg:top-24 rounded-2xl bg-white border border-[#E5DDD0] p-4 shadow-sm">
            <div className="flex items-center gap-2 mb-3 pb-2 border-b border-[#EFE8DC]">
              <BookOpen className="w-4 h-4 text-[#F26419]" />
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#57534E]">
                Contents
              </span>
            </div>
            <nav className="space-y-1">
              {TOC_ITEMS.map((item) => (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  className="block rounded-lg px-3 py-2 text-xs font-semibold text-[#57534E] hover:bg-[#FAF7F2] hover:text-[#F26419] transition-colors"
                >
                  {item.label}
                </a>
              ))}
            </nav>

            <div className="mt-4 pt-3 border-t border-[#EFE8DC] text-[11px] text-[#78716C] leading-relaxed">
              <strong>Need Help?</strong> Ask task doubts in the Doubt Forum channel inside your
              ROBOLUTION Workspace.
            </div>
          </div>
        </aside>

        {/* Main Manual Sections */}
        <div className="lg:col-span-9 space-y-8">
          {/* Section 1: Overview */}
          <section
            id="workflow"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <CornerBrackets color="#F26419" />
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F26419] font-bold mb-1">
              <Compass className="w-4 h-4" />
              01 · Mission Workflow
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917] mb-3">
              How Coding Tasks & ROBOLUTION Playground Work
            </h2>
            <p className="text-sm text-[#57534E] leading-relaxed mb-4">
              Every robotics programming challenge provides starter boilerplate so you focus strictly
              on control algorithms, signal filtering, and kinematic stability.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <div className="font-mono font-bold text-[#F26419] mb-1">STEP 1 · WRITE LOGIC</div>
                <p className="text-[#57534E] leading-relaxed">
                  Open <strong>ROBOLUTION Playground</strong> from your Tasks tab. Your boilerplate
                  function <code className="text-[#1C1917] font-semibold">compute_wheels()</code> is
                  already wired to the virtual microcontroller.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <div className="font-mono font-bold text-[#059669] mb-1">STEP 2 · DRY RUN</div>
                <p className="text-[#57534E] leading-relaxed">
                  Click <strong>Dry Run</strong> as many times as you want to inspect the 5 IR sensors,
                  wheel speeds, and corner behavior in real time. Dry runs never count as attempts.
                </p>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <div className="font-mono font-bold text-[#2563eb] mb-1">STEP 3 · AUTO-SCORE</div>
                <p className="text-[#57534E] leading-relaxed">
                  Click <strong>Submit &amp; Auto-Score</strong> to run the deterministic evaluator.
                  Each submission logs an attempt, updates your breakdown, and saves your{' '}
                  <strong>Best Score</strong>.
                </p>
              </div>
            </div>
          </section>

          {/* Section 2: Arena Map */}
          <section
            id="task-1-map"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <CornerBrackets color="#059669" />
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#059669] font-bold mb-1">
                  <MapPin className="w-4 h-4" />
                  02 · Task 01 Official Arena Map
                </div>
                <h2 className="text-xl font-extrabold text-[#1C1917]">
                  Autonomous Line Follower Bot (PID)
                </h2>
              </div>
              <span className="rounded-lg bg-[#FAF7F2] border border-[#E5DDD0] px-3 py-1 text-xs font-mono text-[#57534E]">
                Total Path Length: <strong>{TASK1_TOTAL_LENGTH_M.toFixed(2)} m</strong>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-6 rounded-xl bg-[#F2EFE9] border border-[#D6CEC0] p-3">
                <svg viewBox="0 0 520 480" className="w-full h-auto block">
                  <polyline
                    fill="none"
                    stroke="#141312"
                    strokeWidth="7"
                    strokeLinejoin="round"
                    points={SVG_POINTS_STR}
                  />
                  <line
                    x1={SVG_START_TBAR[0][0]}
                    y1={SVG_START_TBAR[0][1]}
                    x2={SVG_START_TBAR[1][0]}
                    y2={SVG_START_TBAR[1][1]}
                    stroke="#141312"
                    strokeWidth="7"
                  />
                  <line
                    x1={SVG_END_TBAR[0][0]}
                    y1={SVG_END_TBAR[0][1]}
                    x2={SVG_END_TBAR[1][0]}
                    y2={SVG_END_TBAR[1][1]}
                    stroke="#141312"
                    strokeWidth="7"
                  />
                  <circle cx={SVG_START_LABEL[0]} cy={SVG_START_LABEL[1]} r="7" fill="#059669" />
                  <text
                    x={SVG_START_LABEL[0] + 12}
                    y={SVG_START_LABEL[1] - 10}
                    fontSize="12"
                    fontWeight="700"
                    fill="#059669"
                    fontFamily="monospace"
                  >
                    START T-BAR
                  </text>
                  <circle cx={SVG_END_LABEL[0]} cy={SVG_END_LABEL[1]} r="7" fill="#F26419" />
                  <text
                    x={SVG_END_LABEL[0] - 92}
                    y={SVG_END_LABEL[1] + 24}
                    fontSize="12"
                    fontWeight="700"
                    fill="#F26419"
                    fontFamily="monospace"
                  >
                    FINISH T-BAR
                  </text>
                </svg>
              </div>

              <div className="md:col-span-6 space-y-3 text-xs text-[#57534E] leading-relaxed">
                <p>
                  The official Task 01 course combines sweeping S-bends, an upper-right hairpin apex,
                  a mid-arena horizontal sweep, an obtuse lower-left corner bend, and a final crest
                  descending cleanly to the Finish T-bar.
                </p>
                <ul className="space-y-2 list-disc pl-4">
                  <li>
                    <strong>Line Geometry:</strong> {(LF_LINE_HALF_WIDTH * 200).toFixed(1)} cm wide
                    matte black electrical tape on high-contrast light floor.
                  </li>
                  <li>
                    <strong>Critical Zones:</strong> Two sharp directional bends demand an active{' '}
                    <strong>Derivative (D)</strong> term plus line-loss memory so the bot swings back
                    instead of overshooting.
                  </li>
                  <li>
                    <strong>Completion Rule:</strong> Robot must traverse smoothly from the Start
                    T-bar along the sequential centerline waypoints into the Finish T-bar within{' '}
                    <strong>{LF_MAX_EVAL_TIME_S} seconds</strong> without leaving the tape for more
                    than 1.2s continuously.
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Section 3: Robot & Sensor Specs */}
          <section
            id="hardware-specs"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F26419] font-bold mb-1">
              <Cpu className="w-4 h-4" />
              03 · Robot & Sensor Specifications
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917] mb-4">
              Differential-Drive Kinematics & 5-IR Bar
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-3.5">
                <div className="text-[10px] font-mono text-[#78716C] uppercase">Control Rate</div>
                <div className="text-base font-bold font-mono text-[#1C1917] mt-1">
                  50 Hz ({(LF_FRAME_DT * 1000).toFixed(0)} ms)
                </div>
                <div className="text-[#78716C] mt-1">10 internal physics substeps per frame</div>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-3.5">
                <div className="text-[10px] font-mono text-[#78716C] uppercase">Wheel Actuators</div>
                <div className="text-base font-bold font-mono text-[#1C1917] mt-1">
                  ±{LF_MAX_WHEEL_RAD_S} rad/s
                </div>
                <div className="text-[#78716C] mt-1">
                  Radius {(LF_WHEEL_RADIUS * 100).toFixed(1)} cm · Half-track{' '}
                  {(LF_HALF_TRACK * 100).toFixed(1)} cm
                </div>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-3.5">
                <div className="text-[10px] font-mono text-[#78716C] uppercase">Sensor Forward Mount</div>
                <div className="text-base font-bold font-mono text-[#1C1917] mt-1">
                  +{(LF_SENSOR_X_OFFSET * 100).toFixed(1)} cm ahead
                </div>
                <div className="text-[#78716C] mt-1">Measured from axle center along heading</div>
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-3.5">
                <div className="text-[10px] font-mono text-[#78716C] uppercase">Lateral Pitch</div>
                <div className="text-base font-bold font-mono text-[#1C1917] mt-1">
                  {(LF_SENSOR_Y_OFFSETS[0] * 100).toFixed(1)} .. {(LF_SENSOR_Y_OFFSETS[4] * 100).toFixed(1)} cm
                </div>
                <div className="text-[#78716C] mt-1">5 analog IR channels (0.0 .. 1.0)</div>
              </div>
            </div>
          </section>

          {/* Section 4: Python Bridge API */}
          <section
            id="python-api"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#2563eb] font-bold mb-1">
              <Sliders className="w-4 h-4" />
              04 · Python Bridge API
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917] mb-3">
              Controller Contract & Runtime Features
            </h2>
            <p className="text-sm text-[#57534E] mb-4">
              Your script must define{' '}
              <code className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#E5DDD0] font-mono text-xs text-[#1C1917]">
                compute_wheels(sensors, dt, state)
              </code>
              . It executes every 20 ms inside the ROBOLUTION Python engine.
            </p>

            <pre className="rounded-xl bg-[#1C1917] text-[#F5F5F4] p-4 text-xs font-mono overflow-x-auto leading-relaxed">
{`def compute_wheels(sensors, dt, state):
    # sensors : [S0, S1, S2, S3, S4] float list (0.0 = floor, 1.0 = centered on tape)
    #           S0 is far-left (+Y), S2 is center, S4 is far-right (-Y)
    # dt      : 0.02 (seconds per control tick)
    # state   : persistent Python dict across frames (store prev_error, integral, timers)

    # Available builtins & modules:
    #   import math   -> math.sin, cos, atan2, fabs, sqrt, pi ...
    #   abs, min, max, round, len, range, enumerate, zip, sum, int, float, bool
    #   print(...)    -> writes live telemetry lines into the Playground Serial Console

    return (left_rad_s, right_rad_s)  # tuple or list of 2 floats, clamped to [-60, +60]`}
            </pre>
          </section>

          {/* Section 5: PID Tuning Playbook */}
          <section
            id="pid-tuning"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#F26419] font-bold mb-1">
              <Gauge className="w-4 h-4" />
              05 · PID Tuning Playbook
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917] mb-3">
              Recommended Engineering Tuning Order
            </h2>

            <div className="space-y-3 text-xs text-[#57534E] leading-relaxed">
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <strong className="text-[#1C1917]">1. Start with Proportional Only (Ki = 0, Kd = 0):</strong>{' '}
                Pick a moderate <code className="font-mono text-[#1C1917]">base_speed</code> (12–16
                rad/s). Increase <code className="font-mono text-[#1C1917]">kp</code> until the bot
                follows gently curving bends with slight oscillation (typically{' '}
                <code className="font-mono text-[#1C1917]">kp</code> around 20–35).
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <strong className="text-[#1C1917]">2. Add Derivative Damping (Kd):</strong> Set{' '}
                <code className="font-mono text-[#1C1917]">derivative = (error - prev_error) / dt</code>{' '}
                or per-tick difference <code className="font-mono text-[#1C1917]">error - prev_error</code>.
                Derivative anticipates sudden line swings and stabilizes straightaway weaving, letting
                you safely raise speed!
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <strong className="text-[#1C1917]">3. Integral & Windup Guard (Ki):</strong> A small{' '}
                <code className="font-mono text-[#1C1917]">ki</code> trims steady drift on long curves.
                Always clamp <code className="font-mono text-[#1C1917]">integral = max(-2.0, min(2.0, integral + error * dt))</code>{' '}
                and reset when crossing zero or losing the tape.
              </div>
              <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-4">
                <strong className="text-[#1C1917]">4. Dynamic Corner Slowdown (Pro Tip):</strong> When{' '}
                <code className="font-mono text-[#1C1917]">abs(error)</code> spikes near the two
                acute turns, dynamically reduce throttle (e.g.{' '}
                <code className="font-mono text-[#1C1917]">speed = base_speed - k_slow * abs(error)</code>
                ) so the inner wheel brakes sharply into the turn!
              </div>
            </div>
          </section>

          {/* Section 6: Scoring Rubric */}
          <section
            id="scoring-rubric"
            className="relative rounded-2xl bg-white border border-[#E5DDD0] p-6 shadow-sm"
          >
            <CornerBrackets color="#F26419" />
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#059669] font-bold mb-1">
              <Trophy className="w-4 h-4" />
              06 · Official 100-Point Auto-Scoring Criteria
            </div>
            <h2 className="text-xl font-extrabold text-[#1C1917] mb-4">
              How Your Submission Score Is Calculated
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E5DDD0] text-[#78716C] font-mono uppercase">
                    <th className="py-2.5 pr-4">Criterion</th>
                    <th className="py-2.5 pr-4">Max Pts</th>
                    <th className="py-2.5">Measurement Basis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC] text-[#57534E]">
                  <tr>
                    <td className="py-3 pr-4 font-bold text-[#1C1917]">Track Completion</td>
                    <td className="py-3 pr-4 font-mono font-bold text-[#059669]">45 pts</td>
                    <td className="py-3">
                      Full 45 points upon reaching the Finish T-bar sequentially; partial progress
                      scores proportionally up to 38 pts.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-bold text-[#1C1917]">Line Tracking Accuracy</td>
                    <td className="py-3 pr-4 font-mono font-bold text-[#059669]">25 pts</td>
                    <td className="py-3">
                      Computed from Mean Absolute Error (MAE) distance from tape centerline.{' '}
                      <strong>≤ 0.8 cm</strong> MAE achieves full 25 pts.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-bold text-[#1C1917]">Lap Speed</td>
                    <td className="py-3 pr-4 font-mono font-bold text-[#059669]">15 pts</td>
                    <td className="py-3">
                      Awarded upon finishing the course. Completing in{' '}
                      <strong>≤ 15.0s</strong> earns full 15 pts; slower clean finishes scale down
                      toward 5.2 pts at the 50s cap.
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-4 font-bold text-[#1C1917]">Control Smoothness</td>
                    <td className="py-3 pr-4 font-mono font-bold text-[#059669]">15 pts</td>
                    <td className="py-3">
                      Rewards clean D-term damping with minimal high-frequency wheel command jitter
                      along straightaways and curve transitions.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-5 pt-4 border-t border-[#EFE8DC] flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#78716C]">
                Ready to write and test your controller?
              </span>
              <Link
                href="/playground"
                className="inline-flex items-center gap-2 rounded-xl bg-[#F26419] px-4 py-2 text-xs font-bold text-white hover:bg-[#d9530e] transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Launch ROBOLUTION Playground
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
