import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Architecture',
  description: 'The rooms in MUSAIX Pro and the services behind them: accounts, storage, audio measurement, and AI providers.'
};

const rooms = [
  { href: '/studio', name: 'Studio', line: 'The Audioweaver cockpit and a two-track recorder. Play, record, and export in the browser.' },
  { href: '/audio', name: 'Audio', line: 'Drop one song, save it, measure it, read the summary, and export the report.' },
  { href: '/canvas', name: 'Canvas', line: 'Reference, prompt, project, export. A locked path from a song to a production brief.' },
  { href: '/research', name: 'Research', line: 'Look up a public artist record from MusicBrainz, English Wikipedia, or Wikidata. This room does not write an analysis.' },
  { href: '/visualizer', name: 'Visualizer', line: 'Watch the microphone or a local file as bars, rings, and waves. Nothing is uploaded.' },
  { href: '/brief', name: 'Module One', line: 'Your brief. You write it. Nothing generates it. Sign in to open it.' }
];

const services = [
  { name: 'Accounts and saved work', line: 'Supabase handles sign-in and stores saved briefs, Canvas work, lyric reports, and the private audio library.' },
  { name: 'Audio measurement', line: 'Saved tracks are measured by the audio service configured for this app. A summary only interprets those measurements.' },
  { name: 'AI providers', line: 'Canvas prompts and audio summaries use the configured provider: Vercel AI Gateway, Google Gemini, or OpenAI.' },
  { name: 'Google Drive', line: 'An optional connection that uses only the drive.file permission, limited to files the app creates or that you open with it.' },
  { name: 'Suno player', line: 'Plays public songs from the S73RL library on Suno.' }
];

export default function ArchitecturePage() {
  return (
    <main className="bc-page">
      <div className="bc-page-inner">
        <p className="bc-kicker">MUSAIX Pro</p>
        <h1>Architecture</h1>
        <p className="bc-lede">The rooms in MUSAIX Pro and the services behind them.</p>

        <h2 className="mt-10 text-xl font-semibold">Rooms</h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {rooms.map(room => (
            <li key={room.href} className="rounded-xl border border-border p-4">
              <Link href={room.href} className="font-semibold underline-offset-4 hover:underline">
                {room.name}
              </Link>
              <p className="mt-1 text-muted-foreground">{room.line}</p>
            </li>
          ))}
        </ul>

        <h2 className="mt-10 text-xl font-semibold">Services</h2>
        <ul className="mt-4 grid gap-3 md:grid-cols-2">
          {services.map(service => (
            <li key={service.name} className="rounded-xl border border-border p-4">
              <p className="font-semibold">{service.name}</p>
              <p className="mt-1 text-muted-foreground">{service.line}</p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
