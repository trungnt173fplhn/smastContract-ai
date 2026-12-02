import { PrismaClient } from '@prisma/client';
import {
  buildContractSnapshot,
  buildSalaryProposalSnapshot,
  computeAuditEntryHash,
  generateVerificationCode,
  sha256Hex,
} from '../src/core/security/crypto';
import { hashPassword } from '../src/core/security/password';
import { getDefaultClauses } from '../src/modules/contracts/contract.domain';
import { analyzeContractWithAi } from '../src/modules/contracts/contract-ai.service';

const prisma = new PrismaClient();

function addDays(base: Date, days: number): Date {
  const result = new Date(base);
  result.setDate(result.getDate() + days);
  return result;
}

function makeSigSvg(label: string, color = '#1E3A8A'): string {
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="72"><rect width="240" height="72" fill="none"/><path d="M18 48 Q45 12 68 46 T122 36 T185 42" stroke="${color}" stroke-width="3" fill="none" stroke-linecap="round"/><text x="20" y="64" font-size="11" fill="#475569">${label}</text></svg>`,
    )
  );
}

async function main() {
  console.log('Seeding Smart Contract AI database...');

  await prisma.aiInvocationLog.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.policyUpdate.deleteMany();
  await prisma.policySource.deleteMany();
  await prisma.signatureRecord.deleteMany();
  await prisma.renewalReview.deleteMany();
  await prisma.salaryAdjustmentSignature.deleteMany();
  await prisma.salaryAdjustmentRequest.deleteMany();
  await prisma.contract.deleteMany();
  await prisma.contractTemplate.deleteMany();
  await prisma.employeeProfile.deleteMany();
  await prisma.user.deleteMany();
  await prisma.department.deleteMany();

  const [deptTech, deptSales, deptHr] = await Promise.all([
    prisma.department.create({ data: { code: 'TECH', name: 'Phòng Kỹ thuật & AI' } }),
    prisma.department.create({ data: { code: 'SALES', name: 'Phòng Kinh doanh B2B' } }),
    prisma.department.create({ data: { code: 'HR_DEPT', name: 'Phòng Nhân sự & Pháp chế' } }),
  ]);

  const demoPassHash = hashPassword('SmartContract@2026');

  const [
    userHr,
    userDeptHead,
    userDirector,
    userEmployee,
    userNewEmp,
    userEmpHuy,
    userEmpLan,
    userEmpTrang,
  ] = await Promise.all([
    prisma.user.create({
      data: {
        email: 'hr@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Nguyễn Minh Anh',
        role: 'HR',
        title: 'Trưởng nhóm Nhân sự (HRBP)',
        departmentId: deptHr.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'tech.lead@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Trần Hoàng Long',
        role: 'DEPT_HEAD',
        title: 'Trưởng bộ phận Kỹ thuật',
        departmentId: deptTech.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'director@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Lê Quốc Bảo',
        role: 'DIRECTOR',
        title: 'Giám đốc Điều hành',
        departmentId: null,
      },
    }),
    prisma.user.create({
      data: {
        email: 'thuha@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Phạm Thu Hà',
        role: 'EMPLOYEE',
        title: 'Senior Product Designer',
        departmentId: deptTech.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'ducnam@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Vũ Đức Nam',
        role: 'EMPLOYEE',
        title: 'Backend Engineer (Mới)',
        departmentId: deptTech.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'giahuy@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Hoàng Gia Huy',
        role: 'EMPLOYEE',
        title: 'AI Infrastructure Engineer',
        departmentId: deptTech.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'ngoclan@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Đặng Ngọc Lan',
        role: 'EMPLOYEE',
        title: 'Account Executive',
        departmentId: deptSales.id,
      },
    }),
    prisma.user.create({
      data: {
        email: 'quynhtrang@smartcontract.ai',
        passwordHash: demoPassHash,
        fullName: 'Đỗ Quỳnh Trang',
        role: 'EMPLOYEE',
        title: 'HR Operations Specialist',
        departmentId: deptHr.id,
      },
    }),
  ]);

  const now = new Date();

  const [empHa, empNam, empHuy, empLan, empTung, empTrang] = await Promise.all([
    prisma.employeeProfile.create({
      data: {
        userId: userEmployee.id,
        employeeCode: 'NV-2025-014',
        fullName: userEmployee.fullName,
        email: userEmployee.email,
        phone: '0908 412 889',
        departmentId: deptTech.id,
        position: 'Senior Product Designer',
        employmentType: 'FULL_TIME',
        onboardingStatus: 'ACTIVE',
        nationalId: '079196008812',
        taxCode: '8429103821',
        bankName: 'Techcombank',
        bankAccount: '19034829102211',
        address: 'Quận 3, TP. Hồ Chí Minh',
        dateOfBirth: '1996-05-14',
        emergencyContactName: 'Phạm Văn Hùng',
        emergencyContactPhone: '0913 888 201',
        profileSubmittedAt: addDays(now, -340),
      },
    }),
    prisma.employeeProfile.create({
      data: {
        userId: userNewEmp.id,
        employeeCode: 'NV-2026-041',
        fullName: userNewEmp.fullName,
        email: userNewEmp.email,
        phone: '0977 204 519',
        departmentId: deptTech.id,
        position: 'Backend & Smart Contract Engineer',
        employmentType: 'PROBATION',
        onboardingStatus: 'SUBMITTED_FOR_CONTRACT',
        nationalId: '001098045219',
        taxCode: '8732019482',
        bankName: 'Vietcombank',
        bankAccount: '102948271009',
        address: 'TP. Thủ Đức, TP. Hồ Chí Minh',
        dateOfBirth: '1998-11-22',
        emergencyContactName: 'Vũ Thị Mai',
        emergencyContactPhone: '0982 119 440',
        profileSubmittedAt: now,
      },
    }),
    prisma.employeeProfile.create({
      data: {
        userId: userEmpHuy.id,
        employeeCode: 'NV-2025-008',
        fullName: userEmpHuy.fullName,
        email: userEmpHuy.email,
        phone: '0932 511 904',
        departmentId: deptTech.id,
        position: 'AI Infrastructure Engineer',
        employmentType: 'FULL_TIME',
        onboardingStatus: 'ACTIVE',
        nationalId: '079095003344',
        taxCode: '8129384712',
        bankName: 'ACB',
        bankAccount: '882910283',
        address: 'Bình Thạnh, TP. Hồ Chí Minh',
        dateOfBirth: '1995-03-09',
        emergencyContactName: 'Hoàng Văn Bình',
        emergencyContactPhone: '0903 771 829',
        profileSubmittedAt: addDays(now, -360),
      },
    }),
    prisma.employeeProfile.create({
      data: {
        userId: userEmpLan.id,
        employeeCode: 'NV-2025-021',
        fullName: userEmpLan.fullName,
        email: userEmpLan.email,
        phone: '0918 662 310',
        departmentId: deptSales.id,
        position: 'Enterprise Account Executive',
        employmentType: 'FULL_TIME',
        onboardingStatus: 'ACTIVE',
        nationalId: '048197009123',
        taxCode: '8592019384',
        bankName: 'MB Bank',
        bankAccount: '091866231099',
        address: 'Quận 7, TP. Hồ Chí Minh',
        dateOfBirth: '1997-08-19',
        emergencyContactName: 'Đặng Minh Tuấn',
        emergencyContactPhone: '0909 321 654',
        profileSubmittedAt: addDays(now, -320),
      },
    }),
    prisma.employeeProfile.create({
      data: {
        employeeCode: 'NV-2026-039',
        fullName: 'Nguyễn Thanh Tùng',
        email: 'thanhtung@smartcontract.ai',
        phone: '0905 712 830',
        departmentId: deptSales.id,
        position: 'Legal & Compliance Specialist',
        employmentType: 'FULL_TIME',
        onboardingStatus: 'CONTRACT_CREATED',
        nationalId: '079094007721',
        taxCode: '8392012233',
        bankName: 'TPBank',
        bankAccount: '03928172635',
        address: 'Phú Nhuận, TP. Hồ Chí Minh',
        dateOfBirth: '1994-01-30',
        emergencyContactName: 'Nguyễn Thị Hoa',
        emergencyContactPhone: '0912 456 789',
        profileSubmittedAt: addDays(now, -5),
      },
    }),
    prisma.employeeProfile.create({
      data: {
        userId: userEmpTrang.id,
        employeeCode: 'NV-2024-003',
        fullName: userEmpTrang.fullName,
        email: userEmpTrang.email,
        phone: '0903 444 912',
        departmentId: deptHr.id,
        position: 'HR Operations Specialist',
        employmentType: 'FULL_TIME',
        onboardingStatus: 'ACTIVE',
        nationalId: '079194001199',
        taxCode: '8019283746',
        bankName: 'Vietcombank',
        bankAccount: '007100293847',
        address: 'Quận 1, TP. Hồ Chí Minh',
        dateOfBirth: '1994-09-12',
        emergencyContactName: 'Đỗ Văn Minh',
        emergencyContactPhone: '0908 111 222',
        profileSubmittedAt: addDays(now, -500),
      },
    }),
  ]);

  // Seed 5 Contract Templates (Thử việc, Hợp đồng lao động 12T/24T/KTH, Hợp đồng Tăng lương)
  const [tplProbation, tpl12m, tpl24m, tplIndef, tplSalaryInc] = await Promise.all([
    prisma.contractTemplate.create({
      data: {
        code: 'TPL-PROBATION',
        name: 'Mẫu Hợp đồng Thử việc (60 ngày)',
        contractType: 'PROBATION',
        description: 'Áp dụng cho nhân sự mới trình độ Cao đẳng/Đại học trở lên, lương >= 85% mức chính thức.',
        defaultBaseSalary: 18_000_000,
        defaultAllowance: 1_500_000,
        clausesJson: JSON.stringify(getDefaultClauses('PROBATION')),
        isDefault: true,
        updatedById: userHr.id,
      },
    }),
    prisma.contractTemplate.create({
      data: {
        code: 'TPL-FIXED-12M',
        name: 'Mẫu Hợp đồng Lao động 12 tháng',
        contractType: 'FIXED_TERM_12M',
        description: 'Mẫu HĐLĐ chuẩn cho nhân viên chính thức năm đầu tiên, tích hợp BHXH & NDA.',
        defaultBaseSalary: 25_000_000,
        defaultAllowance: 2_000_000,
        clausesJson: JSON.stringify(getDefaultClauses('FIXED_TERM_12M')),
        isDefault: true,
        updatedById: userHr.id,
      },
    }),
    prisma.contractTemplate.create({
      data: {
        code: 'TPL-FIXED-24M',
        name: 'Mẫu Hợp đồng Lao động 24 tháng',
        contractType: 'FIXED_TERM_24M',
        description: 'Mẫu HĐLĐ dùng cho tái ký sau 12 tháng với đầy đủ chế độ phúc lợi nâng cao.',
        defaultBaseSalary: 30_000_000,
        defaultAllowance: 3_000_000,
        clausesJson: JSON.stringify(getDefaultClauses('FIXED_TERM_24M')),
        isDefault: true,
        updatedById: userHr.id,
      },
    }),
    prisma.contractTemplate.create({
      data: {
        code: 'TPL-INDEFINITE',
        name: 'Mẫu Hợp đồng Lao động Không xác định thời hạn',
        contractType: 'INDEFINITE',
        description: 'Mẫu HĐLĐ dài hạn cho nhân sự nòng cốt sau 2 lần tái ký xác định thời hạn.',
        defaultBaseSalary: 35_000_000,
        defaultAllowance: 3_500_000,
        clausesJson: JSON.stringify(getDefaultClauses('INDEFINITE')),
        isDefault: true,
        updatedById: userHr.id,
      },
    }),
    prisma.contractTemplate.create({
      data: {
        code: 'TPL-SALARY-INCREASE',
        name: 'Mẫu Hợp đồng / Phụ lục Tăng lương',
        contractType: 'SALARY_INCREASE',
        description: 'Dùng khi điều chỉnh tăng lương cơ bản / phụ cấp định kỳ hoặc thăng chức, giữ nguyên hiệu lực HĐLĐ gốc.',
        defaultBaseSalary: 32_000_000,
        defaultAllowance: 3_000_000,
        clausesJson: JSON.stringify(getDefaultClauses('SALARY_INCREASE')),
        isDefault: true,
        updatedById: userHr.id,
      },
    }),
  ]);

  const clauses12m = JSON.stringify(getDefaultClauses('FIXED_TERM_12M'));
  const clauses24m = JSON.stringify(getDefaultClauses('FIXED_TERM_24M'));

  // 1. Contract expiring in 3 days (Urgent)
  const huyStart = addDays(now, -362);
  const huyEnd = addDays(now, 3);
  const huySnap = buildContractSnapshot({
    contractCode: 'HDLD-2025-008',
    version: 1,
    parentContractId: null,
    employeeId: empHuy.id,
    employeeName: empHuy.fullName,
    employeeCode: empHuy.employeeCode,
    title: 'Hợp đồng Lao động 12 tháng - Hoàng Gia Huy',
    contractType: 'FIXED_TERM_12M',
    position: empHuy.position,
    departmentName: deptTech.name,
    workLocation: 'TP. Hồ Chí Minh / Hybrid',
    baseSalary: 32_000_000,
    allowance: 3_000_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: huyStart.toISOString(),
    endDate: huyEnd.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_12M'),
    notes: 'Hợp đồng năm đầu tiên.',
  });

  const contractHuy = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2025-008',
      version: 1,
      templateId: tpl12m.id,
      employeeId: empHuy.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động 12 tháng - Hoàng Gia Huy',
      contractType: 'FIXED_TERM_12M',
      status: 'EXPIRING_SOON',
      position: empHuy.position,
      departmentName: deptTech.name,
      baseSalary: 32_000_000,
      allowance: 3_000_000,
      startDate: huyStart,
      endDate: huyEnd,
      clausesJson: clauses12m,
      notes: 'Hợp đồng năm đầu tiên.',
      contentSnapshot: huySnap.snapshot,
      sha256Hash: huySnap.sha256Hash,
      lockedAt: huyStart,
      aiReviewJson: JSON.stringify(
        await analyzeContractWithAi({
          title: 'Hợp đồng Lao động 12 tháng - Hoàng Gia Huy',
          contractType: 'FIXED_TERM_12M',
          position: empHuy.position,
          baseSalary: 32_000_000,
          allowance: 3_000_000,
          startDate: huyStart,
          endDate: huyEnd,
          clausesJson: clauses12m,
        }),
      ),
    },
  });

  await prisma.renewalReview.create({
    data: {
      contractId: contractHuy.id,
      milestoneDays: 3,
      deptHeadDecision: 'APPROVE_RENEWAL',
      deptHeadNote: 'Hoàn thành xuất sắc KPI hạ tầng AI, đề xuất tái ký 24 tháng và tăng lương +12%.',
      deptHeadReviewedById: userDeptHead.id,
      deptHeadReviewedAt: addDays(now, -2),
      employeeResponse: 'AGREE_RENEWAL',
      employeeNote: 'Em đồng ý tái ký và gắn bó lâu dài cùng team Kỹ thuật.',
      employeeRespondedAt: addDays(now, -1),
      hrStatus: 'PENDING',
    },
  });

  // 2. Contract expiring in 28 days (30-day milestone - Phạm Thu Hà)
  const haStart = addDays(now, -337);
  const haEnd = addDays(now, 28);
  const haSnap = buildContractSnapshot({
    contractCode: 'HDLD-2025-014',
    version: 1,
    parentContractId: null,
    employeeId: empHa.id,
    employeeName: empHa.fullName,
    employeeCode: empHa.employeeCode,
    title: 'Hợp đồng Lao động 12 tháng - Phạm Thu Hà',
    contractType: 'FIXED_TERM_12M',
    position: empHa.position,
    departmentName: deptTech.name,
    workLocation: 'TP. Hồ Chí Minh / Hybrid',
    baseSalary: 28_000_000,
    allowance: 2_500_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: haStart.toISOString(),
    endDate: haEnd.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_12M'),
    notes: null,
  });

  const contractHa = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2025-014',
      version: 1,
      templateId: tpl12m.id,
      employeeId: empHa.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động 12 tháng - Phạm Thu Hà',
      contractType: 'FIXED_TERM_12M',
      status: 'EXPIRING_SOON',
      position: empHa.position,
      departmentName: deptTech.name,
      baseSalary: 28_000_000,
      allowance: 2_500_000,
      startDate: haStart,
      endDate: haEnd,
      clausesJson: clauses12m,
      contentSnapshot: haSnap.snapshot,
      sha256Hash: haSnap.sha256Hash,
      lockedAt: haStart,
    },
  });

  await prisma.renewalReview.create({
    data: {
      contractId: contractHa.id,
      milestoneDays: 30,
      deptHeadDecision: 'PENDING',
      employeeResponse: 'PENDING',
      hrStatus: 'PENDING',
    },
  });

  // 3. Contract expiring in 44 days (45-day milestone)
  const lanStart = addDays(now, -321);
  const lanEnd = addDays(now, 44);
  const lanSnap = buildContractSnapshot({
    contractCode: 'HDLD-2025-021',
    version: 1,
    parentContractId: null,
    employeeId: empLan.id,
    employeeName: empLan.fullName,
    employeeCode: empLan.employeeCode,
    title: 'Hợp đồng Lao động 12 tháng - Đặng Ngọc Lan',
    contractType: 'FIXED_TERM_12M',
    position: empLan.position,
    departmentName: deptSales.name,
    workLocation: 'TP. Hồ Chí Minh',
    baseSalary: 24_000_000,
    allowance: 4_000_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: lanStart.toISOString(),
    endDate: lanEnd.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_12M'),
    notes: 'Thưởng KPI doanh số theo chính sách phòng Kinh doanh.',
  });

  const contractLan = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2025-021',
      version: 1,
      templateId: tpl12m.id,
      employeeId: empLan.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động 12 tháng - Đặng Ngọc Lan',
      contractType: 'FIXED_TERM_12M',
      status: 'EXPIRING_SOON',
      position: empLan.position,
      departmentName: deptSales.name,
      workLocation: 'TP. Hồ Chí Minh',
      baseSalary: 24_000_000,
      allowance: 4_000_000,
      startDate: lanStart,
      endDate: lanEnd,
      clausesJson: clauses12m,
      notes: 'Thưởng KPI doanh số theo chính sách phòng Kinh doanh.',
      contentSnapshot: lanSnap.snapshot,
      sha256Hash: lanSnap.sha256Hash,
      lockedAt: lanStart,
    },
  });

  await prisma.renewalReview.create({
    data: {
      contractId: contractLan.id,
      milestoneDays: 45,
      deptHeadDecision: 'PENDING',
      employeeResponse: 'PENDING',
      hrStatus: 'PENDING',
    },
  });

  // 4. Contract waiting for Director approval
  const tungStart = addDays(now, 1);
  const tungEnd = addDays(now, 366);
  const tungSnap = buildContractSnapshot({
    contractCode: 'HDLD-2026-039',
    version: 1,
    parentContractId: null,
    employeeId: empTung.id,
    employeeName: empTung.fullName,
    employeeCode: empTung.employeeCode,
    title: 'Hợp đồng Lao động Chính thức - Nguyễn Thanh Tùng',
    contractType: 'FIXED_TERM_12M',
    position: empTung.position,
    departmentName: deptSales.name,
    workLocation: 'TP. Hồ Chí Minh / Hybrid',
    baseSalary: 26_000_000,
    allowance: 2_000_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: tungStart.toISOString(),
    endDate: tungEnd.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_12M'),
    notes: 'HR đã hoàn tất rà soát điều khoản, kính trình Giám đốc ký số.',
  });

  const contractTung = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2026-039',
      version: 1,
      templateId: tpl12m.id,
      employeeId: empTung.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động Chính thức - Nguyễn Thanh Tùng',
      contractType: 'FIXED_TERM_12M',
      status: 'PENDING_DIRECTOR',
      position: empTung.position,
      departmentName: deptSales.name,
      baseSalary: 26_000_000,
      allowance: 2_000_000,
      startDate: tungStart,
      endDate: tungEnd,
      clausesJson: clauses12m,
      notes: 'HR đã hoàn tất rà soát điều khoản, kính trình Giám đốc ký số.',
      contentSnapshot: tungSnap.snapshot,
      sha256Hash: tungSnap.sha256Hash,
      lockedAt: now,
      aiReviewJson: JSON.stringify(
        await analyzeContractWithAi({
          title: 'Hợp đồng Lao động Chính thức - Nguyễn Thanh Tùng',
          contractType: 'FIXED_TERM_12M',
          position: empTung.position,
          baseSalary: 26_000_000,
          allowance: 2_000_000,
          startDate: tungStart,
          endDate: tungEnd,
          clausesJson: clauses12m,
        }),
      ),
    },
  });

  // 5. Historical multi-version lineage (v1 RENEWED + v2 ACTIVE) preserving old contract & signatures
  const trangV1Start = addDays(now, -480);
  const trangV1End = addDays(now, -115);
  const trangV1Snap = buildContractSnapshot({
    contractCode: 'HDLD-2024-003',
    version: 1,
    parentContractId: null,
    employeeId: empTrang.id,
    employeeName: empTrang.fullName,
    employeeCode: empTrang.employeeCode,
    title: 'Hợp đồng Lao động 12 tháng - Đỗ Quỳnh Trang',
    contractType: 'FIXED_TERM_12M',
    position: 'HR Coordinator',
    departmentName: deptHr.name,
    workLocation: 'TP. Hồ Chí Minh',
    baseSalary: 19_000_000,
    allowance: 1_500_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: trangV1Start.toISOString(),
    endDate: trangV1End.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_12M'),
    notes: 'Hợp đồng năm đầu tiên (đã lưu trữ lịch sử sau khi tái ký).',
  });

  const contractTrangV1 = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2024-003',
      version: 1,
      templateId: tpl12m.id,
      employeeId: empTrang.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động 12 tháng - Đỗ Quỳnh Trang',
      contractType: 'FIXED_TERM_12M',
      status: 'RENEWED',
      position: 'HR Coordinator',
      departmentName: deptHr.name,
      workLocation: 'TP. Hồ Chí Minh',
      baseSalary: 19_000_000,
      allowance: 1_500_000,
      startDate: trangV1Start,
      endDate: trangV1End,
      clausesJson: clauses12m,
      notes: 'Hợp đồng năm đầu tiên (đã lưu trữ lịch sử sau khi tái ký).',
      contentSnapshot: trangV1Snap.snapshot,
      sha256Hash: trangV1Snap.sha256Hash,
      lockedAt: trangV1Start,
    },
  });

  const trangV2Start = addDays(now, -114);
  const trangV2End = addDays(now, 615);
  const trangV2Snap = buildContractSnapshot({
    contractCode: 'HDLD-2024-003',
    version: 2,
    parentContractId: contractTrangV1.id,
    employeeId: empTrang.id,
    employeeName: empTrang.fullName,
    employeeCode: empTrang.employeeCode,
    title: 'Hợp đồng Lao động 24 tháng - Đỗ Quỳnh Trang (Gia hạn v2)',
    contractType: 'FIXED_TERM_24M',
    position: 'HR Operations Specialist',
    departmentName: deptHr.name,
    workLocation: 'TP. Hồ Chí Minh / Hybrid',
    baseSalary: 25_000_000,
    allowance: 2_500_000,
    workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    startDate: trangV2Start.toISOString(),
    endDate: trangV2End.toISOString(),
    clauses: getDefaultClauses('FIXED_TERM_24M'),
    notes: 'Tái ký 24 tháng và điều chỉnh tăng lương + chức danh.',
  });

  const contractTrangV2 = await prisma.contract.create({
    data: {
      contractCode: 'HDLD-2024-003',
      version: 2,
      parentContractId: contractTrangV1.id,
      templateId: tpl24m.id,
      employeeId: empTrang.id,
      createdById: userHr.id,
      title: 'Hợp đồng Lao động 24 tháng - Đỗ Quỳnh Trang (Gia hạn v2)',
      contractType: 'FIXED_TERM_24M',
      status: 'ACTIVE',
      position: 'HR Operations Specialist',
      departmentName: deptHr.name,
      workLocation: 'TP. Hồ Chí Minh / Hybrid',
      baseSalary: 25_000_000,
      allowance: 2_500_000,
      startDate: trangV2Start,
      endDate: trangV2End,
      clausesJson: clauses24m,
      notes: 'Tái ký 24 tháng và điều chỉnh tăng lương + chức danh.',
      contentSnapshot: trangV2Snap.snapshot,
      sha256Hash: trangV2Snap.sha256Hash,
      lockedAt: trangV2Start,
    },
  });

  // Signatures on Huy v1, Trang v1 (preserved!), and Trang v2 (active!)
  await prisma.signatureRecord.createMany({
    data: [
      {
        contractId: contractHuy.id,
        signerId: userDirector.id,
        signerRole: 'DIRECTOR',
        signerName: userDirector.fullName,
        signatureImage: makeSigSvg('Lê Quốc Bảo · Verified eSign'),
        documentHash: huySnap.sha256Hash,
        verificationCode: generateVerificationCode(),
        ipAddress: '10.10.1.15',
        userAgent: 'SmartContractAI-Seeder/1.0',
        signedAt: huyStart,
      },
      {
        contractId: contractTrangV1.id,
        signerId: userDirector.id,
        signerRole: 'DIRECTOR',
        signerName: userDirector.fullName,
        signatureImage: makeSigSvg('Lê Quốc Bảo · v1 Archive'),
        documentHash: trangV1Snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        ipAddress: '10.10.1.15',
        userAgent: 'SmartContractAI-Seeder/1.0',
        signedAt: trangV1Start,
      },
      {
        contractId: contractTrangV1.id,
        signerId: userEmpTrang.id,
        signerRole: 'EMPLOYEE',
        signerName: userEmpTrang.fullName,
        signatureImage: makeSigSvg('Đỗ Quỳnh Trang · v1', '#0F766E'),
        documentHash: trangV1Snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        ipAddress: '10.10.1.88',
        userAgent: 'SmartContractAI-Seeder/1.0',
        signedAt: addDays(trangV1Start, 1),
      },
      {
        contractId: contractTrangV2.id,
        signerId: userDirector.id,
        signerRole: 'DIRECTOR',
        signerName: userDirector.fullName,
        signatureImage: makeSigSvg('Lê Quốc Bảo · v2 Active'),
        documentHash: trangV2Snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        ipAddress: '10.10.1.15',
        userAgent: 'SmartContractAI-Seeder/1.0',
        signedAt: trangV2Start,
      },
      {
        contractId: contractTrangV2.id,
        signerId: userEmpTrang.id,
        signerRole: 'EMPLOYEE',
        signerName: userEmpTrang.fullName,
        signatureImage: makeSigSvg('Đỗ Quỳnh Trang · v2', '#0F766E'),
        documentHash: trangV2Snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        ipAddress: '10.10.1.88',
        userAgent: 'SmartContractAI-Seeder/1.0',
        signedAt: addDays(trangV2Start, 1),
      },
    ],
  });

  // Seed Official Policy Radar Sources + 1 initial PolicyUpdate
  const [srcChinhPhu, srcXdcs, srcBhxh] = await Promise.all([
    prisma.policySource.create({
      data: {
        name: 'Báo Điện tử Chính phủ — Lao động & Việc làm',
        authority: 'Cổng Thông tin Điện tử Chính phủ',
        sourceType: 'RSS',
        url: 'https://baochinhphu.vn/rss/lao-dong-viec-lam.rss',
        keywords: 'lao động,lương tối thiểu,hợp đồng,bhxh,bảo hiểm xã hội,thử việc,việc làm',
        isActive: true,
      },
    }),
    prisma.policySource.create({
      data: {
        name: 'Chuyên trang Xây dựng Chính sách Pháp luật',
        authority: 'Cổng TTĐT Chính phủ',
        sourceType: 'HTML',
        url: 'https://xdcs.chinhphu.vn/',
        keywords: 'lao động,lương,bhxh,bảo hiểm,nghị định,hợp đồng,nhân sự',
        isActive: true,
      },
    }),
    prisma.policySource.create({
      data: {
        name: 'Bảo hiểm Xã hội Việt Nam — Chính sách mới',
        authority: 'BHXH Việt Nam',
        sourceType: 'HTML',
        url: 'https://baohiemxahoi.gov.vn/tintuc/Pages/default.aspx',
        keywords: 'bhxh,bhyt,bhtn,lương cơ sở,đóng bảo hiểm,chế độ',
        isActive: true,
      },
    }),
  ]);

  const samplePolicyUrl = 'https://xdcs.chinhphu.vn/';
  const sampleTitle =
    'Rà soát quy định đóng BHXH bắt buộc và mức lương tối thiểu vùng đối với HĐLĐ từ 01 tháng trở lên';
  const sampleSummary =
    'Hướng dẫn doanh nghiệp cập nhật căn cứ đóng BHXH, BHYT, BHTN và đối chiếu mức lương tối thiểu vùng khi ký mới hoặc gia hạn hợp đồng lao động.';
  const sampleHash = sha256Hex(`${sampleTitle.toLowerCase()}|${samplePolicyUrl}|${sampleSummary.toLowerCase()}`);

  const samplePolicy = await prisma.policyUpdate.create({
    data: {
      sourceId: srcXdcs.id,
      title: sampleTitle,
      sourceUrl: samplePolicyUrl,
      publishedAt: addDays(now, -1),
      rawSummary: sampleSummary,
      contentHash: sampleHash,
      impactLevel: 'HIGH',
      affectedClausesJson: JSON.stringify([
        'Điều 2. Lương, phụ cấp và chế độ phúc lợi',
        'Điều 5. Gia hạn, tái ký và chấm dứt hợp đồng',
      ]),
      aiAnalysisJson: JSON.stringify({
        advisoryOnly: true,
        provider: 'rule-engine',
        impactLevel: 'HIGH',
        affectedContractTypes: ['PROBATION', 'FIXED_TERM_12M', 'FIXED_TERM_24M', 'INDEFINITE'],
        affectedClauses: [
          'Điều 2. Lương, phụ cấp và chế độ phúc lợi',
          'Điều 5. Gia hạn, tái ký và chấm dứt hợp đồng',
        ],
        summary:
          'Chính sách tác động trực tiếp đến căn cứ tính lương tối thiểu vùng và trích đóng BHXH trong các mẫu HĐLĐ.',
        recommendedClauseChanges:
          'Ghi rõ mức lương cơ bản không thấp hơn mức lương tối thiểu vùng tại nơi làm việc và căn cứ đóng BHXH bắt buộc theo Luật BHXH mới.',
        actionChecklist: [
          'Kiểm tra mẫu TPL-FIXED-12M và TPL-FIXED-24M tại mục Mẫu hợp đồng.',
          'Đối chiếu văn bản gốc từ Cổng TTĐT Chính phủ trước khi trình Giám đốc ban hành mẫu mới.',
        ],
        analyzedAt: now.toISOString(),
      }),
      reviewStatus: 'NEW',
    },
  });

  // Reference unused vars cleanly
  void tplProbation;
  void tplIndef;
  void tplSalaryInc;
  void srcChinhPhu;
  void srcBhxh;

  await prisma.notification.createMany({
    data: [
      {
        recipientRole: 'HR',
        type: 'NEW_EMPLOYEE',
        title: 'Nhân sự mới hoàn tất hồ sơ: Vũ Đức Nam',
        message:
          'Vũ Đức Nam (Backend & Smart Contract Engineer - Phòng Kỹ thuật & AI) đã khai báo xong hồ sơ cá nhân. Vui lòng tạo hợp đồng lao động.',
        actionUrl: `/contracts/new?employeeId=${empNam.id}`,
        dedupeKey: `NEW_EMPLOYEE:${empNam.id}`,
      },
      {
        recipientRole: 'HR',
        type: 'EXPIRY_3D',
        milestoneDays: 3,
        title: '[KHẨN CẤP (≤ 3 ngày)] Hợp đồng HDLD-2025-008 sắp hết hạn',
        message:
          'Hoàng Gia Huy đã đồng ý gia hạn và Trưởng BP đã duyệt tái ký. HR có thể chỉnh sửa thông tin và xác nhận tái ký ngay.',
        actionUrl: `/contracts/${contractHuy.id}`,
        dedupeKey: `EXPIRY_3D:${contractHuy.id}:HR:ALL`,
      },
      {
        recipientRole: 'HR',
        type: 'EXPIRY_30D',
        milestoneDays: 30,
        title: '[Mốc 30 ngày] Hợp đồng HDLD-2025-014 sắp hết hạn',
        message: 'Hợp đồng của Phạm Thu Hà còn 28 ngày. Đang chờ Trưởng BP đánh giá và NV phản hồi.',
        actionUrl: `/contracts/${contractHa.id}`,
        dedupeKey: `EXPIRY_30D:${contractHa.id}:HR:ALL`,
      },
      {
        recipientRole: 'DEPT_HEAD',
        recipientUserId: userDeptHead.id,
        type: 'EXPIRY_30D',
        milestoneDays: 30,
        title: '[Mốc 30 ngày] Cần đánh giá tái ký cho Phạm Thu Hà',
        message: 'Hợp đồng HDLD-2025-014 còn 28 ngày hết hạn. Vui lòng đánh giá tái ký hoặc đề xuất chấm dứt.',
        actionUrl: `/contracts/${contractHa.id}`,
        dedupeKey: `EXPIRY_30D:${contractHa.id}:DEPT_HEAD:${userDeptHead.id}`,
      },
      {
        recipientRole: 'EMPLOYEE',
        recipientUserId: userEmployee.id,
        type: 'EXPIRY_30D',
        milestoneDays: 30,
        title: '[Mốc 30 ngày] Phản hồi gia hạn hợp đồng HDLD-2025-014',
        message: 'Hợp đồng của bạn còn 28 ngày hết hạn. Vui lòng phản hồi nguyện vọng gia hạn.',
        actionUrl: `/contracts/${contractHa.id}`,
        dedupeKey: `EXPIRY_30D:${contractHa.id}:EMPLOYEE:${userEmployee.id}`,
      },
      {
        recipientRole: 'HR',
        type: 'EXPIRY_45D',
        milestoneDays: 45,
        title: '[Mốc 45 ngày] Hợp đồng HDLD-2025-021 sắp hết hạn',
        message: 'Hợp đồng của Đặng Ngọc Lan (Kinh doanh B2B) còn 44 ngày hết hạn.',
        actionUrl: `/contracts/${contractLan.id}`,
        dedupeKey: `EXPIRY_45D:${contractLan.id}:HR:ALL`,
      },
      {
        recipientRole: 'DIRECTOR',
        recipientUserId: userDirector.id,
        type: 'CONTRACT_PENDING_DIRECTOR',
        title: 'Hợp đồng mới chờ phê duyệt & Ký số: HDLD-2026-039',
        message: 'HR đã trình hợp đồng của Nguyễn Thanh Tùng. AI đánh giá rủi ro thấp, sẵn sàng ký số.',
        actionUrl: `/contracts/${contractTung.id}`,
        dedupeKey: `PENDING_DIRECTOR:${contractTung.id}`,
      },
      {
        recipientRole: 'HR',
        type: 'POLICY_RADAR_ALERT',
        title: `[Policy Radar · HIGH] ${sampleTitle}`,
        message: 'Tác động tới căn cứ lương tối thiểu vùng & BHXH trong mẫu HĐLĐ. Bấm để đối chiếu nguồn gốc.',
        actionUrl: `/policy-radar?highlight=${samplePolicy.id}`,
        sourceUrl: samplePolicyUrl,
        dedupeKey: `POLICY_RADAR:${samplePolicy.id}:HR`,
      },
      {
        recipientRole: 'DIRECTOR',
        type: 'POLICY_RADAR_ALERT',
        title: `[Policy Radar · HIGH] ${sampleTitle}`,
        message: 'Tác động tới căn cứ lương tối thiểu vùng & BHXH trong mẫu HĐLĐ. Bấm để đối chiếu nguồn gốc.',
        actionUrl: `/policy-radar?highlight=${samplePolicy.id}`,
        sourceUrl: samplePolicyUrl,
        dedupeKey: `POLICY_RADAR:${samplePolicy.id}:DIRECTOR`,
      },
    ],
  });

  const events: Array<{
    actor: typeof userHr;
    action: string;
    entityType: string;
    entityId: string;
    details: Record<string, unknown>;
  }> = [
    {
      actor: userNewEmp,
      action: 'EMPLOYEE_PROFILE_SUBMITTED',
      entityType: 'EmployeeProfile',
      entityId: empNam.id,
      details: { employeeCode: empNam.employeeCode, fullName: empNam.fullName, notifiedRole: 'HR' },
    },
    {
      actor: userHr,
      action: 'CONTRACT_SUBMITTED_TO_DIRECTOR',
      entityType: 'Contract',
      entityId: contractTung.id,
      details: { contractCode: contractTung.contractCode, sha256Hash: tungSnap.sha256Hash },
    },
    {
      actor: userDeptHead,
      action: 'RENEWAL_DEPT_HEAD_REVIEWED',
      entityType: 'Contract',
      entityId: contractHuy.id,
      details: { decision: 'APPROVE_RENEWAL', milestoneDays: 3 },
    },
  ];

  // Seed 2-level Salary Adjustment Proposals (Approved / Pending Director / Pending Dept Head)
  const slr1Eff = addDays(now, 15);
  const slr1Snap = buildSalaryProposalSnapshot({
    requestCode: 'SLR-2026-001',
    employeeId: empHa.id,
    employeeCode: empHa.employeeCode,
    departmentId: deptTech.id,
    sourceContractId: contractHa.id,
    currentBaseSalary: 28_000_000,
    currentAllowance: 2_500_000,
    proposedBaseSalary: 33_000_000,
    proposedAllowance: 3_000_000,
    currentPosition: empHa.position,
    proposedPosition: 'Lead Product Designer',
    effectiveDate: slr1Eff.toISOString().slice(0, 10),
    reason: 'Hoàn thành xuất sắc thiết kế UI/UX Smart Contract AI v3.0 và vượt KPI Q4.',
  });
  await prisma.salaryAdjustmentRequest.create({
    data: {
      requestCode: 'SLR-2026-001',
      employeeId: empHa.id,
      sourceContractId: contractHa.id,
      createdById: userHr.id,
      departmentId: deptTech.id,
      status: 'APPROVED',
      currentBaseSalary: 28_000_000,
      currentAllowance: 2_500_000,
      proposedBaseSalary: 33_000_000,
      proposedAllowance: 3_000_000,
      currentPosition: empHa.position,
      proposedPosition: 'Lead Product Designer',
      effectiveDate: slr1Eff,
      reason: 'Hoàn thành xuất sắc thiết kế UI/UX Smart Contract AI v3.0 và vượt KPI Q4.',
      aiAdvisoryJson: JSON.stringify({
        advisoryOnly: true,
        provider: 'rule-engine',
        increasePercent: 18,
        monthlyDelta: 5_500_000,
        annualEmployerCostDelta: 78_900_000,
        budgetRisk: 'MEDIUM',
        summary: 'Mức tăng +18% phù hợp vai trò Lead Product Designer và nằm trong khung ngân sách Q1.',
        directorChecklist: ['Thăng chức lên Lead Product Designer', 'Đã có đánh giá KPI từ Trưởng bộ phận Kỹ thuật'],
      }),
      contentSnapshot: slr1Snap.snapshot,
      sha256Hash: slr1Snap.sha256Hash,
      signatures: {
        create: [
          {
            signerId: userDeptHead.id,
            signerRole: 'DEPT_HEAD',
            signerName: userDeptHead.fullName,
            signatureImage: makeSigSvg('Lê Minh Quân (Dept)'),
            documentHash: slr1Snap.sha256Hash,
            verificationCode: generateVerificationCode(),
            comment: 'Đồng ý thăng chức Lead Designer',
            ipAddress: '127.0.0.1',
            userAgent: 'SeedScript',
          },
          {
            signerId: userDirector.id,
            signerRole: 'DIRECTOR',
            signerName: userDirector.fullName,
            signatureImage: makeSigSvg('Trần Bảo Long (Dir)', '#047857'),
            documentHash: slr1Snap.sha256Hash,
            verificationCode: generateVerificationCode(),
            comment: 'Phê duyệt ngân sách quý tới',
            ipAddress: '127.0.0.1',
            userAgent: 'SeedScript',
          },
        ],
      },
    },
  });

  const slr2Eff = addDays(now, 10);
  const slr2Snap = buildSalaryProposalSnapshot({
    requestCode: 'SLR-2026-002',
    employeeId: empHuy.id,
    employeeCode: empHuy.employeeCode,
    departmentId: deptTech.id,
    sourceContractId: contractHuy.id,
    currentBaseSalary: 32_000_000,
    currentAllowance: 3_000_000,
    proposedBaseSalary: 38_000_000,
    proposedAllowance: 3_500_000,
    currentPosition: empHuy.position,
    proposedPosition: 'Senior AI Infrastructure Engineer',
    effectiveDate: slr2Eff.toISOString().slice(0, 10),
    reason: 'Vận hành hệ thống AI & zero-downtime deployment vượt SLA 99.95%.',
  });
  await prisma.salaryAdjustmentRequest.create({
    data: {
      requestCode: 'SLR-2026-002',
      employeeId: empHuy.id,
      sourceContractId: contractHuy.id,
      createdById: userDeptHead.id,
      departmentId: deptTech.id,
      status: 'PENDING_DIRECTOR',
      currentBaseSalary: 32_000_000,
      currentAllowance: 3_000_000,
      proposedBaseSalary: 38_000_000,
      proposedAllowance: 3_500_000,
      currentPosition: empHuy.position,
      proposedPosition: 'Senior AI Infrastructure Engineer',
      effectiveDate: slr2Eff,
      reason: 'Vận hành hệ thống AI & zero-downtime deployment vượt SLA 99.95%.',
      aiAdvisoryJson: JSON.stringify({
        advisoryOnly: true,
        provider: 'rule-engine',
        increasePercent: 18.6,
        monthlyDelta: 6_500_000,
        annualEmployerCostDelta: 93_480_000,
        budgetRisk: 'MEDIUM',
        summary: 'Đề xuất tăng +18.6% cho vị trí hạ tầng trọng yếu.',
        directorChecklist: ['Trưởng bộ phận đã ký đề xuất bước 1', 'Chờ Giám đốc ký duyệt ngân sách'],
      }),
      contentSnapshot: slr2Snap.snapshot,
      sha256Hash: slr2Snap.sha256Hash,
      signatures: {
        create: [
          {
            signerId: userDeptHead.id,
            signerRole: 'DEPT_HEAD',
            signerName: userDeptHead.fullName,
            signatureImage: makeSigSvg('Lê Minh Quân (Dept)'),
            documentHash: slr2Snap.sha256Hash,
            verificationCode: generateVerificationCode(),
            comment: 'Trưởng phòng ký đề xuất tăng bậc',
            ipAddress: '127.0.0.1',
            userAgent: 'SeedScript',
          },
        ],
      },
    },
  });

  const bulkStartAnchor = addDays(now, -30);
  void bulkStartAnchor;

  // ========== BULK REALISTIC DATA (>= 12+ PER CATEGORY FOR PAGINATION & TESTING) ==========
  const bulkDepts = [deptTech, deptSales, deptHr];
  const bulkNames = [
    'Nguyễn Bảo Châu', 'Trần Minh Quân', 'Lê Thị Thu Thảo', 'Phạm Anh Tuấn',
    'Võ Hồng Nhung', 'Đỗ Quang Khải', 'Bùi Khánh Linh', 'Đặng Hữu Phước',
    'Hoàng Mỹ Duyên', 'Ngô Gia Bảo', 'Phan Thanh Trúc', 'Dương Trọng Nghĩa',
    'Huỳnh Ngọc Ánh', 'Lý Hải Đăng', 'Vương Tú Quyên', 'Tạ Quốc Việt',
    'Trương Bảo Ngọc', 'Đinh Xuân Trường', 'Mai Phương Linh', 'Hồ Tuấn Kiệt',
    'Lâm Thùy Dương', 'Cao Hoàng Sơn', 'Châu Minh Nhật', 'Tô Khánh Vân',
  ];
  const bulkPositions = [
    'Senior Fullstack Engineer', 'AI Research Engineer', 'Account Manager B2B',
    'DevOps & Cloud Engineer', 'Business Analyst', 'Talent Acquisition Partner',
    'QA Automation Lead', 'Enterprise Sales Executive', 'Product Manager',
    'Data Engineer', 'Compensation & Benefits Specialist', 'Security Engineer',
  ];

  // 1. 24 Additional Employees (12 SUBMITTED_FOR_CONTRACT needing contracts + 12 ACTIVE)
  const bulkEmployees: Array<{ emp: typeof empHa; dept: typeof deptTech; pos: string }> = [];
  for (let i = 0; i < bulkNames.length; i++) {
    const idx = i + 101;
    const isPendingContract = i < 12;
    const dept = bulkDepts[i % bulkDepts.length];
    const pos = bulkPositions[i % bulkPositions.length];
    const createdAt = addDays(now, -(35 + i));
    const emp = await prisma.employeeProfile.create({
      data: {
        employeeCode: `NV-2026-${idx}`,
        fullName: bulkNames[i],
        email: `staff${idx}@smartcontract.ai`,
        phone: `09${String(10000000 + idx * 1234).slice(0, 8)}`,
        departmentId: dept.id,
        position: pos,
        employmentType: i % 4 === 0 ? 'PROBATION' : 'FULL_TIME',
        onboardingStatus: isPendingContract ? 'SUBMITTED_FOR_CONTRACT' : 'ACTIVE',
        nationalId: `079${String(199000000 + idx * 71)}`,
        taxCode: `${8100000000 + idx * 13}`,
        bankName: i % 2 === 0 ? 'Vietcombank' : 'Techcombank',
        bankAccount: `190${String(300000000 + idx * 59)}`,
        address: `Quận ${(i % 10) + 1}, TP. Hồ Chí Minh`,
        dateOfBirth: `199${(i % 7) + 2}-0${(i % 9) + 1}-1${i % 9}`,
        emergencyContactName: `Người thân ${bulkNames[i]}`,
        emergencyContactPhone: `098${String(2000000 + idx * 17).slice(0, 7)}`,
        profileSubmittedAt: createdAt,
        createdAt,
        updatedAt: createdAt,
      },
    });
    bulkEmployees.push({ emp, dept, pos });
  }

  // Helper to create bulk contracts cleanly with valid SHA-256 snapshots (older updatedAt so Page 1 fixtures stay on Page 1)
  let bulkCodeSeq = 201;
  async function createBulkContract(opts: {
    empObj: { emp: (typeof bulkEmployees)[number]['emp']; dept: typeof deptTech; pos: string };
    title: string;
    contractType: 'PROBATION' | 'FIXED_TERM_12M' | 'FIXED_TERM_24M' | 'INDEFINITE' | 'SALARY_INCREASE' | 'ADDENDUM';
    status: 'DRAFT' | 'PENDING_DIRECTOR' | 'PENDING_EMPLOYEE' | 'ACTIVE' | 'EXPIRING_SOON' | 'RENEWED' | 'TERMINATED';
    baseSalary: number;
    allowance: number;
    startOffsetDays: number;
    endOffsetDays: number | null;
    daysAgoUpdated: number;
    withDirectorSig?: boolean;
    withEmployeeSig?: boolean;
    milestoneDays?: number;
    salaryAdjustmentId?: string;
    notes?: string;
  }) {
    bulkCodeSeq += 1;
    const code = `HDLD-2026-${bulkCodeSeq}`;
    const startDate = addDays(now, opts.startOffsetDays);
    const endDate =
      opts.contractType === 'INDEFINITE' || opts.endOffsetDays === null
        ? null
        : addDays(now, opts.endOffsetDays);
    const clauses = getDefaultClauses(opts.contractType);
    const updatedAt = addDays(now, -opts.daysAgoUpdated);
    const shouldLock = opts.status !== 'DRAFT';
    const snap = shouldLock
      ? buildContractSnapshot({
          contractCode: code,
          version: 1,
          parentContractId: null,
          employeeId: opts.empObj.emp.id,
          employeeName: opts.empObj.emp.fullName,
          employeeCode: opts.empObj.emp.employeeCode,
          title: opts.title,
          contractType: opts.contractType,
          position: opts.empObj.pos,
          departmentName: opts.empObj.dept.name,
          workLocation: 'TP. Hồ Chí Minh / Hybrid',
          baseSalary: opts.baseSalary,
          allowance: opts.allowance,
          workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
          startDate: startDate.toISOString(),
          endDate: endDate ? endDate.toISOString() : null,
          clauses,
          notes: opts.notes ?? null,
        })
      : null;

    const c = await prisma.contract.create({
      data: {
        contractCode: code,
        version: 1,
        templateId:
          opts.contractType === 'SALARY_INCREASE'
            ? tplSalaryInc.id
            : opts.contractType === 'PROBATION'
              ? tplProbation.id
              : opts.contractType === 'FIXED_TERM_24M'
                ? tpl24m.id
                : tpl12m.id,
        salaryAdjustmentId: opts.salaryAdjustmentId ?? null,
        employeeId: opts.empObj.emp.id,
        createdById: userHr.id,
        title: opts.title,
        contractType: opts.contractType,
        status: opts.status,
        position: opts.empObj.pos,
        departmentName: opts.empObj.dept.name,
        baseSalary: opts.baseSalary,
        allowance: opts.allowance,
        startDate,
        endDate,
        clausesJson: JSON.stringify(clauses),
        notes: opts.notes ?? null,
        contentSnapshot: snap?.snapshot ?? null,
        sha256Hash: snap?.sha256Hash ?? null,
        lockedAt: shouldLock ? updatedAt : null,
        createdAt: updatedAt,
        updatedAt,
      },
    });

    if (opts.milestoneDays) {
      await prisma.renewalReview.create({
        data: {
          contractId: c.id,
          milestoneDays: opts.milestoneDays,
          deptHeadDecision: opts.milestoneDays <= 3 ? 'APPROVE_RENEWAL' : 'PENDING',
          deptHeadNote: opts.milestoneDays <= 3 ? 'Đạt KPI, đề xuất gia hạn.' : null,
          employeeResponse: 'PENDING',
          hrStatus: 'PENDING',
        },
      });
    }

    if (snap && opts.withDirectorSig) {
      await prisma.signatureRecord.create({
        data: {
          contractId: c.id,
          signerId: userDirector.id,
          signerRole: 'DIRECTOR',
          signerName: userDirector.fullName,
          signatureImage: makeSigSvg('Lê Quốc Bảo · Bulk Seed'),
          documentHash: snap.sha256Hash,
          verificationCode: generateVerificationCode(),
          ipAddress: '10.10.1.15',
          userAgent: 'SmartContractAI-Seeder/2.0',
          signedAt: addDays(now, -(510 + bulkCodeSeq)),
        },
      });
    }
    if (snap && opts.withEmployeeSig) {
      await prisma.signatureRecord.create({
        data: {
          contractId: c.id,
          signerId: userEmployee.id,
          signerRole: 'EMPLOYEE',
          signerName: opts.empObj.emp.fullName,
          signatureImage: makeSigSvg(`${opts.empObj.emp.fullName}`, '#0F766E'),
          documentHash: snap.sha256Hash,
          verificationCode: generateVerificationCode(),
          ipAddress: '10.10.1.99',
          userAgent: 'SmartContractAI-Seeder/2.0',
          signedAt: addDays(now, -(505 + bulkCodeSeq)),
        },
      });
    }

    return c;
  }

  const activeBulkPool = bulkEmployees.slice(12); // 12 ACTIVE employees

  // 2a. 11 Contracts waiting for Director signature (PENDING_DIRECTOR)
  for (let i = 0; i < 11; i++) {
    const eo = activeBulkPool[i % activeBulkPool.length];
    await createBulkContract({
      empObj: eo,
      title: `Hợp đồng Lao động Chờ Giám đốc ký - ${eo.emp.fullName}`,
      contractType: i % 3 === 0 ? 'PROBATION' : 'FIXED_TERM_12M',
      status: 'PENDING_DIRECTOR',
      baseSalary: 22_000_000 + i * 1_200_000,
      allowance: 2_000_000,
      startOffsetDays: 5 + i,
      endOffsetDays: i % 3 === 0 ? 65 : 370,
      daysAgoUpdated: 15 + i,
      notes: 'Đã khóa SHA-256, đang đợi Giám đốc ký số.',
    });
  }

  // 2b. 10 Contracts waiting for Employee signature (PENDING_EMPLOYEE, Director already signed)
  for (let i = 0; i < 10; i++) {
    const eo = activeBulkPool[(i + 2) % activeBulkPool.length];
    await createBulkContract({
      empObj: eo,
      title: `Hợp đồng Đợi Nhân viên Ký xác nhận - ${eo.emp.fullName}`,
      contractType: i % 2 === 0 ? 'FIXED_TERM_12M' : 'FIXED_TERM_24M',
      status: 'PENDING_EMPLOYEE',
      baseSalary: 24_000_000 + i * 1_000_000,
      allowance: 2_500_000,
      startOffsetDays: 2 + i,
      endOffsetDays: 365 + i * 30,
      daysAgoUpdated: 28 + i,
      withDirectorSig: true,
      notes: 'Giám đốc đã ký số, chờ người lao động xác nhận.',
    });
  }

  // 2c. 11 Contracts Expiring Soon (EXPIRING_SOON across 3 / 30 / 45 day milestones)
  const bulkExpiringContracts = [];
  for (let i = 0; i < 11; i++) {
    const eo = activeBulkPool[i % activeBulkPool.length];
    const daysLeft = i < 3 ? 2 + i : i < 7 ? 15 + (i - 3) * 4 : 33 + (i - 7) * 3;
    const milestoneDays = daysLeft <= 3 ? 3 : daysLeft <= 30 ? 30 : 45;
    const c = await createBulkContract({
      empObj: eo,
      title: `Hợp đồng Sắp hết hạn (Còn ${daysLeft} ngày) - ${eo.emp.fullName}`,
      contractType: i % 2 === 0 ? 'FIXED_TERM_12M' : 'FIXED_TERM_24M',
      status: 'EXPIRING_SOON',
      baseSalary: 27_000_000 + i * 900_000,
      allowance: 2_500_000,
      startOffsetDays: -(365 - daysLeft),
      endOffsetDays: daysLeft,
      daysAgoUpdated: 40 + i,
      withDirectorSig: true,
      withEmployeeSig: true,
      milestoneDays,
    });
    bulkExpiringContracts.push(c);
  }

  // 2d. 10 Expired / Terminated & Renewed historical contracts + 5 DRAFT contracts
  for (let i = 0; i < 10; i++) {
    const eo = activeBulkPool[(i + 4) % activeBulkPool.length];
    const isTerminated = i < 6;
    await createBulkContract({
      empObj: eo,
      title: isTerminated
        ? `Hợp đồng Đã hết hạn / Thanh lý - ${eo.emp.fullName}`
        : `Hợp đồng Cũ Đã tái ký - ${eo.emp.fullName}`,
      contractType: 'FIXED_TERM_12M',
      status: isTerminated ? 'TERMINATED' : 'RENEWED',
      baseSalary: 19_000_000 + i * 700_000,
      allowance: 1_500_000,
      startOffsetDays: -(450 + i * 20),
      endOffsetDays: -(85 + i * 20),
      daysAgoUpdated: 55 + i,
      withDirectorSig: true,
      withEmployeeSig: true,
    });
  }
  for (let i = 0; i < 5; i++) {
    const eo = bulkEmployees[i]; // Pending onboarding employees with Drafts prepared
    await createBulkContract({
      empObj: eo,
      title: `Bản nháp Hợp đồng Lao động - ${eo.emp.fullName}`,
      contractType: 'PROBATION',
      status: 'DRAFT',
      baseSalary: 20_000_000 + i * 1_500_000,
      allowance: 1_500_000,
      startOffsetDays: 7 + i,
      endOffsetDays: 67 + i,
      daysAgoUpdated: 70 + i,
      notes: 'Bản nháp HR đang chuẩn bị để xem trước PDF và khóa SHA-256.',
    });
  }

  // 2e. 11 Salary Increase Contracts (SALARY_INCREASE across ACTIVE, PENDING_DIRECTOR, PENDING_EMPLOYEE)
  for (let i = 0; i < 11; i++) {
    const eo = activeBulkPool[i % activeBulkPool.length];
    const st = i < 5 ? 'ACTIVE' : i < 8 ? 'PENDING_DIRECTOR' : 'PENDING_EMPLOYEE';
    await createBulkContract({
      empObj: eo,
      title: `Phụ lục / Hợp đồng Tăng lương đợt ${i + 1} - ${eo.emp.fullName}`,
      contractType: 'SALARY_INCREASE',
      status: st,
      baseSalary: 32_000_000 + i * 1_500_000,
      allowance: 3_000_000 + (i % 3) * 500_000,
      startOffsetDays: i < 5 ? -(20 + i * 5) : 10 + i,
      endOffsetDays: null,
      daysAgoUpdated: 80 + i,
      withDirectorSig: st !== 'PENDING_DIRECTOR',
      withEmployeeSig: st === 'ACTIVE',
      notes: 'Điều chỉnh thu nhập theo đánh giá hiệu suất KPI định kỳ.',
    });
  }

  // 2f. 8 Additional Standard ACTIVE contracts
  for (let i = 0; i < 8; i++) {
    const eo = activeBulkPool[(i + 1) % activeBulkPool.length];
    await createBulkContract({
      empObj: eo,
      title: `Hợp đồng Lao động Chính thức - ${eo.emp.fullName}`,
      contractType: i % 3 === 0 ? 'INDEFINITE' : 'FIXED_TERM_24M',
      status: 'ACTIVE',
      baseSalary: 29_000_000 + i * 1_800_000,
      allowance: 3_000_000,
      startOffsetDays: -(120 + i * 15),
      endOffsetDays: i % 3 === 0 ? null : 600 - i * 15,
      daysAgoUpdated: 95 + i,
      withDirectorSig: true,
      withEmployeeSig: true,
    });
  }

  // 3. 14 Additional Salary Adjustment Requests (SLR-2026-003 .. 016 -> total 16 proposals)
  const bulkSalaryStatuses: Array<
    'PENDING_DEPT_HEAD' | 'PENDING_DIRECTOR' | 'APPROVED' | 'CONVERTED_TO_CONTRACT' | 'REJECTED'
  > = [
    'PENDING_DEPT_HEAD', 'PENDING_DEPT_HEAD', 'PENDING_DEPT_HEAD', 'PENDING_DEPT_HEAD',
    'PENDING_DIRECTOR', 'PENDING_DIRECTOR', 'PENDING_DIRECTOR', 'PENDING_DIRECTOR',
    'APPROVED', 'APPROVED', 'APPROVED', 'APPROVED',
    'CONVERTED_TO_CONTRACT', 'CONVERTED_TO_CONTRACT',
    'REJECTED', 'REJECTED',
  ];

  for (let i = 0; i < bulkSalaryStatuses.length; i++) {
    const st = bulkSalaryStatuses[i];
    const eo = activeBulkPool[i % activeBulkPool.length];
    const reqCode = `SLR-2026-${String(i + 3).padStart(3, '0')}`;
    const curSal = 24_000_000 + (i % 5) * 2_000_000;
    const propSal = Math.round(curSal * 1.18);
    const curAllow = 2_000_000;
    const propAllow = 3_000_000;
    const eff = addDays(now, 15 + i);
    const createdAt = addDays(now, -(25 + i));
    const snap = buildSalaryProposalSnapshot({
      requestCode: reqCode,
      employeeId: eo.emp.id,
      employeeCode: eo.emp.employeeCode,
      departmentId: eo.dept.id,
      sourceContractId: bulkExpiringContracts[i % bulkExpiringContracts.length]?.id ?? null,
      currentBaseSalary: curSal,
      currentAllowance: curAllow,
      proposedBaseSalary: propSal,
      proposedAllowance: propAllow,
      currentPosition: eo.pos,
      proposedPosition: `Senior ${eo.pos}`,
      effectiveDate: eff.toISOString().slice(0, 10),
      reason: `Đề xuất điều chỉnh lương định kỳ #${i + 3}: hoàn thành xuất sắc KPI và mở rộng trách nhiệm.`,
    });

    const sigsToCreate: Array<{
      signerId: string;
      signerRole: 'DEPT_HEAD' | 'DIRECTOR';
      signerName: string;
      signatureImage: string;
      documentHash: string;
      verificationCode: string;
      comment: string;
      ipAddress: string;
      userAgent: string;
      signedAt: Date;
    }> = [];

    if (st === 'PENDING_DIRECTOR' || st === 'APPROVED' || st === 'CONVERTED_TO_CONTRACT') {
      sigsToCreate.push({
        signerId: userDeptHead.id,
        signerRole: 'DEPT_HEAD',
        signerName: userDeptHead.fullName,
        signatureImage: makeSigSvg('Lê Minh Quân (Dept)'),
        documentHash: snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        comment: 'Trưởng bộ phận ký xác nhận KPI đạt chuẩn.',
        ipAddress: '10.10.1.20',
        userAgent: 'SeedScript',
        signedAt: addDays(createdAt, 1),
      });
    }
    if (st === 'APPROVED' || st === 'CONVERTED_TO_CONTRACT') {
      sigsToCreate.push({
        signerId: userDirector.id,
        signerRole: 'DIRECTOR',
        signerName: userDirector.fullName,
        signatureImage: makeSigSvg('Trần Bảo Long (Dir)', '#047857'),
        documentHash: snap.sha256Hash,
        verificationCode: generateVerificationCode(),
        comment: 'Giám đốc duyệt ngân sách tăng lương.',
        ipAddress: '10.10.1.15',
        userAgent: 'SeedScript',
        signedAt: addDays(createdAt, 2),
      });
    }

    const slrRow = await prisma.salaryAdjustmentRequest.create({
      data: {
        requestCode: reqCode,
        employeeId: eo.emp.id,
        sourceContractId: bulkExpiringContracts[i % bulkExpiringContracts.length]?.id ?? null,
        createdById: i % 2 === 0 ? userHr.id : userDeptHead.id,
        departmentId: eo.dept.id,
        status: st,
        currentBaseSalary: curSal,
        currentAllowance: curAllow,
        proposedBaseSalary: propSal,
        proposedAllowance: propAllow,
        currentPosition: eo.pos,
        proposedPosition: `Senior ${eo.pos}`,
        effectiveDate: eff,
        reason: `Đề xuất điều chỉnh lương định kỳ #${i + 3}: hoàn thành xuất sắc KPI và mở rộng trách nhiệm.`,
        rejectionReason:
          st === 'REJECTED' ? 'Chưa đủ 12 tháng công tác ở bậc hiện tại, dời sang kỳ đánh giá sau.' : null,
        aiAdvisoryJson: JSON.stringify({
          advisoryOnly: true,
          provider: 'rule-engine',
          increasePercent: 18,
          monthlyDelta: propSal + propAllow - (curSal + curAllow),
          annualEmployerCostDelta: Math.round((propSal - curSal) * 12 * 1.215),
          budgetRisk: i % 3 === 0 ? 'HIGH' : 'MEDIUM',
          summary: `Đề xuất tăng +18% từ ${curSal.toLocaleString('vi-VN')} lên ${propSal.toLocaleString('vi-VN')} VNĐ.`,
          directorChecklist: ['Đối chiếu ngân sách phòng ban', 'Kiểm tra bậc lương nội bộ'],
        }),
        contentSnapshot: snap.snapshot,
        sha256Hash: snap.sha256Hash,
        createdAt,
        updatedAt: createdAt,
        ...(sigsToCreate.length > 0 ? { signatures: { create: sigsToCreate } } : {}),
      },
    });

    if (st === 'CONVERTED_TO_CONTRACT') {
      await createBulkContract({
        empObj: eo,
        title: `Phụ lục Tăng lương (${reqCode}) - ${eo.emp.fullName}`,
        contractType: 'SALARY_INCREASE',
        status: 'ACTIVE',
        baseSalary: propSal,
        allowance: propAllow,
        startOffsetDays: -3,
        endOffsetDays: null,
        daysAgoUpdated: 30 + i,
        withDirectorSig: true,
        withEmployeeSig: true,
        salaryAdjustmentId: slrRow.id,
        notes: `[Căn cứ Tờ trình nâng lương đã duyệt: ${reqCode}]`,
      });
    }
  }

  // 4. 12 Additional Policy Radar Updates (for multi-page Policy Radar list)
  const policyLevels: Array<'HIGH' | 'MEDIUM' | 'LOW'> = [
    'HIGH', 'MEDIUM', 'LOW', 'MEDIUM', 'HIGH', 'LOW',
    'MEDIUM', 'LOW', 'HIGH', 'LOW', 'MEDIUM', 'LOW',
  ];
  for (let i = 0; i < policyLevels.length; i++) {
    const pTitle = `Thông tư / Nghị định hướng dẫn lao động & BHXH cập nhật #${i + 2}`;
    const pUrl = `https://baochinhphu.vn/chinh-sach-moi-${i + 2}`;
    const pSummary = `Bổ sung quy định chi tiết về chế độ làm việc, thử việc, hợp đồng điện tử và mức trích đóng BHXH kỳ #${i + 2}.`;
    await prisma.policyUpdate.create({
      data: {
        sourceId: i % 2 === 0 ? srcChinhPhu.id : srcBhxh.id,
        title: pTitle,
        sourceUrl: pUrl,
        publishedAt: addDays(now, -(2 + i)),
        rawSummary: pSummary,
        contentHash: sha256Hex(`${pTitle}|${pUrl}|${i}`),
        impactLevel: policyLevels[i],
        affectedClausesJson: JSON.stringify(['Điều 2. Lương, phụ cấp và chế độ phúc lợi']),
        aiAnalysisJson: JSON.stringify({
          advisoryOnly: true,
          provider: 'rule-engine',
          impactLevel: policyLevels[i],
          affectedContractTypes: ['FIXED_TERM_12M', 'FIXED_TERM_24M'],
          affectedClauses: ['Điều 2. Lương, phụ cấp và chế độ phúc lợi'],
          summary: pSummary,
          recommendedClauseChanges: 'Rà soát mức lương tối thiểu và ghi chú phụ cấp chịu thuế TNCN.',
          actionChecklist: ['Đối chiếu văn bản gốc từ Cổng Thông tin Chính phủ'],
          analyzedAt: addDays(now, -(2 + i)).toISOString(),
        }),
        reviewStatus: i % 3 === 0 ? 'ACKNOWLEDGED' : 'NEW',
        createdAt: addDays(now, -(10 + i)),
      },
    });
  }

  // 5. Additional Audit Events + AI Invocation Logs (for paginated /audit list)
  for (let i = 0; i < 14; i++) {
    events.push({
      actor: i % 3 === 0 ? userHr : i % 3 === 1 ? userDeptHead : userDirector,
      action:
        i % 3 === 0
          ? 'CONTRACT_CREATED_AND_SUBMITTED'
          : i % 3 === 1
            ? 'SALARY_REQUEST_DEPT_HEAD_SIGNED'
            : 'CONTRACT_SIGNED_BY_DIRECTOR',
      entityType: i % 3 === 1 ? 'SalaryAdjustmentRequest' : 'Contract',
      entityId: bulkExpiringContracts[i % bulkExpiringContracts.length]?.id ?? contractHuy.id,
      details: { batchSeedEvent: i + 1, status: 'verified' },
    });
  }

  await prisma.aiInvocationLog.createMany({
    data: Array.from({ length: 12 }, (_, i) => ({
      feature: ['contract-ai-review', 'salary-advisory', 'dashboard-analyst', 'contract-copilot', 'employee-ocr-id'][i % 5],
      provider: 'gemini',
      modelName: 'gemini-3.5-flash-lite',
      status: 'OK',
      latencyMs: 650 + i * 75,
      promptTokens: 320 + i * 25,
      candidateTokens: 180 + i * 20,
      actorRole: (['HR', 'DEPT_HEAD', 'DIRECTOR', 'EMPLOYEE'] as const)[i % 4],
      createdAt: addDays(now, -i),
    })),
  });

  let prevHash = 'GENESIS';
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const createdAt = addDays(now, -(events.length - i));
    const detailsJson = JSON.stringify(ev.details);
    const entryHash = computeAuditEntryHash({
      prevHash,
      actorId: ev.actor.id,
      actorRole: ev.actor.role,
      action: ev.action,
      entityType: ev.entityType,
      entityId: ev.entityId,
      detailsJson,
      createdAtIso: createdAt.toISOString(),
    });
    await prisma.auditLog.create({
      data: {
        actorId: ev.actor.id,
        actorName: ev.actor.fullName,
        actorRole: ev.actor.role,
        action: ev.action,
        entityType: ev.entityType,
        entityId: ev.entityId,
        detailsJson,
        prevHash,
        entryHash,
        createdAt,
      },
    });
    prevHash = entryHash;
  }

  const [empCount, contractCount, slrCount, sigCount] = await Promise.all([
    prisma.employeeProfile.count(),
    prisma.contract.count(),
    prisma.salaryAdjustmentRequest.count(),
    prisma.signatureRecord.count(),
  ]);
  console.log(
    `Seed completed successfully (Employees: ${empCount}, Contracts: ${contractCount}, SalaryRequests: ${slrCount}, Signatures: ${sigCount}).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
