import { useEffect, useState } from 'react';

interface SplashScreenProps {
  /** Total time before fading out (ms) */
  durationMs?: number;
  onFinished: () => void;
}

export function SplashScreen({ durationMs = 2400, onFinished }: SplashScreenProps) {
  const [phase, setPhase] = useState<'enter' | 'exit'>('enter');

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => {
      setPhase('exit');
    }, durationMs);

    const doneTimer = window.setTimeout(() => {
      onFinished();
    }, durationMs + 520);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [durationMs, onFinished]);

  return (
    <div
      className={`splash-screen ${phase === 'exit' ? 'splash-exit' : ''}`}
      role="status"
      aria-live="polite"
      aria-label="Loading Akino Ink"
    >
      <div className="splash-ambient" aria-hidden="true" />
      <div className="splash-content">
        <div className="splash-logo-wrap">
          <img
            src="/brand/akino-logo.png"
            alt="Akino Engineering"
            className="splash-logo"
          />
        </div>

        <div className="splash-titles">
          <h1 className="splash-app-name">Akino Ink</h1>
          <p className="splash-tagline">An Akino Engineering Product</p>
        </div>

        <div className="splash-progress" aria-hidden="true">
          <div
            className="splash-progress-bar"
            style={{ animationDuration: `${durationMs}ms` }}
          />
        </div>

        <p className="splash-sub">Preparing PDF Sign &amp; Stamp Studio…</p>
      </div>
    </div>
  );
}
