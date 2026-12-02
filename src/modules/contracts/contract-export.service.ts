import fs from 'node:fs';
import PDFDocument from 'pdfkit';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { prisma } from '@/core/db/prisma';
import { canAccessEmployeeRecord, type SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import {
  formatCurrencyVnd,
  getContractTypeLabel,
  parseClausesJson,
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

export async function exportContractDocument(
  actor: SessionActor,
  contractId: string,
  format: 'pdf' | 'docx',
): Promise<{ buffer: Buffer; contentType: string; filename: string }> {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      employee: { include: { department: true } },
      signatures: { orderBy: { signedAt: 'asc' } },
    },
  });

  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) throw new Error('FORBIDDEN');

  const clauses = parseClausesJson(contract.clausesJson);
  const fileBase = `${contract.contractCode}-v${contract.version}`;

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: `CONTRACT_EXPORTED_${format.toUpperCase()}`,
    entityType: 'Contract',
    entityId: contract.id,
    details: { format, contractCode: contract.contractCode, version: contract.version },
  });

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

  const fonts = findUnicodeFontPair();
  const buffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    if (fonts.regular && fonts.bold) {
      doc.registerFont('Body', fonts.regular);
      doc.registerFont('Bold', fonts.bold);
      doc.font('Bold');
    }

    doc.fontSize(11).text('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { align: 'center' });
    doc.fontSize(10).text('Độc lập - Tự do - Hạnh phúc', { align: 'center' });
    doc.moveDown(0.8);

    if (fonts.bold) doc.font('Bold');
    doc.fontSize(16).fillColor('#1E3A8A').text(contract.title.toUpperCase(), { align: 'center' });
    doc.moveDown(0.5);

    if (fonts.regular) doc.font('Body');
    doc.fontSize(10).fillColor('#0F172A');
    doc.text(`Mã hợp đồng: ${contract.contractCode} (Phiên bản v${contract.version})`);
    doc.text(`Loại hợp đồng: ${getContractTypeLabel(contract.contractType)}`);
    doc.text(`Người lao động: ${contract.employee.fullName} (${contract.employee.employeeCode})`);
    doc.text(`Phòng ban: ${contract.departmentName} | Chức danh: ${contract.position}`);
    doc.text(
      `Thu nhập: Lương cơ bản ${formatCurrencyVnd(contract.baseSalary)} | Phụ cấp ${formatCurrencyVnd(contract.allowance)}`,
    );
    doc.text(
      `Thời hạn: ${contract.startDate.toISOString().slice(0, 10)} → ${
        contract.endDate ? contract.endDate.toISOString().slice(0, 10) : 'Không xác định thời hạn'
      }`,
    );
    doc.moveDown(0.8);

    for (const clause of clauses) {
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
    doc.fontSize(9).fillColor('#475569').text(`SHA-256: ${contract.sha256Hash ?? 'Bản nháp chưa khóa ký'}`);

    if (contract.signatures.length === 0) {
      doc.text('Chưa có chữ ký điện tử.');
    } else {
      for (const sig of contract.signatures) {
        doc.text(
          `• ${sig.signerName} (${sig.signerRole}) — Ký lúc ${sig.signedAt.toISOString()} — Mã: ${sig.verificationCode}`,
        );
      }
    }

    doc.end();
  });

  return {
    buffer,
    contentType: 'application/pdf',
    filename: `${fileBase}.pdf`,
  };
}
