import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { getEmployeePlainDigest } from '@/modules/contracts/contract-copilot.service';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    const digest = await getEmployeePlainDigest(actor, id);
    return NextResponse.json({ digest });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền truy cập hợp đồng này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi tóm tắt quyền lợi hợp đồng' }, { status: 500 });
  }
}
