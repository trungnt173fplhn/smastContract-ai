'use client';

import { useEffect, useState } from 'react';
import { Eye, EyeOff, FileSignature, KeyRound, Lock, Mail, ShieldCheck } from 'lucide-react';
import type { Role } from '@prisma/client';
import { ROLE_UI } from '@/shared/components/RoleBadge';

export interface LoginDemoAccount {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  title: string;
  departmentName: string | null;
}

export function LoginView({ demoAccounts }: { demoAccounts: LoginDemoAccount[] }) {
  const [hydrated, setHydrated] = useState(false);
  const [email, setEmail] = useState(demoAccounts[0]?.email ?? 'hr@smartcontract.ai');
  const [password, setPassword] = useState('SmartContract@2026');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function submitLogin(targetEmail: string, targetPassword: string) {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Đăng nhập thất bại');
        return;
      }
      window.location.assign('/');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitLogin(email, password);
  }

  return (
    <div className="min-h-screen bg-[#070d1a] text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        {/* Left: Login Form */}
        <div className="lg:col-span-5 rounded-3xl border border-slate-800 bg-[#0f172a] p-6 sm:p-8 shadow-2xl flex flex-col justify-between">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-blue-600 text-white shadow-lg shadow-blue-600/30">
                <FileSignature className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">Smart Contract AI</h1>
                <p className="text-xs text-slate-400">Quản lý Nhân sự, Hợp đồng & Ký số</p>
              </div>
            </div>

            <div>
              <h2 className="text-2xl font-bold text-white">Đăng nhập hệ thống</h2>
              <p className="mt-1 text-xs text-slate-400">
                Xác thực tài khoản nội bộ theo phân quyền RBAC 4 vai trò.
              </p>
            </div>

            {errorMsg && (
              <div
                data-testid="login-error"
                className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-300"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Email tài khoản
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    data-testid="login-email-input"
                    placeholder="hr@smartcontract.ai"
                    className="min-h-[46px] w-full rounded-xl border border-slate-700 bg-slate-900/90 pl-10 pr-3 text-sm text-white outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    data-testid="login-password-input"
                    placeholder="••••••••••••"
                    className="min-h-[46px] w-full rounded-xl border border-slate-700 bg-slate-900/90 pl-10 pr-10 text-sm text-white outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label="Hiện hoặc ẩn mật khẩu"
                    className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer text-slate-400 hover:text-white"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={!hydrated || submitting}
                data-testid="login-submit-btn"
                className="flex min-h-[46px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-lg shadow-blue-600/25 transition hover:bg-blue-500 disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                {submitting ? 'Đang xác thực...' : 'Đăng nhập'}
              </button>
            </form>
          </div>

          <div className="mt-6 flex items-center gap-2 border-t border-slate-800 pt-4 text-[11px] text-slate-400">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>Mật khẩu băm scrypt + phiên HttpOnly HMAC-SHA256</span>
          </div>
        </div>

        {/* Right: 4 Role Quick-Fill Cards matching the user's RBAC design */}
        <div className="lg:col-span-7 rounded-3xl border border-slate-800 bg-[#081024] p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-white">
                  Tài khoản Demo theo 4 Quyền Hệ thống
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  Chọn thẻ để điền nhanh tài khoản & mật khẩu (<code className="text-blue-300">SmartContract@2026</code>)
                </p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              {demoAccounts.map((acc) => {
                const meta = ROLE_UI[acc.role];
                const selected = email.toLowerCase() === acc.email.toLowerCase();
                return (
                  <div
                    key={acc.id}
                    className={`rounded-2xl border p-4 transition ${
                      selected
                        ? 'border-blue-500 bg-blue-950/50 ring-1 ring-blue-500/40'
                        : 'border-slate-800 bg-slate-900/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-start gap-3">
                        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotBg}`} />
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">{meta.label}</span>
                            <span className="text-xs text-slate-400">· {acc.fullName}</span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{meta.description}</p>
                          <p className="mt-1 font-mono text-[11px] text-blue-300">{acc.email}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!hydrated || submitting}
                        onClick={() => {
                          setEmail(acc.email);
                          setPassword('SmartContract@2026');
                          void submitLogin(acc.email, 'SmartContract@2026');
                        }}
                        data-testid={`quick-login-${acc.role}`}
                        className="min-h-[38px] shrink-0 cursor-pointer rounded-xl border border-blue-500/40 bg-blue-600/20 px-3.5 text-xs font-semibold text-blue-200 transition hover:bg-blue-600 hover:text-white"
                      >
                        Đăng nhập nhanh
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="mt-5 text-[11px] text-slate-500">
            Mỗi tài khoản đều đi qua xác thực mật khẩu thật tại <code>POST /api/auth/login</code> và được ghi nhật ký kiểm toán.
          </p>
        </div>
      </div>
    </div>
  );
}
