import React from 'react';
import { Compass, House, Table2, Network, ShieldCheck, Settings, Share2, BarChart3, ChevronLeft, ChevronRight } from 'lucide-react';
import { useDashboardStore } from '../state/dashboardStore';

const items = [[Compass, 'Home', 'landing'], [House, 'Dashboard', 'dashboard'], [BarChart3, 'Performance Brief', 'ai'], [Table2, 'Data Explorer', 'explorer'], [Network, 'Data Model', 'model'], [Share2, 'Views', 'views'], [ShieldCheck, 'Data Quality', 'quality'], [Settings, 'Settings', 'settings']];
export default function Sidebar({ collapsed, setCollapsed }) {
  const view = useDashboardStore((s) => s.view), setView = useDashboardStore((s) => s.setView);
  return (
    <aside className="sidebar">
      <nav>{items.map(([Icon, name, id]) => (
        <a href={`#${id}`} key={id} className={view === id ? 'active' : ''} onClick={(e) => { e.preventDefault(); setView(id); }} title={name}><Icon size={19} /><span>{name}</span></a>
      ))}</nav>
      <button className="collapse-btn" onClick={() => setCollapsed(!collapsed)} title="Collapse sidebar">{collapsed ? <ChevronRight size={20} /> : <ChevronLeft size={20} />}</button>
    </aside>
  );
}
