import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { processRenewalAction } from '@/modules/contracts/contract-renewal.service';

const RenewalActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('DEPT_HEAD_REVIEW'),
    decision: z.enum(['APPROVE_RENEWAL', 'RECOMMEND_TERMINATION']),
    note: z.string().min(2, 'Vui lòng nhập nhận xét đánh giá'),
  }),
  z.object({
    action: z.literal('EMPLOYEE_RESPONSE'),
    response: z.enum(['AGREE_RENEWAL', 'DECLINE_RENEWAL', 'REQUEST_DISCUSSION']),
    note: z.string().optional().default(''),
  }),
  z.object({
    action: z.literal('HR_RENEW_WITH_EDITS'),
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
    workLocation: z.string().min(2),
    baseSalary: z.number().int().positive(),
    allowance: z.number().int().min(0),
    workingHours: z.string().min(2),
    startDate: z.string().min(1),
    endDate: z.string().nullable().optional(),
    clauses: z
      .array(z.object({ id: z.string(), title: z.string().min(1), content: z.string().min(1) }))
      .optional(),
    notes: z.string().nullable().optional(),
    submitToDirector: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('HR_CONFIRM_TERMINATION'),
    note: z.string().optional().default('Xác nhận chấm dứt hợp đồng theo đánh giá.'),
  }),
]);

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const payload = RenewalActionSchema.parse(await req.json());
    const result = await processRenewalAction(actor, id, payload);
    return NextResponse.json(
      result,
      { status: payload.action === 'HR_RENEW_WITH_EDITS' ? 201 : 200 },
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền thực hiện thao tác này' }, { status: 403 });
    }
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hợp đồng' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'INVALID_STATE') {
      return NextResponse.json(
        { error: 'Chỉ hợp đồng đang hiệu lực hoặc sắp hết hạn mới thực hiện được gia hạn' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: 'Không thể xử lý gia hạn hợp đồng' }, { status: 500 });
  }
}
