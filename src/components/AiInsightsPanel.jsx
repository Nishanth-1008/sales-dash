import React, { useState, useEffect } from 'react';
import { BarChart3, X, Send, History, AlertCircle, ChevronDown, Plus } from 'lucide-react';
import { useDashboardStore, useSelection, useMetrics } from '../store/dashboardStore';
import { token } from '../engine/api';
import { fmtNum, fmtPct } from '../engine/util';

const TOPIC_CHIPS = [
  { id: 'summary', label: 'Executive Summary', prompt: 'Give a tight executive summary of overall performance vs target and growth. Max 3 bullets under Where to focus today.' },
  { id: 'gaps', label: 'Target & Gaps', prompt: 'Focus ONLY on target achievement and the remaining unit gap. Give at most 3 specific actions to close it.' },
  { id: 'growth', label: 'Growth vs LY', prompt: 'Focus ONLY on YoY growth vs last year and 3-month run rate. Give at most 3 specific actions.' },
  { id: 'risks', label: 'Anomalies & Risks', prompt: 'Focus ONLY on the top 3 measurable risks or anomalies in the current numbers. Max 3 bullets.' },
  { id: 'actions', label: 'Action Plan', prompt: 'Provide ONLY a prioritised 3-bullet action plan for the sales team today. No extra commentary.' },
];

