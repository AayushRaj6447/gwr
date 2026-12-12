import { getServerAdminSession } from './adminAuth';
import { getStudentByEmail, getTeamForStudent } from './clubStore';
import { parseBitMesraEmail } from './clubTypes';
import type { ForumActor } from './forumStore';
import { getServerStudentSession } from './studentAuth';

/**
 * Resolves the authenticated Doubt Forum actor from either an active Admin/Co-Admin session
 * or a signed-in BIT Mesra student session.
 */
export async function resolveForumActor(): Promise<{ actor: ForumActor; isAdmin: boolean } | null> {
  const admin = await getServerAdminSession();
  if (admin) {
    const parsed = admin.email ? parseBitMesraEmail(admin.email) : null;
    return {
      isAdmin: true,
      actor: {
        email: admin.email ?? admin.sub,
        roll: parsed?.roll ?? (admin.role === 'superadmin' ? 'SUPER' : 'COADM'),
        batch: parsed?.batch ?? '',
        name:
          admin.role === 'superadmin'
            ? `Super Admin (${admin.sub})`
            : `Co-Admin (${parsed?.roll ?? admin.sub})`,
        avatarUrl: '',
        role: admin.role,
        teamId: null,
      },
    };
  }

  const studentSession = await getServerStudentSession();
  if (!studentSession) return null;

  const [student, team] = await Promise.all([
    getStudentByEmail(studentSession.email),
    getTeamForStudent(studentSession.email),
  ]);
  if (!student) return null;

  return {
    isAdmin: false,
    actor: {
      email: student.email,
      roll: student.roll,
      batch: student.batch,
      name: student.name,
      avatarUrl: student.avatarUrl,
      role: 'student',
      teamId: team?.id ?? student.teamId ?? null,
    },
  };
}
