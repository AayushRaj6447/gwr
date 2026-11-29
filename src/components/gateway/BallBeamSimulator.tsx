'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { CornerBrackets } from './CornerBrackets';

// ============================================================================
// 1. LEVEL METADATA & CONSTANTS
// ============================================================================
const LEVELS = [
  {
    id: 1,
    eyebrow: 'LEVEL 01 OF 08',
    titleBefore: 'Manual ',
    titleHighlight: 'Balance',
    titleAfter: '',
    shortTitle: 'Manual Balance',
    tip: 'Use the slider, hold buttons, or ← / → keys to feel how unstable a rolling ball is.',
  },
  {
    id: 2,
    eyebrow: 'LEVEL 02 OF 08',
    titleBefore: 'Blind ',
    titleHighlight: 'Balance',
    titleAfter: '',
    shortTitle: 'Blind Balance',
    tip: 'The ball is invisible — try balancing with only a BALANCED / NOT BALANCED indicator.',
  },
  {
    id: 3,
    eyebrow: 'LEVEL 03 OF 08',
    titleBefore: 'Position & ',
    titleHighlight: 'Error',
    titleAfter: ' Loop',
    shortTitle: 'Circular Loop Sensor',
    tip: 'Motion alone is not enough — toggle Setpoint & Error to see what a controller truly needs.',
  },
  {
    id: 4,
    eyebrow: 'LEVEL 04 OF 08',
    titleBefore: 'Full Manual ',
    titleHighlight: 'Control',
    titleAfter: '',
    shortTitle: 'Full Manual Control',
    tip: 'Click or drag on the beam to move the target setpoint and watch the live oscilloscope.',
  },
  {
    id: 5,
    eyebrow: 'LEVEL 05 OF 08',
    titleBefore: 'Code It ',
    titleHighlight: 'Yourself',
    titleAfter: ' (if / else)',
    shortTitle: 'Code It Yourself',
    tip: 'Write simple if / else rules in JavaScript and observe why bang-bang control overshoots.',
  },
  {
    id: 6,
    eyebrow: 'LEVEL 06 OF 08',
    titleBefore: 'P-Only ',
    titleHighlight: 'Proportional',
    titleAfter: ' Tuning',
    shortTitle: 'P-Only Tuning',
    tip: 'Tilt proportionally to error (u = Kp × e) and see why a pure spring oscillates.',
  },
  {
    id: 7,
    eyebrow: 'LEVEL 07 OF 08',
    titleBefore: 'Adding ',
    titleHighlight: 'Derivative',
    titleAfter: ' Damping (P + D)',
    shortTitle: 'P + D Control',
    tip: 'Unlock Kd so velocity braking absorbs momentum and stops oscillations.',
  },
  {
    id: 8,
    eyebrow: 'LEVEL 08 OF 08',
    titleBefore: 'ROBOLUTION ',
    titleHighlight: 'PID',
    titleAfter: ' Control Lab',
    shortTitle: 'Full PID Control',
    tip: 'Enable Constant Tilt Bias (+3°) and tune Ki to eliminate steady-state error.',
  },
];

const PHYSICS = {
  g: 9.81,                // Gravity (m/s^2)
  sphereFactor: 5 / 7,    // Solid sphere rolling inertia factor
  damping: 0.08,          // Rolling friction damping (1/s)
  beamHalfM: 0.5,         // Beam spans -0.50 m to +0.50 m (-50 cm to +50 cm)
  ballRadiusM: 0.025,     // Ball radius (2.5 cm)
  restitution: 0.35,      // Elastic end-stop restitution
  maxAngleDeg: 20.0,      // Servo hard angle clamp (±20°)
  servoTau: 0.045,        // First-order servo lag time constant (s)
  servoMaxSlewDeg: 120.0, // Servo slew-rate limit (deg/s)
  biasDeg: 3.0,           // Constant mechanical tilt bias in Level 8 (+3°)
  fixedDt: 1 / 120,       // Sub-stepped RK4 timestep (120 Hz)
  balPosTolCm: 5.0,       // Balanced position tolerance (< 5 cm)
  balVelTolCmS: 4.0,      // Balanced velocity tolerance (< 4 cm/s)
  balHoldSec: 0.5,        // Must stay within tolerance for > 0.5 s
};

const SCOPE_WINDOW_SEC = 10.0;

const PID_PRESETS = {
  'well-tuned': { label: 'Well-Tuned', kp: 0.55, ki: 0.14, kd: 0.35 },
  underdamped: { label: 'Underdamped', kp: 0.95, ki: 0.18, kd: 0.12 },
  overdamped: { label: 'Overdamped', kp: 0.28, ki: 0.04, kd: 0.58 },
} as const;

type PresetKey = keyof typeof PID_PRESETS | 'custom';

const BOILERPLATE_CODE = `// Return desired beam angle in degrees (-20 to +20)
function control(pos, setpoint, vel, dt) {
  const error = setpoint - pos;
  if (error > 0) {
    return 8;   // tilt right
  } else {
    return -8;  // tilt left
  }
}`;

const DEADBAND_CODE = `// Deadband example: stop tilting near the target
// Still overshoots because of momentum (vel)!
function control(pos, setpoint, vel, dt) {
  const error = setpoint - pos;
  if (error > 3) {
    return 7;
  } else if (error < -3) {
    return -7;
  } else {
    return 0;   // deadband (±3 cm)
  }
}`;

type UserControlFn = (pos: number, setpoint: number, vel: number, dt: number) => number;

interface ScopeSample {
  t: number;
  pos: number;
  sp: number;
}

// ============================================================================
// 2. PURE HELPER UTILITIES
// ============================================================================
function clamp(val: number, min: number, max: number) {
  return Math.max(min, Math.min(max, val));
}

function formatSigned(val: number, decimals = 1) {
  const abs = Math.abs(val).toFixed(decimals);
  return `${val < -0.0001 ? '-' : '+'}${abs}`;
}

function compileUserController(source: string): UserControlFn {
  const factory = new Function(
    '"use strict";\n' +
      source +
      '\n;if (typeof control !== "function") { throw new Error("Define a function named control(pos, setpoint, vel, dt)."); }\nreturn control;'
  );
  const fn = factory() as UserControlFn;
  const dry = fn(0, 0, 0, 1 / 120);
  if (typeof dry !== 'number' || Number.isNaN(dry)) {
    throw new Error('control() must return a valid number in degrees.');
  }
  return fn;
}

// ============================================================================
// 3. REUSABLE UI SUB-COMPONENTS
// ============================================================================
function ContributionBar({
  label,
  valueDeg,
  colorHex,
  textClass,
}: {
  label: string;
  valueDeg: number;
  colorHex: string;
  textClass: string;
}) {
  const norm = clamp(valueDeg / PHYSICS.maxAngleDeg, -1, 1);
  const pct = Math.abs(norm) * 50;
  const left = norm >= 0 ? '50%' : `${50 - pct}%`;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between text-[11px] font-mono">
        <span className={`font-semibold ${textClass}`}>{label}</span>
        <span className="text-[#1C1917] tabular-nums font-medium">
          {formatSigned(valueDeg, 1)}°
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-[#F3EFE8] border border-[#E7E1D6] overflow-hidden">
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#C7BEB0]" />
        <div
          className="absolute top-0 bottom-0 rounded-full transition-all duration-75"
          style={{ left, width: `${pct}%`, backgroundColor: colorHex }}
        />
      </div>
    </div>
  );
}

// ============================================================================
// 4. MAIN BALL & BEAM SIMULATOR COMPONENT
// ============================================================================
export interface BallBeamSimulatorProps {
  className?: string;
  initialLevel?: number;
  headerLeftAction?: React.ReactNode;
}

function getDefaultGainsForLevel(lvl: number) {
  if (lvl === 6) return { kp: 0.5, ki: 0, kd: 0 };
  if (lvl === 7) return { kp: 0.55, ki: 0, kd: 0.3 };
  if (lvl === 8) return { kp: PID_PRESETS['well-tuned'].kp, ki: PID_PRESETS['well-tuned'].ki, kd: PID_PRESETS['well-tuned'].kd };
  return { kp: 0.5, ki: 0.14, kd: 0.32 };
}

