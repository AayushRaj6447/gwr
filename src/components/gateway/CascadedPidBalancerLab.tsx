'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';

// ============================================================================
// 1. COUPLED INVERTED PENDULUM PHYSICS CONSTANTS (50 Hz / 10 Substeps)
// ============================================================================
const FRAME_DT = 0.02; // 50 Hz control loop
const SUBSTEPS = 10;
const SUB_DT = FRAME_DT / SUBSTEPS; // 0.002 s RK4 step

const M_WHEEL = 0.6; // Wheel/axle mass (kg)
const M_BODY = 1.2; // Pendulum body mass (kg)
const L_COM = 0.28; // Axle to CoM distance (m)
const I_BODY = (M_BODY * L_COM * L_COM) / 3.0; // Body inertia about CoM
const GRAVITY = 9.81;
const B_X = 0.15; // Rolling friction
const B_THETA = 0.02; // Pivot damping
const WHEEL_RADIUS = 0.065;
const MAX_FORCE = 35.0; // Motor force clamp (N)
const FALL_RAD = (72 * Math.PI) / 180;
const TRACK_LIMIT = 3.2; // Half-width of visible track (m)

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

interface CascadedPreset {
  name: string;
  useOuter: boolean;
  kpOut: number;
  kiOut: number;
  kdOut: number;
  maxTiltDeg: number;
  kpIn: number;
  kiIn: number;
  kdIn: number;
  initTiltDeg: number;
  targetX: number;
}

const PRESETS: readonly CascadedPreset[] = [
  {
    name: 'Inner Only (No Hold)',
    useOuter: false,
    kpOut: 0.18,
    kiOut: 0.02,
    kdOut: 0.22,
    maxTiltDeg: 15,
    kpIn: 80,
    kiIn: 0,
    kdIn: 12,
    initTiltDeg: 4,
    targetX: 0.0,
  },
  {
    name: 'Inner Low Kp (Falls)',
    useOuter: false,
    kpOut: 0.18,
    kiOut: 0.02,
    kdOut: 0.22,
    maxTiltDeg: 15,
    kpIn: 14,
    kiIn: 0,
    kdIn: 1.5,
    initTiltDeg: 3,
    targetX: 0.0,
  },
  {
    name: 'Inner P-Only (Wobbles)',
    useOuter: false,
    kpOut: 0.18,
    kiOut: 0.02,
    kdOut: 0.22,
    maxTiltDeg: 15,
    kpIn: 55,
    kiIn: 0,
    kdIn: 0,
    initTiltDeg: 4,
    targetX: 0.0,
  },
  {
    name: 'Cascaded Tuned',
    useOuter: true,
    kpOut: 0.18,
    kiOut: 0.02,
    kdOut: 0.22,
    maxTiltDeg: 15,
    kpIn: 85,
    kiIn: 0,
    kdIn: 14,
    initTiltDeg: 0,
    targetX: 1.2,
  },
  {
    name: 'Aggressive Outer',
    useOuter: true,
    kpOut: 0.55,
    kiOut: 0.0,
    kdOut: 0.05,
    maxTiltDeg: 18,
    kpIn: 85,
    kiIn: 0,
    kdIn: 14,
    initTiltDeg: 0,
    targetX: 1.2,
  },
];

// ============================================================================
// 2. NONLINEAR CART-POLE / SELF-BALANCING RK4 DYNAMICS
// ============================================================================
interface PendulumState {
  x: number;
  v: number;
  theta: number;
  omega: number;
}

function derivatives(state: PendulumState, force: number) {
  const { v, theta, omega } = state;
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  const mTot = M_WHEEL + M_BODY;
  const iTot = I_BODY + M_BODY * L_COM * L_COM;
  const ml = M_BODY * L_COM;

  const rhs1 = force - B_X * v + ml * sinT * omega * omega;
  const rhs2 = ml * GRAVITY * sinT - B_THETA * omega;

  const det = mTot * iTot - ml * ml * cosT * cosT;
  const xDD = (iTot * rhs1 - ml * cosT * rhs2) / det;
  const thetaDD = (mTot * rhs2 - ml * cosT * rhs1) / det;

  return { dx: v, dv: xDD, dtheta: omega, domega: thetaDD };
}

