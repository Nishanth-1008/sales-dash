import { generateSalesInsights, isAiConfigured } from '../server/ai.mjs';

const STATUS_BY_MESSAGE = {
  'not configured': 503,
  'required': 400,
  'timed out': 504,
  'Unable to reach AI provider': 502,
  'authentication failed': 401,
  'rate limit reached': 429,
  'is unavailable or rejected': 400,
};

function statusFor(error) {
  const msg = String(error?.message || '');
  for (const [key, status] of Object.entries(STATUS_BY_MESSAGE)) {
    if (msg.toLowerCase().includes(key.toLowerCase())) return status;
  }
  return 500;
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    try {
      const body = await request.json();
      const { question, summary, advanced = false, model } = body || {};
      if (!isAiConfigured()) {
        return Response.json({ error: 'AI Insights is not configured (missing GROQ_API_KEY).' }, { status: 503 });
      }
      if (!question && !summary) {
        return Response.json({ error: 'Provide a question or aggregated summary.' }, { status: 400 });
      }
      const result = await generateSalesInsights({ question, summary, advanced, model });
      return Response.json({ ok: true, ...result });
    } catch (err) {
      return Response.json({ error: err.message }, { status: statusFor(err) });
    }
  },
};
