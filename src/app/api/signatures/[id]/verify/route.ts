import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { verifySignatureIntegrity } from '@/modules/signatures/signature.service';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  try {
    const result = await verifySignatureIntegrity(actor, id);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy chữ ký' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền xác minh' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi xác minh chữ ký' }, { status: 500 });
  }
}
