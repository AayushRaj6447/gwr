'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Cpu,
  ExternalLink,
  Gauge,
  Loader2,
  LogIn,
  Pause,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { ClubAssignment, TaskSubmission } from '@/lib/clubTypes';
import {
  LF_FRAME_DT,
  LF_LINE_HALF_WIDTH,
  LF_MAX_EVAL_TIME_S,
  LF_SENSOR_X_OFFSET,
  LF_SENSOR_Y_OFFSETS,
  TASK1_BOILERPLATE_PYTHON,
  TASK1_END_TBAR,
  TASK1_START_POSE,
  TASK1_START_TBAR,
  TASK1_TOTAL_LENGTH_M,
  TASK1_WAYPOINTS,
  readTrackIrAnalog,
  stepLineFollowerPhysics,
  type LineFollowerEvalResult,
} from '@/lib/lineFollowerEngine';
import {
  callComputeWheels,
  compilePythonProgram,
  createPythonVmState,
  type PythonVmContext,
} from '@/lib/pythonMiniVm';
import { CornerBrackets } from './CornerBrackets';

export type PlaygroundPanelMode = 'all' | 'arena' | 'editor' | 'telemetry';

interface PlaygroundBootResponse {
  authenticated: boolean;
  student?: { name: string; roll: string; batch: string; email: string } | null;
  task: ClubAssignment;
  submission: TaskSubmission | null;
  boilerplate: string;
}

interface LiveHud {
  running: boolean;
  paused: boolean;
  status: 'idle' | 'running' | 'finished' | 'lost' | 'error';
  elapsedSec: number;
  progressPct: number;
  distCm: number;
  wL: number;
  wR: number;
  sensors: number[];
}

type SyncChannelMsg =
  | { source: string; type: 'code'; code: string }
  | { source: string; type: 'speed'; speed: 1 | 2 | 4 }
  | { source: string; type: 'dry_run'; code: string }
  | { source: string; type: 'pause_toggle' }
  | { source: string; type: 'reset' }
  | {
      source: string;
      type: 'eval_result';
      evaluation: LineFollowerEvalResult | null;
      submission: TaskSubmission | null;
    }
  | {
      source: string;
      type: 'hud_telemetry';
      hud: LiveHud;
      scopePt?: { distCm: number; steer: number };
    };

const SYNC_CHANNEL_NAME = 'robolution-playground-sync-v1';

