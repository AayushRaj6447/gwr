'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CornerBrackets } from './CornerBrackets';

// ============================================================================
// 1. LEVEL DEFINITIONS, PHYSICS CONSTANTS & COLOR TOKENS
// ============================================================================
const LEVELS = [
  {
    id: 1,
    eyebrow: 'LEVEL 01 / 08',
    titleBefore: 'Manual ',
    titleHighlight: 'Balance',
    titleAfter: '',
    shortTitle: 'Manual Balance',
    prompt:
      'Keep the inverted pole upright using Left / Right controls and feel how coupled the motion is.',
  },
  {
    id: 2,
    eyebrow: 'LEVEL 02 / 08',
    titleBefore: 'PID on an ',
    titleHighlight: 'Inverted Pole',
    titleAfter: '',
    shortTitle: 'PID on Inverted Pole',
    prompt:
      'Compare Angle-Only, Naive Dual PID, and Tuned Cascaded PID — see why juggling 5 coupled gains is hard.',
  },
  {
    id: 3,
    eyebrow: 'LEVEL 03 / 08',
    titleBefore: 'State-Space ',
    titleHighlight: 'Basics',
    titleAfter: ' (1D Car)',
    shortTitle: 'State-Space (1D Car)',
    prompt: 'Pack Newton’s laws into ẋ = Ax + Bu. Drag Mass & Friction and watch A and B update live.',
  },
  {
    id: 4,
    eyebrow: 'LEVEL 04 / 08',
    titleBefore: 'Meet the 4 ',
    titleHighlight: 'State',
    titleAfter: ' Variables',
    shortTitle: '4 State Variables',
    prompt: 'Bolt the pole onto the car — the entire system is captured by 4 numbers: [x, ẋ, θ, θ̇]ᵀ.',
  },
  {
    id: 5,
    eyebrow: 'LEVEL 05 / 08',
    titleBefore: 'Manual ',
    titleHighlight: 'State Feedback',
    titleAfter: ' (u = −Kx)',
    shortTitle: 'Manual Feedback',
    prompt:
      'Multiply each state by a gain K₁–K₄. Try tuning by hand, or load a working K to see the math live.',
  },
  {
    id: 6,
    eyebrow: 'LEVEL 06 / 08',
    titleBefore: 'Enter LQR: The ',
    titleHighlight: 'Q Matrix',
    titleAfter: '',
    shortTitle: 'LQR Q Matrix',
    prompt: 'Stop guessing K! Set penalties Qₓ and Q_θ — LQR solves for the optimal K automatically.',
  },
  {
    id: 7,
    eyebrow: 'LEVEL 07 / 08',
    titleBefore: 'The ',
    titleHighlight: 'R Matrix',
    titleAfter: ' (Effort vs. Speed)',
    shortTitle: 'LQR R Matrix',
    prompt:
      'Tune motor effort penalty R to balance aggressive tracking (xᵀQx) against smooth energy use (R·u²).',
  },
  {
    id: 8,
    eyebrow: 'LEVEL 08 / 08',
    titleBefore: 'Full ',
    titleHighlight: 'LQR',
    titleAfter: ' Control Lab',
    shortTitle: 'Full LQR Lab',
    prompt: 'Click the track to move the target flag, poke the pole, and minimize your cumulative Cost Score J.',
  },
] as const;

const PHYSICS = {
  M: 1.0, // Cart mass (kg)
  m: 0.25, // Pole mass (kg)
  L: 0.6, // Pole length to center of mass (m)
  g: 9.81, // Gravity (m/s^2)
  b: 0.12, // Mild viscous cart damping (N·s/m)
  trackHalfM: 2.2, // Track boundaries [-2.2, +2.2] m
  maxForceN: 35.0, // Actuator clamp [-35, +35] N
  fallAngleDeg: 75.0, // Pole fall threshold (±75°)
  fixedDt: 1 / 120, // 120 Hz RK4 integration step
};

type PidMode = 'angle' | 'naive' | 'tuned';

const LEVEL2_PRESETS: Record<
  PidMode,
  { kpT: number; kiT: number; kdT: number; kpX: number; kdX: number }
> = {
  angle: { kpT: 50, kiT: 0, kdT: 11, kpX: 0.08, kdX: 0.12 },
  naive: { kpT: 50, kiT: 0, kdT: 11, kpX: 8.0, kdX: 2.5 },
  tuned: { kpT: 75, kiT: 5, kdT: 16, kpX: 0.08, kdX: 0.12 },
};

type StateKey = 'x' | 'v' | 'theta' | 'omega';

const STATE_COLORS: Record<
  StateKey,
  { light: string; dark: string; label: string; name: string }
> = {
  x: { light: '#E53935', dark: '#F87171', label: 'x', name: 'Cart Pos' },
  v: { light: '#EA580C', dark: '#FB923C', label: 'ẋ', name: 'Cart Vel' },
  theta: { light: '#16A34A', dark: '#4ADE80', label: 'θ', name: 'Pole Angle' },
  omega: { light: '#2563EB', dark: '#60A5FA', label: 'θ̇', name: 'Ang. Vel' },
};

// ============================================================================
// 2. MATH UTILITIES & REAL-TIME DARE LQR SOLVER (4×4)
// ============================================================================
type Vec4 = [number, number, number, number];
type Mat4 = [Vec4, Vec4, Vec4, Vec4];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function fmtSigned(val: number, decimals = 2): string {
  const abs = Math.abs(val).toFixed(decimals);
  return `${val < -0.0001 ? '-' : '+'}${abs}`;
}

function matMul4(A: Mat4, B: Mat4): Mat4 {
  const C: Mat4 = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += A[i][k] * B[k][j];
      C[i][j] = sum;
    }
  }
  return C;
}

function matT4(A: Mat4): Mat4 {
  return [
    [A[0][0], A[1][0], A[2][0], A[3][0]],
    [A[0][1], A[1][1], A[2][1], A[3][1]],
    [A[0][2], A[1][2], A[2][2], A[3][2]],
    [A[0][3], A[1][3], A[2][3], A[3][3]],
  ];
}

function matVec4(A: Mat4, v: Vec4): Vec4 {
  return [
    A[0][0] * v[0] + A[0][1] * v[1] + A[0][2] * v[2] + A[0][3] * v[3],
    A[1][0] * v[0] + A[1][1] * v[1] + A[1][2] * v[2] + A[1][3] * v[3],
    A[2][0] * v[0] + A[2][1] * v[1] + A[2][2] * v[2] + A[2][3] * v[3],
    A[3][0] * v[0] + A[3][1] * v[1] + A[3][2] * v[2] + A[3][3] * v[3],
  ];
}

function dot4(a: Vec4, b: Vec4): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
}

/**
 * Computes optimal continuous-time-equivalent LQR gain K = [K1, K2, K3, K4]
 * for the linearized upright Cart-Pole using DARE iteration at dt = 0.01 s.
 */
function solveCartPoleLQR(
  qX: number,
  qV: number,
  qTheta: number,
  qOmega: number,
  R: number
): Vec4 {
  const { M, m, L, g, b } = PHYSICS;
  const dt = 0.01;

  const Ac: Mat4 = [
    [0, 1, 0, 0],
    [0, -b / M, -(m * g) / M, 0],
    [0, 0, 0, 1],
    [0, b / (M * L), ((M + m) * g) / (M * L), 0],
  ];
  const Bc: Vec4 = [0, 1 / M, 0, -1 / (M * L)];

  const Ac2 = matMul4(Ac, Ac);
  const Ad: Mat4 = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      Ad[i][j] = (i === j ? 1 : 0) + Ac[i][j] * dt + 0.5 * Ac2[i][j] * dt * dt;
    }
  }
  const AcBc = matVec4(Ac, Bc);
  const Bd: Vec4 = [
    Bc[0] * dt + 0.5 * AcBc[0] * dt * dt,
    Bc[1] * dt + 0.5 * AcBc[1] * dt * dt,
    Bc[2] * dt + 0.5 * AcBc[2] * dt * dt,
    Bc[3] * dt + 0.5 * AcBc[3] * dt * dt,
  ];

  const Q: Mat4 = [
    [qX * dt, 0, 0, 0],
    [0, qV * dt, 0, 0],
    [0, 0, qTheta * dt, 0],
    [0, 0, 0, qOmega * dt],
  ];
  const Rd = Math.max(0.01, R) * dt;
  const AdT = matT4(Ad);

  let P: Mat4 = [
    [...Q[0]] as Vec4,
    [...Q[1]] as Vec4,
    [...Q[2]] as Vec4,
    [...Q[3]] as Vec4,
  ];
  let K: Vec4 = [-3.1, -4.5, -45.0, -9.5];

  for (let iter = 0; iter < 320; iter++) {
    const PB = matVec4(P, Bd);
    const denom = Rd + dot4(Bd, PB);
    const PA = matMul4(P, Ad);

    const nextK: Vec4 = [0, 0, 0, 0];
    for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let i = 0; i < 4; i++) s += Bd[i] * PA[i][j];
      nextK[j] = s / denom;
    }

    const AdTPA = matMul4(AdT, PA);
    const AdTPB = matVec4(AdT, PB);
    const nextP: Mat4 = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    let maxDiff = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const val = Q[i][j] + AdTPA[i][j] - AdTPB[i] * nextK[j];
        nextP[i][j] = val;
        maxDiff = Math.max(maxDiff, Math.abs(val - P[i][j]));
      }
    }
    P = nextP;
    K = nextK;
    if (maxDiff < 1e-7) break;
  }

  return K;
}

