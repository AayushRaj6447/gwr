'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Cpu,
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

export function RobolutionPlayground({ initialTaskId = '' }: { initialTaskId?: string }) {
  const [bootLoaded, setBootLoaded] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [taskMeta, setTaskMeta] = useState<ClubAssignment | null>(null);
  const [submission, setSubmission] = useState<TaskSubmission | null>(null);
  const [code, setCode] = useState(TASK1_BOILERPLATE_PYTHON);
  const [simSpeed, setSimSpeed] = useState<1 | 2>(1);
  const [consoleLogs, setConsoleLogs] = useState<string[]>([
    'ROBOLUTION Python VM ready. Click "Dry Run" to test without using an attempt.',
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
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const speedRef = useRef<1 | 2>(1);

  useEffect(() => {
    speedRef.current = simSpeed;
  }, [simSpeed]);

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

  // Load task metadata & cadet's saved code if authenticated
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
        if (data.submission?.code) {
          setCode(data.submission.code);
          setConsoleLogs([
            `Loaded saved controller (${data.submission.attempts ?? 0} scored attempts, best ${data.submission.bestScore ?? data.submission.score ?? 0}/100).`,
          ]);
        } else if (data.boilerplate) {
          setCode(data.boilerplate);
        }
      })
      .catch(() => {
        // Keep defaults gracefully
      })
      .finally(() => {
        if (active) setBootLoaded(true);
      });

    return () => {
      active = false;
    };
  }, [initialTaskId]);

  // Coordinate projection for official track: X in [-1.65, 1.60], Y in [-1.48, 1.48]
  const getArenaTransform = useCallback((canvas: HTMLCanvasElement) => {
    const w = canvas.width;
    const h = canvas.height;
    const pad = 28;
    const scale = Math.min((w - pad * 2) / 3.35, (h - pad * 2) / 3.1);
    const cx = w * 0.5 + 0.02 * scale;
    const cy = h * 0.5 - 0.02 * scale;
    return {
      scale,
      toScreen: (wx: number, wy: number) => ({
        x: cx + wx * scale,
        y: cy - wy * scale,
      }),
    };
  }, []);

  // Main live Dry-Run animation & canvas loop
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
        setConsoleLogs((prev) => [...prev.slice(-80), `[RuntimeError @ ${s.elapsedSec.toFixed(2)}s] ${out.error}`]);
        setBannerError(out.error);
        return;
      }

      const snap = stepLineFollowerPhysics(s, out.left, out.right);
      s.sensors = snap.readings;
      s.elapsedSec += LF_FRAME_DT;
      s.trail.push({ x: s.x, y: s.y });
      if (s.trail.length > 900) s.trail.shift();

      s.scope.push({
        distCm: snap.distFromLine * 100,
        steer: snap.cmdR - snap.cmdL,
      });
      if (s.scope.length > 200) s.scope.shift();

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
      const { scale, toScreen } = getArenaTransform(canvas);
      const s = simRef.current;

      // Clean white/matte arena checkerboard matching physical track contrast
      ctx.fillStyle = '#F2EFE9';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      const tilePx = 0.32 * scale;
      const origin = toScreen(0, 0);
      const startCol = Math.floor(-origin.x / tilePx) - 1;
      const endCol = Math.ceil((canvas.width - origin.x) / tilePx) + 1;
      const startRow = Math.floor(-origin.y / tilePx) - 1;
      const endRow = Math.ceil((canvas.height - origin.y) / tilePx) + 1;

      ctx.fillStyle = '#EAE5DC';
      for (let r = startRow; r <= endRow; r++) {
        for (let c = startCol; c <= endCol; c++) {
          if ((r + c) & 1) {
            ctx.fillRect(origin.x + c * tilePx, origin.y + r * tilePx, tilePx, tilePx);
          }
        }
      }

      // Black tape polyline + Start/Finish T-bars
      ctx.strokeStyle = '#141312';
      ctx.lineWidth = Math.max(3, LF_LINE_HALF_WIDTH * 2 * scale);
      ctx.lineCap = 'butt';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < TASK1_WAYPOINTS.length; i++) {
        const pt = toScreen(TASK1_WAYPOINTS[i][0], TASK1_WAYPOINTS[i][1]);
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();

      // Start & End T-Bars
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

      // Start / Finish subtle callout pills
      const startPt = toScreen(TASK1_WAYPOINTS[0][0], TASK1_WAYPOINTS[0][1]);
      ctx.fillStyle = '#059669';
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillText('START', startPt.x - 10, startPt.y - 18);

      const endPt = toScreen(
        TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1][0],
        TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1][1]
      );
      ctx.fillStyle = '#F26419';
      ctx.fillText('FINISH', endPt.x - 28, endPt.y + 26);

      // Robot trail
      if (s.trail.length > 1) {
        ctx.strokeStyle = 'rgba(242, 100, 25, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let i = 0; i < s.trail.length; i++) {
          const p = toScreen(s.trail[i].x, s.trail[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }

      // Differential-drive robot body
      const rPos = toScreen(s.x, s.y);
      ctx.save();
      ctx.translate(rPos.x, rPos.y);
      ctx.rotate(-s.theta);

      // Wheels
      ctx.fillStyle = '#1C1917';
      const wLen = 0.070 * scale;
      const wThick = 0.020 * scale;
      const wOff = 0.070 * scale;
      ctx.fillRect(-wLen / 2, -wOff - wThick / 2, wLen, wThick);
      ctx.fillRect(-wLen / 2, wOff - wThick / 2, wLen, wThick);

      // Chassis
      const cLen = 0.165 * scale;
      const cWid = 0.105 * scale;
      ctx.fillStyle = '#2563eb';
      ctx.strokeStyle = '#1e3a8a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-cLen / 2, -cWid / 2, cLen, cWid, 4);
      ctx.fill();
      ctx.stroke();

      // Heading indicator
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0.01 * scale, -0.008 * scale, 0.058 * scale, 0.016 * scale);

      // Front IR sensor array bar
      const sbX = LF_SENSOR_X_OFFSET * scale;
      ctx.fillStyle = '#18181b';
      ctx.fillRect(sbX - 0.008 * scale, -0.062 * scale, 0.016 * scale, 0.124 * scale);

      for (let i = 0; i < 5; i++) {
        const val = s.sensors[i] ?? 0;
        const r = Math.round(239 * (1 - val) + 34 * val);
        const g = Math.round(68 * (1 - val) + 197 * val);
        const b = Math.round(68 * (1 - val) + 94 * val);
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.beginPath();
        ctx.arc(
          sbX,
          -LF_SENSOR_Y_OFFSETS[i] * scale,
          Math.max(3, 0.007 * scale),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    };

    const drawScope = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      const hist = simRef.current.scope;

      ctx.fillStyle = '#1C1917';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#44403C';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (hist.length < 2) return;

      const drawTrace = (fn: (pt: { distCm: number; steer: number }) => number, color: string, maxVal: number) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let i = 0; i < hist.length; i++) {
          const x = (i / 199) * w;
          const norm = Math.max(-1, Math.min(1, fn(hist[i]) / maxVal));
          const y = h / 2 - norm * (h * 0.42);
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
      accumulator += rawDt * speedRef.current;
      hudTimer += rawDt;

      let steps = 0;
      while (accumulator >= LF_FRAME_DT && steps < 6) {
        tickPhysics();
        accumulator -= LF_FRAME_DT;
        steps += 1;
      }

      drawArena();
      drawScope();

      if (hudTimer >= 0.06) {
        hudTimer = 0;
        const s = simRef.current;
        const lastScope = s.scope[s.scope.length - 1];
        setHud({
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
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [getArenaTransform, resetArenaState]);

  // Keep arena canvas crisp on container resize
  useEffect(() => {
    const syncSize = () => {
      const c = arenaCanvasRef.current;
      if (!c || !c.parentElement) return;
      c.width = c.parentElement.clientWidth;
      c.height = c.parentElement.clientHeight;
    };
    syncSize();
    window.addEventListener('resize', syncSize);
    return () => window.removeEventListener('resize', syncSize);
  }, []);

  const handleDryRun = () => {
    setBannerError(null);
    setOfficialEval(null);
    resetArenaState();

    const { program, error: compileError } = compilePythonProgram(code);
    if (!program || compileError) {
      setBannerError(compileError ?? 'Python syntax error.');
      setConsoleLogs([`[SyntaxError] ${compileError ?? 'Unable to compile code.'}`]);
      return;
    }

    const logs: string[] = ['[Dry Run Started] Running 50 Hz PID bridge locally (no attempt used)...'];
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
  };

  const handleTogglePause = () => {
    const s = simRef.current;
    if (!s.running) return;
    s.paused = !s.paused;
    setHud((prev) => ({ ...prev, paused: s.paused }));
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
    } catch {
      setBannerError('Network error while contacting evaluation server.');
    } finally {
      setSubmitting(false);
    }
  };

  // Python-friendly Tab indentation inside textarea
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const next = code.slice(0, start) + '    ' + code.slice(end);
      setCode(next);
      requestAnimationFrame(() => {
        target.selectionStart = start + 4;
        target.selectionEnd = start + 4;
      });
    }
  };

  const bestScore = submission?.bestScore ?? submission?.score ?? null;
  const attempts = submission?.attempts ?? 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1C1917]">
      {/* Top Playground Header */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/95 backdrop-blur border-b border-[#E5DDD0] px-4 sm:px-6 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/?tab=tasks"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D6CEC0] bg-white px-3 py-1.5 text-xs font-semibold text-[#57534E] hover:border-[#F26419] hover:text-[#F26419] transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Tasks
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#F26419] font-bold">
                  ROBOLUTION PLAYGROUND
                </span>
                <span className="hidden sm:inline-block rounded border border-[#E5DDD0] bg-white px-1.5 py-0.5 text-[10px] font-mono text-[#78716C]">
                  TASK 01
                </span>
              </div>
              <h1 className="text-sm sm:text-base font-bold text-[#1C1917] truncate">
                {taskMeta?.title ?? 'Autonomous Line Follower Bot (PID)'}
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {bootLoaded && authenticated ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5DDD0] bg-white px-2.5 py-1.5 text-xs font-mono text-[#57534E]">
                  Attempts: <strong className="text-[#1C1917]">{attempts}</strong>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-mono text-emerald-700 font-semibold">
                  <Trophy className="w-3.5 h-3.5" />
                  Best: {bestScore !== null ? `${bestScore}/100` : '-- / 100'}
                </span>
              </>
            ) : bootLoaded ? (
              <Link
                href="/api/auth/google/start"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#F26419]/40 bg-[#F26419]/10 px-3 py-1.5 text-xs font-semibold text-[#C2410C] hover:bg-[#F26419] hover:text-white transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign In to Save Score
              </Link>
            ) : null}

            <Link
              href="/instructions"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C1917] px-3 py-1.5 text-xs font-semibold text-[#FAF7F2] hover:bg-[#F26419] transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Instruction Book
            </Link>
          </div>
        </div>
      </header>

      {/* Main Split Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN: Python IDE + Action Bar + Serial Console */}
        <section className="lg:col-span-6 flex flex-col gap-3 min-h-[540px]">
          <div className="relative flex-1 flex flex-col rounded-2xl bg-[#1C1917] border border-[#3B332D] shadow-sm overflow-hidden">
            <CornerBrackets color="#F26419" />

            {/* Editor Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#141210] border-b border-[#2F2823]">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-[#F26419]" />
                <span className="text-xs font-mono font-semibold text-[#FAF7F2]">
                  controller.py
                </span>
                <span className="text-[10px] font-mono text-[#A8A29E]">
                  Python 3 · 50 Hz Bridge
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCode(TASK1_BOILERPLATE_PYTHON);
                  setBannerError(null);
                  setOfficialEval(null);
                  resetArenaState();
                  setConsoleLogs(['Boilerplate restored. Tune kp, ki, kd & base_speed and Dry Run.']);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[#44403C] bg-[#292524] px-2.5 py-1 text-[11px] font-semibold text-[#D6D3D1] hover:border-[#F26419] hover:text-white transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Boilerplate
              </button>
            </div>

            {/* Code Textarea */}
            <textarea
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              aria-label="Python Line Follower PID Code Editor"
              className="flex-1 w-full min-h-[340px] resize-none bg-[#1C1917] text-[#F5F5F4] font-mono text-[13px] leading-relaxed p-4 focus:outline-none selection:bg-[#F26419]/30"
            />

            {/* Bottom Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#141210] border-t border-[#2F2823]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDryRun}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#059669] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#047857] transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Dry Run
                </button>

                {hud.running && (
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#44403C] bg-[#292524] px-3 py-2 text-xs font-semibold text-[#FAF7F2] hover:bg-[#3B332D] cursor-pointer"
                  >
                    {hud.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {hud.paused ? 'Resume' : 'Pause'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={resetArenaState}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#44403C] bg-[#292524] px-2.5 py-2 text-xs font-semibold text-[#D6D3D1] hover:text-white cursor-pointer"
                >
                  Reset Bot
                </button>

                <div className="inline-flex rounded-lg border border-[#44403C] bg-[#292524] p-0.5 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setSimSpeed(1)}
                    className={`px-2 py-1 rounded ${
                      simSpeed === 1 ? 'bg-[#F26419] text-white font-bold' : 'text-[#A8A29E]'
                    }`}
                  >
                    1x
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimSpeed(2)}
                    className={`px-2 py-1 rounded ${
                      simSpeed === 2 ? 'bg-[#F26419] text-white font-bold' : 'text-[#A8A29E]'
                    }`}
                  >
                    2x
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSubmitAndScore}
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#F26419] px-4 py-2 text-xs font-bold text-white hover:bg-[#d9530e] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {submitting ? 'Evaluating...' : 'Submit & Auto-Score'}
              </button>
            </div>
          </div>

          {/* Serial Console & Error Banner */}
          {bannerError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{bannerError}</span>
            </div>
          )}

          <div className="rounded-2xl bg-[#1C1917] border border-[#3B332D] p-3 text-xs font-mono text-[#D6D3D1]">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-[#A8A29E] mb-1.5">
              <span className="inline-flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#F26419]" />
                Serial Monitor & Evaluator Output
              </span>
              <button
                type="button"
                onClick={() => setConsoleLogs([])}
                className="text-[#A8A29E] hover:text-white"
              >
                Clear
              </button>
            </div>
            <div className="max-h-28 overflow-y-auto space-y-0.5">
              {consoleLogs.length === 0 ? (
                <div className="text-[#78716C] italic">No serial output yet.</div>
              ) : (
                consoleLogs.map((line, idx) => (
                  <div key={idx} className="whitespace-pre-wrap break-words leading-relaxed">
                    {line}
                  </div>
                ))
              )}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Live Track Arena + IR Bar + Score Breakdown */}
        <section className="lg:col-span-6 flex flex-col gap-3">
          {/* Arena Canvas Card */}
          <div className="relative rounded-2xl bg-white border border-[#E5DDD0] shadow-sm overflow-hidden flex flex-col">
            <CornerBrackets color="#059669" />

            {/* Telemetry Bar */}
            <div className="px-4 py-2.5 bg-[#FAF7F2] border-b border-[#E5DDD0] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-mono">
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    hud.status === 'finished'
                      ? 'bg-emerald-100 text-emerald-700'
                      : hud.status === 'lost' || hud.status === 'error'
                        ? 'bg-red-100 text-red-700'
                        : hud.status === 'running'
                          ? 'bg-[#F26419]/15 text-[#C2410C]'
                          : 'bg-[#E5DDD0]/70 text-[#57534E]'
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
                <span className="text-[#57534E]">
                  Progress: <strong className="text-[#1C1917]">{hud.progressPct.toFixed(1)}%</strong>
                </span>
                <span className="text-[#57534E]">
                  Time: <strong className="text-[#1C1917]">{hud.elapsedSec.toFixed(2)}s</strong>
                </span>
              </div>

              <div className="flex items-center gap-3 font-mono text-[11px] text-[#57534E]">
                <span>
                  Offset: <strong className="text-[#1C1917]">{hud.distCm.toFixed(1)} cm</strong>
                </span>
                <span>
                  L/R: <strong className="text-[#1C1917]">{hud.wL.toFixed(1)}</strong> /{' '}
                  <strong className="text-[#1C1917]">{hud.wR.toFixed(1)}</strong> rad/s
                </span>
              </div>
            </div>

            {/* Canvas */}
            <div className="relative h-[370px] sm:h-[420px] w-full bg-[#F2EFE9]">
              <canvas ref={arenaCanvasRef} className="block w-full h-full" />
            </div>
          </div>

          {/* 5-IR Sensor Array + Error Oscilloscope */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5 rounded-2xl bg-white border border-[#E5DDD0] p-3.5 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-mono uppercase tracking-wider text-[#78716C] font-semibold flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#F26419]" />
                  5-IR Array (S0–S4)
                </span>
                <span className="text-[10px] font-mono text-[#78716C]">+1 Left / -1 Right</span>
              </div>
              <div className="grid grid-cols-5 gap-2 text-center font-mono text-[10px]">
                {['S0', 'S1', 'S2', 'S3', 'S4'].map((lbl, idx) => {
                  const val = hud.sensors[idx] ?? 0;
                  return (
                    <div key={lbl}>
                      <div className="h-14 rounded-md bg-[#FAF7F2] border border-[#E5DDD0] flex items-end overflow-hidden p-0.5">
                        <div
                          className="w-full rounded-sm transition-all duration-75"
                          style={{
                            height: `${Math.round(val * 100)}%`,
                            backgroundColor: val > 0.35 ? '#059669' : '#F26419',
                          }}
                        />
                      </div>
                      <div className="mt-1 font-bold text-[#1C1917]">{lbl}</div>
                      <div className="text-[#78716C]">{val.toFixed(2)}</div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-7 rounded-2xl bg-[#1C1917] border border-[#3B332D] p-3.5 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-2 text-[10px] font-mono uppercase tracking-wider text-[#A8A29E]">
                <span className="flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-[#F26419]" />
                  Steer & Deviation Scope
                </span>
                <span className="flex items-center gap-3">
                  <span className="text-[#38bdf8]">━ Steer Δω</span>
                  <span className="text-[#fb923c]">━ Offset (cm)</span>
                </span>
              </div>
              <canvas
                ref={scopeCanvasRef}
                width={380}
                height={88}
                className="w-full flex-1 rounded-lg border border-[#2F2823]"
              />
            </div>
          </div>

          {/* Official Score Breakdown Card */}
          {(officialEval || submission?.evalBreakdown) && (
            <div className="relative rounded-2xl bg-white border border-emerald-200 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <h2 className="text-sm font-bold text-[#1C1917]">
                    {officialEval ? 'Latest Auto-Evaluation Breakdown' : 'Saved Submission Breakdown'}
                  </h2>
                </div>
                <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1 text-sm font-mono font-bold text-emerald-700">
                  <Sparkles className="w-3.5 h-3.5 inline mr-1" />
                  {officialEval
                    ? `${officialEval.totalScore} / 100`
                    : `${submission?.latestScore ?? submission?.score ?? 0} / 100`}
                </span>
              </div>

              {(() => {
                const b = officialEval?.breakdown ?? submission?.evalBreakdown;
                if (!b) return null;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-2.5">
                      <div className="text-[10px] font-mono text-[#78716C] uppercase">Completion</div>
                      <div className="text-sm font-bold font-mono text-[#1C1917] mt-0.5">
                        {b.completion} <span className="text-[11px] font-normal text-[#78716C]">/ 45</span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-2.5">
                      <div className="text-[10px] font-mono text-[#78716C] uppercase">Accuracy</div>
                      <div className="text-sm font-bold font-mono text-[#1C1917] mt-0.5">
                        {b.accuracy} <span className="text-[11px] font-normal text-[#78716C]">/ 25</span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-2.5">
                      <div className="text-[10px] font-mono text-[#78716C] uppercase">Speed</div>
                      <div className="text-sm font-bold font-mono text-[#1C1917] mt-0.5">
                        {b.speed} <span className="text-[11px] font-normal text-[#78716C]">/ 15</span>
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FAF7F2] border border-[#E5DDD0] p-2.5">
                      <div className="text-[10px] font-mono text-[#78716C] uppercase">Smoothness</div>
                      <div className="text-sm font-bold font-mono text-[#1C1917] mt-0.5">
                        {b.smoothness} <span className="text-[11px] font-normal text-[#78716C]">/ 15</span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <p className="mt-2.5 text-xs text-[#57534E]">
                {officialEval?.summaryMessage ?? submission?.feedback}
              </p>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
