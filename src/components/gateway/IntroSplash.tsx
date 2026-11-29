'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { CornerBrackets } from './CornerBrackets';

interface IntroSplashProps {
  onComplete: () => void;
}

const TITLE_WORDS = ['GATEWAY', 'TO', 'ROBOTICS'];

export function IntroSplash({ onComplete }: IntroSplashProps) {
  const prefersReduced = useReducedMotion();
  const [exiting, setExiting] = useState(false);
  const [beamAngle, setBeamAngle] = useState(-12);
  const [statusLabel, setStatusLabel] = useState('INITIALIZING SERVO & SENSORS...');

  useEffect(() => {
    if (prefersReduced) {
      onComplete();
      return;
    }

    const t1 = window.setTimeout(() => {
      setBeamAngle(4.5);
      setStatusLabel('CALIBRATING PID LOOP · 120 Hz');
    }, 450);

    const t2 = window.setTimeout(() => {
      setBeamAngle(0);
      setStatusLabel('SYSTEM LOCKED · 0.0° BALANCED');
    }, 1050);

    const t3 = window.setTimeout(() => {
      setExiting(true);
    }, 1950);

    const t4 = window.setTimeout(() => {
      onComplete();
    }, 2400);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExiting(true);
        window.setTimeout(onComplete, 200);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(t4);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete, prefersReduced]);

  if (prefersReduced) return null;

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="Loading Gateway to Robotics 2"
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1, scale: exiting ? 1.02 : 1 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-50 eyantra-bg flex flex-col items-center justify-center p-6 overflow-hidden"
    >
      {/* Skip Intro Button */}
      <button
        type="button"
        onClick={() => {
          setExiting(true);
          window.setTimeout(onComplete, 180);
        }}
        className="absolute top-5 right-5 z-20 px-3 py-1.5 rounded-lg bg-white/90 hover:bg-white border border-[#DED7CB] eyantra-mono text-[11px] font-semibold text-[#57534E] hover:text-[#1C1917] shadow-sm transition cursor-pointer"
      >
        Skip Intro →
      </button>

      {/* Center Blueprint Calibration Frame */}
      <motion.div
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-3xl bg-white/95 backdrop-blur border border-[#E7E1D6] rounded-2xl p-7 sm:p-11 shadow-[0_20px_60px_rgba(28,25,23,0.1)] overflow-hidden"
      >
        <CornerBrackets color="#F26419" />

        {/* Horizontal Laser Plotter Scanline */}
        <motion.div
          aria-hidden="true"
          initial={{ y: -20, opacity: 0 }}
          animate={{ y: ['-10%', '115%'], opacity: [0, 0.85, 0.85, 0] }}
          transition={{ duration: 1.35, ease: 'easeInOut', delay: 0.1 }}
          className="pointer-events-none absolute left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#F26419] to-transparent shadow-[0_0_16px_rgba(242,100,25,0.75)]"
        />

        {/* Top Eyebrow */}
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.12 }}
          className="flex items-center justify-between gap-3 mb-6"
        >
          <span className="eyantra-mono text-[10px] sm:text-xs font-bold tracking-[0.18em] text-[#F26419] uppercase flex items-center gap-2">
            <span className="inline-block w-4 h-[2px] bg-[#F26419]" />
            ROBOLUTION // BIT MESRA
          </span>
          <span className="eyantra-mono text-[10px] px-2.5 py-0.5 rounded-full bg-[#221D19] text-[#F5F0E8] tracking-wider">
            MODULE SUITE v2.0
          </span>
        </motion.div>

        {/* Animated Main Title: GATEWAY TO ROBOTICS 2 */}
        <div className="flex flex-wrap items-baseline justify-center sm:justify-start gap-x-3.5 gap-y-2 py-2">
          {TITLE_WORDS.map((word, wIdx) => (
            <div key={word} className="inline-flex overflow-hidden">
              {word.split('').map((char, cIdx) => (
                <motion.span
                  key={`${word}-${cIdx}`}
                  initial={{ y: '115%', opacity: 0 }}
                  animate={{ y: '0%', opacity: 1 }}
                  transition={{
                    duration: 0.42,
                    delay: 0.16 + wIdx * 0.14 + cIdx * 0.028,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="inline-block text-3xl sm:text-5xl md:text-[3.4rem] font-black tracking-tight text-[#1C1917] leading-none"
                >
                  {char}
                </motion.span>
              ))}
            </div>
          ))}

          {/* Highlighted "2" with Red Underline Reveal */}
          <motion.div
            initial={{ scale: 0.4, opacity: 0, rotate: -12 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            transition={{
              type: 'spring',
              stiffness: 260,
              damping: 18,
              delay: 0.72,
            }}
            className="relative inline-flex items-baseline"
          >
            <span className="text-4xl sm:text-5xl md:text-[3.7rem] font-black text-[#E53935] leading-none">
              2
            </span>
            <motion.span
              aria-hidden="true"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.38, delay: 0.9, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: 'left center' }}
              className="absolute -bottom-1 left-0 right-0 h-[4px] rounded-full bg-[#E53935]"
            />
          </motion.div>
        </div>

        {/* Miniature Live Servo-Beam Calibration Widget */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.45 }}
          className="mt-7 rounded-xl bg-[#221D19] border border-[#3A322B] p-4 text-[#F5F0E8]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <span className="eyantra-mono text-[10px] sm:text-[11px] tracking-wider text-[#14B8A6] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#14B8A6] animate-pulse" />
              {statusLabel}
            </span>
            <span className="eyantra-mono text-[11px] font-bold text-[#F26419] tabular-nums">
              θ = {beamAngle > 0 ? `+${beamAngle.toFixed(1)}` : beamAngle.toFixed(1)}°
            </span>
          </div>

          {/* Animated SVG Mini Ball & Beam */}
          <div className="relative h-14 flex items-center justify-center">
            <svg viewBox="0 0 320 56" className="w-full max-w-[320px] h-14 overflow-visible" aria-hidden="true">
              {/* Base */}
              <rect x="70" y="48" width="180" height="5" rx="2.5" fill="#3A322B" />
              {/* Fulcrum */}
              <polygon points="154,30 166,30 172,48 148,48" fill="#574E46" />
              {/* Rotating Beam + Ball */}
              <g
                style={{
                  transform: `rotate(${beamAngle}deg)`,
                  transformOrigin: '160px 28px',
                  transition: 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <rect x="44" y="24" width="232" height="7" rx="3" fill="#D6CFC4" stroke="#574E46" strokeWidth="1" />
                <circle
                  cx={beamAngle === 0 ? 160 : beamAngle < 0 ? 118 : 186}
                  cy="17"
                  r="7"
                  fill="#F26419"
                  stroke="#FFF7ED"
                  strokeWidth="1.5"
                  style={{ transition: 'cx 520ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                />
              </g>
              <circle cx="160" cy="28" r="3" fill="#F26419" />
            </svg>
          </div>

          {/* Module Boot Pills */}
          <div className="mt-2 pt-2.5 border-t border-[#322B25] grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] eyantra-mono">
            {[
              { label: '01 CONTROL', delay: 0.55 },
              { label: '02 KINEMATICS', delay: 0.72 },
              { label: '03 POWER/MCU', delay: 0.88 },
              { label: '04 VISION', delay: 1.04 },
            ].map((mod) => (
              <motion.div
                key={mod.label}
                initial={{ opacity: 0.25 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.25, delay: mod.delay }}
                className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#181411] border border-[#322B25] text-[#F5F0E8]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#14B8A6]" />
                <span className="truncate">{mod.label}</span>
              </motion.div>
            ))}
          </div>
        </motion.div>
      </motion.div>
    </motion.div>
  );
}