export function RobolutionPlayground({
  initialTaskId = '',
  initialPanel = 'all',
}: {
  initialTaskId?: string;
  initialPanel?: PlaygroundPanelMode;
}) {
  const storageKey = `robolution_pg_draft_${initialTaskId || 'task1'}`;
  const tabIdRef = useRef<string>('tab_init');

  const [bootLoaded, setBootLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [taskMeta, setTaskMeta] = useState<ClubAssignment | null>(null);
  const [submission, setSubmission] = useState<TaskSubmission | null>(null);

  const [code, setCode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const savedDraft = window.localStorage.getItem(storageKey);
        if (savedDraft && savedDraft.trim().length > 0) return savedDraft;
      } catch {
        // ignore storage restrictions
      }
    }
    return TASK1_BOILERPLATE_PYTHON;
  });

  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(1);
  const [leftDrawerTab, setLeftDrawerTab] = useState<'console' | 'score'>('console');
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    'ROBOLUTION Python VM ready. Press Dry Run to simulate live without counting an attempt.',
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [officialEval, setOfficialEval] = useState<LineFollowerEvalResult | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [hud, setHud] = useState<LiveHud>({
    running: false,
    paused: false,
    status: 'idle',
    elapsedSec: 0,
    progressPct: 0,
    distCm: 0,
    wL: 0,
    wR: 0,
    sensors: [0, 0, 1, 0, 0],
  });

  const arenaCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const arenaWrapRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeWrapRef = useRef<HTMLDivElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLTextAreaElement | null>(null);

  const arenaCssSizeRef = useRef({ w: 720, h: 460 });
  const scopeCssSizeRef = useRef({ w: 460, h: 110 });
  const speedRef = useRef<1 | 2 | 4>(1);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const codeRef = useRef(code);

  useEffect(() => {
    speedRef.current = simSpeed;
  }, [simSpeed]);

  useEffect(() => {
    codeRef.current = code;
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, code);
      } catch {
        // ignore quota errors
      }
    }
  }, [code, storageKey]);

  const postSync = useCallback((msg: SyncChannelMsg) => {
    try {
      channelRef.current?.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }, []);

  const simRef = useRef<{
    x: number;
    y: number;
    theta: number;
    v: number;
    omega: number;
    wL: number;
    wR: number;
    maxArcProgress: number;
    sensors: number[];
    trail: Array<{ x: number; y: number }>;
    scope: Array<{ distCm: number; steer: number }>;
    elapsedSec: number;
    offLineFrames: number;
    running: boolean;
    paused: boolean;
    status: 'idle' | 'running' | 'finished' | 'lost' | 'error';
    vm: PythonVmContext | null;
  }>({
    x: TASK1_START_POSE.x,
    y: TASK1_START_POSE.y,
    theta: TASK1_START_POSE.theta,
    v: 0,
    omega: 0,
    wL: 0,
    wR: 0,
    maxArcProgress: 0,
    sensors: [0, 0, 1, 0, 0],
    trail: [],
    scope: [],
    elapsedSec: 0,
    offLineFrames: 0,
    running: false,
    paused: false,
    status: 'idle',
    vm: null,
  });

  const resetArenaState = useCallback(() => {
    const s = simRef.current;
    s.x = TASK1_START_POSE.x;
    s.y = TASK1_START_POSE.y;
    s.theta = TASK1_START_POSE.theta;
    s.v = 0;
    s.omega = 0;
    s.wL = 0;
    s.wR = 0;
    s.maxArcProgress = 0;
    const cos0 = Math.cos(s.theta);
    const sin0 = Math.sin(s.theta);
    s.sensors = LF_SENSOR_Y_OFFSETS.map((ly) =>
      readTrackIrAnalog(
        s.x + LF_SENSOR_X_OFFSET * cos0 - ly * sin0,
        s.y + LF_SENSOR_X_OFFSET * sin0 + ly * cos0
      )
    );
    s.trail = [{ x: s.x, y: s.y }];
    s.scope = [];
    s.elapsedSec = 0;
    s.offLineFrames = 0;
    s.running = false;
    s.paused = false;
    s.status = 'idle';
    s.vm = null;

    setHud({
      running: false,
      paused: false,
      status: 'idle',
      elapsedSec: 0,
      progressPct: 0,
      distCm: 0,
      wL: 0,
      wR: 0,
      sensors: [...s.sensors],
    });
  }, []);

  const startLocalDryRun = useCallback(
    (sourceToRun: string) => {
      setBannerError(null);
      setOfficialEval(null);
      setLeftDrawerTab('console');
      resetArenaState();

      const { program, error: compileError } = compilePythonProgram(sourceToRun);
      if (!program || compileError) {
        setBannerError(compileError ?? 'Python syntax error.');
        setConsoleLogs([`[SyntaxError] ${compileError ?? 'Unable to compile code.'}`]);
        return;
      }

      const logs: string[] = [
        '[Dry Run Started] Running 50 Hz PID controller locally (no attempt used)...',
      ];
      const { ctx, error: initError } = createPythonVmState(program, (line) => {
        logs.push(line);
        setConsoleLogs((prev) => [...prev.slice(-80), line]);
      });

      if (!ctx || initError) {
        setBannerError(initError ?? 'Runtime error.');
        setConsoleLogs([...logs, `[RuntimeError] ${initError ?? 'Initialization failed.'}`]);
        return;
      }

      setConsoleLogs(logs);
      simRef.current.vm = ctx;
      simRef.current.running = true;
      simRef.current.paused = false;
      simRef.current.status = 'running';
    },
    [resetArenaState]
  );

  // Boot fetch (saved submission code overrides default ONLY if user has no active draft or hasn't edited yet)
  useEffect(() => {
    let active = true;
    const qs = initialTaskId ? `?taskId=${encodeURIComponent(initialTaskId)}` : '';

    fetch(`/api/playground/evaluate${qs}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as PlaygroundBootResponse;
      })
      .then((data) => {
        if (!active || !data) return;
        setAuthenticated(Boolean(data.authenticated));
        setTaskMeta(data.task);
        setSubmission(data.submission ?? null);

        let hasLocalDraft = false;
        try {
          const existing = window.localStorage.getItem(storageKey);
          hasLocalDraft = Boolean(existing && existing.trim() && existing !== TASK1_BOILERPLATE_PYTHON);
        } catch {
          hasLocalDraft = false;
        }

        if (!hasLocalDraft) {
          if (data.submission?.code) {
            setCode(data.submission.code);
            setConsoleLogs([
              `Loaded saved controller (${data.submission.attempts ?? 0} attempts, best ${data.submission.bestScore ?? data.submission.score ?? 0}/100).`,
            ]);
          } else if (data.boilerplate) {
            setCode(data.boilerplate);
          }
        }
      })
      .catch(() => {
        // fallback cleanly
      })
      .finally(() => {
        if (active) setBootLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [initialTaskId, storageKey]);

  // Cross-tab BroadcastChannel synchronization for independent pop-out tabs
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    tabIdRef.current = `tab_${Math.random().toString(36).slice(2, 10)}`;
    const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
    channelRef.current = ch;

    ch.onmessage = (event: MessageEvent<SyncChannelMsg>) => {
      const msg = event.data;
      if (!msg || msg.source === tabIdRef.current) return;

      if (msg.type === 'code') {
        setCode(msg.code);
      } else if (msg.type === 'speed') {
        setSimSpeed(msg.speed);
      } else if (msg.type === 'dry_run') {
        setCode(msg.code);
        if (initialPanel === 'all' || initialPanel === 'arena') {
          startLocalDryRun(msg.code);
        }
      } else if (msg.type === 'pause_toggle') {
        const s = simRef.current;
        if (s.running) {
          s.paused = !s.paused;
          setHud((prev) => ({ ...prev, paused: s.paused }));
        }
      } else if (msg.type === 'reset') {
        resetArenaState();
      } else if (msg.type === 'eval_result') {
        setOfficialEval(msg.evaluation);
        if (msg.submission) setSubmission(msg.submission);
        if (msg.evaluation) {
          setLeftDrawerTab('score');
          setConsoleLogs([
            `[Official Evaluation] ${msg.evaluation.summaryMessage}`,
            ...msg.evaluation.logs.map((l) => `  > ${l}`),
          ]);
        }
      } else if (msg.type === 'hud_telemetry' && initialPanel === 'telemetry') {
        setHud(msg.hud);
        if (msg.scopePt) {
          simRef.current.scope.push(msg.scopePt);
          if (simRef.current.scope.length > 240) simRef.current.scope.shift();
        }
      }
    };

    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, [initialPanel, resetArenaState, startLocalDryRun]);

  // Projection in CSS pixels: X in [-1.65, 1.60], Y in [-1.48, 1.48]
  const getArenaTransform = useCallback((cssW: number, cssH: number) => {
    const pad = Math.min(36, Math.max(20, Math.min(cssW, cssH) * 0.06));
    const scale = Math.min((cssW - pad * 2) / 3.35, (cssH - pad * 2) / 3.1);
    const cx = cssW * 0.5 + 0.02 * scale;
    const cy = cssH * 0.5 - 0.02 * scale;
    return {
      scale,
      toScreen: (wx: number, wy: number) => ({
        x: cx + wx * scale,
        y: cy - wy * scale,
      }),
    };
  }, []);

  // HiDPI crisp ResizeObserver for BOTH Arena & Scope canvases
  useEffect(() => {
    const updateCanvasResolution = (
      canvas: HTMLCanvasElement | null,
      wrap: HTMLDivElement | null,
      targetRef: React.MutableRefObject<{ w: number; h: number }>
    ) => {
      if (!canvas || !wrap) return;
      const rect = wrap.getBoundingClientRect();
      const cssW = Math.max(120, Math.floor(rect.width));
      const cssH = Math.max(80, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 3);

      targetRef.current = { w: cssW, h: cssH };
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
      }
    };

    const syncAll = () => {
      updateCanvasResolution(arenaCanvasRef.current, arenaWrapRef.current, arenaCssSizeRef);
      updateCanvasResolution(scopeCanvasRef.current, scopeWrapRef.current, scopeCssSizeRef);
    };

    syncAll();
    const ro = new ResizeObserver(() => syncAll());
    if (arenaWrapRef.current) ro.observe(arenaWrapRef.current);
    if (scopeWrapRef.current) ro.observe(scopeWrapRef.current);
    window.addEventListener('resize', syncAll);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', syncAll);
    };
  }, [initialPanel]);

  // Main 50 Hz physics + HiDPI 60 FPS rendering loop
  useEffect(() => {
    resetArenaState();
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let hudTimer = 0;

    const tickPhysics = () => {
      const s = simRef.current;
      if (!s.running || s.paused || !s.vm) return;

      const out = callComputeWheels(s.vm, [...s.sensors], LF_FRAME_DT);
      if (out.error) {
        s.running = false;
        s.status = 'error';
        setConsoleLogs((prev) => [
          ...prev.slice(-80),
          `[RuntimeError @ ${s.elapsedSec.toFixed(2)}s] ${out.error}`,
        ]);
        setBannerError(out.error);
        return;
      }

      const snap = stepLineFollowerPhysics(s, out.left, out.right);
      s.sensors = snap.readings;
      s.elapsedSec += LF_FRAME_DT;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 1000) s.trail.shift();

      const scopePt = {
        distCm: snap.distFromLine * 100,
        steer: snap.cmdR - snap.cmdL,
      };
      s.scope.push(scopePt);
      if (s.scope.length > 240) s.scope.shift();

      if (snap.distFromLine > 0.22 || Math.abs(snap.x) > 2.2 || Math.abs(snap.y) > 2.1) {
        s.offLineFrames += 1;
        if (s.offLineFrames >= 60) {
          s.running = false;
          s.status = 'lost';
          setConsoleLogs((prev) => [
            ...prev.slice(-80),
            `[Dry Run] Robot lost line at ${((s.maxArcProgress / TASK1_TOTAL_LENGTH_M) * 100).toFixed(1)}% (${s.elapsedSec.toFixed(2)}s).`,
          ]);
          return;
        }
      } else {
        s.offLineFrames = 0;
      }

      const [endX, endY] = TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1];
      const distToEnd = Math.hypot(snap.x - endX, snap.y - endY);
      if (
        s.maxArcProgress >= TASK1_TOTAL_LENGTH_M * 0.92 &&
        (s.maxArcProgress >= TASK1_TOTAL_LENGTH_M - 0.14 || distToEnd <= 0.15)
      ) {
        s.maxArcProgress = TASK1_TOTAL_LENGTH_M;
        s.running = false;
        s.status = 'finished';
        setConsoleLogs((prev) => [
          ...prev.slice(-80),
          `[Dry Run Complete] Reached Finish T-bar in ${s.elapsedSec.toFixed(2)}s! Click "Submit & Auto-Score" to record your score.`,
        ]);
        return;
      }

      if (s.elapsedSec >= LF_MAX_EVAL_TIME_S) {
        s.running = false;
        s.status = 'lost';
        setConsoleLogs((prev) => [
          ...prev.slice(-80),
          `[Dry Run Timeout] Reached ${LF_MAX_EVAL_TIME_S}s limit at ${((s.maxArcProgress / TASK1_TOTAL_LENGTH_M) * 100).toFixed(1)}% progress.`,
        ]);
      }
    };

    const drawArena = () => {
      const canvas = arenaCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const cssW = arenaCssSizeRef.current.w;
      const cssH = arenaCssSizeRef.current.h;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const { scale, toScreen } = getArenaTransform(cssW, cssH);
      const s = simRef.current;

      // Clean warm competition tile background with crisp subtle grid
      const bgGrad = ctx.createRadialGradient(
        cssW * 0.5,
        cssH * 0.5,
        30,
        cssW * 0.5,
        cssH * 0.5,
        Math.max(cssW, cssH) * 0.72
      );
      bgGrad.addColorStop(0, '#FCFBF8');
      bgGrad.addColorStop(1, '#EFEAE0');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, cssW, cssH);

      // Subtle 0.25m & 0.5m CAD floor tiles
      const tilePx = 0.32 * scale;
      const origin = toScreen(0, 0);
      const startCol = Math.floor(-origin.x / tilePx) - 1;
      const endCol = Math.ceil((cssW - origin.x) / tilePx) + 1;
      const startRow = Math.floor(-origin.y / tilePx) - 1;
      const endRow = Math.ceil((cssH - origin.y) / tilePx) + 1;

      ctx.strokeStyle = 'rgba(28, 25, 23, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = startCol; c <= endCol; c++) {
        const x = Math.round(origin.x + c * tilePx) + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, cssH);
      }
      for (let r = startRow; r <= endRow; r++) {
        const y = Math.round(origin.y + r * tilePx) + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
      }
      ctx.stroke();

      // Track contrast halo (crisp subtle border under black tape)
      const traceTrackPath = () => {
        ctx.beginPath();
        for (let i = 0; i < TASK1_WAYPOINTS.length; i++) {
          const pt = toScreen(TASK1_WAYPOINTS[i][0], TASK1_WAYPOINTS[i][1]);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();

        const sA = toScreen(TASK1_START_TBAR[0][0], TASK1_START_TBAR[0][1]);
        const sB = toScreen(TASK1_START_TBAR[1][0], TASK1_START_TBAR[1][1]);
        ctx.beginPath();
        ctx.moveTo(sA.x, sA.y);
        ctx.lineTo(sB.x, sB.y);
        ctx.stroke();

        const eA = toScreen(TASK1_END_TBAR[0][0], TASK1_END_TBAR[0][1]);
        const eB = toScreen(TASK1_END_TBAR[1][0], TASK1_END_TBAR[1][1]);
        ctx.beginPath();
        ctx.moveTo(eA.x, eA.y);
        ctx.lineTo(eB.x, eB.y);
        ctx.stroke();
      };

      const tapeWidthPx = Math.max(4, LF_LINE_HALF_WIDTH * 2 * scale);

      ctx.save();
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = tapeWidthPx + 4;
      traceTrackPath();

      // High-contrast 4.6 cm matte black tape
      ctx.strokeStyle = '#141312';
      ctx.lineWidth = tapeWidthPx;
      traceTrackPath();
      ctx.restore();

      // Start & Finish badges
      const drawBadge = (wx: number, wy: number, text: string, bg: string, dx: number, dy: number) => {
        const pt = toScreen(wx, wy);
        const bx = pt.x + dx;
        const by = pt.y + dy;
        ctx.font = '700 10px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(text).width;
        const pw = tw + 12;
        const ph = 18;
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.roundRect(bx - pw / 2, by - ph / 2, pw, ph, 5);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx, by + 0.5);
      };

      drawBadge(TASK1_WAYPOINTS[0][0], TASK1_WAYPOINTS[0][1], 'START', '#059669', -4, -22);
      const lastWp = TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1];
      drawBadge(lastWp[0], lastWp[1], 'FINISH', '#F26419', -6, 24);

      // Smooth path trail
      if (s.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = 'rgba(242, 100, 25, 0.65)';
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < s.trail.length; i++) {
          const p = toScreen(s.trail[i].x, s.trail[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // High-Detail Top-Down Differential-Drive Bot
      const rPos = toScreen(s.x, s.y);
      ctx.save();
      ctx.translate(rPos.x, rPos.y);
      ctx.rotate(-s.theta);

      // Soft ambient drop shadow under bot
      ctx.fillStyle = 'rgba(28, 25, 23, 0.16)';
      ctx.beginPath();
      ctx.roundRect(-0.088 * scale, -0.056 * scale + 3, 0.185 * scale, 0.118 * scale, 7);
      ctx.fill();

      // Rear passive caster
      ctx.fillStyle = '#57534E';
      ctx.beginPath();
      ctx.arc(-0.068 * scale, 0, Math.max(2.5, 0.014 * scale), 0, Math.PI * 2);
      ctx.fill();

      // Drive wheels with rubber tire & hub
      const wLen = 0.072 * scale;
      const wThick = 0.022 * scale;
      const wOff = 0.072 * scale;
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#141312';
        ctx.beginPath();
        ctx.roundRect(-wLen / 2, side * wOff - wThick / 2, wLen, wThick, 3);
        ctx.fill();
        ctx.fillStyle = '#78716C';
        ctx.fillRect(-wLen * 0.18, side * wOff - wThick * 0.22, wLen * 0.36, wThick * 0.44);
      }

      // Anodized chassis body
      const cLen = 0.172 * scale;
      const cWid = 0.110 * scale;
      const bodyGrad = ctx.createLinearGradient(-cLen / 2, 0, cLen / 2, 0);
      bodyGrad.addColorStop(0, '#1D4ED8');
      bodyGrad.addColorStop(1, '#2563EB');
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = '#1E3A8A';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-cLen / 2, -cWid / 2, cLen, cWid, 6);
      ctx.fill();
      ctx.stroke();

      // PCB microcontroller plate + battery accent
      ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
      ctx.beginPath();
      ctx.roundRect(-0.048 * scale, -0.036 * scale, 0.068 * scale, 0.072 * scale, 3);
      ctx.fill();

      // Yellow heading chevron
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(0.066 * scale, 0);
      ctx.lineTo(0.024 * scale, -0.020 * scale);
      ctx.lineTo(0.024 * scale, 0.020 * scale);
      ctx.closePath();
      ctx.fill();

      // Front IR array carbon bar
      const sbX = LF_SENSOR_X_OFFSET * scale;
      ctx.strokeStyle = '#3B332D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0.072 * scale, 0);
      ctx.lineTo(sbX, 0);
      ctx.stroke();

      ctx.fillStyle = '#18181B';
      ctx.beginPath();
      ctx.roundRect(sbX - 0.009 * scale, -0.066 * scale, 0.018 * scale, 0.132 * scale, 3);
      ctx.fill();

      // 5 IR sensors with crisp detection halo
      for (let i = 0; i < 5; i++) {
        const val = s.sensors[i] ?? 0;
        const sy = -LF_SENSOR_Y_OFFSETS[i] * scale;
        const rad = Math.max(3.5, 0.0075 * scale);

        if (val > 0.2) {
          ctx.fillStyle = `rgba(34, 197, 94, ${0.35 * val})`;
          ctx.beginPath();
          ctx.arc(sbX, sy, rad * 1.9, 0, Math.PI * 2);
          ctx.fill();
        }

        const r = Math.round(239 * (1 - val) + 16 * val);
        const g = Math.round(68 * (1 - val) + 185 * val);
        const b = Math.round(68 * (1 - val) + 129 * val);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(sbX, sy, rad, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      ctx.restore();
    };

    const drawScope = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const w = scopeCssSizeRef.current.w;
      const h = scopeCssSizeRef.current.h;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const hist = simRef.current.scope;

      ctx.fillStyle = '#181411';
      ctx.fillRect(0, 0, w, h);

      // Subtle grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const yFrac of [0.25, 0.75]) {
        const yy = Math.round(h * yFrac) + 0.5;
        ctx.moveTo(0, yy);
        ctx.lineTo(w, yy);
      }
      ctx.stroke();

      // Zero center reference
      ctx.strokeStyle = '#44403C';
      ctx.beginPath();
      const zy = Math.round(h * 0.5) + 0.5;
      ctx.moveTo(0, zy);
      ctx.lineTo(w, zy);
      ctx.stroke();

      if (hist.length < 2) return;

      const drawTrace = (
        fn: (pt: { distCm: number; steer: number }) => number,
        color: string,
        maxVal: number
      ) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = (i / 239) * w;
          const norm = Math.max(-1, Math.min(1, fn(hist[i]) / maxVal));
          const y = h * 0.5 - norm * (h * 0.42);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      };

      drawTrace((p) => p.steer, '#38bdf8', 50);
      drawTrace((p) => p.distCm, '#fb923c', 10);
    };

    const loop = (now: number) => {
      const rawDt = Math.min(0.08, (now - lastTime) / 1000);
      lastTime = now;

      if (initialPanel !== 'telemetry') {
        accumulator += rawDt * speedRef.current;
        let steps = 0;
        while (accumulator >= LF_FRAME_DT && steps < 10) {
          tickPhysics();
          accumulator -= LF_FRAME_DT;
          steps += 1;
        }
      }

      if (initialPanel === 'all' || initialPanel === 'arena') {
        drawArena();
      }
      if (initialPanel === 'all' || initialPanel === 'telemetry') {
        drawScope();
      }

      hudTimer += rawDt;
      if (hudTimer >= 0.06 && initialPanel !== 'telemetry') {
        hudTimer = 0;
        const s = simRef.current;
        const lastScope = s.scope[s.scope.length - 1];
        const nextHud: LiveHud = {
          running: s.running,
          paused: s.paused,
          status: s.status,
          elapsedSec: s.elapsedSec,
          progressPct: Math.min(
            100,
            Math.round((s.maxArcProgress / TASK1_TOTAL_LENGTH_M) * 1000) / 10
          ),
          distCm: lastScope ? Math.round(lastScope.distCm * 10) / 10 : 0,
          wL: s.wL,
          wR: s.wR,
          sensors: [...s.sensors],
        };
        setHud(nextHud);

        if (s.running && lastScope) {
          postSync({
            source: tabIdRef.current,
            type: 'hud_telemetry',
            hud: nextHud,
            scopePt: lastScope,
          });
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [getArenaTransform, initialPanel, postSync, resetArenaState]);

  const handleDryRun = () => {
    postSync({ source: tabIdRef.current, type: 'dry_run', code });
    if (initialPanel === 'all' || initialPanel === 'arena') {
      startLocalDryRun(code);
    } else {
      setConsoleLogs(['[Synced Dry Run Triggered] Live simulation running in linked Arena tab.']);
    }
  };

  const handleTogglePause = () => {
    postSync({ source: tabIdRef.current, type: 'pause_toggle' });
    const s = simRef.current;
    if (!s.running) return;
    s.paused = !s.paused;
    setHud((prev) => ({ ...prev, paused: s.paused }));
  };

  const handleResetBot = () => {
    postSync({ source: tabIdRef.current, type: 'reset' });
    resetArenaState();
  };

  const handleSpeedChange = (spd: 1 | 2 | 4) => {
    setSimSpeed(spd);
    postSync({ source: tabIdRef.current, type: 'speed', speed: spd });
  };

  const handleCodeChange = (next: string) => {
    setCode(next);
    postSync({ source: tabIdRef.current, type: 'code', code: next });
  };

  const handleSubmitAndScore = async () => {
    setBannerError(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/playground/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: taskMeta?.id ?? '',
          code,
          mode: 'submit',
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        evaluation?: LineFollowerEvalResult;
        submission?: TaskSubmission;
      };

      if (data.evaluation) {
        setOfficialEval(data.evaluation);
        setLeftDrawerTab('score');
        const evalLogs = [
          `[Official Evaluation] ${data.evaluation.summaryMessage}`,
          ...data.evaluation.logs.map((l) => `  > ${l}`),
        ];
        setConsoleLogs(evalLogs);
      }

      if (!res.ok) {
        setBannerError(data.error ?? 'Evaluation failed.');
        return;
      }

      if (data.submission) {
        setSubmission(data.submission);
      }

      postSync({
        source: tabIdRef.current,
        type: 'eval_result',
        evaluation: data.evaluation ?? null,
        submission: data.submission ?? null,
      });
    } catch {
      setBannerError('Network error while evaluating controller.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      handleCodeChange(next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 4;
        target.selectionEnd = start + 4;
      });
    }
  };

  const handleEditorScroll = () => {
    if (gutterRef.current && editorRef.current) {
      gutterRef.current.scrollTop = editorRef.current.scrollTop;
    }
  };

  const lineCount = useMemo(() => Math.max(1, code.split('\n').length), [code]);

  const buildPopoutHref = (panel: Exclude<PlaygroundPanelMode, 'all'>) => {
    const params = new URLSearchParams();
    params.set('panel', panel);
    if (taskMeta?.id) params.set('taskId', taskMeta.id);
    else if (initialTaskId) params.set('taskId', initialTaskId);
    return `/playground?${params.toString()}`;
  };

  const bestScore = submission?.bestScore ?? submission?.score ?? null;
  const attempts = submission?.attempts ?? 0;
  const activeBreakdown = officialEval?.breakdown ?? submission?.evalBreakdown ?? null;

  // =========================================================================
  // REUSABLE PANE RENDERERS
  // =========================================================================
  const renderEditorPane = (isPopout = false) => (
    <div className="relative flex-1 min-h-0 flex flex-col rounded-2xl bg-[#1C1917] border border-[#3B332D] shadow-sm overflow-hidden">
      <CornerBrackets color="#F26419" />

      {/* Editor Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#141210] border-b border-[#2F2823]">
        <div className="flex items-center gap-2">
          <Code2 className="w-4 h-4 text-[#F26419]" />
          <span className="text-xs font-mono font-semibold text-[#FAF7F2]">controller.py</span>
          <span className="text-[10px] font-mono text-[#A8A29E] hidden sm:inline">
            Python 3 · 50 Hz
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              handleCodeChange(TASK1_BOILERPLATE_PYTHON);
              setBannerError(null);
              setOfficialEval(null);
              handleResetBot();
              setConsoleLogs(['Boilerplate restored.']);
            }}
            className="inline-flex items-center gap-1 rounded-md border border-[#44403C] bg-[#292524] px-2 py-1 text-[10.5px] font-semibold text-[#D6D3D1] hover:border-[#F26419] hover:text-white transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Code</span>
          </button>

          {!isPopout && (
            <a
              href={buildPopoutHref('editor')}
              target="_blank"
              rel="noopener noreferrer"
              title="Pop out Python Editor into a separate full browser tab"
              className="inline-flex items-center gap-1 rounded-md border border-[#44403C] bg-[#292524] px-2 py-1 text-[10.5px] font-semibold text-[#F26419] hover:bg-[#F26419] hover:text-white transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Pop Out</span>
            </a>
          )}
        </div>
      </div>

      {/* Editor Body with Line Number Gutter */}
      <div className="flex-1 min-h-0 flex bg-[#1C1917] overflow-hidden">
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-10 shrink-0 py-3 px-1.5 bg-[#171412] border-r border-[#2A2420] text-right font-mono text-[12px] leading-[1.6] text-[#6B635C] select-none overflow-hidden"
        >
          {Array.from({ length: lineCount }, (_, i) => (
            <div key={i}>{i + 1}</div>
          ))}
        </div>
        <textarea
          ref={editorRef}
          value={code}
          onChange={(e) => handleCodeChange(e.target.value)}
          onKeyDown={handleEditorKeyDown}
          onScroll={handleEditorScroll}
          spellCheck={false}
          aria-label="Python Line Follower PID Code Editor"
          className="flex-1 w-full h-full resize-none bg-[#1C1917] text-[#F5F5F4] font-mono text-[12.5px] leading-[1.6] p-3 focus:outline-none selection:bg-[#F26419]/35"
        />
      </div>

      {/* Compact Control Action Bar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-[#141210] border-t border-[#2F2823]">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleDryRun}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#047857] transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Dry Run
          </button>

          {hud.running && (
            <button
              type="button"
              onClick={handleTogglePause}
              className="inline-flex items-center gap-1 rounded-lg border border-[#44403C] bg-[#292524] px-2.5 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#3B332D] cursor-pointer"
            >
              {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {hud.paused ? 'Resume' : 'Pause'}
            </button>
          )}

          <button
            type="button"
            onClick={handleResetBot}
            className="inline-flex items-center gap-1 rounded-lg border border-[#44403C] bg-[#292524] px-2.5 py-1.5 text-xs font-semibold text-[#D6D3D1] hover:text-white cursor-pointer"
          >
            Reset
          </button>

          <div className="inline-flex rounded-lg border border-[#44403C] bg-[#292524] p-0.5 text-[10.5px] font-mono">
            {([1, 2, 4] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSpeedChange(spd)}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  simSpeed === spd ? 'bg-[#F26419] text-white font-bold' : 'text-[#A8A29E]'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleSubmitAndScore}
          disabled={submitting}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#F26419] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#d9530e] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          {submitting ? 'Scoring...' : 'Submit & Auto-Score'}
        </button>
      </div>

      {/* Compact Tabbed Footer Drawer: Serial Monitor / Score Breakdown */}
      <div className="shrink-0 border-t border-[#2F2823] bg-[#171412]">
        <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#25201C] text-[10.5px] font-mono">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setLeftDrawerTab('console')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer ${
                leftDrawerTab === 'console'
                  ? 'bg-[#292524] text-[#FAF7F2] font-bold'
                  : 'text-[#A8A29E] hover:text-white'
              }`}
            >
              <Terminal className="w-3 h-3 text-[#F26419]" />
              <span>Serial Console</span>
            </button>
            <button
              type="button"
              onClick={() => setLeftDrawerTab('score')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer ${
                leftDrawerTab === 'score'
                  ? 'bg-[#292524] text-[#FAF7F2] font-bold'
                  : 'text-[#A8A29E] hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3 text-emerald-400" />
              <span>Score Breakdown</span>
              {activeBreakdown && (
                <span className="ml-1 text-emerald-400 font-bold">
                  ({officialEval?.totalScore ?? submission?.latestScore ?? submission?.score ?? 0}/100)
                </span>
              )}
            </button>
          </div>

          {leftDrawerTab === 'console' && (
            <button
              type="button"
              onClick={() => setConsoleLogs([])}
              className="text-[10px] text-[#78716C] hover:text-white cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {bannerError && (
          <div className="px-3 py-1.5 bg-red-950/70 border-b border-red-800/60 text-[11px] font-mono text-red-200 flex items-center gap-1.5">
            <XCircle className="w-3.5 h-3.5 shrink-0 text-red-400" />
            <span className="truncate">{bannerError}</span>
          </div>
        )}

        <div className="h-[96px] overflow-y-auto px-3 py-2 font-mono text-[11px]">
          {leftDrawerTab === 'console' ? (
            consoleLogs.length === 0 ? (
              <div className="text-[#78716C] italic">No serial output yet.</div>
            ) : (
              consoleLogs.map((line, idx) => (
                <div key={idx} className="text-[#D6D3D1] whitespace-pre-wrap break-words leading-snug">
                  {line}
                </div>
              ))
            )
          ) : activeBreakdown ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-4 gap-2">
                <div className="rounded bg-[#221D19] border border-[#3A322B] px-2 py-1">
                  <div className="text-[9px] text-[#A8A29E] uppercase">Completion</div>
                  <div className="text-xs font-bold text-[#FAF7F2]">{activeBreakdown.completion}/45</div>
                </div>
                <div className="rounded bg-[#221D19] border border-[#3A322B] px-2 py-1">
                  <div className="text-[9px] text-[#A8A29E] uppercase">Accuracy</div>
                  <div className="text-xs font-bold text-[#FAF7F2]">{activeBreakdown.accuracy}/25</div>
                </div>
                <div className="rounded bg-[#221D19] border border-[#3A322B] px-2 py-1">
                  <div className="text-[9px] text-[#A8A29E] uppercase">Speed</div>
                  <div className="text-xs font-bold text-[#FAF7F2]">{activeBreakdown.speed}/15</div>
                </div>
                <div className="rounded bg-[#221D19] border border-[#3A322B] px-2 py-1">
                  <div className="text-[9px] text-[#A8A29E] uppercase">Smooth</div>
                  <div className="text-xs font-bold text-[#FAF7F2]">{activeBreakdown.smoothness}/15</div>
                </div>
              </div>
              <p className="text-[10.5px] text-emerald-300 flex items-center gap-1 truncate">
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{officialEval?.summaryMessage ?? submission?.feedback}</span>
              </p>
            </div>
          ) : (
            <div className="text-[#78716C] italic">
              Click Submit &amp; Auto-Score to inspect criterion marks.
            </div>
          )}
        </div>
      </div>
    </div>
  );

  const renderArenaPane = (isPopout = false) => (
    <div className="relative flex-1 min-h-[280px] rounded-2xl bg-white border border-[#E5DDD0] shadow-sm overflow-hidden flex flex-col">
      <CornerBrackets color="#059669" />

      {/* Arena Telemetry Bar */}
      <div className="shrink-0 px-3.5 py-2 bg-[#FAF7F2] border-b border-[#E5DDD0] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-mono">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
              hud.status === 'finished'
                ? 'bg-emerald-100 text-emerald-700'
                : hud.status === 'lost' || hud.status === 'error'
                  ? 'bg-red-100 text-red-700'
                  : hud.status === 'running'
                    ? 'bg-[#F26419]/15 text-[#C2410C]'
                    : 'bg-[#E5DDD0]/80 text-[#57534E]'
            }`}
          >
            {hud.status === 'finished'
              ? 'COMPLETED'
              : hud.status === 'lost'
                ? 'LINE LOST'
                : hud.status === 'error'
                  ? 'ERROR'
                  : hud.status === 'running'
                    ? hud.paused
                      ? 'PAUSED'
                      : 'RUNNING'
                    : 'READY'}
          </span>
          <span className="text-[#57534E] text-[11px]">
            Progress: <strong className="text-[#1C1917]">{hud.progressPct.toFixed(1)}%</strong>
          </span>
          <span className="text-[#57534E] text-[11px]">
            Time: <strong className="text-[#1C1917]">{hud.elapsedSec.toFixed(2)}s</strong>
          </span>
        </div>

        <div className="flex items-center gap-2.5 font-mono text-[11px] text-[#57534E]">
          <span>
            Err: <strong className="text-[#1C1917]">{hud.distCm.toFixed(1)}cm</strong>
          </span>
          <span>
            ωL/ωR: <strong className="text-[#1C1917]">{hud.wL.toFixed(1)}</strong>/
            <strong className="text-[#1C1917]">{hud.wR.toFixed(1)}</strong>
          </span>

          {isPopout ? (
            <div className="flex items-center gap-1.5 ml-1">
              <button
                type="button"
                onClick={handleDryRun}
                className="inline-flex items-center gap-1 rounded-md bg-[#059669] px-2.5 py-1 text-[10.5px] font-bold text-white hover:bg-[#047857] cursor-pointer"
              >
                <Play className="w-3 h-3" />
                Dry Run
              </button>
              <button
                type="button"
                onClick={handleResetBot}
                className="inline-flex items-center gap-1 rounded-md border border-[#D6CEC0] bg-white px-2 py-1 text-[10.5px] font-semibold text-[#57534E] hover:text-[#1C1917] cursor-pointer"
              >
                Reset
              </button>
            </div>
          ) : (
            <a
              href={buildPopoutHref('arena')}
              target="_blank"
              rel="noopener noreferrer"
              title="Pop out 2D Arena into a separate full browser tab"
              className="inline-flex items-center gap-1 rounded-md border border-[#D6CEC0] bg-white px-2 py-0.5 text-[10.5px] font-semibold text-[#059669] hover:border-[#059669] hover:bg-emerald-50 transition-colors"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Pop Out Arena</span>
            </a>
          )}
        </div>
      </div>

      {/* High-DPI Stretched Canvas Container */}
      <div ref={arenaWrapRef} className="relative flex-1 min-h-0 w-full bg-[#F5F2EB]">
        <canvas ref={arenaCanvasRef} className="block w-full h-full" />
      </div>
    </div>
  );

  const renderTelemetryPane = (isPopout = false) => (
    <div className={`grid grid-cols-1 sm:grid-cols-12 gap-2.5 shrink-0 ${isPopout ? 'flex-1 min-h-0' : ''}`}>
      {/* 5-IR Reflectance Array */}
      <div className="sm:col-span-5 rounded-2xl bg-white border border-[#E5DDD0] p-3 shadow-sm flex flex-col justify-between">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-[10.5px] font-mono uppercase tracking-wider text-[#78716C] font-semibold flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-[#F26419]" />
            5-IR Array (S0–S4)
          </span>
          <span className="text-[10px] font-mono text-[#78716C]">+1 L / -1 R</span>
        </div>
        <div className="grid grid-cols-5 gap-1.5 text-center font-mono text-[10px]">
          {['S0', 'S1', 'S2', 'S3', 'S4'].map((lbl, idx) => {
            const val = hud.sensors[idx] ?? 0;
            return (
              <div key={lbl}>
                <div
                  className={`rounded-md bg-[#FAF7F2] border border-[#E5DDD0] flex items-end overflow-hidden p-0.5 ${
                    isPopout ? 'h-44' : 'h-12'
                  }`}
                >
                  <div
                    className="w-full rounded-sm transition-all duration-75"
                    style={{
                      height: `${Math.round(val * 100)}%`,
                      backgroundColor: val > 0.35 ? '#059669' : '#F26419',
                    }}
                  />
                </div>
                <div className="mt-1 font-bold text-[#1C1917] leading-none">{lbl}</div>
                <div className="text-[9.5px] text-[#78716C] mt-0.5">{val.toFixed(2)}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Oscilloscope */}
      <div className="sm:col-span-7 rounded-2xl bg-[#1C1917] border border-[#3B332D] p-3 shadow-sm flex flex-col">
        <div className="flex items-center justify-between mb-1.5 text-[10px] font-mono uppercase tracking-wider text-[#A8A29E]">
          <span className="flex items-center gap-1.5">
            <Gauge className="w-3.5 h-3.5 text-[#F26419]" />
            Telemetry Scope
          </span>
          <div className="flex items-center gap-2.5">
            <span className="text-[#38bdf8]">━ Δω</span>
            <span className="text-[#fb923c]">━ Err (cm)</span>
            {!isPopout && (
              <a
                href={buildPopoutHref('telemetry')}
                target="_blank"
                rel="noopener noreferrer"
                title="Pop out Sensors & Telemetry Scope into a full browser tab"
                className="inline-flex items-center gap-1 rounded border border-[#44403C] bg-[#292524] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#F26419] hover:bg-[#F26419] hover:text-white normal-case tracking-normal"
              >
                <ExternalLink className="w-2.5 h-2.5" />
                <span>Pop Out</span>
              </a>
            )}
          </div>
        </div>
        <div
          ref={scopeWrapRef}
          className={`relative w-full rounded-lg border border-[#2F2823] overflow-hidden ${
            isPopout ? 'flex-1 min-h-[260px]' : 'h-[78px]'
          }`}
        >
          <canvas ref={scopeCanvasRef} className="block w-full h-full" />
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // MAIN COCKPIT & POP-OUT SHELL
  // =========================================================================
  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-[#FAF7F2] text-[#1C1917]">
      {/* Slim Top Header */}
      <header className="shrink-0 bg-[#FAF7F2]/95 backdrop-blur border-b border-[#E5DDD0] px-4 py-2">
        <div className="max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {initialPanel === 'all' ? (
              <Link
                href="/?tab=tasks"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6CEC0] bg-white px-2.5 py-1 text-xs font-semibold text-[#57534E] hover:border-[#F26419] hover:text-[#F26419] transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Tasks
              </Link>
            ) : (
              <Link
                href={`/playground${taskMeta?.id ? `?taskId=${encodeURIComponent(taskMeta.id)}` : ''}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6CEC0] bg-white px-2.5 py-1 text-xs font-semibold text-[#57534E] hover:border-[#F26419] hover:text-[#F26419] transition-colors shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Full Cockpit
              </Link>
            )}

            <div className="min-w-0 flex items-center gap-2">
              <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#F26419] font-bold">
                ROBOLUTION PLAYGROUND
              </span>
              <span className="hidden md:inline-block rounded border border-[#E5DDD0] bg-white px-1.5 py-0.5 text-[10px] font-mono text-[#78716C]">
                TASK 01
              </span>
              <h1 className="text-xs sm:text-sm font-bold text-[#1C1917] truncate">
                {taskMeta?.title ?? 'Autonomous Line Follower Bot (PID)'}
              </h1>
              {initialPanel !== 'all' && (
                <span className="rounded-full bg-[#FFF3EB] border border-[#FED7AA] px-2 py-0.5 text-[10px] font-mono font-bold text-[#F26419] uppercase">
                  {initialPanel} TAB
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {bootLoaded && authenticated ? (
              <>
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#E5DDD0] bg-white px-2.5 py-1 text-[11px] font-mono text-[#57534E]">
                  Attempts: <strong className="text-[#1C1917]">{attempts}</strong>
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-mono text-emerald-700 font-semibold">
                  <Trophy className="w-3 h-3" />
                  Best: {bestScore !== null ? `${bestScore}/100` : '-- / 100'}
                </span>
              </>
            ) : bootLoaded ? (
              <Link
                href="/api/auth/google/start"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F26419]/40 bg-[#F26419]/10 px-2.5 py-1 text-[11px] font-semibold text-[#C2410C] hover:bg-[#F26419] hover:text-white transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In to Save Score
              </Link>
            ) : null}

            <Link
              href="/instructions"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-2.5 py-1 text-[11px] font-semibold text-[#FAF7F2] hover:bg-[#F26419] transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Instruction Book</span>
              <ExternalLink className="w-2.5 h-2.5 opacity-75" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Responsive Stage */}
      {initialPanel === 'editor' ? (
        <main className="flex-1 min-h-0 max-w-[1680px] w-full mx-auto p-3 flex flex-col">
          {renderEditorPane(true)}
        </main>
      ) : initialPanel === 'arena' ? (
        <main className="flex-1 min-h-0 max-w-[1680px] w-full mx-auto p-3 flex flex-col">
          {renderArenaPane(true)}
        </main>
      ) : initialPanel === 'telemetry' ? (
        <main className="flex-1 min-h-0 max-w-[1680px] w-full mx-auto p-3 flex flex-col">
          {renderTelemetryPane(true)}
        </main>
      ) : (
        <main className="flex-1 min-h-0 max-w-[1680px] w-full mx-auto p-3 grid grid-cols-1 lg:grid-cols-12 gap-3">
          <section className="lg:col-span-5 min-h-[500px] lg:min-h-0 flex flex-col">
            {renderEditorPane(false)}
          </section>
          <section className="lg:col-span-7 min-h-[460px] lg:min-h-0 flex flex-col gap-2.5">
            {renderArenaPane(false)}
            {renderTelemetryPane(false)}
          </section>
        </main>
      )}
    </div>
  );
}
