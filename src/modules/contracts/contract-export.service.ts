import fs from 'node:fs';
import type { ContractType } from '@prisma/client';
import PDFDocument from 'pdfkit';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { prisma } from '@/core/db/prisma';
import { buildContractSnapshot } from '@/core/security/crypto';
import {
  canAccessEmployeeRecord,
  canCreateOrEditContract,
  type SessionActor,
} from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import {
  formatCurrencyVnd,
  getContractTypeLabel,
  parseClausesJson,
  type ContractClause,
} from './contract.domain';

function findUnicodeFontPair(): { regular: string | null; bold: string | null } {
  const candidates = [
    {
      regular: 'C:\\Windows\\Fonts\\arial.ttf',
      bold: 'C:\\Windows\\Fonts\\arialbd.ttf',
    },
    {
      regular: 'C:\\Windows\\Fonts\\segoeui.ttf',
      bold: 'C:\\Windows\\Fonts\\segoeuib.ttf',
    },
    {
      regular: '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
      bold: '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    },
  ];
  for (const c of candidates) {
    if (fs.existsSync(c.regular)) {
      return {
        regular: c.regular,
        bold: fs.existsSync(c.bold) ? c.bold : c.regular,
      };
    }
  }
  return { regular: null, bold: null };
}

export interface PdfContractRenderInput {
  contractCode: string;
  version: number;
  title: string;
  contractType: ContractType;
  employeeName: string;
  employeeCode: string;
  departmentName: string;
  position: string;
  workLocation: string;
  workingHours: string;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clauses: ContractClause[];
  sha256Hash: string | null;
  previewSha256?: string | null;
  isPreviewBeforeLock?: boolean;
  salaryApprovalRef?: string | null;
  signatures: Array<{
    signerName: string;
    signerRole: string;
    signedAt: Date;
    verificationCode: string;
  }>;
}

export async function renderContractPdfBuffer(data: PdfContractRenderInput): Promise<Buffer> {
  const fonts = findUnicodeFontPair();
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 42, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (fonts.regular && fonts.bold) {
      doc.registerFont('Body', fonts.regular);
      doc.registerFont('Bold', fonts.bold);
      doc.font('Bold');
    }

    if (data.isPreviewBeforeLock) {
      const topY = doc.y;
      const leftX = doc.x;
      doc.save();
      doc.fillOpacity(0.16);
      doc.rotate(-28, { origin: [300, 420] });
      doc
        .fontSize(26)
        .fillColor('#94A3B8')
        .text('BẢN XEM TRƯỚC — CHƯA MÃ HÓA SHA-256', 36, 400, {
          align: 'center',
          width: 520,
          lineBreak: false,
        });
      doc.restore();
      // PDFKit doc.restore() does not reset cursor coordinates; restore top margin cleanly.
      doc.x = leftX;
      doc.y = topY;
      doc.fillOpacity(1);

      if (fonts.bold) doc.font('Bold');
      doc
        .fontSize(8.5)
        .fillColor('#B45309')
        .text(
          'HỒ SƠ KIỂM DUYỆT TRƯỚC KHI MÃ HÓA SHA-256 — CHƯA CÓ GIÁ TRỊ KÝ KẾT CHÍNH THỨC',
          { align: 'center' },
        );
      doc.moveDown(0.35);
    }

    doc.fontSize(11).fillColor('#0F172A').text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { align: 'center' });
    doc.fontSize(10).text('Độc lập - Tự do - Hạnh phúc', { align: 'center' });
    doc.moveDown(0.5);

    if (fonts.bold) doc.font('Bold');
    doc.fontSize(15).fillColor('#1E3A8A').text(data.title.toUpperCase(), { align: 'center' });
    doc.moveDown(0.4);

    if (fonts.regular) doc.font('Body');
    doc.fontSize(10).fillColor('#0F172A');
    doc.text(`Mã hợp đồng: ${data.contractCode} (Phiên bản v${data.version})`);
    doc.text(`Loại hợp đồng: ${getContractTypeLabel(data.contractType)}`);
    doc.text(`Người lao động: ${data.employeeName} (${data.employeeCode})`);
    doc.text(`Phòng ban: ${data.departmentName} | Chức danh: ${data.position}`);
    doc.text(`Địa điểm & Giờ làm việc: ${data.workLocation} · ${data.workingHours}`);
    doc.text(
      `Thu nhập: Lương cơ bản ${formatCurrencyVnd(data.baseSalary)} | Phụ cấp ${formatCurrencyVnd(data.allowance)}`,
    );
    doc.text(
      `Thời hạn: ${data.startDate.toISOString().slice(0, 10)} → ${
        data.endDate ? data.endDate.toISOString().slice(0, 10) : 'Không xác định thời hạn'
      }`,
    );
    if (data.salaryApprovalRef) {
      if (fonts.bold) doc.font('Bold');
      doc.fillColor('#047857').text(`Căn cứ phê duyệt lương: ${data.salaryApprovalRef}`);
      if (fonts.regular) doc.font('Body');
      doc.fillColor('#0F172A');
    }
    doc.moveDown(0.8);

    for (const clause of data.clauses) {
      if (fonts.bold) doc.font('Bold');
      doc.fontSize(11).fillColor('#1E3A8A').text(clause.title);
      if (fonts.regular) doc.font('Body');
      doc.fontSize(10).fillColor('#1E293B').text(clause.content, { align: 'justify' });
      doc.moveDown(0.5);
    }

    doc.moveDown(0.6);
    if (fonts.bold) doc.font('Bold');
    doc.fontSize(10).fillColor('#0F172A').text('CHỨNG THỰC KÝ SỐ & TOÀN VẸN SHA-256');
    if (fonts.regular) doc.font('Body');
    doc
      .fontSize(9)
      .fillColor('#475569')
      .text(
        data.sha256Hash
          ? `SHA-256 (Đã khóa): ${data.sha256Hash}`
          : data.previewSha256
            ? `SHA-256 dự kiến khi khóa: ${data.previewSha256}`
            : 'SHA-256: Bản nháp chưa khóa ký',
      );

    if (data.signatures.length === 0) {
      doc.text(
        data.isPreviewBeforeLock
          ? 'Chưa khóa ký — Chờ người lập xác nhận bản PDF này để băm SHA-256 & trình Giám đốc.'
          : 'Chưa có chữ ký điện tử.',
      );
    } else {
      for (const sig of data.signatures) {
        doc.text(
          `• ${sig.signerName} (${sig.signerRole}) — Ký lúc ${sig.signedAt.toISOString()} — Mã: ${sig.verificationCode}`,
        );
      }
    }

    doc.end();
  });
}

