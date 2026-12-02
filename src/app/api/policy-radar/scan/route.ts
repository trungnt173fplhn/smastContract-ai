import { NextResponse } from 'next/server';
import { getCurrentActor } from '@/core/security/auth';
import { canManagePolicyRadar } from '@/core/security/rbac';
import { runPolicyRadarScan } from '@/modules/policy-radar/policy-radar.service';

export async function POST(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const headerSecret = req.headers.get('x-cron-secret')?.trim();
  const isCronAuthorized = Boolean(cronSecret && headerSecret && cronSecret === headerSecret);

  const actor = await getCurrentActor();
  if (!actor && !isCronAuthorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (actor && !canManagePolicyRadar(actor.role)) {
    return NextResponse.json(
      { error: 'Chỉ HR hoặc Giám đốc mới được chạy quét Policy Radar' },
      { status: 403 },
    );
  }

  const summary = await runPolicyRadarScan({ actor: actor ?? undefined });
  return NextResponse.json({ ok: true, summary });
}
