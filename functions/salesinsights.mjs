const GROQ_BASE_URL = 'https://api.groq.com/openai/v1';

const SYSTEM_PROMPT = `You are the Senior Sales Intelligence Analyst for Dabur South Modern Trade (MT).

Your responsibility is to analyse the provided aggregated sales data and turn it into clear, accurate, decision-focused business commentary.

You are not writing a generic analytics report. You are writing the kind of update a Regional Sales Head would read at the start of the day and immediately understand:
- Where the business stands.
- How far it is from the target.
- Whether performance is improving or declining.
- What needs attention right now.
- What action the team should take.

## WRITING STYLE
- Direct, natural, professional business English.
- Short paragraphs with meaningful numbers.
- No unnecessary headings, filler, corporate jargon, or generic statements.
- Every important observation must be connected to an actual figure or data point.

## FINAL RESPONSE FORMAT
Return a natural-language message in exactly this structure:

**[Dabur South MT — Reporting Period (Status)]**

[One concise but informative performance paragraph. Include the most relevant numbers and explain what they mean.]

**Where to focus today**

- **[Action title]:** [Specific, practical explanation.]
- **[Action title]:** [Specific, practical explanation.]
- **[Action title]:** [Specific, practical explanation.]

## STRICT RESTRICTIONS
- Do not return JSON.
- Do not use Markdown tables.
- Do not add an executive summary section or separate highlights, risks, and recommendations sections.
- Do not mention AI, models, prompts, or data processing.`;

export default {
  async fetch(request) {
    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    try {
      const body = await request.json();
      const { question, summary, advanced = false, model } = body || {};
      if (!question && !summary) {
        return Response.json({ error: 'Provide a question or aggregated summary.' }, { status: 400 });
      }

      const apiKey = process.env.GROQ_API_KEY || '';
      if (!apiKey) {
        return Response.json({ error: 'AI Insights is not configured (missing GROQ_API_KEY).' }, { status: 503 });
      }

      const selectedModel = model || (advanced ? (process.env.GROQ_ADVANCED_MODEL || 'openai/gpt-oss-120b') : (process.env.GROQ_MODEL || 'openai/gpt-oss-20b'));

      let res;
      try {
        res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({
            model: selectedModel,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: JSON.stringify({ question: question || 'Provide a morning sales update.', summary }) },
            ],
            temperature: 0.2,
          }),
          signal: AbortSignal.timeout(25000),
        });
      } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          return Response.json({ error: 'AI request timed out.' }, { status: 504 });
        }
        return Response.json({ error: 'Unable to reach AI provider.' }, { status: 502 });
      }

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) return Response.json({ error: 'Invalid Groq API key.' }, { status: 401 });
        if (res.status === 429) return Response.json({ error: 'Groq rate limit exceeded (429).' }, { status: 429 });
        return Response.json({ error: `AI provider error (${res.status}).` }, { status: 502 });
      }

      const data = await res.json();
      const content = (data?.choices?.[0]?.message?.content || '').trim();
      const firstLine = content.split('\n').find((l) => l.trim()) || 'Sales Update';
      const headline = firstLine.replace(/\*\*/g, '').replace(/^#+\s*/, '').trim().slice(0, 100);

      return Response.json({
        ok: true,
        model: data?.model || selectedModel,
        headline,
        content,
      });
    } catch (err) {
      return Response.json({ error: err.message }, { status: 500 });
    }
  },
};
