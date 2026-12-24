import { NextResponse } from 'next/server';
import { verifySameOrigin } from '@/lib/adminAuth';
import {
  getPlaygroundTask,
  getStudentByEmail,
  getTeamForStudent,
  listAssignments,
  listSubmissionsForStudent,
  recordPlaygroundSubmission,
} from '@/lib/clubStore';
import {
  TASK1_BOILERPLATE_PYTHON,
  evaluatePythonLineFollower,
} from '@/lib/lineFollowerEngine';
import { isMongoConfigured } from '@/lib/mongodb';
import { getServerStudentSession } from '@/lib/studentAuth';

export const dynamic = 'force-dynamic';

const FALLBACK_TASK_META = {
  id: 'task-1-line-follower',
  taskNumber: 1,
  playgroundId: 'line-follower-pid' as const,
  title: 'Autonomous Line Follower Bot (PID)',
  moduleKey: 'Control Systems',
  taskMode: 'individual' as const,
  submissionFormat: 'playground' as const,
  description:
    'Program the 5-sensor differential-drive PID controller in Python inside ROBOLUTION Playground to navigate the official track from Start T-bar to Finish T-bar.',
  dueDate: '',
  maxMarks: 100,
  resourceUrl: '/instructions',
  published: true,
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const requestedTaskId = url.searchParams.get('taskId')?.trim() || '';

  const session = await getServerStudentSession();

  if (!isMongoConfigured()) {
    return NextResponse.json(
      {
        authenticated: Boolean(session),
        task: FALLBACK_TASK_META,
        submission: null,
        boilerplate: TASK1_BOILERPLATE_PYTHON,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    let task = null;
    if (requestedTaskId) {
      const all = await listAssignments({ includeUnpublished: false });
      task = all.find((t) => t.id === requestedTaskId) ?? null;
    }
    if (!task) {
      task = await getPlaygroundTask('line-follower-pid');
    }

    if (!session) {
      return NextResponse.json(
        {
          authenticated: false,
          task: task ?? FALLBACK_TASK_META,
          submission: null,
          boilerplate: TASK1_BOILERPLATE_PYTHON,
        },
        { status: 200, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const [student, team] = await Promise.all([
      getStudentByEmail(session.email),
      getTeamForStudent(session.email),
    ]);

    const resolvedTask = task ?? FALLBACK_TASK_META;
    const submissions = await listSubmissionsForStudent(
      session.email,
      team?.id ?? student?.teamId ?? null
    );
    const submission =
      submissions.find((s) => s.assignmentId === resolvedTask.id) ?? null;

    return NextResponse.json(
      {
        authenticated: true,
        student: student
          ? { name: student.name, roll: student.roll, batch: student.batch, email: student.email }
          : null,
        task: resolvedTask,
        submission,
        boilerplate: TASK1_BOILERPLATE_PYTHON,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { error: 'Unable to load playground configuration.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }

  let body: { taskId?: unknown; code?: unknown; mode?: unknown };
  try {
    body = (await request.json()) as {
      taskId?: unknown;
      code?: unknown;
      mode?: unknown;
    };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const code = typeof body.code === 'string' ? body.code : '';
  const mode = body.mode === 'submit' ? 'submit' : 'dry';
  const requestedTaskId =
    typeof body.taskId === 'string' ? body.taskId.trim() : '';

  if (!code.trim()) {
    return NextResponse.json(
      { error: 'Write your Python controller code before running evaluation.' },
      { status: 400 }
    );
  }
  if (code.length > 16000) {
    return NextResponse.json(
      { error: 'Python source exceeds the 16 KB limit.' },
      { status: 400 }
    );
  }

  // Always run deterministic server-side evaluation
  const evaluation = evaluatePythonLineFollower(code);

  if (mode === 'dry') {
    return NextResponse.json(
      { ok: evaluation.ok, mode: 'dry', evaluation },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  // Submit & record scored attempt
  const session = await getServerStudentSession();
  if (!session) {
    return NextResponse.json(
      {
        error: 'Sign in with your BIT Mesra cadet account to submit and record your score.',
        evaluation,
      },
      { status: 401 }
    );
  }

  if (evaluation.compileError) {
    return NextResponse.json(
      {
        error: `Fix the syntax error before submitting (no attempt consumed): ${evaluation.compileError}`,
        evaluation,
      },
      { status: 400 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { error: 'Submission service is currently unavailable.', evaluation },
      { status: 503 }
    );
  }

  try {
    const student = await getStudentByEmail(session.email);
    if (!student) {
      return NextResponse.json(
        { error: 'Cadet profile not found. Please sign in again.' },
        { status: 404 }
      );
    }

    let taskId = requestedTaskId;
    if (!taskId || taskId === FALLBACK_TASK_META.id) {
      const task = await getPlaygroundTask('line-follower-pid');
      if (!task) {
        return NextResponse.json(
          { error: 'Task 1 is not active right now.' },
          { status: 404 }
        );
      }
      taskId = task.id;
    }

    const submission = await recordPlaygroundSubmission({
      assignmentId: taskId,
      student,
      code,
      evalResult: evaluation,
    });

    return NextResponse.json(
      { ok: true, mode: 'submit', evaluation, submission },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to save submission.';
    return NextResponse.json({ error: message, evaluation }, { status: 400 });
  }
}
