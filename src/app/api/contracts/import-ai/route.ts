import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { parseUploadedContractDraft } from '@/modules/contracts/contract-copilot.service';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ImportJsonSchema = z.object({
  rawText: z.string().min(20, 'Văn bản hợp đồng cần ít nhất 20 ký tự'),
  fileName: z.string().optional(),
});

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR') {
    return NextResponse.json(
      { error: 'Chỉ Nhân sự (HR) mới có quyền nhập hợp đồng bằng AI' },
      { status: 403 },
    );
  }

  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      const rawText = formData.get('rawText');

      if (file instanceof File) {
        if (file.size > MAX_UPLOAD_BYTES) {
          return NextResponse.json(
            { error: 'Tệp tải lên vượt quá giới hạn 5MB' },
            { status: 400 },
          );
        }
        const arrayBuf = await file.arrayBuffer();
        const result = await parseUploadedContractDraft(actor, {
          fileName: file.name,
          buffer: Buffer.from(arrayBuf),
        });
        return NextResponse.json(result);
      }

      if (typeof rawText === 'string' && rawText.trim().length >= 20) {
        const result = await parseUploadedContractDraft(actor, { rawText });
        return NextResponse.json(result);
      }

      return NextResponse.json(
        { error: 'Vui lòng đính kèm file (.docx, .txt, .pdf) hoặc dán nội dung hợp đồng' },
        { status: 400 },
      );
    }

    const input = ImportJsonSchema.parse(await req.json());
    const result = await parseUploadedContractDraft(actor, {
      fileName: input.fileName,
      rawText: input.rawText,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Dữ liệu không hợp lệ' },
        { status: 400 },
      );
    }
    if (error instanceof Error && error.message === 'EMPTY_DOCUMENT_TEXT') {
      return NextResponse.json(
        {
          error:
            'Không trích xuất được chữ từ tệp (hãy kiểm tra file .docx/.txt hoặc dán văn bản trực tiếp).',
        },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: 'Lỗi phân tích tài liệu bằng AI' }, { status: 500 });
  }
}
