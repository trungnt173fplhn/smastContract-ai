import { describe, expect, it } from 'vitest';
import { Document, Packer, Paragraph } from 'docx';
import { extractPlainTextFromUploadedDocument } from '@/modules/contracts/contract-document-parser';
import {
  askContractCopilot,
  extractContractDraftFromText,
  generateDirectorExecutiveBrief,
  suggestContractRedlinesWithAi,
} from '@/modules/contracts/contract-ai-copilot';

describe('AI Suite 2.0 — Redline, Copilot, Executive Brief & Document Parser', () => {
  it('extracts Vietnamese text cleanly from a real .docx buffer', async () => {
    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: 'HỢP ĐỒNG THỬ VIỆC 60 NGÀY' }),
            new Paragraph({ text: 'Chức danh: Kỹ sư Phần mềm AI' }),
            new Paragraph({ text: 'Mức lương thử việc: 19.000.000 VNĐ/tháng' }),
          ],
        },
      ],
    });
    const buf = await Packer.toBuffer(doc);
    const extracted = extractPlainTextFromUploadedDocument('thu-viec.docx', buf);

    expect(extracted).toContain('HỢP ĐỒNG THỬ VIỆC 60 NGÀY');
    expect(extracted).toContain('Kỹ sư Phần mềm AI');
    expect(extracted).toContain('19.000.000');
  });

  it('extracts structured contract draft & detects SALARY_INCREASE or PROBATION from raw text', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const result = await extractContractDraftFromText(
        `PHỤ LỤC TĂNG LƯƠNG NĂM 2026
Chức danh: Senior Backend Engineer
Địa điểm làm việc: Quận 1, TP. HCM
Mức lương cơ bản mới: 42.000.000 VNĐ/tháng
Phụ cấp: 3.500.000 VNĐ/tháng

Điều 1. Điều chỉnh lương
Áp dụng mức lương 42.000.000 VNĐ từ tháng 01/2026.`,
      );

      expect(result.advisoryOnly).toBe(true);
      expect(result.extracted.contractType).toBe('SALARY_INCREASE');
      expect(result.extracted.baseSalary).toBe(42_000_000);
      expect(result.extracted.allowance).toBe(3_500_000);
      expect(result.extracted.clauses.length).toBeGreaterThanOrEqual(1);
      expect(result.riskNotes.length).toBeGreaterThanOrEqual(1);
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    }
  });

  it('generates targeted Smart Redline diffs with legal citations', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const redline = await suggestContractRedlinesWithAi({
        title: 'HĐLĐ Kỹ sư',
        contractType: 'FIXED_TERM_12M',
        position: 'Software Engineer',
        baseSalary: 25_000_000,
        allowance: 2_000_000,
        startDate: new Date('2026-12-01'),
        endDate: new Date('2027-12-01'),
        clausesJson: JSON.stringify([
          { id: 'c1', title: 'Điều 1. Công việc', content: 'Thực hiện phát triển phần mềm.' },
          { id: 'c2', title: 'Điều 2. Lương', content: 'Lương cơ bản 25.000.000 VND.' },
        ]),
      });

      expect(redline.advisoryOnly).toBe(true);
      expect(redline.suggestions.some((s) => s.action === 'ADD' && s.clauseTitle.includes('NDA'))).toBe(
        true,
      );
      expect(
        redline.suggestions.some((s) => s.action === 'MODIFY' && s.afterContent.includes('BHXH')),
      ).toBe(true);
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    }
  });

  it('answers Copilot notice-period questions accurately and builds Director Executive Brief', async () => {
    const origKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const copilot = await askContractCopilot({
        contractCode: 'HDLD-2026-999',
        version: 1,
        title: 'Hợp đồng Thử việc',
        contractType: 'PROBATION',
        status: 'ACTIVE',
        position: 'QA Engineer',
        departmentName: 'Tech',
        workLocation: 'HCM',
        baseSalary: 18_000_000,
        allowance: 1_000_000,
        workingHours: '08:30 - 17:30',
        startDate: new Date('2026-12-01'),
        endDate: new Date('2027-01-30'),
        clauses: [{ id: 'c1', title: 'Điều 1', content: 'Thử việc 60 ngày.' }],
        parentDiffs: [],
        actorRole: 'EMPLOYEE',
        question: 'Nghỉ việc trong thời gian thử việc có cần báo trước không?',
        policyNotices: [],
      });

      expect(copilot.advisoryOnly).toBe(true);
      expect(copilot.answer).toContain('không cần báo trước');
      expect(copilot.citations).toContain('Điều 27 Bộ luật Lao động 2019');

      const brief = await generateDirectorExecutiveBrief({
        contractCode: 'HDLD-2026-999',
        version: 2,
        title: 'Phụ lục Tăng lương',
        contractType: 'SALARY_INCREASE',
        status: 'PENDING_DIRECTOR',
        employeeName: 'Phạm Thu Hà',
        position: 'Senior Designer',
        departmentName: 'Tech',
        baseSalary: 33_000_000,
        allowance: 2_500_000,
        parentBaseSalary: 28_000_000,
        parentDiffs: [
          {
            field: 'baseSalary',
            label: 'Lương cơ bản',
            oldValue: '28.000.000 ₫',
            newValue: '33.000.000 ₫',
            impact: 'positive',
          },
        ],
        renewalReview: null,
        aiReview: null,
        policyNotices: [],
      });

      expect(brief.advisoryOnly).toBe(true);
      expect(brief.decisionSignal).toBe('RECOMMEND_APPROVE');
      expect(brief.keyMetrics[0].value).toContain('+17.9%');
    } finally {
      if (origKey !== undefined) process.env.GEMINI_API_KEY = origKey;
    }
  });
});
