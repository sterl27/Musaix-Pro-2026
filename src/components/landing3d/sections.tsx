import type { CSSProperties } from 'react';
import { Reveal } from './reveal';

type Pillar = { n: string; name: string; tagline: string; color: string; points: string[] };

export const PILLARS: Pillar[] = [
  { n: '01', name: 'Creative Hub', tagline: 'Everything in one place.', color: '#a855f7', points: ['Unified workspace', 'All tools connected', 'Projects stay in context', 'Designed for flow'] },
  { n: '02', name: 'Artist Control', tagline: 'You decide. Always.', color: '#14b8a6', points: ['You lead every decision', 'Your taste, your judgment', 'AI supports your authorship', 'Full creative ownership'] },
  { n: '03', name: 'Specialist Tools', tagline: 'The right tool for the job.', color: '#3b82f6', points: ['Research and songwriting', 'Recording and production', 'Audio and visualization'] },
  { n: '04', name: 'Connected Workflow', tagline: 'Ideas flow. So does your work.', color: '#f97316', points: ['Move seamlessly between tools', 'Reusable components', 'From idea to export', 'Less friction'] },
  { n: '05', name: 'Creative Intelligence', tagline: 'AI that understands the process.', color: '#ec4899', points: ['Assistance that fits the moment', 'Context-aware suggestions', 'Aligned with your creative goals', 'Human intent comes first'] },
];

const STEPS = ['Ideas', 'Research', 'Create', 'Record', 'Develop', 'Visualize', 'Export'];
const STEP_COLORS = ['#a855f7', '#8b5cf6', '#3b82f6', '#14b8a6', '#f97316', '#f43f5e', '#ec4899'];

const CLOSING = [
  { label: 'Our Mission', color: '#14b8a6', body: 'Unify the tools artists use to create, develop, and produce music in one intelligent workspace, with the artist always in control.' },
  { label: 'Our Principle', color: '#a855f7', body: '“AI is the instrument, never the hand.”', quote: true },
  { label: 'Our Vision', color: '#ec4899', body: 'A more creative, open, and human future for music-making.' },
];

const tint = (color: string) => ({ '--l3d-tint': color }) as CSSProperties;

function Hub() {
  const r = 150;
  const nodes = PILLARS.map((p, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / PILLARS.length;
    return { ...p, x: 200 + r * Math.cos(a), y: 200 + r * Math.sin(a) };
  });
  return (
    <svg viewBox="0 0 400 400" className="l3d-hub" role="img" aria-label="The Musaix Pro hub, connected to its five pillars">
      <defs>
        <radialGradient id="l3d-hub-glow">
          <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="200" cy="200" r="110" fill="url(#l3d-hub-glow)" />
      {nodes.map((n) => (
        <line key={n.n} x1="200" y1="200" x2={n.x} y2={n.y} stroke={n.color} strokeWidth="2" strokeOpacity="0.8" />
      ))}
      <circle cx="200" cy="200" r="44" fill="#0d1224" stroke="#a78bfa" strokeWidth="2" />
      <text x="200" y="196" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="800" letterSpacing="2">MUSAIX</text>
      <text x="200" y="212" textAnchor="middle" fill="#c4b5fd" fontSize="12" fontWeight="800" letterSpacing="2">PRO</text>
      {nodes.map((n) => (
        <g key={n.n}>
          <circle cx={n.x} cy={n.y} r="22" fill="#0d1224" stroke={n.color} strokeWidth="2.5" />
          <text x={n.x} y={n.y + 5} textAnchor="middle" fill={n.color} fontSize="14" fontWeight="800">{n.n}</text>
        </g>
      ))}
    </svg>
  );
}

export function PillarsSection() {
  return (
    <section id="pillars" className="l3d-section" aria-labelledby="l3d-pillars-title">
      <div className="l3d-wrap">
        <Reveal className="l3d-head">
          <p className="l3d-eyebrow" style={tint('#c4b5fd')}>Musaix Pro</p>
          <h2 id="l3d-pillars-title" className="l3d-h2">The Five Pillars</h2>
          <p className="l3d-lede">A framework for an artist-first creative ecosystem.</p>
        </Reveal>
        <Reveal className="l3d-hub-wrap">
          <Hub />
        </Reveal>
        <div className="l3d-pillars">
          {PILLARS.map((p, i) => (
            <Reveal key={p.n} x={i % 2 === 0 ? -48 : 48} y={24}>
              <article className="l3d-pillar" data-flip={i % 2 ? 'true' : undefined} style={tint(p.color)}>
                <div aria-hidden="true" className="l3d-pillar-glow" />
                <div className="l3d-pillar-title">
                  <span className="l3d-pillar-n">{p.n}</span>
                  <h3 className="l3d-h3">{p.name}</h3>
                  <p className="l3d-pillar-tag">{p.tagline}</p>
                </div>
                <ul className="l3d-pillar-points">
                  {p.points.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PipelineSection() {
  return (
    <section className="l3d-section l3d-pipeline" aria-labelledby="l3d-pipeline-title">
      <div className="l3d-wrap">
        <Reveal className="l3d-head">
          <p className="l3d-eyebrow" style={tint('#f0abfc')}>From inspiration to completion</p>
          <h2 id="l3d-pipeline-title" className="l3d-h2">Seven steps. One continuous path.</h2>
        </Reveal>
        <Reveal className="l3d-steps-wrap" y={0}>
          <span aria-hidden="true" className="l3d-steps-line" />
          <ol className="l3d-steps" aria-label="The seven steps">
            {STEPS.map((s, i) => (
              <li key={s} className="l3d-step" style={{ ...tint(STEP_COLORS[i]), '--l3d-step': i } as CSSProperties}>
                <span className="l3d-step-n" aria-hidden="true">{i + 1}</span>
                <span className="l3d-step-name">{s}</span>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}

export function ClosingSection({ children }: { children?: React.ReactNode }) {
  return (
    <footer className="l3d-closing">
      <div className="l3d-wrap">
        <div className="l3d-closing-grid">
          {CLOSING.map((c, i) => (
            <Reveal key={c.label} delay={i * 0.12}>
              <div className="l3d-closing-card" style={tint(c.color)}>
                <p className="l3d-closing-label">{c.label}</p>
                <p className="l3d-closing-body" data-quote={c.quote ? 'true' : undefined}>{c.body}</p>
              </div>
            </Reveal>
          ))}
        </div>
        {children}
        <p className="l3d-signoff">Musaix Pro · Human creativity leads. AI amplifies.</p>
      </div>
    </footer>
  );
}
