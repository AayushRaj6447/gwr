'use client';

import React from 'react';
import { Play } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import { HandwrittenNotesSection } from './HandwrittenNotesSection';

export type OtherModuleKey = 'kinematics' | 'processor-power' | 'image-processing';

interface NoteCardData {
  step: string;
  title: string;
  accent: '#F26419' | '#0D9488' | '#E53935';
  formulaOrSpec: string;
  summary: string;
  bullets: string[];
}

const MODULE_NOTES: Record<
  OtherModuleKey,
  {
    eyebrow: string;
    label: string;
    headingHighlight: string;
    description: string;
    cards: NoteCardData[];
  }
> = {
  kinematics: {
    eyebrow: 'KINEMATICS // STUDY NOTES & REFERENCE',
    label: 'Kinematics',
    headingHighlight: 'Motion',
    description:
      'Joint-space to Cartesian mapping, planar inverse kinematics, and differential-drive odometry equations.',
    cards: [
      {
        step: '01',
        title: 'Forward Kinematics (2-Link Planar Arm)',
        accent: '#0D9488',
        formulaOrSpec: 'x = L₁·cos(θ₁) + L₂·cos(θ₁ + θ₂),  y = L₁·sin(θ₁) + L₂·sin(θ₁ + θ₂)',
        summary:
          'Computes the exact end-effector position (x, y) from known joint angles (θ₁, θ₂) and rigid link lengths.',
        bullets: [
          'Workspace forms an annulus with outer radius L₁ + L₂ and inner radius |L₁ − L₂|.',
          'Always has a unique Cartesian solution for any given joint vector.',
        ],
      },
      {
        step: '02',
        title: 'Inverse Kinematics (Law of Cosines)',
        accent: '#F26419',
        formulaOrSpec: 'cos(θ₂) = (x² + y² − L₁² − L₂²) / (2·L₁·L₂)',
        summary:
          'Solves target joint angles from a desired (x, y) waypoint — essential for pick-and-place trajectories.',
        bullets: [
          'Yields two valid configurations inside workspace: elbow-up (+θ₂) and elbow-down (−θ₂).',
          'Targets outside reach must be clamped to workspace boundaries.',
        ],
      },
      {
        step: '03',
        title: 'Differential Drive Odometry',
        accent: '#E53935',
        formulaOrSpec: 'v = (v_R + v_L) / 2,   ω = (v_R − v_L) / W',
        summary:
          'Converts left/right wheel linear velocities across wheelbase W into chassis linear velocity v and yaw rate ω.',
        bullets: [
          'Instantaneous Center of Curvature (ICC) sits along the shared wheel axle.',
          'Encoder ticks integrate into pose (x, y, θ); fuse with IMU to reduce slip drift.',
        ],
      },
      {
        step: '04',
        title: 'Velocity Jacobian & Singularities',
        accent: '#0D9488',
        formulaOrSpec: '[ẋ, ẏ]ᵀ = J(θ) · [θ̇₁, θ̇₂]ᵀ',
        summary:
          'The Jacobian matrix maps joint angular speeds to Cartesian end-effector velocity and static torque balance.',
        bullets: [
          'Singularities occur when det(J) = 0 (arm fully stretched θ₂ = 0° or folded θ₂ = 180°).',
          'Near singularities, small Cartesian speeds demand huge joint velocities.',
        ],
      },
    ],
  },
  'processor-power': {
    eyebrow: 'PROCESSOR & POWER ARCHITECTURE // STUDY NOTES',
    label: 'Processor & Power Architecture',
    headingHighlight: 'Power',
    description:
      'Split MCU/SBC compute topologies, battery sizing, buck regulation, and H-bridge motor power stages.',
    cards: [
      {
        step: '01',
        title: 'Split Compute: Hard Real-Time MCU + SBC',
        accent: '#F26419',
        formulaOrSpec: 'SBC (Jetson / RPi) ⇄ UART / CAN ⇄ MCU (STM32 / ESP32)',
        summary:
          'Keep deterministic 1 kHz encoder interrupts, PWM generation, and PID loops on an MCU while the SBC runs vision & SLAM.',
        bullets: [
          'Linux scheduling jitter makes direct motor commutation on an SBC unreliable.',
          'Hardware watchdog on the MCU halts motors if SBC heartbeats time out.',
        ],
      },
      {
        step: '02',
        title: 'Synchronous Buck Converters vs LDOs',
        accent: '#0D9488',
        formulaOrSpec: 'P_loss(LDO) = (V_in − V_out) · I_load   vs   η_buck ≈ 90–95%',
        summary:
          'Stepping a 3S LiPo (11.1–12.6V) down to 5V at 2A wastes >15W in an LDO, whereas a buck regulator stays cool.',
        bullets: [
          'Use LDOs only for low-current, noise-sensitive analog/RF rails (< 150 mA).',
          'Add bulk electrolytic + ceramic decoupling caps near high-di/dt motor feeds.',
        ],
      },
      {
        step: '03',
        title: 'LiPo Chemistry & C-Rating Safety',
        accent: '#E53935',
        formulaOrSpec: 'I_max(cont) = Capacity(Ah) × C_rating',
        summary:
          'A 3S 5000 mAh 20C pack supplies up to 100A continuous; voltage spans 12.6V full to 9.9V cutoff (3.3V/cell).',
        bullets: [
          'Never discharge LiPo cells below 3.2V/cell under load.',
          'Size main XT60 fuse/breaker above peak stall draw and below wire ampacity.',
        ],
      },
      {
        step: '04',
        title: 'MOSFET H-Bridge & Flyback Protection',
        accent: '#F26419',
        formulaOrSpec: 'V_avg = Duty_Cycle × V_bus   (PWM @ 20–25 kHz)',
        summary:
          'MOSFET drivers (e.g., DRV8833, VNH5019) minimize R_ds(on) conduction loss and eliminate audible motor whine above 20 kHz.',
        bullets: [
          'Dead-time insertion prevents shoot-through shorts between high-side and low-side FETs.',
          'Common ground star-point prevents motor switching transients from resetting the MCU.',
        ],
      },
    ],
  },
  'image-processing': {
    eyebrow: 'IMAGE PROCESSING // STUDY NOTES & VISION PIPELINE',
    label: 'Image Processing',
    headingHighlight: 'Vision',
    description:
      'Color space segmentation, noise filtering, morphological cleanup, and centroid-driven visual servoing.',
    cards: [
      {
        step: '01',
        title: 'BGR vs HSV Color Space',
        accent: '#F26419',
        formulaOrSpec: 'H ∈ [0, 180],  S ∈ [0, 255],  V ∈ [0, 255]  (OpenCV 8-bit)',
        summary:
          'HSV separates chromatic Hue from illumination Value, making color-marker tracking robust under shadows.',
        bullets: [
          'Red wraps around 0°/180° in OpenCV Hue — combine two masks when tracking red targets.',
          'Set minimum Saturation & Value thresholds to reject white glare and dark noise.',
        ],
      },
      {
        step: '02',
        title: 'Spatial Filtering (Gaussian Blur)',
        accent: '#0D9488',
        formulaOrSpec: 'I_smooth = I * G_σ(k × k)   (odd kernel k = 3, 5, 7...)',
        summary:
          'Convolving with a Gaussian kernel suppresses high-frequency sensor grain before thresholding or Canny edge detection.',
        bullets: [
          'Larger kernels smooth more noise but blur thin line edges.',
          'Essential pre-step before gradient operators like Sobel or Canny.',
        ],
      },
      {
        step: '03',
        title: 'Morphological Opening & Closing',
        accent: '#E53935',
        formulaOrSpec: 'Open = Dilate(Erode(M)) ···· Close = Erode(Dilate(M))',
        summary:
          'Morphology cleans binary masks: Opening removes tiny background flecks; Closing fills interior holes in blobs.',
        bullets: [
          'Structuring element size controls the smallest feature preserved or removed.',
          'Runs fast enough for 60+ FPS on Raspberry Pi / Jetson.',
        ],
      },
      {
        step: '04',
        title: 'Contours, Moments & Visual Servoing',
        accent: '#0D9488',
        formulaOrSpec: 'c_x = M₁₀ / M₀₀,   e_steer = (FrameWidth / 2) − c_x',
        summary:
          'Extract the largest valid contour, compute its area M₀₀ and centroid (c_x, c_y), and feed lateral error into PID.',
        bullets: [
          'Filter contours by minimum area M₀₀ to ignore distant false positives.',
          'Apply perspective homography (bird’s-eye warp) for accurate metric lane offsets.',
        ],
      },
    ],
  },
};

