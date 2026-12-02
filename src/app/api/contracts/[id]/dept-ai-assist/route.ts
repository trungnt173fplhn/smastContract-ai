import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { getDeptHeadRenewalAssist } from '@/modules/contracts/contract-copilot.service';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'DEPT_HEAD') {
    return NextResponse.json(
      { error: 'Chỉ Trưởng bộ phận mới dùng trợ lý đánh giá tái ký phòng ban' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const assist = await getDeptHeadRenewalAssist(actor, id);
    return NextResponse.json({ assist });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không thuộc phạm vi phòng ban của bạn' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi trợ lý AI Trưởng bộ phận' }, { status: 500 });
  }
}
