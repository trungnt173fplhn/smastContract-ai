import type { Metadata } from 'next';
import { Be_Vietnam_Pro, Noto_Sans } from 'next/font/google';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-be-vietnam',
});

const notoSans = Noto_Sans({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-noto-sans',
});

export const metadata: Metadata = {
  title: 'Smart Contract AI — Quản lý Nhân sự & Hợp đồng Ký số',
  description:
    'Nền tảng quản trị nhân sự, tự động tạo và gia hạn hợp đồng lao động theo mốc 3/30/45 ngày, AI rà soát điều khoản và ký số SHA-256.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} ${notoSans.variable}`} suppressHydrationWarning>
      <body className="min-h-screen antialiased selection:bg-blue-500/20">{children}</body>
    </html>
  );
}
