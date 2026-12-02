import type { Role } from '@prisma/client';
import { prisma } from '@/core/db/prisma';

/**
 * Shared Google Gemini client (Text + JSON + Multimodal Vision/PDF) with model fallback
 * and non-blocking FinOps telemetry logging (zero PII / prompt text recorded).
 */
const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
];

export type GeminiContentPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface AiTelemetryContext {
  feature: string;
  actorRole?: Role;
}

function stripCodeFence(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('```')) {
    return trimmed.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return trimmed;
}

function getCandidateModels(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim();
  return Array.from(new Set([configured, ...DEFAULT_GEMINI_MODELS].filter(Boolean) as string[]));
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export async function recordAiTelemetry(entry: {
  feature: string;
  provider: string;
  modelName: string;
  status: string;
  latencyMs: number;
  promptTokens?: number;
  candidateTokens?: number;
  actorRole?: Role;
}) {
  try {
    await prisma.aiInvocationLog.create({
      data: {
        feature: entry.feature,
        provider: entry.provider,
        modelName: entry.modelName,
        status: entry.status,
        latencyMs: Math.max(0, Math.round(entry.latencyMs)),
        promptTokens: entry.promptTokens ?? 0,
        candidateTokens: entry.candidateTokens ?? 0,
        actorRole: entry.actorRole ?? null,
      },
    });
  } catch {
    // Non-blocking: telemetry must never fail primary request or unit tests without DB
  }
}

async function generateWithFallback(
  parts: GeminiContentPart[],
  jsonMode: boolean,
  timeoutMs: number,
  telemetry?: AiTelemetryContext,
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    if (telemetry) {
      await recordAiTelemetry({
        feature: telemetry.feature,
        provider: 'rule-engine',
        modelName: 'rule-engine-v1',
        status: 'FALLBACK_NO_KEY',
        latencyMs: 0,
        actorRole: telemetry.actorRole,
      });
    }
    return null;
  }

  const models = getCandidateModels();
  const perAttemptMs = Math.max(4000, Math.min(timeoutMs, 15000));
  let lastStatus = 'ERROR';

  for (const model of models) {
    const started = Date.now();
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts }],
            ...(jsonMode ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
          }),
          signal: AbortSignal.timeout(perAttemptMs),
        },
      );

      if (!response.ok) {
        lastStatus = `HTTP_${response.status}`;
        if (response.status === 404 || response.status === 429 || response.status >= 500) {
          continue;
        }
        break;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (rawText) {
        if (telemetry) {
          await recordAiTelemetry({
            feature: telemetry.feature,
            provider: 'gemini',
            modelName: model,
            status: 'SUCCESS',
            latencyMs: Date.now() - started,
            promptTokens: data.usageMetadata?.promptTokenCount ?? 0,
            candidateTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
            actorRole: telemetry.actorRole,
          });
        }
        return rawText;
      }
    } catch {
      lastStatus = 'TIMEOUT_OR_NETWORK';
      continue;
    }
  }

  if (telemetry) {
    await recordAiTelemetry({
      feature: telemetry.feature,
      provider: 'rule-engine',
      modelName: models[0] ?? 'rule-engine-v1',
      status: `FALLBACK_${lastStatus}`,
      latencyMs: 0,
      actorRole: telemetry.actorRole,
    });
  }
  return null;
}

export async function callGeminiJson<T>(
  prompt: string,
  timeoutMs = 12000,
  telemetry?: AiTelemetryContext,
): Promise<T | null> {
  const rawText = await generateWithFallback([{ text: prompt }], true, timeoutMs, telemetry);
  if (!rawText) return null;
  try {
    return JSON.parse(stripCodeFence(rawText)) as T;
  } catch {
    return null;
  }
}

export async function callGeminiMultimodalJson<T>(
  parts: GeminiContentPart[],
  timeoutMs = 20000,
  telemetry?: AiTelemetryContext,
): Promise<T | null> {
  const rawText = await generateWithFallback(parts, true, timeoutMs, telemetry);
  if (!rawText) return null;
  try {
    return JSON.parse(stripCodeFence(rawText)) as T;
  } catch {
    return null;
  }
}

export async function callGeminiText(
  prompt: string,
  timeoutMs = 12000,
  telemetry?: AiTelemetryContext,
): Promise<string | null> {
  return generateWithFallback([{ text: prompt }], false, timeoutMs, telemetry);
}
