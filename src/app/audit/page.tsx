import { redirect } from 'next/navigation';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { RoleBadge } from '@/shared/components/RoleBadge';
import { listAuditLogsWithIntegrity } from '@/modules/audit/audit.service';

export const dynamic = 'force-dynamic';

export default async function AuditPage() {
  const shell = await requireShellContext();
  if (shell.actor.role !== 'HR' && shell.actor.role !== 'DIRECTOR') {
    redirect('/');
  }

  const { logs, integrity } = await listAuditLogsWithIntegrity();

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Nhật ký Kiểm toán & Chuỗi Hash Toàn vẹn (Audit Trail)
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Mọi thay đổi trạng thái hợp đồng, chỉnh sửa gia hạn, ký số, mẫu HĐ, Policy Radar và đăng nhập đều được nối chuỗi SHA-256 bất biến.
            </p>
          </div>
          <div
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              integrity.valid
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
            }`}
          >
            {integrity.valid ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                Chuỗi Hash-Chain Hợp lệ ({integrity.totalEntries} bản ghi)
              </>
            ) : (
              <>
                <ShieldAlert className="h-4 w-4" />
                Cảnh báo: Chuỗi Hash bị sai lệch tại {integrity.brokenAtId}
              </>
            )}
          </div>
        </div>

        <div className="space-y-2.5">
          {logs.map((log) => (
            <div
              key={log.id}
              className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {log.action}
                  </span>
                  <RoleBadge role={log.actorRole} />
                  <span className="text-xs font-semibold">{log.actorName}</span>
                </div>
                <span className="text-xs text-[var(--text-secondary)]">
                  {log.createdAt.toISOString().replace('T', ' ').slice(0, 19)} UTC
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] text-[var(--text-secondary)] break-all">
                Entity: {log.entityType} ({log.entityId}) · Hash: {log.entryHash.slice(0, 24)}...
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)] break-all">
                Chi tiết: {log.detailsJson}
              </p>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
