import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { canManagePolicyRadar } from '@/core/security/rbac';
import { createPolicySource, listPolicySources } from '@/modules/policy-radar/policy-radar.service';

const CreateSourceSchema = z.object({
  name: z.string().min(3),
  authority: z.string().min(2),
  sourceType: z.enum(['RSS', 'HTML']).default('RSS'),
  url: z.string().url(),
  keywords: z.string().optional(),
});

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (!canManagePolicyRadar(actor.role)) {
    return NextResponse.json({ error: 'Chỉ HR hoặc Giám đốc mới được xem nguồn Policy Radar' }, { status: 403 });
  }
  const sources = await listPolicySources();
  return NextResponse.json({ sources });
}

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const input = CreateSourceSchema.parse(await req.json());
    const created = await createPolicySource(actor, input);
    return NextResponse.json({ source: created }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền thêm nguồn' }, { status: 403 });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể thêm nguồn chính sách' }, { status: 400 });
  }
}
