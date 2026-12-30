import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Features',
  description: 'MUSAIX Pro — For musicians, producers, and creators. sterlai.com',
};

/** Rooms already listed on /home, with the same descriptions. */
const rooms = [
  { href: '/studio', name: 'Studio', line: 'The Audioweaver cockpit and a two-track recorder. Play, record, and export in the browser.' },
  { href: '/audio', name: 'Audio', line: 'Drop one song, save it, measure it, read the summary, and export the report. The player stays with you through Studio and Canvas.' },
  { href: '/canvas', name: 'Canvas', line: 'Reference, prompt, project, export. A locked path from a song to a production brief.' },
  { href: '/research', name: 'Research', line: 'Look up a public artist record and keep your own notes. This room does not write an analysis.' },
  { href: '/visualizer', name: 'Visualizer', line: 'Watch the microphone or a local file as bars, rings, and waves. Nothing is uploaded.' },
  { href: '/brief', name: 'Module One', line: 'Your brief. You write it. Nothing generates it.' },
] as const;

export default function FeaturesPage() {
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">MUSAIX Pro</p>
        <h1>Features</h1>
        <p className="bc-lede">For musicians, producers, and creators.</p>

        <div className="bc-section-head">
          <span className="bc-hairline" aria-hidden="true" />
          <h2 id="feature-overview">Feature Overview</h2>
          <span className="bc-hairline" aria-hidden="true" />
        </div>
        <ul className="bc-grid" aria-labelledby="feature-overview">
          <li>
            <Card className="bc-card">
              <svg className="bc-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
          <path d="M20 34.5V12.2c0-.7.5-1.3 1.2-1.4l14.2-2.6c.9-.2 1.8.5 1.8 1.4v5.2" />
          <path d="M21.2 16.4 37.2 13.5" />
          <ellipse cx="15.6" cy="35.2" rx="5.2" ry="4.1" transform="rotate(-18 15.6 35.2)" />
          <ellipse cx="32.6" cy="32.2" rx="5.2" ry="4.1" transform="rotate(-18 32.6 32.2)" />
          <path d="M37.2 14.8v17.2" />
        </svg>
              <h3>Create</h3>
              <p>Build your workspace.</p>
            </Card>
          </li>
          <li>
            <Card className="bc-card">
              <svg className="bc-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
          <path d="M24 6.5 41 15.2 24 23.9 7 15.2 24 6.5Z" />
          <path d="M7 23.2 24 31.9 41 23.2" />
          <path d="M7 30.6 24 39.3 41 30.6" />
        </svg>
              <h3>Organize</h3>
              <p>Keep projects in view.</p>
            </Card>
          </li>
          <li>
            <Card className="bc-card">
              <svg className="bc-icon" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" focusable="false">
          <path d="M12 7v34" />
          <path d="M24 7v34" />
          <path d="M36 7v34" />
          <rect x="7.5" y="16" width="9" height="7" rx="1.6" />
          <rect x="19.5" y="25" width="9" height="7" rx="1.6" />
          <rect x="31.5" y="13" width="9" height="7" rx="1.6" />
        </svg>
              <h3>Refine</h3>
              <p>Shape your process.</p>
            </Card>
          </li>
        </ul>

        <div className="bc-section-head">
          <span className="bc-hairline" aria-hidden="true" />
          <h2 id="rooms">Rooms</h2>
          <span className="bc-hairline" aria-hidden="true" />
        </div>
        <ul className="bc-grid" aria-labelledby="rooms">
          {rooms.map((room) => (
            <li key={room.href}>
              <Card className="bc-card">
                <h3>{room.name}</h3>
                <p>{room.line}</p>
                <Link className="bc-card-link" href={room.href}>
                  Open {room.name}
                </Link>
              </Card>
            </li>
          ))}
        </ul>

        <div className="bc-actions">
          <Button asChild className="bc-btn bc-btn-primary">
            <Link href="/get-started">Get Started</Link>
          </Button>
          <Button asChild variant="outline" className="bc-btn bc-btn-secondary">
            <Link href="/workflow">Workflow</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
