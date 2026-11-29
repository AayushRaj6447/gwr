'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Pause, Play, RotateCcw, X } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';

// ============================================================================
// 1. EXACT MUJOCO TRACK GEOMETRY & PHYSICS CONSTANTS
// ============================================================================
const LINE_HALF_WIDTH = 0.023; // 4.6 cm total line width
const SENSOR_FALLOFF = 0.028;
const ARC_RADIUS = 0.5;
const ARC_CENTER = { x: -1.3 + ARC_RADIUS, y: 1.0 - ARC_RADIUS }; // (-0.8, 0.5)

interface Segment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

const STRAIGHT_SEGMENTS: readonly Segment[] = [
  { ax: -1.3, ay: -1.0, bx: 1.0, by: -1.0 }, // Bottom
  { ax: 1.0, ay: -1.0, bx: 1.0, by: 0.3 }, // Right
  { ax: 1.0, ay: 0.3, bx: 0.3, by: 1.0 }, // 45° Diagonal
  { ax: 0.3, ay: 1.0, bx: -0.8, by: 1.0 }, // Top
  { ax: -1.3, ay: 0.5, bx: -1.3, by: -1.0 }, // Left
];

const SENSOR_WEIGHTS = [1.0, 0.5, 0.0, -0.5, -1.0] as const;
const SENSOR_Y_OFFSETS = [0.052, 0.026, 0.0, -0.026, -0.052] as const;
const SENSOR_X_OFFSET = 0.145;

// Calibrated 50 Hz / 10-substep physics constants
const FRAME_DT = 0.02;
const SUBSTEPS = 10;
const SUB_DT = FRAME_DT / SUBSTEPS; // 0.002 s
const WHEEL_RADIUS = 0.035;
const HALF_TRACK = 0.07;
const MAX_WHEEL_RAD_S = 60.0;
const TAU_MOTOR = 0.025;
const TAU_LIN = 0.03;
const TAU_YAW = 0.045;

const START_POSE = { x: -0.4, y: -1.0, theta: 0.0 };

interface PresetConfig {
  name: string;
  kp: number;
  ki: number;
  kd: number;
  baseSpeed: number;
  useP: boolean;
  useI: boolean;
  useD: boolean;
}

const PRESETS: readonly PresetConfig[] = [
  { name: 'Low Kp', kp: 8, ki: 0, kd: 0, baseSpeed: 14, useP: true, useI: true, useD: true },
  { name: 'P-Only', kp: 22, ki: 0, kd: 0, baseSpeed: 14, useP: true, useI: true, useD: true },
  { name: 'High Kp', kp: 65, ki: 0, kd: 0, baseSpeed: 14, useP: true, useI: true, useD: true },
  { name: 'PD Tuned', kp: 32, ki: 0, kd: 45, baseSpeed: 14, useP: true, useI: true, useD: true },
];

// ============================================================================
// 2. ANALYTICAL TRACK DISTANCE & IR SENSOR FUNCTIONS
// ============================================================================
function distToSegment(px: number, py: number, s: Segment): number {
  const abx = s.bx - s.ax;
  const aby = s.by - s.ay;
  const apx = px - s.ax;
  const apy = py - s.ay;
  const abLenSq = abx * abx + aby * aby;
  const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / abLenSq));
  return Math.hypot(px - (s.ax + t * abx), py - (s.ay + t * aby));
}

function distToTurn3Quadrant(px: number, py: number): number {
  const dx = px - ARC_CENTER.x;
  const dy = py - ARC_CENTER.y;
  if (dx <= 0.0 && dy >= 0.0) {
    return Math.abs(Math.hypot(dx, dy) - ARC_RADIUS);
  }
  return Math.min(Math.hypot(dx, dy - ARC_RADIUS), Math.hypot(dx + ARC_RADIUS, dy));
}

function readIrAnalog(x: number, y: number): number {
  let minDist = distToTurn3Quadrant(x, y);
  for (let i = 0; i < STRAIGHT_SEGMENTS.length; i++) {
    const d = distToSegment(x, y, STRAIGHT_SEGMENTS[i]);
    if (d < minDist) minDist = d;
  }
  const val = 1.0 - minDist / SENSOR_FALLOFF;
  return val < 0 ? 0 : val > 1 ? 1 : val;
}

