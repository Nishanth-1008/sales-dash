import React, { useState, useEffect } from 'react';
import { Sparkles, X, Send, History, AlertCircle } from 'lucide-react';
import { useDashboardStore, useSelection, useMetrics } from '../store/dashboardStore';

const PRESET_QUESTIONS = [
  'Summarize current sales performance vs target.',
  'Why is achievement below target and where are the biggest gaps?',
  'Compare current MTD sales against last year (LY) growth.',
];

export default function AiInsightsPanel({ open, onClose }) {
  const { config, dataset, filters } = useDashboardStore();
  const sel = useSelection();
  const M = useMetrics(sel);

  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [insight, setInsight] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    if (!open) return;
    fetch('/api/ai/reports')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => Array.isArray(rows) && setHistory(rows))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const buildAggregatedSummary = () => {
    const metrics = {};
    for (const [k, m] of Object.entries(M)) {
      if (!k.startsWith('__') && m && m.value != null) {
        metrics[m.def?.label || config.measures?.[k]?.label || k] = Number(m.value.toFixed(2));
      }
    }
    return {
      workbook: dataset?.fileName,
      activeFilters: filters,
      metrics,
    };
  };

  const askAi = async (q) => {
    const prompt = (q ?? question).trim();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: prompt || undefined,
          summary: buildAggregatedSummary(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setInsight(data);
      setQuestion('');
      setHistory((prev) => [{ id: data.id, model: data.model, result: data, created_at: Date.now() }, ...prev.slice(0, 9)]);
    } catch (e) {
      setError(e.message || 'AI Insights unavailable.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 640 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title">
            <Sparkles size={20} color="var(--primary)" />
            <div>
              <h3>AI Sales Insights</h3>
              <p>Powered by Neon AI Gateway · Uses only current filtered aggregates</p>
            </div>
          </div>
          <button className="icon-btn-ghost" onClick={onClose} aria-label="Close AI Insights"><X size={18} /></button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="ms-search"
              style={{ margin: 0, flex: 1 }}
              placeholder="Ask a question about current sales, targets, or growth..."
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !loading && askAi()}
            />
            <button className="btn-primary" disabled={loading} onClick={() => askAi()}>
              <Send size={14} /> {loading ? 'Analyzing...' : 'Ask'}
            </button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PRESET_QUESTIONS.map((q) => (
              <button key={q} className="btn-secondary sm" disabled={loading} onClick={() => askAi(q)}>
                {q}
              </button>
            ))}
          </div>

          {error && (
            <div className="notes" style={{ borderColor: '#f2c6c6', background: '#faeaea', color: '#9b2828' }}>
              <AlertCircle size={15} /> <span>{error}</span>
            </div>
          )}

          {insight && (
            <div className="panel" style={{ background: 'var(--bg-subtle)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 14 }}>{insight.headline}</strong>
                <span className="hint">{insight.model}</span>
              </div>
              <p style={{ fontSize: 13, margin: '0 0 10px' }}>{insight.summary}</p>
              {insight.highlights?.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 12 }}>Highlights</b>
                  <ul style={{ margin: '4px 0', paddingLeft: 18, fontSize: 12 }}>
                    {insight.highlights.map((h, i) => <li key={i}>{h}</li>)}
                  </ul>
                </div>
              )}
              {insight.risks?.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <b style={{ fontSize: 12, color: '#9b2828' }}>Risks & Gaps</b>
                  <ul style={{ margin: '4px 0', paddingLeft: 18, fontSize: 12 }}>
                    {insight.risks.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              )}
              {insight.recommendations?.length > 0 && (
                <div>
                  <b style={{ fontSize: 12, color: 'var(--primary)' }}>Recommendations</b>
                  <ul style={{ margin: '4px 0', paddingLeft: 18, fontSize: 12 }}>
                    {insight.recommendations.map((rec, i) => <li key={i}>{rec}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}

          {history.length > 0 && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                <History size={14} /> Recent AI Reports
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 140, overflowY: 'auto' }}>
                {history.map((h) => (
                  <button
                    key={h.id}
                    className="view-row"
                    style={{ border: '1px solid var(--border)', background: 'var(--bg-surface)', cursor: 'pointer', textAlign: 'left' }}
                    onClick={() => setInsight(h.result)}
                  >
                    <span>{h.result?.headline || 'AI Report'}</span>
                    <small className="hint">{h.model}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
