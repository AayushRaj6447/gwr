import {
  callComputeWheels,
  compilePythonProgram,
  createPythonVmState,
} from './pythonMiniVm';

// ============================================================================
// 1. EXACT TRACK GEOMETRY EXTRACTED FROM UPLOADED ROBOLUTION MAP IMAGE
//    (Arena bounds ~ [-1.6, +1.6] m wide x [-1.48, +1.48] m tall)
// ============================================================================
export const TASK1_WAYPOINTS: ReadonlyArray<readonly [number, number]> = [
  [-1.4914, 1.0614],
  [-1.4778, 1.0614],
  [-1.2922, 0.8803],
  [-1.1202, 0.7627],
  [-0.9935, 0.7174],
  [-0.8577, 0.7174],
  [-0.7581, 0.7491],
  [-0.6314, 0.8124],
  [-0.3281, 1.0297],
  [-0.0339, 1.2107],
  [0.2919, 1.3556],
  [0.5137, 1.4054],
  [0.5726, 1.3918],
  [0.6178, 1.3465],
  [1.0704, 0.7762],
  [1.0704, 0.7536],
  [1.0523, 0.7355],
  [0.3825, 0.2331],
  [0.1516, 0.0837],
  [0.0113, 0.0158],
  [-0.1969, -0.043],
  [-0.3553, -0.0566],
  [-0.8803, -0.0339],
  [-1.0071, -0.0702],
  [-1.0885, -0.1471],
  [-1.1474, -0.3055],
  [-1.2696, -0.8939],
  [-0.7627, -1.3556],
  [-0.6676, -1.3963],
  [-0.559, -1.3963],
  [-0.4594, -1.3737],
  [-0.3191, -1.3103],
  [-0.0158, -1.1112],
  [0.5454, -0.645],
  [0.6857, -0.5635],
  [0.817, -0.5273],
  [0.9618, -0.5499],
  [1.084, -0.6178],
  [1.2107, -0.7355],
  [1.4416, -0.9935],
];

export const TASK1_START_TBAR: readonly [readonly [number, number], readonly [number, number]] = [
  [-1.419, 1.1293],
  [-1.5683, 1.0071],
];

export const TASK1_END_TBAR: readonly [readonly [number, number], readonly [number, number]] = [
  [1.5095, -0.9347],
  [1.3737, -1.0704],
];

// ============================================================================
// 2. CALIBRATED ROBOT & IR SENSOR CONSTANTS (50 Hz / 10 Substeps)
// ============================================================================
export const LF_LINE_HALF_WIDTH = 0.023; // 4.6 cm black tape width
export const LF_SENSOR_FALLOFF = 0.032; // Smooth Gaussian/linear IR sensitivity envelope
export const LF_SENSOR_X_OFFSET = 0.145;
export const LF_SENSOR_Y_OFFSETS = [0.052, 0.026, 0.0, -0.026, -0.052] as const;

export const LF_FRAME_DT = 0.02; // 50 Hz control loop
export const LF_SUBSTEPS = 10;
export const LF_SUB_DT = LF_FRAME_DT / LF_SUBSTEPS; // 0.002 s
export const LF_WHEEL_RADIUS = 0.035;
export const LF_HALF_TRACK = 0.070;
export const LF_MAX_WHEEL_RAD_S = 60.0;
export const LF_TAU_MOTOR = 0.025;
export const LF_TAU_LIN = 0.030;
export const LF_TAU_YAW = 0.045;
export const LF_MAX_EVAL_TIME_S = 50.0;

const CUM_DIST: number[] = (() => {
  const arr = [0];
  for (let i = 1; i < TASK1_WAYPOINTS.length; i++) {
    const [ax, ay] = TASK1_WAYPOINTS[i - 1];
    const [bx, by] = TASK1_WAYPOINTS[i];
    arr.push(arr[i - 1] + Math.hypot(bx - ax, by - ay));
  }
  return arr;
})();

export const TASK1_TOTAL_LENGTH_M = CUM_DIST[CUM_DIST.length - 1];

// Spawn ~4 cm past start T-bar facing down-right along the initial line tangent
export const TASK1_START_POSE = (() => {
  const [ax, ay] = TASK1_WAYPOINTS[1];
  const [bx, by] = TASK1_WAYPOINTS[2];
  const theta = Math.atan2(by - ay, bx - ax);
  return {
    x: ax + 0.04 * Math.cos(theta),
    y: ay + 0.04 * Math.sin(theta),
    theta,
  };
})();

