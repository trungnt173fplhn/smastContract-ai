import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { deletePolicySource, updatePolicySource } from '@/modules/policy-radar/policy-radar.service';

const UpdateSourceSchema = z.object({
  name: z.string().min(3).optional(),
  authority: z.string().min(2).optional(),
  sourceType: z.enum(['RSS', 'HTML']).optional(),
  url: z.string().url().optional(),
  keywords: z.string().optional(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const input = UpdateSourceSchema.parse(await req.json());
    const updated = await updatePolicySource(actor, id, input);
    return NextResponse.json({ source: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền cập nhật nguồn' }, { status: 403 });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể cập nhật nguồn' }, { status: 500 });
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    await deletePolicySource(actor, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền xóa nguồn' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Không thể xóa nguồn' }, { status: 500 });
  }
}