const WORKING_K = solveCartPoleLQR(12, 1.5, 45, 3.0, 0.5);

function sliderThumbStyle(color: string): React.CSSProperties {
  return { '--thumb': color } as React.CSSProperties;
}

export interface LqrCartPoleLabProps {
  className?: string;
}

// ============================================================================
// 3. MAIN LQR CART-POLE LAB COMPONENT
// ============================================================================
export function LqrCartPoleLab({ className = 'h-full w-full' }: LqrCartPoleLabProps) {
  const [level, setLevel] = useState(1);

  // Level 2: 3-Mode PID ('angle' | 'naive' | 'tuned') & 5 coupled gains
  const [pidMode, setPidMode] = useState<PidMode>('angle');
  const [pidKpT, setPidKpT] = useState(LEVEL2_PRESETS.angle.kpT);
  const [pidKiT, setPidKiT] = useState(LEVEL2_PRESETS.angle.kiT);
  const [pidKdT, setPidKdT] = useState(LEVEL2_PRESETS.angle.kdT);
  const [pidKpX, setPidKpX] = useState(LEVEL2_PRESETS.angle.kpX);
  const [pidKdX, setPidKdX] = useState(LEVEL2_PRESETS.angle.kdX);

  // Level 3: 1D Car params & active matrix cell highlight
  const [carMass, setCarMass] = useState(2.0);
  const [carFriction, setCarFriction] = useState(0.8);
  const [carHighlight, setCarHighlight] = useState<'' | 'a' | 'b' | 'both'>('');

  // Level 5: Manual State Feedback gains K1..K4
  const [manualK, setManualK] = useState<Vec4>([-2.0, -3.0, -32.0, -6.0]);

  // Levels 6, 7, 8: LQR Q and R weights
  const [qX, setQX] = useState(12.0);
  const [qTheta, setQTheta] = useState(45.0);
  const [rWeight, setRWeight] = useState(0.5);

  // Throttled live HUD snapshot (~20 Hz)
  const [hud, setHud] = useState<{
    x: number;
    v: number;
    theta: number;
    omega: number;
    xDdot: number;
    u: number;
    targetX: number;
    fell: boolean;
    uprightSec: number;
    kTerms: Vec4;
    stateCost: number;
    effortCost: number;
    costJ: number;
  }>({
    x: 0,
    v: 0,
    theta: 0.08,
    omega: 0,
    xDdot: 0,
    u: 0,
    targetX: 0,
    fell: false,
    uprightSec: 0,
    kTerms: [0, 0, 0, 0],
    stateCost: 0,
    effortCost: 0,
    costJ: 0,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const geomRef = useRef({ w: 640, h: 320, pxPerM: 120, centerX: 320, trackY: 220 });

  const simRef = useRef<{
    level: number;
    x: number;
    v: number;
    theta: number;
    omega: number;
    xDdot: number;
    u: number;
    targetX: number;
    fell: boolean;
    uprightSec: number;
    pidMode: PidMode;
    pidKpT: number;
    pidKiT: number;
    pidKdT: number;
    pidKpX: number;
    pidKdX: number;
    pidIntTheta: number;
    carMass: number;
    carFriction: number;
    manualK: Vec4;
    qX: number;
    qTheta: number;
    rWeight: number;
    lqrK: Vec4;
    kTerms: Vec4;
    stateCost: number;
    effortCost: number;
    costJ: number;
    keys: { left: boolean; right: boolean };
    accumulator: number;
  }>({
    level: 1,
    x: 0,
    v: 0,
    theta: 0.08,
    omega: 0,
    xDdot: 0,
    u: 0,
    targetX: 0,
    fell: false,
    uprightSec: 0,
    pidMode: 'angle',
    pidKpT: LEVEL2_PRESETS.angle.kpT,
    pidKiT: LEVEL2_PRESETS.angle.kiT,
    pidKdT: LEVEL2_PRESETS.angle.kdT,
    pidKpX: LEVEL2_PRESETS.angle.kpX,
    pidKdX: LEVEL2_PRESETS.angle.kdX,
    pidIntTheta: 0,
    carMass: 2.0,
    carFriction: 0.8,
    manualK: [-2.0, -3.0, -32.0, -6.0],
    qX: 12.0,
    qTheta: 45.0,
    rWeight: 0.5,
    lqrK: WORKING_K,
    kTerms: [0, 0, 0, 0],
    stateCost: 0,
    effortCost: 0,
    costJ: 0,
    keys: { left: false, right: false },
    accumulator: 0,
  });

  const levelMeta = LEVELS[level - 1];
  const prevMeta = level > 1 ? LEVELS[level - 2] : null;
  const nextMeta = level < 8 ? LEVELS[level] : null;
  const canClickTarget = level === 2 || level >= 6;

  // ==========================================================================
  // 4. SIMULATION ACTIONS
  // ==========================================================================
  const resetSim = useCallback((lvlOverride?: number) => {
    const s = simRef.current;
    const activeLvl = typeof lvlOverride === 'number' ? lvlOverride : s.level;
    s.x = activeLvl === 2 || activeLvl >= 6 ? -0.45 : 0;
    s.v = 0;
    s.theta = activeLvl === 3 ? 0 : 0.09;
    s.omega = 0;
    s.xDdot = 0;
    s.u = 0;
    s.targetX = 0;
    s.fell = false;
    s.uprightSec = 0;
    s.costJ = 0;
    s.pidIntTheta = 0;
    s.kTerms = [0, 0, 0, 0];
  }, []);

  const selectPidMode = useCallback(
    (mode: PidMode) => {
      const p = LEVEL2_PRESETS[mode];
      setPidMode(mode);
      setPidKpT(p.kpT);
      setPidKiT(p.kiT);
      setPidKdT(p.kdT);
      setPidKpX(p.kpX);
      setPidKdX(p.kdX);
      const s = simRef.current;
      s.pidMode = mode;
      s.pidKpT = p.kpT;
      s.pidKiT = p.kiT;
      s.pidKdT = p.kdT;
      s.pidKpX = p.kpX;
      s.pidKdX = p.kdX;
      s.pidIntTheta = 0;
      resetSim(2);
    },
    [resetSim]
  );

  const selectLevel = useCallback(
    (nextLvl: number) => {
      const clamped = clamp(nextLvl, 1, 8);
      const s = simRef.current;
      s.level = clamped;
      setLevel(clamped);

      if (clamped === 2) {
        const p = LEVEL2_PRESETS.angle;
        setPidMode('angle');
        setPidKpT(p.kpT);
        setPidKiT(p.kiT);
        setPidKdT(p.kdT);
        setPidKpX(p.kpX);
        setPidKdX(p.kdX);
        s.pidMode = 'angle';
        s.pidKpT = p.kpT;
        s.pidKiT = p.kiT;
        s.pidKdT = p.kdT;
        s.pidKpX = p.kpX;
        s.pidKdX = p.kdX;
        s.pidIntTheta = 0;
      } else if (clamped === 5) {
        const initK: Vec4 = [-2.0, -3.0, -32.0, -6.0];
        setManualK(initK);
        s.manualK = initK;
      } else if (clamped === 6 || clamped === 8) {
        setQX(12.0);
        setQTheta(45.0);
        setRWeight(0.5);
      } else if (clamped === 7) {
        setQX(14.0);
        setQTheta(50.0);
        setRWeight(0.5);
      }

      resetSim(clamped);
    },
    [resetSim]
  );

  const pokePole = useCallback(
    (deltaOmega = 2.0) => {
      const s = simRef.current;
      if (s.fell) resetSim();
      s.omega += deltaOmega;
    },
    [resetSim]
  );

  const pushCart = useCallback(
    (deltaV = 1.6) => {
      const s = simRef.current;
      if (s.fell) resetSim();
      s.v += deltaV;
    },
    [resetSim]
  );

  // ==========================================================================
  // 5. SYNC REACT STATE -> PHYSICS ENGINE REF & RECOMPUTE LQR K
  // ==========================================================================
  useEffect(() => {
    simRef.current.pidMode = pidMode;
  }, [pidMode]);

  useEffect(() => {
    simRef.current.pidKpT = pidKpT;
    simRef.current.pidKiT = pidKiT;
    simRef.current.pidKdT = pidKdT;
    simRef.current.pidKpX = pidKpX;
    simRef.current.pidKdX = pidKdX;
  }, [pidKpT, pidKiT, pidKdT, pidKpX, pidKdX]);

  useEffect(() => {
    simRef.current.carMass = carMass;
    simRef.current.carFriction = carFriction;
  }, [carMass, carFriction]);

  useEffect(() => {
    simRef.current.manualK = manualK;
  }, [manualK]);

  const computedLqrK = solveCartPoleLQR(qX, 1.5, qTheta, 3.0, rWeight);
  useEffect(() => {
    simRef.current.qX = qX;
    simRef.current.qTheta = qTheta;
    simRef.current.rWeight = rWeight;
    simRef.current.lqrK = solveCartPoleLQR(qX, 1.5, qTheta, 3.0, rWeight);
  }, [qX, qTheta, rWeight]);

  // ==========================================================================
  // 6. KEYBOARD SHORTCUTS (Arrows for Manual, Space/R to Reset)
  // ==========================================================================
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'ArrowLeft') {
        if (simRef.current.level === 1 || simRef.current.level === 3) e.preventDefault();
        simRef.current.keys.left = true;
      } else if (e.code === 'ArrowRight') {
        if (simRef.current.level === 1 || simRef.current.level === 3) e.preventDefault();
        simRef.current.keys.right = true;
      } else if (e.code === 'Space' || e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetSim();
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
  }, [resetSim]);

  // ==========================================================================
  // 7. RESPONSIVE CANVAS RESIZING
  // ==========================================================================
  const syncCanvasSize = useCallback(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tw = Math.max(1, Math.floor(rect.width * dpr));
    const th = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== tw || canvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    const pxPerM = Math.min(
      (rect.width * 0.86) / (PHYSICS.trackHalfM * 2),
      rect.height * 0.62,
      165
    );
    geomRef.current = {
      w: rect.width,
      h: rect.height,
      pxPerM,
      centerX: rect.width * 0.5,
      trackY: rect.height * 0.72,
    };
  }, []);

  useEffect(() => {
    syncCanvasSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    if (ro && wrapRef.current) ro.observe(wrapRef.current);
    else window.addEventListener('resize', syncCanvasSize);
    const raf = requestAnimationFrame(syncCanvasSize);
    return () => {
      cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', syncCanvasSize);
    };
  }, [level, syncCanvasSize]);

  // ==========================================================================
  // 8. 120 Hz RK4 PHYSICS ENGINE & CANVAS RENDERER
  // ==========================================================================
  useEffect(() => {
    let rafId = 0;
    let lastTs = 0;
    let lastHudSync = 0;

    function computeControlForce(s: typeof simRef.current, dt: number): number {
      if (s.level === 1) {
        let u = 0;
        if (s.keys.left) u -= 18;
        if (s.keys.right) u += 18;
        s.kTerms = [0, 0, 0, 0];
        return u;
      }

      if (s.level === 2) {
        s.kTerms = [0, 0, 0, 0];
        const ex = s.x - s.targetX;

        if (s.pidMode === 'angle') {
          s.pidIntTheta = clamp(s.pidIntTheta + s.theta * dt, -0.6, 0.6);
          const u = s.pidKpT * s.theta + s.pidKdT * s.omega + s.pidKiT * s.pidIntTheta;
          return clamp(u, -PHYSICS.maxForceN, PHYSICS.maxForceN);
        }

        if (s.pidMode === 'naive') {
          s.pidIntTheta = clamp(s.pidIntTheta + s.theta * dt, -0.6, 0.6);
          const uAngle = s.pidKpT * s.theta + s.pidKdT * s.omega + s.pidKiT * s.pidIntTheta;
          const uPos = -s.pidKpX * ex - s.pidKdX * s.v;
          return clamp(uAngle + uPos, -PHYSICS.maxForceN, PHYSICS.maxForceN);
        }

        const thetaRef = clamp(-s.pidKpX * ex - s.pidKdX * s.v, -0.16, 0.16);
        const eTheta = s.theta - thetaRef;
        s.pidIntTheta = clamp(s.pidIntTheta + eTheta * dt, -0.6, 0.6);
        const u = s.pidKpT * eTheta + s.pidKdT * s.omega + s.pidKiT * s.pidIntTheta;
        return clamp(u, -PHYSICS.maxForceN, PHYSICS.maxForceN);
      }

      if (s.level === 3) {
        let u = 0;
        if (s.keys.left) u -= 14;
        if (s.keys.right) u += 14;
        s.kTerms = [0, 0, 0, 0];
        return u;
      }

      if (s.level === 4) {
        const K = WORKING_K;
        const ex = s.x - s.targetX;
        const u = -(K[0] * ex + K[1] * s.v + K[2] * s.theta + K[3] * s.omega);
        s.kTerms = [-K[0] * ex, -K[1] * s.v, -K[2] * s.theta, -K[3] * s.omega];
        return clamp(u, -PHYSICS.maxForceN, PHYSICS.maxForceN);
      }

      const K = s.level === 5 ? s.manualK : s.lqrK;
      const ex = s.x - s.targetX;
      const t1 = -K[0] * ex;
      const t2 = -K[1] * s.v;
      const t3 = -K[2] * s.theta;
      const t4 = -K[3] * s.omega;
      s.kTerms = [t1, t2, t3, t4];
      return clamp(t1 + t2 + t3 + t4, -PHYSICS.maxForceN, PHYSICS.maxForceN);
    }

    function cartPoleDeriv(st: Vec4, u: number): Vec4 {
      const { M, m, L, g, b } = PHYSICS;
      const [, v, theta, omega] = st;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const denom = M + m * sinT * sinT;
      const xDdot = (u - b * v + m * L * omega * omega * sinT - m * g * sinT * cosT) / denom;
      const thetaDdot = (g * sinT - xDdot * cosT) / L;
      return [v, xDdot, omega, thetaDdot];
    }

    function stepPhysics(dt: number) {
      const s = simRef.current;

      if (s.level === 3) {
        const u = computeControlForce(s, dt);
        s.u = u;
        const a = (u - s.carFriction * s.v) / Math.max(0.2, s.carMass);
        s.xDdot = a;
        s.v += a * dt;
        s.x += s.v * dt;
        if (s.x > PHYSICS.trackHalfM) {
          s.x = PHYSICS.trackHalfM;
          s.v = -s.v * 0.4;
        } else if (s.x < -PHYSICS.trackHalfM) {
          s.x = -PHYSICS.trackHalfM;
          s.v = -s.v * 0.4;
        }
        s.theta = 0;
        s.omega = 0;
        return;
      }

      if (s.fell) return;

      const u = computeControlForce(s, dt);
      s.u = u;

      const y0: Vec4 = [s.x, s.v, s.theta, s.omega];
      const k1 = cartPoleDeriv(y0, u);
      const y1 = y0.map((val, i) => val + 0.5 * dt * k1[i]) as Vec4;
      const k2 = cartPoleDeriv(y1, u);
      const y2 = y0.map((val, i) => val + 0.5 * dt * k2[i]) as Vec4;
      const k3 = cartPoleDeriv(y2, u);
      const y3 = y0.map((val, i) => val + dt * k3[i]) as Vec4;
      const k4 = cartPoleDeriv(y3, u);

      s.x = y0[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]);
      s.v = y0[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]);
      s.theta = y0[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]);
      s.omega = y0[3] + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]);
      s.xDdot = k1[1];

      if (s.x > PHYSICS.trackHalfM) {
        s.x = PHYSICS.trackHalfM;
        if (s.v > 0) s.v = -s.v * 0.35;
      } else if (s.x < -PHYSICS.trackHalfM) {
        s.x = -PHYSICS.trackHalfM;
        if (s.v < 0) s.v = -s.v * 0.35;
      }

      if (Math.abs((s.theta * 180) / Math.PI) >= PHYSICS.fallAngleDeg) {
        s.fell = true;
        s.u = 0;
        return;
      }

      s.uprightSec += dt;

      const ex = s.x - s.targetX;
      const sc =
        s.qX * ex * ex + 1.5 * s.v * s.v + s.qTheta * s.theta * s.theta + 3.0 * s.omega * s.omega;
      const ec = s.rWeight * u * u;
      s.stateCost = sc;
      s.effortCost = ec;
      if (s.level === 8) {
        s.costJ += (sc + ec) * dt;
      }
    }

    function drawCanvas() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h, pxPerM, centerX, trackY } = geomRef.current;
      if (w <= 0 || h <= 0) return;

      const s = simRef.current;
      ctx.clearRect(0, 0, w, h);

      // Subtle ivory blueprint grid
      ctx.save();
      ctx.strokeStyle = 'rgba(28, 25, 23, 0.045)';
      ctx.lineWidth = 1;
      const step = 28;
      ctx.beginPath();
      for (let gx = centerX % step; gx < w; gx += step) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
      }
      for (let gy = trackY % step; gy < h; gy += step) {
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
      }
      ctx.stroke();
      ctx.restore();

      const trackLeft = centerX - PHYSICS.trackHalfM * pxPerM;
      const trackRight = centerX + PHYSICS.trackHalfM * pxPerM;

      // Track Rail & End Bumpers
      ctx.save();
      ctx.fillStyle = '#E7E1D6';
      ctx.strokeStyle = '#A8A29E';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(trackLeft - 6, trackY, trackRight - trackLeft + 12, 8, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#221D19';
      ctx.beginPath();
      ctx.roundRect(trackLeft - 10, trackY - 12, 8, 20, 2);
      ctx.roundRect(trackRight + 2, trackY - 12, 8, 20, 2);
      ctx.fill();

      ctx.font = '600 9px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      for (let mTick = -2; mTick <= 2; mTick += 0.5) {
        const tx = centerX + mTick * pxPerM;
        const isInt = Math.abs(mTick - Math.round(mTick)) < 0.01;
        ctx.strokeStyle = mTick === 0 ? '#F26419' : 'rgba(87, 83, 78, 0.45)';
        ctx.lineWidth = mTick === 0 ? 1.8 : 1;
        ctx.beginPath();
        ctx.moveTo(tx, trackY + 8);
        ctx.lineTo(tx, trackY + (isInt ? 15 : 12));
        ctx.stroke();

        if (isInt) {
          ctx.fillStyle = mTick === 0 ? '#F26419' : '#78716C';
          ctx.fillText(mTick === 0 ? '0m' : `${mTick > 0 ? '+' : ''}${mTick}m`, tx, trackY + 17);
        }
      }
      ctx.restore();

      // Target Flag (all Cart-Pole levels)
      if (s.level !== 3) {
        const flagX = centerX + s.targetX * pxPerM;
        ctx.save();
        ctx.strokeStyle = '#0D9488';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(flagX, trackY);
        ctx.lineTo(flagX, trackY - 46);
        ctx.stroke();

        ctx.fillStyle = '#0D9488';
        ctx.beginPath();
        ctx.moveTo(flagX, trackY - 46);
        ctx.lineTo(flagX + 20, trackY - 39);
        ctx.lineTo(flagX, trackY - 32);
        ctx.closePath();
        ctx.fill();

        ctx.font = '700 9px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = '#0D9488';
        ctx.textAlign = 'center';
        ctx.fillText('TARGET', flagX, trackY - 58);
        ctx.restore();
      }

      // Cart / 1D Car Body
      const cartX = centerX + s.x * pxPerM;
      const cartW = clamp(pxPerM * 0.56, 62, 86);
      const cartH = clamp(pxPerM * 0.28, 30, 42);
      const wheelR = 7;
      const cartTopY = trackY - wheelR - cartH;

      ctx.save();
      ctx.fillStyle = 'rgba(28, 25, 23, 0.14)';
      ctx.beginPath();
      ctx.ellipse(cartX, trackY + 1, cartW * 0.48, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#221D19';
      ctx.strokeStyle = '#44403C';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cartX - cartW / 2, cartTopY, cartW, cartH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#F26419';
      ctx.fillRect(cartX - cartW / 2 + 8, cartTopY + 5, cartW - 16, 3);

      ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
      ctx.fillStyle = '#FAF7F2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${fmtSigned(s.v, 1)} m/s`, cartX, cartTopY + cartH * 0.6);

      for (const wo of [-cartW * 0.3, cartW * 0.3]) {
        const wx = cartX + wo;
        const wy = trackY - wheelR + 1;
        ctx.fillStyle = '#44403C';
        ctx.strokeStyle = '#1C1917';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(wx, wy, wheelR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FAF7F2';
        ctx.beginPath();
        ctx.arc(wx, wy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Velocity Vector Arrow (v)
      if (Math.abs(s.v) > 0.08) {
        const vDir = Math.sign(s.v);
        const vLen = clamp((Math.abs(s.v) / 3.0) * 62, 14, 62);
        const vy = s.level === 3 ? cartTopY - 16 : trackY + 34;
        const vsx = cartX;
        const vex = cartX + vDir * vLen;

        ctx.save();
        ctx.strokeStyle = '#0D9488';
        ctx.fillStyle = '#0D9488';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(vsx, vy);
        ctx.lineTo(vex, vy);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(vex + vDir * 5, vy);
        ctx.lineTo(vex - vDir * 4, vy - 3.8);
        ctx.lineTo(vex - vDir * 4, vy + 3.8);
        ctx.closePath();
        ctx.fill();

        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = vDir > 0 ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`v=${fmtSigned(s.v, 1)}`, vex + vDir * 8, vy);
        ctx.restore();
      }

      // Motor Force Arrow (u)
      if (Math.abs(s.u) > 0.4) {
        const dir = Math.sign(s.u);
        const len = clamp((Math.abs(s.u) / PHYSICS.maxForceN) * 68, 16, 68);
        const sx = cartX + dir * (cartW / 2 + 4);
        const ex = sx + dir * len;
        const ay = cartTopY + cartH * 0.55;

        ctx.save();
        ctx.strokeStyle = '#F26419';
        ctx.fillStyle = '#F26419';
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sx, ay);
        ctx.lineTo(ex, ay);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(ex + dir * 5, ay);
        ctx.lineTo(ex - dir * 5, ay - 4.5);
        ctx.lineTo(ex - dir * 5, ay + 4.5);
        ctx.closePath();
        ctx.fill();

        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = dir > 0 ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${fmtSigned(s.u, 0)}N`, ex + dir * 8, ay);
        ctx.restore();
      }

      // Vermilion-Red Inverted Pendulum Pole (Levels 1, 2, 4–8)
      if (s.level !== 3) {
        const pivotX = cartX;
        const pivotY = cartTopY + 3;
        const polePx = clamp(PHYSICS.L * 1.85 * pxPerM, 95, 160);
        const tipX = pivotX + Math.sin(s.theta) * polePx;
        const tipY = pivotY - Math.cos(s.theta) * polePx;

        ctx.save();
        ctx.strokeStyle = 'rgba(28, 25, 23, 0.16)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(pivotX, pivotY - polePx * 0.85);
        ctx.stroke();
        ctx.setLineDash([]);

        const thetaDeg = (s.theta * 180) / Math.PI;
        if (Math.abs(thetaDeg) > 0.4) {
          ctx.strokeStyle = STATE_COLORS.theta.light;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(pivotX, pivotY, 34, -Math.PI / 2, -Math.PI / 2 + s.theta, s.theta < 0);
          ctx.stroke();
        }
        ctx.font = '700 10px ui-monospace, SFMono-Regular, monospace';
        ctx.fillStyle = Math.abs(thetaDeg) > 15 ? '#E53935' : STATE_COLORS.theta.light;
        ctx.textAlign = s.theta >= 0 ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          `${s.level === 4 ? 'θ=' : ''}${fmtSigned(thetaDeg, 1)}°`,
          pivotX + (s.theta >= 0 ? 12 : -12),
          pivotY - 42
        );

        if (s.level === 4 && Math.abs(s.x) > 0.08) {
          ctx.strokeStyle = STATE_COLORS.x.light;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(centerX, trackY + 48);
          ctx.lineTo(cartX, trackY + 48);
          ctx.stroke();
          ctx.font = '700 10px ui-monospace, monospace';
          ctx.fillStyle = STATE_COLORS.x.light;
          ctx.textAlign = 'center';
          ctx.fillText(`x=${fmtSigned(s.x, 2)}m`, (centerX + cartX) / 2, trackY + 59);
        }

        ctx.strokeStyle = '#E53935';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(tipX, tipY);
        ctx.stroke();

        ctx.fillStyle = '#221D19';
        ctx.strokeStyle = '#F26419';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FAF7F2';
        ctx.strokeStyle = '#221D19';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    function frame(ts: number) {
      if (!lastTs) lastTs = ts;
      const frameDt = Math.min((ts - lastTs) / 1000, 0.05);
      lastTs = ts;

      const s = simRef.current;
      s.accumulator += frameDt;
      while (s.accumulator >= PHYSICS.fixedDt) {
        stepPhysics(PHYSICS.fixedDt);
        s.accumulator -= PHYSICS.fixedDt;
      }

      drawCanvas();

      if (ts - lastHudSync > 50) {
        lastHudSync = ts;
        setHud({
          x: s.x,
          v: s.v,
          theta: s.theta,
          omega: s.omega,
          xDdot: s.xDdot,
          u: s.u,
          targetX: s.targetX,
          fell: s.fell,
          uprightSec: s.uprightSec,
          kTerms: [...s.kTerms] as Vec4,
          stateCost: s.stateCost,
          effortCost: s.effortCost,
          costJ: s.costJ,
        });
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!canClickTarget || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const { centerX, pxPerM } = geomRef.current;
    const rawM = (px - centerX) / pxPerM;
    simRef.current.targetX = clamp(Math.round(rawM * 20) / 20, -1.65, 1.65);
  };

  // ==========================================================================
  // 9. SHARED UI HELPERS
  // ==========================================================================
  const renderTelemetryStrip = () => {
    if (level === 3) {
      return (
        <div className="shrink-0 bg-[#221D19] border border-[#3A322B] rounded-xl px-3 py-1.5 grid grid-cols-4 divide-x divide-[#3A322B] text-[#F5F0E8] shadow-sm">
          <div className="px-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono uppercase text-[#A89F96]">Pos (x)</span>
            <span
              className="text-xs font-mono font-bold tabular-nums"
              style={{ color: STATE_COLORS.x.dark }}
            >
              {fmtSigned(hud.x, 2)} m
            </span>
          </div>
          <div className="px-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono uppercase text-[#A89F96]">Speed (v)</span>
            <span className="text-xs font-mono font-bold tabular-nums text-[#5EEAD4]">
              {fmtSigned(hud.v, 2)} m/s
            </span>
          </div>
          <div className="px-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono uppercase text-[#A89F96]">Accel (a)</span>
            <span
              className="text-xs font-mono font-bold tabular-nums"
              style={{ color: STATE_COLORS.v.dark }}
            >
              {fmtSigned(hud.xDdot, 2)} m/s²
            </span>
          </div>
          <div className="px-2 flex items-center justify-between gap-1">
            <span className="text-[10px] font-mono uppercase text-[#A89F96]">Motor (u)</span>
            <span className="text-xs font-mono font-bold tabular-nums text-[#F26419]">
              {fmtSigned(hud.u, 1)} N
            </span>
          </div>
        </div>
      );
    }

    const thetaDeg = (hud.theta * 180) / Math.PI;
    return (
      <div className="shrink-0 bg-[#221D19] border border-[#3A322B] rounded-xl px-2.5 py-1.5 grid grid-cols-5 divide-x divide-[#3A322B] text-[#F5F0E8] shadow-sm">
        <div className="px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[9px] font-mono uppercase text-[#A89F96]">Pos (x)</span>
          <span
            className="text-xs font-mono font-bold tabular-nums"
            style={{ color: STATE_COLORS.x.dark }}
          >
            {fmtSigned(hud.x, 2)} m
          </span>
        </div>
        <div className="px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[9px] font-mono uppercase text-[#A89F96]">Speed (ẋ)</span>
          <span className="text-xs font-mono font-bold tabular-nums text-[#5EEAD4]">
            {fmtSigned(hud.v, 2)} m/s
          </span>
        </div>
        <div className="px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[9px] font-mono uppercase text-[#A89F96]">Angle (θ)</span>
          <span
            className="text-xs font-mono font-bold tabular-nums"
            style={{ color: STATE_COLORS.theta.dark }}
          >
            {fmtSigned(thetaDeg, 1)}°
          </span>
        </div>
        <div className="px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[9px] font-mono uppercase text-[#A89F96]">Ang.Vel</span>
          <span
            className="text-xs font-mono font-bold tabular-nums"
            style={{ color: STATE_COLORS.omega.dark }}
          >
            {fmtSigned(hud.omega, 2)} r/s
          </span>
        </div>
        <div className="px-2 flex flex-col sm:flex-row sm:items-center sm:justify-between">
          <span className="text-[9px] font-mono uppercase text-[#A89F96]">Force (u)</span>
          <span className="text-xs font-mono font-bold tabular-nums text-[#F26419]">
            {fmtSigned(hud.u, 1)} N
          </span>
        </div>
      </div>
    );
  };

  const renderSimCanvasCard = () => (
    <div className="relative flex-1 min-h-[200px] bg-white border border-[#E7E1D6] rounded-xl shadow-[0_4px_18px_rgba(28,25,23,0.05)] overflow-hidden flex flex-col">
      <CornerBrackets color="#F26419" />

      {canClickTarget && (
        <div className="pointer-events-none absolute top-3 left-3.5 z-10 text-[11px] font-medium text-[#78716C] bg-[#FAF7F2]/90 border border-[#E7E1D6] px-2.5 py-0.5 rounded-md">
          Click anywhere on track to move target flag
        </div>
      )}

      {hud.fell && level !== 3 && (
        <div className="absolute inset-0 z-20 bg-[#FAF7F2]/75 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="relative bg-white border border-[#E7E1D6] rounded-xl px-6 py-4 shadow-lg text-center max-w-xs">
            <CornerBrackets color="#E53935" />
            <div className="text-xs font-mono font-bold tracking-widest text-[#E53935] uppercase">
              Pole Fell
            </div>
            <p className="mt-1 text-xs text-[#57534E]">
              {level === 2 && pidMode === 'naive'
                ? 'The two PIDs fought each other and crashed the pole.'
                : 'Press Reset or Spacebar to try again.'}
            </p>
            <button
              type="button"
              onClick={() => resetSim()}
              className="mt-3 px-4 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-white text-xs font-semibold transition active:scale-95 cursor-pointer"
            >
              Reset (Space)
            </button>
          </div>
        </div>
      )}

      <div
        ref={wrapRef}
        className={`flex-1 min-h-0 w-full ${canClickTarget ? 'cursor-crosshair' : ''}`}
      >
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="w-full h-full block touch-none"
        />
      </div>
    </div>
  );

  const renderControlLawConsole = (Kvec: Vec4) => {
    const ex = hud.x - hud.targetX;
    const states: { key: StateKey; val: number; color: string; k: number; term: number }[] = [
      { key: 'x', val: ex, color: STATE_COLORS.x.dark, k: Kvec[0], term: hud.kTerms[0] },
      { key: 'v', val: hud.v, color: STATE_COLORS.v.dark, k: Kvec[1], term: hud.kTerms[1] },
      { key: 'theta', val: hud.theta, color: STATE_COLORS.theta.dark, k: Kvec[2], term: hud.kTerms[2] },
      { key: 'omega', val: hud.omega, color: STATE_COLORS.omega.dark, k: Kvec[3], term: hud.kTerms[3] },
    ];
    return (
      <div className="bg-[#221D19] border border-[#3A322B] rounded-xl p-3 text-[#F5F0E8] shadow-md flex flex-col gap-2">
        <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider">
          <span className="text-[#F26419] font-bold">Live Matrix Control Law</span>
          <span className="text-[#A89F96]">u = −K · x</span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 text-center bg-[#181411] rounded-lg p-2 border border-[#322B25] font-mono">
          {states.map((st, idx) => (
            <div key={st.key} className="flex flex-col gap-0.5">
              <span className="text-[9px] text-[#8C8279]">
                K{idx + 1} · {STATE_COLORS[st.key].label}
              </span>
              <span className="text-[11px] font-bold tabular-nums" style={{ color: st.color }}>
                {st.k.toFixed(1)}
              </span>
              <span className="text-[10px] text-[#D6CFC4] tabular-nums">
                × {fmtSigned(st.val, 2)}
              </span>
              <span
                className="text-[10px] font-bold tabular-nums pt-0.5 border-t border-[#2E2722]"
                style={{ color: st.color }}
              >
                {fmtSigned(st.term, 1)}N
              </span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs font-mono px-1">
          <span className="text-[#A89F96]">Total Motor Force (u):</span>
          <span className="text-sm font-bold text-[#F26419] tabular-nums">
            {fmtSigned(hud.u, 1)} N
          </span>
        </div>
      </div>
    );
  };

  const totalCost = Math.max(0.001, hud.stateCost + hud.effortCost);
  const statePct = Math.round((hud.stateCost / totalCost) * 100);
  const effortPct = 100 - statePct;
  const effortBarPct = Math.min(100, Math.round((Math.abs(hud.u) / PHYSICS.maxForceN) * 100));

  return (
    <div
      className={`eyantra-bg ${className} overflow-hidden flex flex-col text-[#1C1917] select-none`}
    >
      <style>{`
        .lqr-slider {
          -webkit-appearance: none;
          appearance: none;
          height: 5px;
          border-radius: 9999px;
          background: #E7E1D6;
          outline: none;
          cursor: pointer;
        }
        .lqr-slider::-webkit-slider-thumb {
          -webkit-appearance: none;
          appearance: none;
          width: 15px;
          height: 15px;
          border-radius: 9999px;
          background: var(--thumb, #F26419);
          border: 2px solid #FFFFFF;
          box-shadow: 0 1px 4px rgba(28, 25, 23, 0.25);
          transition: transform 0.12s ease;
        }
        .lqr-slider::-webkit-slider-thumb:hover {
          transform: scale(1.15);
        }
        .lqr-slider::-moz-range-thumb {
          width: 15px;
          height: 15px;
          border-radius: 9999px;
          background: var(--thumb, #F26419);
          border: 2px solid #FFFFFF;
          box-shadow: 0 1px 4px rgba(28, 25, 23, 0.25);
        }
      `}</style>

      {/* COMPACT HEADER BAR */}
      <header className="h-[54px] shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-4 flex items-center justify-between gap-3">
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-[#F26419] uppercase flex items-center gap-1.5">
            <span className="inline-block w-3 h-[2px] bg-[#F26419]" />
            STAGE 04 // {levelMeta.eyebrow}
          </span>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1C1917] truncate">
            {levelMeta.titleBefore}
            <span className="text-[#E53935] border-b-[3px] border-[#E53935] pb-[1px]">
              {levelMeta.titleHighlight}
            </span>
            {levelMeta.titleAfter}
          </h2>
        </div>

        <div className="hidden xl:flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF7F2] border border-[#E7E1D6] text-xs text-[#57534E] max-w-[460px] truncate">
          <span className="w-1.5 h-1.5 rounded-full bg-[#F26419] shrink-0" />
          <span className="truncate">{levelMeta.prompt}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(level === 2 || level >= 5) && (
            <button
              type="button"
              onClick={() => pokePole(2.0)}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-xs font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
            >
              Poke Pole
            </button>
          )}
          <button
            type="button"
            onClick={() => resetSim()}
            title="Reset (Space / R)"
            className="px-3 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-xs font-semibold text-white active:scale-95 transition cursor-pointer"
          >
            Reset
          </button>
        </div>
      </header>

      {/* BODY: PREV RAIL | CENTER WORKSPACE | NEXT RAIL */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden">
        {/* LEFT PREV RAIL */}
        <aside className="w-12 sm:w-14 shrink-0 border-r border-[#E7E1D6] bg-white/60 flex items-center justify-center p-1.5">
          <button
            type="button"
            disabled={!prevMeta}
            onClick={() => selectLevel(level - 1)}
            aria-label={
              prevMeta ? `Previous: Level ${prevMeta.id} — ${prevMeta.shortTitle}` : 'First Level'
            }
            className="group relative w-full h-36 max-h-[55%] rounded-xl border border-[#DED7CB] bg-white hover:border-[#F26419] hover:bg-[#FFF7ED] disabled:opacity-30 disabled:pointer-events-none shadow-sm flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
          >
            <span className="text-2xl leading-none font-bold text-[#1C1917] group-hover:text-[#F26419]">
              ‹
            </span>
            <span className="text-[9px] font-mono font-bold tracking-widest text-[#78716C] group-hover:text-[#F26419]">
              PREV
            </span>
            {prevMeta && (
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute left-full ml-2 z-40 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#221D19] text-[#F5F0E8] text-[11px] font-medium shadow-lg">
                L{prevMeta.id}: {prevMeta.shortTitle}
              </span>
            )}
          </button>
        </aside>

        {/* CENTER WORKSPACE */}
        <main className="flex-1 min-h-0 overflow-hidden p-2.5 sm:p-3 flex flex-col gap-2.5">
          {/* LEVEL 1: MANUAL BALANCE */}
          {level === 1 && (
            <>
              {renderSimCanvasCard()}
              {renderTelemetryStrip()}
              <div className="relative shrink-0 bg-white border border-[#E7E1D6] rounded-xl px-4 py-2 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      simRef.current.keys.left = true;
                    }}
                    onPointerUp={() => (simRef.current.keys.left = false)}
                    onPointerLeave={() => (simRef.current.keys.left = false)}
                    onPointerCancel={() => (simRef.current.keys.left = false)}
                    className="px-4 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-bold text-[#1C1917] active:scale-95 transition select-none cursor-pointer"
                  >
                    ◀ Push Left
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
                    className="px-4 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-bold text-[#1C1917] active:scale-95 transition select-none cursor-pointer"
                  >
                    Push Right ▶
                  </button>
                  <span className="hidden md:inline-flex items-center gap-1 ml-2 text-[11px] font-mono text-[#78716C]">
                    Keys:
                    <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] text-[#1C1917]">
                      ←
                    </kbd>
                    <kbd className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] text-[#1C1917]">
                      →
                    </kbd>
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-[#78716C]">
                    Upright Timer
                  </span>
                  <span className="px-3 py-1 rounded-lg bg-[#221D19] text-[#F5F0E8] font-mono text-xs font-bold tabular-nums">
                    {hud.uprightSec.toFixed(1)} s
                  </span>
                </div>
              </div>
            </>
          )}

          {/* LEVEL 2: PID ON INVERTED POLE */}
          {level === 2 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 flex flex-col overflow-y-auto pr-0.5">
                <div className="relative flex-1 bg-white border border-[#E7E1D6] rounded-xl p-3.5 shadow-sm flex flex-col justify-between gap-2.5">
                  <CornerBrackets
                    color={
                      pidMode === 'tuned' ? '#0D9488' : pidMode === 'naive' ? '#E53935' : '#F26419'
                    }
                  />

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#78716C]">
                        PID Strategy (3 Modes)
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
                          pidMode === 'tuned'
                            ? 'bg-[#0D9488]/15 text-[#0D9488]'
                            : pidMode === 'naive'
                              ? 'bg-[#E53935]/15 text-[#E53935]'
                              : 'bg-[#F26419]/15 text-[#F26419]'
                        }`}
                      >
                        {pidMode === 'tuned'
                          ? 'CASCADED (WORKS)'
                          : pidMode === 'naive'
                            ? 'FIGHTING LOOPS'
                            : 'CART DRIFTS'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => selectPidMode('angle')}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition leading-tight cursor-pointer ${
                          pidMode === 'angle'
                            ? 'bg-[#221D19] text-white border-[#221D19]'
                            : 'bg-[#FAF7F2] text-[#1C1917] border-[#DED7CB] hover:border-[#F26419]'
                        }`}
                      >
                        Angle PID Only
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPidMode('naive')}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition leading-tight cursor-pointer ${
                          pidMode === 'naive'
                            ? 'bg-[#E53935] text-white border-[#E53935]'
                            : 'bg-[#FAF7F2] text-[#1C1917] border-[#DED7CB] hover:border-[#E53935]'
                        }`}
                      >
                        Naive Dual PID
                      </button>
                      <button
                        type="button"
                        onClick={() => selectPidMode('tuned')}
                        className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition leading-tight cursor-pointer ${
                          pidMode === 'tuned'
                            ? 'bg-[#0D9488] text-white border-[#0D9488]'
                            : 'bg-[#FAF7F2] text-[#1C1917] border-[#DED7CB] hover:border-[#0D9488]'
                        }`}
                      >
                        Tuned Dual PID
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 py-2 border-y border-[#EFEAE1]">
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                      Inner Loop — Pole Angle PID
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="font-bold text-[#16A34A]">Kp_θ</span>
                          <span className="font-bold tabular-nums">{pidKpT.toFixed(0)}</span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={120}
                          step={1}
                          value={pidKpT}
                          style={sliderThumbStyle('#16A34A')}
                          onChange={(e) => setPidKpT(parseFloat(e.target.value))}
                          className="lqr-slider w-full"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="font-bold text-[#F26419]">Ki_θ</span>
                          <span className="font-bold tabular-nums">{pidKiT.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          step={0.5}
                          value={pidKiT}
                          style={sliderThumbStyle('#F26419')}
                          onChange={(e) => setPidKiT(parseFloat(e.target.value))}
                          className="lqr-slider w-full"
                        />
                      </div>
                      <div className="flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="font-bold text-[#2563EB]">Kd_θ</span>
                          <span className="font-bold tabular-nums">{pidKdT.toFixed(1)}</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={30}
                          step={0.5}
                          value={pidKdT}
                          style={sliderThumbStyle('#2563EB')}
                          onChange={(e) => setPidKdT(parseFloat(e.target.value))}
                          className="lqr-slider w-full"
                        />
                      </div>
                    </div>

                    <div
                      className={`mt-1 flex flex-col gap-1.5 transition-opacity ${
                        pidMode === 'angle' ? 'opacity-35 pointer-events-none' : 'opacity-100'
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                        Outer Loop — Cart Position PD {pidMode === 'angle' ? '(Disabled)' : ''}
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[11px] font-mono">
                            <span className="font-bold text-[#E53935]">Kp_x</span>
                            <span className="font-bold tabular-nums">
                              {pidMode === 'tuned' ? pidKpX.toFixed(2) : pidKpX.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={pidMode === 'tuned' ? 0.01 : 1}
                            max={pidMode === 'tuned' ? 0.25 : 20}
                            step={pidMode === 'tuned' ? 0.01 : 0.5}
                            value={pidKpX}
                            style={sliderThumbStyle('#E53935')}
                            onChange={(e) => setPidKpX(parseFloat(e.target.value))}
                            className="lqr-slider w-full"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <div className="flex justify-between text-[11px] font-mono">
                            <span className="font-bold text-[#0D9488]">Kd_x</span>
                            <span className="font-bold tabular-nums">
                              {pidMode === 'tuned' ? pidKdX.toFixed(2) : pidKdX.toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={pidMode === 'tuned' ? 0.01 : 0}
                            max={pidMode === 'tuned' ? 0.35 : 10}
                            step={pidMode === 'tuned' ? 0.01 : 0.5}
                            value={pidKdX}
                            style={sliderThumbStyle('#0D9488')}
                            onChange={(e) => setPidKdX(parseFloat(e.target.value))}
                            className="lqr-slider w-full"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] p-2.5 text-[11px] text-[#57534E] leading-relaxed">
                    {pidMode === 'angle' && (
                      <>
                        <strong className="text-[#1C1917]">Angle PID Only:</strong> Keeps the pole
                        upright, but ignores cart position — the cart drifts off the track.
                      </>
                    )}
                    {pidMode === 'naive' && (
                      <>
                        <strong className="text-[#E53935]">Naive Dual PID:</strong> Pushing the cart
                        directly toward the flag tips the pole the wrong way — both loops fight and
                        crash.
                      </>
                    )}
                    {pidMode === 'tuned' && (
                      <>
                        <strong className="text-[#0D9488]">Tuned Cascaded PID Works!</strong> Click
                        the track or press <em>Poke Pole</em>. Yet hand-tuning{' '}
                        <strong className="text-[#1C1917]">5 coupled gains</strong> is fragile and
                        doesn&apos;t scale — that&apos;s why engineers use{' '}
                        <strong className="text-[#F26419]">State-Space &amp; LQR</strong>.
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LEVEL 3: STATE-SPACE (1D CAR) */}
          {level === 3 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}

                <div className="relative shrink-0 bg-white border border-[#E7E1D6] rounded-xl p-3 shadow-sm flex flex-col gap-2.5">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="font-semibold text-[#1C1917]">Mass (m)</span>
                        <span className="font-bold text-[#F26419] tabular-nums">
                          {carMass.toFixed(1)} kg
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={5.0}
                        step={0.1}
                        value={carMass}
                        onMouseDown={() => setCarHighlight('both')}
                        onMouseUp={() => setCarHighlight('')}
                        onChange={(e) => setCarMass(parseFloat(e.target.value))}
                        className="lqr-slider w-full"
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="font-semibold text-[#1C1917]">Friction (b)</span>
                        <span className="font-bold text-[#0D9488] tabular-nums">
                          {carFriction.toFixed(1)} N·s/m
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.0}
                        max={3.0}
                        step={0.1}
                        value={carFriction}
                        style={sliderThumbStyle('#0D9488')}
                        onMouseDown={() => setCarHighlight('a')}
                        onMouseUp={() => setCarHighlight('')}
                        onChange={(e) => setCarFriction(parseFloat(e.target.value))}
                        className="lqr-slider w-full"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#EFEAE1]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          simRef.current.keys.left = true;
                          setCarHighlight('b');
                        }}
                        onPointerUp={() => {
                          simRef.current.keys.left = false;
                          setCarHighlight('');
                        }}
                        onPointerLeave={() => {
                          simRef.current.keys.left = false;
                          setCarHighlight('');
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-mono font-bold active:scale-95 transition select-none cursor-pointer"
                      >
                        ◀ Push Motor (−u)
                      </button>
                      <button
                        type="button"
                        onPointerDown={(e) => {
                          e.preventDefault();
                          simRef.current.keys.right = true;
                          setCarHighlight('b');
                        }}
                        onPointerUp={() => {
                          simRef.current.keys.right = false;
                          setCarHighlight('');
                        }}
                        onPointerLeave={() => {
                          simRef.current.keys.right = false;
                          setCarHighlight('');
                        }}
                        className="px-3.5 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-mono font-bold active:scale-95 transition select-none cursor-pointer"
                      >
                        Push Motor (+u) ▶
                      </button>
                    </div>
                    <span className="text-[11px] font-mono text-[#78716C] hidden sm:inline">
                      or hold ← / → keys
                    </span>
                  </div>
                </div>
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8] shadow-lg flex flex-col justify-between gap-3 overflow-y-auto">
                <div className="border-b border-[#3A322B] pb-2">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-bold">
                    Live State-Space Model
                  </div>
                  <div className="text-sm font-mono font-bold mt-0.5">ẋ = A · x + B · u</div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-2.5 font-mono text-[11px] space-y-1 text-[#D6CFC4]">
                  <div>1) ẋ = v</div>
                  <div>
                    2) v̇ = −(b/m)·v + (1/m)·u ={' '}
                    <span className="text-[#5EEAD4]">−{(carFriction / carMass).toFixed(2)}</span>·v
                    + <span className="text-[#F26419]">{(1 / carMass).toFixed(2)}</span>·u
                  </div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-3 flex items-center justify-center gap-2 font-mono text-xs overflow-x-auto">
                  <div className="border-l-2 border-r-2 border-[#78716C] px-2 py-1 rounded-sm text-center space-y-1">
                    <div className="text-[#F87171]">{fmtSigned(hud.v, 2)}</div>
                    <div className="text-[#FB923C]">{fmtSigned(hud.xDdot, 2)}</div>
                  </div>
                  <span>=</span>
                  <div className="border-l-2 border-r-2 border-[#5EEAD4] px-2.5 py-1 rounded-sm grid grid-cols-2 gap-x-3 gap-y-1 text-center">
                    <span className="text-[#78716C]">0</span>
                    <span>1</span>
                    <span className="text-[#78716C]">0</span>
                    <span
                      className={`px-1 rounded font-bold transition ${
                        carHighlight === 'a' || carHighlight === 'both'
                          ? 'bg-[#F26419] text-white'
                          : 'text-[#5EEAD4]'
                      }`}
                    >
                      −{(carFriction / carMass).toFixed(2)}
                    </span>
                  </div>
                  <div className="border-l-2 border-r-2 border-[#78716C] px-2 py-1 rounded-sm text-center space-y-1">
                    <div className="text-[#F87171]">{fmtSigned(hud.x, 2)}</div>
                    <div className="text-[#FB923C]">{fmtSigned(hud.v, 2)}</div>
                  </div>
                  <span>+</span>
                  <div className="border-l-2 border-r-2 border-[#F26419] px-2 py-1 rounded-sm text-center space-y-1">
                    <div className="text-[#78716C]">0</div>
                    <div
                      className={`px-1 rounded font-bold transition ${
                        carHighlight === 'b' ||
                        carHighlight === 'both' ||
                        Math.abs(hud.u) > 0.1
                          ? 'bg-[#F26419] text-white'
                          : 'text-[#F26419]'
                      }`}
                    >
                      {(1 / carMass).toFixed(2)}
                    </div>
                  </div>
                  <span className="text-[#F26419] font-bold">({fmtSigned(hud.u, 0)})</span>
                </div>

                <div className="text-[11px] text-[#A89F96] leading-relaxed space-y-1">
                  <div>
                    <strong className="text-[#5EEAD4]">Matrix A</strong> = how the car behaves on its
                    own (friction slows it down).
                  </div>
                  <div>
                    <strong className="text-[#F26419]">Matrix B</strong> = how your motor force{' '}
                    <em>u</em> accelerates the car.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LEVEL 4: 4 STATE VARIABLES */}
          {level === 4 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
                <div className="shrink-0 bg-white border border-[#E7E1D6] rounded-xl px-4 py-2 shadow-sm flex items-center justify-between gap-2">
                  <span className="text-xs text-[#57534E]">
                    Disturb the system and watch all 4 numbers react together:
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => pushCart(1.8)}
                      className="px-3 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F3ECE2] border border-[#DED7CB] text-xs font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
                    >
                      Push Cart
                    </button>
                    <button
                      type="button"
                      onClick={() => pokePole(2.2)}
                      className="px-3 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-xs font-semibold text-white active:scale-95 transition cursor-pointer"
                    >
                      Nudge Pole
                    </button>
                  </div>
                </div>
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8] shadow-lg flex flex-col justify-between gap-3 overflow-y-auto">
                <div className="border-b border-[#3A322B] pb-2 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-bold">
                      4-State Vector
                    </div>
                    <div className="text-sm font-mono font-bold">x = [ x, ẋ, θ, θ̇ ]ᵀ</div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#181411] text-[#5EEAD4] border border-[#322B25]">
                    LIVE 4×1
                  </span>
                </div>

                <div className="flex-1 flex flex-col justify-center gap-2.5">
                  {(
                    [
                      { key: 'x', val: hud.x, unit: 'm', desc: 'Cart Position from center' },
                      { key: 'v', val: hud.v, unit: 'm/s', desc: 'Cart Velocity' },
                      {
                        key: 'theta',
                        val: (hud.theta * 180) / Math.PI,
                        unit: 'deg',
                        desc: 'Pole Tilt Angle',
                      },
                      { key: 'omega', val: hud.omega, unit: 'rad/s', desc: 'Pole Angular Velocity' },
                    ] as { key: StateKey; val: number; unit: string; desc: string }[]
                  ).map((row) => (
                    <div
                      key={row.key}
                      className="bg-[#181411] border border-[#322B25] rounded-lg px-3 py-2 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-7 h-7 rounded-md flex items-center justify-center font-mono text-sm font-bold bg-[#221D19]"
                          style={{ color: STATE_COLORS[row.key].dark }}
                        >
                          {STATE_COLORS[row.key].label}
                        </span>
                        <div>
                          <div className="text-xs font-semibold text-[#F5F0E8]">
                            {STATE_COLORS[row.key].name}
                          </div>
                          <div className="text-[10px] text-[#8C8279]">{row.desc}</div>
                        </div>
                      </div>
                      <span
                        className="font-mono text-sm font-bold tabular-nums"
                        style={{ color: STATE_COLORS[row.key].dark }}
                      >
                        {fmtSigned(row.val, 2)}{' '}
                        <span className="text-[10px] font-normal text-[#8C8279]">{row.unit}</span>
                      </span>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-[#A89F96] leading-snug">
                  Notice how nudging the pole immediately changes{' '}
                  <span className="text-[#F87171]">x</span> and{' '}
                  <span className="text-[#FB923C]">ẋ</span> too — all 4 states are coupled.
                </p>
              </div>
            </div>
          )}

          {/* LEVEL 5: MANUAL STATE FEEDBACK */}
          {level === 5 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 flex flex-col justify-between gap-3 overflow-y-auto pr-0.5">
                <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-3.5 shadow-sm flex flex-col gap-2.5">
                  <CornerBrackets color="#F26419" />
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1C1917]">
                      Tune Gain Vector K
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setManualK([...WORKING_K] as Vec4);
                        resetSim();
                      }}
                      className="px-2.5 py-1 rounded-md bg-[#0D9488] hover:bg-[#0F766E] text-white text-[11px] font-semibold transition active:scale-95 cursor-pointer"
                    >
                      Load Working K
                    </button>
                  </div>

                  {[
                    { idx: 0, label: 'K₁ (Cart Pos x)', min: -25, max: 5, step: 0.5, color: STATE_COLORS.x.light },
                    { idx: 1, label: 'K₂ (Cart Vel ẋ)', min: -25, max: 5, step: 0.5, color: STATE_COLORS.v.light },
                    { idx: 2, label: 'K₃ (Pole Angle θ)', min: -110, max: 0, step: 1, color: STATE_COLORS.theta.light },
                    { idx: 3, label: 'K₄ (Ang. Vel θ̇)', min: -30, max: 0, step: 0.5, color: STATE_COLORS.omega.light },
                  ].map((item) => (
                    <div key={item.idx} className="flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="font-semibold" style={{ color: item.color }}>
                          {item.label}
                        </span>
                        <span className="font-bold tabular-nums">{manualK[item.idx].toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={item.min}
                        max={item.max}
                        step={item.step}
                        value={manualK[item.idx]}
                        style={sliderThumbStyle(item.color)}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          setManualK((prev) => {
                            const next: Vec4 = [...prev] as Vec4;
                            next[item.idx] = v;
                            return next;
                          });
                        }}
                        className="lqr-slider w-full"
                      />
                    </div>
                  ))}
                </div>

                {renderControlLawConsole(manualK)}
              </div>
            </div>
          )}

          {/* LEVEL 6: ENTER LQR — Q MATRIX */}
          {level === 6 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
                <div className="relative shrink-0 bg-white border border-[#E7E1D6] rounded-xl p-3 shadow-sm grid grid-cols-2 gap-5">
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-[#E53935]">Position Priority (Qₓ)</span>
                      <span className="font-bold tabular-nums">{qX.toFixed(0)}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      step={1}
                      value={qX}
                      style={sliderThumbStyle('#E53935')}
                      onChange={(e) => setQX(parseFloat(e.target.value))}
                      className="lqr-slider w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-[#16A34A]">Angle Priority (Q_θ)</span>
                      <span className="font-bold tabular-nums">{qTheta.toFixed(0)}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={150}
                      step={1}
                      value={qTheta}
                      style={sliderThumbStyle('#16A34A')}
                      onChange={(e) => setQTheta(parseFloat(e.target.value))}
                      className="lqr-slider w-full"
                    />
                  </div>
                </div>
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8] shadow-lg flex flex-col justify-between gap-3 overflow-y-auto">
                <div className="border-b border-[#3A322B] pb-2">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-bold">
                    Diagonal Penalty Matrix Q
                  </div>
                  <div className="text-xs text-[#A89F96] mt-0.5">
                    Zeros are faded — Q is just 4 separate weights!
                  </div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-3 flex items-center justify-center font-mono text-xs">
                  <span className="mr-2 text-[#A89F96]">Q =</span>
                  <div className="border-l-2 border-r-2 border-[#F26419] px-3 py-1.5 grid grid-cols-4 gap-x-4 gap-y-1.5 text-center">
                    <span className="font-bold text-[#F87171]">{qX.toFixed(0)}</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>

                    <span className="text-[#443B34]">0</span>
                    <span className="font-bold text-[#FB923C]">1.5</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>

                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="font-bold text-[#4ADE80]">{qTheta.toFixed(0)}</span>
                    <span className="text-[#443B34]">0</span>

                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="text-[#443B34]">0</span>
                    <span className="font-bold text-[#60A5FA]">3.0</span>
                  </div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-2.5 font-mono text-[11px] space-y-1">
                  <div className="text-[#A89F96]">Expanded State Cost (xᵀQx):</div>
                  <div>
                    <span className="text-[#F87171]">{qX.toFixed(0)}·x²</span> +{' '}
                    <span className="text-[#4ADE80]">{qTheta.toFixed(0)}·θ²</span> + … ={' '}
                    <strong className="text-[#F26419] tabular-nums">
                      {hud.stateCost.toFixed(2)}
                    </strong>
                  </div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-2.5 font-mono">
                  <div className="text-[10px] uppercase tracking-wider text-[#5EEAD4] font-bold mb-1">
                    Auto-Computed Optimal K (Read-Only)
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center text-xs font-bold tabular-nums">
                    <span className="text-[#F87171]">{computedLqrK[0].toFixed(1)}</span>
                    <span className="text-[#FB923C]">{computedLqrK[1].toFixed(1)}</span>
                    <span className="text-[#4ADE80]">{computedLqrK[2].toFixed(1)}</span>
                    <span className="text-[#60A5FA]">{computedLqrK[3].toFixed(1)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* LEVEL 7: THE R MATRIX */}
          {level === 7 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
                <div className="relative shrink-0 bg-white border border-[#E7E1D6] rounded-xl p-3 shadow-sm flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1 flex flex-col gap-1">
                      <div className="flex justify-between text-xs font-mono">
                        <span className="font-bold text-[#F26419]">Motor Effort Penalty (R)</span>
                        <span className="font-bold tabular-nums">{rWeight.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={6.0}
                        step={0.05}
                        value={rWeight}
                        onChange={(e) => setRWeight(parseFloat(e.target.value))}
                        className="lqr-slider w-full"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setRWeight(0.08);
                        pokePole(2.0);
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-[#E53935]/10 hover:bg-[#E53935]/20 border border-[#E53935]/40 text-xs font-semibold text-[#E53935] transition active:scale-95 cursor-pointer"
                    >
                      Aggressive (Low R = 0.08)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRWeight(4.5);
                        pokePole(2.0);
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-[#0D9488]/10 hover:bg-[#0D9488]/20 border border-[#0D9488]/40 text-xs font-semibold text-[#0D9488] transition active:scale-95 cursor-pointer"
                    >
                      Smooth &amp; Efficient (High R = 4.5)
                    </button>
                  </div>
                </div>
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8] shadow-lg flex flex-col justify-between gap-3 overflow-y-auto">
                <div className="border-b border-[#3A322B] pb-2">
                  <div className="text-[10px] font-mono uppercase tracking-widest text-[#F26419] font-bold">
                    Performance vs. Energy Trade-Off
                  </div>
                  <div className="text-sm font-mono font-bold mt-0.5">J = ∫ (xᵀQx + R·u²) dt</div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-3 space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[#A89F96]">Live Motor Effort (|u|)</span>
                    <span className="font-bold text-[#F26419] tabular-nums">
                      {Math.abs(hud.u).toFixed(1)} N ({effortBarPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#2E2722] overflow-hidden">
                    <div
                      className="h-full bg-[#F26419] transition-all duration-75"
                      style={{ width: `${effortBarPct}%` }}
                    />
                  </div>
                </div>

                <div className="bg-[#181411] border border-[#322B25] rounded-lg p-3 space-y-2">
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-[#4ADE80]">
                      Error Cost (xᵀQx): {hud.stateCost.toFixed(1)}
                    </span>
                    <span className="text-[#F26419]">Effort (R·u²): {hud.effortCost.toFixed(1)}</span>
                  </div>
                  <div className="h-3 w-full rounded-full bg-[#2E2722] overflow-hidden flex">
                    <div
                      className="h-full bg-[#4ADE80] transition-all duration-75"
                      style={{ width: `${statePct}%` }}
                    />
                    <div
                      className="h-full bg-[#F26419] transition-all duration-75"
                      style={{ width: `${effortPct}%` }}
                    />
                  </div>
                </div>

                <p className="text-[11px] text-[#A89F96] leading-relaxed">
                  <strong className="text-[#F5F0E8]">Low R</strong> snaps back fast with high motor
                  force. <strong className="text-[#F5F0E8]">High R</strong> glides smoothly and saves
                  battery energy.
                </p>
              </div>
            </div>
          )}

          {/* LEVEL 8: FULL LQR LAB */}
          {level === 8 && (
            <div className="flex-1 min-h-0 grid grid-cols-12 gap-3">
              <div className="col-span-12 lg:col-span-7 min-h-0 flex flex-col gap-2.5">
                {renderSimCanvasCard()}
                {renderTelemetryStrip()}
              </div>

              <div className="col-span-12 lg:col-span-5 min-h-0 flex flex-col justify-between gap-2.5 overflow-y-auto pr-0.5">
                <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-xl p-3 shadow-sm flex items-center justify-between">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-bold">
                      Cumulative Cost Score (J)
                    </div>
                    <div className="text-xs text-[#57534E]">Lower J = better optimal trade-off</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-lg font-mono font-extrabold text-[#0D9488] tabular-nums">
                      {hud.costJ.toFixed(1)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        simRef.current.costJ = 0;
                      }}
                      className="px-2 py-1 rounded-md bg-[#FAF7F2] hover:bg-[#EFEAE1] border border-[#DED7CB] text-[10px] font-mono font-bold text-[#1C1917] cursor-pointer"
                    >
                      Zero J
                    </button>
                  </div>
                </div>

                <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-3 shadow-sm flex flex-col gap-2">
                  <CornerBrackets color="#F26419" />
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-[#E53935]">Qₓ (Position)</span>
                      <span className="font-bold tabular-nums">{qX.toFixed(0)}</span>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={100}
                      step={1}
                      value={qX}
                      style={sliderThumbStyle('#E53935')}
                      onChange={(e) => setQX(parseFloat(e.target.value))}
                      className="lqr-slider w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-[#16A34A]">Q_θ (Pole Angle)</span>
                      <span className="font-bold tabular-nums">{qTheta.toFixed(0)}</span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={150}
                      step={1}
                      value={qTheta}
                      style={sliderThumbStyle('#16A34A')}
                      onChange={(e) => setQTheta(parseFloat(e.target.value))}
                      className="lqr-slider w-full"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <div className="flex justify-between text-xs font-mono">
                      <span className="font-bold text-[#F26419]">R (Motor Effort)</span>
                      <span className="font-bold tabular-nums">{rWeight.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={6.0}
                      step={0.05}
                      value={rWeight}
                      onChange={(e) => setRWeight(parseFloat(e.target.value))}
                      className="lqr-slider w-full"
                    />
                  </div>
                </div>

                {renderControlLawConsole(computedLqrK)}
              </div>
            </div>
          )}
        </main>

        {/* RIGHT NEXT RAIL */}
        <aside className="w-12 sm:w-14 shrink-0 border-l border-[#E7E1D6] bg-white/60 flex items-center justify-center p-1.5">
          <button
            type="button"
            disabled={!nextMeta}
            onClick={() => selectLevel(level + 1)}
            aria-label={
              nextMeta ? `Next: Level ${nextMeta.id} — ${nextMeta.shortTitle}` : 'Final Level'
            }
            className="group relative w-full h-36 max-h-[55%] rounded-xl border border-[#F26419]/40 bg-[#F26419] hover:bg-[#EA580C] disabled:opacity-25 disabled:bg-[#D6CFC4] disabled:border-[#DED7CB] disabled:pointer-events-none shadow-sm flex flex-col items-center justify-center gap-1 transition active:scale-95 cursor-pointer"
          >
            <span className="text-2xl leading-none font-bold text-white">›</span>
            <span className="text-[9px] font-mono font-bold tracking-widest text-white/95">
              NEXT
            </span>
            {nextMeta && (
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-full mr-2 z-40 whitespace-nowrap px-2.5 py-1 rounded-lg bg-[#221D19] text-[#F5F0E8] text-[11px] font-medium shadow-lg">
                L{nextMeta.id}: {nextMeta.shortTitle}
              </span>
            )}
          </button>
        </aside>
      </div>
    </div>
  );
}
