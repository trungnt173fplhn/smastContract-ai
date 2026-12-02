import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import {
  createContractForEmployee,
  listContractsForActor,
} from '@/modules/contracts/contract.service';

const CreateContractSchema = z.object({
  employeeId: z.string().min(1),
  templateId: z.string().nullable().optional(),
  title: z.string().min(4),
  contractType: z.enum([
    'PROBATION',
    'FIXED_TERM_12M',
    'FIXED_TERM_24M',
    'INDEFINITE',
    'SALARY_INCREASE',
    'ADDENDUM',
  ]),
  position: z.string().min(2),
  workLocation: z.string().min(2).default('TP. Hồ Chí Minh / Hybrid'),
  baseSalary: z.number().int().positive(),
  allowance: z.number().int().min(0).default(0),
  workingHours: z.string().default('08:30 - 17:30 (Thứ 2 - Thứ 6)'),
  startDate: z.string().min(1),
  endDate: z.string().nullable().optional(),
  clauses: z
    .array(z.object({ id: z.string(), title: z.string().min(1), content: z.string().min(1) }))
    .optional(),
  notes: z.string().nullable().optional(),
  submitToDirector: z.boolean().default(false),
});

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const contracts = await listContractsForActor(actor);
  return NextResponse.json({ contracts });
}

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json({ error: 'Chỉ Nhân sự (HR) mới có quyền tạo hợp đồng' }, { status: 403 });
  }

  try {
    const input = CreateContractSchema.parse(await req.json());
    const contract = await createContractForEmployee(actor, input);
    return NextResponse.json({ contract }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ Nhân sự (HR) mới có quyền tạo hợp đồng' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'EMPLOYEE_NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ nhân sự' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Không thể tạo hợp đồng' }, { status: 500 });
  }
}
