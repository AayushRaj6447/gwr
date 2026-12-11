import { NextResponse } from 'next/server';
import { getStudentByEmail } from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';
import { getServerStudentSession, isGoogleOAuthConfigured } from '@/lib/studentAuth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const oauthConfigured = isGoogleOAuthConfigured();
  const mongoConfigured = isMongoConfigured();
  const session = await getServerStudentSession();

  if (!session || !mongoConfigured) {
    return NextResponse.json(
      { student: null, oauthConfigured, mongoConfigured },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const student = await getStudentByEmail(session.email);
    return NextResponse.json(
      { student, oauthConfigured, mongoConfigured },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { student: null, oauthConfigured, mongoConfigured, error: 'Database unavailable.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
