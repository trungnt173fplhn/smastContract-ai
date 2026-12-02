import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import {
  createEmployeeOnboarding,
  listEmployeesForActor,
} from '@/modules/employees/employee.service';

const CreateEmployeeSchema = z.object({
  fullName: z.string().min(2, 'Vui lòng nhập họ và tên'),
  email: z.string().email('Email không hợp lệ'),
  phone: z.string().min(8, 'Số điện thoại không hợp lệ'),
  departmentId: z.string().min(1),
  position: z.string().min(2),
  employmentType: z.enum(['PROBATION', 'FULL_TIME', 'PART_TIME', 'CONTRACTOR']).default('PROBATION'),
  nationalId: z.string().min(9, 'Số CCCD/CMND tối thiểu 9 ký tự'),
  taxCode: z.string().optional().nullable(),
  bankName: z.string().min(2, 'Vui lòng nhập tên ngân hàng'),
  bankAccount: z.string().min(6, 'Số tài khoản ngân hàng không hợp lệ'),
  address: z.string().min(4, 'Vui lòng nhập địa chỉ liên hệ'),
  dateOfBirth: z.string().optional().nullable(),
  emergencyContactName: z.string().optional().nullable(),
  emergencyContactPhone: z.string().optional().nullable(),
  submitForContract: z.boolean().default(true),
});

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const employees = await listEmployeesForActor(actor);
  return NextResponse.json({ employees });
}

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const input = CreateEmployeeSchema.parse(await req.json());
    const employee = await createEmployeeOnboarding(actor, input);
    return NextResponse.json({ employee }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Dữ liệu khai báo chưa hợp lệ' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json(
        { error: 'Chỉ Nhân viên tự khai báo hoặc HR mới có quyền tạo hồ sơ nhân sự mới' },
        { status: 403 },
      );
    }
    if (error instanceof Error && error.message === 'DEPARTMENT_NOT_FOUND') {
      return NextResponse.json({ error: 'Phòng ban không tồn tại' }, { status: 404 });
    }
    if (error instanceof Error && error.message === 'DUPLICATE_EMAIL') {
      return NextResponse.json(
        { error: 'Email nhân sự này đã tồn tại trong hệ thống' },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: 'Không thể tạo hồ sơ nhân sự' }, { status: 500 });
  }
}
