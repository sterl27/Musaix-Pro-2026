import type { Metadata } from 'next';
import Link from 'next/link';
import '@/components/landing/landing.css';

export const metadata: Metadata = {
  title: 'Front door concepts',
  robots: { index: false, follow: false },
};

const CONCEPTS = [
  { href: '/', tag: 'A', name: 'Signal', line: 'Waveforms on a 92 BPM kick behind the wordmark. Light, fast, live now on the preview home.' },
  { href: '/landing/b', tag: 'B', name: 'Obsidian', line: 'A liquid obsidian object in real-time 3D. It ripples on the beat and turns toward your pointer.' },
  { href: '/landing/c', tag: 'C', name: 'Studio host', line: 'A host that greets the artist. The caption types itself; the voice plays when you tap.' },
] as const;

/** A side-by-side picker for the front-door concepts while one is chosen. */
export default function LandingConcepts() {
  return (
    <main className="mx-landing" aria-labelledby="mx-pick-title">
      <div className="mx-landing-inner">
        <p className="mx-landing-kicker">
          <span className="mx-landing-dot" aria-hidden="true" />
          Front door concepts
        </p>
        <h1 id="mx-pick-title" className="mx-landing-tagline" style={{ marginTop: 0 }}>
          <em>Pick one.</em> Each opens full screen with its own Enter.
        </h1>
        <nav aria-label="Concepts" className="mx-pick">
          {CONCEPTS.map(concept => (
            <Link key={concept.href} href={concept.href}>
              <b>{concept.tag}</b>
              <strong>{concept.name}</strong>
              <span>{concept.line}</span>
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
