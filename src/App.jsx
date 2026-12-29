import React, { Suspense, lazy, useEffect, useState } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import UploadModal from './components/UploadModal';
import AiInsightsPanel from './components/AiInsightsPanel';
import DashboardView from './views/DashboardView';
import ExplorerView from './views/ExplorerView';
import ModelView from './views/ModelView';
import QualityView from './views/QualityView';
import SettingsView from './views/SettingsView';
import ViewsView from './views/ViewsView';
import AiInsightsView from './views/AiInsightsView';
import PublicApp, { Login } from './PublicApp';
import AmbientWaves from './components/common/AmbientWaves';
const LandingPage = lazy(() => import('./views/LandingPage'));
import { useAppearance } from './components/common/ThemeToggle';
import { useDatasetStore } from './state/datasetStore';
import { useSessionStore } from './state/sessionStore';
import { useDashboardStore } from './state/dashboardStore';
import { api } from './engine/api';

class Boundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(p) { if (p.resetKey !== this.props.resetKey && this.state.err) this.setState({ err: null }); }
  render() { return this.state.err ? <div className="panel err-panel"><h2>This view hit an error</h2><p>{String(this.state.err.message || this.state.err)}</p><p className="hint">Check the measure mappings and column roles in Settings, or use Reset in the top bar.</p></div> : this.props.children; }
}
const VIEWS = { dashboard: DashboardView, ai: AiInsightsView, explorer: ExplorerView, model: ModelView, quality: QualityView, settings: SettingsView, views: ViewsView };

/** #/landing = landing page, #/v/<slug> = public view, #/preview/<id> = admin preview of any saved view, anything else = admin app. */
export const parseRoute = (hash) => {
  if (/^#\/landing(?:[/?#]|$)/.test(hash || '')) return { kind: 'landing' };
  const m = /^#\/(v|preview)\/([^/?#]+)/.exec(hash || '');
  return m ? { kind: m[1], id: decodeURIComponent(m[2]) } : { kind: 'admin' };
};

function AdminApp({ onLogout, authRequired }) {
  const { init, loading, loadingMsg, error, dataset, setUploadOpen, rev } = useDatasetStore(); const view = useDashboardStore((s) => s.view); const toast = useSessionStore((s) => s.toast);
  const [collapsed, setCollapsed] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  useEffect(() => { init(); }, [init]);
  useAppearance();
  const theme = useDatasetStore((s) => s.config?.theme);
  if (error && !dataset) return <div className="center-screen"><div className="panel err-panel"><h2>Could not load data</h2><p>{error}</p><button className="btn-primary" onClick={() => setUploadOpen(true)}>Upload a workbook</button><UploadModal /></div></div>;
  if (!dataset) return <div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> {loadingMsg}</div></div></div>;
  const View = VIEWS[view] || DashboardView;
  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''} ${aiOpen ? 'ai-open' : ''} ${theme?.density === 'compact' ? 'compact-density' : ''} ${theme?.panelStyle === 'flat' ? 'panel-flat' : ''}`}>
      <AmbientWaves />
      <Header onOpenAi={() => setAiOpen((v) => !v)} onLogout={authRequired ? onLogout : null} /><Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
      <main className="dashboard"><Boundary resetKey={`${view}-${rev}`}><View /></Boundary></main>
      {loading && <div className="overlay"><div className="loading-bar-wrap"><div className="spinner" /> {loadingMsg}</div></div>}
      {toast && <div className="toast">{toast}</div>}
      <UploadModal />
      <AiInsightsPanel open={aiOpen} onOpen={() => setAiOpen(true)} onClose={() => setAiOpen(false)} />
    </div>
  );
}

export default function App() {
  const [route, setRoute] = useState(() => parseRoute(location.hash)); const [session, setSession] = useState(null);
  useEffect(() => { const h = () => setRoute(parseRoute(location.hash)); addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  useEffect(() => { api.session().then(setSession).catch(() => setSession({ admin: true, authRequired: false, offline: true })); }, [route.kind]);
  if (route.kind === 'v') return <PublicApp slug={route.id} />;
  if (!session) return <div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> Loading…</div></div></div>;
  if (!session.admin) return <Login onDone={() => api.session().then(setSession)} />;
  if (route.kind === 'landing') return <Suspense fallback={<div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> Loading…</div></div></div>}><LandingPage /></Suspense>;
  if (route.kind === 'preview') return <PublicApp previewId={route.id} />;
  return <AdminApp authRequired={!!session.authRequired} onLogout={async () => { await api.logout(); setSession(await api.session()); }} />;
}
