import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { signOrRejectSalaryRequest } from '@/modules/salary-requests/salary-request.service';

const SignSalarySchema = z.object({
  decision: z.enum(['DEPT_HEAD_APPROVE', 'DIRECTOR_APPROVE', 'REJECT']),
  signatureImage: z.string().optional(),
  comment: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const input = SignSalarySchema.parse(await req.json());
    const result = await signOrRejectSalaryRequest(actor, id, {
      ...input,
      ipAddress: req.headers.get('x-forwarded-for') ?? '127.0.0.1',
      userAgent: req.headers.get('user-agent') ?? 'SmartContractAI-Web',
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Dữ liệu ký duyệt không hợp lệ' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json(
        { error: 'Bạn không có quyền ký duyệt bước này của tờ trình nâng lương' },
        { status: 403 },
      );
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy tờ trình nâng lương' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'HASH_MISMATCH') {
      return NextResponse.json(
        { error: 'Cảnh báo bảo mật: SHA-256 tờ trình không khớp với bản đã lưu!' },
        { status: 409 },
      );
    }
    if (
      error instanceof Error &&
      (error.message === 'INVALID_STATE' || error.message === 'DEPT_HEAD_SIGNATURE_REQUIRED')
    ) {
      return NextResponse.json(
        {
          error:
            error.message === 'DEPT_HEAD_SIGNATURE_REQUIRED'
              ? 'Cần chữ ký của Trưởng bộ phận trước khi Giám đốc ký duyệt'
              : 'Trạng thái tờ trình không hợp lệ cho bước ký này',
        },
        { status: 409 },
      );
    }
    if (error instanceof Error && error.message === 'SIGNATURE_REQUIRED') {
      return NextResponse.json({ error: 'Vui lòng vẽ hoặc chọn chữ ký điện tử' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể ký duyệt tờ trình nâng lương' }, { status: 500 });
  }
}