function formatSigned(val: number, decimals = 1): string {
  const abs = Math.abs(val).toFixed(decimals);
  return `${val < -0.0001 ? '-' : '+'}${abs}`;
}

interface WorldPoint {
  x: number;
  y: number;
}

interface HistorySample {
  err: number;
  p: number;
  i: number;
  d: number;
}

export interface PidLineFollowerLabProps {
  className?: string;
}

// ============================================================================
// 3. MAIN LINE FOLLOWER SIMULATOR COMPONENT
// ============================================================================
export function PidLineFollowerLab({ className = 'h-full w-full' }: PidLineFollowerLabProps) {
  const [useP, setUseP] = useState(true);
  const [useI, setUseI] = useState(true);
  const [useD, setUseD] = useState(true);
  const [kp, setKp] = useState(22.0);
  const [ki, setKi] = useState(0.0);
  const [kd, setKd] = useState(0.0);
  const [baseSpeed, setBaseSpeed] = useState(14.0);
  const [activePreset, setActivePreset] = useState<string>('P-Only');
  const [paused, setPaused] = useState(false);
  const [showPIDTraces, setShowPIDTraces] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  const [hud, setHud] = useState<{
    lapTime: number;
    prevLapTime: number | null;
    mae: number;
    error: number;
    pTerm: number;
    iTerm: number;
    dTerm: number;
    leftW: number;
    rightW: number;
    readings: number[];
  }>({
    lapTime: 0,
    prevLapTime: null,
    mae: 0,
    error: 0,
    pTerm: 0,
    iTerm: 0,
    dTerm: 0,
    leftW: 0,
    rightW: 0,
    readings: [0, 0, 1, 0, 0],
  });

  const simCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const simWrapRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeWrapRef = useRef<HTMLDivElement | null>(null);
  const simSizeRef = useRef({ w: 640, h: 420 });
  const scopeSizeRef = useRef({ w: 640, h: 110 });

  const controlsRef = useRef({
    useP,
    useI,
    useD,
    kp,
    ki,
    kd,
    baseSpeed,
    paused,
    showPIDTraces,
  });

  useEffect(() => {
    controlsRef.current = { useP, useI, useD, kp, ki, kd, baseSpeed, paused, showPIDTraces };
  }, [useP, useI, useD, kp, ki, kd, baseSpeed, paused, showPIDTraces]);

  const simRef = useRef<{
    x: number;
    y: number;
    theta: number;
    v: number;
    omega: number;
    wL: number;
    wR: number;
    integral: number;
    prevError: number;
    error: number;
    pTerm: number;
    iTerm: number;
    dTerm: number;
    readings: number[];
    trail: WorldPoint[];
    history: HistorySample[];
    lapTime: number;
    prevLapTime: number | null;
    lapArmed: boolean;
    absErrSum: number;
    errSamples: number;
    dragging: boolean;
    dragStartWorld: WorldPoint | null;
    dragCurrentWorld: WorldPoint | null;
  }>({
    x: START_POSE.x,
    y: START_POSE.y,
    theta: START_POSE.theta,
    v: 0,
    omega: 0,
    wL: 0,
    wR: 0,
    integral: 0,
    prevError: 0,
    error: 0,
    pTerm: 0,
    iTerm: 0,
    dTerm: 0,
    readings: [0, 0, 1, 0, 0],
    trail: [],
    history: [],
    lapTime: 0,
    prevLapTime: null,
    lapArmed: false,
    absErrSum: 0,
    errSamples: 0,
    dragging: false,
    dragStartWorld: null,
    dragCurrentWorld: null,
  });

  const getTransform = useCallback((w: number, h: number) => {
    const pad = 42;
    const scale = Math.max(40, Math.min((w - pad * 2) / 2.6, (h - pad * 2) / 2.3));
    const cx = w * 0.5 + 0.15 * scale;
    const cy = h * 0.5;
    return {
      scale,
      toScreen: (wx: number, wy: number) => ({ x: cx + wx * scale, y: cy - wy * scale }),
      toWorld: (sx: number, sy: number) => ({ x: (sx - cx) / scale, y: (cy - sy) / scale }),
    };
  }, []);

  const resetBot = useCallback((pose = START_POSE) => {
    const s = simRef.current;
    s.x = pose.x;
    s.y = pose.y;
    s.theta = pose.theta;
    s.v = 0;
    s.omega = 0;
    s.wL = 0;
    s.wR = 0;
    s.integral = 0;
    s.prevError = 0;
    s.error = 0;
    s.pTerm = 0;
    s.iTerm = 0;
    s.dTerm = 0;
    s.trail = [];
    s.history = [];
    s.lapTime = 0;
    s.lapArmed = false;
    s.absErrSum = 0;
    s.errSamples = 0;
    setHud((prev) => ({
      ...prev,
      lapTime: 0,
      mae: 0,
      error: 0,
      pTerm: 0,
      iTerm: 0,
      dTerm: 0,
      leftW: 0,
      rightW: 0,
    }));
  }, []);

  const applyPreset = (p: PresetConfig) => {
    setUseP(p.useP);
    setUseI(p.useI);
    setUseD(p.useD);
    setKp(p.kp);
    setKi(p.ki);
    setKd(p.kd);
    setBaseSpeed(p.baseSpeed);
    setActivePreset(p.name);
    setPaused(false);
    resetBot();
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
        resetBot();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [resetBot]);

  // Resize canvases cleanly with DPR scaling via ResizeObserver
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

  // Main 50 Hz Physics + 60 FPS Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;

    const stepPhysics = () => {
      const s = simRef.current;
      const c = controlsRef.current;

      // 1. Read 5 IR sensors
      const cosT = Math.cos(s.theta);
      const sinT = Math.sin(s.theta);
      let weightedSum = 0;
      let totalWeight = 0;

      for (let i = 0; i < 5; i++) {
        const lx = SENSOR_X_OFFSET;
        const ly = SENSOR_Y_OFFSETS[i];
        const wx = s.x + lx * cosT - ly * sinT;
        const wy = s.y + lx * sinT + ly * cosT;
        const val = readIrAnalog(wx, wy);
        s.readings[i] = val;
        weightedSum += val * SENSOR_WEIGHTS[i];
        totalWeight += val;
      }

      if (c.paused || c.baseSpeed <= 0 || s.dragging) {
        return;
      }

      // 2. Weighted average error
      let error = 0;
      if (totalWeight > 0.05) {
        error = weightedSum / totalWeight;
      } else {
        error = 0;
        s.integral = 0;
      }

      // 3. Discrete PID (50 Hz)
      const kpEff = c.useP ? c.kp : 0;
      const kiEff = c.useI ? c.ki : 0;
      const kdEff = c.useD ? c.kd : 0;

      s.integral = Math.max(-5.0, Math.min(5.0, s.integral + error * FRAME_DT));
      const derivative = error - s.prevError;
      s.prevError = error;

      const pTerm = kpEff * error;
      const iTerm = kiEff * s.integral;
      const dTerm = kdEff * derivative;
      const turn = pTerm + iTerm + dTerm;

      s.error = error;
      s.pTerm = pTerm;
      s.iTerm = iTerm;
      s.dTerm = dTerm;

      const cmdL = Math.max(-MAX_WHEEL_RAD_S, Math.min(MAX_WHEEL_RAD_S, c.baseSpeed - turn));
      const cmdR = Math.max(-MAX_WHEEL_RAD_S, Math.min(MAX_WHEEL_RAD_S, c.baseSpeed + turn));

      // 4. 10 physics substeps (dt = 0.002 s)
      const prevX = s.x;
      for (let k = 0; k < SUBSTEPS; k++) {
        s.wL += ((cmdL - s.wL) / TAU_MOTOR) * SUB_DT;
        s.wR += ((cmdR - s.wR) / TAU_MOTOR) * SUB_DT;

        const vTarget = 0.5 * WHEEL_RADIUS * (s.wL + s.wR);
        const omegaTarget = (WHEEL_RADIUS * (s.wR - s.wL)) / (2.0 * HALF_TRACK);

        s.v += ((vTarget - s.v) / TAU_LIN) * SUB_DT;
        s.omega += ((omegaTarget - s.omega) / TAU_YAW) * SUB_DT;

        s.theta += s.omega * SUB_DT;
        s.x += s.v * Math.cos(s.theta) * SUB_DT;
        s.y += s.v * Math.sin(s.theta) * SUB_DT;
      }

      // 5. Lap timer & MAE
      s.lapTime += FRAME_DT;
      s.absErrSum += Math.abs(error);
      s.errSamples += 1;

      if (s.y > 0.2) {
        s.lapArmed = true;
      }
      if (s.lapArmed && s.y < -0.7 && prevX < START_POSE.x && s.x >= START_POSE.x) {
        s.prevLapTime = s.lapTime;
        s.lapTime = 0;
        s.lapArmed = false;
        s.absErrSum = 0;
        s.errSamples = 0;
      }

      // 6. Trail & Oscilloscope buffers
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 600) s.trail.shift();

      s.history.push({ err: error, p: pTerm, i: iTerm, d: dTerm });
      if (s.history.length > 220) s.history.shift();
    };

    const drawSim = () => {
      const canvas = simCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h } = simSizeRef.current;
      const { scale, toScreen } = getTransform(w, h);
      const s = simRef.current;

      // Warm e-Yantra / ROBOLUTION arena checkerboard floor
      ctx.fillStyle = '#FAF7F2';
      ctx.fillRect(0, 0, w, h);

      const tileM = 0.35;
      const tilePx = tileM * scale;
      const origin = toScreen(0, 0);
      const startCol = Math.floor(-origin.x / tilePx) - 1;
      const endCol = Math.ceil((w - origin.x) / tilePx) + 1;
      const startRow = Math.floor(-origin.y / tilePx) - 1;
      const endRow = Math.ceil((h - origin.y) / tilePx) + 1;

      ctx.fillStyle = '#F1ECE3';
      for (let r = startRow; r <= endRow; r++) {
        for (let c = startCol; c <= endCol; c++) {
          if ((r + c) & 1) {
            ctx.fillRect(origin.x + c * tilePx, origin.y + r * tilePx, tilePx, tilePx);
          }
        }
      }

      // Track line (exact 4.6 cm width)
      ctx.strokeStyle = '#1C1917';
      ctx.lineWidth = Math.max(2, LINE_HALF_WIDTH * 2 * scale);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const p0 = toScreen(-1.3, -1.0);
      const p1 = toScreen(1.0, -1.0);
      const p2 = toScreen(1.0, 0.3);
      const p3 = toScreen(0.3, 1.0);
      const p4 = toScreen(-0.8, 1.0);
      const arcC = toScreen(ARC_CENTER.x, ARC_CENTER.y);
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y);
      ctx.arc(arcC.x, arcC.y, ARC_RADIUS * scale, -Math.PI / 2, Math.PI, true);
      ctx.closePath();
      ctx.stroke();

      // Start/Finish marker
      const sf = toScreen(START_POSE.x, START_POSE.y);
      ctx.strokeStyle = '#E53935';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sf.x, sf.y - 0.06 * scale);
      ctx.lineTo(sf.x, sf.y + 0.06 * scale);
      ctx.stroke();

      // Path trail (Teal)
      if (s.trail.length > 1) {
        ctx.strokeStyle = 'rgba(13, 148, 136, 0.6)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < s.trail.length; i++) {
          const pt = toScreen(s.trail[i].x, s.trail[i].y);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Robot
      const rPos = toScreen(s.x, s.y);
      ctx.save();
      ctx.translate(rPos.x, rPos.y);
      ctx.rotate(-s.theta);

      // Wheels
      ctx.fillStyle = '#1C1917';
      const wLen = 0.07 * scale;
      const wThick = 0.02 * scale;
      const wOffset = HALF_TRACK * scale;
      ctx.fillRect(-wLen / 2, -wOffset - wThick / 2, wLen, wThick);
      ctx.fillRect(-wLen / 2, wOffset - wThick / 2, wLen, wThick);

      // Chassis (ROBOLUTION dark bronze/charcoal with orange trim)
      const cLen = 0.17 * scale;
      const cWid = 0.11 * scale;
      ctx.fillStyle = '#221D19';
      ctx.strokeStyle = '#F26419';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-cLen / 2, -cWid / 2, cLen, cWid, 5);
      ctx.fill();
      ctx.stroke();

      // Orange heading bar
      ctx.fillStyle = '#F26419';
      ctx.fillRect(0.01 * scale, -0.008 * scale, 0.06 * scale, 0.016 * scale);

      // Sensor bar
      ctx.fillStyle = '#181411';
      const sbX = SENSOR_X_OFFSET * scale;
      ctx.fillRect(sbX - 0.008 * scale, -0.062 * scale, 0.016 * scale, 0.124 * scale);

      // 5 IR sensors (Orange -> Teal when on line)
      for (let i = 0; i < 5; i++) {
        const val = s.readings[i];
        const r = Math.round(229 + (20 - 229) * val);
        const g = Math.round(57 + (184 - 57) * val);
        const b = Math.round(53 + (166 - 53) * val);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(sbX, -SENSOR_Y_OFFSETS[i] * scale, Math.max(3, 0.007 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Drag-to-aim preview arrow
      if (s.dragging && s.dragStartWorld && s.dragCurrentWorld) {
        const a = toScreen(s.dragStartWorld.x, s.dragStartWorld.y);
        const b = toScreen(s.dragCurrentWorld.x, s.dragCurrentWorld.y);
        ctx.strokeStyle = '#F26419';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    const drawScope = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { w, h } = scopeSizeRef.current;
      const hist = simRef.current.history;
      const showPID = controlsRef.current.showPIDTraces;

      ctx.fillStyle = '#181411';
      ctx.fillRect(0, 0, w, h);

      // Zero line
      ctx.strokeStyle = '#3A322B';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (hist.length < 2) return;

      const drawTrace = (getter: (d: HistorySample) => number, color: string, maxVal: number, width = 1.5) => {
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

      if (showPID) {
        drawTrace((d) => d.p, 'rgba(242, 100, 25, 0.8)', 40, 1.3);
        drawTrace((d) => d.i, 'rgba(229, 57, 53, 0.8)', 40, 1.3);
        drawTrace((d) => d.d, 'rgba(20, 184, 166, 0.85)', 40, 1.3);
      }
      drawTrace((d) => d.err, '#F5F0E8', 1.0, 2.0);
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
          lapTime: s.lapTime,
          prevLapTime: s.prevLapTime,
          mae: s.errSamples > 0 ? s.absErrSum / s.errSamples : 0,
          error: s.error,
          pTerm: s.pTerm,
          iTerm: s.iTerm,
          dTerm: s.dTerm,
          leftW: s.wL,
          rightW: s.wR,
          readings: [...s.readings],
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [getTransform]);

  // Pointer handlers for click-to-place & drag-to-aim
  const getWorldFromEvent = (e: React.PointerEvent<HTMLCanvasElement>): WorldPoint | null => {
    const canvas = simCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    return getTransform(simSizeRef.current.w, simSizeRef.current.h).toWorld(sx, sy);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wPos = getWorldFromEvent(e);
    if (!wPos) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const s = simRef.current;
    s.dragging = true;
    s.dragStartWorld = wPos;
    s.dragCurrentWorld = wPos;
    s.x = wPos.x;
    s.y = wPos.y;
    s.v = 0;
    s.omega = 0;
    s.wL = 0;
    s.wR = 0;
    s.integral = 0;
    s.prevError = 0;
    s.trail = [];
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = simRef.current;
    if (!s.dragging || !s.dragStartWorld) return;
    const wPos = getWorldFromEvent(e);
    if (!wPos) return;
    s.dragCurrentWorld = wPos;
    const dx = wPos.x - s.dragStartWorld.x;
    const dy = wPos.y - s.dragStartWorld.y;
    if (Math.hypot(dx, dy) > 0.02) {
      s.theta = Math.atan2(dy, dx);
    }
  };

  const handlePointerUp = () => {
    const s = simRef.current;
    s.dragging = false;
    s.dragStartWorld = null;
    s.dragCurrentWorld = null;
  };

  return (
    <div className={`eyantra-bg ${className} overflow-hidden flex flex-col text-[#1C1917] select-none`}>
      {/* COMPACT SIMULATOR HEADER */}
      <header className="shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-[10px] font-mono font-bold tracking-[0.14em] text-[#F26419] uppercase flex items-center gap-1.5">
            <span className="inline-block w-3 h-[2px] bg-[#F26419]" />
            STAGE 02 // 50 HZ · 5-IR DIFFERENTIAL DRIVE
          </span>
          <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-[#1C1917] truncate">
            PID{' '}
            <span className="text-[#E53935] border-b-[3px] border-[#E53935] pb-[1px]">
              Line Follower
            </span>{' '}
            Lab
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-1.5">
            <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              Lap:{' '}
              <strong className="text-[#1C1917] tabular-nums">{hud.lapTime.toFixed(2)} s</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              Prev:{' '}
              <strong className="text-[#0D9488] tabular-nums">
                {hud.prevLapTime !== null ? `${hud.prevLapTime.toFixed(2)} s` : '--.-- s'}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] border border-[#E7E1D6] eyantra-mono text-[11px] text-[#57534E]">
              MAE: <strong className="text-[#F26419] tabular-nums">{hud.mae.toFixed(3)}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F26419] hover:bg-[#EA580C] text-white text-[11px] font-semibold shadow-sm active:scale-95 transition cursor-pointer"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            <span>{paused ? 'Resume (Space)' : 'Pause (Space)'}</span>
          </button>

          <button
            type="button"
            onClick={() => resetBot()}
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
            <span>Tuning Guide</span>
          </button>
        </div>
      </header>

      {/* MAIN SPLIT WORKSPACE */}
      <main className="flex-1 min-h-0 overflow-hidden p-2.5 sm:p-3 grid grid-cols-12 gap-3">
        {/* LEFT: TELEMETRY + TRACK CANVAS + OSCILLOSCOPE */}
        <div className="col-span-12 lg:col-span-8 min-h-0 flex flex-col gap-2.5">
          {/* Telemetry Strip */}
          <div className="shrink-0 grid grid-cols-3 sm:grid-cols-6 gap-2">
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">Error</span>
              <span className="eyantra-mono text-xs font-bold text-[#1C1917] tabular-nums">
                {formatSigned(hud.error, 2)}
              </span>
            </div>
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">P-Term</span>
              <span className="eyantra-mono text-xs font-bold text-[#F26419] tabular-nums">
                {formatSigned(hud.pTerm, 1)}
              </span>
            </div>
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">I-Term</span>
              <span className="eyantra-mono text-xs font-bold text-[#E53935] tabular-nums">
                {formatSigned(hud.iTerm, 1)}
              </span>
            </div>
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">D-Term</span>
              <span className="eyantra-mono text-xs font-bold text-[#0D9488] tabular-nums">
                {formatSigned(hud.dTerm, 1)}
              </span>
            </div>
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">Left ω</span>
              <span className="eyantra-mono text-xs font-bold text-[#1C1917] tabular-nums">
                {hud.leftW.toFixed(1)}
              </span>
            </div>
            <div className="bg-white border border-[#E7E1D6] rounded-lg px-2.5 py-1.5 flex items-center justify-between">
              <span className="eyantra-mono text-[10px] uppercase text-[#78716C]">Right ω</span>
              <span className="eyantra-mono text-xs font-bold text-[#1C1917] tabular-nums">
                {hud.rightW.toFixed(1)}
              </span>
            </div>
          </div>

          {/* Track Viewport Card */}
          <div className="relative flex-1 min-h-[220px] bg-white border border-[#E7E1D6] rounded-xl shadow-[0_4px_18px_rgba(28,25,23,0.05)] overflow-hidden flex flex-col">
            <CornerBrackets color="#F26419" />
            <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-[#FAF7F2]/95 border border-[#E7E1D6] text-[10px] font-mono font-semibold text-[#57534E]">
                50 HZ · 10 SUBSTEPS
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-md bg-[#FAF7F2]/95 border border-[#E7E1D6] text-[10px] text-[#78716C]">
                Click to place · Drag to aim · Space to pause
              </span>
            </div>
            <div ref={simWrapRef} className="flex-1 min-h-0 w-full cursor-crosshair">
              <canvas
                ref={simCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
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
                <span className="flex items-center gap-1.5 text-[#F5F0E8]">
                  <span className="w-3 h-0.5 bg-[#F5F0E8]" />
                  Error
                </span>
                {showPIDTraces && (
                  <>
                    <span className="hidden sm:flex items-center gap-1 text-[#F26419]">
                      <span className="w-2.5 h-0.5 bg-[#F26419]" />P
                    </span>
                    <span className="hidden sm:flex items-center gap-1 text-[#E53935]">
                      <span className="w-2.5 h-0.5 bg-[#E53935]" />I
                    </span>
                    <span className="hidden sm:flex items-center gap-1 text-[#14B8A6]">
                      <span className="w-2.5 h-0.5 bg-[#14B8A6]" />D
                    </span>
                  </>
                )}
                <label className="flex items-center gap-1.5 text-[#A89F96] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showPIDTraces}
                    onChange={(e) => setShowPIDTraces(e.target.checked)}
                    className="accent-[#F26419]"
                  />
                  <span>P/I/D</span>
                </label>
              </div>
            </div>
            <div ref={scopeWrapRef} className="flex-1 min-h-0 w-full">
              <canvas ref={scopeCanvasRef} className="w-full h-full block" />
            </div>
          </div>
        </div>

        {/* RIGHT SIDEBAR: PID TUNER, PRESETS & IR ARRAY */}
        <aside className="col-span-12 lg:col-span-4 min-h-0 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
          {/* PID Tuner Card */}
          <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-xl p-3.5 shadow-[0_4px_16px_rgba(28,25,23,0.05)] flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
              <span className="text-xs font-mono font-bold uppercase tracking-wider text-[#1C1917]">
                PID Tuner (50 Hz)
              </span>
              <span className="text-[10px] font-mono text-[#78716C]">Differential Steering</span>
            </div>

            <div className="rounded-lg bg-[#221D19] text-[#F5F0E8] px-3 py-2 font-mono text-[11px]">
              <div className="text-[#A89F96] text-[10px]">turn = Kp·e + Ki·∫e dt + Kd·Δe</div>
              <div className="mt-0.5 font-bold text-[#F26419] tabular-nums truncate">
                {`turn = ${formatSigned(hud.pTerm, 1)} + ${formatSigned(hud.iTerm, 1)} + ${formatSigned(hud.dTerm, 1)} = ${formatSigned(hud.pTerm + hud.iTerm + hud.dTerm, 1)}`}
              </div>
            </div>

            {/* Kp */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-semibold text-[#1C1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useP}
                    onChange={(e) => setUseP(e.target.checked)}
                    className="accent-[#F26419]"
                  />
                  <span>
                    Proportional <span className="font-mono text-[#78716C]">(Kp)</span>
                  </span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.5}
                  value={kp}
                  onChange={(e) => {
                    setKp(parseFloat(e.target.value) || 0);
                    setActivePreset('Custom');
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] font-mono text-xs font-bold text-[#F26419] text-right tabular-nums"
                />
              </div>
              <input
                type="range"
                aria-label="Proportional gain Kp"
                min={0}
                max={100}
                step={0.5}
                value={kp}
                onChange={(e) => {
                  setKp(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full"
              />
            </div>

            {/* Ki */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-semibold text-[#1C1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useI}
                    onChange={(e) => setUseI(e.target.checked)}
                    className="accent-[#E53935]"
                  />
                  <span>
                    Integral <span className="font-mono text-[#78716C]">(Ki)</span>
                  </span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.1}
                  value={ki}
                  onChange={(e) => {
                    setKi(parseFloat(e.target.value) || 0);
                    setActivePreset('Custom');
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] font-mono text-xs font-bold text-[#E53935] text-right tabular-nums"
                />
              </div>
              <input
                type="range"
                aria-label="Integral gain Ki"
                min={0}
                max={10}
                step={0.1}
                value={ki}
                onChange={(e) => {
                  setKi(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full"
              />
            </div>

            {/* Kd */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-semibold text-[#1C1917] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useD}
                    onChange={(e) => setUseD(e.target.checked)}
                    className="accent-[#0D9488]"
                  />
                  <span>
                    Derivative <span className="font-mono text-[#78716C]">(Kd)</span>
                  </span>
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  value={kd}
                  onChange={(e) => {
                    setKd(parseFloat(e.target.value) || 0);
                    setActivePreset('Custom');
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] font-mono text-xs font-bold text-[#0D9488] text-right tabular-nums"
                />
              </div>
              <input
                type="range"
                aria-label="Derivative gain Kd"
                min={0}
                max={100}
                step={1}
                value={kd}
                onChange={(e) => {
                  setKd(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider eyantra-slider-teal w-full"
              />
            </div>

            <hr className="border-[#EFEAE1]" />

            {/* Base Speed */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#1C1917]">Base Wheel Speed (rad/s)</span>
                <input
                  type="number"
                  min={0}
                  max={25}
                  step={0.5}
                  value={baseSpeed}
                  onChange={(e) => {
                    setBaseSpeed(parseFloat(e.target.value) || 0);
                    setActivePreset('Custom');
                  }}
                  className="w-16 px-1.5 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] font-mono text-xs font-bold text-[#1C1917] text-right tabular-nums"
                />
              </div>
              <input
                type="range"
                aria-label="Base wheel speed"
                min={0}
                max={25}
                step={0.5}
                value={baseSpeed}
                onChange={(e) => {
                  setBaseSpeed(parseFloat(e.target.value));
                  setActivePreset('Custom');
                }}
                className="eyantra-slider w-full"
              />
            </div>
          </div>

          {/* Teaching Presets Card */}
          <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-xl p-3.5 shadow-sm space-y-2.5">
            <CornerBrackets color="#0D9488" />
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
                    className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold border transition active:scale-95 cursor-pointer ${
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

          {/* 5-Sensor IR Array Card */}
          <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-3.5 shadow-sm space-y-2.5">
            <CornerBrackets color="#F26419" />
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[#78716C] font-semibold">
                5-Sensor IR Array
              </span>
              <span className="text-[10px] font-mono text-[#0D9488] font-semibold">
                Analog Reflectance
              </span>
            </div>
            <div className="grid grid-cols-5 gap-2 text-center">
              {hud.readings.map((val, idx) => {
                const pct = Math.round(val * 100);
                return (
                  <div key={idx} className="flex flex-col items-center gap-1">
                    <div className="w-full h-11 rounded-md bg-[#221D19] border border-[#3A322B] flex items-end overflow-hidden p-0.5">
                      <div
                        className="w-full rounded-sm transition-[height] duration-75"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: val > 0.35 ? '#14B8A6' : '#F26419',
                        }}
                      />
                    </div>
                    <span className="eyantra-mono text-[10px] font-bold text-[#1C1917]">
                      IR{idx}
                    </span>
                    <span className="eyantra-mono text-[9px] text-[#78716C] tabular-nums">
                      {pct}%
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </main>

      {/* Tuning Guide Modal */}
      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="lf-guide-title"
            className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <CornerBrackets color="#F26419" />
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-3">
              <div>
                <span className="eyantra-mono text-[10px] font-bold uppercase tracking-widest text-[#F26419]">
                  STAGE 02 // TUNING PLAYBOOK
                </span>
                <h3 id="lf-guide-title" className="text-lg font-extrabold text-[#1C1917]">
                  Classroom PID Tuning Guide
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close tuning guide"
                className="p-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#E53935] text-[#1C1917] hover:text-white border border-[#DED7CB] transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="space-y-2.5 text-xs sm:text-sm text-[#57534E] leading-relaxed">
              <li>
                <strong className="text-[#1C1917]">1. Low Kp (Kp=8, Kd=0):</strong> Sluggish
                steering. The robot drifts wide on the top-left arc and misses 90° corners.
              </li>
              <li>
                <strong className="text-[#1C1917]">2. P-Only (Kp=22, Kd=0):</strong> Clears all
                corners, but visibly oscillates (snakes) on straights and after turns because
                proportional control has no damping.
              </li>
              <li>
                <strong className="text-[#1C1917]">3. High Kp (Kp=65, Kd=0):</strong>{' '}
                Over-corrects violently, causing rapid chattering and instability.
              </li>
              <li>
                <strong className="text-[#1C1917]">4. Add Kd (Kp=32, Kd=45):</strong> Derivative
                control reacts to how fast the error is changing, braking the turn before overshoot
                and eliminating oscillations.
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
