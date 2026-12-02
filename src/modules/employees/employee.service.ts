import ExcelJS from 'exceljs';
import { prisma } from '@/core/db/prisma';
import {
  canAccessEmployeeRecord,
  sanitizeEmployeeForActor,
  type SessionActor,
} from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';
import { computeDaysUntilExpiry, getContractTypeLabel } from '@/modules/contracts/contract.domain';

export async function listEmployeesForActor(actor: SessionActor) {
  const where =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? {}
      : actor.role === 'DEPT_HEAD'
        ? { departmentId: actor.departmentId ?? '__NONE__' }
        : {
            OR: [
              { userId: actor.id },
              ...(actor.employeeProfileId ? [{ id: actor.employeeProfileId }] : []),
            ],
          };

  const employees = await prisma.employeeProfile.findMany({
    where,
    include: {
      department: true,
      contracts: {
        orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
        take: 1,
        select: { id: true, contractCode: true, status: true, version: true, endDate: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { employeeCode: 'asc' }],
  });

  return employees.map((emp) => sanitizeEmployeeForActor(actor, emp));
}

export async function getEmployeeDetailForActor(actor: SessionActor, id: string) {
  const employee = await prisma.employeeProfile.findUnique({
    where: { id },
    include: {
      department: true,
      contracts: {
        orderBy: [{ createdAt: 'desc' }, { version: 'desc' }],
        include: {
          signatures: {
            orderBy: { signedAt: 'asc' },
            select: {
              id: true,
              signerName: true,
              signerRole: true,
              verificationCode: true,
              signedAt: true,
            },
          },
        },
      },
    },
  });

  if (!employee) return null;
  if (!canAccessEmployeeRecord(actor, employee)) throw new Error('FORBIDDEN');

  return sanitizeEmployeeForActor(actor, employee);
}

export async function exportEmployeesRosterXlsx(actor: SessionActor) {
  if (actor.role !== 'HR' && actor.role !== 'DIRECTOR') {
    throw new Error('FORBIDDEN');
  }

  const employees = await prisma.employeeProfile.findMany({
    include: {
      department: true,
      contracts: {
        orderBy: [{ version: 'desc' }, { createdAt: 'desc' }],
        take: 1,
      },
    },
    orderBy: { employeeCode: 'asc' },
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('NhanSu_HopDong');

  sheet.columns = [
    { header: 'Mã NV', key: 'code', width: 14 },
    { header: 'Họ và tên', key: 'fullName', width: 24 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Phòng ban', key: 'department', width: 24 },
    { header: 'Chức danh', key: 'position', width: 26 },
    { header: 'Trạng thái Onboarding', key: 'onboardingStatus', width: 22 },
    { header: 'Mã HĐ mới nhất', key: 'contractCode', width: 18 },
    { header: 'Loại HĐ', key: 'contractType', width: 28 },
    { header: 'Trạng thái HĐ', key: 'contractStatus', width: 18 },
    { header: 'Ngày hết hạn', key: 'endDate', width: 15 },
    { header: 'Số ngày còn lại', key: 'daysRemaining', width: 16 },
    { header: 'Lương cơ bản (VND)', key: 'baseSalary', width: 20 },
  ];

  sheet.getRow(1).font = { bold: true };

  const now = new Date();
  for (const emp of employees) {
    const latest = emp.contracts[0];
    const days = latest ? computeDaysUntilExpiry(latest.endDate, now) : null;
    sheet.addRow({
      code: emp.employeeCode,
      fullName: emp.fullName,
      email: emp.email,
      department: emp.department.name,
      position: emp.position,
      onboardingStatus: emp.onboardingStatus,
      contractCode: latest ? `${latest.contractCode} (v${latest.version})` : 'Chưa tạo HĐ',
      contractType: latest ? getContractTypeLabel(latest.contractType) : '—',
      contractStatus: latest?.status ?? '—',
      endDate: latest?.endDate ? latest.endDate.toISOString().slice(0, 10) : 'Không thời hạn',
      daysRemaining: days ?? '—',
      baseSalary: latest?.baseSalary ?? 0,
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'HR_ROSTER_EXPORTED_XLSX',
    entityType: 'EmployeeProfile',
    entityId: 'ALL',
    details: { exportedRows: employees.length },
  });

  return Buffer.from(buffer);
}

export async function createEmployeeOnboarding(
  actor: SessionActor,
  input: {
    fullName: string;
    email: string;
    phone: string;
    departmentId: string;
    position: string;
    employmentType: 'PROBATION' | 'FULL_TIME' | 'PART_TIME' | 'CONTRACTOR';
    nationalId: string;
    taxCode?: string | null;
    bankName: string;
    bankAccount: string;
    address: string;
    dateOfBirth?: string | null;
    emergencyContactName?: string | null;
    emergencyContactPhone?: string | null;
    submitForContract: boolean;
  },
) {
  if (actor.role !== 'HR' && actor.role !== 'EMPLOYEE') {
    throw new Error('FORBIDDEN');
  }

  const dept = await prisma.department.findUnique({ where: { id: input.departmentId } });
  if (!dept) throw new Error('DEPARTMENT_NOT_FOUND');

  const existingEmail = await prisma.employeeProfile.findUnique({ where: { email: input.email } });
  if (existingEmail) throw new Error('DUPLICATE_EMAIL');

  const count = await prisma.employeeProfile.count();
  const employeeCode = `NV-${new Date().getFullYear()}-${String(count + 101).padStart(3, '0')}`;
  const onboardingStatus = input.submitForContract ? 'SUBMITTED_FOR_CONTRACT' : 'PENDING_PROFILE';

  const created = await prisma.employeeProfile.create({
    data: {
      employeeCode,
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      departmentId: input.departmentId,
      position: input.position,
      employmentType: input.employmentType,
      onboardingStatus,
      nationalId: input.nationalId,
      taxCode: input.taxCode ?? null,
      bankName: input.bankName,
      bankAccount: input.bankAccount,
      address: input.address,
      dateOfBirth: input.dateOfBirth ?? null,
      emergencyContactName: input.emergencyContactName ?? null,
      emergencyContactPhone: input.emergencyContactPhone ?? null,
      profileSubmittedAt: input.submitForContract ? new Date() : null,
    },
    include: { department: true },
  });

  if (input.submitForContract) {
    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'NEW_EMPLOYEE',
      title: `Nhân sự mới hoàn tất hồ sơ: ${created.fullName}`,
      message: `${created.fullName} (${created.position} - ${dept.name}) vừa khai báo hồ sơ cá nhân. Vui lòng tạo hợp đồng lao động.`,
      actionUrl: `/contracts/new?employeeId=${created.id}`,
      dedupeKey: `NEW_EMPLOYEE:${created.id}`,
    });
  }

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: input.submitForContract
      ? 'EMPLOYEE_PROFILE_SUBMITTED_FOR_CONTRACT'
      : 'EMPLOYEE_PROFILE_CREATED',
    entityType: 'EmployeeProfile',
    entityId: created.id,
    details: {
      employeeCode: created.employeeCode,
      department: dept.name,
      onboardingStatus,
      notifiedHr: input.submitForContract,
    },
  });

  return sanitizeEmployeeForActor(actor, created);
}