export function AiInsightsContent({ fullPage = false }) {
  const { config, dataset, filters } = useDashboardStore();
  const sel = useSelection();
  const M = useMetrics(sel);

  const [question, setQuestion] = useState('');
  const [advanced, setAdvanced] = useState(false);
  const [activeTopic, setActiveTopic] = useState('summary');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [insight, setInsight] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    const t = token.get();
    fetch('/api/ai/reports', { headers: t ? { Authorization: `Bearer ${t}` } : {} })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => Array.isArray(rows) && setHistory(rows))
      .catch(() => {});
  }, []);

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

  const askBrief = async (q, topicId) => {
    const prompt = (q ?? question).trim();
    if (topicId) setActiveTopic(topicId);
    setLoading(true);
    setError('');
    setHistoryOpen(false);
    try {
      const t = token.get();
      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(t ? { Authorization: `Bearer ${t}` } : {}),
        },
        body: JSON.stringify({
          question: prompt || undefined,
          advanced,
          summary: buildAggregatedSummary(),
        }),
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { /* non-JSON response */ }
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setInsight(data);
      setQuestion('');
      setHistory((prev) => [{ id: data.id, result: data, created_at: Date.now() }, ...prev.slice(0, 19)]);
    } catch (e) {
      setError(e.message || 'Performance Brief unavailable.');
    } finally {
      setLoading(false);
    }
  };

  const actual = M.actual?.value;
  const target = M.target?.value;
  const gap = actual != null && target != null ? actual - target : null;
  const ach = M.ach?.value;
  const growth = M.growth?.value;
  const l3m = M.l3m?.value;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Compact Top Bar: Mode + Previous Dropdown + New */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button
            className="btn-secondary sm"
            style={!advanced ? { borderColor: 'var(--primary)', background: 'var(--primary-subtle)', color: 'var(--primary)' } : {}}
            onClick={() => setAdvanced(false)}
          >
            Quick Brief
          </button>
          <button
            className="btn-secondary sm"
            style={advanced ? { borderColor: 'var(--primary)', background: 'var(--primary-subtle)', color: 'var(--primary)' } : {}}
            onClick={() => setAdvanced(true)}
          >
            Detailed Analysis
          </button>
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center', position: 'relative' }}>
          <div className="ms">
            <button
              className="btn-secondary sm"
              style={{ borderRadius: 999, padding: '0 10px' }}
              onClick={() => setHistoryOpen((v) => !v)}
            >
              <History size={13} />
              <span>Previous ({history.length})</span>
              <ChevronDown size={13} />
            </button>
            {historyOpen && (
              <div className="ms-pop right wide" style={{ maxHeight: 280, overflowY: 'auto' }}>
                {history.length === 0 ? (
                  <div className="ms-empty">No previous briefs yet</div>
                ) : (
                  history.map((h) => (
                    <button
                      key={h.id}
                      className="search-hit"
                      onClick={() => { setInsight(h.result); setHistoryOpen(false); }}
                    >
                      <b>{h.result?.headline || 'Performance Brief'}</b>
                      <small>{new Date(h.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
          {insight && (
            <button className="btn-secondary sm" onClick={() => { setInsight(null); setError(''); }}>
              <Plus size={13} /> New
            </button>
          )}
        </div>
      </div>

      {/* Top Scannable KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: fullPage ? 'repeat(5, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
        <div className="panel" style={{ padding: '8px 10px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>CY MTD</div>
          <strong style={{ fontSize: 16, color: 'var(--primary)' }}>{actual != null ? fmtNum(actual) : 'N/A'}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>{ach != null ? `${fmtPct(ach)} ach` : '—'}</div>
        </div>
        <div className="panel" style={{ padding: '8px 10px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Target</div>
          <strong style={{ fontSize: 16 }}>{target != null ? fmtNum(target) : 'N/A'}</strong>
          <div style={{ fontSize: 11, color: gap != null && gap < 0 ? '#9b2828' : 'var(--primary)' }}>
            {gap != null ? `Gap: ${fmtNum(gap)}` : '—'}
          </div>
        </div>
        <div className="panel" style={{ padding: '8px 10px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>YoY Growth</div>
          <strong style={{ fontSize: 16, color: growth != null && growth < 0 ? '#9b2828' : 'var(--primary)' }}>
            {growth != null ? fmtPct(growth) : 'N/A'}
          </strong>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>vs LY MTD</div>
        </div>
        <div className="panel" style={{ padding: '8px 10px' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>L3M Avg</div>
          <strong style={{ fontSize: 16 }}>{l3m != null ? fmtNum(l3m) : 'N/A'}</strong>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>3-mo run rate</div>
        </div>
      </div>

      {/* Scoped Topic Chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {TOPIC_CHIPS.map((t) => {
          const isActive = activeTopic === t.id && insight;
          return (
            <button
              key={t.id}
              className="btn-secondary sm"
              style={isActive ? { borderColor: 'var(--primary)', background: 'var(--primary-subtle)', color: 'var(--primary)' } : {}}
              disabled={loading}
              onClick={() => askBrief(t.prompt, t.id)}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="notes" style={{ borderColor: '#f2c6c6', background: '#faeaea', color: '#9b2828', margin: 0 }}>
          <AlertCircle size={15} /> <span>{error}</span>
        </div>
      )}

      {/* Primary Visual Anchor: Generated Brief */}
      {insight ? (
        <div className="panel" style={{ background: 'var(--bg-subtle)', padding: fullPage ? 18 : 14 }}>
          {insight.content ? (
            <div style={{ fontSize: 13, lineHeight: 1.55, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {insight.content.split('\n').map((line, i) => {
                const t = line.trim();
                if (!t) return null;
                const renderBold = (txt) => txt.split(/(\*\*[^*]+\*\*)/g).map((part, idx) =>
                  part.startsWith('**') && part.endsWith('**') ? <strong key={idx}>{part.slice(2, -2)}</strong> : part
                );
                if (t.startsWith('- ') || t.startsWith('• ')) {
                  return <div key={i} style={{ paddingLeft: 12 }}>• {renderBold(t.slice(2))}</div>;
                }
                return <p key={i} style={{ margin: 0 }}>{renderBold(t)}</p>;
              })}
            </div>
          ) : (
            <>
              <strong style={{ fontSize: fullPage ? 16 : 14 }}>{insight.headline}</strong>
              <p style={{ fontSize: 13, margin: '6px 0 0', lineHeight: 1.5 }}>{insight.summary}</p>
            </>
          )}
        </div>
      ) : (
        <div className="panel" style={{ textAlign: 'center', padding: 20, color: 'var(--text-secondary)', fontSize: 13 }}>
          Select a topic above to generate a focused Performance Brief for the current view.
        </div>
      )}

      {/* Tucked Follow-up Input Below Summary */}
      <div style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          className="ms-search"
          style={{ margin: 0, flex: 1, height: 32, fontSize: 12 }}
          placeholder="Ask a follow-up..."
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !loading && askBrief()}
        />
        <button className="btn-primary sm-btn" disabled={loading} onClick={() => askBrief()}>
          <Send size={13} /> {loading ? 'Loading...' : 'Ask'}
        </button>
      </div>
    </div>
  );
}

export default function AiInsightsPanel({ open, onOpen, onClose }) {
  const { config, dataset } = useDashboardStore();
  const contextLabel = `${config?.title || 'Dabur South MT'} · ${dataset?.fileName || 'Active View'}`;

  if (!open) {
    return (
      <button className="ai-bubble" onClick={onOpen} title="Open Performance Brief">
        <BarChart3 size={18} />
        <span>Performance Brief</span>
      </button>
    );
  }

  return (
    <aside className="ai-drawer" aria-label="Performance Brief">
      <div className="ws-head">
        <div className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <BarChart3 size={18} color="var(--primary)" />
          <div>
            <h3 style={{ margin: 0, fontSize: 15 }}>Performance Brief</h3>
            <p style={{ margin: 0, fontSize: 11, color: 'var(--text-secondary)' }}>{contextLabel}</p>
          </div>
        </div>
        <button className="icon-btn-ghost" onClick={onClose} aria-label="Close Performance Brief"><X size={18} /></button>
      </div>
      <div className="ws-body">
        <AiInsightsContent />
      </div>
    </aside>
  );
}
