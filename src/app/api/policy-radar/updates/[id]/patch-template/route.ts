import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { generateOrApplyTemplatePatchFromPolicy } from '@/modules/policy-radar/policy-action.service';

const PatchTemplateSchema = z.object({
  templateId: z.string().min(1),
  apply: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json(
      { error: 'Chỉ Nhân sự (HR) mới có quyền cập nhật mẫu hợp đồng từ chính sách' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const input = PatchTemplateSchema.parse(await req.json());
    const result = await generateOrApplyTemplatePatchFromPolicy(actor, {
      policyUpdateId: id,
      templateId: input.templateId,
      apply: input.apply,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Thiếu templateId hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy bản tin hoặc mẫu hợp đồng' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Lỗi tạo/áp dụng bản vá Mẫu Hợp đồng' }, { status: 500 });
  }
}
