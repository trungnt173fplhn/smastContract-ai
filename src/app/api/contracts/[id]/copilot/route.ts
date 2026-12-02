import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { queryContractCopilot } from '@/modules/contracts/contract-copilot.service';

const CopilotSchema = z.object({
  question: z.string().min(3, 'Vui lòng nhập câu hỏi cụ thể hơn').max(500),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(1000),
      }),
    )
    .max(10)
    .optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    const input = CopilotSchema.parse(await req.json());
    const result = await queryContractCopilot(actor, id, input.question, input.history);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Câu hỏi không hợp lệ' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền truy cập hợp đồng này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi Smart Contract Copilot' }, { status: 500 });
  }
}
