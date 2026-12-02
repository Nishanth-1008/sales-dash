export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    try {
      const body = await request.json();
      const { question, summary, model = 'gpt-5-mini' } = body || {};
      if (!question && !summary) {
        return Response.json({ error: 'Provide a question or aggregated summary.' }, { status: 400 });
      }

      const baseUrl = (process.env.NEON_AI_GATEWAY_BASE_URL || '').replace(/\/+$/, '');
      const token = process.env.NEON_AI_GATEWAY_TOKEN || '';
      if (!baseUrl || !token) {
        return Response.json({ error: 'Neon AI Gateway is not configured.' }, { status: 503 });
      }

      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: 'You are a senior Modern Trade sales analyst. Analyze only the provided aggregated data. Respond with JSON: { "headline": string, "summary": string, "highlights": string[], "risks": string[], "recommendations": string[] }',
            },
            { role: 'user', content: JSON.stringify({ question: question || 'Summarize performance', summary }) },
          ],
          temperature: 0.2,
        }),
      });

      if (!res.ok) {
        return Response.json({ error: `AI Gateway error: ${res.status}` }, { status: 502 });
      }
      const data = await res.json();
      const raw = (data?.choices?.[0]?.message?.content || '').replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      let parsed;
      try { parsed = JSON.parse(raw); } catch { parsed = { headline: 'Sales Insights', summary: raw, highlights: [], risks: [], recommendations: [] }; }
      return Response.json({ ok: true, model: data?.model || model, ...parsed });
    } catch (err) {
      return Response.json({ error: err.message }, { status: 500 });
    }
  },
};
