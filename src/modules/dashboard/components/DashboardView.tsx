'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  ExternalLink,
  FilePlus2,
  FileSignature,
  Radar,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type { SessionActor } from '@/core/security/rbac';
import { ContractStatusBadge, RoleBadge } from '@/shared/components/RoleBadge';
import { DashboardAiAnalystBar } from './DashboardAiAnalystBar';

export interface DashboardContract {
  id: string;
  contractCode: string;
  version: number;
  title: string;
  status: string;
  position: string;
  departmentName: string;
  baseSalary: number;
  endDate: string | null;
  daysUntilExpiry: number | null;
  milestoneBucket: 3 | 30 | 45 | null;
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
  };
  renewalReview: {
    deptHeadDecision: string;
    employeeResponse: string;
    hrStatus: string;
  } | null;
}

export interface DashboardPendingEmployee {
  id: string;
  employeeCode: string;
  fullName: string;
  position: string;
  departmentName: string;
  profileSubmittedAt: string | null;
}

export interface DashboardPolicyAlert {
  id: string;
  title: string;
  impactLevel: string;
  sourceUrl: string;
}

interface DashboardViewProps {
  actor: SessionActor;
  contracts: DashboardContract[];
  pendingEmployees: DashboardPendingEmployee[];
  totalEmployees: number;
  highImpactPolicies: DashboardPolicyAlert[];
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function DashboardView({
  actor,
  contracts,
  pendingEmployees,
  totalEmployees,
  highImpactPolicies,
}: DashboardViewProps) {
  const router = useRouter();
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);

  const urgent3d = contracts.filter((c) => c.milestoneBucket === 3);
  const milestone30d = contracts.filter((c) => c.milestoneBucket === 30);
  const milestone45d = contracts.filter((c) => c.milestoneBucket === 45);
  const pendingDirector = contracts.filter((c) => c.status === 'PENDING_DIRECTOR');
  const activeContracts = contracts.filter(
    (c) => c.status === 'ACTIVE' || c.status === 'EXPIRING_SOON',
  );
  const expiringList = contracts
    .filter((c) => c.milestoneBucket !== null)
    .sort((a, b) => (a.daysUntilExpiry ?? 999) - (b.daysUntilExpiry ?? 999));
  const DASHBOARD_LIST_LIMIT = 4;
  const visibleExpiring = expiringList.slice(0, DASHBOARD_LIST_LIMIT);
  const visiblePendingDirector = pendingDirector.slice(0, DASHBOARD_LIST_LIMIT);
  const visiblePendingEmployees = pendingEmployees.slice(0, DASHBOARD_LIST_LIMIT);

  async function handleRunScan() {
    setScanning(true);
    setScanResult(null);
    try {
      const res = await fetch('/api/jobs/check-expirations', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setScanResult(
          `Đã quét ${data.scanned} hợp đồng: ${data.expiringContracts} hợp đồng trong mốc 3/30/45 ngày, tạo mới ${data.notificationsCreated} thông báo.`,
        );
        router.refresh();
      }
    } finally {
      setScanning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Trung tâm Điều hành Nhân sự & Hợp đồng
            </h1>
            <RoleBadge role={actor.role} />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Xin chào <span className="font-semibold text-[var(--text-primary)]">{actor.fullName}</span>{' '}
            — theo dõi vòng đời nhân sự, mốc gia hạn 3/30/45 ngày, Policy Radar và ký số SHA-256.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(actor.role === 'HR' || actor.role === 'DIRECTOR') && (
            <button
              type="button"
              onClick={handleRunScan}
              disabled={scanning}
              className="inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold transition hover:bg-[var(--bg-muted)] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
              Quét mốc 3/30/45 ngày
            </button>
          )}
          {actor.role === 'HR' && (
            <Link
              href="/contracts/new"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
            >
              <FilePlus2 className="h-4 w-4" />
              Tạo hợp đồng mới
            </Link>
          )}
          {actor.role === 'EMPLOYEE' && (
            <Link
              href="/employees?tab=onboarding"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-500"
            >
              <UserPlus className="h-4 w-4" />
              Khai báo hồ sơ mới
            </Link>
          )}
        </div>
      </div>

      {scanResult && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {scanResult}
        </div>
      )}

      {/* HR Policy Radar High Impact Banner */}
      {(actor.role === 'HR' || actor.role === 'DIRECTOR') && highImpactPolicies.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-amber-500/40 dark:bg-amber-950/50">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-600 text-white">
              <Radar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-950 dark:text-amber-100">
                HR Policy Radar: {highImpactPolicies.length} chính sách lao động/BHXH mức HIGH cần đối chiếu
              </p>
              <p className="mt-0.5 text-xs font-medium text-amber-900 dark:text-amber-200/90">
                {highImpactPolicies[0].title}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <a
              href={highImpactPolicies[0].sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-900 dark:text-amber-200 dark:hover:bg-slate-800"
            >
              Nguồn gốc <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <Link
              href="/policy-radar"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-500"
            >
              Mở Policy Radar <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      )}

