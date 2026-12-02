import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { queryRoleScopedDashboardAi } from '@/modules/dashboard/dashboard-ai.service';

const DashboardAnalystSchema = z.object({
  question: z.string().min(3, 'Vui lòng nhập câu hỏi cụ thể hơn').max(400),
});

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const input = DashboardAnalystSchema.parse(await req.json());
    const result = await queryRoleScopedDashboardAi(actor, input.question);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Câu hỏi không hợp lệ' },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: 'Lỗi trợ lý AI Dashboard' }, { status: 500 });
  }
}