export const TASK1_BOILERPLATE_PYTHON = `# =====================================================================
# ROBOLUTION // TASK 01: AUTONOMOUS LINE FOLLOWER BOT (PID)
# Write ONLY your PID control logic inside compute_wheels().
# =====================================================================

def compute_wheels(sensors, dt, state):
    """
    Called every 20 ms (50 Hz) by the robot's microcontroller bridge.

    Inputs:
      sensors : list of 5 IR reflectance values [S0, S1, S2, S3, S4]
                S0 = far-left, S2 = center, S4 = far-right
                0.0 = white arena floor, 1.0 = centered on black line
      dt      : float timestep in seconds (0.02 s)
      state   : dict kept alive across frames for integral / prev_error

    Returns:
      (left_speed, right_speed) in rad/s  [range: -60.0 to +60.0]
    """
    # Step 1: Compute weighted line position error from the 5 IR sensors.
    # Weights: left sensors (+), center (0), right sensors (-).
    weights = [1.0, 0.5, 0.0, -0.5, -1.0]
    weighted_sum = 0.0
    total_active = 0.0

    for i in range(5):
        weighted_sum += sensors[i] * weights[i]
        total_active += sensors[i]

    if total_active > 0.05:
        error = weighted_sum / total_active
        state["last_error"] = error
    else:
        # Line recovery if all 5 sensors temporarily leave the tape
        last_err = state.get("last_error", 0.0)
        error = 1.15 if last_err >= 0.0 else -1.15

    # TODO Step 2: Tune your PID gains & forward base speed (rad/s)
    kp = 0.0
    ki = 0.0
    kd = 0.0
    base_speed = 12.0

    # TODO Step 3: Read previous state and implement PID logic below
    prev_error = state.get("prev_error", 0.0)
    integral = state.get("integral", 0.0)

    # --- Write your PID math here ---
    p_term = 0.0
    i_term = 0.0
    d_term = 0.0
    turn = p_term + i_term + d_term

    state["prev_error"] = error
    state["integral"] = integral

    # Differential drive mixing: +turn steers counter-clockwise (left)
    left_speed = base_speed - turn
    right_speed = base_speed + turn
    return (left_speed, right_speed)
`;

export function closestTrackPoint(px: number, py: number): {
  dist: number;
  arcDist: number;
  segIdx: number;
} {
  let minDist = Infinity;
  let bestArc = 0;
  let bestSeg = 0;

  for (let i = 0; i < TASK1_WAYPOINTS.length - 1; i++) {
    const [ax, ay] = TASK1_WAYPOINTS[i];
    const [bx, by] = TASK1_WAYPOINTS[i + 1];
    const abx = bx - ax;
    const aby = by - ay;
    const abLenSq = abx * abx + aby * aby;
    const t = abLenSq > 1e-12 ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / abLenSq)) : 0;
    const cx = ax + t * abx;
    const cy = ay + t * aby;
    const d = Math.hypot(px - cx, py - cy);
    if (d < minDist) {
      minDist = d;
      bestSeg = i;
      const segLen = Math.sqrt(abLenSq);
      bestArc = CUM_DIST[i] + t * segLen;
    }
  }
  return { dist: minDist, arcDist: bestArc, segIdx: bestSeg };
}

export function readTrackIrAnalog(x: number, y: number): number {
  const { dist } = closestTrackPoint(x, y);
  const val = 1.0 - dist / LF_SENSOR_FALLOFF;
  return val < 0 ? 0 : val > 1 ? 1 : val;
}

export interface RobotStepSnapshot {
  x: number;
  y: number;
  theta: number;
  v: number;
  omega: number;
  wL: number;
  wR: number;
  readings: number[];
  cmdL: number;
  cmdR: number;
  distFromLine: number;
  arcProgress: number;
}

