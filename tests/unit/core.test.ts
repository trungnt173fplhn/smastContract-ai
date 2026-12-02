import { describe, expect, it } from 'vitest';
import {
  canMutateContractInPlace,
  computeDaysUntilExpiry,
  diffContractTerms,
  getDefaultClauses,
  getMilestoneBucket,
} from '@/modules/contracts/contract.domain';
import { buildContractSnapshot, computeAuditEntryHash } from '@/core/security/crypto';
import { hashPassword, verifyPassword } from '@/core/security/password';
import { sanitizeEmployeeForActor, type SessionActor } from '@/core/security/rbac';
import { analyzeContractWithAi } from '@/modules/contracts/contract-ai.service';

const baseEmployee = {
  id: 'emp-1',
  userId: 'user-emp-1',
  departmentId: 'dept-tech',
  nationalId: '079196008812',
  taxCode: '8429103821',
  bankName: 'Techcombank',
  bankAccount: '19034829102211',
  address: 'Quận 3, TP. HCM',
  dateOfBirth: '1996-05-14',
  emergencyContactName: 'Người thân',
  emergencyContactPhone: '0909123456',
};

describe('Password Hashing & Auth Security', () => {
  it('hashes with unique salt using scrypt and verifies accurately', () => {
    const h1 = hashPassword('SmartContract@2026');
    const h2 = hashPassword('SmartContract@2026');
    expect(h1).not.toBe(h2);
    expect(verifyPassword('SmartContract@2026', h1)).toBe(true);
    expect(verifyPassword('WrongPass', h1)).toBe(false);
  });
});

describe('RBAC & PII Protection', () => {
  it('masks sensitive PII for DEPT_HEAD while allowing HR and owner EMPLOYEE', () => {
    const deptHead: SessionActor = {
      id: 'user-dh',
      email: 'dh@test.vn',
      fullName: 'Trưởng BP',
      role: 'DEPT_HEAD',
      title: 'Tech Lead',
      departmentId: 'dept-tech',
      departmentName: 'Tech',
      employeeProfileId: null,
    };
    const hr: SessionActor = { ...deptHead, id: 'user-hr', role: 'HR' };
    const owner: SessionActor = { ...deptHead, id: 'user-emp-1', role: 'EMPLOYEE' };

    const dhView = sanitizeEmployeeForActor(deptHead, baseEmployee);
    expect(dhView.piiRestricted).toBe(true);
    expect(dhView.nationalId).toBe('********8812');
    expect(dhView.bankAccount).toBe('**** 2211');
    expect(dhView.dateOfBirth).toBeNull();

    const hrView = sanitizeEmployeeForActor(hr, baseEmployee);
    expect(hrView.piiRestricted).toBe(false);
    expect(hrView.nationalId).toBe('079196008812');

    const empView = sanitizeEmployeeForActor(owner, baseEmployee);
    expect(empView.piiRestricted).toBe(false);
    expect(empView.bankAccount).toBe('19034829102211');
  });
});

describe('Contract Immutability & Renewal Milestones', () => {
  it('allows in-place mutation only on DRAFT and REJECTED', () => {
    expect(canMutateContractInPlace('DRAFT')).toBe(true);
    expect(canMutateContractInPlace('REJECTED')).toBe(true);
    expect(canMutateContractInPlace('PENDING_DIRECTOR')).toBe(false);
    expect(canMutateContractInPlace('ACTIVE')).toBe(false);
    expect(canMutateContractInPlace('EXPIRING_SOON')).toBe(false);
    expect(canMutateContractInPlace('RENEWED')).toBe(false);
  });

  it('computes 3 / 30 / 45 day milestone buckets accurately', () => {
    const now = new Date('2026-12-02T00:00:00.000Z');
    expect(getMilestoneBucket(computeDaysUntilExpiry(new Date('2026-12-05T00:00:00.000Z'), now))).toBe(3);
    expect(getMilestoneBucket(computeDaysUntilExpiry(new Date('2027-01-01T00:00:00.000Z'), now))).toBe(30);
    expect(getMilestoneBucket(computeDaysUntilExpiry(new Date('2027-01-16T00:00:00.000Z'), now))).toBe(45);
    expect(getMilestoneBucket(computeDaysUntilExpiry(new Date('2027-03-01T00:00:00.000Z'), now))).toBeNull();
  });

  it('computes deterministic SHA-256 snapshot and audit hash chain', () => {
    const payload = {
      contractCode: 'HDLD-2026-001',
      version: 1,
      parentContractId: null,
      employeeId: 'emp-1',
      employeeName: 'Phạm Thu Hà',
      employeeCode: 'NV-001',
      title: 'HĐLĐ',
      contractType: 'FIXED_TERM_12M',
      position: 'Designer',
      departmentName: 'Tech',
      workLocation: 'HCM',
      baseSalary: 25_000_000,
      allowance: 2_000_000,
      workingHours: '08:30 - 17:30',
      startDate: '2026-01-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      clauses: getDefaultClauses('FIXED_TERM_12M'),
      notes: null,
    };

    const s1 = buildContractSnapshot(payload);
    const s2 = buildContractSnapshot(payload);
    expect(s1.sha256Hash).toBe(s2.sha256Hash);
    expect(s1.sha256Hash).toHaveLength(64);

    const h1 = computeAuditEntryHash({
      prevHash: 'GENESIS',
      actorId: 'u1',
      actorRole: 'HR',
      action: 'CREATE',
      entityType: 'Contract',
      entityId: 'c1',
      detailsJson: '{}',
      createdAtIso: '2026-12-02T00:00:00.000Z',
    });
    expect(h1).toHaveLength(64);
  });

  it('detects salary & position diffs when HR edits contract on renewal', () => {
    const clausesJson = JSON.stringify(getDefaultClauses('FIXED_TERM_12M'));
    const oldC = {
      title: 'HĐ v1',
      contractType: 'FIXED_TERM_12M' as const,
      position: 'Junior Engineer',
      departmentName: 'Tech',
      workLocation: 'HCM',
      baseSalary: 20_000_000,
      allowance: 1_000_000,
      startDate: new Date('2025-01-01'),
      endDate: new Date('2025-12-31'),
      clausesJson,
    };
    const newC = {
      ...oldC,
      contractType: 'FIXED_TERM_24M' as const,
      position: 'Senior Engineer',
      baseSalary: 28_000_000,
      endDate: new Date('2027-12-31'),
    };
    const diffs = diffContractTerms(oldC, newC);
    expect(diffs.map((d) => d.field)).toEqual(
      expect.arrayContaining(['contractType', 'position', 'baseSalary', 'endDate']),
    );
  });

  it('AI advisory flags probation > 60 days', async () => {
    const review = await analyzeContractWithAi({
      title: 'Thử việc dài hạn',
      contractType: 'PROBATION',
      position: 'Developer',
      baseSalary: 15_000_000,
      allowance: 0,
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-04-15'),
      clausesJson: JSON.stringify(getDefaultClauses('PROBATION')),
    });
    expect(review.advisoryOnly).toBe(true);
    expect(review.overallRisk).toBe('high');
    expect(review.findings.some((f) => f.title.includes('60 ngày'))).toBe(true);
  });
});
