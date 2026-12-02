import { describe, expect, it } from 'vitest';
import { evaluateLineageCompliance } from '@/modules/contracts/contract-ai.service';
import { extractCitizenIdFromImage } from '@/modules/employees/employee-ocr.service';
import { prisma } from '@/core/db/prisma';
import type { SessionActor } from '@/core/security/rbac';
import { queryRoleScopedDashboardAi } from '@/modules/dashboard/dashboard-ai.service';
import { sweepPolicyImpactPortfolio } from '@/modules/policy-radar/policy-action.service';

describe('AI Suite 3.0 — 4-Role AI, Cross-Version Legal Guard & Blast-Radius', () => {
  it('flags Điều 20 BLLĐ 2019 violation when creating 3rd consecutive fixed-term contract', () => {
    const findings = evaluateLineageCompliance(
      { contractType: 'FIXED_TERM_12M', position: 'Backend Engineer', baseSalary: 30_000_000 },
      [
        {
          id: 'h1',
          contractCode: 'HDLD-2024-001',
          version: 1,
          contractType: 'FIXED_TERM_12M',
          status: 'RENEWED',
          position: 'Backend Engineer',
          baseSalary: 22_000_000,
        },
        {
          id: 'h2',
          contractCode: 'HDLD-2024-001',
          version: 2,
          contractType: 'FIXED_TERM_12M',
          status: 'ACTIVE',
          position: 'Backend Engineer',
          baseSalary: 26_000_000,
        },
      ],
    );

    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings[0].legalBasis).toContain('Điều 20');
    expect(findings[0].riskLevel).toBe('high');
  });

  it('flags Điều 25 BLLĐ 2019 when assigning PROBATION twice for the same position and lower SALARY_INCREASE', () => {
    const probationRepeat = evaluateLineageCompliance(
      { contractType: 'PROBATION', position: 'Senior Designer', baseSalary: 20_000_000 },
      [
        {
          id: 'p1',
          contractCode: 'HDLD-2025-010',
          version: 1,
          contractType: 'FIXED_TERM_12M',
          status: 'ACTIVE',
          position: 'Senior Designer',
          baseSalary: 28_000_000,
        },
      ],
    );
    expect(probationRepeat.some((f) => f.legalBasis?.includes('Điều 25'))).toBe(true);

    const invalidSalaryInc = evaluateLineageCompliance(
      { contractType: 'SALARY_INCREASE', position: 'Senior Designer', baseSalary: 25_000_000 },
      [
        {
          id: 'p2',
          contractCode: 'HDLD-2025-010',
          version: 1,
          contractType: 'FIXED_TERM_12M',
          status: 'ACTIVE',
          position: 'Senior Designer',
          baseSalary: 28_000_000,
        },
      ],
    );
    expect(invalidSalaryInc.some((f) => f.title.includes('không cao hơn'))).toBe(true);
  });

  it('extracts CCCD fields in RAM without leaking raw PII to AuditLog', async () => {
    const empUser = await prisma.user.findFirst({ where: { role: 'EMPLOYEE' } });
    expect(empUser).not.toBeNull();
    const actor: SessionActor = {
      id: empUser!.id,
      email: empUser!.email,
      fullName: empUser!.fullName,
      role: 'EMPLOYEE',
      title: empUser!.title,
      departmentId: empUser!.departmentId,
      departmentName: 'Tech',
      employeeProfileId: null,
    };

    const res = await extractCitizenIdFromImage(actor, {
      mimeType: 'text/plain',
      sampleText:
        'Số CCCD: 079200009911\nHọ và tên: Nguyễn Văn Minh\nNgày sinh: 20/05/1999\nNơi thường trú: Quận 3, TP. HCM',
    });
    expect(res.extracted.nationalId).toBe('079200009911');
    expect(res.extracted.dateOfBirth).toBe('1999-05-20');

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'EMPLOYEE_ID_OCR_SCANNED', actorId: actor.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit).not.toBeNull();
    expect(audit!.detailsJson).not.toContain('079200009911');
    expect(audit!.detailsJson).not.toContain('Quận 3');
  });

  it('scopes Dashboard AI Analyst strictly by RBAC role and sweeps Policy Blast-Radius', async () => {
    const dhUser = await prisma.user.findFirst({ where: { role: 'DEPT_HEAD' } });
    expect(dhUser).not.toBeNull();
    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const dhRes = await queryRoleScopedDashboardAi(
        {
          id: dhUser!.id,
          email: dhUser!.email,
          fullName: dhUser!.fullName,
          role: 'DEPT_HEAD',
          title: dhUser!.title,
          departmentId: dhUser!.departmentId,
          departmentName: 'Phòng Kỹ thuật & AI',
          employeeProfileId: null,
        },
        'Phòng ban tôi có bao nhiêu hợp đồng sắp hết hạn?',
      );
      expect(dhRes.scopeLabel).toContain('Phạm vi Phòng ban');
      expect(dhRes.advisoryOnly).toBe(true);

      const hrUser = await prisma.user.findFirst({ where: { role: 'HR' } });
      const policy = await prisma.policyUpdate.findFirst();
      expect(hrUser).not.toBeNull();
      expect(policy).not.toBeNull();
      const blast = await sweepPolicyImpactPortfolio(
        {
          id: hrUser!.id,
          email: hrUser!.email,
          fullName: hrUser!.fullName,
          role: 'HR',
          title: hrUser!.title,
          departmentId: null,
          departmentName: null,
          employeeProfileId: null,
        },
        policy!.id,
      );
      expect(blast.impactedContracts.length).toBeGreaterThanOrEqual(1);
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    }
  });
});
