import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { exportEmployeesRosterXlsx } from '@/modules/employees/employee.service';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const buffer = await exportEmployeesRosterXlsx(actor);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="smart-contract-ai-nhan-su-hop-dong.xlsx"',
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json(
        { error: 'Chỉ HR hoặc Giám đốc mới có quyền xuất danh sách nhân sự' },
        { status: 403 },
      );
    }
    return NextResponse.json({ error: 'Không thể xuất file Excel' }, { status: 500 });
  }
}
