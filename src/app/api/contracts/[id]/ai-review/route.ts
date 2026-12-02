import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { runContractAiReview } from '@/modules/contracts/contract.service';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const review = await runContractAiReview(actor, id);
    return NextResponse.json({ review });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền truy cập' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi phân tích AI' }, { status: 500 });
  }
}
