import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { getAiFinOpsSummary, listAuditLogsWithIntegrity } from '@/modules/audit/audit.service';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (actor.role !== 'HR' && actor.role !== 'DIRECTOR') {
    return NextResponse.json(
      { error: 'Chỉ HR hoặc Giám đốc mới được xem nhật ký kiểm toán hệ thống' },
      { status: 403 },
    );
  }

  const [audit, finOps] = await Promise.all([listAuditLogsWithIntegrity(), getAiFinOpsSummary()]);
  return NextResponse.json({ ...audit, finOps });
}
