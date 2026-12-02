import { callGeminiMultimodalJson } from '@/core/ai/gemini-client';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface OcrCitizenIdResult {
  advisoryOnly: true;
  provider: 'gemini-vision' | 'rule-engine';
  extracted: {
    fullName: string | null;
    nationalId: string | null;
    dateOfBirth: string | null;
    address: string | null;
  };
  warnings: string[];
}

export async function extractCitizenIdFromImage(
  actor: SessionActor,
  input: { mimeType: string; buffer?: Buffer; sampleText?: string },
): Promise<OcrCitizenIdResult> {
  if (input.buffer && !ALLOWED_IMAGE_MIME.has(input.mimeType)) {
    throw new Error('UNSUPPORTED_IMAGE_TYPE');
  }

  let result: OcrCitizenIdResult = {
    advisoryOnly: true,
    provider: 'rule-engine',
    extracted: {
      fullName: null,
      nationalId: null,
      dateOfBirth: null,
      address: null,
    },
    warnings: [
      'Không phát hiện dữ liệu tự động hoặc thiếu GEMINI_API_KEY — vui lòng kiểm tra và điền tay trực tiếp.',
    ],
  };

  if (input.sampleText) {
    const clean = input.sampleText;
    const idMatch = clean.match(/\b(\d{12}|\d{9})\b/);
    const nameMatch = clean.match(/(?:Họ và tên|Full name|Tên)[:\s]+([^\n;]{3,60})/i);
    const dobMatch = clean.match(/(?:Ngày sinh|DOB)[:\s]+(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})/i);
    const addrMatch = clean.match(/(?:Nơi thường trú|Địa chỉ)[:\s]+([^\n]{5,140})/i);
    let dobIso: string | null = dobMatch?.[1] ?? null;
    if (dobIso && dobIso.includes('/')) {
      const [dd, mm, yyyy] = dobIso.split('/');
      if (yyyy && mm && dd) dobIso = `${yyyy}-${mm}-${dd}`;
    }
    result = {
      advisoryOnly: true,
      provider: 'rule-engine',
      extracted: {
        fullName: nameMatch?.[1]?.trim() ?? null,
        nationalId: idMatch?.[1] ?? null,
        dateOfBirth: dobIso,
        address: addrMatch?.[1]?.trim() ?? null,
      },
      warnings: ['Đã trích xuất từ dữ liệu OCR — vui lòng đối chiếu lại trước khi gửi HR.'],
    };
  } else if (input.buffer) {
    const prompt = [
      'Hãy đọc ảnh Căn cước công dân (CCCD) Việt Nam dưới đây và trích xuất chính xác dạng JSON thuần:',
      '{"fullName": string | null, "nationalId": string | null, "dateOfBirth": "YYYY-MM-DD" | null, "address": string | null, "warnings": [string]}',
      'Không bịa thông tin nếu ảnh mờ. Chỉ trả về đúng các trường có trên thẻ.',
    ].join('\n');

    const parsed = await callGeminiMultimodalJson<{
      fullName?: string | null;
      nationalId?: string | null;
      dateOfBirth?: string | null;
      address?: string | null;
      warnings?: string[];
    }>(
      [
        { text: prompt },
        { inlineData: { mimeType: input.mimeType, data: input.buffer.toString('base64') } },
      ],
      20000,
      { feature: 'employee_cccd_ocr', actorRole: actor.role },
    );

    if (parsed && (parsed.nationalId || parsed.fullName)) {
      result = {
        advisoryOnly: true,
        provider: 'gemini-vision',
        extracted: {
          fullName: parsed.fullName ?? null,
          nationalId: parsed.nationalId ? parsed.nationalId.replace(/\D/g, '').slice(0, 12) : null,
          dateOfBirth: parsed.dateOfBirth ?? null,
          address: parsed.address ?? null,
        },
        warnings:
          Array.isArray(parsed.warnings) && parsed.warnings.length > 0
            ? parsed.warnings
            : ['Vui lòng kiểm tra lại số CCCD và ngày sinh trước khi gửi HR.'],
      };
    }
  }

  // Strictly record non-PII metadata only in AuditLog
  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'EMPLOYEE_ID_OCR_SCANNED',
    entityType: 'EmployeeProfile',
    entityId: actor.id,
    details: {
      provider: result.provider,
      extractedNationalId: Boolean(result.extracted.nationalId),
      extractedFullName: Boolean(result.extracted.fullName),
    },
  });

  return result;
}
