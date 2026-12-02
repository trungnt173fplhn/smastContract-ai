import type { Role } from '@prisma/client';

export interface SessionActor {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  title: string;
  departmentId: string | null;
  departmentName: string | null;
  employeeProfileId: string | null;
}

export function canCreateOrEditContract(role: Role): boolean {
  return role === 'HR';
}

export function canManageTemplates(role: Role): boolean {
  return role === 'HR';
}

export function canManagePolicyRadar(role: Role): boolean {
  return role === 'HR' || role === 'DIRECTOR';
}

export function canReviewRenewalAsDeptHead(role: Role): boolean {
  return role === 'DEPT_HEAD';
}

export function canApproveAndSignAsDirector(role: Role): boolean {
  return role === 'DIRECTOR';
}

export function canViewSensitivePii(
  actor: SessionActor,
  targetEmployee: { userId: string | null; id: string },
): boolean {
  if (actor.role === 'HR' || actor.role === 'DIRECTOR') {
    return true;
  }
  if (actor.role === 'EMPLOYEE') {
    return targetEmployee.userId === actor.id || actor.employeeProfileId === targetEmployee.id;
  }
  return false;
}

export function canAccessEmployeeRecord(
  actor: SessionActor,
  targetEmployee: { userId: string | null; id: string; departmentId: string },
): boolean {
  if (actor.role === 'HR' || actor.role === 'DIRECTOR') {
    return true;
  }
  if (actor.role === 'DEPT_HEAD') {
    return actor.departmentId === targetEmployee.departmentId;
  }
  return targetEmployee.userId === actor.id || actor.employeeProfileId === targetEmployee.id;
}

export function maskNationalId(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 4) return '****';
  return `${'*'.repeat(value.length - 4)}${value.slice(-4)}`;
}

export function maskBankAccount(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 4) return '****';
  return `**** ${value.slice(-4)}`;
}

export function sanitizeEmployeeForActor<
  T extends {
    id: string;
    userId: string | null;
    departmentId: string;
    nationalId: string | null;
    taxCode: string | null;
    bankName: string | null;
    bankAccount: string | null;
    address: string | null;
    dateOfBirth: string | null;
    emergencyContactName: string | null;
    emergencyContactPhone: string | null;
  },
>(actor: SessionActor, employee: T): T & { piiRestricted: boolean } {
  const allowed = canViewSensitivePii(actor, employee);
  if (allowed) {
    return { ...employee, piiRestricted: false };
  }
  return {
    ...employee,
    nationalId: maskNationalId(employee.nationalId),
    taxCode: employee.taxCode ? '***-***-***' : null,
    bankName: employee.bankName ? 'Đã ẩn theo RBAC' : null,
    bankAccount: maskBankAccount(employee.bankAccount),
    address: employee.address ? 'Đã ẩn theo chính sách bảo mật PII' : null,
    dateOfBirth: null,
    emergencyContactName: null,
    emergencyContactPhone: null,
    piiRestricted: true,
  };
}
