import React, { useEffect, useRef, useState } from 'react';
import { Lock, Eye, LogOut } from 'lucide-react';
import Canvas from './components/canvas/Canvas';
import FilterBar from './components/explorer/FilterBar';
import { ExportMenu } from './components/Header';
import { ThemeToggle, useAppearance } from './components/common/ThemeToggle';
import AmbientWaves from './components/common/AmbientWaves';
import { useDatasetStore } from './state/datasetStore';
import { useSessionStore } from './state/sessionStore';
import { api } from './engine/api';
import { isBiometricSupported, isBiometricEnabled, setBiometricEnabled, promptBiometricUnlock } from './engine/biometrics';
import { initPushSync } from './engine/pushSync';

const VS_CACHE_KEY = 'dash.viewerSession';
const readCachedVS = () => { try { const r = localStorage.getItem(VS_CACHE_KEY); return r ? JSON.parse(r) : null; } catch { return null; } };
const writeCachedVS = (vs) => { try { if (vs?.authenticated) localStorage.setItem(VS_CACHE_KEY, JSON.stringify(vs)); else localStorage.removeItem(VS_CACHE_KEY); } catch {} };

/** Sign-in for the admin side; also lists the published views, which need no sign-in. */
export function Login({ onDone }) {
  const [pw, setPw] = useState(''); const [code, setCode] = useState(''); const [challenge, setChallenge] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [views, setViews] = useState([]);
  useEffect(() => { api.listPublic().then(setViews).catch(() => {}); }, []);
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      if (challenge) {
        await api.verifyMfa(challenge, code);
        onDone();
      } else {
        const r = await api.login(pw);
        if (r?.mfaRequired) { setChallenge(r.challengeToken); setCode(''); }
        else onDone();
      }
    } catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="auth-stage">
      <AmbientWaves />
      <div className="auth-ambient" aria-hidden="true" />
      <div className="login-card glass-panel">
        <div className="auth-brand">
          <img src="/blue_angels.png" alt="Logo" className="auth-crest" />
          <div>
            <h2>Sales dashboards</h2>
            <p className="hint">Modern Trade Performance Suite</p>
          </div>
        </div>
        {views.length > 0 && <><h3 className="sub">Published views</h3><div className="pub-list">{views.map((v) => <a key={v.id} href={`#/v/${v.slug}`}><b>{v.name}</b>{v.description && <small>{v.description}</small>}</a>)}</div></>}
        <form onSubmit={go}>
          <h3 className="sub"><Lock size={14} /> {challenge ? 'Two-factor authentication' : 'Admin sign-in'}</h3>
          {!challenge ? (
            <input type="password" autoFocus autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          ) : (
            <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus placeholder="6-digit authenticator code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} />
          )}
          {err && <p className="err-inline">{err}</p>}
          <button className="btn-primary" disabled={busy || (challenge ? code.length !== 6 : !pw)}>{busy ? 'Verifying…' : challenge ? 'Verify code' : 'Sign in'}</button>
          {challenge && <button type="button" className="link-btn" onClick={() => { setChallenge(''); setCode(''); setErr(''); }}>Back to password</button>}
        </form>
      </div>
    </div>
  );
}

/** Viewer sign-in for protected public views (username + password only, no 2FA). */
export function ViewerLogin({ onDone }) {
  const [username, setUsername] = useState(''); const [pw, setPw] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { await api.viewerLogin(username, pw); onDone(); }
    catch (x) { setErr(x.message); }
    finally { setBusy(false); }
  };
  return (
    <div className="auth-stage">
      <AmbientWaves />
      <div className="auth-ambient" aria-hidden="true" />
      <div className="login-card glass-panel">
        <div className="auth-brand">
          <img src="/blue_angels.png" alt="Logo" className="auth-crest" />
          <div>
            <h2>View sign-in</h2>
            <p className="hint">Sign in to access shared performance reports</p>
          </div>
        </div>
        <form onSubmit={go}>
          <h3 className="sub"><Lock size={14} /> Enter your credentials</h3>
          <input type="text" autoFocus autoComplete="username" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
          <input type="password" autoComplete="current-password" placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <p className="err-inline">{err}</p>}
          <button className="btn-primary" disabled={busy || !username.trim() || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}

