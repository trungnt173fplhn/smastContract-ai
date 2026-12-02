import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import {
  getContractDetailForActor,
  updateDraftContract,
} from '@/modules/contracts/contract.service';

const UpdateContractSchema = z.object({
  title: z.string().min(4).optional(),
  contractType: z
    .enum([
      'PROBATION',
      'FIXED_TERM_12M',
      'FIXED_TERM_24M',
      'INDEFINITE',
      'SALARY_INCREASE',
      'ADDENDUM',
    ])
    .optional(),
  position: z.string().min(2).optional(),
  workLocation: z.string().min(2).optional(),
  baseSalary: z.number().int().positive().optional(),
  allowance: z.number().int().min(0).optional(),
  workingHours: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().nullable().optional(),
  clauses: z
    .array(z.object({ id: z.string(), title: z.string().min(1), content: z.string().min(1) }))
    .optional(),
  notes: z.string().nullable().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const contract = await getContractDetailForActor(actor, id);
    if (!contract) return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    return NextResponse.json({ contract });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Bạn không có quyền truy cập hợp đồng này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi tải hợp đồng' }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const input = UpdateContractSchema.parse(await req.json());
    const contract = await updateDraftContract(actor, id, input);
    return NextResponse.json({ contract });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ HR mới có quyền chỉnh sửa hợp đồng' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'LOCKED') {
      return NextResponse.json(
        { error: 'Hợp đồng đã khóa pháp lý. Vui lòng dùng chức năng Gia hạn / Tạo phiên bản mới.' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: 'Không thể cập nhật hợp đồng' }, { status: 500 });
  }
}
