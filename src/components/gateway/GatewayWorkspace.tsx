'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Compass,
  Cpu,
  Eye,
  GraduationCap,
  LogIn,
  Play,
  Sliders,
} from 'lucide-react';
import { IntroSplash } from './IntroSplash';
import { FolderCard } from './FolderCard';
import { CornerBrackets } from './CornerBrackets';
import { ControlSystemsSimulationLab } from './ControlSystemsSimulationLab';
import { ControlNotesView } from './ControlNotesView';
import { ModuleNotesView, type OtherModuleKey } from './ModuleNotesView';
import { ModuleSimulationView } from './ModuleSimulations';
import { StudentPortalModal } from './StudentPortalModal';
import type { StudentProfile } from '@/lib/clubTypes';

export type ModuleFolderId =
  | 'kinematics'
  | 'control-systems'
  | 'processor-power'
  | 'image-processing';

export type WorkspaceRoute =
  | { view: 'root' }
  | { view: 'module'; module: ModuleFolderId }
  | { view: 'notes'; module: ModuleFolderId }
  | { view: 'simulation'; module: ModuleFolderId };

interface ModuleConfig {
  id: ModuleFolderId;
  dirTag: string;
  title: string;
  highlightWord: string;
  subtitle: string;
  accentColor: '#F26419' | '#0D9488' | '#E53935';
  icon: React.ReactNode;
  notesSubtitle: string;
  notesPreview: string[];
  simSubtitle: string;
  simBadge: string;
  simPreview: string[];
}

const MODULES: ModuleConfig[] = [
  {
    id: 'kinematics',
    dirTag: 'DIR // 01',
    title: 'Kinematics',
    highlightWord: 'Kinematics',
    subtitle:
      'Forward & inverse kinematics, 2-link planar manipulator geometry, Jacobian singularities, and odometry.',
    accentColor: '#0D9488',
    icon: <Compass className="w-5 h-5" />,
    notesSubtitle:
      'Handwritten notes & PPT decks followed by joint-space equations, Law of Cosines IK, and odometry.',
    notesPreview: ['PPTs & Notes', 'FK / IK Theory', 'Jacobian'],
    simSubtitle:
      'Interactive 2-Link Planar Arm Forward Kinematics workbench with reach envelope and pose presets.',
    simBadge: 'FK WORKBENCH',
    simPreview: ['Joint Sliders', 'Reach Envelope', 'Live (x, y)'],
  },
  {
    id: 'control-systems',
    dirTag: 'DIR // 02',
    title: 'Control Systems',
    highlightWord: 'Control',
    subtitle:
      'Feedback theory, Ball & Beam 8-level PID lab, live oscilloscope, and JavaScript controller sandbox.',
    accentColor: '#F26419',
    icon: <Sliders className="w-5 h-5" />,
    notesSubtitle:
      'Handwritten notes & PPT decks, study guide to full PID, and embedded Ball & Beam lab.',
    notesPreview: ['PPTs & Notes', '6 Theory Modules', 'Embedded PID Sim'],
    simSubtitle:
      'Ball & Beam PID, 5-IR Line Follower PID, Cascaded Self-Balancing Bot, and 8-level State-Space & LQR Lab.',
    simBadge: '4 STAGES',
    simPreview: ['PID Labs', 'Self-Balancing', 'State-Space & LQR'],
  },
  {
    id: 'processor-power',
    dirTag: 'DIR // 03',
    title: 'Processor and Power Architecture',
    highlightWord: 'Power',
    subtitle:
      'MCU + SBC split compute, 3S LiPo power budgets, synchronous buck rails, and H-bridge motor drivers.',
    accentColor: '#E53935',
    icon: <Cpu className="w-5 h-5" />,
    notesSubtitle:
      'Handwritten notes & PPT decks followed by split compute architecture, Buck vs LDO, and H-bridge PWM.',
    notesPreview: ['PPTs & Notes', 'MCU vs SBC', 'LiPo Safety'],
    simSubtitle:
      'Interactive 3S LiPo Bus Load & Power Budget simulator with rail efficiency and runtime telemetry.',
    simBadge: 'BUS SIM',
    simPreview: ['Rail Split Bar', 'Buck Loss', 'Runtime Calc'],
  },
  {
    id: 'image-processing',
    dirTag: 'DIR // 04',
    title: 'Image Processing',
    highlightWord: 'Processing',
    subtitle:
      'HSV color thresholding, Gaussian filtering, morphological ops, and visual servoing pipelines.',
    accentColor: '#F26419',
    icon: <Eye className="w-5 h-5" />,
    notesSubtitle:
      'Handwritten notes & PPT decks followed by BGR-to-HSV math, morphology, and visual servoing.',
    notesPreview: ['PPTs & Notes', 'HSV & Morphology', 'Visual Servo'],
    simSubtitle:
      'Live synthetic arena camera + pixel-level binary HSV mask simulator with OpenCV code generator.',
    simBadge: 'VISION SIM',
    simPreview: ['Live Binary Mask', 'Hue Bandpass', 'OpenCV Code'],
  },
];