export function stepLineFollowerPhysics(
  state: {
    x: number;
    y: number;
    theta: number;
    v: number;
    omega: number;
    wL: number;
    wR: number;
    maxArcProgress: number;
  },
  rawCmdL: number,
  rawCmdR: number
): RobotStepSnapshot {
  const cmdL = Math.max(-LF_MAX_WHEEL_RAD_S, Math.min(LF_MAX_WHEEL_RAD_S, rawCmdL));
  const cmdR = Math.max(-LF_MAX_WHEEL_RAD_S, Math.min(LF_MAX_WHEEL_RAD_S, rawCmdR));

  for (let k = 0; k < LF_SUBSTEPS; k++) {
    state.wL += ((cmdL - state.wL) / LF_TAU_MOTOR) * LF_SUB_DT;
    state.wR += ((cmdR - state.wR) / LF_TAU_MOTOR) * LF_SUB_DT;

    const vTarget = 0.5 * LF_WHEEL_RADIUS * (state.wL + state.wR);
    const omegaTarget = (LF_WHEEL_RADIUS * (state.wR - state.wL)) / (2.0 * LF_HALF_TRACK);

    state.v += ((vTarget - state.v) / LF_TAU_LIN) * LF_SUB_DT;
    state.omega += ((omegaTarget - state.omega) / LF_TAU_YAW) * LF_SUB_DT;

    state.theta += state.omega * LF_SUB_DT;
    state.x += state.v * Math.cos(state.theta) * LF_SUB_DT;
    state.y += state.v * Math.sin(state.theta) * LF_SUB_DT;
  }

  const cosT = Math.cos(state.theta);
  const sinT = Math.sin(state.theta);
  const readings: number[] = [];
  for (let i = 0; i < 5; i++) {
    const wx = state.x + LF_SENSOR_X_OFFSET * cosT - LF_SENSOR_Y_OFFSETS[i] * sinT;
    const wy = state.y + LF_SENSOR_X_OFFSET * sinT + LF_SENSOR_Y_OFFSETS[i] * cosT;
    readings.push(readTrackIrAnalog(wx, wy));
  }

  const closest = closestTrackPoint(state.x, state.y);
  // Prevent forward jump cheating if robot wanders far away (> 0.25m) from track
  if (closest.dist <= 0.25 && closest.arcDist <= state.maxArcProgress + 0.45) {
    state.maxArcProgress = Math.max(state.maxArcProgress, closest.arcDist);
  }

  return {
    x: state.x,
    y: state.y,
    theta: state.theta,
    v: state.v,
    omega: state.omega,
    wL: state.wL,
    wR: state.wR,
    readings,
    cmdL,
    cmdR,
    distFromLine: closest.dist,
    arcProgress: state.maxArcProgress,
  };
}

export interface EvaluationBreakdown {
  completion: number; // max 45
  accuracy: number;   // max 25
  speed: number;      // max 15
  smoothness: number; // max 15
}

export interface LineFollowerEvalResult {
  ok: boolean;
  compileError: string | null;
  runtimeError: string | null;
  finished: boolean;
  lostLine: boolean;
  elapsedSec: number;
  progressPct: number;
  maeCm: number;
  maxDeviationCm: number;
  totalScore: number;
  breakdown: EvaluationBreakdown;
  logs: string[];
  summaryMessage: string;
}

/**
 * Deterministic end-to-end evaluator used by BOTH browser "Submit & Grade" preview
 * and authoritative server-side verification in /api/playground/evaluate.
 */
