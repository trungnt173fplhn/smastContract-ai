import { sha256Hex } from '@/core/security/crypto';
import type { ParsedPolicyFeedItem } from './policy-radar.types';

function decodeEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

export function stripHtmlTags(raw: string): string {
  const decoded = decodeEntities(raw);
  return decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const re = new RegExp(`<${tagName}[^>]*>([\\s\\S]*?)<\\/${tagName}>`, 'i');
  const match = block.match(re);
  return match ? match[1] : '';
}

function resolveUrl(href: string, baseUrl: string): string {
  try {
    return new URL(href.trim(), baseUrl).toString();
  } catch {
    return baseUrl;
  }
}

export function computePolicyContentHash(input: {
  title: string;
  sourceUrl: string;
  rawSummary: string;
}): string {
  const normalized = [
    input.title.trim().toLowerCase().replace(/\s+/g, ' '),
    input.sourceUrl.trim().toLowerCase(),
    input.rawSummary.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 500),
  ].join('|');
  return sha256Hex(normalized);
}

/**
 * Parses RSS 2.0 (<item>) or Atom (<entry>) XML feeds into normalized policy items with SHA-256 hashes.
 */
export function parseRssFeed(xmlText: string, baseUrl: string): ParsedPolicyFeedItem[] {
  const items: ParsedPolicyFeedItem[] = [];
  const itemBlocks = xmlText.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  const entryBlocks =
    itemBlocks.length > 0 ? [] : (xmlText.match(/<entry[\s\S]*?<\/entry>/gi) ?? []);

  for (const block of [...itemBlocks, ...entryBlocks].slice(0, 20)) {
    const title = stripHtmlTags(extractTag(block, 'title'));
    if (!title) continue;

    let link = stripHtmlTags(extractTag(block, 'link'));
    if (!link) {
      const atomLinkMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      link = atomLinkMatch ? atomLinkMatch[1] : baseUrl;
    }
    const sourceUrl = resolveUrl(link, baseUrl);

    const rawDesc =
      extractTag(block, 'description') ||
      extractTag(block, 'summary') ||
      extractTag(block, 'content');
    const rawSummary = stripHtmlTags(rawDesc).slice(0, 800) || title;

    const rawDate =
      stripHtmlTags(extractTag(block, 'pubDate')) ||
      stripHtmlTags(extractTag(block, 'updated')) ||
      stripHtmlTags(extractTag(block, 'published'));
    const parsedDate = rawDate ? new Date(rawDate) : null;
    const publishedAt =
      parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;

    items.push({
      title,
      sourceUrl,
      publishedAt,
      rawSummary,
      contentHash: computePolicyContentHash({ title, sourceUrl, rawSummary }),
    });
  }

  return items;
}

/**
 * Extracts policy/news articles from an official HTML portal page.
 */
export function parseHtmlPolicyPage(htmlText: string, baseUrl: string): ParsedPolicyFeedItem[] {
  const items: ParsedPolicyFeedItem[] = [];
  const seenUrls = new Set<string>();

  const articleBlocks = htmlText.match(/<article[\s\S]*?<\/article>/gi) ?? [];
  const candidates =
    articleBlocks.length > 0
      ? articleBlocks
      : (htmlText.match(/<a[^>]+href=["'][^"']+["'][^>]*>[\s\S]{15,240}?<\/a>/gi) ?? []);

  for (const block of candidates.slice(0, 30)) {
    const anchorMatch = block.match(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!anchorMatch) continue;
    const href = anchorMatch[1];
    if (href.startsWith('#') || href.startsWith('javascript:')) continue;

    const sourceUrl = resolveUrl(href, baseUrl);
    if (seenUrls.has(sourceUrl)) continue;

    const heading =
      stripHtmlTags(extractTag(block, 'h1')) ||
      stripHtmlTags(extractTag(block, 'h2')) ||
      stripHtmlTags(extractTag(block, 'h3')) ||
      stripHtmlTags(anchorMatch[2]);

    const title = heading.slice(0, 220);
    if (title.length < 12) continue;

    seenUrls.add(sourceUrl);
    const pText = stripHtmlTags(extractTag(block, 'p'));
    const rawSummary = (pText || stripHtmlTags(block)).slice(0, 800) || title;

    items.push({
      title,
      sourceUrl,
      publishedAt: null,
      rawSummary,
      contentHash: computePolicyContentHash({ title, sourceUrl, rawSummary }),
    });
  }

  return items;
}

export function matchesPolicyKeywords(
  item: { title: string; rawSummary: string },
  keywordsCsv: string,
): boolean {
  const keywords = keywordsCsv
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter(Boolean);
  if (keywords.length === 0) return true;
  const text = `${item.title} ${item.rawSummary}`.toLowerCase();
  return keywords.some((kw) => text.includes(kw));
}
