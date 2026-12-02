import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { deleteTemplate, updateTemplate } from '@/modules/templates/template.service';

const UpdateTemplateSchema = z.object({
  name: z.string().min(3).optional(),
  description: z.string().optional(),
  defaultWorkLocation: z.string().optional(),
  defaultWorkingHours: z.string().optional(),
  defaultBaseSalary: z.number().int().positive().optional(),
  defaultAllowance: z.number().int().min(0).optional(),
  clauses: z.array(z.object({ id: z.string(), title: z.string(), content: z.string() })).optional(),
  isActive: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  policyUpdateId: z.string().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    const input = UpdateTemplateSchema.parse(await req.json());
    const updated = await updateTemplate(actor, id, input);
    return NextResponse.json({ template: updated });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ HR mới có quyền sửa mẫu hợp đồng' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy mẫu hợp đồng' }, { status: 404 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể cập nhật mẫu hợp đồng' }, { status: 500 });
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
    await deleteTemplate(actor, id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ HR mới có quyền xóa mẫu' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Không thể xóa mẫu hợp đồng' }, { status: 500 });
  }
}