const MODULE_MAP: Record<ModuleFolderId, ModuleConfig> = {
  kinematics: MODULES[0],
  'control-systems': MODULES[1],
  'processor-power': MODULES[2],
  'image-processing': MODULES[3],
};

function getPageTitle(route: WorkspaceRoute): string {
  if (route.view === 'root') return 'Gateway to Robotics 2 | ROBOLUTION';
  const mod = MODULE_MAP[route.module];
  if (route.view === 'module') return `${mod.title} | Gateway to Robotics 2`;
  if (route.view === 'notes') return `${mod.title} — Notes | Gateway to Robotics 2`;
  return `${mod.title} — Simulation | Gateway to Robotics 2`;
}

export function GatewayWorkspace() {
  const prefersReduced = useReducedMotion();
  const [showIntro, setShowIntro] = useState(true);
  const [route, setRoute] = useState<WorkspaceRoute>({ view: 'root' });
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(true);
  const [mongoConfigured, setMongoConfigured] = useState(true);
  const [portalOpen, setPortalOpen] = useState(false);
  const [authErrorCode, setAuthErrorCode] = useState<string | undefined>(undefined);
  const [attemptedEmail, setAttemptedEmail] = useState<string | undefined>(undefined);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('authError') ?? undefined;
    const attempted = params.get('attempted') ?? undefined;
    const welcome = params.get('welcome');

    if (err || welcome) {
      window.history.replaceState({}, '', window.location.pathname);
    }

    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          student?: StudentProfile | null;
          oauthConfigured?: boolean;
          mongoConfigured?: boolean;
        };
      })
      .then((data) => {
        if (err) {
          setShowIntro(false);
          setAuthErrorCode(err);
          setAttemptedEmail(attempted);
          setPortalOpen(true);
        } else if (welcome === '1') {
          setShowIntro(false);
          setPortalOpen(true);
        }
        if (!data) return;
        setStudent(data.student ?? null);
        if (typeof data.oauthConfigured === 'boolean') setOauthConfigured(data.oauthConfigured);
        if (typeof data.mongoConfigured === 'boolean') setMongoConfigured(data.mongoConfigured);
      })
      .catch(() => {
        if (err) {
          setShowIntro(false);
          setAuthErrorCode(err);
          setAttemptedEmail(attempted);
          setPortalOpen(true);
        }
      });
  }, []);

  const navigateTo = useCallback(
    (nextRoute: WorkspaceRoute, direction: 'forward' | 'backward' = 'forward') => {
      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const docWithVT = document as Document & {
        startViewTransition?: (opts: { update: () => void; types?: string[] }) => unknown;
      };

      if (!reduceMotion && typeof docWithVT.startViewTransition === 'function') {
        try {
          docWithVT.startViewTransition({
            update: () => {
              flushSync(() => {
                setRoute(nextRoute);
              });
            },
            types: [direction],
          });
          return;
        } catch {
          // Fallback to direct state update
        }
      }

      setRoute(nextRoute);
    },
    []
  );

  useEffect(() => {
    document.title = getPageTitle(route);
  }, [route]);

  const parentRoute: WorkspaceRoute | null =
    route.view === 'root'
      ? null
      : route.view === 'module'
        ? { view: 'root' }
        : { view: 'module', module: route.module };

  const activeModule = route.view === 'root' ? null : MODULE_MAP[route.module];

  return (
    <div className="eyantra-bg h-screen w-screen overflow-hidden flex flex-col text-[#1C1917]">
      {showIntro && <IntroSplash onComplete={() => setShowIntro(false)} />}

      {/* Top Persistent Navigation / Breadcrumb Bar */}
      <header className="h-[52px] shrink-0 bg-white/90 backdrop-blur border-b border-[#E7E1D6] px-4 sm:px-6 flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          {parentRoute ? (
            <button
              type="button"
              onClick={() => navigateTo(parentRoute, 'backward')}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-xs font-bold text-[#1C1917] transition active:scale-95 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#F26419]" />
              <span>Back</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-2 eyantra-mono text-[11px] font-bold tracking-[0.14em] text-[#F26419] uppercase shrink-0">
              <span className="w-2 h-2 rounded-full bg-[#F26419]" aria-hidden="true" />
              ROBOLUTION // BIT MESRA
            </span>
          )}

          {/* Breadcrumb Trail */}
          {route.view !== 'root' && activeModule && (
            <nav aria-label="Breadcrumb" className="flex items-center gap-1 min-w-0 overflow-hidden">
              <button
                type="button"
                onClick={() => navigateTo({ view: 'root' }, 'backward')}
                className="eyantra-mono text-xs font-medium text-[#78716C] hover:text-[#F26419] transition truncate cursor-pointer"
              >
                Gateway to Robotics 2
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-[#A89F96] shrink-0" aria-hidden="true" />
              {route.view === 'module' ? (
                <span className="eyantra-mono text-xs font-bold text-[#1C1917] truncate">
                  {activeModule.title}
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo({ view: 'module', module: activeModule.id }, 'backward')}
                    className="eyantra-mono text-xs font-medium text-[#78716C] hover:text-[#F26419] transition truncate cursor-pointer"
                  >
                    {activeModule.title}
                  </button>
                  <ChevronRight className="w-3.5 h-3.5 text-[#A89F96] shrink-0" aria-hidden="true" />
                  <span className="eyantra-mono text-xs font-bold text-[#1C1917] truncate">
                    {route.view === 'notes' ? 'Notes' : 'Simulation'}
                  </span>
                </>
              )}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAuthErrorCode(undefined);
              setPortalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border eyantra-mono text-[10px] font-bold tracking-wider uppercase transition cursor-pointer ${
              student
                ? 'bg-[#F0FDFA] hover:bg-[#0D9488] text-[#0D9488] hover:text-white border-[#99F6E4]'
                : 'bg-[#FAF7F2] hover:bg-[#221D19] text-[#57534E] hover:text-[#F5F0E8] border-[#DED7CB] hover:border-[#221D19]'
            }`}
          >
            {student ? (
              <>
                <GraduationCap className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {student.roll} · &apos;{student.batch}
                </span>
              </>
            ) : (
              <>
                <LogIn className="w-3 h-3 text-[#F26419]" aria-hidden="true" />
                <span>Student Sign In</span>
              </>
            )}
          </button>
          <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-[#221D19] text-[#F5F0E8] eyantra-mono text-[10px] font-semibold tracking-wider">
            EST. 2001 // LAB v2
          </span>
        </div>
      </header>

      {/* Main Stage */}
      <div
        className="flex-1 min-h-0 flex flex-col overflow-hidden"
        style={{ viewTransitionName: 'gateway-stage' }}
      >
        {/* ================================================================ */}
        {/* ROOT VIEW: GATEWAY TO ROBOTICS 2 + 4 FOLDERS (KINEMATICS FIRST)  */}
        {/* ================================================================ */}
        {route.view === 'root' && (
          <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
            <div className="max-w-6xl mx-auto flex flex-col gap-8 sm:gap-10">
              {/* Hero Title Card */}
              <motion.section
                initial={prefersReduced ? false : { opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="relative bg-white/95 backdrop-blur border border-[#E7E1D6] rounded-2xl p-6 sm:p-9 shadow-[0_10px_36px_rgba(28,25,23,0.06)] overflow-hidden"
              >
                <CornerBrackets color="#F26419" />

                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                  <div className="space-y-3">
                    <div className="eyantra-mono text-[11px] font-bold tracking-[0.18em] text-[#F26419] uppercase flex items-center gap-2">
                      <span className="inline-block w-5 h-[2px] bg-[#F26419]" />
                      WORKSHOP ARCHIVE &amp; INTERACTIVE LABS
                    </div>

                    <h1 className="text-3xl sm:text-5xl lg:text-[3.5rem] font-black tracking-tight text-[#1C1917] leading-[1.04]">
                      GATEWAY TO ROBOTICS{' '}
                      <span className="inline-block text-[#E53935] border-b-[4px] border-[#E53935] pb-0.5">
                        2
                      </span>
                    </h1>

                    <p className="text-sm sm:text-base text-[#57534E] max-w-2xl leading-relaxed">
                      Explore core robotics engineering tracks — each module contains a{' '}
                      <strong className="text-[#1C1917]">Notes</strong> folder (with Handwritten Notes &amp; PPT decks)
                      and a dedicated <strong className="text-[#1C1917]">Simulation</strong> lab.
                    </p>
                  </div>

                  <div className="shrink-0 rounded-xl bg-[#221D19] border border-[#3A322B] px-4 py-3 text-[#F5F0E8] flex items-center gap-4">
                    <div>
                      <div className="eyantra-mono text-[10px] text-[#8C8279] uppercase">Directories</div>
                      <div className="eyantra-mono text-lg font-bold text-[#F26419]">04 MODULES</div>
                    </div>
                    <div className="h-8 w-px bg-[#3A322B]" />
                    <div>
                      <div className="eyantra-mono text-[10px] text-[#8C8279] uppercase">Per Module</div>
                      <div className="eyantra-mono text-sm font-bold text-[#14B8A6]">NOTES + SIM</div>
                    </div>
                  </div>
                </div>
              </motion.section>

              {/* 4 Main Module Folders: Kinematics -> Control Systems -> Processor & Power -> Image Processing */}
              <section aria-label="Robotics curriculum folders">
                <div className="flex items-center justify-between mb-4 px-1">
                  <span className="eyantra-mono text-xs font-bold tracking-[0.14em] uppercase text-[#57534E]">
                    ROOT DIRECTORY // SELECT A FOLDER
                  </span>
                  <span className="eyantra-mono text-[11px] text-[#78716C]">4 ITEMS</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6">
                  {MODULES.map((mod, idx) => (
                    <motion.div
                      key={mod.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, delay: 0.05 + idx * 0.07 }}
                    >
                      <FolderCard
                        indexTag={mod.dirTag}
                        title={mod.title}
                        highlightWord={mod.highlightWord}
                        subtitle={mod.subtitle}
                        badgeText="2 FOLDERS"
                        accentColor={mod.accentColor}
                        icon={mod.icon}
                        subItemsPreview={['Notes', 'Simulation']}
                        onClick={() => navigateTo({ view: 'module', module: mod.id }, 'forward')}
                      />
                    </motion.div>
                  ))}
                </div>
              </section>
            </div>
          </main>
        )}

        {/* ================================================================ */}
        {/* MODULE SUB-DIRECTORY: NOTES & SIMULATION FOLDERS                 */}
        {/* ================================================================ */}
        {route.view === 'module' && activeModule && (
          <main className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-8 py-6 sm:py-10">
            <div className="max-w-5xl mx-auto flex flex-col gap-7">
              <div className="relative bg-white border border-[#E7E1D6] rounded-2xl p-6 sm:p-8 shadow-sm">
                <CornerBrackets color={activeModule.accentColor} />
                <span
                  className="eyantra-mono text-[10px] font-bold tracking-[0.16em] uppercase"
                  style={{ color: activeModule.accentColor }}
                >
                  {`${activeModule.dirTag} // MODULE WORKSPACE`}
                </span>
                <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-[#1C1917] mt-1">
                  {activeModule.title}
                </h1>
                <p className="text-sm text-[#57534E] mt-2 max-w-2xl">{activeModule.subtitle}</p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-4 px-1">
                  <span className="eyantra-mono text-xs font-bold tracking-[0.14em] uppercase text-[#57534E]">
                    {`${activeModule.title.toUpperCase()} // 2 SUB-FOLDERS`}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FolderCard
                    indexTag="SUB // 01"
                    title="Notes"
                    highlightWord="Notes"
                    subtitle={activeModule.notesSubtitle}
                    badgeText="NOTES + PPTs"
                    accentColor="#0D9488"
                    icon={<BookOpen className="w-5 h-5" />}
                    subItemsPreview={activeModule.notesPreview}
                    onClick={() => navigateTo({ view: 'notes', module: activeModule.id }, 'forward')}
                  />

                  <FolderCard
                    indexTag="SUB // 02"
                    title="Simulation"
                    highlightWord="Simulation"
                    subtitle={activeModule.simSubtitle}
                    badgeText={activeModule.simBadge}
                    accentColor="#F26419"
                    icon={<Play className="w-5 h-5" />}
                    subItemsPreview={activeModule.simPreview}
                    onClick={() =>
                      navigateTo({ view: 'simulation', module: activeModule.id }, 'forward')
                    }
                  />
                </div>
              </div>
            </div>
          </main>
        )}

        {/* ================================================================ */}
        {/* NOTES FOLDER VIEW (INCLUDES HANDWRITTEN NOTES & PPT UPLOAD)      */}
        {/* ================================================================ */}
        {route.view === 'notes' && activeModule && (
          <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {activeModule.id === 'control-systems' ? (
              <ControlNotesView />
            ) : (
              <ModuleNotesView
                moduleKey={activeModule.id as OtherModuleKey}
                onOpenSimulation={() =>
                  navigateTo({ view: 'simulation', module: activeModule.id }, 'forward')
                }
              />
            )}
          </main>
        )}

        {/* ================================================================ */}
        {/* SIMULATION FOLDER VIEW (DEDICATED SIMULATOR PER MODULE)          */}
        {/* ================================================================ */}
        {route.view === 'simulation' && activeModule && (
          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            {activeModule.id === 'control-systems' ? (
              <ControlSystemsSimulationLab className="flex-1 min-h-0 w-full" />
            ) : (
              <main className="flex-1 min-h-0 flex flex-col overflow-hidden">
                <div className="shrink-0 px-4 sm:px-6 py-3 bg-white/85 border-b border-[#E7E1D6] flex items-center justify-between gap-3">
                  <div>
                    <span className="eyantra-mono text-[10px] font-bold tracking-[0.14em] uppercase text-[#F26419]">
                      {`${activeModule.dirTag} // INTERACTIVE SIMULATION`}
                    </span>
                    <h1 className="text-lg sm:text-xl font-extrabold text-[#1C1917]">
                      {activeModule.title} — Simulation Lab
                    </h1>
                  </div>
                  <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-[#221D19] text-[#14B8A6] eyantra-mono text-[10px] font-semibold">
                    {activeModule.simBadge}
                  </span>
                </div>
                <ModuleSimulationView moduleKey={activeModule.id as OtherModuleKey} />
              </main>
            )}
          </div>
        )}
      </div>

      <StudentPortalModal
        key={student?.id ?? 'guest'}
        open={portalOpen}
        onClose={() => setPortalOpen(false)}
        student={student}
        oauthConfigured={oauthConfigured}
        mongoConfigured={mongoConfigured}
        authErrorCode={authErrorCode}
        attemptedEmail={attemptedEmail}
        onStudentUpdated={setStudent}
      />
    </div>
  );
}
