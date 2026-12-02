import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { signOrRejectContract } from '@/modules/contracts/contract.service';

const SignSchema = z.object({
  decision: z.enum(['APPROVE_AND_SIGN', 'REJECT', 'EMPLOYEE_SIGN']),
  signatureImage: z.string().optional(),
  comment: z.string().optional(),
  activateImmediately: z.boolean().optional().default(false),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const input = SignSchema.parse(await req.json());
    const result = await signOrRejectContract(actor, id, {
      ...input,
      ipAddress: req.headers.get('x-forwarded-for') ?? '127.0.0.1',
      userAgent: req.headers.get('user-agent') ?? 'SmartContractAI-Web',
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền ký số hoặc phê duyệt' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'HASH_MISMATCH') {
      return NextResponse.json(
        { error: 'Cảnh báo bảo mật: SHA-256 hợp đồng không khớp với bản snapshot đã khóa!' },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === 'INVALID_STATE') {
      return NextResponse.json({ error: 'Trạng thái hợp đồng không hợp lệ để ký' }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'SIGNATURE_REQUIRED') {
      return NextResponse.json({ error: 'Vui lòng vẽ hoặc chọn chữ ký điện tử' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể thực hiện ký số' }, { status: 500 });
  }
}
