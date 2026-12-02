import { describe, expect, it } from 'vitest';
import { prisma } from '@/core/db/prisma';
import type { SessionActor } from '@/core/security/rbac';
import {
  createSalaryRequest,
  signOrRejectSalaryRequest,
} from '@/modules/salary-requests/salary-request.service';
import { createContractForEmployee } from '@/modules/contracts/contract.service';
import { previewDraftContractPdf } from '@/modules/contracts/contract-export.service';

const DUMMY_SIG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><path d="M5 30 L110 10" stroke="#000"/></svg>');

describe('2-Level Salary Adjustment Workflow & Pre-Lock PDF Preview', () => {
  it('enforces DEPT_HEAD -> DIRECTOR signing sequence, auto-fill salary lock & PDF buffer preview', async () => {
    const hrUser = await prisma.user.findUniqueOrThrow({ where: { email: 'hr@smartcontract.ai' } });
    const deptHeadUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'tech.lead@smartcontract.ai' },
    });
    const directorUser = await prisma.user.findUniqueOrThrow({
      where: { email: 'director@smartcontract.ai' },
    });
    const techEmp = await prisma.employeeProfile.findFirstOrThrow({
      where: { department: { code: 'TECH' }, onboardingStatus: 'ACTIVE' },
    });

    const hrActor: SessionActor = {
      id: hrUser.id,
      email: hrUser.email,
      fullName: hrUser.fullName,
      role: 'HR',
      title: hrUser.title,
      departmentId: hrUser.departmentId,
      departmentName: null,
      employeeProfileId: null,
    };
    const deptHeadActor: SessionActor = {
      id: deptHeadUser.id,
      email: deptHeadUser.email,
      fullName: deptHeadUser.fullName,
      role: 'DEPT_HEAD',
      title: deptHeadUser.title,
      departmentId: deptHeadUser.departmentId,
      departmentName: null,
      employeeProfileId: null,
    };
    const directorActor: SessionActor = {
      id: directorUser.id,
      email: directorUser.email,
      fullName: directorUser.fullName,
      role: 'DIRECTOR',
      title: directorUser.title,
      departmentId: directorUser.departmentId,
      departmentName: null,
      employeeProfileId: null,
    };

    const wrongDeptHead: SessionActor = {
      ...deptHeadActor,
      id: 'wrong-dept-head',
      departmentId: 'non-matching-dept',
    };

    // 1. HR creates salary increase proposal (starts at PENDING_DEPT_HEAD)
    const createdReq = await createSalaryRequest(hrActor, {
      employeeId: techEmp.id,
      proposedBaseSalary: 36_000_000,
      proposedAllowance: 3_000_000,
      proposedPosition: 'Staff Engineer',
      effectiveDate: '2027-01-01',
      reason: 'Unit test kiểm tra ký duyệt 2 cấp và khóa lương hợp đồng',
      ipAddress: '127.0.0.1',
      userAgent: 'Vitest',
    });
    expect(createdReq.status).toBe('PENDING_DEPT_HEAD');

    // 2. Director CANNOT bypass Dept Head
    await expect(
      signOrRejectSalaryRequest(directorActor, createdReq.id, {
        decision: 'DIRECTOR_APPROVE',
        signatureImage: DUMMY_SIG,
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
      }),
    ).rejects.toThrow('INVALID_STATE');

    // 3. Dept Head of another department CANNOT sign
    await expect(
      signOrRejectSalaryRequest(wrongDeptHead, createdReq.id, {
        decision: 'DEPT_HEAD_APPROVE',
        signatureImage: DUMMY_SIG,
        ipAddress: '127.0.0.1',
        userAgent: 'Vitest',
      }),
    ).rejects.toThrow('FORBIDDEN');

    // 4. Correct Dept Head signs -> moves to PENDING_DIRECTOR
    const afterDept = await signOrRejectSalaryRequest(deptHeadActor, createdReq.id, {
      decision: 'DEPT_HEAD_APPROVE',
      signatureImage: DUMMY_SIG,
      comment: 'Trưởng phòng duyệt',
      ipAddress: '127.0.0.1',
      userAgent: 'Vitest',
    });
    expect(afterDept.salaryRequest.status).toBe('PENDING_DIRECTOR');

    // 5. Director signs -> APPROVED
    const afterDir = await signOrRejectSalaryRequest(directorActor, createdReq.id, {
      decision: 'DIRECTOR_APPROVE',
      signatureImage: DUMMY_SIG,
      comment: 'Giám đốc duyệt ngân sách',
      ipAddress: '127.0.0.1',
      userAgent: 'Vitest',
    });
    expect(afterDir.salaryRequest.status).toBe('APPROVED');

    // 6. Preview PDF before locking generates valid PDF header + SHA-256 preview hash
    const preview = await previewDraftContractPdf(hrActor, {
      employeeId: techEmp.id,
      salaryRequestId: createdReq.id,
      title: 'Phụ lục Tăng lương Test',
      contractType: 'SALARY_INCREASE',
      position: 'Staff Engineer',
      workLocation: 'TP. Hồ Chí Minh',
      baseSalary: 36_000_000,
      allowance: 3_000_000,
      workingHours: '08:30 - 17:30',
      startDate: '2027-01-01',
      clauses: [{ id: 'c1', title: 'Điều 1', content: 'Nội dung test PDF trước khi mã hóa.' }],
    });
    expect(preview.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(preview.previewSha256).toHaveLength(64);

    // 7. Tampered salary different from Director-approved amount MUST throw SALARY_MISMATCH_WITH_APPROVAL
    await expect(
      createContractForEmployee(hrActor, {
        employeeId: techEmp.id,
        salaryRequestId: createdReq.id,
        title: 'Phụ lục sai mức lương',
        contractType: 'SALARY_INCREASE',
        position: 'Staff Engineer',
        workLocation: 'TP. Hồ Chí Minh',
        baseSalary: 99_000_000,
        allowance: 3_000_000,
        workingHours: '08:30 - 17:30',
        startDate: '2027-01-01',
        submitToDirector: true,
      }),
    ).rejects.toThrow('SALARY_MISMATCH_WITH_APPROVAL');

    // 8. Exact matching salary succeeds & marks request CONVERTED_TO_CONTRACT
    const contract = await createContractForEmployee(hrActor, {
      employeeId: techEmp.id,
      salaryRequestId: createdReq.id,
      title: 'Phụ lục Tăng lương Chuẩn',
      contractType: 'SALARY_INCREASE',
      position: 'Staff Engineer',
      workLocation: 'TP. Hồ Chí Minh',
      baseSalary: 36_000_000,
      allowance: 3_000_000,
      workingHours: '08:30 - 17:30',
      startDate: '2027-01-01',
      submitToDirector: true,
    });
    expect(contract.salaryAdjustmentId).toBe(createdReq.id);
    expect(contract.baseSalary).toBe(36_000_000);

    const updatedReq = await prisma.salaryAdjustmentRequest.findUniqueOrThrow({
      where: { id: createdReq.id },
    });
    expect(updatedReq.status).toBe('CONVERTED_TO_CONTRACT');

    // Clean up test rows cleanly
    await prisma.contract.delete({ where: { id: contract.id } });
    await prisma.salaryAdjustmentRequest.delete({ where: { id: createdReq.id } });
  });
});
