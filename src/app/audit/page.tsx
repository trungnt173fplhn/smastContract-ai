import { redirect } from 'next/navigation';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { getAiFinOpsSummary, listAuditLogsWithIntegrity } from '@/modules/audit/audit.service';
import { AuditView } from '@/modules/audit/components/AuditView';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  const shell = await requireShellContext();
  if (shell.actor.role !== 'HR' && shell.actor.role !== 'DIRECTOR') {
    redirect('/');
  }

  const [{ logs, integrity }, finOps] = await Promise.all([
    listAuditLogsWithIntegrity(),
    getAiFinOpsSummary(),
  ]);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <AuditView
        logs={logs.map((l) => ({
          id: l.id,
          action: l.action,
          actorName: l.actorName,
          actorRole: l.actorRole,
          entityType: l.entityType,
          entityId: l.entityId,
          detailsJson: l.detailsJson,
          entryHash: l.entryHash,
          createdAt: l.createdAt.toISOString(),
        }))}
        integrity={integrity}
        finOps={{
          totalCalls: finOps.totalCalls,
          last24hCount: finOps.last24hCount,
          dailyQuotaThreshold: finOps.dailyQuotaThreshold,
          quotaWarning: finOps.quotaWarning,
          geminiSuccessCount: finOps.geminiSuccessCount,
          fallbackCount: finOps.fallbackCount,
          avgLatencyMs: finOps.avgLatencyMs,
          totalPromptTokens: finOps.totalPromptTokens,
          totalCandidateTokens: finOps.totalCandidateTokens,
          byRole: finOps.byRole,
        }}
      />
    </AppShell>
  );
}
