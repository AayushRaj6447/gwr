'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ClipboardList,
  Compass,
  Cpu,
  Eye,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  MessageSquare,
  Play,
  Sliders,
  User,
} from 'lucide-react';
import { IntroSplash } from './IntroSplash';
import { FolderCard } from './FolderCard';
import { CornerBrackets } from './CornerBrackets';
import { ControlSystemsSimulationLab } from './ControlSystemsSimulationLab';
import { ControlNotesView } from './ControlNotesView';
import { ModuleNotesView, type OtherModuleKey } from './ModuleNotesView';
import { ModuleSimulationView } from './ModuleSimulations';
import { DashboardOverview } from './DashboardOverview';
import { StudentProfileView } from './StudentProfileView';
import { StudentTasksView } from './StudentTasksView';
import { DoubtForumView } from './DoubtForumView';
import type { ClubSettings, ClubTeam, StudentProfile } from '@/lib/clubTypes';

export type WorkspaceSection = 'dashboard' | 'gateway' | 'profile' | 'tasks' | 'forum';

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

function getPageTitle(section: WorkspaceSection, route: WorkspaceRoute): string {
  if (section === 'dashboard') return 'Dashboard | ROBOLUTION BIT Mesra';
  if (section === 'profile') return 'Profile | ROBOLUTION BIT Mesra';
  if (section === 'tasks') return 'Tasks | ROBOLUTION BIT Mesra';
  if (section === 'forum') return 'Chat & Doubt Forum | ROBOLUTION BIT Mesra';
  if (route.view === 'root') return 'Gateway to Robotics 2 | ROBOLUTION';
  const mod = MODULE_MAP[route.module];
  if (route.view === 'module') return `${mod.title} | Gateway to Robotics 2`;
  if (route.view === 'notes') return `${mod.title} — Notes | Gateway to Robotics 2`;
  return `${mod.title} — Simulation | Gateway to Robotics 2`;
}

const VALID_SECTIONS = new Set<WorkspaceSection>([
  'dashboard',
  'gateway',
  'profile',
  'tasks',
  'forum',
]);

const VALID_MODULES = new Set<ModuleFolderId>([
  'kinematics',
  'control-systems',
  'processor-power',
  'image-processing',
]);

function sameRoute(a: WorkspaceRoute, b: WorkspaceRoute): boolean {
  if (a.view !== b.view) return false;
  if (a.view === 'root' && b.view === 'root') return true;
  if (a.view !== 'root' && b.view !== 'root') return a.module === b.module;
  return false;
}

function buildNavHash(section: WorkspaceSection, route: WorkspaceRoute): string {
  if (section !== 'gateway') return `#${section}`;
  if (route.view === 'root') return '#gateway';
  if (route.view === 'module') return `#gateway/${route.module}`;
  return `#gateway/${route.module}/${route.view}`;
}

