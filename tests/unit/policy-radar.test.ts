import { afterAll, describe, expect, it } from 'vitest';
import { prisma } from '@/core/db/prisma';
import { validateSafeExternalUrl } from '@/core/security/ssrf';
import {
  computePolicyContentHash,
  parseHtmlPolicyPage,
  parseRssFeed,
} from '@/modules/policy-radar/policy-parser';
import { analyzePolicyImpactWithAi } from '@/modules/policy-radar/policy-ai.service';
import { runPolicyRadarScan } from '@/modules/policy-radar/policy-radar.service';

const MOCK_RSS = `<?xml version="1.0" encoding="UTF-8" ?>
<rss version="2.0">
  <channel>
    <title>Cổng Chính sách Test</title>
    <item>
      <title>Nghị định điều chỉnh mức lương tối thiểu vùng và mức đóng BHXH năm 2026</title>
      <link>https://chinhphu.vn/test-luong-toi-thieu-2026-${Date.now()}</link>
      <description><![CDATA[Quy định mới về tăng lương tối thiểu vùng và căn cứ đóng bảo hiểm xã hội bắt buộc cho người lao động.]]></description>
      <pubDate>Tue, 02 Dec 2026 07:00:00 GMT</pubDate>
    </item>
  </channel>
</rss>`;

const MOCK_HTML = `
<html><body>
  <article>
    <h2><a href="/chinh-sach-thu-viec-moi.htm">Cập nhật hướng dẫn hợp đồng thử việc và tái ký lao động</a></h2>
    <p>Quy định mới về thời hạn thử việc và trách nhiệm thông báo gia hạn hợp đồng.</p>
  </article>
</body></html>
`;

describe('HR Policy Radar — Parser, SSRF Guard, SHA-256 Dedupe & Notifications', () => {
  const createdSourceIds: string[] = [];

  afterAll(async () => {
    for (const srcId of createdSourceIds) {
      const updates = await prisma.policyUpdate.findMany({
        where: { sourceId: srcId },
        select: { id: true },
      });
      for (const u of updates) {
        await prisma.notification.deleteMany({
          where: { dedupeKey: { startsWith: `POLICY_RADAR:${u.id}:` } },
        });
      }
      await prisma.policySource.deleteMany({ where: { id: srcId } });
    }
  });

  it('blocks private/loopback/non-HTTPS URLs (SSRF Guard)', () => {
    expect(() => validateSafeExternalUrl('http://baochinhphu.vn/rss')).toThrow();
    expect(() => validateSafeExternalUrl('https://127.0.0.1/admin')).toThrow();
    expect(() => validateSafeExternalUrl('https://localhost:3000/api')).toThrow();
    expect(() => validateSafeExternalUrl('https://169.254.169.254/latest')).toThrow();
    expect(() => validateSafeExternalUrl('https://baochinhphu.vn/rss/home.rss')).not.toThrow();
  });

  it('parses RSS XML and HTML policy portals into deterministic SHA-256 items', () => {
    const rssItems = parseRssFeed(MOCK_RSS, 'https://baochinhphu.vn');
    expect(rssItems).toHaveLength(1);
    expect(rssItems[0].contentHash).toHaveLength(64);
    expect(rssItems[0].sourceUrl).toContain('https://chinhphu.vn/');

    const htmlItems = parseHtmlPolicyPage(MOCK_HTML, 'https://xdcs.chinhphu.vn');
    expect(htmlItems).toHaveLength(1);
    expect(htmlItems[0].sourceUrl).toBe('https://xdcs.chinhphu.vn/chinh-sach-thu-viec-moi.htm');

    const h1 = computePolicyContentHash({
      title: 'Test Title',
      sourceUrl: 'https://example.com/1',
      rawSummary: 'Summary',
    });
    const h2 = computePolicyContentHash({
      title: '  test title ',
      sourceUrl: 'HTTPS://EXAMPLE.COM/1',
      rawSummary: 'summary  ',
    });
    expect(h1).toBe(h2);
  });

  it('analyzes policy impact on labor contracts (advisory only)', async () => {
    const analysis = await analyzePolicyImpactWithAi({
      title: 'Điều chỉnh lương tối thiểu vùng và BHXH 2026',
      authority: 'Chính phủ',
      rawSummary: 'Tăng mức lương tối thiểu vùng và điều chỉnh mức đóng bảo hiểm xã hội.',
      sourceUrl: 'https://chinhphu.vn/sample',
      templateSummaries: [{ code: 'TPL-12M', name: 'HĐLĐ 12T', contractType: 'FIXED_TERM_12M' }],
    });
    expect(analysis.advisoryOnly).toBe(true);
    expect(analysis.impactLevel).toBe('HIGH');
    expect(analysis.affectedClauses.length).toBeGreaterThan(0);
  });

  it('deduplicates repeated scans by SHA-256 and dispatches notifications with sourceUrl to HR & Director', async () => {
    const src = await prisma.policySource.create({
      data: {
        name: `Test Feed ${Date.now()}`,
        authority: 'Cổng Test Chính thống',
        sourceType: 'RSS',
        url: `https://example-gov.vn/rss/${Date.now()}.xml`,
        isActive: true,
      },
    });
    createdSourceIds.push(src.id);

    const mockFetcher = async () => ({
      ok: true,
      status: 200,
      contentType: 'application/rss+xml',
      body: MOCK_RSS,
    });

    // Scan #1: Creates update + sends 2 notifications (HR & DIRECTOR)
    const run1 = await runPolicyRadarScan({
      sourceIds: [src.id],
      fetcher: mockFetcher,
    });
    expect(run1.createdUpdates).toBe(1);
    expect(run1.skippedDuplicates).toBe(0);
    expect(run1.notificationsSent).toBe(2);

    const savedUpdate = await prisma.policyUpdate.findFirst({ where: { sourceId: src.id } });
    expect(savedUpdate).not.toBeNull();
    const notifs = await prisma.notification.findMany({
      where: { dedupeKey: { startsWith: `POLICY_RADAR:${savedUpdate!.id}:` } },
    });
    expect(notifs.map((n) => n.recipientRole).sort()).toEqual(['DIRECTOR', 'HR']);
    expect(notifs.every((n) => n.sourceUrl === savedUpdate!.sourceUrl)).toBe(true);

    // Scan #2 with identical content: 100% deduplicated by SHA-256
    const run2 = await runPolicyRadarScan({
      sourceIds: [src.id],
      fetcher: mockFetcher,
    });
    expect(run2.createdUpdates).toBe(0);
    expect(run2.skippedDuplicates).toBe(1);
    expect(run2.notificationsSent).toBe(0);
  });
});
