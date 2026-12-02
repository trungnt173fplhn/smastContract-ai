import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { sweepPolicyImpactPortfolio } from '@/modules/policy-radar/policy-action.service';

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR' && actor.role !== 'DIRECTOR') {
    return NextResponse.json(
      { error: 'Chỉ HR hoặc Giám đốc mới có quyền quét tác động danh mục hợp đồng' },
      { status: 403 },
    );
  }

  const { id } = await context.params;
  try {
    const result = await sweepPolicyImpactPortfolio(actor, id);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'NOT_FOUND') {
      return NextResponse.json({ error: 'Không tìm thấy bản tin chính sách' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Lỗi quét Blast Radius hợp đồng' }, { status: 500 });
  }
}
