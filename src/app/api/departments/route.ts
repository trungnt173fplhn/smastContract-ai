import { NextResponse } from 'next/server';
import { prisma } from '@/core/db/prisma';
import { getCurrentActor } from '@/core/security/auth';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const departments = await prisma.department.findMany({
    orderBy: { name: 'asc' },
  });
  return NextResponse.json({ departments });
}
