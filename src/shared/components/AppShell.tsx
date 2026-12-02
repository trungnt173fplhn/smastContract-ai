'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ExternalLink,
  FileCheck2,
  FileSignature,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radar,
  ShieldCheck,
  Sun,
  TrendingUp,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { Role } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import { RoleBadge } from './RoleBadge';

export interface NotificationItem {
  id: string;
  recipientRole: Role;
  type: string;
  milestoneDays: number | null;
  title: string;
  message: string;
  actionUrl: string;
  sourceUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

interface AppShellProps {
  actor: SessionActor;
  notifications: NotificationItem[];
  unreadCount: number;
  children: React.ReactNode;
}

export function AppShell({
  actor,
  notifications: initialNotifications,
  unreadCount: initialUnread,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [unreadCount, setUnreadCount] = useState(initialUnread);
  const [loggingOut, setLoggingOut] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    setNotifications(initialNotifications);
    setUnreadCount(initialUnread);
  }, [initialNotifications, initialUnread]);

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('sc_theme') : null;
    if (saved === 'dark') {
      document.documentElement.classList.add('dark');
      setDarkMode(true);
    }
  }, []);

  function toggleTheme() {
    const next = !darkMode;
    setDarkMode(next);
    if (next) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sc_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sc_theme', 'light');
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.assign('/login');
    }
  }

  async function markAllNotificationsRead() {
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
  }

  async function markOneRead(n: NotificationItem) {
    if (!n.isRead) {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: n.id }),
      });
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setNotifOpen(false);
    router.push(n.actionUrl);
  }

  const navItems = [
    { href: '/', label: 'Tổng quan', icon: LayoutDashboard, show: true },
    { href: '/employees', label: 'Nhân sự & Hồ sơ', icon: Users, show: true },
    { href: '/contracts', label: 'Hợp đồng & Gia hạn', icon: FileSignature, show: true },
    { href: '/salary-requests', label: 'Đề xuất Nâng lương', icon: TrendingUp, show: true },
    { href: '/signatures', label: 'Lịch sử Ký số', icon: FileCheck2, show: true },
    {
      href: '/templates',
      label: 'Mẫu Hợp đồng',
      icon: FileSpreadsheet,
      show: actor.role === 'HR' || actor.role === 'DIRECTOR',
    },
    {
      href: '/policy-radar',
      label: 'HR Policy Radar',
      icon: Radar,
      show: actor.role === 'HR' || actor.role === 'DIRECTOR',
    },
    {
      href: '/contracts/new',
      label: 'Tạo hợp đồng mới',
      icon: UserPlus,
      show: actor.role === 'HR',
    },
    {
      href: '/audit',
      label: 'Audit & Bảo mật',
      icon: ShieldCheck,
      show: actor.role === 'HR' || actor.role === 'DIRECTOR',
    },
  ].filter((item) => item.show);

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] pb-20 lg:pb-0">
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[var(--border-color)] bg-[var(--bg-card)] lg:flex">
        <div className="flex h-16 items-center gap-3 border-b border-[var(--border-color)] px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-900 text-white shadow-sm dark:bg-blue-600">
            <FileSignature className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight">Smart Contract AI</p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">HR & Ký số Pháp lý</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[42px] items-center gap-3 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                  active
                    ? 'bg-blue-900 text-white shadow-sm dark:bg-blue-600'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Active Account Card + Logout */}
        <div className="border-t border-[var(--border-color)] p-3 space-y-2">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
            <RoleBadge role={actor.role} />
            <p className="mt-2 truncate text-sm font-semibold">{actor.fullName}</p>
            <p className="truncate text-xs text-[var(--text-secondary)]">{actor.title}</p>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">{actor.email}</p>
          </div>
          <button
            type="button"
            disabled={!hydrated || loggingOut}
            onClick={handleLogout}
            data-testid="logout-btn"
            className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] text-xs font-semibold text-[var(--text-secondary)] transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut ? 'Đang đăng xuất...' : 'Đăng xuất / Đổi tài khoản'}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--bg-card)]/95 px-4 backdrop-blur md:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!hydrated}
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Mở menu điều hướng"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-color)] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <p className="text-sm font-bold leading-tight">Smart Contract AI</p>
              <p className="text-[11px] text-[var(--text-secondary)]">{actor.fullName}</p>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>Phân quyền đang hoạt động:</span>
              <RoleBadge role={actor.role} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!hydrated || loggingOut}
              onClick={handleLogout}
              aria-label="Đăng xuất"
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs font-semibold transition hover:border-rose-500/40 hover:text-rose-600 lg:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Thoát</span>
            </button>

            <button
              type="button"
              disabled={!hydrated}
              onClick={toggleTheme}
              aria-label="Chuyển giao diện sáng tối"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] transition hover:bg-[var(--bg-muted)]"
            >
              {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Bell */}
            <div className="relative">
              <button
                type="button"
                disabled={!hydrated}
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Thông báo"
                data-testid="notification-bell"
                className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] transition hover:bg-[var(--bg-muted)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-[320px] sm:w-[400px] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 shadow-xl z-40">
                  <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                    <p className="text-sm font-semibold">Thông báo ({unreadCount} mới)</p>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="cursor-pointer text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        Đánh dấu đã đọc
                      </button>
                    )}
                  </div>
                  <div className="mt-2 max-h-96 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--text-secondary)]">
                        Không có thông báo mới cho vai trò này.
                      </p>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl border p-2.5 transition ${
                            n.isRead
                              ? 'border-[var(--border-color)]/60 bg-[var(--bg-page)]'
                              : 'border-blue-500/30 bg-blue-500/5'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => markOneRead(n)}
                            className="w-full cursor-pointer text-left"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="text-xs font-semibold leading-snug">{n.title}</p>
                              {!n.isRead && (
                                <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                              )}
                            </div>
                            <p className="mt-1 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                              {n.message}
                            </p>
                          </button>
                          {n.sourceUrl && (
                            <div className="mt-2 flex items-center justify-end border-t border-[var(--border-color)]/50 pt-1.5">
                              <a
                                href={n.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                              >
                                Xem nguồn gốc đối chiếu
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 py-5 md:px-6 md:py-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-[var(--border-color)] bg-[var(--bg-card)]/95 px-2 py-1.5 backdrop-blur lg:hidden">
        {navItems.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex min-h-[44px] min-w-[64px] flex-col items-center justify-center rounded-xl px-2 text-[11px] font-medium transition ${
                active
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="mt-0.5 truncate max-w-[76px]">{item.label.split(' ')[0]}</span>
            </Link>
          );
        })}
      </nav>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-72 flex-col bg-[var(--bg-card)] p-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-900 text-white">
                  <FileSignature className="h-4 w-4" />
                </div>
                <span className="font-bold">Smart Contract AI</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="mt-4 flex-1 space-y-1.5 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-blue-900 text-white'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>
      )}
    </div>
  );
}
