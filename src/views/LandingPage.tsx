import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useDashboardStore } from '../state/dashboardStore';
import { isWebGLAvailable } from '../lib/webgl';
import { useStoryScroll } from '../story/useStoryScroll';
import { HERO, STACK_SECTION, STORY_SECTION, FEATURES_SECTION, DASHBOARD_SECTION } from '../content';
import { Nav } from '../ui/Nav';
import { Section } from '../ui/Section';
import { Button } from '../ui/Button';
import { PartLabels } from '../ui/PartLabels';
import { Footer } from '../ui/Footer';
import { Fallback } from '../ui/Fallback';
import '../styles/tokens.css';
import '../styles/global.css';

const Scene = lazy(() => import('../scene/Scene'));

export default function LandingPage() {
  const setView = useDashboardStore((s) => s.setView);
  const [fontsReady, setFontsReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const storyRef = useRef<HTMLDivElement>(null);

  const { pose, sectionRef, progress } = useStoryScroll();

  useEffect(() => {
    const handleFonts = async () => {
      if (document.fonts) {
        await document.fonts.ready;
      }
      setFontsReady(true);
      // Refresh ScrollTrigger after fonts load so layout metrics are correct.
      setTimeout(() => {
        ScrollTrigger.refresh();
      }, 0);
    };
    handleFonts();
  }, []);

  useEffect(() => {
    setSceneReady(true);
  }, []);

  const webglAvailable = isWebGLAvailable();
  return (
    <div className="landing-page" style={{ minHeight: '100vh', background: 'var(--color-bg)' }}>
      <Nav onDashboardClick={() => setView('dashboard')} />

      {/* Hero */}
      <section style={{ padding: '80px 0 60px', background: 'var(--color-bg)' }}>
        <div className="container">
          <div style={{ maxWidth: 700, margin: '0 auto', textAlign: 'center' }}>
            <span className="kicker" style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '6px 12px',
              borderRadius: 999,
              background: 'rgba(201, 154, 33, 0.12)',
              color: '#c99a21',
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              marginBottom: 16,
            }} aria-hidden="true">{HERO.kicker}</span>
            <h1 style={{ fontSize: 'clamp(2rem, 5vw, 3.5rem)', lineHeight: 1.12, fontWeight: 700, margin: '0 0 16px' }}>
              {HERO.title}
            </h1>
            <p style={{ fontSize: 16, lineHeight: 1.7, color: 'var(--color-text-soft)', maxWidth: 560, margin: '0 auto 32px' }}>
              {HERO.body}
            </p>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Button variant="primary" onClick={() => setView('dashboard')}>
                {HERO.primary}
              </Button>
              <Button variant="outline" onClick={() => setView('ai')}>
                {HERO.secondary}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* The Stack — 3D scene */}
      <Section kicker="The Stack" title={STACK_SECTION.title} description={STACK_SECTION.subtitle} id="the-stack">
        <div className="container">
          <p style={{ color: 'var(--color-text-muted)', textAlign: 'center', marginBottom: 32, fontSize: 15 }}>
            {STACK_SECTION.intro}
          </p>
          <div ref={sectionRef} className="story-section" style={{ position: 'relative' }}>
            <Suspense fallback={<Fallback />}>
              {webglAvailable && fontsReady && sceneReady ? (
                <div className="scene-container" style={{ width: '100%', height: '100%' }}>
                  <Scene progress={progress} />
                </div>
              ) : (
                <Fallback />
              )}
            </Suspense>
          </div>
          <PartLabels />
        </div>
      </Section>

      {/* The Story — scroll-driven zones */}
      <Section kicker="The Story" title={STORY_SECTION.title} description={STORY_SECTION.subtitle} id="the-story">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
            {STORY_SECTION.zones.map((zone) => (
              <div key={zone.pose} className="story-zone" style={{
                padding: '24px 20px',
                borderRadius: 12,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
              }}>
                <span style={{
                  display: 'inline-block',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: '#c99a21',
                  marginBottom: 10,
                }}>{zone.label}</span>
                <h3 style={{ fontSize: 16, margin: '0 0 8px', color: 'var(--color-text)' }}>{zone.heading}</h3>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-soft)', margin: 0 }}>{zone.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Features */}
      <Section kicker="Features" title={FEATURES_SECTION.title} description={FEATURES_SECTION.subtitle} id="features">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            {FEATURES_SECTION.items.map((item) => (
              <div key={item.title} className="feature-card" style={{
                padding: '24px 22px',
                borderRadius: 12,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
              }}>
                <h3 style={{ fontSize: 15, margin: '0 0 10px', color: 'var(--color-text)' }}>{item.title}</h3>
                <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-soft)', margin: 0 }}>{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Dashboard CTA */}
      <Section kicker="Open the Dashboard" title={DASHBOARD_SECTION.title} description={DASHBOARD_SECTION.body} id="dashboard">
        <div className="container" style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 24 }}>
            <Button variant="primary" onClick={() => setView('dashboard')} style={{ width: 'auto' }}>
              {DASHBOARD_SECTION.primary}
            </Button>
            <Button variant="outline" onClick={() => setView('ai')} style={{ width: 'auto' }}>
              {DASHBOARD_SECTION.secondary}
            </Button>
          </div>
        </div>
      </Section>

      <Footer />
    </div>
  );
}
