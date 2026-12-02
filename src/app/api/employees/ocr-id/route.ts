import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import { extractCitizenIdFromImage } from '@/modules/employees/employee-ocr.service';

const MAX_ID_IMAGE_BYTES = 4 * 1024 * 1024;
const OcrJsonSchema = z.object({
  sampleText: z.string().min(10).max(2000),
});

export async function POST(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file');
      if (!(file instanceof File)) {
        return NextResponse.json({ error: 'Vui lòng chọn ảnh CCCD (JPG/PNG/WebP)' }, { status: 400 });
      }
      if (file.size > MAX_ID_IMAGE_BYTES) {
        return NextResponse.json({ error: 'Ảnh CCCD vượt quá 4MB' }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await extractCitizenIdFromImage(actor, {
        mimeType: file.type || 'image/jpeg',
        buffer,
      });
      return NextResponse.json(result);
    }

    const body = OcrJsonSchema.parse(await req.json());
    const result = await extractCitizenIdFromImage(actor, {
      mimeType: 'text/plain',
      sampleText: body.sampleText,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Dữ liệu ảnh OCR không hợp lệ' }, { status: 400 });
    }
    if (error instanceof Error && error.message === 'UNSUPPORTED_IMAGE_TYPE') {
      return NextResponse.json(
        { error: 'Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP' },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: 'Lỗi xử lý OCR ảnh CCCD' }, { status: 500 });
  }
}
