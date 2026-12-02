import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { canManagePolicyRadar } from '@/core/security/rbac';
import { listPolicyUpdates, updatePolicyReviewStatus } from '@/modules/policy-radar/policy-radar.service';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canManagePolicyRadar(actor.role)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const updates = await listPolicyUpdates();
  return NextResponse.json({ updates });
}

const PatchStatusSchema = z.object({
  id: z.string().min(1),
  reviewStatus: z.enum(['NEW', 'ACKNOWLEDGED', 'APPLIED_TO_TEMPLATE']),
});

export async function PATCH(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = PatchStatusSchema.parse(await req.json());
    const updated = await updatePolicyReviewStatus(actor, body.id, body.reviewStatus);
    return NextResponse.json({ update: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Không thể cập nhật trạng thái bản tin' }, { status: 400 });
  }
}