function rk4Step(state: PendulumState, force: number, dt: number): PendulumState {
  const k1 = derivatives(state, force);

  const s2: PendulumState = {
    x: state.x + 0.5 * dt * k1.dx,
    v: state.v + 0.5 * dt * k1.dv,
    theta: state.theta + 0.5 * dt * k1.dtheta,
    omega: state.omega + 0.5 * dt * k1.domega,
  };
  const k2 = derivatives(s2, force);

  const s3: PendulumState = {
    x: state.x + 0.5 * dt * k2.dx,
    v: state.v + 0.5 * dt * k2.dv,
    theta: state.theta + 0.5 * dt * k2.dtheta,
    omega: state.omega + 0.5 * dt * k2.domega,
  };
  const k3 = derivatives(s3, force);

  const s4: PendulumState = {
    x: state.x + dt * k3.dx,
    v: state.v + dt * k3.dv,
    theta: state.theta + dt * k3.dtheta,
    omega: state.omega + dt * k3.domega,
  };
  const k4 = derivatives(s4, force);

  return {
    x: state.x + (dt / 6) * (k1.dx + 2 * k2.dx + 2 * k3.dx + k4.dx),
    v: state.v + (dt / 6) * (k1.dv + 2 * k2.dv + 2 * k3.dv + k4.dv),
    theta: state.theta + (dt / 6) * (k1.dtheta + 2 * k2.dtheta + 2 * k3.dtheta + k4.dtheta),
    omega: state.omega + (dt / 6) * (k1.domega + 2 * k2.domega + 2 * k3.domega + k4.domega),
  };
}

interface ScopeSample {
  thetaDeg: number;
  thetaRefDeg: number;
  xErr: number;
}

export interface CascadedPidBalancerLabProps {
  className?: string;
}

