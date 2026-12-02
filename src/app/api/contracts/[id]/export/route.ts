import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { exportContractDocument } from '@/modules/contracts/contract-export.service';

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;
  const { searchParams } = new URL(req.url);
  const format = searchParams.get('format') === 'docx' ? 'docx' : 'pdf';

  try {
    const file = await exportContractDocument(actor, id, format);
    return new NextResponse(new Uint8Array(file.buffer), {
      headers: {
        'Content-Type': file.contentType,
        'Content-Disposition': `attachment; filename="${file.filename}"`,
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền tải hợp đồng này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Không thể xuất tài liệu' }, { status: 500 });
  }
}
