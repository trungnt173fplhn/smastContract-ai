import type { ContractType, PolicyImpactLevel } from '@prisma/client';

export interface ParsedPolicyFeedItem {
  title: string;
  sourceUrl: string;
  publishedAt: Date | null;
  rawSummary: string;
  contentHash: string;
}

export interface PolicyAiAnalysisResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  impactLevel: PolicyImpactLevel;
  affectedContractTypes: ContractType[];
  affectedClauses: string[];
  summary: string;
  recommendedClauseChanges: string;
  actionChecklist: string[];
  analyzedAt: string;
}

export interface PolicyScanSummary {
  sourcesScanned: number;
  itemsParsed: number;
  createdUpdates: number;
  skippedDuplicates: number;
  notificationsSent: number;
  errors: Array<{ sourceName: string; message: string }>;
}
