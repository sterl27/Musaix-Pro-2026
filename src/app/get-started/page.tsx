import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Get Started',
  description: 'Open the MUSAIX Pro workspace, create an account, or sign in to start Module One, your brief.',
};

export default function GetStartedPage() {
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">MUSAIX Pro</p>
        <h1>Get Started</h1>
        <p className="bc-lede">For musicians, producers, and creators.</p>

        <ul className="bc-grid bc-grid-2" style={{ marginTop: 40 }}>
          <li>
            <Card className="bc-card">
              <h3>Open the workspace</h3>
              <p>Studio, Audio, Canvas, Research, and Visualizer are open.</p>
              <Link className="bc-card-link" href="/home">Go to Home</Link>
            </Card>
          </li>
          <li>
            <Card className="bc-card">
              <h3>Create an account</h3>
              <p>Module One is waiting once you are in. You write it. Nothing generates it.</p>
              <Link className="bc-card-link" href="/sign-up?next=/brief">Get early access</Link>
            </Card>
          </li>
          <li>
            <Card className="bc-card">
              <h3>Already have an account</h3>
              <p>Module One is the first room after you are in.</p>
              <Link className="bc-card-link" href="/sign-in?next=/brief">Sign in</Link>
            </Card>
          </li>
          <li>
            <Card className="bc-card">
              <h3>See the features</h3>
              <p>Create, Organize, and Refine.</p>
              <Link className="bc-card-link" href="/features">Explore Features</Link>
            </Card>
          </li>
        </ul>

        <div className="bc-actions">
          <Button asChild className="bc-btn bc-btn-primary">
            <Link href="/home">Go to Home</Link>
          </Button>
          <Button asChild variant="outline" className="bc-btn bc-btn-secondary">
            <Link href="/workflow">Workflow</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