/** What viewers see: pages, filters and visualisations. No settings, no uploads, no editing. */
export default function PublicApp({ slug, previewId }) {
  const { loadPublic, dataset, loading, loadingMsg, error, config, publicView, offlineCachedAt } = useDatasetStore(); const toast = useSessionStore((s) => s.toast);
  const [vSession, setVSession] = useState(() => (previewId ? { authenticated: true, viewerAuthRequired: false, username: null } : readCachedVS()));
  const [pubViews, setPubViews] = useState([]);
  const [bioLocked, setBioLocked] = useState(() => !previewId && isBiometricSupported() && !!readCachedVS()?.authenticated);
  const bioPrompting = useRef(false);
  const runBiometric = () => {
    if (bioPrompting.current) return;
    bioPrompting.current = true;
    promptBiometricUnlock('Unlock Sales Dashboard').then((ok) => {
      bioPrompting.current = false;
      if (ok) setBioLocked(false);
    });
  };
  useEffect(() => {
    if (bioLocked) runBiometric();
  }, [bioLocked]);
  useEffect(() => {
    if (previewId) { loadPublic({ slug, previewId }); return; }
    const cached = readCachedVS();
    if (cached?.authenticated) loadPublic({ slug, previewId });
    api.viewerSession().then((vs) => {
      setVSession(vs);
      writeCachedVS(vs);
      if (vs.authenticated) {
        if (!cached?.authenticated) loadPublic({ slug, previewId });
        api.listPublic().then(setPubViews).catch(() => {});
      }
    }).catch(() => {
      if (!cached?.authenticated) {
        const fallback = { authenticated: true, viewerAuthRequired: false, username: null };
        setVSession(fallback);
        loadPublic({ slug, previewId });
      }
    });
  }, [slug, previewId, loadPublic]);
  useEffect(() => {
    if (!vSession?.authenticated) return;
    initPushSync(() => loadPublic({ slug, previewId }));
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadPublic({ slug, previewId });
        if (!previewId && isBiometricSupported() && !bioPrompting.current) setBioLocked(true);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [slug, previewId, vSession?.authenticated, loadPublic]);
  useEffect(() => {
    const aid = publicView?.activityId;
    if (!aid) return;
    let activeMs = 0;
    let visibleSince = document.visibilityState === 'visible' ? Date.now() : null;
    const flush = () => {
      if (visibleSince != null) { activeMs += Date.now() - visibleSince; visibleSince = Date.now(); }
      if (activeMs > 0) api.viewerHeartbeat(aid, activeMs);
    };
    const onVis = () => {
      if (document.visibilityState === 'hidden') flush();
      else visibleSince = Date.now();
    };
    const iv = setInterval(flush, 15_000);
    document.addEventListener('visibilitychange', onVis);
    addEventListener('pagehide', flush);
    return () => { clearInterval(iv); document.removeEventListener('visibilitychange', onVis); removeEventListener('pagehide', flush); flush(); };
  }, [publicView?.activityId]);
  useAppearance();
  if (!vSession) return <div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> Checking access…</div></div></div>;
  if (vSession.viewerAuthRequired && !vSession.authenticated) {
    return <ViewerLogin onDone={() => api.viewerSession().then((vs) => { setVSession(vs); writeCachedVS(vs); if (vs.authenticated) { if (isBiometricSupported()) setBiometricEnabled(true); loadPublic({ slug, previewId }); api.listPublic().then(setPubViews).catch(() => {}); } })} />;
  }
  if (bioLocked) {
    return (
      <div className="center-screen">
        <div className="panel" style={{ maxWidth: 340, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center' }}>
          <img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" />
          <h2 style={{ margin: 0, fontSize: 18 }}>Dashboard Locked</h2>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>Verify with fingerprint or face unlock to continue.</p>
          <button className="btn primary" style={{ width: '100%' }} onClick={runBiometric}>Unlock with Biometrics</button>
          <button className="btn" style={{ width: '100%' }} onClick={() => { setBioLocked(false); setBiometricEnabled(false); writeCachedVS(null); setVSession({ authenticated: false, viewerAuthRequired: true, username: null }); }}>Use Password</button>
        </div>
      </div>
    );
  }
  const opt = publicView?.spec?.options || {};
  if (error) return <div className="center-screen"><div className="panel err-panel"><h2>This view is not available</h2><p>{error}</p><a className="link-btn" href="#/">Back to the start</a></div></div>;
  if (!dataset || !publicView || loading) return <div className="center-screen"><div className="loading-screen-brand"><img src="/blue_angels.jpeg" alt="Logo" className="loading-logo" /><div className="loading-bar-wrap"><div className="spinner" /> {loadingMsg}</div></div></div>;
  const th = config.theme;
  return (
    <div className={`app-shell public ${th?.density === 'compact' ? 'compact-density' : ''} ${th?.panelStyle === 'flat' ? 'panel-flat' : ''}`}>
      <AmbientWaves />
      {previewId && !publicView.published && <div className="preview-banner"><Eye size={14} /> Draft preview. Viewers cannot open this view until you publish it.</div>}
      {offlineCachedAt && <div className="preview-banner">Offline — showing cached data from {new Date(offlineCachedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</div>}
      <header className="pub-top">
        <div className="pub-title">
          {opt.showTitle !== false && <h1>{config.title}</h1>}
          {!previewId && pubViews.length > 1 ? (
            <select className="view-switcher" value={publicView.slug} onChange={(e) => { location.hash = `#/v/${encodeURIComponent(e.target.value)}`; }} style={{ fontSize: 12, padding: '3px 8px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface-2)', color: 'var(--text)' }}>
              {pubViews.map((v) => <option key={v.id} value={v.slug}>{v.name}</option>)}
            </select>
          ) : <span className="hint">{publicView.name}</span>}
        </div>
        <div className="top-actions">{opt.allowExport && <ExportMenu />}<ThemeToggle />{vSession.username && <button className="action-btn" title={`Signed in as ${vSession.username} — Sign out`} onClick={async () => { await api.viewerLogout(); setVSession({ viewerAuthRequired: true, authenticated: false, username: null }); }}><LogOut size={16} /></button>}</div>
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
