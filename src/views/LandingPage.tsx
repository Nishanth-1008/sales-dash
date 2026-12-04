import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useDashboardStore } from '../state/dashboardStore';
import { isWebGLAvailable } from '../lib/webgl';
import { useStoryScroll } from '../story/useStoryScroll';
import { isReducedMotion } from '../lib/prefs';
import { HERO, STACK_SECTION, STORY_SECTION, FEATURES_SECTION, DASHBOARD_SECTION } from '../content';
import { Nav } from '../ui/Nav';
import { Section } from '../ui/Section';
import { Button } from '../ui/Button';
import { PartLabels } from '../ui/PartLabels';
import { Footer } from '../ui/Footer';
import { Fallback } from '../ui/Fallback';
import '../styles/tokens.css';
import '../styles/global.css';

// Guard against environments without matchMedia (e.g. jsdom).
if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
  gsap.registerPlugin(ScrollTrigger);
}

const Scene = lazy(() => import('../scene/Scene'));

export default function LandingPage() {
  const setView = useDashboardStore((s) => s.setView);
  const goTo = (v: string) => {
    setView(v);
    if (/^#\/?landing/.test(window.location.hash)) window.location.hash = '';
  };

  const [fontsReady, setFontsReady] = useState(false);
  const [sceneReady, setSceneReady] = useState(false);
  const [time, setTime] = useState(0);
  const storyRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const { pose, zone, sectionRef, progress } = useStoryScroll();

  // Animation clock for the 3D scene.
  useEffect(() => {
    if (isReducedMotion()) return;
    const raf = () => {
      setTime((t) => t + 0.016);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
    return () => {};
  }, []);

  // GSAP hero + stagger reveal on mount.
  useEffect(() => {
    const ctx = gsap.context(() => {
      // Hero entrance.
      gsap.from('.lp-hero-kicker', {
        y: 20, opacity: 0, duration: 0.8, ease: 'power3.out',
      });
      gsap.from('.lp-hero-title', {
        y: 30, opacity: 0, duration: 0.9, ease: 'power3.out', delay: 0.15,
      });
      gsap.from('.lp-hero-body', {
        y: 20, opacity: 0, duration: 0.8, ease: 'power3.out', delay: 0.3,
      });
      gsap.from('.lp-hero-cta', {
        y: 20, opacity: 0, duration: 0.6, ease: 'power3.out', delay: 0.45, stagger: 0.12,
      });

      // Scroll-triggered reveals for section headings & cards.
      gsap.utils.toArray('.lp-reveal').forEach((el) => {
        gsap.from(el as HTMLElement, {
          y: 40, opacity: 0, duration: 0.9, ease: 'power3.out',
          scrollTrigger: { trigger: el as HTMLElement, start: 'top 85%', toggleActions: 'play none none reverse' },
        });
      });
    }, rootRef);

    // Fonts ready → refresh ScrollTrigger so layout metrics are correct.
    const handleFonts = async () => {
      if (document.fonts) {
        await document.fonts.ready;
      }
      setFontsReady(true);
      setTimeout(() => {
        ScrollTrigger.refresh();
      }, 0);
    };
    handleFonts();

    return () => ctx.revert();
  }, []);

  useEffect(() => {
    setSceneReady(true);
  }, []);

  const webglAvailable = isWebGLAvailable();

  return (
    <div ref={rootRef} className="landing-page" style={{ minHeight: '100vh', background: 'var(--color-bg)' }}>
      <Nav onDashboardClick={() => goTo('dashboard')} />

      {/* Hero */}
      <section style={{ padding: '90px 0 70px', background: 'var(--color-bg)' }}>
        <div className="container">
          <div style={{ maxWidth: 720, margin: '0 auto', textAlign: 'center' }}>
            <span
              className="kicker lp-hero-kicker"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 14px',
                borderRadius: 999,
                background: 'rgba(201, 154, 33, 0.12)',
                color: '#c99a21',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                marginBottom: 20,
              }}
              aria-hidden="true"
            >
              {HERO.kicker}
            </span>
            <h1 className="lp-hero-title" style={{ fontSize: 'clamp(2.2rem, 6vw, 4rem)', lineHeight: 1.1, fontWeight: 800, margin: '0 0 20px', letterSpacing: '-0.02em' }}>
              {HERO.title}
            </h1>
            <p className="lp-hero-body" style={{ fontSize: 17, lineHeight: 1.8, color: 'var(--color-text-soft)', maxWidth: 620, margin: '0 auto 36px' }}>
              {HERO.body}
            </p>
            <div className="lp-hero-cta" style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
              <Button variant="primary" onClick={() => goTo('dashboard')}>
                {HERO.primary}
              </Button>
              <Button variant="outline" onClick={() => goTo('ai')}>
                {HERO.secondary}
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* The Stack — 3D scene */}
      <Section kicker="The Stack" title={STACK_SECTION.title} description={STACK_SECTION.subtitle} id="the-stack" className="lp-reveal">
        <div className="container">
          <p style={{ color: 'var(--color-text-muted)', textAlign: 'center', marginBottom: 40, fontSize: 15 }}>
            {STACK_SECTION.intro}
          </p>
          <div ref={sectionRef} className="story-section" style={{ position: 'relative', height: '70vh', minHeight: 500, width: '100%' }}>
            <Suspense fallback={<Fallback />}>
              {webglAvailable && fontsReady && sceneReady ? (
                <div className="scene-container" style={{ width: '100%', height: '100%' }}>
                  <Scene progress={progress} zone={zone} time={time} />
                </div>
              ) : (
                <Fallback />
              )}
            </Suspense>
          </div>
          <PartLabels className="lp-reveal" />
        </div>
      </Section>

      {/* The Story — scroll-driven zones */}
      <Section kicker="The Story" title={STORY_SECTION.title} description={STORY_SECTION.subtitle} id="the-story" className="lp-reveal">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 24 }}>
            {STORY_SECTION.zones.map((zoneItem, i) => (
              <div key={zoneItem.pose} className="story-zone lp-reveal" style={{
                padding: '26px 22px',
                borderRadius: 14,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                transition: 'transform 0.4s ease, border-color 0.3s ease',
              }}>
                <span style={{
                  display: 'inline-block',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  color: '#c99a21',
                  marginBottom: 12,
                }}>{zoneItem.label}</span>
                <h3 style={{ fontSize: 17, margin: '0 0 10px', color: 'var(--color-text)' }}>{zoneItem.heading}</h3>
                <p style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--color-text-soft)', margin: 0 }}>{zoneItem.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Features */}
      <Section kicker="Features" title={FEATURES_SECTION.title} description={FEATURES_SECTION.subtitle} id="features" className="lp-reveal">
        <div className="container">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 20 }}>
            {FEATURES_SECTION.items.map((item, i) => (
              <div key={item.title} className="feature-card lp-reveal" style={{
                padding: '28px 24px',
                borderRadius: 14,
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                transition: 'transform 0.4s ease, border-color 0.3s ease',
              }}>
                <h3 style={{ fontSize: 16, margin: '0 0 12px', color: 'var(--color-text)' }}>{item.title}</h3>
                <p style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--color-text-soft)', margin: 0 }}>{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </Section>

      {/* Dashboard CTA */}
      <Section kicker="Open the Dashboard" title={DASHBOARD_SECTION.title} description={DASHBOARD_SECTION.body} id="dashboard" className="lp-reveal">
        <div className="container" style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center' }}>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginTop: 28 }}>
            <Button variant="primary" onClick={() => goTo('dashboard')} style={{ width: 'auto' }}>
              {DASHBOARD_SECTION.primary}
            </Button>
            <Button variant="outline" onClick={() => goTo('ai')} style={{ width: 'auto' }}>
              {DASHBOARD_SECTION.secondary}
            </Button>
          </div>
        </div>
      </Section>

      <Footer />
    </div>
  );
}