export function ModuleNotesView({
  moduleKey,
  onOpenSimulation,
}: {
  moduleKey: OtherModuleKey;
  onOpenSimulation: () => void;
}) {
  const data = MODULE_NOTES[moduleKey];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
      <div className="max-w-6xl mx-auto space-y-5 pb-4">
        {/* Top Banner */}
        <div className="relative bg-[#221D19] border border-[#3A322B] rounded-2xl p-5 sm:p-6 text-[#F5F0E8] shadow-lg overflow-hidden">
          <CornerBrackets color="#F26419" />
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <span className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase text-[#F26419]">
                {data.eyebrow}
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                {data.label} —{' '}
                <span className="text-[#F26419] border-b-2 border-[#F26419]">
                  {data.headingHighlight}
                </span>{' '}
                Notes
              </h2>
              <p className="text-xs sm:text-sm text-[#A89F96] leading-relaxed">{data.description}</p>
            </div>

            <button
              type="button"
              onClick={onOpenSimulation}
              className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs sm:text-sm font-bold shadow-md transition active:scale-95 cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Open {data.label} Simulation
            </button>
          </div>
        </div>

        {/* Handwritten Notes & PPTs FIRST */}
        <HandwrittenNotesSection moduleKey={moduleKey} moduleLabel={data.label} />

        {/* Structured Reference Notes AFTER PPTs */}
        <div className="flex items-center justify-between pt-2 px-1">
          <span className="eyantra-mono text-xs font-bold tracking-[0.14em] uppercase text-[#57534E]">
            SECTION 02 // REFERENCE NOTES &amp; EQUATIONS
          </span>
        </div>

        {/* Structured Reference Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.cards.map((card) => (
            <article
              key={card.step}
              className="relative bg-white border border-[#E7E1D6] rounded-xl p-5 shadow-[0_4px_16px_rgba(28,25,23,0.04)] flex flex-col justify-between gap-3"
              style={{ borderTop: `3px solid ${card.accent}` }}
            >
              <div className="space-y-2.5">
                <span
                  className="inline-block eyantra-mono text-[10px] font-bold px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#E7E1D6]"
                  style={{ color: card.accent }}
                >
                  NOTE {card.step}
                </span>
                <h3 className="text-base font-extrabold text-[#1C1917]">{card.title}</h3>
                <div className="rounded-lg bg-[#221D19] text-[#F5F0E8] px-3 py-2 eyantra-mono text-[11px] font-semibold overflow-x-auto">
                  <span style={{ color: card.accent }}>{card.formulaOrSpec}</span>
                </div>
                <p className="text-xs sm:text-[13px] text-[#57534E] leading-relaxed">
                  {card.summary}
                </p>
              </div>
              <ul className="pt-2.5 border-t border-[#EFEAE1] space-y-1 text-xs text-[#57534E]">
                {card.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-2">
                    <span
                      className="mt-1.5 w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: card.accent }}
                      aria-hidden="true"
                    />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

