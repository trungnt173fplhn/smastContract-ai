import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { getContractRedlineSuggestions } from '@/modules/contracts/contract-copilot.service';

const RedlineSchema = z.object({
  instruction: z.string().max(400).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json(
      { error: 'Chỉ Nhân sự (HR) mới có quyền đề xuất chỉnh sửa điều khoản AI' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const body = await req.json().catch(() => ({}));
    const input = RedlineSchema.parse(body);
    const result = await getContractRedlineSuggestions(actor, id, input.instruction);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Yêu cầu không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Lỗi gợi ý chỉnh sửa AI' }, { status: 500 });
  }
}
