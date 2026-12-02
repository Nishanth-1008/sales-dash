const DEFAULT_MODEL = process.env.NEON_AI_MODEL || 'gpt-5-mini';

export function isAiConfigured() {
  return !!(process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN);
}

/**
 * Calls Neon AI Gateway (OpenAI-compatible /v1/chat/completions) with aggregated sales context.
 * Never sends raw workbooks; validates and returns structured JSON insights.
 */
export async function generateSalesInsights({ question, summary, model = DEFAULT_MODEL }) {
  if (!isAiConfigured()) {
    throw new Error('Neon AI Gateway is not configured. Check NEON_AI_GATEWAY_BASE_URL and NEON_AI_GATEWAY_TOKEN.');
  }
  if (!question && !summary) {
    throw new Error('A question or sales summary is required.');
  }

  const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL.replace(/\/+$/, '');
  const systemPrompt = [
    'You are a senior Modern Trade sales analyst for Dabur South MT.',
    'Analyze ONLY the provided aggregated metrics, territory/chain/brand breakdowns, and active filters.',
    'Never invent numbers. Respond strictly with valid JSON matching:',
    '{ "headline": string, "summary": string, "highlights": string[], "risks": string[], "recommendations": string[] }'
  ].join(' ');

  const userPrompt = JSON.stringify({
    question: question || 'Provide an executive sales performance, target achievement, and growth summary.',
    aggregatedContext: summary || {},
  });

  const res = await fetch(`${baseUrl}/v1/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.NEON_AI_GATEWAY_TOKEN}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      temperature: 0.2,
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => res.statusText);
    throw new Error(`AI Gateway error (${res.status}): ${errText}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  const cleaned = content.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    parsed = {
      headline: 'Sales Insights',
      summary: content,
      highlights: [],
      risks: [],
      recommendations: [],
    };
  }

  return {
    model: data?.model || model,
    headline: String(parsed.headline || 'Sales Insights'),
    summary: String(parsed.summary || ''),
    highlights: Array.isArray(parsed.highlights) ? parsed.highlights.map(String) : [],
    risks: Array.isArray(parsed.risks) ? parsed.risks.map(String) : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.map(String) : [],
  };
}
