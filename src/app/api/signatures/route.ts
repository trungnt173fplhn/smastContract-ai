import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { listSigningHistory } from '@/modules/signatures/signature.service';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const records = await listSigningHistory(actor);
  return NextResponse.json({ records });
}
