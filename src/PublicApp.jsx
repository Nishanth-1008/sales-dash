import React, { useEffect, useState } from 'react';
import { Lock, Eye } from 'lucide-react';
import Canvas from './components/canvas/Canvas';
import FilterBar from './components/explorer/FilterBar';
import { ExportMenu } from './components/Header';
import { ThemeToggle, useAppearance } from './components/common/ThemeToggle';
import { useDatasetStore } from './state/datasetStore';
import { useSessionStore } from './state/sessionStore';
import { api } from './engine/api';

/** Sign-in for the admin side; also lists the published views, which need no sign-in. */
export function Login({ onDone }) {
  const [pw, setPw] = useState(''); const [err, setErr] = useState(''); const [views, setViews] = useState([]);
  useEffect(() => { api.listPublic().then(setViews).catch(() => {}); }, []);
  const go = async (e) => { e.preventDefault(); try { await api.login(pw); onDone(); } catch (x) { setErr(x.message); } };
  return (
    <div className="center-screen"><div className="login-card panel">
      <h2>Sales dashboards</h2>
      {views.length > 0 && <><h3 className="sub">Published views</h3><div className="pub-list">{views.map((v) => <a key={v.id} href={`#/v/${v.slug}`}><b>{v.name}</b>{v.description && <small>{v.description}</small>}</a>)}</div></>}
      <form onSubmit={go}><h3 className="sub"><Lock size={14} /> Admin sign-in</h3><input type="password" autoFocus placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />{err && <p className="err-inline">{err}</p>}<button className="btn-primary" disabled={!pw}>Sign in</button></form>
    </div></div>
  );
}

/** What viewers see: pages, filters and visualisations. No settings, no uploads, no editing. */
export default function PublicApp({ slug, previewId }) {
  const { loadPublic, dataset, loading, loadingMsg, error, config, publicView } = useDatasetStore(); const toast = useSessionStore((s) => s.toast);
  useEffect(() => { loadPublic({ slug, previewId }); }, [slug, previewId, loadPublic]);
  useAppearance();
  const opt = publicView?.spec?.options || {};
  if (error) return <div className="center-screen"><div className="panel err-panel"><h2>This view is not available</h2><p>{error}</p><a className="link-btn" href="#/">Back to the start</a></div></div>;
  if (!dataset || !publicView || loading) return <div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> {loadingMsg}</div></div></div>;
  const th = config.theme;
  return (
    <div className={`app-shell public ${th?.density === 'compact' ? 'compact-density' : ''} ${th?.panelStyle === 'flat' ? 'panel-flat' : ''}`}>
      {previewId && !publicView.published && <div className="preview-banner"><Eye size={14} /> Draft preview. Viewers cannot open this view until you publish it.</div>}
      <header className="pub-top">
        <div className="pub-title">{opt.showTitle !== false && <h1>{config.title}</h1>}<span className="hint">{publicView.name}</span></div>
        <div className="top-actions">{opt.allowExport && <ExportMenu />}<ThemeToggle /></div>
      </header>
      <main className="pub-main">
        {opt.showFilterBar !== false && config.filters.length > 0 && <FilterBar readOnly />}
        <Canvas readOnly />
        <footer className="pub-foot">Data: {dataset.fileName} · view updated {new Date(publicView.updatedAt).toLocaleDateString([], { dateStyle: 'medium' })}</footer>
      </main>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
