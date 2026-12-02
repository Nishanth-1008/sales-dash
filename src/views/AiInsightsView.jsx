import React from 'react';
import { BarChart3 } from 'lucide-react';
import FilterBar from '../components/explorer/FilterBar';
import { AiInsightsContent } from '../components/AiInsightsPanel';
import { useDashboardStore } from '../store/dashboardStore';

export default function AiInsightsView() {
  const { config, dataset } = useDashboardStore();
  const days = config?.params;
  const dayLabel = days?.daysElapsed && days?.daysInMonth ? `Day ${days.daysElapsed} of ${days.daysInMonth}` : dataset?.fileName || 'Current View';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {config.filterBar?.show !== false && <FilterBar />}
      <div className="panel" style={{ padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <BarChart3 size={18} color="var(--primary)" />
            <h2 style={{ margin: 0, fontSize: 17 }}>Performance Brief</h2>
          </div>
          <span className="user-tag">{config?.title || 'Dabur South MT'} · {dayLabel}</span>
        </div>
        <AiInsightsContent fullPage />
      </div>
    </div>
  );
}
