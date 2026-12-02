import type { PolicyImpactLevel, PolicyReviewStatus, PolicySourceType } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { canManagePolicyRadar, type SessionActor } from '@/core/security/rbac';
import { validateSafeExternalUrl } from '@/core/security/ssrf';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';
import { analyzePolicyImpactWithAi } from './policy-ai.service';
import {
  matchesPolicyKeywords,
  parseHtmlPolicyPage,
  parseRssFeed,
} from './policy-parser';
import type { PolicyScanSummary } from './policy-radar.types';

export type ExternalFetcher = (url: string) => Promise<{
  ok: boolean;
  status: number;
  contentType: string;
  body: string;
}>;

const defaultFetcher: ExternalFetcher = async (url: string) => {
  validateSafeExternalUrl(url);
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'SmartContractAI-PolicyRadar/1.0 (+https://smartcontract.ai)',
      Accept: 'application/rss+xml, application/xml, text/xml, text/html;q=0.9',
    },
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    contentType: res.headers.get('content-type') ?? '',
    body: text.slice(0, 2 * 1024 * 1024),
  };
};

export async function listPolicySources() {
  return prisma.policySource.findMany({
    include: {
      _count: { select: { updates: true } },
    },
    orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }],
  });
}

export async function createPolicySource(
  actor: SessionActor,
  input: {
    name: string;
    authority: string;
    sourceType: PolicySourceType;
    url: string;
    keywords?: string;
  },
) {
  if (!canManagePolicyRadar(actor.role)) throw new Error('FORBIDDEN');
  validateSafeExternalUrl(input.url);

  const created = await prisma.policySource.create({
    data: {
      name: input.name.trim(),
      authority: input.authority.trim(),
      sourceType: input.sourceType,
      url: input.url.trim(),
      keywords:
        input.keywords?.trim() ||
        'lao động,lương tối thiểu,hợp đồng,bhxh,bảo hiểm xã hội,thử việc',
      isActive: true,
    },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'POLICY_SOURCE_CREATED',
    entityType: 'PolicySource',
    entityId: created.id,
    details: { name: created.name, url: created.url, sourceType: created.sourceType },
  });

  return created;
}

