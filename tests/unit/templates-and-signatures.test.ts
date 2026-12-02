import { describe, expect, it } from 'vitest';
import { prisma } from '@/core/db/prisma';
import { getLineageSignaturesForContract, verifySignatureIntegrity } from '@/modules/signatures/signature.service';
import type { SessionActor } from '@/core/security/rbac';

import { getDefaultClauses, getContractTypeLabel } from '@/modules/contracts/contract.domain';
import { analyzeContractWithAi } from '@/modules/contracts/contract-ai.service';

describe('Signing History Preservation & Template Versioning', () => {
  it('preserves historical v1 signatures alongside v2 and verifies SHA-256 integrity', async () => {
    const hrUser = await prisma.user.findFirst({ where: { role: 'HR' } });
    expect(hrUser).not.toBeNull();

    const actor: SessionActor = {
      id: hrUser!.id,
      email: hrUser!.email,
      fullName: hrUser!.fullName,
      role: 'HR',
      title: hrUser!.title,
      departmentId: hrUser!.departmentId,
      departmentName: null,
      employeeProfileId: null,
    };

    const lineage = await getLineageSignaturesForContract('HDLD-2024-003');
    const versions = Array.from(new Set(lineage.map((s) => s.contract.version))).sort();
    expect(versions).toEqual([1, 2]);
    expect(lineage.length).toBeGreaterThanOrEqual(4);

    // Verify both an archived v1 signature and an active v2 signature
    const v1Sig = lineage.find((s) => s.contract.version === 1)!;
    const v2Sig = lineage.find((s) => s.contract.version === 2)!;

    const res1 = await verifySignatureIntegrity(actor, v1Sig.id);
    const res2 = await verifySignatureIntegrity(actor, v2Sig.id);
    expect(res1.valid).toBe(true);
    expect(res2.valid).toBe(true);
  });

  it('has seeded active contract templates including Probation, Labor, and Salary Increase', async () => {
    const templates = await prisma.contractTemplate.findMany({ where: { isActive: true } });
    expect(templates.length).toBeGreaterThanOrEqual(5);
    expect(templates.some((t) => t.contractType === 'PROBATION')).toBe(true);
    expect(templates.some((t) => t.contractType === 'FIXED_TERM_12M')).toBe(true);
    expect(templates.some((t) => t.contractType === 'SALARY_INCREASE')).toBe(true);
    expect(getContractTypeLabel('SALARY_INCREASE')).toContain('Tăng lương');
  });

  it('analyzes SALARY_INCREASE contracts without flagging missing endDate as high risk', async () => {
    const review = await analyzeContractWithAi({
      title: 'Phụ lục Tăng lương định kỳ 2026',
      contractType: 'SALARY_INCREASE',
      position: 'Senior Engineer',
      baseSalary: 35_000_000,
      allowance: 3_000_000,
      startDate: new Date('2026-12-01'),
      endDate: null,
      clausesJson: JSON.stringify(getDefaultClauses('SALARY_INCREASE')),
    });
    expect(review.overallRisk).toBe('low');
    expect(review.findings.some((f) => f.title.includes('BHXH'))).toBe(true);
  });
});
