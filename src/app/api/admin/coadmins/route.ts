import { NextResponse } from 'next/server';
import { getRequestIp, getServerAdminSession, verifySameOrigin } from '@/lib/adminAuth';
import {
  addOrActivateCoAdmin,
  listCoAdmins,
  logAdminAction,
  removeCoAdmin,
  setCoAdminActiveByEmailOrId,
} from '@/lib/clubStore';
import { isMongoConfigured } from '@/lib/mongodb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  try {
    const coadmins = await listCoAdmins();
    return NextResponse.json(
      { coadmins, mongoConfigured: isMongoConfigured() },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to load co-admins.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (session.role !== 'superadmin') {
    return NextResponse.json(
      { error: 'Only the Super Admin can add Co-Admins.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: { email?: unknown; name?: unknown };
  try {
    body = (await request.json()) as { email?: unknown; name?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const email = typeof body.email === 'string' ? body.email.trim() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : undefined;

  try {
    const coadmin = await addOrActivateCoAdmin({
      email,
      name,
      addedBy: session.sub,
    });
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'COADMIN_ADDED',
      target: coadmin.email,
      details: `Added Co-Admin ${coadmin.name} (Roll ${coadmin.roll})`,
      ip: getRequestIp(request),
    });
    const coadmins = await listCoAdmins();
    return NextResponse.json({ ok: true, coadmin, coadmins }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to add co-admin.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (session.role !== 'superadmin') {
    return NextResponse.json(
      { error: 'Only the Super Admin can manage Co-Admins.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  let body: { id?: unknown; active?: unknown };
  try {
    body = (await request.json()) as { id?: unknown; active?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const id = typeof body.id === 'string' ? body.id.trim() : '';
  const active = typeof body.active === 'boolean' ? body.active : true;
  if (!id) {
    return NextResponse.json({ error: 'Co-Admin id is required.' }, { status: 400 });
  }

  try {
    const coadmin = await setCoAdminActiveByEmailOrId({
      idOrEmail: id,
      active,
      actor: session.sub,
    });
    if (!coadmin) {
      return NextResponse.json({ error: 'Co-Admin not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'COADMIN_STATUS_CHANGED',
      target: coadmin.email,
      details: `Set status to ${coadmin.active ? 'Active' : 'Revoked'}`,
      ip: getRequestIp(request),
    });
    const coadmins = await listCoAdmins();
    return NextResponse.json({ ok: true, coadmin, coadmins }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to update co-admin.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden origin.' }, { status: 403 });
  }
  const session = await getServerAdminSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }
  if (session.role !== 'superadmin') {
    return NextResponse.json(
      { error: 'Only the Super Admin can remove Co-Admins.' },
      { status: 403 }
    );
  }
  if (!isMongoConfigured()) {
    return NextResponse.json({ error: 'MONGODB_URI is not configured.' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id')?.trim() ?? '';
  if (!id) {
    return NextResponse.json({ error: 'Co-Admin id is required.' }, { status: 400 });
  }

  try {
    const removed = await removeCoAdmin(id);
    if (!removed) {
      return NextResponse.json({ error: 'Co-Admin not found.' }, { status: 404 });
    }
    await logAdminAction({
      actor: session.sub,
      actorRole: session.role,
      action: 'COADMIN_REMOVED',
      target: id,
      details: 'Removed or revoked Co-Admin access',
      ip: getRequestIp(request),
    });
    const coadmins = await listCoAdmins();
    return NextResponse.json({ ok: true, coadmins }, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to remove co-admin.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