export async function previewDraftContractPdf(
  actor: SessionActor,
  input: {
    employeeId: string;
    title: string;
    contractType: ContractType;
    position: string;
    workLocation: string;
    baseSalary: number;
    allowance: number;
    workingHours: string;
    startDate: string;
    endDate?: string | null;
    clauses: ContractClause[];
    notes?: string | null;
    salaryRequestId?: string | null;
  },
): Promise<{ buffer: Buffer; previewSha256: string; filename: string }> {
  if (!canCreateOrEditContract(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const employee = await prisma.employeeProfile.findUnique({
    where: { id: input.employeeId },
    include: { department: true },
  });
  if (!employee) throw new Error('EMPLOYEE_NOT_FOUND');

  let salaryApprovalRef: string | null = null;
  if (input.salaryRequestId) {
    const req = await prisma.salaryAdjustmentRequest.findUnique({
      where: { id: input.salaryRequestId },
      select: { requestCode: true, proposedBaseSalary: true, proposedAllowance: true },
    });
    if (req) {
      salaryApprovalRef = `${req.requestCode} (Đã duyệt ${formatCurrencyVnd(req.proposedBaseSalary)} + phụ cấp ${formatCurrencyVnd(req.proposedAllowance)})`;
    }
  }

  const startDate = new Date(input.startDate);
  const endDate =
    input.contractType === 'INDEFINITE' || !input.endDate ? null : new Date(input.endDate);

  const previewCode = 'PREVIEW-DRAFT';
  const { sha256Hash } = buildContractSnapshot({
    contractCode: previewCode,
    version: 1,
    parentContractId: null,
    employeeId: employee.id,
    employeeName: employee.fullName,
    employeeCode: employee.employeeCode,
    title: input.title,
    contractType: input.contractType,
    position: input.position,
    departmentName: employee.department.name,
    workLocation: input.workLocation,
    baseSalary: input.baseSalary,
    allowance: input.allowance,
    workingHours: input.workingHours,
    startDate: startDate.toISOString(),
    endDate: endDate ? endDate.toISOString() : null,
    clauses: input.clauses,
    notes: input.notes ?? null,
  });

  const buffer = await renderContractPdfBuffer({
    contractCode: 'BẢN-NHÁP-CHƯA-KHÓA',
    version: 1,
    title: input.title,
    contractType: input.contractType,
    employeeName: employee.fullName,
    employeeCode: employee.employeeCode,
    departmentName: employee.department.name,
    position: input.position,
    workLocation: input.workLocation,
    workingHours: input.workingHours,
    baseSalary: input.baseSalary,
    allowance: input.allowance,
    startDate,
    endDate,
    clauses: input.clauses,
    sha256Hash: null,
    previewSha256: sha256Hash,
    isPreviewBeforeLock: true,
    salaryApprovalRef,
    signatures: [],
  });

  return {
    buffer,
    previewSha256: sha256Hash,
    filename: `preview-${employee.employeeCode}.pdf`,
  };
}

export async function exportContractDocument(
  actor: SessionActor,
  contractId: string,
  format: 'pdf' | 'docx',
  options?: { inlinePreview?: boolean },
): Promise<{ buffer: Buffer; contentType: string; filename: string; previewSha256?: string }> {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      employee: { include: { department: true } },
      signatures: { orderBy: { signedAt: 'asc' } },
      salaryAdjustment: { select: { requestCode: true, proposedBaseSalary: true } },
    },
  });

  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) throw new Error('FORBIDDEN');

  const clauses = parseClausesJson(contract.clausesJson);
  const fileBase = `${contract.contractCode}-v${contract.version}`;

  if (!options?.inlinePreview) {
    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: `CONTRACT_EXPORTED_${format.toUpperCase()}`,
      entityType: 'Contract',
      entityId: contract.id,
      details: { format, contractCode: contract.contractCode, version: contract.version },
    });
  }

  if (format === 'docx') {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM',
              heading: HeadingLevel.HEADING_3,
            }),
            new Paragraph({
              text: 'Độc lập - Tự do - Hạnh phúc',
              spacing: { after: 200 },
            }),
            new Paragraph({
              text: contract.title.toUpperCase(),
              heading: HeadingLevel.HEADING_1,
              spacing: { after: 200 },
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: `Số hợp đồng: ${contract.contractCode} (Phiên bản v${contract.version})`,
                  bold: true,
                }),
              ],
            }),
            new Paragraph({ text: `Loại hợp đồng: ${getContractTypeLabel(contract.contractType)}` }),
            new Paragraph({
              text: `Người lao động: ${contract.employee.fullName} (${contract.employee.employeeCode})`,
            }),
            new Paragraph({
              text: `Phòng ban: ${contract.departmentName} — Chức danh: ${contract.position}`,
            }),
            new Paragraph({
              text: `Lương cơ bản: ${formatCurrencyVnd(contract.baseSalary)} — Phụ cấp: ${formatCurrencyVnd(contract.allowance)}`,
            }),
            new Paragraph({
              text: `Thời hạn: Từ ${contract.startDate.toISOString().slice(0, 10)} đến ${
                contract.endDate ? contract.endDate.toISOString().slice(0, 10) : 'Không xác định thời hạn'
              }`,
              spacing: { after: 200 },
            }),
            ...clauses.flatMap((c) => [
              new Paragraph({
                text: c.title,
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 160, after: 60 },
              }),
              new Paragraph({ text: c.content }),
            ]),
            new Paragraph({
              text: `SHA-256 Integrity Hash: ${contract.sha256Hash ?? 'Chưa khóa ký'}`,
              spacing: { before: 240 },
            }),
            ...contract.signatures.map(
              (s) =>
                new Paragraph({
                  text: `Đã ký số: ${s.signerName} (${s.signerRole}) lúc ${s.signedAt.toISOString()} — Mã xác thực: ${s.verificationCode}`,
                }),
            ),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    return {
      buffer,
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      filename: `${fileBase}.docx`,
    };
  }

  const computedPreview = !contract.sha256Hash
    ? buildContractSnapshot({
        contractCode: contract.contractCode,
        version: contract.version,
        parentContractId: contract.parentContractId,
        employeeId: contract.employee.id,
        employeeName: contract.employee.fullName,
        employeeCode: contract.employee.employeeCode,
        title: contract.title,
        contractType: contract.contractType,
        position: contract.position,
        departmentName: contract.departmentName,
        workLocation: contract.workLocation,
        baseSalary: contract.baseSalary,
        allowance: contract.allowance,
        workingHours: contract.workingHours,
        startDate: contract.startDate.toISOString(),
        endDate: contract.endDate ? contract.endDate.toISOString() : null,
        clauses,
        notes: contract.notes ?? null,
      }).sha256Hash
    : null;

  const buffer = await renderContractPdfBuffer({
    contractCode: contract.contractCode,
    version: contract.version,
    title: contract.title,
    contractType: contract.contractType,
    employeeName: contract.employee.fullName,
    employeeCode: contract.employee.employeeCode,
    departmentName: contract.departmentName,
    position: contract.position,
    workLocation: contract.workLocation,
    workingHours: contract.workingHours,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    startDate: contract.startDate,
    endDate: contract.endDate,
    clauses,
    sha256Hash: contract.sha256Hash,
    previewSha256: computedPreview,
    isPreviewBeforeLock: !contract.sha256Hash,
    salaryApprovalRef: contract.salaryAdjustment
      ? `${contract.salaryAdjustment.requestCode} (${formatCurrencyVnd(contract.salaryAdjustment.proposedBaseSalary)})`
      : null,
    signatures: contract.signatures,
  });

  return {
    buffer,
    contentType: 'application/pdf',
    filename: `${fileBase}.pdf`,
    previewSha256: contract.sha256Hash ?? computedPreview ?? undefined,
  };
}