function parseNavHash(hash: string): { section: WorkspaceSection; route: WorkspaceRoute } | null {
  const clean = hash.replace(/^#\/?/, '').trim();
  if (!clean) return null;
  const parts = clean.split('/').filter(Boolean);
  const head = parts[0] as WorkspaceSection | undefined;
  if (!head || !VALID_SECTIONS.has(head)) return null;
  if (head !== 'gateway') {
    return { section: head, route: { view: 'root' } };
  }
  const mod = parts[1] as ModuleFolderId | undefined;
  if (!mod || !VALID_MODULES.has(mod)) {
    return { section: 'gateway', route: { view: 'root' } };
  }
  const sub = parts[2];
  if (sub === 'notes' || sub === 'simulation') {
    return { section: 'gateway', route: { view: sub, module: mod } };
  }
  return { section: 'gateway', route: { view: 'module', module: mod } };
}

interface WorkspaceHistoryState {
  __gwrNav?: boolean;
  section?: WorkspaceSection;
  route?: WorkspaceRoute;
}

function formatAuthError(code?: string, attemptedEmail?: string): string | undefined {
  if (!code) return undefined;
  const emailHint = attemptedEmail ? ` (${attemptedEmail})` : '';
  if (code === 'not_in_roster' || code === 'not_allowlisted') {
    return `Access restricted: your BIT Mesra roll number${emailHint} is not yet whitelisted as a ROBOLUTION Cadet. Contact ROBOLUTION coordinators before signing in.`;
  }
  if (code === 'invalid_domain') {
    return `Only official BIT Mesra student Google accounts matching btechXXXXX.2X@bitmesra.ac.in are allowed${emailHint}.`;
  }
  if (code === 'account_disabled') {
    return `Your student account${emailHint} is currently disabled. Reach out to ROBOLUTION coordinators.`;
  }
  if (code === 'oauth_denied') {
    return 'Google sign-in was cancelled before completion.';
  }
  if (code === 'oauth_not_configured' || code === 'db_not_configured') {
    return 'Student sign-in is awaiting server configuration.';
  }
  return `Sign-in failed (${code})${emailHint}. Please try again with your @bitmesra.ac.in account.`;
}

export function GatewayWorkspace() {
  const prefersReduced = useReducedMotion();
  const [showIntro, setShowIntro] = useState(true);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('dashboard');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [route, setRoute] = useState<WorkspaceRoute>({ view: 'root' });
  const [student, setStudent] = useState<StudentProfile | null>(null);
  const [team, setTeam] = useState<ClubTeam | null>(null);
  const [clubSettings, setClubSettings] = useState<ClubSettings | null>(null);
  const [oauthConfigured, setOauthConfigured] = useState(true);
  const [mongoConfigured, setMongoConfigured] = useState(true);
  const [authErrorCode, setAuthErrorCode] = useState<string | undefined>(undefined);
  const [attemptedEmail, setAttemptedEmail] = useState<string | undefined>(undefined);
  const [forumInitialTaskId, setForumInitialTaskId] = useState<string | null>(null);
  const activeSectionRef = useRef<WorkspaceSection>('dashboard');
  const routeRef = useRef<WorkspaceRoute>({ view: 'root' });

  const applyWorkspaceState = useCallback(
    (
      nextSection: WorkspaceSection,
      nextRoute: WorkspaceRoute,
      direction: 'forward' | 'backward' = 'forward'
    ) => {
      const routeChanged = !sameRoute(routeRef.current, nextRoute);
      activeSectionRef.current = nextSection;
      routeRef.current = nextRoute;

      const reduceMotion =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const docWithVT = document as Document & {
        startViewTransition?: (opts: { update: () => void; types?: string[] }) => unknown;
      };

      if (routeChanged && !reduceMotion && typeof docWithVT.startViewTransition === 'function') {
        try {
          docWithVT.startViewTransition({
            update: () => {
              flushSync(() => {
                setActiveSection(nextSection);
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

      setActiveSection(nextSection);
      setRoute(nextRoute);
    },
    []
  );

  const commitNavigation = useCallback(
    (
      nextSection: WorkspaceSection,
      nextRoute: WorkspaceRoute,
      direction: 'forward' | 'backward' = 'forward'
    ) => {
      if (nextSection === activeSectionRef.current && sameRoute(routeRef.current, nextRoute)) {
        return;
      }
      applyWorkspaceState(nextSection, nextRoute, direction);
      if (typeof window !== 'undefined') {
        const state: WorkspaceHistoryState = {
          __gwrNav: true,
          section: nextSection,
          route: nextRoute,
        };
        window.history.pushState(state, '', buildNavHash(nextSection, nextRoute));
      }
    },
    [applyWorkspaceState]
  );

  const navigateSection = useCallback(
    (nextSection: WorkspaceSection) => {
      const nextRoute: WorkspaceRoute =
        nextSection === 'gateway' ? { view: 'root' } : routeRef.current;
      commitNavigation(nextSection, nextRoute, 'forward');
    },
    [commitNavigation]
  );

  const navigateTo = useCallback(
    (nextRoute: WorkspaceRoute, direction: 'forward' | 'backward' = 'forward') => {
      commitNavigation('gateway', nextRoute, direction);
    },
    [commitNavigation]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('authError') ?? undefined;
    const attempted = params.get('attempted') ?? undefined;
    const welcome = params.get('welcome');
    const tabParam = params.get('tab');
    const hashParsed = parseNavHash(window.location.hash);

    let initialSection: WorkspaceSection = hashParsed?.section ?? 'dashboard';
    let initialRoute: WorkspaceRoute = hashParsed?.route ?? { view: 'root' };

    if (err || welcome === '1' || tabParam === 'profile') {
      initialSection = 'profile';
      initialRoute = { view: 'root' };
    } else if (tabParam === 'tasks') {
      initialSection = 'tasks';
      initialRoute = { view: 'root' };
    } else if (tabParam === 'forum' || tabParam === 'chat') {
      initialSection = 'forum';
      initialRoute = { view: 'root' };
    } else if (tabParam === 'gateway') {
      initialSection = 'gateway';
      initialRoute = { view: 'root' };
    }

    const basePath = `${window.location.pathname}${buildNavHash(initialSection, initialRoute)}`;
    const initState: WorkspaceHistoryState = {
      __gwrNav: true,
      section: initialSection,
      route: initialRoute,
    };
    window.history.replaceState(initState, '', basePath);

    if (err || welcome || tabParam || hashParsed) {
      Promise.resolve().then(() => {
        if (err || welcome || tabParam) setShowIntro(false);
        applyWorkspaceState(initialSection, initialRoute, 'forward');
      });
    }

    const onPopState = (e: PopStateEvent) => {
      const st = e.state as WorkspaceHistoryState | null;
      if (st?.__gwrNav && st.section && VALID_SECTIONS.has(st.section)) {
        applyWorkspaceState(st.section, st.route ?? { view: 'root' }, 'backward');
        return;
      }
      const fallback = parseNavHash(window.location.hash) ?? {
        section: 'dashboard' as WorkspaceSection,
        route: { view: 'root' } as WorkspaceRoute,
      };
      applyWorkspaceState(fallback.section, fallback.route, 'backward');
    };
    window.addEventListener('popstate', onPopState);

    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as {
          student?: StudentProfile | null;
          team?: ClubTeam | null;
          settings?: ClubSettings | null;
          oauthConfigured?: boolean;
          mongoConfigured?: boolean;
        };
      })
      .then((data) => {
        if (err) {
          setShowIntro(false);
          setAuthErrorCode(err);
          setAttemptedEmail(attempted);
        }
        if (!data) return;
        setStudent(data.student ?? null);
        setTeam(data.team ?? null);
        setClubSettings(data.settings ?? null);
        if (typeof data.oauthConfigured === 'boolean') setOauthConfigured(data.oauthConfigured);
        if (typeof data.mongoConfigured === 'boolean') setMongoConfigured(data.mongoConfigured);
      })
      .catch(() => {
        if (err) {
          setShowIntro(false);
          setAuthErrorCode(err);
          setAttemptedEmail(attempted);
        }
      });

    return () => {
      window.removeEventListener('popstate', onPopState);
    };
  }, [applyWorkspaceState]);

  useEffect(() => {
    document.title = getPageTitle(activeSection, route);
  }, [activeSection, route]);

  const parentRoute: WorkspaceRoute | null =
    activeSection !== 'gateway' || route.view === 'root'
      ? null
      : route.view === 'module'
        ? { view: 'root' }
        : { view: 'module', module: route.module };

  const activeModule = route.view === 'root' ? null : MODULE_MAP[route.module];
  const authErrorText = formatAuthError(authErrorCode, attemptedEmail);

  const navTabs: Array<{
    id: WorkspaceSection;
    label: string;
    shortLabel: string;
    sub: string;
    icon: typeof Compass;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Home',
      sub: 'Overview & Quick Feed',
      icon: LayoutDashboard,
    },
    {
      id: 'gateway',
      label: 'Gateway to Robotics 2',
      shortLabel: 'Gateway',
      sub: 'Modules · Notes · Labs',
      icon: Compass,
    },
    {
      id: 'tasks',
      label: 'Tasks',
      shortLabel: 'Tasks',
      sub: 'Individual & Team',
      icon: ClipboardList,
    },
    {
      id: 'forum',
      label: 'Chat & Doubts',
      shortLabel: 'Chat',
      sub: 'Q&A Doubt Forum',
      icon: MessageSquare,
    },
    {
      id: 'profile',
      label: 'Profile & Team',
      shortLabel: 'Profile',
      sub: student ? `${student.roll} · '${student.batch}` : 'Sign in · BIT Mesra',
      icon: User,
    },
  ];

  return (
    <div className="eyantra-bg h-screen w-screen overflow-hidden flex flex-col text-[#1C1917]">
      {showIntro && <IntroSplash onComplete={() => setShowIntro(false)} />}

      {/* Compact Top Navigation / Breadcrumb Bar */}
      <header className="h-[40px] shrink-0 bg-white/95 backdrop-blur border-b border-[#E7E1D6] px-3 sm:px-5 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2 min-w-0">
          {parentRoute ? (
            <button
              type="button"
              onClick={() => navigateTo(parentRoute, 'backward')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FAF7F2] hover:bg-[#F2EBE0] border border-[#DED7CB] eyantra-mono text-[10px] font-bold text-[#1C1917] transition active:scale-95 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3 h-3 text-[#F26419]" />
              <span>Back</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 eyantra-mono text-[10px] font-bold tracking-[0.12em] text-[#F26419] uppercase shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F26419]" aria-hidden="true" />
              {activeSection === 'dashboard'
                ? 'ROBOLUTION // DASHBOARD'
                : activeSection === 'gateway'
                  ? 'ROBOLUTION // BIT MESRA'
                  : activeSection === 'profile'
                    ? 'ROBOLUTION // STUDENT PROFILE'
                    : activeSection === 'tasks'
                      ? 'ROBOLUTION // CLUB TASKS'
                      : 'ROBOLUTION // DOUBT FORUM'}
            </span>
          )}

          {/* Breadcrumb Trail (only inside Gateway modules) */}
          {activeSection === 'gateway' && route.view !== 'root' && activeModule && (
            <nav aria-label="Breadcrumb" className="flex items-center gap-1 min-w-0 overflow-hidden">
              <button
                type="button"
                onClick={() => navigateTo({ view: 'root' }, 'backward')}
                className="eyantra-mono text-[10.5px] font-medium text-[#78716C] hover:text-[#F26419] transition truncate cursor-pointer"
              >
                Gateway to Robotics 2
              </button>
              <ChevronRight className="w-3 h-3 text-[#A89F96] shrink-0" aria-hidden="true" />
              {route.view === 'module' ? (
                <span className="eyantra-mono text-[10.5px] font-bold text-[#1C1917] truncate">
                  {activeModule.title}
                </span>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => navigateTo({ view: 'module', module: activeModule.id }, 'backward')}
                    className="eyantra-mono text-[10.5px] font-medium text-[#78716C] hover:text-[#F26419] transition truncate cursor-pointer"
                  >
                    {activeModule.title}
                  </button>
                  <ChevronRight className="w-3 h-3 text-[#A89F96] shrink-0" aria-hidden="true" />
                  <span className="eyantra-mono text-[10.5px] font-bold text-[#1C1917] truncate">
                    {route.view === 'notes' ? 'Notes' : 'Simulation'}
                  </span>
                </>
              )}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setAuthErrorCode(undefined);
              navigateSection('profile');
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border eyantra-mono text-[9.5px] font-bold tracking-wider uppercase transition cursor-pointer ${
              student
                ? 'bg-[#F0FDFA] hover:bg-[#0D9488] text-[#0D9488] hover:text-white border-[#99F6E4]'
                : 'bg-[#FAF7F2] hover:bg-[#FFF3EB] text-[#57534E] hover:text-[#F26419] border-[#DED7CB] hover:border-[#F26419]/40'
            }`}
          >
            {student ? (
              <>
                <GraduationCap className="w-3 h-3" aria-hidden="true" />
                <span>
                  {student.roll} · &apos;{student.batch}
                </span>
              </>
            ) : (
              <>
                <LogIn className="w-3 h-3 text-[#F26419]" aria-hidden="true" />
                <span>Sign In</span>
              </>
            )}
          </button>
          <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full bg-[#FAF7F2] border border-[#E7E1D6] text-[#57534E] eyantra-mono text-[9px] font-semibold tracking-wider">
            EST. 2001 // v2
          </span>
        </div>
      </header>

      {/* Workspace Body: Compact In-Theme Hover-Collapsible Left Vertical Taskbar + Stage */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop Collapsible Left Vertical Sidebar (shrinks to small symbols when not hovered) */}
        <aside
          aria-label="Workspace sections"
          onMouseEnter={() => setSidebarExpanded(true)}
          onMouseLeave={() => setSidebarExpanded(false)}
          onFocusCapture={() => setSidebarExpanded(true)}
          onBlurCapture={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setSidebarExpanded(false);
            }
          }}
          className={`hidden md:flex flex-col shrink-0 bg-white/95 backdrop-blur text-[#1C1917] border-r border-[#E7E1D6] transition-[width] duration-200 ease-out overflow-hidden z-20 select-none ${
            sidebarExpanded ? 'w-[184px]' : 'w-[46px]'
          }`}
        >
          <div className="px-2 py-2 border-b border-[#EFEAE1] flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#FFF3EB] border border-[#F26419]/30 flex items-center justify-center shrink-0">
              <span className="eyantra-mono text-[10px] font-extrabold text-[#F26419]">R2</span>
            </div>
            <div
              className={`min-w-0 transition-opacity duration-150 ${
                sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <p className="eyantra-mono text-[9px] font-bold tracking-[0.12em] uppercase text-[#F26419] truncate">
                ROBOLUTION
              </p>
              <p className="text-[9.5px] text-[#78716C] truncate">Workspace</p>
            </div>
          </div>

          <nav className="flex-1 py-2 px-1.5 space-y-1 overflow-y-auto">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  title={tab.label}
                  onClick={() => {
                    if (tab.id === 'forum') {
                      setForumInitialTaskId(null);
                    }
                    navigateSection(tab.id);
                  }}
                  className={`w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-left transition cursor-pointer relative ${
                    isActive
                      ? 'bg-[#FFF3EB] text-[#F26419] border border-[#F26419]/35 shadow-2xs'
                      : 'text-[#57534E] border border-transparent hover:bg-[#FAF7F2] hover:text-[#1C1917]'
                  }`}
                >
                  <div className="w-5 h-5 flex items-center justify-center shrink-0 relative">
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    {!sidebarExpanded && tab.id === 'profile' && student && (
                      <span
                        className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-[#0D9488] ring-2 ring-white"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div
                    className={`min-w-0 flex-1 transition-opacity duration-150 ${
                      sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                    }`}
                  >
                    <p className="text-[11px] font-bold leading-tight truncate">{tab.label}</p>
                    <p
                      className={`eyantra-mono text-[8.5px] leading-tight truncate ${
                        isActive ? 'text-[#F26419]/80' : 'text-[#78716C]'
                      }`}
                    >
                      {tab.sub}
                    </p>
                  </div>
                </button>
              );
            })}

            <div className="pt-2 mt-2 border-t border-[#EFEAE1] space-y-1">
              <a
                href="/playground"
                title="ROBOLUTION Playground"
                className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-left transition text-[#57534E] border border-transparent hover:bg-[#FAF7F2] hover:text-[#F26419]"
              >
                <div className="w-5 h-5 flex items-center justify-center shrink-0">
                  <Play className="w-3.5 h-3.5 text-[#F26419]" aria-hidden="true" />
                </div>
                <div
                  className={`min-w-0 flex-1 transition-opacity duration-150 ${
                    sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <p className="text-[11px] font-bold leading-tight truncate">Playground</p>
                  <p className="eyantra-mono text-[8.5px] leading-tight truncate text-[#78716C]">
                    Python IDE &amp; Sim
                  </p>
                </div>
              </a>
              <a
                href="/instructions"
                title="Instruction Book"
                className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg text-left transition text-[#57534E] border border-transparent hover:bg-[#FAF7F2] hover:text-[#0D9488]"
              >
                <div className="w-5 h-5 flex items-center justify-center shrink-0">
                  <BookOpen className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
                </div>
                <div
                  className={`min-w-0 flex-1 transition-opacity duration-150 ${
                    sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <p className="text-[11px] font-bold leading-tight truncate">Instruction Book</p>
                  <p className="eyantra-mono text-[8.5px] leading-tight truncate text-[#78716C]">
                    Maps &amp; Rubric
                  </p>
                </div>
              </a>
            </div>
          </nav>

          {/* Compact Student Identity Footer inside Sidebar */}
          <div className="p-1.5 border-t border-[#EFEAE1]">
            <button
              type="button"
              onClick={() => navigateSection('profile')}
              title={student ? `${student.name} (${student.roll})` : 'Sign in with BIT Mesra Google'}
              className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-lg hover:bg-[#FAF7F2] transition cursor-pointer text-left"
            >
              <div className="w-6 h-6 rounded-md bg-[#FAF7F2] border border-[#DED7CB] overflow-hidden flex items-center justify-center shrink-0">
                {student?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={student.avatarUrl}
                    alt={student.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <GraduationCap
                    className={`w-3.5 h-3.5 ${student ? 'text-[#0D9488]' : 'text-[#78716C]'}`}
                    aria-hidden="true"
                  />
                )}
              </div>
              <div
                className={`min-w-0 flex-1 transition-opacity duration-150 ${
                  sidebarExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <p className="text-[10px] font-bold text-[#1C1917] truncate">
                  {student ? student.name : 'Not Signed In'}
                </p>
                <p className="eyantra-mono text-[8.5px] text-[#78716C] truncate">
                  {student ? `${student.roll} · '${student.batch}` : 'Tap to Sign In'}
                </p>
              </div>
            </button>
          </div>
        </aside>

        {/* Main Content Column */}
        <div
          className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden"
          style={{ viewTransitionName: 'gateway-stage' }}
        >
          {activeSection === 'dashboard' && (
            <DashboardOverview
              student={student}
              team={team}
              oauthConfigured={oauthConfigured}
              mongoConfigured={mongoConfigured}
              onNavigateSection={(sec) => navigateSection(sec)}
            />
          )}
          {activeSection === 'profile' && (
            <StudentProfileView
              key={student?.id ?? 'guest'}
              student={student}
              team={team}
              settings={clubSettings}
              oauthConfigured={oauthConfigured}
              mongoConfigured={mongoConfigured}
              authErrorText={authErrorText}
              onStudentUpdated={setStudent}
              onTeamUpdated={setTeam}
            />
          )}

          {activeSection === 'tasks' && (
            <StudentTasksView
              student={student}
              team={team}
              onAskDoubtForTask={(taskId) => {
                setForumInitialTaskId(taskId);
                navigateSection('forum');
              }}
              onGoToProfile={() => navigateSection('profile')}
            />
          )}

          {activeSection === 'forum' && (
            <DoubtForumView
              isAuthenticated={Boolean(student)}
              initialTaskId={forumInitialTaskId}
              onClearInitialTask={() => setForumInitialTaskId(null)}
            />
          )}

          {activeSection === 'gateway' && (
            <>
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
            </>
          )}
        </div>
      </div>

      {/* Compact In-Theme Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile workspace tabs"
        className="md:hidden shrink-0 bg-white/95 backdrop-blur text-[#1C1917] border-t border-[#E7E1D6] grid grid-cols-5 z-30"
      >
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'forum') setForumInitialTaskId(null);
                navigateSection(tab.id);
              }}
              className={`py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition ${
                isActive ? 'text-[#F26419] bg-[#FFF3EB]' : 'text-[#57534E]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="eyantra-mono text-[8.5px] font-bold truncate max-w-full">
                {tab.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
