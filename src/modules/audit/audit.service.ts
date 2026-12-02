import type { Role } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { computeAuditEntryHash } from '@/core/security/crypto';

export interface AuditInput {
  actorId: string;
  actorName: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId: string;
  details: Record<string, unknown>;
}

/**
 * Appends an immutable entry to the hash-chained audit log.
 */
export async function recordAuditLog(input: AuditInput) {
  const latest = await prisma.auditLog.findFirst({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    select: { entryHash: true },
  });

  const prevHash = latest?.entryHash ?? 'GENESIS';
  const createdAt = new Date();
  const detailsJson = JSON.stringify(input.details);

  const entryHash = computeAuditEntryHash({
    prevHash,
    actorId: input.actorId,
    actorRole: input.actorRole,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    detailsJson,
    createdAtIso: createdAt.toISOString(),
  });

  return prisma.auditLog.create({
    data: {
      actorId: input.actorId,
      actorName: input.actorName,
      actorRole: input.actorRole,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      detailsJson,
      prevHash,
      entryHash,
      createdAt,
    },
  });
}

export async function listAuditLogsWithIntegrity() {
  const entries = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  let expectedPrevHash = 'GENESIS';
  let valid = true;
  let brokenAtId: string | null = null;

  for (const entry of entries) {
    if (entry.prevHash !== expectedPrevHash) {
      valid = false;
      brokenAtId = entry.id;
      break;
    }
    const recomputed = computeAuditEntryHash({
      prevHash: entry.prevHash,
      actorId: entry.actorId,
      actorRole: entry.actorRole,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId,
      detailsJson: entry.detailsJson,
      createdAtIso: entry.createdAt.toISOString(),
    });
    if (recomputed !== entry.entryHash) {
      valid = false;
      brokenAtId = entry.id;
      break;
    }
    expectedPrevHash = entry.entryHash;
  }

  return {
    logs: [...entries].reverse().slice(0, 100),
    integrity: { valid, totalEntries: entries.length, brokenAtId },
  };
}

export async function getAiFinOpsSummary() {
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const logs = await prisma.aiInvocationLog.findMany({
    orderBy: [{ createdAt: 'desc' }],
    take: 200,
  });

  const last24hCount = logs.filter((l) => l.createdAt >= since24h).length;
  const geminiCalls = logs.filter((l) => l.provider === 'gemini' && l.status === 'SUCCESS');
  const fallbackCalls = logs.filter((l) => l.provider !== 'gemini' || l.status !== 'SUCCESS');
  const avgLatencyMs =
    geminiCalls.length > 0
      ? Math.round(geminiCalls.reduce((sum, l) => sum + l.latencyMs, 0) / geminiCalls.length)
      : 0;
  const totalPromptTokens = logs.reduce((sum, l) => sum + l.promptTokens, 0);
  const totalCandidateTokens = logs.reduce((sum, l) => sum + l.candidateTokens, 0);

  const byFeature: Record<string, number> = {};
  const byRole: Record<string, number> = {};
  for (const log of logs) {
    byFeature[log.feature] = (byFeature[log.feature] ?? 0) + 1;
    const roleKey = log.actorRole ?? 'SYSTEM';
    byRole[roleKey] = (byRole[roleKey] ?? 0) + 1;
  }

  return {
    totalCalls: logs.length,
    last24hCount,
    dailyQuotaThreshold: 500,
    quotaWarning: last24hCount >= 400,
    geminiSuccessCount: geminiCalls.length,
    fallbackCount: fallbackCalls.length,
    avgLatencyMs,
    totalPromptTokens,
    totalCandidateTokens,
    byFeature,
    byRole,
    recentLogs: logs.slice(0, 20),
  };
}
