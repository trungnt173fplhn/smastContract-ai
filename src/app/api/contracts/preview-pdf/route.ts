import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { previewDraftContractPdf } from '@/modules/contracts/contract-export.service';

const PreviewPdfSchema = z.object({
  employeeId: z.string().min(1),
  salaryRequestId: z.string().nullable().optional(),
  title: z.string().min(2),
  contractType: z.enum([
    'PROBATION',
    'FIXED_TERM_12M',
    'FIXED_TERM_24M',
    'INDEFINITE',
    'SALARY_INCREASE',
    'ADDENDUM',
  ]),
  position: z.string().min(1),
  workLocation: z.string().min(1).default('TP. Hồ Chí Minh / Hybrid'),
  baseSalary: z.number().int().positive(),
  allowance: z.number().int().min(0).default(0),
  workingHours: z.string().default('08:30 - 17:30 (Thứ 2 - Thứ 6)'),
  startDate: z.string().min(1),
  endDate: z.string().nullable().optional(),
  clauses: z
    .array(z.object({ id: z.string(), title: z.string().min(1), content: z.string().min(1) }))
    .default([]),
  notes: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json(
      { error: 'Chỉ Nhân sự (HR) mới có quyền xem trước PDF bản nháp' },
      { status: 403 },
    );
  }

  try {
    const input = PreviewPdfSchema.parse(await req.json());
    const result = await previewDraftContractPdf(actor, input);
    return new NextResponse(new Uint8Array(result.buffer), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${result.filename}"`,
        'Cache-Control': 'no-store',
        'X-Preview-Sha256': result.previewSha256,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Thiếu thông tin để tạo bản xem trước PDF' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'EMPLOYEE_NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy hồ sơ nhân sự' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Không thể tạo bản xem trước PDF' }, { status: 500 });
  }
}