// ============================================================================
// 3. MAIN CASCADED PID BALANCER COMPONENT
// ============================================================================
export function CascadedPidBalancerLab({
  className = 'h-full w-full',
}: CascadedPidBalancerLabProps) {
  const [useOuter, setUseOuter] = useState(true);
  const [kpOut, setKpOut] = useState(0.18);
  const [kiOut, setKiOut] = useState(0.02);
  const [kdOut, setKdOut] = useState(0.22);
  const [maxTiltDeg, setMaxTiltDeg] = useState(15);

  const [kpIn, setKpIn] = useState(85);
  const [kiIn, setKiIn] = useState(0);
  const [kdIn, setKdIn] = useState(14);

  const [activePreset, setActivePreset] = useState<string>('Cascaded Tuned');
  const [paused, setPaused] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  const [hud, setHud] = useState({
    x: 0,
    targetX: 1.2,
    thetaDeg: 0,
    thetaRefDeg: 0,
    force: 0,
    fallen: false,
    balancedSec: 0,
  });

  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const simWrapRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeWrapRef = useRef<HTMLDivElement | null>(null);
  const simSizeRef = useRef({ w: 640, h: 360 });
  const scopeSizeRef = useRef({ w: 640, h: 110 });

  const controlsRef = useRef({
    useOuter,
    kpOut,
    kiOut,
    kdOut,
    maxTiltDeg,
    kpIn,
    kiIn,
    kdIn,
    paused,
  });

  useEffect(() => {
    controlsRef.current = {
      useOuter,
      kpOut,
      kiOut,
      kdOut,
      maxTiltDeg,
      kpIn,
      kiIn,
      kdIn,
      paused,
    };
  }, [useOuter, kpOut, kiOut, kdOut, maxTiltDeg, kpIn, kiIn, kdIn, paused]);

  const simRef = useRef<{
    x: number;
    v: number;
    theta: number;
    omega: number;
    wheelAngle: number;
    targetX: number;
    thetaRef: number;
    force: number;
    intOut: number;
    intIn: number;
    fallen: boolean;
    balancedSec: number;
    pushTicks: number;
    pushForce: number;
    history: ScopeSample[];
  }>({
    x: 0,
    v: 0,
    theta: 0,
    omega: 0,
    wheelAngle: 0,
    targetX: 1.2,
    thetaRef: 0,
    force: 0,
    intOut: 0,
    intIn: 0,
    fallen: false,
    balancedSec: 0,
    pushTicks: 0,
    pushForce: 0,
    history: [],
  });

  const getTransform = useCallback((w: number, h: number) => {
    const scale = Math.max(40, Math.min(w / (TRACK_LIMIT * 2.15), h / 1.45));
    const groundY = h * 0.74;
    const cx = w * 0.5;
    return {
      scale,
      groundY,
      toScreen: (wx: number, wy: number) => ({ x: cx + wx * scale, y: groundY - wy * scale }),
      toWorldX: (sx: number) => (sx - cx) / scale,
    };
  }, []);

  const resetBot = useCallback((initTiltDeg = 0, newTargetX: number | null = null) => {
    const s = simRef.current;
    s.x = 0;
    s.v = 0;
    s.theta = initTiltDeg * DEG2RAD;
    s.omega = 0;
    s.wheelAngle = 0;
    if (newTargetX !== null) s.targetX = newTargetX;
    s.thetaRef = 0;
    s.force = 0;
    s.intOut = 0;
    s.intIn = 0;
    s.fallen = false;
    s.balancedSec = 0;
    s.pushTicks = 0;
    s.pushForce = 0;
    s.history = [];
    setHud({
      x: 0,
      targetX: s.targetX,
      thetaDeg: initTiltDeg,
      thetaRefDeg: 0,
      force: 0,
      fallen: false,
      balancedSec: 0,
    });
  }, []);

  const applyPreset = (p: CascadedPreset) => {
    setUseOuter(p.useOuter);
    setKpOut(p.kpOut);
    setKiOut(p.kiOut);
    setKdOut(p.kdOut);
    setMaxTiltDeg(p.maxTiltDeg);
    setKpIn(p.kpIn);
    setKiIn(p.kiIn);
    setKdIn(p.kdIn);
    setActivePreset(p.name);
    setPaused(false);
    resetBot(p.initTiltDeg, p.targetX);
  };

  const triggerPush = (dir: -1 | 1) => {
    const s = simRef.current;
    if (s.fallen) return;
    s.omega += dir * 1.45;
    s.pushForce = dir * 12;
    s.pushTicks = 10;
  };

  // Spacebar pause/resume & R to reset
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'BUTTON' || tag === 'TEXTAREA') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        resetBot(0);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetBot]);

  // Resize canvases with DPR scaling
  const syncCanvasSizes = useCallback(() => {
    const resizeOne = (
      canvas: HTMLCanvasElement | null,
      wrap: HTMLDivElement | null,
      sizeOut: React.MutableRefObject<{ w: number; h: number }>
    ) => {
      if (!canvas || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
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
      sizeOut.current = { w: rect.width, h: rect.height };
    };

    resizeOne(simCanvasRef.current, simWrapRef.current, simSizeRef);
    resizeOne(scopeCanvasRef.current, scopeWrapRef.current, scopeSizeRef);
  }, []);

  useEffect(() => {
    syncCanvasSizes();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSizes) : null;
    if (ro) {
      if (simWrapRef.current) ro.observe(simWrapRef.current);
      if (scopeWrapRef.current) ro.observe(scopeWrapRef.current);
    } else {
      window.addEventListener('resize', syncCanvasSizes);
    }
    const rafId = requestAnimationFrame(syncCanvasSizes);
    return () => {
      cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      else window.removeEventListener('resize', syncCanvasSizes);
    };
  }, [syncCanvasSizes]);

  // Main 50 Hz Physics + Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;

    const stepPhysics = () => {
      const s = simRef.current;
      const c = controlsRef.current;
      if (c.paused || s.fallen) return;

      // 1. OUTER LOOP: Position -> Reference Tilt Angle (theta_ref)
      let thetaRef = 0;
      const xErr = s.targetX - s.x;
      if (c.useOuter) {
        s.intOut = Math.max(-2.0, Math.min(2.0, s.intOut + xErr * FRAME_DT));
        const rawRef = c.kpOut * xErr + c.kiOut * s.intOut - c.kdOut * s.v;
        const maxRad = c.maxTiltDeg * DEG2RAD;
        thetaRef = Math.max(-maxRad, Math.min(maxRad, rawRef));
      } else {
        s.intOut = 0;
      }
      s.thetaRef = thetaRef;

      // 2. INNER LOOP: Tilt Angle -> Wheel Force (u)
      const thetaErr = s.theta - thetaRef;
      s.intIn = Math.max(-1.5, Math.min(1.5, s.intIn + thetaErr * FRAME_DT));
      const rawForce = c.kpIn * thetaErr + c.kiIn * s.intIn + c.kdIn * s.omega;
      const force = Math.max(-MAX_FORCE, Math.min(MAX_FORCE, rawForce));
      s.force = force;

      if (s.pushTicks > 0) s.pushTicks -= 1;
      else s.pushForce = 0;

      // 3. 10 RK4 Substeps (dt = 0.002 s)
      let st: PendulumState = { x: s.x, v: s.v, theta: s.theta, omega: s.omega };
      for (let k = 0; k < SUBSTEPS; k++) {
        st = rk4Step(st, force, SUB_DT);
        if (st.x > TRACK_LIMIT) {
          st.x = TRACK_LIMIT;
          st.v = -0.3 * st.v;
        } else if (st.x < -TRACK_LIMIT) {
          st.x = -TRACK_LIMIT;
          st.v = -0.3 * st.v;
        }
      }

      const dx = st.x - s.x;
      s.x = st.x;
      s.v = st.v;
      s.theta = st.theta;
      s.omega = st.omega;
      s.wheelAngle += dx / WHEEL_RADIUS;

      if (Math.abs(s.theta) >= FALL_RAD) {
        s.fallen = true;
        s.force = 0;
      } else {
        s.balancedSec += FRAME_DT;
      }

      s.history.push({
        thetaDeg: s.theta * RAD2DEG,
        thetaRefDeg: s.thetaRef * RAD2DEG,
        xErr,
      });
      if (s.history.length > 220) s.history.shift();
    };

    const drawSim = () => {
      const canvas = simCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h } = simSizeRef.current;
      const { scale, groundY, toScreen } = getTransform(w, h);
      const s = simRef.current;
      const c = controlsRef.current;

      // Warm e-Yantra blueprint backdrop
      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, w, h);

      // Subtle vertical meter grid
      ctx.strokeStyle = '#EDE7DC';
      ctx.lineWidth = 1;
      for (let m = -3; m <= 3; m += 0.5) {
        const pt = toScreen(m, 0);
        ctx.beginPath();
        ctx.moveTo(pt.x, 0);
        ctx.lineTo(pt.x, groundY);
        ctx.stroke();
      }

      // Ground plane
      ctx.fillStyle = '#EFE9DF';
      ctx.fillRect(0, groundY, w, h - groundY);
      ctx.strokeStyle = '#221D19';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, groundY);
      ctx.lineTo(w, groundY);
      ctx.stroke();

      // Ruler ticks & meter labels
      ctx.fillStyle = '#78716C';
      ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'center';
      for (let m = -3; m <= 3; m++) {
        const pt = toScreen(m, 0);
        ctx.strokeStyle = '#A89F96';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pt.x, groundY);
        ctx.lineTo(pt.x, groundY + 7);
        ctx.stroke();
        ctx.fillText(`${m} m`, pt.x, groundY + 21);
      }

      // Target flag (when Outer loop is enabled)
      if (c.useOuter) {
        const flagBase = toScreen(s.targetX, 0);
        ctx.strokeStyle = '#F26419';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(flagBase.x, groundY);
        ctx.lineTo(flagBase.x, groundY - 0.62 * scale);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#F26419';
        ctx.beginPath();
        ctx.moveTo(flagBase.x, groundY - 0.62 * scale);
        ctx.lineTo(flagBase.x + 24, groundY - 0.57 * scale);
        ctx.lineTo(flagBase.x, groundY - 0.52 * scale);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#C2410C';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`TARGET (${s.targetX.toFixed(2)}m)`, flagBase.x, groundY - 0.66 * scale);
      }

      // Axle screen position
      const axle = toScreen(s.x, WHEEL_RADIUS);

      // Orange dashed theta_ref reference ray from axle
      if (c.useOuter) {
        const rayLen = 0.62 * scale;
        const rx = axle.x + Math.sin(s.thetaRef) * rayLen;
        const ry = axle.y - Math.cos(s.thetaRef) * rayLen;
        ctx.strokeStyle = '#F26419';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(axle.x, axle.y);
        ctx.lineTo(rx, ry);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#C2410C';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`θ_ref ${(s.thetaRef * RAD2DEG).toFixed(1)}°`, rx, ry - 8);
      }

      // Pendulum body
      const bodyHeight = 0.5 * scale;
      const bodyWidth = 0.085 * scale;
      ctx.save();
      ctx.translate(axle.x, axle.y);
      ctx.rotate(s.theta);

      ctx.fillStyle = s.fallen ? '#E53935' : '#221D19';
      ctx.strokeStyle = s.fallen ? '#991B1B' : '#F26419';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-bodyWidth / 2, -bodyHeight, bodyWidth, bodyHeight, 6);
      ctx.fill();
      ctx.stroke();

      // CoM marker at L_COM
      ctx.fillStyle = '#F26419';
      ctx.beginPath();
      ctx.arc(0, -L_COM * scale, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();

      // Impulse push arrow indicator
      if (s.pushTicks > 0 && s.pushForce !== 0) {
        const comPt = toScreen(
          s.x + Math.sin(s.theta) * L_COM,
          WHEEL_RADIUS + Math.cos(s.theta) * L_COM
        );
        const dir = Math.sign(s.pushForce);
        const tailX = comPt.x - dir * 52;
        ctx.strokeStyle = '#E53935';
        ctx.fillStyle = '#E53935';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(tailX, comPt.y);
        ctx.lineTo(comPt.x - dir * 10, comPt.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(comPt.x - dir * 8, comPt.y);
        ctx.lineTo(comPt.x - dir * 18, comPt.y - 5);
        ctx.lineTo(comPt.x - dir * 18, comPt.y + 5);
        ctx.closePath();
        ctx.fill();
      }

      // Rotating spoked wheel
      const rPx = WHEEL_RADIUS * scale;
      ctx.save();
      ctx.translate(axle.x, axle.y);
      ctx.rotate(s.wheelAngle);

      ctx.fillStyle = '#2E2722';
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, rPx, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#A89F96';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * (rPx - 2), Math.sin(a) * (rPx - 2));
        ctx.stroke();
      }
      ctx.fillStyle = '#F26419';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Teal motor force vector arrow u
      if (!s.fallen && Math.abs(s.force) > 0.4) {
        const fLen = (s.force / MAX_FORCE) * 90;
        const yArrow = axle.y + rPx + 14;
        ctx.strokeStyle = '#0D9488';
        ctx.fillStyle = '#0D9488';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(axle.x, yArrow);
        ctx.lineTo(axle.x + fLen, yArrow);
        ctx.stroke();

        const dir = Math.sign(fLen);
        ctx.beginPath();
        ctx.moveTo(axle.x + fLen, yArrow);
        ctx.lineTo(axle.x + fLen - dir * 8, yArrow - 5);
        ctx.lineTo(axle.x + fLen - dir * 8, yArrow + 5);
        ctx.closePath();
        ctx.fill();

        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(`u = ${s.force.toFixed(1)} N`, axle.x + fLen / 2, yArrow + 16);
      }

      // Fallen banner
      if (s.fallen) {
        ctx.fillStyle = 'rgba(34, 29, 25, 0.92)';
        ctx.fillRect(w / 2 - 155, 22, 310, 44);
        ctx.strokeStyle = '#E53935';
        ctx.lineWidth = 2;
        ctx.strokeRect(w / 2 - 155, 22, 310, 44);
        ctx.fillStyle = '#FCA5A5';
        ctx.font = 'bold 13px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText('ROBOT FELL (> 72°) — Click Reset Bot', w / 2, 49);
      }
    };

    const drawScope = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h } = scopeSizeRef.current;
      const hist = simRef.current.history;

      ctx.fillStyle = '#181411';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#3A322B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (hist.length < 2) return;

      const drawTrace = (
        getter: (d: ScopeSample) => number,
        color: string,
        maxVal: number,
        width = 1.6
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = (i / 219) * w;
          const norm = Math.max(-1, Math.min(1, getter(hist[i]) / maxVal));
          const y = h / 2 - norm * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawTrace((d) => d.xErr, '#F5F0E8', 2.5, 1.3);
      drawTrace((d) => d.thetaRefDeg, '#F26419', 25, 1.7);
      drawTrace((d) => d.thetaDeg, '#14B8A6', 25, 2.1);
    };

    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      accumulator += dt;
      hudTimer += dt;

      while (accumulator >= FRAME_DT) {
        stepPhysics();
        accumulator -= FRAME_DT;
      }

      drawSim();
      drawScope();

      if (hudTimer >= 0.06) {
        hudTimer = 0;
        const s = simRef.current;
        setHud({
          x: s.x,
          targetX: s.targetX,
          thetaDeg: s.theta * RAD2DEG,
          thetaRefDeg: s.thetaRef * RAD2DEG,
          force: s.force,
          fallen: s.fallen,
          balancedSec: s.balancedSec,
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [getTransform]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = simCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const wx = getTransform(simSizeRef.current.w, simSizeRef.current.h).toWorldX(
      e.clientX - rect.left
    );
    const clamped = Math.max(-2.6, Math.min(2.6, wx));
    simRef.current.targetX = clamped;
    setHud((prev) => ({ ...prev, targetX: clamped }));
  };

  return (
    <div className={`eyantra-bg ${className} overflow-hidden flex flex-col text-[#1C1917] select-none`}>
      {/* COMPACT SIMULATOR HEADER */}
      <header className="shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-[#F26419] uppercase flex items-center gap-1.5">
            <span className="inline-block w-3 h-[2px] bg-[#F26419]" />
            STAGE 03 // 50 HZ · CASCADED RK4 INVERTED PENDULUM
          </span>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1C1917] truncate">
            Cascaded PID{' '}
            <span className="text-[#E53935] border-b-[3px] border-[#E53935] pb-[1px]">
              Self-Balancing
            </span>{' '}
            Bot Lab
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <span
            className={`px-2.5 py-1 rounded-full eyantra-mono text-[10px] font-bold tracking-wider ${
              hud.fallen
                ? 'bg-[#E53935]/12 text-[#E53935] border border-[#E53935]/35'
                : 'bg-[#0D9488]/12 text-[#0D9488] border border-[#0D9488]/35'
            }`}
          >
            {hud.fallen ? '✕ FALLEN' : `✓ BALANCED ${hud.balancedSec.toFixed(1)}s`}
          </span>

          <div className="hidden xl:flex items-center gap-1.5">
            <span className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              θ:{' '}
              <strong className="text-[#0D9488] tabular-nums">{hud.thetaDeg.toFixed(1)}°</strong>
            </span>
            <span className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              θ_ref:{' '}
              <strong className="text-[#F26419] tabular-nums">{hud.thetaRefDeg.toFixed(1)}°</strong>
            </span>
            <span className="px-2 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              x: <strong className="text-[#1C1917] tabular-nums">{hud.x.toFixed(2)} m</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => triggerPush(-1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
          >
            <ArrowLeft className="w-3 h-3 text-[#F26419]" />
            <span>Push</span>
          </button>

          <button
            type="button"
            onClick={() => triggerPush(1)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FAF7F2] border border-[#DED7CB] text-[11px] font-mono font-semibold text-[#1C1917] active:scale-95 transition cursor-pointer"
          >
            <span>Push</span>
            <ArrowRight className="w-3 h-3 text-[#F26419]" />
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-[11px] font-semibold shadow-sm active:scale-95 transition cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={() => resetBot(0)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E53935] hover:bg-[#D32F2F] text-white text-[11px] font-semibold active:scale-95 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Bot</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGuide(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#221D19] text-[#1C1917] hover:text-[#F5F0E8] border border-[#DED7CB] text-[11px] font-semibold transition cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#F26419]" />
            <span className="hidden sm:inline">Cascaded Guide</span>
          </button>
        </div>
      </header>

      {/* MAIN SPLIT WORKSPACE */}
      <main className="flex-1 min-h-0 overflow-hidden p-2.5 sm:p-3 grid grid-cols-12 gap-3">
        {/* LEFT: SIGNAL FLOW STRIP + PENDULUM CANVAS + OSCILLOSCOPE */}
        <div className="col-span-12 lg:col-span-8 min-h-0 flex flex-col gap-2.5">
          {/* Live Cascaded Signal Flow Strip */}
          <div className="shrink-0 bg-[#221D19] border border-[#3A322B] rounded-xl px-3 py-2 text-[#F5F0E8] grid grid-cols-3 gap-2 items-center shadow-sm">
            <div className="rounded-lg bg-[#181411] border border-[#322B25] px-2.5 py-1 flex items-center justify-between gap-2">
              <span className="eyantra-mono text-[10px] uppercase text-[#A89F96]">x_target</span>
              <strong className="eyantra-mono text-xs font-bold text-[#F5F0E8] tabular-nums">
                {hud.targetX.toFixed(2)} m
              </strong>
            </div>
            <div className="rounded-lg bg-[#181411] border border-[#322B25] px-2.5 py-1 flex items-center justify-between gap-2">
              <span className="eyantra-mono text-[10px] uppercase text-[#A89F96]">Outer → θ_ref</span>
              <strong className="eyantra-mono text-xs font-bold text-[#F26419] tabular-nums">
                {hud.thetaRefDeg.toFixed(1)}°
              </strong>
            </div>
            <div className="rounded-lg bg-[#181411] border border-[#322B25] px-2.5 py-1 flex items-center justify-between gap-2">
              <span className="eyantra-mono text-[10px] uppercase text-[#A89F96]">Inner → Force u</span>
              <strong className="eyantra-mono text-xs font-bold text-[#14B8A6] tabular-nums">
                {hud.force.toFixed(1)} N
              </strong>
            </div>
          </div>

          {/* Viewport Card */}
          <div className="relative flex-1 min-h-[210px] bg-white border border-[#E7E1D6] rounded-xl shadow-[0_4px_18px_rgba(28,25,23,0.05)] overflow-hidden flex flex-col">
            <CornerBrackets color="#F26419" />
            <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2]/95 border border-[#E7E1D6] text-[10px] font-mono font-semibold text-[#57534E]">
                50 HZ · 10 RK4 SUBSTEPS
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[#FAF7F2]/95 border border-[#E7E1D6] text-[10px] text-[#78716C]">
                Click track to move Target Flag · Space to pause
              </span>
            </div>
            <div ref={simWrapRef} className="flex-1 min-h-0 w-full cursor-pointer">
              <canvas
                ref={simCanvasRef}
                onClick={handleCanvasClick}
                className="w-full h-full block touch-none"
              />
            </div>
          </div>

          {/* Dark Oscilloscope Card */}
          <div className="shrink-0 h-[128px] xl:h-[144px] bg-[#221D19] border border-[#3A322B] rounded-xl overflow-hidden flex flex-col shadow-md">
            <div className="px-3 py-1.5 border-b border-[#3A322B] flex items-center justify-between text-[10px] font-mono">
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#F26419]" />
                <span className="text-[#F5F0E8] font-semibold tracking-wider uppercase">
                  Oscilloscope (50 Hz)
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5 text-[#14B8A6]">
                  <span className="w-3 h-0.5 bg-[#14B8A6]" />θ (Tilt)
                </span>
                <span className="flex items-center gap-1.5 text-[#F26419]">
                  <span className="w-3 h-0.5 bg-[#F26419]" />
                  θ_ref
                </span>
                <span className="flex items-center gap-1.5 text-[#F5F0E8]">
                  <span className="w-3 h-0.5 bg-[#F5F0E8]" />
                  x_err
                </span>
              </div>
            </div>
            <div ref={scopeWrapRef} className="flex-1 min-h-0 w-full">
              <canvas ref={scopeCanvasRef} className="w-full h-full block" />
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR: OUTER LOOP, INNER LOOP & PRESETS */}
        <aside className="col-span-12 lg:col-span-4 min-h-0 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
          {/* Outer Loop Card */}
          <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-xl p-3.5 shadow-[0_4px_16px_rgba(28,25,23,0.05)] flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1C1917]">
                Outer Loop (Pos → θ_ref)
              </span>
              <label className="inline-flex items-center gap-1.5 eyantra-mono text-[11px] font-bold text-[#F26419] cursor-pointer">
                <input
                  type="checkbox"
                  checked={useOuter}
                  onChange={(e) => {
                    setUseOuter(e.target.checked);
                    setActivePreset('Custom');
                  }}
                  className="accent-[#F26419]"
                />
                <span>Enable</span>
              </label>
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Kp_out</span>
              <input
                type="range"
                aria-label="Outer Kp"
                min={0}
                max={0.8}
                step={0.01}
                value={kpOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKpOut(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full disabled:opacity-40"
              />
              <input
                type="number"
                min={0}
                max={0.8}
                step={0.01}
                value={kpOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKpOut(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#F26419] text-right disabled:opacity-40"
              />
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Ki_out</span>
              <input
                type="range"
                aria-label="Outer Ki"
                min={0}
                max={0.2}
                step={0.005}
                value={kiOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKiOut(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full disabled:opacity-40"
              />
              <input
                type="number"
                min={0}
                max={0.2}
                step={0.005}
                value={kiOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKiOut(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#E53935] text-right disabled:opacity-40"
              />
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Kd_out</span>
              <input
                type="range"
                aria-label="Outer Kd"
                min={0}
                max={0.6}
                step={0.01}
                value={kdOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKdOut(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider eyantra-slider-teal w-full disabled:opacity-40"
              />
              <input
                type="number"
                min={0}
                max={0.6}
                step={0.01}
                value={kdOut}
                disabled={!useOuter}
                onChange={(e) => {
                  setKdOut(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#0D9488] text-right disabled:opacity-40"
              />
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Max Tilt°</span>
              <input
                type="range"
                aria-label="Max Tilt Degrees"
                min={3}
                max={25}
                step={1}
                value={maxTiltDeg}
                disabled={!useOuter}
                onChange={(e) => {
                  setMaxTiltDeg(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full disabled:opacity-40"
              />
              <input
                type="number"
                min={3}
                max={25}
                step={1}
                value={maxTiltDeg}
                disabled={!useOuter}
                onChange={(e) => {
                  setMaxTiltDeg(parseFloat(e.target.value) || 3);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#1C1917] text-right disabled:opacity-40"
              />
            </div>
          </div>

          {/* Inner Loop Card */}
          <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-xl p-3.5 shadow-[0_4px_16px_rgba(28,25,23,0.05)] flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1C1917]">
                Inner Loop (Tilt θ → Force u)
              </span>
              <span className="text-[10px] font-mono font-semibold text-[#0D9488]">Fast Loop</span>
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Kp_in</span>
              <input
                type="range"
                aria-label="Inner Kp"
                min={0}
                max={150}
                step={1}
                value={kpIn}
                onChange={(e) => {
                  setKpIn(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full"
              />
              <input
                type="number"
                min={0}
                max={150}
                step={1}
                value={kpIn}
                onChange={(e) => {
                  setKpIn(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#F26419] text-right"
              />
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Ki_in</span>
              <input
                type="range"
                aria-label="Inner Ki"
                min={0}
                max={30}
                step={0.5}
                value={kiIn}
                onChange={(e) => {
                  setKiIn(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full"
              />
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={kiIn}
                onChange={(e) => {
                  setKiIn(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#E53935] text-right"
              />
            </div>

            <div className="grid grid-cols-[72px_1fr_56px] items-center gap-2 text-xs">
              <span className="eyantra-mono font-semibold text-[#57534E]">Kd_in</span>
              <input
                type="range"
                aria-label="Inner Kd"
                min={0}
                max={30}
                step={0.5}
                value={kdIn}
                onChange={(e) => {
                  setKdIn(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider eyantra-slider-teal w-full"
              />
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={kdIn}
                onChange={(e) => {
                  setKdIn(parseFloat(e.target.value) || 0);
                  setActivePreset('Custom');
                }}
                className="px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#0D9488] text-right"
              />
            </div>
          </div>

          {/* Teaching Presets Card */}
          <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-3.5 shadow-sm space-y-2.5">
            <CornerBrackets color="#F26419" />
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                Teaching Presets
              </span>
              <span className="text-[10px] font-mono font-bold text-[#F26419]">{activePreset}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PRESETS.map((p) => {
                const isActive = activePreset === p.name;
                return (
                  <button
                    key={p.name}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition active:scale-95 cursor-pointer ${
                      isActive
                        ? 'bg-[#F26419] text-white border-[#F26419] shadow-sm'
                        : 'bg-[#FAF7F2] text-[#1C1917] border-[#DED7CB] hover:border-[#F26419]'
                    }`}
                  >
                    {p.name}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
      </main>

      {/* Cascaded Guide Modal */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cpid-guide-title"
            className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <CornerBrackets color="#F26419" />
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-3">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase tracking-widest text-[#F26419]">
                  STAGE 03 // CASCADED ARCHITECTURE
                </span>
                <h3 id="cpid-guide-title" className="text-lg font-extrabold text-[#1C1917]">
                  How Cascaded PID Works on a Self-Balancing Bot
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close cascaded guide"
                className="p-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#E53935] text-[#1C1917] hover:text-white border border-[#DED7CB] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="space-y-2.5 text-xs sm:text-sm text-[#57534E] leading-relaxed">
              <li>
                <strong className="text-[#1C1917]">1. Tune the Inner Loop First (Fast Loop):</strong>{' '}
                Keeps the robot upright by matching actual tilt{' '}
                <code className="eyantra-mono text-[#0D9488]">θ</code> to{' '}
                <code className="eyantra-mono text-[#F26419]">θ_ref</code>. With{' '}
                <em>Inner Only</em>, the bot stays upright but drifts freely when pushed.
              </li>
              <li>
                <strong className="text-[#1C1917]">2. Why It Leans Forward to Move:</strong> A
                balancing bot cannot simply spin its wheels forward—that would pitch the body
                backward! Instead, the <strong>Outer Loop</strong> commands a forward tilt{' '}
                <code className="eyantra-mono text-[#F26419]">θ_ref &gt; 0</code>. The inner loop
                briefly pulls the wheel backward to create that lean, then accelerates forward to
                keep the body from falling.
              </li>
              <li>
                <strong className="text-[#1C1917]">3. Braking at the Target:</strong> As the bot
                approaches the flag, the outer loop&apos;s{' '}
                <code className="eyantra-mono text-[#0D9488]">Kd_out</code> swings{' '}
                <code className="eyantra-mono text-[#F26419]">θ_ref</code> negative (leaning
                backward) so the inner loop brakes smoothly right on target.
              </li>
              <li>
                <strong className="text-[#1C1917]">4. Golden Rule of Cascaded Control:</strong> The
                outer loop must be slower and gentler than the inner loop—click{' '}
                <em>Aggressive Outer</em> to see what happens when the outer loop demands tilt
                faster than the inner loop can settle.
              </li>
            </ul>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-4 py-2 rounded-xl bg-[#F26419] hover:bg-[#EA580C] text-white text-xs font-bold transition cursor-pointer"
              >
                Back to Simulation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
