import { redirect } from 'next/navigation';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listTemplates } from '@/modules/templates/template.service';
import { parseClausesJson } from '@/modules/contracts/contract.domain';
import { TemplatesView } from '@/modules/templates/components/TemplatesView';

export const dynamic = 'force-dynamic';

export default async function TemplatesPage({
  searchParams,
}: {
  searchParams: Promise<{ fromPolicyUpdate?: string; title?: string; suggestedClause?: string }>;
}) {
  const shell = await requireShellContext();
  if (shell.actor.role !== 'HR' && shell.actor.role !== 'DIRECTOR') {
    redirect('/');
  }

  const params = await searchParams;
  const templates = await listTemplates();

  const policyBanner =
    params.fromPolicyUpdate && params.title && params.suggestedClause
      ? {
          policyUpdateId: params.fromPolicyUpdate,
          title: params.title,
          suggestedClause: params.suggestedClause,
        }
      : null;

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <TemplatesView
        actor={shell.actor}
        templates={templates.map((t) => ({
          id: t.id,
          code: t.code,
          name: t.name,
          contractType: t.contractType,
          description: t.description,
          defaultWorkLocation: t.defaultWorkLocation,
          defaultWorkingHours: t.defaultWorkingHours,
          defaultBaseSalary: t.defaultBaseSalary,
          defaultAllowance: t.defaultAllowance,
          clauses: parseClausesJson(t.clausesJson),
          version: t.version,
          isActive: t.isActive,
          isDefault: t.isDefault,
          updatedAt: t.updatedAt.toISOString(),
        }))}
        policyBanner={policyBanner}
      />
    </AppShell>
  );
}
