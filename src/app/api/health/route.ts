import { NextResponse } from 'next/server';
import { prisma } from '@/core/db/prisma';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      service: 'smart-contract-ai',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, service: 'smart-contract-ai', database: 'error' },
      { status: 503 },
    );
  }
}
