import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { getSalaryRequestForActor } from '@/modules/salary-requests/salary-request.service';

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const salaryRequest = await getSalaryRequestForActor(actor, id);
    if (!salaryRequest) {
      return NextResponse.json({ error: 'Không tìm thấy tờ trình nâng lương' }, { status: 404 });
    }
    return NextResponse.json({ salaryRequest });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền xem tờ trình này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi tải tờ trình nâng lương' }, { status: 500 });
  }
}