export function BallBeamSimulator({
  className = 'h-full w-full',
  initialLevel = 1,
  headerLeftAction,
}: BallBeamSimulatorProps) {
  const startLevel = clamp(initialLevel, 1, 8);
  const startGains = getDefaultGainsForLevel(startLevel);
  const [level, setLevel] = useState(startLevel);

  // Level-specific interactive UI states
  const [manualAngle, setManualAngle] = useState(0);
  const [setpointCm, setSetpointCm] = useState(0);
  const [l2RevealCheat, setL2RevealCheat] = useState(false);
  const [l3ShowError, setL3ShowError] = useState(false);

  // Level 5 Code Editor state
  const [codeText, setCodeText] = useState(BOILERPLATE_CODE);
  const [codeError, setCodeError] = useState('');
  const [codeActive, setCodeActive] = useState(true);

  // Levels 6, 7, 8 PID gains & options
  const [kp, setKp] = useState(startGains.kp);
  const [ki, setKi] = useState(startGains.ki);
  const [kd, setKd] = useState(startGains.kd);
  const [activePreset, setActivePreset] = useState<PresetKey>('well-tuned');
  const [biasEnabled, setBiasEnabled] = useState(false);

  // Throttled live telemetry snapshot (~20Hz) for React DOM readouts
  const [hud, setHud] = useState({
    posCm: -20.0,
    velCmS: 0.0,
    angleDeg: 0.0,
    setpointCm: 0.0,
    errorCm: 20.0,
    balanced: false,
    balProgress: 0,
    termP: 0,
    termI: 0,
    termD: 0,
    codeOutDeg: 0,
  });

  // Canvas & Container Refs
  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const simWrapRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeWrapRef = useRef<HTMLDivElement | null>(null);
  const loopCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loopWrapRef = useRef<HTMLDivElement | null>(null);

  const simGeomRef = useRef({ w: 600, h: 320, pivotX: 300, pivotY: 185, pxPerM: 480 });
  const scopeHistoryRef = useRef<ScopeSample[]>([]);

  // Mutable 120Hz Physics & Control Engine State
  const simRef = useRef({
    level: startLevel,
    posM: -0.22,
    velMS: 0.0,
    phi: 0.0,
    angleDeg: 0.0,
    cmdAngleDeg: 0.0,
    manualAngleDeg: 0.0,
    setpointM: 0.0,
    l2RevealCheat: false,
    l3ShowError: false,
    biasEnabled: false,
    kp: startGains.kp,
    ki: startGains.ki,
    kd: startGains.kd,
    integralCmS: 0.0,
    prevPosCm: -22.0,
    filteredVelCmS: 0.0,
    termP: 0.0,
    termI: 0.0,
    termD: 0.0,
    userControlFn: null as UserControlFn | null,
    lastCodeOutDeg: 0.0,
    keys: { left: false, right: false },
    isDraggingBeam: false,
    balancedHoldSec: 0.0,
    isBalanced: false,
    time: 0.0,
    accumulator: 0.0,
  });

  const levelMeta = LEVELS[level - 1];
  const isManualLevel = level >= 1 && level <= 4;
  const canClickSetpoint = level >= 4;

  // ==========================================================================
  // 5. ACTIONS & HELPERS
  // ==========================================================================
  const resetBall = useCallback(() => {
    const s = simRef.current;
    s.posM = -0.22;
    s.velMS = 0.0;
    s.phi = 0.0;
    s.angleDeg = 0.0;
    s.cmdAngleDeg = 0.0;
    s.manualAngleDeg = 0.0;
    s.setpointM = 0.0;
    s.integralCmS = 0.0;
    s.prevPosCm = -22.0;
    s.filteredVelCmS = 0.0;
    s.termP = 0;
    s.termI = 0;
    s.termD = 0;
    s.balancedHoldSec = 0;
    s.isBalanced = false;
    s.time = 0.0;
    scopeHistoryRef.current = [];
    setManualAngle(0);
    setSetpointCm(0);
  }, []);

  const nudgeBall = useCallback((deltaVelCmS: number) => {
    simRef.current.velMS += deltaVelCmS / 100;
  }, []);

  const applyPreset = useCallback((key: keyof typeof PID_PRESETS, stepSetpoint = true) => {
    const p = PID_PRESETS[key];
    if (!p) return;
    setKp(p.kp);
    setKi(p.ki);
    setKd(p.kd);
    setActivePreset(key);
    const s = simRef.current;
    s.kp = p.kp;
    s.ki = p.ki;
    s.kd = p.kd;
    s.integralCmS = 0;

    if (stepSetpoint) {
      const posCm = s.posM * 100;
      const spCm = s.setpointM * 100;
      if (Math.abs(posCm - spCm) < 5 && Math.abs(s.velMS * 100) < 5) {
        const nextSp = spCm >= 0 ? -22 : 22;
        s.setpointM = nextSp / 100;
        setSetpointCm(nextSp);
      }
    }
  }, []);

  const handleRunCode = useCallback(
    (sourceToRun = codeText) => {
      try {
        const fn = compileUserController(sourceToRun);
        simRef.current.userControlFn = fn;
        setCodeError('');
        setCodeActive(true);
        resetBall();
      } catch (err) {
        setCodeError(err instanceof Error ? err.message : String(err));
        setCodeActive(false);
      }
    },
    [codeText, resetBall]
  );

  // ==========================================================================
  // 6. LEVEL SWITCH HANDLER & REF SYNCHRONIZATION
  // ==========================================================================
  const selectLevel = useCallback(
    (nextLevel: number) => {
      const clamped = clamp(nextLevel, 1, 8);
      const s = simRef.current;
      s.level = clamped;
      s.l2RevealCheat = false;
      s.l3ShowError = false;
      s.biasEnabled = false;
      setLevel(clamped);
      setL2RevealCheat(false);
      setL3ShowError(false);
      setBiasEnabled(false);

      if (clamped === 5) {
        try {
          s.userControlFn = compileUserController(codeText);
          setCodeError('');
          setCodeActive(true);
        } catch (err) {
          s.userControlFn = null;
          setCodeError(err instanceof Error ? err.message : String(err));
          setCodeActive(false);
        }
      } else if (clamped === 6 || clamped === 7) {
        const g = getDefaultGainsForLevel(clamped);
        s.kp = g.kp;
        s.ki = g.ki;
        s.kd = g.kd;
        setKp(g.kp);
        setKi(g.ki);
        setKd(g.kd);
      } else if (clamped === 8) {
        applyPreset('well-tuned', false);
      }

      resetBall();
    },
    [applyPreset, codeText, resetBall]
  );

  useEffect(() => {
    if (startLevel === 5 && !simRef.current.userControlFn) {
      try {
        simRef.current.userControlFn = compileUserController(BOILERPLATE_CODE);
      } catch {
        // Ignore if compilation fails
      }
    }
  }, [startLevel]);

  useEffect(() => {
    simRef.current.l2RevealCheat = l2RevealCheat;
  }, [l2RevealCheat]);

  useEffect(() => {
    simRef.current.l3ShowError = l3ShowError;
  }, [l3ShowError]);

  useEffect(() => {
    simRef.current.biasEnabled = biasEnabled;
  }, [biasEnabled]);

  // ==========================================================================
  // 7. KEYBOARD CONTROLS (ArrowLeft/Right in Manual Levels, R to Reset)
  // ==========================================================================
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT') return;

      const s = simRef.current;
      if (e.code === 'ArrowLeft') {
        if (s.level >= 1 && s.level <= 4) {
          e.preventDefault();
          s.keys.left = true;
        }
      } else if (e.code === 'ArrowRight') {
        if (s.level >= 1 && s.level <= 4) {
          e.preventDefault();
          s.keys.right = true;
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetBall();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft') simRef.current.keys.left = false;
      if (e.code === 'ArrowRight') simRef.current.keys.right = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [resetBall]);

  // ==========================================================================
  // 8. CANVAS RESIZING VIA ResizeObserver
  // ==========================================================================
  const resizeCanvasToWrap = useCallback(
    (canvas: HTMLCanvasElement | null, wrap: HTMLDivElement | null) => {
      if (!canvas || !wrap) return null;
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.max(1, Math.floor(rect.width * dpr));
      const targetH = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      return rect;
    },
    []
  );

  const syncAllCanvasSizes = useCallback(() => {
    const simRect = resizeCanvasToWrap(simCanvasRef.current, simWrapRef.current);
    if (simRect) {
      simGeomRef.current = {
        w: simRect.width,
        h: simRect.height,
        pivotX: simRect.width * 0.5,
        pivotY: simRect.height * 0.56,
        pxPerM: Math.min((simRect.width * 0.84) / 1.0, simRect.height * 1.45, 760),
      };
    }
    resizeCanvasToWrap(scopeCanvasRef.current, scopeWrapRef.current);
    resizeCanvasToWrap(loopCanvasRef.current, loopWrapRef.current);
  }, [resizeCanvasToWrap]);

  useEffect(() => {
    syncAllCanvasSizes();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncAllCanvasSizes) : null;
    if (ro) {
      if (simWrapRef.current) ro.observe(simWrapRef.current);
      if (scopeWrapRef.current) ro.observe(scopeWrapRef.current);
      if (loopWrapRef.current) ro.observe(loopWrapRef.current);
    } else {
      window.addEventListener('resize', syncAllCanvasSizes);
    }
    const rafId = requestAnimationFrame(syncAllCanvasSizes);
    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', syncAllCanvasSizes);
    };
  }, [level, syncAllCanvasSizes]);

  // ==========================================================================
  // 9. CORE PHYSICS LOOP + CANVAS RENDERERS (120Hz RK4 + 60fps Draw)
  // ==========================================================================
  useEffect(() => {
    let rafId = 0;
    let lastTs = 0;
    let lastHudSync = 0;

    function accelMS2(velMS: number, angleDeg: number, biasOn: boolean, lvl: number) {
      const thetaRad = (angleDeg * Math.PI) / 180;
      const biasA =
        lvl === 8 && biasOn
          ? PHYSICS.sphereFactor * PHYSICS.g * Math.sin((PHYSICS.biasDeg * Math.PI) / 180)
          : 0;
      return PHYSICS.sphereFactor * PHYSICS.g * Math.sin(thetaRad) - PHYSICS.damping * velMS + biasA;
    }

    function computeCommandDeg(s: typeof simRef.current, dt: number) {
      const posCm = s.posM * 100;
      const spCm = s.setpointM * 100;
      const velCmS = s.velMS * 100;
      const errorCm = spCm - posCm;

      if (s.level >= 1 && s.level <= 4) {
        const keyRate = 38.0;
        if (s.keys.left) {
          s.manualAngleDeg = clamp(s.manualAngleDeg - keyRate * dt, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);
        }
        if (s.keys.right) {
          s.manualAngleDeg = clamp(s.manualAngleDeg + keyRate * dt, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);
        }
        s.termP = 0;
        s.termI = 0;
        s.termD = 0;
        return s.manualAngleDeg;
      }

      if (s.level === 5) {
        s.termP = 0;
        s.termI = 0;
        s.termD = 0;
        if (typeof s.userControlFn === 'function') {
          try {
            const rawOut = s.userControlFn(posCm, spCm, velCmS, dt);
            if (typeof rawOut === 'number' && Number.isFinite(rawOut)) {
              s.lastCodeOutDeg = clamp(rawOut, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);
              return s.lastCodeOutDeg;
            }
          } catch (err) {
            s.userControlFn = null;
            setCodeError('Runtime error: ' + (err instanceof Error ? err.message : String(err)));
            setCodeActive(false);
          }
        }
        s.lastCodeOutDeg = 0;
        return 0;
      }

      const activeKp = s.kp;
      const activeKi = s.level === 8 ? s.ki : 0;
      const activeKd = s.level >= 7 ? s.kd : 0;

      const pTerm = activeKp * errorCm;

      const rawVel = (posCm - s.prevPosCm) / dt;
      s.filteredVelCmS = 0.22 * rawVel + 0.78 * s.filteredVelCmS;
      s.prevPosCm = posCm;
      const dTerm = -activeKd * s.filteredVelCmS;

      let iTerm = 0;
      if (activeKi > 0) {
        const tentativeI = s.integralCmS + errorCm * dt;
        const tentativeOut = pTerm + activeKi * tentativeI + dTerm;
        const maxA = PHYSICS.maxAngleDeg;
        if (
          Math.abs(tentativeOut) < maxA ||
          (tentativeOut > maxA && errorCm < 0) ||
          (tentativeOut < -maxA && errorCm > 0)
        ) {
          const maxInt = (maxA * 0.75) / Math.max(activeKi, 0.005);
          s.integralCmS = clamp(tentativeI, -maxInt, maxInt);
        }
        iTerm = activeKi * s.integralCmS;
      } else {
        s.integralCmS = 0;
      }

      s.termP = pTerm;
      s.termI = iTerm;
      s.termD = dTerm;

      return clamp(pTerm + iTerm + dTerm, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);
    }

    function stepPhysics(dt: number) {
      const s = simRef.current;

      s.cmdAngleDeg = clamp(computeCommandDeg(s, dt), -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);

      const desiredRate = (s.cmdAngleDeg - s.angleDeg) / PHYSICS.servoTau;
      const clampedRate = clamp(desiredRate, -PHYSICS.servoMaxSlewDeg, PHYSICS.servoMaxSlewDeg);
      const a0 = s.angleDeg;
      const a1 = clamp(s.angleDeg + clampedRate * dt, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);
      const aMid = 0.5 * (a0 + a1);

      const x0 = s.posM;
      const v0 = s.velMS;

      const k1x = v0;
      const k1v = accelMS2(v0, a0, s.biasEnabled, s.level);

      const k2x = v0 + 0.5 * dt * k1v;
      const k2v = accelMS2(v0 + 0.5 * dt * k1v, aMid, s.biasEnabled, s.level);

      const k3x = v0 + 0.5 * dt * k2v;
      const k3v = accelMS2(v0 + 0.5 * dt * k2v, aMid, s.biasEnabled, s.level);

      const k4x = v0 + dt * k3v;
      const k4v = accelMS2(v0 + dt * k3v, a1, s.biasEnabled, s.level);

      const nextX = x0 + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
      const nextV = v0 + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);

      s.phi += (nextX - x0) / PHYSICS.ballRadiusM;
      s.posM = nextX;
      s.velMS = nextV;
      s.angleDeg = a1;

      const limitM = PHYSICS.beamHalfM - PHYSICS.ballRadiusM * 0.4;
      if (s.posM > limitM) {
        s.posM = limitM;
        if (s.velMS > 0) {
          s.velMS = -s.velMS * PHYSICS.restitution;
          if (Math.abs(s.velMS) < 0.015) s.velMS = 0;
        }
      } else if (s.posM < -limitM) {
        s.posM = -limitM;
        if (s.velMS < 0) {
          s.velMS = -s.velMS * PHYSICS.restitution;
          if (Math.abs(s.velMS) < 0.015) s.velMS = 0;
        }
      }

      const errCm = Math.abs((s.setpointM - s.posM) * 100);
      const speedCmS = Math.abs(s.velMS * 100);
      if (errCm < PHYSICS.balPosTolCm && speedCmS < PHYSICS.balVelTolCmS) {
        s.balancedHoldSec = Math.min(s.balancedHoldSec + dt, PHYSICS.balHoldSec + 0.2);
      } else {
        s.balancedHoldSec = 0;
      }
      s.isBalanced = s.balancedHoldSec >= PHYSICS.balHoldSec;

      s.time += dt;
    }

    function drawSimCanvas() {
      const canvas = simCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { w, h, pivotX, pivotY, pxPerM } = simGeomRef.current;
      if (w <= 0 || h <= 0) return;

      const s = simRef.current;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.045)';
      ctx.lineWidth = 1;
      const step = 24;
      ctx.beginPath();
      for (let gx = pivotX % step; gx < w; gx += step) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = pivotY % step; gy < h; gy += step) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();

      const glow = ctx.createRadialGradient(pivotX, pivotY - 8, 8, pivotX, pivotY, Math.max(w, h) * 0.48);
      glow.addColorStop(0, 'rgba(242, 100, 25, 0.045)');
      glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();

      if (s.level === 8 && s.biasEnabled) {
        ctx.save();
        ctx.strokeStyle = 'rgba(242, 100, 25, 0.28)';
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        const windOffset = (s.time * 130) % 88;
        for (let r = 0; r < 4; r++) {
          const wy = pivotY - 90 + r * 36;
          for (let c = -1; c < Math.ceil(w / 88) + 1; c++) {
            const wx = c * 88 + windOffset + (r % 2) * 32;
            ctx.beginPath();
            ctx.moveTo(wx, wy);
            ctx.lineTo(wx + 26, wy);
            ctx.stroke();
          }
        }
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = '#F26419';
        ctx.textAlign = 'right';
        ctx.fillText('WIND / TILT BIAS (+3° RIGHT)', w - 14, 22);
        ctx.restore();
      }

      const beamPx = 1.0 * pxPerM;
      const halfBeam = beamPx / 2;
      const beamThick = clamp(pxPerM * 0.024, 11, 16);
      const ballR = clamp(PHYSICS.ballRadiusM * pxPerM, 10, 17);
      const baseY = Math.min(h - 18, pivotY + Math.max(66, pxPerM * 0.175));
      const thetaRad = (s.angleDeg * Math.PI) / 180;

      ctx.save();
      const baseW = halfBeam * 1.48;
      ctx.fillStyle = '#221D19';
      ctx.beginPath();
      ctx.roundRect(pivotX - baseW / 2, baseY, baseW, 10, 4);
      ctx.fill();

      ctx.fillStyle = '#F26419';
      ctx.fillRect(pivotX - 28, baseY, 56, 2.5);
      ctx.restore();

      const attachDist = halfBeam * 0.52;
      const cosT = Math.cos(thetaRad);
      const sinT = Math.sin(thetaRad);
      const pinX = pivotX + attachDist * cosT - (beamThick * 0.5 + 4) * sinT;
      const pinY = pivotY + attachDist * sinT + (beamThick * 0.5 + 4) * cosT;

      const servoX = pivotX + attachDist;
      const servoY = baseY - 20;
      const hornLen = Math.max(18, pxPerM * 0.05);
      const hornAngle = -Math.PI + thetaRad * 2.05;
      const hornTipX = servoX + Math.cos(hornAngle) * hornLen;
      const hornTipY = servoY + Math.sin(hornAngle) * hornLen;

      ctx.save();
      ctx.fillStyle = '#221D19';
      ctx.strokeStyle = '#574E46';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(servoX - 17, baseY - 36, 34, 36, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#14B8A6';
      ctx.beginPath();
      ctx.arc(servoX + 9, baseY - 29, 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#6B6259';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(hornTipX, hornTipY);
      ctx.lineTo(pinX, pinY);
      ctx.stroke();

      ctx.strokeStyle = '#F26419';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(servoX, servoY);
      ctx.lineTo(hornTipX, hornTipY);
      ctx.stroke();

      ctx.fillStyle = '#FAF7F2';
      ctx.strokeStyle = '#221D19';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(servoX, servoY, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(hornTipX, hornTipY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(pinX, pinY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      ctx.save();
      const fulcGrad = ctx.createLinearGradient(pivotX - 24, pivotY, pivotX + 24, baseY);
      fulcGrad.addColorStop(0, '#3D352F');
      fulcGrad.addColorStop(1, '#1C1917');
      ctx.fillStyle = fulcGrad;
      ctx.strokeStyle = '#574E46';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(pivotX - 9, pivotY + 3);
      ctx.lineTo(pivotX + 9, pivotY + 3);
      ctx.lineTo(pivotX + 24, baseY);
      ctx.lineTo(pivotX - 24, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(242, 100, 25, 0.35)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pivotX - halfBeam * 0.25, pivotY);
      ctx.lineTo(pivotX + halfBeam * 0.25, pivotY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(thetaRad);

      const beamGrad = ctx.createLinearGradient(0, -beamThick / 2, 0, beamThick / 2);
      beamGrad.addColorStop(0, '#F5F2EC');
      beamGrad.addColorStop(0.25, '#D6CFC4');
      beamGrad.addColorStop(0.75, '#B7AEA1');
      beamGrad.addColorStop(1, '#8C8377');

      ctx.fillStyle = beamGrad;
      ctx.strokeStyle = '#44403C';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.roundRect(-halfBeam, -beamThick / 2, beamPx, beamThick, 3);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-halfBeam + 4, -beamThick / 2 + 0.8);
      ctx.lineTo(halfBeam - 4, -beamThick / 2 + 0.8);
      ctx.stroke();

      const bumperW = 6;
      const bumperH = ballR * 1.1;
      ctx.fillStyle = '#221D19';
      ctx.strokeStyle = '#574E46';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-halfBeam, -beamThick / 2 - bumperH, bumperW, bumperH + 2, [2, 2, 0, 0]);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(halfBeam - bumperW, -beamThick / 2 - bumperH, bumperW, bumperH + 2, [2, 2, 0, 0]);
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let cm = -50; cm <= 50; cm += 5) {
        const tx = (cm / 100) * pxPerM;
        const isMajor = cm % 10 === 0;
        const isZero = cm === 0;
        const tickH = isZero ? beamThick * 0.78 : isMajor ? beamThick * 0.52 : beamThick * 0.28;

        ctx.strokeStyle = isZero ? '#F26419' : isMajor ? '#292524' : 'rgba(68, 64, 60, 0.45)';
        ctx.lineWidth = isZero ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(tx, -beamThick / 2);
        ctx.lineTo(tx, -beamThick / 2 + tickH);
        ctx.stroke();

        if (isMajor && Math.abs(cm) <= 40 && s.level !== 2) {
          ctx.fillStyle = isZero ? '#F26419' : '#57534E';
          ctx.fillText(cm === 0 ? '0' : `${cm}`, tx, beamThick / 2 + 5);
        }
      }

      if (s.level >= 4) {
        const targetPx = s.setpointM * pxPerM;
        const tolPx = (PHYSICS.balPosTolCm / 100) * pxPerM;

        ctx.save();
        ctx.fillStyle = s.isBalanced ? 'rgba(13, 148, 136, 0.28)' : 'rgba(242, 100, 25, 0.18)';
        ctx.fillRect(targetPx - tolPx, -beamThick / 2 - 2.5, tolPx * 2, 5);

        ctx.strokeStyle = 'rgba(13, 148, 136, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(targetPx, -beamThick / 2 - ballR * 2.75);
        ctx.lineTo(targetPx, -beamThick / 2);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#0D9488';
        ctx.beginPath();
        ctx.moveTo(targetPx, -beamThick / 2 - ballR * 2.5);
        ctx.lineTo(targetPx - 6.5, -beamThick / 2 - ballR * 2.5 - 9);
        ctx.lineTo(targetPx + 6.5, -beamThick / 2 - ballR * 2.5 - 9);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const showBall = s.level !== 3 && (s.level !== 2 || s.l2RevealCheat);

      if (showBall) {
        const ballX = s.posM * pxPerM;
        const ballY = -beamThick / 2 - ballR;

        ctx.save();
        ctx.fillStyle = 'rgba(28, 25, 23, 0.25)';
        ctx.beginPath();
        ctx.ellipse(ballX, -beamThick / 2, ballR * 0.9, 2.8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.save();
        ctx.translate(ballX, ballY);

        const sphereGrad = ctx.createRadialGradient(
          -ballR * 0.34,
          -ballR * 0.36,
          ballR * 0.08,
          0,
          0,
          ballR
        );
        sphereGrad.addColorStop(0, '#FFFFFF');
        sphereGrad.addColorStop(0.28, '#E7E5E4');
        sphereGrad.addColorStop(0.7, '#57534E');
        sphereGrad.addColorStop(1, '#1C1917');

        ctx.fillStyle = sphereGrad;
        ctx.beginPath();
        ctx.arc(0, 0, ballR, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = s.isBalanced ? '#0D9488' : '#292524';
        ctx.lineWidth = s.isBalanced ? 2 : 1.2;
        ctx.stroke();

        ctx.rotate(s.phi);
        ctx.strokeStyle = '#F26419';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(-ballR * 0.68, 0);
        ctx.lineTo(ballR * 0.68, 0);
        ctx.stroke();

        ctx.fillStyle = '#F26419';
        ctx.beginPath();
        ctx.arc(ballR * 0.56, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = 'rgba(87, 83, 78, 0.45)';
        ctx.textAlign = 'center';
        ctx.fillText('BALL INVISIBLE', 0, -beamThick / 2 - 20);
        ctx.restore();
      }

      ctx.fillStyle = '#FAF7F2';
      ctx.strokeStyle = '#F26419';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#221D19';
      ctx.beginPath();
      ctx.arc(0, 0, 2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawLoopCanvas() {
      const s = simRef.current;
      if (s.level !== 3) return;
      const canvas = loopCanvasRef.current;
      const wrap = loopWrapRef.current;
      if (!canvas || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w <= 0 || h <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.5;
      const radius = Math.min(w, h) * 0.36;

      const posToRad = (cm: number) => -Math.PI / 2 + (cm / 50.0) * Math.PI * 0.92;
      const posCm = s.posM * 100;
      const spCm = s.setpointM * 100;
      const ballAngle = posToRad(posCm);
      const spAngle = posToRad(spCm);

      ctx.save();
      ctx.strokeStyle = 'rgba(245, 240, 232, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - radius - 14, cy);
      ctx.lineTo(cx + radius + 14, cy);
      ctx.moveTo(cx, cy - radius - 14);
      ctx.lineTo(cx, cy + radius + 14);
      ctx.stroke();

      ctx.strokeStyle = '#3A322B';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(245, 240, 232, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        ctx.strokeStyle = 'rgba(245, 240, 232, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * (radius - 11), cy + Math.sin(a) * (radius - 11));
        ctx.lineTo(cx + Math.cos(a) * (radius - 6), cy + Math.sin(a) * (radius - 6));
        ctx.stroke();
      }

      if (s.l3ShowError) {
        const anticlockwise = ballAngle > spAngle;
        ctx.save();
        ctx.strokeStyle = '#E53935';
        ctx.lineWidth = 7;
        ctx.shadowColor = 'rgba(229, 57, 53, 0.85)';
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, ballAngle, spAngle, anticlockwise);
        ctx.stroke();
        ctx.restore();

        const sx = cx + Math.cos(spAngle) * radius;
        const sy = cy + Math.sin(spAngle) * radius;
        ctx.save();
        ctx.strokeStyle = 'rgba(20, 184, 166, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(sx, sy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#14B8A6';
        ctx.shadowColor = 'rgba(20, 184, 166, 0.9)';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.shadowBlur = 0;
        ctx.font = '700 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = '#5EEAD4';
        ctx.textAlign = 'center';
        ctx.fillText('SETPOINT', sx, sy - 13);
        ctx.restore();

        const err = spCm - posCm;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = '#A89F96';
        ctx.fillText('ERROR', cx, cy - 10);
        ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = Math.abs(err) < PHYSICS.balPosTolCm ? '#14B8A6' : '#F87171';
        ctx.fillText(`${formatSigned(err, 1)} cm`, cx, cy + 12);
        ctx.restore();
      } else {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = '#A89F96';
        ctx.fillText('MOTION ONLY', cx, cy - 4);
        ctx.font = '400 10px Inter, system-ui, sans-serif';
        ctx.fillStyle = '#78716C';
        ctx.fillText('Where is the target?', cx, cy + 12);
        ctx.restore();
      }

      const bx = cx + Math.cos(ballAngle) * radius;
      const by = cy + Math.sin(ballAngle) * radius;
      ctx.save();
      ctx.fillStyle = '#F26419';
      ctx.shadowColor = 'rgba(242, 100, 25, 0.95)';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      ctx.arc(bx, by, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFF7ED';
      ctx.beginPath();
      ctx.arc(bx, by, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    function drawScopeCanvas() {
      const s = simRef.current;
      if (s.level < 4) return;
      const canvas = scopeCanvasRef.current;
      const wrap = scopeWrapRef.current;
      if (!canvas || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (w <= 0 || h <= 0) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, w, h);

      const padLeft = 36;
      const padRight = 12;
      const padTop = 10;
      const padBottom = 18;
      const plotW = Math.max(10, w - padLeft - padRight);
      const plotH = Math.max(10, h - padTop - padBottom);
      const yMax = 50;

      const valToY = (cm: number) => padTop + plotH * (0.5 - clamp(cm, -yMax, yMax) / (2 * yMax));

      ctx.font = '500 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      for (const cm of [40, 20, 0, -20, -40]) {
        const y = valToY(cm);
        ctx.strokeStyle = cm === 0 ? 'rgba(245, 240, 232, 0.25)' : 'rgba(245, 240, 232, 0.06)';
        ctx.lineWidth = cm === 0 ? 1.1 : 1;
        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(w - padRight, y);
        ctx.stroke();

        ctx.fillStyle = cm === 0 ? '#F5F0E8' : '#8C8279';
        ctx.fillText(cm > 0 ? `+${cm}` : `${cm}`, padLeft - 6, y);
      }

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let sec = 0; sec <= SCOPE_WINDOW_SEC; sec += 2) {
        const x = padLeft + (sec / SCOPE_WINDOW_SEC) * plotW;
        ctx.strokeStyle = 'rgba(245, 240, 232, 0.05)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.stroke();

        ctx.fillStyle = '#8C8279';
        ctx.fillText(sec === SCOPE_WINDOW_SEC ? 'now' : `-${SCOPE_WINDOW_SEC - sec}s`, x, padTop + plotH + 4);
      }

      const hist = scopeHistoryRef.current;
      if (hist.length < 2) return;

      const tNow = s.time;
      const tStart = tNow - SCOPE_WINDOW_SEC;
      const timeToX = (t: number) => padLeft + ((t - tStart) / SCOPE_WINDOW_SEC) * plotW;

      ctx.save();
      ctx.beginPath();
      ctx.rect(padLeft, padTop - 2, plotW, plotH + 4);
      ctx.clip();

      ctx.strokeStyle = '#14B8A6';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < hist.length; i++) {
        const pt = hist[i];
        if (pt.t < tStart - 0.1) continue;
        const px = timeToX(pt.t);
        const py = valToY(pt.sp);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = '#F26419';
      ctx.lineWidth = 2.2;
      ctx.shadowColor = 'rgba(242, 100, 25, 0.6)';
      ctx.shadowBlur = 7;
      ctx.beginPath();
      started = false;
      let lastX = padLeft;
      let lastY = valToY(0);
      for (let i = 0; i < hist.length; i++) {
        const pt = hist[i];
        if (pt.t < tStart - 0.1) continue;
        const px = timeToX(pt.t);
        const py = valToY(pt.pos);
        if (!started) {
          ctx.moveTo(px, py);
          started = true;
        } else {
          ctx.lineTo(px, py);
        }
        lastX = px;
        lastY = py;
      }
      ctx.stroke();

      ctx.fillStyle = '#FFF7ED';
      ctx.beginPath();
      ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    function loop(ts: number) {
      if (!lastTs) lastTs = ts;
      const frameDt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;

      const s = simRef.current;
      s.accumulator += frameDt;
      while (s.accumulator >= PHYSICS.fixedDt) {
        stepPhysics(PHYSICS.fixedDt);
        s.accumulator -= PHYSICS.fixedDt;
      }

      const hist = scopeHistoryRef.current;
      hist.push({ t: s.time, pos: s.posM * 100, sp: s.setpointM * 100 });
      const cutoff = s.time - SCOPE_WINDOW_SEC - 0.4;
      while (hist.length > 0 && hist[0].t < cutoff) hist.shift();

      drawSimCanvas();
      drawLoopCanvas();
      drawScopeCanvas();

      if (s.keys.left || s.keys.right) {
        setManualAngle(Number(s.manualAngleDeg.toFixed(1)));
      }

      if (ts - lastHudSync > 50) {
        lastHudSync = ts;
        const posCm = s.posM * 100;
        const spCm = s.setpointM * 100;
        setHud({
          posCm,
          velCmS: s.velMS * 100,
          angleDeg: s.angleDeg,
          setpointCm: spCm,
          errorCm: spCm - posCm,
          balanced: s.isBalanced,
          balProgress: clamp(s.balancedHoldSec / PHYSICS.balHoldSec, 0, 1),
          termP: s.termP,
          termI: s.termI,
          termD: s.termD,
          codeOutDeg: s.lastCodeOutDeg,
        });
      }

      rafId = requestAnimationFrame(loop);
    }

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // ==========================================================================
  // 10. POINTER HANDLERS FOR DRAGGING SETPOINT ON BEAM (Levels 4–8)
  // ==========================================================================
  const updateSetpointFromPointer = (clientX: number, clientY: number) => {
    if (!canClickSetpoint || !simCanvasRef.current) return;
    const rect = simCanvasRef.current.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const { pivotX, pivotY, pxPerM } = simGeomRef.current;
    const thetaRad = (simRef.current.angleDeg * Math.PI) / 180;
    const dx = px - pivotX;
    const dy = py - pivotY;
    const alongM = (dx * Math.cos(thetaRad) + dy * Math.sin(thetaRad)) / pxPerM;
    const cm = clamp(Math.round(alongM * 100 * 2) / 2, -40, 40);
    simRef.current.setpointM = cm / 100;
    setSetpointCm(cm);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canClickSetpoint) return;
    simRef.current.isDraggingBeam = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateSetpointFromPointer(e.clientX, e.clientY);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!simRef.current.isDraggingBeam) return;
    updateSetpointFromPointer(e.clientX, e.clientY);
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (simRef.current.isDraggingBeam) {
      simRef.current.isDraggingBeam = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture already released
      }
    }
  };

  // ==========================================================================
  // 11. REUSABLE RENDER BLOCKS
  // ==========================================================================
  const renderTelemetryStrip = () => (
    <div className="relative shrink-0 bg-white border border-[#E7E1D6] rounded-xl shadow-[0_2px_10px_rgba(28,25,23,0.04)] grid grid-cols-4 divide-x divide-[#EFEAE1] px-2 py-1.5">
      <CornerBrackets color="#F26419" />
      <div className="px-2 flex flex-col">
        <span className="text-[9px] font-mono uppercase tracking-wider text-[#78716C]">Position</span>
        <span className="text-sm font-mono font-bold text-[#1C1917] tabular-nums">
          {formatSigned(hud.posCm, 1)} <span className="text-[10px] font-normal text-[#78716C]">cm</span>
        </span>
      </div>
      <div className="px-2 flex flex-col">
        <span className="text-[9px] font-mono uppercase tracking-wider text-[#78716C]">Velocity</span>
        <span className="text-sm font-mono font-bold text-[#1C1917] tabular-nums">
          {formatSigned(hud.velCmS, 1)} <span className="text-[10px] font-normal text-[#78716C]">cm/s</span>
        </span>
      </div>
      <div className="px-2 flex flex-col">
        <span className="text-[9px] font-mono uppercase tracking-wider text-[#78716C]">Beam Angle</span>
        <span className="text-sm font-mono font-bold text-[#F26419] tabular-nums">
          {formatSigned(hud.angleDeg, 1)}
          <span className="text-[10px] font-normal text-[#78716C]">°</span>
        </span>
      </div>
      <div className="px-2 flex flex-col">
        <span className="text-[9px] font-mono uppercase tracking-wider text-[#78716C]">Error (SP−Pos)</span>
        <span
          className={`text-sm font-mono font-bold tabular-nums ${
            Math.abs(hud.errorCm) < PHYSICS.balPosTolCm ? 'text-[#0D9488]' : 'text-[#E53935]'
          }`}
        >
          {formatSigned(hud.errorCm, 1)} <span className="text-[10px] font-normal text-[#78716C]">cm</span>
        </span>
      </div>
    </div>
  );

  const renderOscilloscope = (heightClass = 'h-[135px] xl:h-[155px]') => (
    <div
      className={`shrink-0 ${heightClass} bg-[#221D19] border border-[#3A322B] rounded-xl overflow-hidden flex flex-col shadow-md`}
    >
      <div className="px-3 py-1.5 border-b border-[#3A322B] flex items-center justify-between text-[10px] font-mono">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-[#F26419]" />
          <span className="text-[#F5F0E8] font-semibold tracking-wider uppercase">Oscilloscope</span>
          <span className="text-[#8C8279] hidden sm:inline">10s rolling · ±50 cm</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1.5 text-[#F5F0E8]">
            <span className="w-3 h-0.5 bg-[#F26419]" />
            Ball
          </span>
          <span className="flex items-center gap-1.5 text-[#F5F0E8]">
            <span className="w-3 border-t-2 border-dashed border-[#14B8A6]" />
            Setpoint
          </span>
        </div>
      </div>
      <div ref={scopeWrapRef} className="flex-1 min-h-0 w-full">
        <canvas ref={scopeCanvasRef} className="w-full h-full block" />
      </div>
    </div>
  );

  const renderManualControlBar = (includeQuickActions = false) => (
    <div className="shrink-0 bg-white border border-[#E7E1D6] rounded-xl px-3 py-2 shadow-[0_2px_10px_rgba(28,25,23,0.04)] flex flex-wrap items-center gap-2.5 sm:gap-3.5">
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            simRef.current.keys.left = true;
          }}
          onPointerUp={() => (simRef.current.keys.left = false)}
          onPointerLeave={() => (simRef.current.keys.left = false)}
          onPointerCancel={() => (simRef.current.keys.left = false)}
          className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-semibold text-[#1C1917] active:scale-95 transition select-none cursor-pointer"
        >
          ◀ Tilt Left
        </button>
        <button
          type="button"
          onClick={() => {
            simRef.current.manualAngleDeg = 0;
            setManualAngle(0);
          }}
          className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-bold text-[#F26419] active:scale-95 transition cursor-pointer"
        >
          0°
        </button>
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault();
            simRef.current.keys.right = true;
          }}
          onPointerUp={() => (simRef.current.keys.right = false)}
          onPointerLeave={() => (simRef.current.keys.right = false)}
          onPointerCancel={() => (simRef.current.keys.right = false)}
          className="px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-semibold text-[#1C1917] active:scale-95 transition select-none cursor-pointer"
        >
          Tilt Right ▶
        </button>
      </div>

      <div className="flex-1 min-w-[140px] flex items-center gap-2.5">
        <span className="text-[10px] font-mono text-[#78716C] shrink-0">-20°</span>
        <input
          type="range"
          aria-label="Manual beam tilt angle in degrees"
          min="-20"
          max="20"
          step="0.2"
          value={manualAngle}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            simRef.current.manualAngleDeg = v;
            setManualAngle(v);
          }}
          className="eyantra-slider flex-1"
        />
        <span className="text-[10px] font-mono text-[#78716C] shrink-0">+20°</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <span className="px-2 py-1 rounded-md bg-[#FAF7F2] border border-[#E7E1D6] font-mono text-xs font-bold text-[#F26419] tabular-nums min-w-[58px] text-center">
          {formatSigned(manualAngle, 1)}°
        </span>
        <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono text-[#78716C]">
          <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] text-[#1C1917]">←</kbd>
          <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] text-[#1C1917]">→</kbd>
        </span>
        {includeQuickActions && (
          <>
            <div className="h-4 w-px bg-[#E7E1D6] hidden sm:block" />
            <button
              type="button"
              onClick={() => nudgeBall(-42)}
              className="px-2 py-1 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono text-[#1C1917] active:scale-95 transition cursor-pointer"
            >
              Nudge ←
            </button>
            <button
              type="button"
              onClick={() => nudgeBall(42)}
              className="px-2 py-1 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono text-[#1C1917] active:scale-95 transition cursor-pointer"
            >
              Nudge →
            </button>
            <button
              type="button"
              onClick={resetBall}
              className="px-2.5 py-1 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-[11px] font-semibold text-white active:scale-95 transition cursor-pointer"
            >
              Reset
            </button>
          </>
        )}
      </div>
    </div>
  );

  const renderSimViewportCard = () => (
    <div className="relative flex-1 min-h-0 bg-white border border-[#E7E1D6] rounded-xl shadow-[0_4px_18px_rgba(28,25,23,0.05)] overflow-hidden flex flex-col">
      <CornerBrackets color="#F26419" />

      <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex items-center gap-2">
        <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2]/90 border border-[#E7E1D6] text-[10px] font-mono font-semibold text-[#57534E]">
          {isManualLevel ? 'MANUAL SERVO' : level === 5 ? 'JS CODE LOOP (120 Hz)' : 'CLOSED-LOOP PID'}
        </span>
        {canClickSetpoint && (
          <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[#FAF7F2]/90 border border-[#E7E1D6] text-[10px] text-[#78716C]">
            Click or drag on beam to move setpoint
          </span>
        )}
      </div>

      {level === 2 && (
        <div className="absolute top-3 right-3 z-20 w-60 sm:w-64 bg-white/95 backdrop-blur border border-[#E7E1D6] rounded-xl p-3.5 shadow-[0_6px_24px_rgba(28,25,23,0.1)]">
          <CornerBrackets color={hud.balanced ? '#0D9488' : '#E53935'} />
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-semibold uppercase tracking-widest text-[#78716C]">
              Balance Sensor
            </span>
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                hud.balanced ? 'bg-[#0D9488]' : 'bg-[#E53935]'
              }`}
            />
          </div>

          <div className="mt-2 flex items-center gap-2">
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono font-bold tracking-wide ${
                hud.balanced
                  ? 'bg-[#0D9488]/12 text-[#0D9488] border border-[#0D9488]/30'
                  : 'bg-[#E53935]/10 text-[#E53935] border border-[#E53935]/30'
              }`}
            >
              {hud.balanced ? '✓ BALANCED' : '✕ NOT BALANCED'}
            </span>
          </div>

          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F3EFE8] overflow-hidden">
            <div
              className="h-full bg-[#0D9488] transition-all duration-75"
              style={{ width: `${Math.round(hud.balProgress * 100)}%` }}
            />
          </div>

          <p className="mt-1.5 text-[11px] text-[#57534E] leading-snug">
            Hold within ±5 cm for 0.5 s without seeing the ball.
          </p>

          <button
            type="button"
            onClick={() => setL2RevealCheat((v) => !v)}
            className="mt-2.5 w-full py-1.5 px-3 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] text-xs font-semibold text-[#1C1917] transition active:scale-95 cursor-pointer"
          >
            {l2RevealCheat ? 'Hide Ball Again' : 'Reveal Ball (Cheat)'}
          </button>
        </div>
      )}

      <div
        ref={simWrapRef}
        className={`flex-1 min-h-0 w-full ${canClickSetpoint ? 'cursor-crosshair' : ''}`}
      >
        <canvas
          ref={simCanvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="w-full h-full block touch-none"
        />
      </div>
    </div>
  );

  // ==========================================================================
  // 12. MAIN RENDER
  // ==========================================================================
  const prevLevelMeta = level > 1 ? LEVELS[level - 2] : null;
  const nextLevelMeta = level < 8 ? LEVELS[level] : null;
  const totalPidCmd = clamp(hud.termP + hud.termI + hud.termD, -PHYSICS.maxAngleDeg, PHYSICS.maxAngleDeg);

  return (
    <div className={`eyantra-bg ${className} overflow-hidden flex flex-col text-[#1C1917] select-none`}>
      {/* COMPACT SIMULATOR HEADER */}
      <header className="h-[54px] shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {headerLeftAction}
          <div className="flex flex-col leading-tight min-w-0">
            <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-[#F26419] uppercase flex items-center gap-1.5">
              <span className="inline-block w-3 h-[2px] bg-[#F26419]" />
              {levelMeta.eyebrow}
            </span>
            <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1C1917] truncate">
              {levelMeta.titleBefore}
              <span className="text-[#E53935] border-b-[3px] border-[#E53935] pb-[1px]">
                {levelMeta.titleHighlight}
              </span>
              {levelMeta.titleAfter}
            </h2>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E7E1D6] text-xs text-[#57534E] max-w-[420px] truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[#F26419] shrink-0" />
            <span className="truncate">{levelMeta.tip}</span>
          </div>

          {level !== 1 && level !== 2 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => nudgeBall(-42)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
              >
                Nudge ←
              </button>
              <button
                type="button"
                onClick={() => nudgeBall(42)}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
              >
                Nudge →
              </button>
              <button
                type="button"
                onClick={resetBall}
                aria-label="Reset Ball (R)"
                className="px-3 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-[11px] font-semibold text-white active:scale-95 transition cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}

          {level === 2 && (
            <button
              type="button"
              onClick={resetBall}
              aria-label="Reset Ball (R)"
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </header>

      {/* MIDDLE ROW: LEFT PREV RAIL | CENTER WORKSPACE | RIGHT NEXT RAIL */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden">
        <aside className="w-12 sm:w-14 shrink-0 border-r border-[#E7E1D6] bg-white/60 flex items-center justify-center p-1.5">
          <button
            type="button"
            disabled={!prevLevelMeta}
            onClick={() => selectLevel(Math.max(1, level - 1))}
            aria-label={
              prevLevelMeta ? `Previous: Level ${prevLevelMeta.id} — ${prevLevelMeta.shortTitle}` : 'First Level'
            }
            className="group relative w-full h-40 max-h-[60%] rounded-xl border border-[#DED7CB] bg-white hover:border-[#F26419] hover:bg-[#FFF7ED] disabled:opacity-30 disabled:pointer-events-none shadow-sm flex flex-col items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
          >
            <span className="text-2xl leading-none font-bold text-[#1C1917] group-hover:text-[#F26419] transition">
              ‹
            </span>
            <span className="text-[9px] font-mono font-bold tracking-widest text-[#78716C] group-hover:text-[#F26419]">
              PREV
            </span>
            {prevLevelMeta && (
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 z-40 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#221D19] text-[#F5F0E8] text-[11px] font-medium shadow-lg">
                L{prevLevelMeta.id}: {prevLevelMeta.shortTitle}
              </span>
            )}
          </button>
        </aside>

        <main className="flex-1 min-h-0 overflow-hidden p-2.5 sm:p-3 flex flex-col gap-2.5">
          {level === 1 && (
            <>
              {renderSimViewportCard()}
              {renderManualControlBar(true)}
            </>
          )}

          {level === 2 && (
            <>
              {renderSimViewportCard()}
              {renderManualControlBar(false)}
            </>
          )}

          {level === 3 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-8 min-h-0 flex flex-col gap-2.5">
                {renderSimViewportCard()}
                {renderManualControlBar(false)}
              </div>

              <div className="col-span-12 lg:col-span-4 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-3.5 flex flex-col gap-2.5 shadow-lg text-[#F5F0E8]">
                <div className="flex items-center justify-between border-b border-[#3A322B] pb-2 shrink-0">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-semibold">
                      Circular Loop Radar
                    </div>
                    <div className="text-[11px] text-[#A89F96]">Ball position mapped around ring</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      hud.balanced
                        ? 'bg-[#14B8A6]/20 text-[#5EEAD4] border border-[#14B8A6]/40'
                        : 'bg-[#E53935]/20 text-[#FCA5A5] border border-[#E53935]/40'
                    }`}
                  >
                    {hud.balanced ? 'BALANCED' : 'OFF TARGET'}
                  </span>
                </div>

                <div
                  ref={loopWrapRef}
                  className="flex-1 min-h-[150px] w-full rounded-lg bg-[#1A1613] border border-[#322B25] overflow-hidden"
                >
                  <canvas ref={loopCanvasRef} className="w-full h-full block" />
                </div>

                <button
                  type="button"
                  onClick={() => setL3ShowError((v) => !v)}
                  className="shrink-0 w-full py-2 px-3 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-semibold transition active:scale-[0.98] shadow-sm cursor-pointer"
                >
                  {l3ShowError ? 'Hide Setpoint & Error' : 'Show Setpoint & Error'}
                </button>

                {l3ShowError && (
                  <div className="shrink-0 grid grid-cols-3 gap-1.5 text-center">
                    <div className="rounded-lg bg-[#1A1613] border border-[#322B25] p-1.5">
                      <div className="text-[9px] font-mono uppercase text-[#8C8279]">Setpoint</div>
                      <div className="text-xs font-mono font-bold text-[#14B8A6] tabular-nums">
                        {formatSigned(hud.setpointCm, 1)} cm
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#1A1613] border border-[#322B25] p-1.5">
                      <div className="text-[9px] font-mono uppercase text-[#8C8279]">Position</div>
                      <div className="text-xs font-mono font-bold text-[#F26419] tabular-nums">
                        {formatSigned(hud.posCm, 1)} cm
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#1A1613] border border-[#322B25] p-1.5">
                      <div className="text-[9px] font-mono uppercase text-[#8C8279]">Error</div>
                      <div className="text-xs font-mono font-bold text-[#F87171] tabular-nums">
                        {formatSigned(hud.errorCm, 1)} cm
                      </div>
                    </div>
                  </div>
                )}

                <p className="shrink-0 text-[11px] text-[#A89F96] leading-snug">
                  <strong className="text-[#F5F0E8]">Key Insight:</strong> Without a{' '}
                  <span className="text-[#14B8A6]">Setpoint</span>, you cannot compute{' '}
                  <span className="text-[#F87171]">Error = Setpoint − Position</span>.
                </p>
              </div>
            </div>
          )}

          {level === 4 && (
            <>
              {renderTelemetryStrip()}
              {renderSimViewportCard()}
              {renderOscilloscope('h-[130px] xl:h-[150px]')}
              {renderManualControlBar(false)}
            </>
          )}

          {level === 5 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-6 min-h-0 flex flex-col gap-2.5">
                {renderTelemetryStrip()}
                {renderSimViewportCard()}
                {renderOscilloscope('h-[130px] xl:h-[150px]')}
              </div>

              <div className="col-span-12 lg:col-span-6 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-3.5 flex flex-col gap-2.5 shadow-lg text-[#F5F0E8]">
                <div className="flex items-center justify-between border-b border-[#3A322B] pb-2 shrink-0">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-semibold">
                      JavaScript Controller Sandbox
                    </div>
                    <div className="text-[11px] text-[#A89F96]">
                      Inputs: pos (cm), setpoint (cm), vel (cm/s), dt (s)
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      codeActive
                        ? 'bg-[#14B8A6]/20 text-[#5EEAD4] border border-[#14B8A6]/40'
                        : 'bg-[#E53935]/20 text-[#FCA5A5] border border-[#E53935]/40'
                    }`}
                  >
                    {codeActive ? 'RUNNING' : 'ERROR'}
                  </span>
                </div>

                {codeError && (
                  <div className="shrink-0 rounded-lg bg-[#E53935]/15 border border-[#E53935]/50 px-3 py-1.5 text-[11px] font-mono text-[#FCA5A5] break-words">
                    {codeError}
                  </div>
                )}

                <textarea
                  aria-label="JavaScript control function editor"
                  value={codeText}
                  onChange={(e) => setCodeText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const updated = codeText.substring(0, start) + '  ' + codeText.substring(end);
                      setCodeText(updated);
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  className="eyantra-code flex-1 min-h-0 w-full rounded-lg bg-[#181411] border border-[#3A322B] focus:border-[#F26419] focus:outline-none p-3 font-mono text-xs leading-relaxed text-[#F5F0E8] resize-none select-text"
                />

                <div className="shrink-0 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunCode(codeText)}
                    className="flex-1 py-2 px-4 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-semibold transition active:scale-[0.98] cursor-pointer"
                  >
                    ▶ Run Code
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCodeText(BOILERPLATE_CODE);
                      handleRunCode(BOILERPLATE_CODE);
                    }}
                    className="py-2 px-3 rounded-lg bg-[#2E2722] hover:bg-[#3A322B] border border-[#4A4038] text-[#F5F0E8] text-xs font-medium transition active:scale-95 cursor-pointer"
                  >
                    Reset Boilerplate
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCodeText(DEADBAND_CODE);
                      handleRunCode(DEADBAND_CODE);
                    }}
                    className="py-2 px-3 rounded-lg bg-[#2E2722] hover:bg-[#3A322B] border border-[#14B8A6]/50 text-[#5EEAD4] text-xs font-medium transition active:scale-95 cursor-pointer"
                  >
                    Try Deadband Example
                  </button>
                </div>

                <div className="shrink-0 rounded-lg bg-[#181411] border border-[#322B25] px-3 py-1.5 flex items-center justify-between text-xs font-mono">
                  <span className="text-[#A89F96]">control() output angle:</span>
                  <span className="font-bold text-[#F26419] tabular-nums">
                    {formatSigned(hud.codeOutDeg, 1)}°
                  </span>
                </div>
              </div>
            </div>
          )}

          {level >= 6 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-8 min-h-0 flex flex-col gap-2.5">
                {renderTelemetryStrip()}
                {renderSimViewportCard()}
                {renderOscilloscope('h-[130px] xl:h-[150px]')}
              </div>

              <div className="col-span-12 lg:col-span-4 min-h-0 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
                <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-xl p-3.5 shadow-[0_4px_16px_rgba(28,25,23,0.05)] flex flex-col gap-2.5">
                  <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1C1917]">
                      {level === 6 ? 'P-Only Tuning' : level === 7 ? 'P + D Tuning' : 'Full PID Tuning'}
                    </span>
                    <span className="text-[10px] font-mono text-[#78716C]">
                      {level === 6 ? 'Ki = 0, Kd = 0' : level === 7 ? 'Ki = 0' : 'Anti-Windup ON'}
                    </span>
                  </div>

                  <div className="rounded-lg bg-[#221D19] text-[#F5F0E8] px-3 py-2 font-mono text-[11px]">
                    <div className="text-[#A89F96] text-[10px]">
                      {level === 6 && 'u = Kp × error'}
                      {level === 7 && 'u = Kp × error − Kd × vel'}
                      {level === 8 && 'u = Kp·e + Ki·∫e dt − Kd·v'}
                    </div>
                    <div className="mt-0.5 font-bold text-[#F26419] tabular-nums truncate">
                      {level === 6 &&
                        `u = ${kp.toFixed(2)} × (${formatSigned(hud.errorCm, 1)}) = ${formatSigned(totalPidCmd, 1)}°`}
                      {level === 7 &&
                        `u = P(${formatSigned(hud.termP, 1)}°) + D(${formatSigned(hud.termD, 1)}°) = ${formatSigned(totalPidCmd, 1)}°`}
                      {level === 8 &&
                        `u = ${formatSigned(hud.termP, 1)} + ${formatSigned(hud.termI, 1)} + ${formatSigned(hud.termD, 1)} = ${formatSigned(totalPidCmd, 1)}°`}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="sim-setpoint" className="font-semibold text-[#1C1917]">
                        Target Setpoint
                      </label>
                      <span className="font-mono font-bold text-[#0D9488] tabular-nums">
                        {formatSigned(setpointCm, 1)} cm
                      </span>
                    </div>
                    <input
                      id="sim-setpoint"
                      type="range"
                      min="-40"
                      max="40"
                      step="0.5"
                      value={setpointCm}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        simRef.current.setpointM = v / 100;
                        setSetpointCm(v);
                      }}
                      className="eyantra-slider eyantra-slider-teal w-full"
                    />
                  </div>

                  <hr className="border-[#EFEAE1]" />

                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs">
                      <label htmlFor="sim-kp" className="font-semibold text-[#1C1917]">
                        Proportional <span className="font-mono text-[#78716C]">(Kp)</span>
                      </label>
                      <span className="font-mono font-bold text-[#F26419] tabular-nums">
                        {kp.toFixed(2)}
                      </span>
                    </div>
                    <input
                      id="sim-kp"
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.01"
                      value={kp}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        simRef.current.kp = v;
                        setKp(v);
                        setActivePreset('custom');
                      }}
                      className="eyantra-slider w-full"
                    />
                  </div>

                  {level === 8 && (
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs">
                        <label htmlFor="sim-ki" className="font-semibold text-[#1C1917]">
                          Integral <span className="font-mono text-[#78716C]">(Ki)</span>
                        </label>
                        <span className="font-mono font-bold text-[#E53935] tabular-nums">
                          {ki.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="sim-ki"
                        type="range"
                        min="0"
                        max="0.5"
                        step="0.01"
                        value={ki}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          simRef.current.ki = v;
                          if (v === 0) simRef.current.integralCmS = 0;
                          setKi(v);
                          setActivePreset('custom');
                        }}
                        className="eyantra-slider w-full"
                      />
                    </div>
                  )}

                  {level >= 7 && (
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs">
                        <label htmlFor="sim-kd" className="font-semibold text-[#1C1917]">
                          Derivative <span className="font-mono text-[#78716C]">(Kd)</span>
                        </label>
                        <span className="font-mono font-bold text-[#0D9488] tabular-nums">
                          {kd.toFixed(2)}
                        </span>
                      </div>
                      <input
                        id="sim-kd"
                        type="range"
                        min="0"
                        max="0.8"
                        step="0.01"
                        value={kd}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          simRef.current.kd = v;
                          setKd(v);
                          setActivePreset('custom');
                        }}
                        className="eyantra-slider eyantra-slider-teal w-full"
                      />
                    </div>
                  )}

                  {level >= 7 && (
                    <div className="pt-2 border-t border-[#EFEAE1] flex flex-col gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                        Live Term Contributions (±20°)
                      </span>
                      <ContributionBar
                        label="P-Term (Spring)"
                        valueDeg={hud.termP}
                        colorHex="#F26419"
                        textClass="text-[#F26419]"
                      />
                      {level === 8 && (
                        <ContributionBar
                          label="I-Term (Bias Fix)"
                          valueDeg={hud.termI}
                          colorHex="#E53935"
                          textClass="text-[#E53935]"
                        />
                      )}
                      <ContributionBar
                        label="D-Term (Brake)"
                        valueDeg={hud.termD}
                        colorHex="#0D9488"
                        textClass="text-[#0D9488]"
                      />
                    </div>
                  )}
                </div>

                {(level === 6 || level === 7) && (
                  <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-3 text-xs text-[#57534E] leading-relaxed shadow-sm">
                    <CornerBrackets color="#0D9488" />
                    {level === 6 ? (
                      <>
                        <strong className="text-[#1C1917]">Why does P-only oscillate?</strong>{' '}
                        Proportional control pulls like an undamped spring—momentum carries the ball
                        past the target every time.
                      </>
                    ) : (
                      <>
                        <strong className="text-[#1C1917]">How D-Term brakes:</strong> Watch the
                        teal <span className="font-mono font-bold text-[#0D9488]">D-Term</span> bar
                        oppose velocity as the ball approaches the target, damping overshoot.
                      </>
                    )}
                  </div>
                )}

                {level === 8 && (
                  <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-xl p-3 flex flex-col gap-2.5 shadow-sm">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                          PID Presets
                        </span>
                        <span className="text-[10px] font-mono font-bold text-[#F26419] capitalize">
                          {activePreset}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {(Object.entries(PID_PRESETS) as [keyof typeof PID_PRESETS, (typeof PID_PRESETS)[keyof typeof PID_PRESETS]][]).map(
                          ([key, preset]) => {
                            const isActive = activePreset === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => applyPreset(key, true)}
                                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition active:scale-95 cursor-pointer ${
                                  isActive
                                    ? 'bg-[#F26419] text-white border-[#F26419] shadow-sm'
                                    : 'bg-[#FAF7F2] text-[#1C1917] border-[#DED7CB] hover:border-[#F26419]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          }
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#EFEAE1] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#1C1917]">
                          Constant Tilt Bias / Wind (+3°)
                        </div>
                        <div className="text-[10px] text-[#78716C]">
                          Set Ki = 0 to see steady-state offset
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-label="Constant Tilt Bias / Wind (+3°)"
                        aria-checked={biasEnabled}
                        onClick={() => setBiasEnabled((v) => !v)}
                        className={`shrink-0 relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                          biasEnabled ? 'bg-[#F26419]' : 'bg-[#D6CFC4]'
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                            biasEnabled ? 'translate-x-6' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>

        <aside className="w-12 sm:w-14 shrink-0 border-l border-[#E7E1D6] bg-white/60 flex items-center justify-center p-1.5">
          <button
            type="button"
            disabled={!nextLevelMeta}
            onClick={() => selectLevel(Math.min(8, level + 1))}
            aria-label={
              nextLevelMeta ? `Next: Level ${nextLevelMeta.id} — ${nextLevelMeta.shortTitle}` : 'Final Level'
            }
            className="group relative w-full h-40 max-h-[60%] rounded-xl border border-[#F26419]/40 bg-[#F26419] hover:bg-[#EA580C] disabled:opacity-25 disabled:bg-[#D6CFC4] disabled:border-[#DED7CB] disabled:pointer-events-none shadow-sm flex flex-col items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer"
          >
            <span className="text-2xl leading-none font-bold text-white">›</span>
            <span className="text-[9px] font-mono font-bold tracking-widest text-white/95">NEXT</span>
            {nextLevelMeta && (
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-full mr-2 z-40 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#221D19] text-[#F5F0E8] text-[11px] font-medium shadow-lg">
                L{nextLevelMeta.id}: {nextLevelMeta.shortTitle}
              </span>
            )}
          </button>
        </aside>
      </div>
    </div>
  );
}

