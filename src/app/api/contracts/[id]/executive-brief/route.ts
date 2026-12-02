import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { getContractExecutiveBrief } from '@/modules/contracts/contract-copilot.service';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    const brief = await getContractExecutiveBrief(actor, id);
    return NextResponse.json({ brief });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền truy cập hợp đồng này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi tạo tóm tắt điều hành AI' }, { status: 500 });
  }
}
