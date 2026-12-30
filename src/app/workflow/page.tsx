import type { Metadata } from 'next';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export const metadata: Metadata = {
  title: 'Workflow',
  description: 'MUSAIX Pro — For musicians, producers, and creators. sterlai.com',
};

/** The seven steps from the Musaix Pro front door. */
const steps = ['Ideas', 'Research', 'Create', 'Record', 'Develop', 'Visualize', 'Export'];

/** Canvas keeps this locked path. */
const canvasPath = ['Reference', 'Prompt', 'Project', 'Export'];

export default function WorkflowPage() {
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">MUSAIX Pro</p>
        <h1>Workflow</h1>
        <p className="bc-lede">Seven steps. One continuous path.</p>

        <div className="bc-section-head">
          <span className="bc-hairline" aria-hidden="true" />
          <h2 id="seven-steps">From inspiration to completion</h2>
          <span className="bc-hairline" aria-hidden="true" />
        </div>
        <ol className="bc-steps" aria-labelledby="seven-steps">
          {steps.map((step, i) => (
            <li key={step} className="bc-step">
              <span className="bc-step-n" aria-hidden="true">{i + 1}</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <div className="bc-section-head">
          <span className="bc-hairline" aria-hidden="true" />
          <h2 id="canvas-path">Canvas</h2>
          <span className="bc-hairline" aria-hidden="true" />
        </div>
        <ul className="bc-grid bc-grid-4" aria-labelledby="canvas-path">
          {canvasPath.map((step, i) => (
            <li key={step}>
              <Card className="bc-card">
                <span className="bc-index">{String(i + 1).padStart(2, '0')}</span>
                <h3>{step}</h3>
              </Card>
            </li>
          ))}
        </ul>
        <p className="bc-note">Canvas remains locked to Reference → Prompt → Project → Export.</p>

        <div className="bc-actions">
          <Button asChild className="bc-btn bc-btn-primary">
            <Link href="/get-started">Get Started</Link>
          </Button>
          <Button asChild variant="outline" className="bc-btn bc-btn-secondary">
            <Link href="/canvas">Open Canvas</Link>
          </Button>
        </div>
      </div>
    </main>
  );
}
