import { redirect } from 'next/navigation';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { canManagePolicyRadar } from '@/core/security/rbac';
import { listPolicySources, listPolicyUpdates } from '@/modules/policy-radar/policy-radar.service';
import type { PolicyAiAnalysisResult } from '@/modules/policy-radar/policy-radar.types';
import { PolicyRadarView } from '@/modules/policy-radar/components/PolicyRadarView';

export const dynamic = 'force-dynamic';

export default async function PolicyRadarPage({
  searchParams,
}: {
  searchParams: Promise<{ highlight?: string }>;
}) {
  const shell = await requireShellContext();
  if (!canManagePolicyRadar(shell.actor.role)) {
    redirect('/');
  }

  const params = await searchParams;
  const [sources, updates] = await Promise.all([listPolicySources(), listPolicyUpdates()]);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <PolicyRadarView
        actor={shell.actor}
        highlightId={params.highlight}
        sources={sources.map((s) => ({
          id: s.id,
          name: s.name,
          authority: s.authority,
          sourceType: s.sourceType,
          url: s.url,
          keywords: s.keywords,
          isActive: s.isActive,
          lastScannedAt: s.lastScannedAt ? s.lastScannedAt.toISOString() : null,
          lastError: s.lastError,
          updatesCount: s._count.updates,
        }))}
        updates={updates.map((u) => {
          let affectedClauses: string[] = [];
          let aiAnalysis: PolicyAiAnalysisResult | null = null;
          try {
            affectedClauses = JSON.parse(u.affectedClausesJson) as string[];
          } catch {
            affectedClauses = [];
          }
          try {
            aiAnalysis = JSON.parse(u.aiAnalysisJson) as PolicyAiAnalysisResult;
          } catch {
            aiAnalysis = null;
          }
          return {
            id: u.id,
            title: u.title,
            sourceUrl: u.sourceUrl,
            publishedAt: u.publishedAt ? u.publishedAt.toISOString() : null,
            rawSummary: u.rawSummary,
            contentHash: u.contentHash,
            impactLevel: u.impactLevel,
            affectedClauses,
            aiAnalysis,
            reviewStatus: u.reviewStatus,
            createdAt: u.createdAt.toISOString(),
            source: u.source,
          };
        })}
      />
    </AppShell>
  );
}