export function evaluatePythonLineFollower(source: string): LineFollowerEvalResult {
  const { program, error: compileError } = compilePythonProgram(source);
  if (!program || compileError) {
    return {
      ok: false,
      compileError: compileError ?? 'SyntaxError',
      runtimeError: null,
      finished: false,
      lostLine: false,
      elapsedSec: 0,
      progressPct: 0,
      maeCm: 0,
      maxDeviationCm: 0,
      totalScore: 0,
      breakdown: { completion: 0, accuracy: 0, speed: 0, smoothness: 0 },
      logs: [],
      summaryMessage: compileError ?? 'Python syntax error.',
    };
  }

  const { ctx, error: initError } = createPythonVmState(program);
  if (!ctx || initError) {
    return {
      ok: false,
      compileError: null,
      runtimeError: initError ?? 'Initialization failed.',
      finished: false,
      lostLine: false,
      elapsedSec: 0,
      progressPct: 0,
      maeCm: 0,
      maxDeviationCm: 0,
      totalScore: 0,
      breakdown: { completion: 0, accuracy: 0, speed: 0, smoothness: 0 },
      logs: ctx?.logs ?? [],
      summaryMessage: initError ?? 'Python initialization error.',
    };
  }

  const sim = {
    x: TASK1_START_POSE.x,
    y: TASK1_START_POSE.y,
    theta: TASK1_START_POSE.theta,
    v: 0,
    omega: 0,
    wL: 0,
    wR: 0,
    maxArcProgress: 0,
  };

  // Initial sensor readings
  const cos0 = Math.cos(sim.theta);
  const sin0 = Math.sin(sim.theta);
  let sensors = LF_SENSOR_Y_OFFSETS.map((ly) =>
    readTrackIrAnalog(sim.x + LF_SENSOR_X_OFFSET * cos0 - ly * sin0, sim.y + LF_SENSOR_X_OFFSET * sin0 + ly * cos0)
  );

  const maxFrames = Math.round(LF_MAX_EVAL_TIME_S / LF_FRAME_DT);
  let distSum = 0;
  let maxDist = 0;
  let jerkSum = 0;
  let prevDiff = 0;
  let frames = 0;
  let offLineFrames = 0;
  let finished = false;
  let lostLine = false;
  let runtimeError: string | null = null;

  const [endX, endY] = TASK1_WAYPOINTS[TASK1_WAYPOINTS.length - 1];

  for (let f = 0; f < maxFrames; f++) {
    const out = callComputeWheels(ctx, [...sensors], LF_FRAME_DT);
    if (out.error) {
      runtimeError = out.error;
      break;
    }

    const snap = stepLineFollowerPhysics(sim, out.left, out.right);
    sensors = snap.readings;
    frames += 1;
    distSum += snap.distFromLine;
    if (snap.distFromLine > maxDist) maxDist = snap.distFromLine;

    const diff = snap.cmdR - snap.cmdL;
    if (f > 0) jerkSum += Math.abs(diff - prevDiff);
    prevDiff = diff;

    // Check off-line departure (outside arena or > 22 cm from tape for > 1.2s)
    if (snap.distFromLine > 0.22 || Math.abs(snap.x) > 2.2 || Math.abs(snap.y) > 2.1) {
      offLineFrames += 1;
      if (offLineFrames >= 60) {
        lostLine = true;
        break;
      }
    } else {
      offLineFrames = 0;
    }

    // Check Finish T-bar gate reached cleanly after traversing > 92% of the map
    const distToEnd = Math.hypot(snap.x - endX, snap.y - endY);
    if (
      sim.maxArcProgress >= TASK1_TOTAL_LENGTH_M * 0.92 &&
      (sim.maxArcProgress >= TASK1_TOTAL_LENGTH_M - 0.14 || distToEnd <= 0.15)
    ) {
      finished = true;
      sim.maxArcProgress = TASK1_TOTAL_LENGTH_M;
      break;
    }
  }

  const elapsedSec = frames * LF_FRAME_DT;
  const progressRatio = Math.max(0, Math.min(1, sim.maxArcProgress / TASK1_TOTAL_LENGTH_M));
  const progressPct = Math.round(progressRatio * 1000) / 10;
  const maeMeters = frames > 0 ? distSum / frames : 0.25;
  const maeCm = Math.round(maeMeters * 1000) / 10;
  const maxDeviationCm = Math.round(maxDist * 1000) / 10;
  const avgJerk = frames > 1 ? jerkSum / (frames - 1) : 0;

  // 100-Point Scoring Rubric
  const completionScore = finished ? 45 : Math.round(progressRatio * 38 * 10) / 10;

  // Tracking accuracy: <= 0.8 cm MAE gets full 25, decays smoothly up to 6 cm MAE
  const accNorm = Math.max(0, Math.min(1, 1 - Math.max(0, maeMeters - 0.008) / 0.055));
  const accuracyScore =
    frames < 15
      ? 0
      : Math.round(accNorm * 25 * (finished ? 1 : Math.min(0.85, progressRatio)) * 10) / 10;

  // Speed: full 15 pts when finishing <= 15s, scales down cleanly to 5 pts at 50s
  let speedScore = 0;
  if (finished) {
    const speedNorm = Math.max(0.35, Math.min(1, (LF_MAX_EVAL_TIME_S - elapsedSec) / (LF_MAX_EVAL_TIME_S - 15.0)));
    speedScore = Math.round(speedNorm * 15 * 10) / 10;
  }

  // Smoothness: rewards clean D-term damping with low wheel jitter (< 3.5 rad/s per step)
  const smoothNorm = Math.max(0, Math.min(1, 1 - Math.max(0, avgJerk - 1.2) / 14.0));
  const smoothnessScore =
    frames < 15
      ? 0
      : Math.round(smoothNorm * 15 * (finished ? 1 : Math.min(0.8, progressRatio)) * 10) / 10;

  const totalScore = Math.min(
    100,
    Math.round((completionScore + accuracyScore + speedScore + smoothnessScore) * 10) / 10
  );

  let summaryMessage = '';
  if (runtimeError) {
    summaryMessage = `Runtime error at ${elapsedSec.toFixed(1)}s: ${runtimeError}`;
  } else if (finished) {
    summaryMessage = `Track completed in ${elapsedSec.toFixed(2)}s · Progress 100% · MAE ${maeCm.toFixed(2)} cm · Score ${totalScore}/100`;
  } else if (lostLine) {
    summaryMessage = `Robot lost the line at ${progressPct}% (${elapsedSec.toFixed(1)}s) · MAE ${maeCm.toFixed(2)} cm · Score ${totalScore}/100`;
  } else {
    summaryMessage = `Time limit reached (${LF_MAX_EVAL_TIME_S}s) at ${progressPct}% progress · Increase base_speed or tighten PID turns!`;
  }

  return {
    ok: !runtimeError,
    compileError: null,
    runtimeError,
    finished,
    lostLine,
    elapsedSec,
    progressPct,
    maeCm,
    maxDeviationCm,
    totalScore,
    breakdown: {
      completion: completionScore,
      accuracy: accuracyScore,
      speed: speedScore,
      smoothness: smoothnessScore,
    },
    logs: ctx.logs,
    summaryMessage,
  };
}