export async function updatePolicySource(
  actor: SessionActor,
  id: string,
  input: {
    name?: string;
    authority?: string;
    sourceType?: PolicySourceType;
    url?: string;
    keywords?: string;
    isActive?: boolean;
  },
) {
  if (!canManagePolicyRadar(actor.role)) throw new Error('FORBIDDEN');
  if (input.url) validateSafeExternalUrl(input.url);

  return prisma.policySource.update({
    where: { id },
    data: {
      ...(input.name ? { name: input.name.trim() } : {}),
      ...(input.authority ? { authority: input.authority.trim() } : {}),
      ...(input.sourceType ? { sourceType: input.sourceType } : {}),
      ...(input.url ? { url: input.url.trim() } : {}),
      ...(input.keywords !== undefined ? { keywords: input.keywords.trim() } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
    },
  });
}

export async function deletePolicySource(actor: SessionActor, id: string) {
  if (!canManagePolicyRadar(actor.role)) throw new Error('FORBIDDEN');
  return prisma.policySource.delete({ where: { id } });
}

export async function listPolicyUpdates(filters?: {
  impactLevel?: PolicyImpactLevel;
  reviewStatus?: PolicyReviewStatus;
}) {
  return prisma.policyUpdate.findMany({
    where: {
      ...(filters?.impactLevel ? { impactLevel: filters.impactLevel } : {}),
      ...(filters?.reviewStatus ? { reviewStatus: filters.reviewStatus } : {}),
    },
    include: {
      source: { select: { id: true, name: true, authority: true, sourceType: true } },
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
  });
}

export async function updatePolicyReviewStatus(
  actor: SessionActor,
  updateId: string,
  reviewStatus: PolicyReviewStatus,
) {
  if (!canManagePolicyRadar(actor.role)) throw new Error('FORBIDDEN');
  const updated = await prisma.policyUpdate.update({
    where: { id: updateId },
    data: {
      reviewStatus,
      acknowledgedById: actor.id,
    },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'POLICY_UPDATE_STATUS_CHANGED',
    entityType: 'PolicyUpdate',
    entityId: updated.id,
    details: { reviewStatus, contentHash: updated.contentHash },
  });

  return updated;
}

/**
 * Fetches active official RSS/HTML sources, deduplicates by SHA-256 contentHash,
 * analyzes impact on active ContractTemplates using Gemini AI, and dispatches
 * notifications with original sourceUrl to both HR and Director.
 */
export async function runPolicyRadarScan(opts?: {
  actor?: SessionActor;
  sourceIds?: string[];
  fetcher?: ExternalFetcher;
  bypassKeywordFilter?: boolean;
}): Promise<PolicyScanSummary> {
  const fetcher = opts?.fetcher ?? defaultFetcher;
  const sources = await prisma.policySource.findMany({
    where: {
      isActive: true,
      ...(opts?.sourceIds?.length ? { id: { in: opts.sourceIds } } : {}),
    },
  });

  const activeTemplates = await prisma.contractTemplate.findMany({
    where: { isActive: true },
    select: { code: true, name: true, contractType: true },
  });

  const summary: PolicyScanSummary = {
    sourcesScanned: sources.length,
    itemsParsed: 0,
    createdUpdates: 0,
    skippedDuplicates: 0,
    notificationsSent: 0,
    errors: [],
  };

  for (const source of sources) {
    try {
      const response = await fetcher(source.url);
      if (!response.ok) {
        const msg = `HTTP ${response.status} khi tải nguồn`;
        await prisma.policySource.update({
          where: { id: source.id },
          data: { lastScannedAt: new Date(), lastError: msg },
        });
        summary.errors.push({ sourceName: source.name, message: msg });
        continue;
      }

      const isXml =
        source.sourceType === 'RSS' ||
        response.contentType.includes('xml') ||
        response.body.trimStart().startsWith('<?xml') ||
        response.body.includes('<rss');

      const parsedItems = isXml
        ? parseRssFeed(response.body, source.url)
        : parseHtmlPolicyPage(response.body, source.url);

      const relevantItems = opts?.bypassKeywordFilter
        ? parsedItems
        : parsedItems.filter((item) => matchesPolicyKeywords(item, source.keywords));

      summary.itemsParsed += relevantItems.length;

      for (const item of relevantItems) {
        const duplicate = await prisma.policyUpdate.findUnique({
          where: { contentHash: item.contentHash },
          select: { id: true },
        });

        if (duplicate) {
          summary.skippedDuplicates += 1;
          continue;
        }

        const analysis = await analyzePolicyImpactWithAi({
          title: item.title,
          authority: source.authority,
          rawSummary: item.rawSummary,
          sourceUrl: item.sourceUrl,
          templateSummaries: activeTemplates,
        });

        const created = await prisma.policyUpdate.create({
          data: {
            sourceId: source.id,
            title: item.title,
            sourceUrl: item.sourceUrl,
            publishedAt: item.publishedAt,
            rawSummary: item.rawSummary,
            contentHash: item.contentHash,
            impactLevel: analysis.impactLevel,
            affectedClausesJson: JSON.stringify(analysis.affectedClauses),
            aiAnalysisJson: JSON.stringify(analysis),
            reviewStatus: 'NEW',
          },
        });

        summary.createdUpdates += 1;

        if (analysis.impactLevel !== 'NONE') {
          for (const role of ['HR', 'DIRECTOR'] as const) {
            const notif = await createDeduplicatedNotification({
              recipientRole: role,
              type: 'POLICY_RADAR_ALERT',
              title: `[Policy Radar · ${analysis.impactLevel}] ${item.title}`,
              message: `${analysis.summary} (Nguồn: ${source.authority})`,
              actionUrl: `/policy-radar?highlight=${created.id}`,
              sourceUrl: item.sourceUrl,
              dedupeKey: `POLICY_RADAR:${created.id}:${role}`,
            });
            if (notif) summary.notificationsSent += 1;
          }
        }
      }

      await prisma.policySource.update({
        where: { id: source.id },
        data: { lastScannedAt: new Date(), lastError: null },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Lỗi không xác định khi quét nguồn';
      await prisma.policySource.update({
        where: { id: source.id },
        data: { lastScannedAt: new Date(), lastError: msg },
      });
      summary.errors.push({ sourceName: source.name, message: msg });
    }
  }

  if (opts?.actor) {
    await recordAuditLog({
      actorId: opts.actor.id,
      actorName: opts.actor.fullName,
      actorRole: opts.actor.role,
      action: 'POLICY_RADAR_SCAN_EXECUTED',
      entityType: 'PolicyRadar',
      entityId: 'SCAN',
      details: {
        sourcesScanned: summary.sourcesScanned,
        createdUpdates: summary.createdUpdates,
        skippedDuplicates: summary.skippedDuplicates,
        notificationsSent: summary.notificationsSent,
      },
    });
  }

  return summary;
}
