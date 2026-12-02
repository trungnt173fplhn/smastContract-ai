/**
 * Shared Google Gemini client for advisory legal/contract analysis.
 * Uses a resilient model fallback chain so transient 429/503 spikes or deprecated model IDs
 * automatically fail over without losing AI capabilities.
 */
const DEFAULT_GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash',
];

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

async function generateWithFallback(
  prompt: string,
  jsonMode: boolean,
  timeoutMs: number,
): Promise<string | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const models = getCandidateModels();
  const perAttemptMs = Math.max(4000, Math.min(timeoutMs, 10000));

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            ...(jsonMode ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
          }),
          signal: AbortSignal.timeout(perAttemptMs),
        },
      );

      if (!response.ok) {
        // Retry next model on 404 (model unavailable), 429 (rate limit), or 5xx (capacity spike)
        if (response.status === 404 || response.status === 429 || response.status >= 500) {
          continue;
        }
        return null;
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (rawText) return rawText;
    } catch {
      // Timeout or network error -> try next fallback model
      continue;
    }
  }

  return null;
}

export async function callGeminiJson<T>(prompt: string, timeoutMs = 12000): Promise<T | null> {
  const rawText = await generateWithFallback(prompt, true, timeoutMs);
  if (!rawText) return null;
  try {
    return JSON.parse(stripCodeFence(rawText)) as T;
  } catch {
    return null;
  }
}

export async function callGeminiText(prompt: string, timeoutMs = 12000): Promise<string | null> {
  return generateWithFallback(prompt, false, timeoutMs);
}