      {actor.role === 'HR' && pendingEmployees.length > 0 && (
        <div
          data-testid="hr-new-employee-alert"
          className="flex flex-col gap-3 rounded-2xl border border-blue-300 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-blue-500/40 dark:bg-blue-950/50"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-700 text-white">
              <BellRing className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-blue-950 dark:text-blue-100">
                Có {pendingEmployees.length} nhân sự mới đã khai báo xong hồ sơ — Cần HR tạo hợp đồng!
              </p>
              <p className="mt-0.5 text-xs font-medium text-blue-900 dark:text-blue-200/90">
                {pendingEmployees
                  .slice(0, 3)
                  .map((e) => `${e.fullName} (${e.position})`)
                  .join(', ')}
                {pendingEmployees.length > 3
                  ? ` và ${pendingEmployees.length - 3} nhân sự khác`
                  : ''}
              </p>
            </div>
          </div>
          <Link
            href={`/contracts/new?employeeId=${pendingEmployees[0].id}`}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-600"
          >
            Tạo hợp đồng ngay
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      {urgent3d.length > 0 && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rose-300 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-rose-500/40 dark:bg-rose-950/50">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-rose-950 dark:text-rose-100">
                Cảnh báo khẩn cấp (Mốc ≤ 3 ngày): {urgent3d.length} hợp đồng sắp hết hạn!
              </p>
              <p className="mt-0.5 text-xs font-medium text-rose-900 dark:text-rose-200/90">
                {urgent3d
                  .slice(0, 3)
                  .map((c) => `${c.contractCode} - ${c.employee.fullName}`)
                  .join(', ')}
                {urgent3d.length > 3 ? ` và ${urgent3d.length - 3} hợp đồng khác` : ''}
              </p>
            </div>
          </div>
          <Link
            href={`/contracts/${urgent3d[0].id}`}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-500"
          >
            Xử lý tái ký ngay
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}

      <DashboardAiAnalystBar role={actor.role} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Nhân sự mới chờ tạo HĐ
            </span>
            <UserPlus className="h-4 w-4 text-blue-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{pendingEmployees.length}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Tổng nhân sự hiển thị: {totalEmployees}
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Mốc nhắc 3 / 30 / 45 ngày
            </span>
            <Clock className="h-4 w-4 text-rose-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{expiringList.length}</p>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 font-semibold text-rose-600 dark:text-rose-400">
              3d: {urgent3d.length}
            </span>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold text-amber-700 dark:text-amber-400">
              30d: {milestone30d.length}
            </span>
            <span className="rounded bg-blue-500/15 px-1.5 py-0.5 font-semibold text-blue-700 dark:text-blue-400">
              45d: {milestone45d.length}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Chờ Giám đốc Ký số
            </span>
            <FileSignature className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{pendingDirector.length}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Đã khóa SHA-256 & chờ duyệt cuối
          </p>
        </div>

        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Hợp đồng đang hiệu lực
            </span>
            <ShieldCheck className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 text-2xl font-bold">{activeContracts.length}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Tổng phiên bản HĐ trong phạm vi: {contracts.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
            <div>
              <h2 className="text-base font-bold">Theo dõi Gia hạn (Mốc 3 / 30 / 45 ngày)</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Phối hợp Trưởng bộ phận, Nhân viên và HR chỉnh sửa tái ký
              </p>
            </div>
            <Link
              href="/contracts"
              className="shrink-0 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
            >
              Xem tất cả ({expiringList.length}) →
            </Link>
          </div>

          <div className="mt-3 space-y-2.5">
            {visibleExpiring.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                Không có hợp đồng nào trong mốc cảnh báo 45 ngày.
              </p>
            ) : (
              <>
                {visibleExpiring.map((c) => (
                  <Link
                    key={c.id}
                    href={`/contracts/${c.id}`}
                    className="block rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 transition hover:border-blue-500/60"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                          {c.contractCode}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                            c.milestoneBucket === 3
                              ? 'bg-rose-600 text-white'
                              : c.milestoneBucket === 30
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          Còn {c.daysUntilExpiry} ngày (Mốc {c.milestoneBucket}d)
                        </span>
                      </div>
                      <ContractStatusBadge status={c.status} />
                    </div>

                    <p className="mt-1.5 text-sm font-semibold">
                      {c.employee.fullName} ·{' '}
                      <span className="font-normal text-[var(--text-secondary)]">{c.position}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      {c.departmentName} · Lương: {formatVnd(c.baseSalary)}
                    </p>
                  </Link>
                ))}
                {expiringList.length > DASHBOARD_LIST_LIMIT && (
                  <Link
                    href="/contracts"
                    className="flex min-h-[38px] items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] text-xs font-semibold text-blue-600 hover:bg-[var(--bg-muted)] dark:text-blue-400"
                  >
                    Xem thêm {expiringList.length - DASHBOARD_LIST_LIMIT} hợp đồng sắp hết hạn →
                  </Link>
                )}
              </>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5">
          {actor.role === 'DIRECTOR' ? (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <div>
                  <h2 className="text-base font-bold">Hàng chờ Phê duyệt & Ký số Điện tử</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Các hợp đồng HR đã trình ký kèm kết quả rà soát AI
                  </p>
                </div>
                <Link
                  href="/contracts"
                  className="shrink-0 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Xem tất cả ({pendingDirector.length}) →
                </Link>
              </div>
              <div className="mt-3 space-y-2.5">
                {visiblePendingDirector.length === 0 ? (
                  <p className="py-8 text-center text-sm text-[var(--text-secondary)]">
                    Hiện không có hợp đồng nào chờ Giám đốc ký.
                  </p>
                ) : (
                  <>
                    {visiblePendingDirector.map((c) => (
                      <Link
                        key={c.id}
                        href={`/contracts/${c.id}`}
                        className="flex flex-col gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 transition hover:border-emerald-500"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400">
                            {c.contractCode} (v{c.version})
                          </span>
                          <ContractStatusBadge status={c.status} />
                        </div>
                        <p className="text-sm font-semibold">{c.title}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {c.employee.fullName} · {c.departmentName} · {formatVnd(c.baseSalary)}
                        </p>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          Mở xem & Ký số ngay <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </Link>
                    ))}
                    {pendingDirector.length > DASHBOARD_LIST_LIMIT && (
                      <Link
                        href="/contracts"
                        className="flex min-h-[38px] items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] text-xs font-semibold text-blue-600 hover:bg-[var(--bg-muted)] dark:text-blue-400"
                      >
                        Xem thêm {pendingDirector.length - DASHBOARD_LIST_LIMIT} hợp đồng chờ ký số →
                      </Link>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
                <div>
                  <h2 className="text-base font-bold">
                    {actor.role === 'HR'
                      ? 'Nhân sự mới cần tạo Hợp đồng'
                      : 'Trạng thái Hợp đồng & Hồ sơ gần đây'}
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {actor.role === 'HR'
                      ? 'Tự động hiển thị khi nhân viên mới khai báo xong hồ sơ'
                      : 'Theo dõi tiến độ ký duyệt và hiệu lực hợp đồng'}
                  </p>
                </div>
                <Link
                  href="/employees"
                  className="shrink-0 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5" /> Xem tất cả ({actor.role === 'HR' ? pendingEmployees.length : totalEmployees})
                  </span>
                </Link>
              </div>

              <div className="mt-3 space-y-2.5">
                {actor.role === 'HR' && visiblePendingEmployees.length > 0 ? (
                  <>
                    {visiblePendingEmployees.map((emp) => (
                      <div
                        key={emp.id}
                        className="flex flex-col gap-3 rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                              {emp.employeeCode}
                            </span>
                            <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              MỚI KHAI BÁO
                            </span>
                          </div>
                          <p className="mt-1 text-sm font-semibold">{emp.fullName}</p>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {emp.position} · {emp.departmentName}
                          </p>
                        </div>
                        <Link
                          href={`/contracts/new?employeeId=${emp.id}`}
                          className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                        >
                          <FilePlus2 className="h-3.5 w-3.5" />
                          Tạo HĐLĐ
                        </Link>
                      </div>
                    ))}
                    {pendingEmployees.length > DASHBOARD_LIST_LIMIT && (
                      <Link
                        href="/employees"
                        className="flex min-h-[38px] items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] text-xs font-semibold text-blue-600 hover:bg-[var(--bg-muted)] dark:text-blue-400"
                      >
                        Xem thêm {pendingEmployees.length - DASHBOARD_LIST_LIMIT} nhân sự chờ tạo hợp đồng →
                      </Link>
                    )}
                  </>
                ) : (
                  contracts.slice(0, 4).map((c) => (
                    <Link
                      key={c.id}
                      href={`/contracts/${c.id}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 transition hover:border-blue-500/50"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold">{c.contractCode}</span>
                          <span className="text-[11px] text-[var(--text-secondary)]">v{c.version}</span>
                        </div>
                        <p className="mt-0.5 truncate text-sm font-semibold">{c.title}</p>
                        <p className="truncate text-xs text-[var(--text-secondary)]">
                          {c.employee.fullName} · {c.departmentName}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <ContractStatusBadge status={c.status} />
                        {c.status === 'ACTIVE' && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" /> Đã khóa SHA-256
                          </p>
                        )}
                      </div>
                    </Link>
                  ))
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
