import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { submitContractToDirector } from '@/modules/contracts/contract.service';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const contract = await submitContractToDirector(actor, id);
    return NextResponse.json({ contract });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ HR mới có quyền trình duyệt' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'LOCKED') {
      return NextResponse.json({ error: 'Hợp đồng không ở trạng thái Nháp' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Lỗi trình ký' }, { status: 500 });
  }
}
