import { NextResponse } from 'next/server';
import { z } from 'zod';
import { SESSION_COOKIE_NAME } from '@/core/security/auth';
import { authenticateWithPassword } from '@/modules/auth/auth.service';

const LoginSchema = z.object({
  email: z.string().email('Email không hợp lệ'),
  password: z.string().min(1, 'Vui lòng nhập mật khẩu'),
});

export async function POST(req: Request) {
  try {
    const body = LoginSchema.parse(await req.json());
    const result = await authenticateWithPassword(body.email, body.password);

    if (!result.ok || !result.cookieValue) {
      return NextResponse.json({ error: result.error ?? 'Sai thông tin đăng nhập' }, { status: 401 });
    }

    const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const isHttps =
      forwardedProto === 'https' || (!forwardedProto && req.url.startsWith('https://'));
    const res = NextResponse.json({ ok: true, user: result.user });
    res.cookies.set(SESSION_COOKIE_NAME, result.cookieValue, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message ?? 'Dữ liệu đăng nhập không hợp lệ' },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: 'Không thể đăng nhập' }, { status: 500 });
  }
}
