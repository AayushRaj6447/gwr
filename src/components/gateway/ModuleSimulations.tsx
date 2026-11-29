'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { CornerBrackets } from './CornerBrackets';
import type { OtherModuleKey } from './ModuleNotesView';

// ============================================================================
// 1. KINEMATICS SIMULATION (2-Link Planar Arm FK + Reach Envelope + Presets)
// ============================================================================
function KinematicsSimulation() {
  const [theta1Deg, setTheta1Deg] = useState(40);
  const [theta2Deg, setTheta2Deg] = useState(-50);
  const [link1Mm, setLink1Mm] = useState(110);
  const [link2Mm, setLink2Mm] = useState(85);
  const [showWorkspace, setShowWorkspace] = useState(true);

  const t1 = (theta1Deg * Math.PI) / 180;
  const t2 = (theta2Deg * Math.PI) / 180;
  const x1 = link1Mm * Math.cos(t1);
  const y1 = link1Mm * Math.sin(t1);
  const x2 = x1 + link2Mm * Math.cos(t1 + t2);
  const y2 = y1 + link2Mm * Math.sin(t1 + t2);
  const reachDist = Math.hypot(x2, y2);
  const isSingular = Math.abs(Math.sin(t2)) < 0.08;

  // Map mm to SVG coordinates
  const ox = 220;
  const oy = 235;
  const scale = 0.92;

  const presets = [
    { label: 'Home Pose', t1: 45, t2: -45 },
    { label: 'Reach Right', t1: 22, t2: -18 },
    { label: 'Vertical', t1: 90, t2: 0 },
    { label: 'Folded Back', t1: 115, t2: -130 },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Telemetry + Interactive Planar Arm Canvas */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          <div className="relative bg-white border border-[#E7E1D6] rounded-xl grid grid-cols-4 divide-x divide-[#EFEAE1] px-2 py-2 shadow-sm">
            <CornerBrackets color="#0D9488" />
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">End-Effector X</span>
              <span className="eyantra-mono text-sm font-bold text-[#1C1917] tabular-nums">
                {x2.toFixed(1)} <span className="text-[10px] font-normal text-[#78716C]">mm</span>
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">End-Effector Y</span>
              <span className="eyantra-mono text-sm font-bold text-[#0D9488] tabular-nums">
                {y2.toFixed(1)} <span className="text-[10px] font-normal text-[#78716C]">mm</span>
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">Radial Reach</span>
              <span className="eyantra-mono text-sm font-bold text-[#F26419] tabular-nums">
                {reachDist.toFixed(1)} <span className="text-[10px] font-normal text-[#78716C]">mm</span>
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">Jacobian State</span>
              <span
                className={`eyantra-mono text-xs font-bold mt-0.5 ${
                  isSingular ? 'text-[#E53935]' : 'text-[#0D9488]'
                }`}
              >
                {isSingular ? 'NEAR SINGULAR' : 'WELL-COND'}
              </span>
            </div>
          </div>

          <div className="relative bg-white border border-[#E7E1D6] rounded-xl p-4 shadow-sm flex items-center justify-center min-h-[330px]">
            <CornerBrackets color="#F26419" />
            <svg
              viewBox="0 0 440 290"
              className="w-full max-w-[540px] h-[300px]"
              role="img"
              aria-label="Interactive 2-Link Planar Manipulator Simulation"
            >
              {/* Subtle blueprint lines */}
              <line x1="20" y1={oy} x2="420" y2={oy} stroke="rgba(28,25,23,0.16)" strokeWidth="1" />
              <line x1={ox} y1="15" x2={ox} y2="270" stroke="rgba(28,25,23,0.16)" strokeWidth="1" />

              {/* Outer & Inner Reach Envelope */}
              {showWorkspace && (
                <>
                  <circle
                    cx={ox}
                    cy={oy}
                    r={(link1Mm + link2Mm) * scale}
                    fill="rgba(13,148,136,0.04)"
                    stroke="rgba(13,148,136,0.35)"
                    strokeDasharray="5 5"
                  />
                  <circle
                    cx={ox}
                    cy={oy}
                    r={Math.abs(link1Mm - link2Mm) * scale}
                    fill="none"
                    stroke="rgba(242,100,25,0.3)"
                    strokeDasharray="3 4"
                  />
                </>
              )}

              {/* Base Pedestal */}
              <rect x={ox - 26} y={oy} width="52" height="12" rx="3" fill="#221D19" />
              <rect x={ox - 12} y={oy} width="24" height="3" fill="#F26419" />

              {/* Link 1 */}
              <line
                x1={ox}
                y1={oy}
                x2={ox + x1 * scale}
                y2={oy - y1 * scale}
                stroke="#F26419"
                strokeWidth="9"
                strokeLinecap="round"
              />
              {/* Link 2 */}
              <line
                x1={ox + x1 * scale}
                y1={oy - y1 * scale}
                x2={ox + x2 * scale}
                y2={oy - y2 * scale}
                stroke="#0D9488"
                strokeWidth="7.5"
                strokeLinecap="round"
              />

              {/* Joint Pins */}
              <circle cx={ox} cy={oy} r="7" fill="#FAF7F2" stroke="#221D19" strokeWidth="2.5" />
              <circle
                cx={ox + x1 * scale}
                cy={oy - y1 * scale}
                r="6"
                fill="#FAF7F2"
                stroke="#F26419"
                strokeWidth="2.5"
              />
              <circle
                cx={ox + x2 * scale}
                cy={oy - y2 * scale}
                r="6"
                fill="#E53935"
                stroke="#FFFFFF"
                strokeWidth="2"
              />
              <text
                x={ox + x2 * scale + 10}
                y={oy - y2 * scale - 8}
                fontSize="10"
                fontFamily="monospace"
                fill="#1C1917"
                fontWeight="700"
              >
                ({x2.toFixed(0)}, {y2.toFixed(0)})
              </text>
            </svg>
          </div>
        </div>

        {/* Right: Joint & Geometry Controls */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          <div className="relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#0D9488] rounded-xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
              <span className="eyantra-mono text-xs font-bold uppercase tracking-wider">
                Joint Space Controls
              </span>
              <button
                type="button"
                onClick={() => {
                  setTheta1Deg(40);
                  setTheta2Deg(-50);
                  setLink1Mm(110);
                  setLink2Mm(85);
                }}
                className="inline-flex items-center gap-1 text-[11px] eyantra-mono font-bold text-[#F26419] hover:underline cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" /> Reset
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-kin-t1" className="font-semibold">Base Angle (θ₁)</label>
                <span className="eyantra-mono font-bold text-[#F26419]">{theta1Deg}°</span>
              </div>
              <input
                id="sim-kin-t1"
                type="range"
                min="0"
                max="180"
                value={theta1Deg}
                onChange={(e) => setTheta1Deg(Number(e.target.value))}
                className="eyantra-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-kin-t2" className="font-semibold">Elbow Angle (θ₂)</label>
                <span className="eyantra-mono font-bold text-[#0D9488]">{theta2Deg}°</span>
              </div>
              <input
                id="sim-kin-t2"
                type="range"
                min="-150"
                max="150"
                value={theta2Deg}
                onChange={(e) => setTheta2Deg(Number(e.target.value))}
                className="eyantra-slider eyantra-slider-teal w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-kin-l1" className="font-semibold">Link 1 Length (L₁)</label>
                <span className="eyantra-mono font-bold text-[#1C1917]">{link1Mm} mm</span>
              </div>
              <input
                id="sim-kin-l1"
                type="range"
                min="60"
                max="140"
                value={link1Mm}
                onChange={(e) => setLink1Mm(Number(e.target.value))}
                className="eyantra-slider w-full"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-kin-l2" className="font-semibold">Link 2 Length (L₂)</label>
                <span className="eyantra-mono font-bold text-[#1C1917]">{link2Mm} mm</span>
              </div>
              <input
                id="sim-kin-l2"
                type="range"
                min="50"
                max="130"
                value={link2Mm}
                onChange={(e) => setLink2Mm(Number(e.target.value))}
                className="eyantra-slider eyantra-slider-teal w-full"
              />
            </div>

            <div className="pt-2 border-t border-[#EFEAE1] flex items-center justify-between">
              <span className="text-xs font-semibold">Show Reach Envelope</span>
              <button
                type="button"
                role="switch"
                aria-label="Show Reach Envelope"
                aria-checked={showWorkspace}
                onClick={() => setShowWorkspace((v) => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  showWorkspace ? 'bg-[#0D9488]' : 'bg-[#D6CFC4]'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                    showWorkspace ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8] space-y-2">
            <span className="eyantra-mono text-[10px] font-bold uppercase tracking-wider text-[#F26419]">
              QUICK POSE PRESETS
            </span>
            <div className="grid grid-cols-2 gap-2">
              {presets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setTheta1Deg(p.t1);
                    setTheta2Deg(p.t2);
                  }}
                  className="py-1.5 px-2.5 rounded-lg bg-[#2E2722] hover:bg-[#F26419] border border-[#4A4038] text-xs font-semibold transition cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. PROCESSOR & POWER ARCHITECTURE SIMULATION (Bus Load & LiPo Estimator)
// ============================================================================
function ProcessorPowerSimulation() {
  const [motors, setMotors] = useState(4);
  const [motorAmps, setMotorAmps] = useState(1.8);
  const [computeWatts, setComputeWatts] = useState(12);
  const [batteryMah, setBatteryMah] = useState(5000);
  const [buckEffPct, setBuckEffPct] = useState(92);

  const busVoltage = 11.1; // 3S LiPo nominal
  const motorWatts = motors * motorAmps * busVoltage;
  const logicInputWatts = computeWatts / (buckEffPct / 100);
  const regulatorLossWatts = logicInputWatts - computeWatts;
  const totalWatts = motorWatts + logicInputWatts;
  const totalAmps = totalWatts / busVoltage;
  const runtimeMin = ((batteryMah / 1000) / Math.max(totalAmps, 0.1)) * 60 * 0.8;

  const motorPct = (motorWatts / Math.max(totalWatts, 0.1)) * 100;
  const computePct = (computeWatts / Math.max(totalWatts, 0.1)) * 100;
  const lossPct = 100 - motorPct - computePct;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 flex flex-col gap-3">
          {/* Telemetry Strip */}
          <div className="relative bg-white border border-[#E7E1D6] rounded-xl grid grid-cols-4 divide-x divide-[#EFEAE1] px-2 py-2 shadow-sm">
            <CornerBrackets color="#E53935" />
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">Total Power</span>
              <span className="eyantra-mono text-sm font-bold text-[#1C1917] tabular-nums">
                {totalWatts.toFixed(1)} W
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">3S Bus Current</span>
              <span className="eyantra-mono text-sm font-bold text-[#F26419] tabular-nums">
                {totalAmps.toFixed(1)} A
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">Buck Loss</span>
              <span className="eyantra-mono text-sm font-bold text-[#E53935] tabular-nums">
                {regulatorLossWatts.toFixed(2)} W
              </span>
            </div>
            <div className="px-2.5 flex flex-col">
              <span className="eyantra-mono text-[9px] uppercase text-[#78716C]">80% Runtime</span>
              <span className="eyantra-mono text-sm font-bold text-[#0D9488] tabular-nums">
                {runtimeMin.toFixed(0)} min
              </span>
            </div>
          </div>

          {/* Visual Power Distribution Bus Diagram */}
          <div className="relative bg-[#221D19] border border-[#3A322B] rounded-xl p-5 text-[#F5F0E8] space-y-5 shadow-lg">
            <CornerBrackets color="#F26419" />
            <div className="flex items-center justify-between border-b border-[#3A322B] pb-2">
              <span className="eyantra-mono text-xs font-bold uppercase tracking-wider text-[#F26419]">
                LIVE POWER RAIL DISTRIBUTION
              </span>
              <span className="eyantra-mono text-xs text-[#14B8A6]">
                11.1V NOMINAL · {batteryMah} mAh
              </span>
            </div>

            {/* Stacked Rail Load Bar */}
            <div className="space-y-2">
              <div className="h-7 w-full rounded-lg overflow-hidden flex border border-[#4A4038]">
                <div
                  style={{ width: `${motorPct}%` }}
                  className="bg-[#F26419] flex items-center justify-center eyantra-mono text-[10px] font-bold text-white transition-all"
                >
                  {motorPct > 15 ? `${motorPct.toFixed(0)}% MOTORS` : ''}
                </div>
                <div
                  style={{ width: `${computePct}%` }}
                  className="bg-[#14B8A6] flex items-center justify-center eyantra-mono text-[10px] font-bold text-[#181411] transition-all"
                >
                  {computePct > 14 ? `${computePct.toFixed(0)}% SBC` : ''}
                </div>
                <div
                  style={{ width: `${lossPct}%` }}
                  className="bg-[#E53935] transition-all"
                />
              </div>

              <div className="flex flex-wrap gap-4 text-[11px] eyantra-mono text-[#D6CFC4]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#F26419]" />
                  Actuators ({motorWatts.toFixed(1)} W)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#14B8A6]" />
                  Compute + Sensors ({computeWatts.toFixed(1)} W)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E53935]" />
                  Regulator Heat ({regulatorLossWatts.toFixed(2)} W)
                </span>
              </div>
            </div>

            {/* Bus Architecture Flow Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="rounded-lg bg-[#181411] border border-[#322B25] p-3">
                <div className="eyantra-mono text-[10px] text-[#F26419] font-bold">STAGE 1 · BATTERY</div>
                <div className="text-xs font-bold mt-1">3S LiPo + XT60 Fuse</div>
                <div className="eyantra-mono text-[11px] text-[#A89F96] mt-1">
                  Peak C-Draw: {(totalAmps / (batteryMah / 1000)).toFixed(1)}C
                </div>
              </div>
              <div className="rounded-lg bg-[#181411] border border-[#322B25] p-3">
                <div className="eyantra-mono text-[10px] text-[#14B8A6] font-bold">STAGE 2 · BUCK 5V</div>
                <div className="text-xs font-bold mt-1">SBC + MCU + LiDAR</div>
                <div className="eyantra-mono text-[11px] text-[#A89F96] mt-1">
                  Efficiency: {buckEffPct}%
                </div>
              </div>
              <div className="rounded-lg bg-[#181411] border border-[#322B25] p-3">
                <div className="eyantra-mono text-[10px] text-[#E53935] font-bold">STAGE 3 · H-BRIDGE</div>
                <div className="text-xs font-bold mt-1">{motors}× Motor Channels</div>
                <div className="eyantra-mono text-[11px] text-[#A89F96] mt-1">
                  PWM Bus: {(motors * motorAmps).toFixed(1)} A
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Sliders */}
        <div className="lg:col-span-5 relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#E53935] rounded-xl p-4 shadow-sm space-y-3.5">
          <span className="eyantra-mono text-xs font-bold uppercase tracking-wider block border-b border-[#EFEAE1] pb-2">
            System Load Parameters
          </span>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="psim-motors" className="font-semibold">Drive &amp; Arm Motors</label>
              <span className="eyantra-mono font-bold text-[#F26419]">{motors}</span>
            </div>
            <input
              id="psim-motors"
              type="range"
              min="1"
              max="8"
              value={motors}
              onChange={(e) => setMotors(Number(e.target.value))}
              className="eyantra-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="psim-amps" className="font-semibold">Avg Current per Motor</label>
              <span className="eyantra-mono font-bold text-[#F26419]">{motorAmps.toFixed(1)} A</span>
            </div>
            <input
              id="psim-amps"
              type="range"
              min="0.5"
              max="5"
              step="0.1"
              value={motorAmps}
              onChange={(e) => setMotorAmps(Number(e.target.value))}
              className="eyantra-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="psim-comp" className="font-semibold">SBC + Vision Compute</label>
              <span className="eyantra-mono font-bold text-[#0D9488]">{computeWatts} W</span>
            </div>
            <input
              id="psim-comp"
              type="range"
              min="2"
              max="35"
              value={computeWatts}
              onChange={(e) => setComputeWatts(Number(e.target.value))}
              className="eyantra-slider eyantra-slider-teal w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="psim-mah" className="font-semibold">Battery Capacity</label>
              <span className="eyantra-mono font-bold text-[#1C1917]">{batteryMah} mAh</span>
            </div>
            <input
              id="psim-mah"
              type="range"
              min="1500"
              max="10000"
              step="250"
              value={batteryMah}
              onChange={(e) => setBatteryMah(Number(e.target.value))}
              className="eyantra-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="psim-eff" className="font-semibold">Buck Converter Efficiency</label>
              <span className="eyantra-mono font-bold text-[#0D9488]">{buckEffPct}%</span>
            </div>
            <input
              id="psim-eff"
              type="range"
              min="55"
              max="97"
              value={buckEffPct}
              onChange={(e) => setBuckEffPct(Number(e.target.value))}
              className="eyantra-slider eyantra-slider-teal w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. IMAGE PROCESSING SIMULATION (Live Synthetic Scene -> Binary HSV Mask)
// ============================================================================
function ImageProcessingSimulation() {
  const [hueMin, setHueMin] = useState(5);
  const [hueMax, setHueMax] = useState(25);
  const [satMin, setSatMin] = useState(90);
  const [blurKernel, setBlurKernel] = useState(5);

  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const src = srcCanvasRef.current;
    const mask = maskCanvasRef.current;
    if (!src || !mask) return;
    const sCtx = src.getContext('2d');
    const mCtx = mask.getContext('2d');
    if (!sCtx || !mCtx) return;

    const w = src.width;
    const h = src.height;

    // Draw synthetic robotics arena frame with colored targets
    sCtx.fillStyle = '#2A241F';
    sCtx.fillRect(0, 0, w, h);

    // Subtle floor grid
    sCtx.strokeStyle = 'rgba(250,247,242,0.08)';
    sCtx.lineWidth = 1;
    for (let x = 0; x < w; x += 24) {
      sCtx.beginPath();
      sCtx.moveTo(x, 0);
      sCtx.lineTo(x, h);
      sCtx.stroke();
    }
    for (let y = 0; y < h; y += 24) {
      sCtx.beginPath();
      sCtx.moveTo(0, y);
      sCtx.lineTo(w, y);
      sCtx.stroke();
    }

    // Target 1: Orange Ball (Hue ~ 11 in OpenCV 0-180)
    sCtx.fillStyle = '#F26419';
    sCtx.beginPath();
    sCtx.arc(88, 92, 26, 0, Math.PI * 2);
    sCtx.fill();

    // Target 2: Teal Beacon (Hue ~ 87 in OpenCV)
    sCtx.fillStyle = '#14B8A6';
    sCtx.fillRect(185, 55, 50, 50);

    // Target 3: Blue Marker (Hue ~ 110 in OpenCV)
    sCtx.fillStyle = '#3B82F6';
    sCtx.beginPath();
    sCtx.arc(265, 130, 20, 0, Math.PI * 2);
    sCtx.fill();

    // Target 4: Yellow Tape Line (Hue ~ 24 in OpenCV)
    sCtx.fillStyle = '#EAB308';
    sCtx.fillRect(45, 148, 120, 14);

    // Compute live HSV binary mask pixel-by-pixel
    const imgData = sCtx.getImageData(0, 0, w, h);
    const outData = mCtx.createImageData(w, h);
    const d = imgData.data;
    const o = outData.data;

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i] / 255;
      const g = d[i + 1] / 255;
      const b = d[i + 2] / 255;
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const delta = max - min;

      let hDeg = 0;
      if (delta > 0) {
        if (max === r) hDeg = 60 * (((g - b) / delta) % 6);
        else if (max === g) hDeg = 60 * ((b - r) / delta + 2);
        else hDeg = 60 * ((r - g) / delta + 4);
      }
      if (hDeg < 0) hDeg += 360;
      const cvHue = hDeg / 2;
      const cvSat = max === 0 ? 0 : (delta / max) * 255;
      const cvVal = max * 255;

      const pass = cvHue >= hueMin && cvHue <= hueMax && cvSat >= satMin && cvVal >= 60;
      const px = pass ? 255 : 0;
      o[i] = px;
      o[i + 1] = px;
      o[i + 2] = px;
      o[i + 3] = 255;
    }

    mCtx.putImageData(outData, 0, 0);
  }, [hueMin, hueMax, satMin]);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Live Camera Frame + Binary Mask Output */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative bg-[#221D19] border border-[#3A322B] rounded-xl p-3 text-[#F5F0E8]">
              <div className="eyantra-mono text-[10px] font-bold text-[#F26419] mb-2">
                01 // RAW BGR CAMERA FRAME
              </div>
              <canvas
                ref={srcCanvasRef}
                width={320}
                height={190}
                className="w-full h-auto rounded-lg border border-[#3A322B] block"
              />
            </div>

            <div className="relative bg-[#221D19] border border-[#3A322B] rounded-xl p-3 text-[#F5F0E8]">
              <div className="eyantra-mono text-[10px] font-bold text-[#14B8A6] mb-2">
                02 // LIVE HSV BINARY MASK
              </div>
              <canvas
                ref={maskCanvasRef}
                width={320}
                height={190}
                className="w-full h-auto rounded-lg border border-[#3A322B] block"
              />
            </div>
          </div>

          <div className="bg-[#221D19] border border-[#3A322B] rounded-xl p-4 text-[#F5F0E8]">
            <div className="eyantra-mono text-[10px] font-bold uppercase text-[#F26419] mb-2">
              GENERATED OPENCV PYTHON PIPELINE
            </div>
            <pre className="eyantra-mono text-xs text-[#5EEAD4] overflow-x-auto leading-relaxed">
{`blur = cv2.GaussianBlur(frame, (${blurKernel}, ${blurKernel}), 0)
hsv  = cv2.cvtColor(blur, cv2.COLOR_BGR2HSV)
mask = cv2.inRange(hsv, (${hueMin}, ${satMin}, 60), (${hueMax}, 255, 255))
contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)`}
            </pre>
          </div>
        </div>

        {/* Right: HSV Bandpass Controls */}
        <div className="lg:col-span-5 relative bg-white border border-[#E7E1D6] border-t-[3px] border-t-[#F26419] rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-[#EFEAE1] pb-2">
            <span className="eyantra-mono text-xs font-bold uppercase tracking-wider">
              HSV Filter Tuner
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setHueMin(5);
                  setHueMax(20);
                  setSatMin(110);
                }}
                className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#F26419] cursor-pointer"
              >
                Orange
              </button>
              <button
                type="button"
                onClick={() => {
                  setHueMin(78);
                  setHueMax(96);
                  setSatMin(90);
                }}
                className="px-2 py-0.5 rounded bg-[#FAF7F2] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#0D9488] cursor-pointer"
              >
                Teal
              </button>
            </div>
          </div>

          <div
            className="relative h-7 rounded-lg overflow-hidden border border-[#DED7CB]"
            style={{
              background:
                'linear-gradient(to right, #ef4444, #f59e0b, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)',
            }}
          >
            <div
              className="absolute top-0 bottom-0 border-2 border-white bg-white/15 shadow-[0_0_0_999px_rgba(24,20,17,0.72)]"
              style={{
                left: `${(hueMin / 180) * 100}%`,
                width: `${Math.max(4, ((hueMax - hueMin) / 180) * 100)}%`,
              }}
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="vsim-hmin" className="font-semibold">Hue Lower Bound</label>
              <span className="eyantra-mono font-bold text-[#F26419]">{hueMin}</span>
            </div>
            <input
              id="vsim-hmin"
              type="range"
              min="0"
              max="170"
              value={hueMin}
              onChange={(e) => {
                const v = Number(e.target.value);
                setHueMin(v);
                if (v >= hueMax) setHueMax(Math.min(180, v + 5));
              }}
              className="eyantra-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="vsim-hmax" className="font-semibold">Hue Upper Bound</label>
              <span className="eyantra-mono font-bold text-[#0D9488]">{hueMax}</span>
            </div>
            <input
              id="vsim-hmax"
              type="range"
              min="10"
              max="180"
              value={hueMax}
              onChange={(e) => {
                const v = Number(e.target.value);
                setHueMax(v);
                if (v <= hueMin) setHueMin(Math.max(0, v - 5));
              }}
              className="eyantra-slider eyantra-slider-teal w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="vsim-smin" className="font-semibold">Saturation Floor</label>
              <span className="eyantra-mono font-bold text-[#1C1917]">{satMin}</span>
            </div>
            <input
              id="vsim-smin"
              type="range"
              min="0"
              max="240"
              value={satMin}
              onChange={(e) => setSatMin(Number(e.target.value))}
              className="eyantra-slider w-full"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <label htmlFor="vsim-blur" className="font-semibold">Gaussian Kernel</label>
              <span className="eyantra-mono font-bold text-[#1C1917]">
                {blurKernel}×{blurKernel}
              </span>
            </div>
            <input
              id="vsim-blur"
              type="range"
              min="3"
              max="11"
              step="2"
              value={blurKernel}
              onChange={(e) => setBlurKernel(Number(e.target.value))}
              className="eyantra-slider eyantra-slider-teal w-full"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function ModuleSimulationView({ moduleKey }: { moduleKey: OtherModuleKey }) {
  if (moduleKey === 'kinematics') return <KinematicsSimulation />;
  if (moduleKey === 'processor-power') return <ProcessorPowerSimulation />;
  return <ImageProcessingSimulation />;
}

