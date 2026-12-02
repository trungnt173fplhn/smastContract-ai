import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { runExpirationScan } from '@/modules/contracts/contract.service';

export async function POST() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR' && actor.role !== 'DIRECTOR') {
    return NextResponse.json(
      { error: 'Chỉ HR hoặc Giám đốc mới có quyền kích hoạt quét hạn hợp đồng' },
      { status: 403 },
    );
  }

  const result = await runExpirationScan();
  return NextResponse.json({ ok: true, ...result });
}
