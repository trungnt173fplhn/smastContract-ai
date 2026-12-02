import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { createTemplate, listTemplates } from '@/modules/templates/template.service';

const CreateTemplateSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(3),
  contractType: z.enum([
    'PROBATION',
    'FIXED_TERM_12M',
    'FIXED_TERM_24M',
    'INDEFINITE',
    'SALARY_INCREASE',
    'ADDENDUM',
  ]),
  description: z.string().min(3),
  defaultWorkLocation: z.string().default('TP. Hồ Chí Minh / Hybrid'),
  defaultWorkingHours: z.string().default('08:30 - 17:30 (Thứ 2 - Thứ 6)'),
  defaultBaseSalary: z.number().int().positive(),
  defaultAllowance: z.number().int().min(0).default(0),
  clauses: z.array(z.object({ id: z.string(), title: z.string(), content: z.string() })).min(1),
  isDefault: z.boolean().optional(),
});

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const templates = await listTemplates();
  return NextResponse.json({ templates });
}

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json({ error: 'Chỉ HR mới có quyền tạo mẫu hợp đồng' }, { status: 403 });
  }

  try {
    const input = CreateTemplateSchema.parse(await req.json());
    const created = await createTemplate(actor, input);
    return NextResponse.json({ template: created }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Chỉ HR mới có quyền tạo mẫu hợp đồng' }, { status: 403 });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể tạo mẫu hợp đồng (trùng mã hoặc lỗi hệ thống)' }, { status: 400 });
  }
}
