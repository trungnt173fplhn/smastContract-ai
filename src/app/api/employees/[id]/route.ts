import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/core/db/prisma';
import { getCurrentActor } from '@/core/security/auth';
import { sanitizeEmployeeForActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { getEmployeeDetailForActor } from '@/modules/employees/employee.service';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';

const UpdateEmployeeSchema = z.object({
  fullName: z.string().min(2).optional(),
  phone: z.string().min(8).optional(),
  position: z.string().min(2).optional(),
  nationalId: z.string().min(9).optional(),
  taxCode: z.string().optional().nullable(),
  bankName: z.string().min(2).optional(),
  bankAccount: z.string().min(6).optional(),
  address: z.string().min(4).optional(),
  dateOfBirth: z.string().optional().nullable(),
  emergencyContactName: z.string().optional().nullable(),
  emergencyContactPhone: z.string().optional().nullable(),
  submitForContract: z.boolean().optional(),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await context.params;

  try {
    const employee = await getEmployeeDetailForActor(actor, id);
    if (!employee) return NextResponse.json({ error: 'Không tìm thấy nhân sự' }, { status: 404 });
    return NextResponse.json({ employee });
  } catch (error) {
    if (error instanceof Error && error.message === 'FORBIDDEN') {
      return NextResponse.json({ error: 'Không có quyền truy cập hồ sơ này' }, { status: 403 });
    }
    return NextResponse.json({ error: 'Lỗi tải hồ sơ' }, { status: 500 });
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
    const employee = await prisma.employeeProfile.findUnique({
      where: { id },
      include: { department: true },
    });
    if (!employee) return NextResponse.json({ error: 'Không tìm thấy nhân sự' }, { status: 404 });

    const isOwner = employee.userId === actor.id || actor.employeeProfileId === employee.id;
    if (actor.role !== 'HR' && !(actor.role === 'EMPLOYEE' && isOwner)) {
      return NextResponse.json({ error: 'Không có quyền chỉnh sửa hồ sơ này' }, { status: 403 });
    }

    const input = UpdateEmployeeSchema.parse(await req.json());
    const shouldNotifyHr =
      Boolean(input.submitForContract) && employee.onboardingStatus === 'PENDING_PROFILE';

    const updated = await prisma.employeeProfile.update({
      where: { id },
      data: {
        ...(input.fullName ? { fullName: input.fullName } : {}),
        ...(input.phone ? { phone: input.phone } : {}),
        ...(input.position ? { position: input.position } : {}),
        ...(input.nationalId ? { nationalId: input.nationalId } : {}),
        ...(input.taxCode !== undefined ? { taxCode: input.taxCode } : {}),
        ...(input.bankName ? { bankName: input.bankName } : {}),
        ...(input.bankAccount ? { bankAccount: input.bankAccount } : {}),
        ...(input.address ? { address: input.address } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: input.dateOfBirth } : {}),
        ...(input.emergencyContactName !== undefined
          ? { emergencyContactName: input.emergencyContactName }
          : {}),
        ...(input.emergencyContactPhone !== undefined
          ? { emergencyContactPhone: input.emergencyContactPhone }
          : {}),
        ...(shouldNotifyHr
          ? { onboardingStatus: 'SUBMITTED_FOR_CONTRACT', profileSubmittedAt: new Date() }
          : {}),
      },
      include: { department: true },
    });

    if (shouldNotifyHr) {
      await createDeduplicatedNotification({
        recipientRole: 'HR',
        type: 'NEW_EMPLOYEE',
        title: `Nhân sự mới hoàn tất hồ sơ: ${updated.fullName}`,
        message: `${updated.fullName} (${updated.position} - ${updated.department.name}) vừa hoàn tất khai báo hồ sơ. Vui lòng tạo hợp đồng lao động.`,
        actionUrl: `/contracts/new?employeeId=${updated.id}`,
        dedupeKey: `NEW_EMPLOYEE:${updated.id}`,
      });
    }

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: shouldNotifyHr ? 'EMPLOYEE_PROFILE_SUBMITTED_FOR_CONTRACT' : 'EMPLOYEE_PROFILE_UPDATED',
      entityType: 'EmployeeProfile',
      entityId: updated.id,
      details: { employeeCode: updated.employeeCode, notifiedHr: shouldNotifyHr },
    });

    return NextResponse.json({ employee: sanitizeEmployeeForActor(actor, updated) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Không thể cập nhật hồ sơ' }, { status: 500 });
  }
}
