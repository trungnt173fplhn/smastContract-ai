import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import {
  createSalaryRequest,
  listSalaryRequestsForActor,
} from '@/modules/salary-requests/salary-request.service';

const CreateSalaryRequestSchema = z.object({
  employeeId: z.string().min(1),
  proposedBaseSalary: z.number().int().positive(),
  proposedAllowance: z.number().int().min(0).default(0),
  proposedPosition: z.string().min(2).optional(),
  effectiveDate: z.string().min(1),
  reason: z.string().min(5, 'Vui lòng nhập lý do/cơ sở KPI nâng lương tối thiểu 5 ký tự'),
  signatureImage: z.string().optional(),
});

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const salaryRequests = await listSalaryRequestsForActor(actor);
  return NextResponse.json({ salaryRequests });
}

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR' && actor.role !== 'DEPT_HEAD') {
    return NextResponse.json(
      { error: 'Chỉ HR hoặc Trưởng bộ phận mới có quyền lập tờ trình nâng lương' },
      { status: 403 },
    );
  }

  try {
    const input = CreateSalaryRequestSchema.parse(await req.json());
    const salaryRequest = await createSalaryRequest(actor, {
      ...input,
      ipAddress: req.headers.get('x-forwarded-for') ?? '127.0.0.1',
      userAgent: req.headers.get('user-agent') ?? 'SmartContractAI-Web',
    });
    return NextResponse.json({ salaryRequest }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Dữ liệu tờ trình không hợp lệ' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json(
        { error: 'Không có quyền lập đề xuất cho nhân sự ngoài phòng ban' },
        { status: 403 },
      );
    }
    if (error instanceof Error && error.message === 'EMPLOYEE_NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ nhân sự' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Không thể tạo tờ trình nâng lương' }, { status: 500 });
  }
}
