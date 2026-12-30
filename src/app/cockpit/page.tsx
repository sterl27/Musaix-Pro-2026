import type { Metadata } from 'next';
import Link from 'next/link';
import { GatewayFooter } from '@/components/gateway/shell';

export const metadata: Metadata = {
  title: 'Build status',
  description: 'Build status for MUSAIX Pro.',
  robots: { index: false, follow: false }
};

export default function CockpitPage() {
  return (
    <main className="bc-cockpit flex min-h-screen flex-col">
      <div className="flex flex-1 items-center justify-center px-6 py-12">
      <section className="max-w-3xl border p-8">
        <p className="bc-kicker">MUSAIX Pro v0.1</p>
        <h1 className="mt-4 break-words text-4xl font-black sm:text-5xl">Audioweaver cockpit is live.</h1>
        <p className="mt-4">Studio is the operating shell. Canvas remains locked to Reference → Prompt → Project → Export.</p>
        <div className="mt-7 flex flex-wrap gap-3">
          <Link href="/" className="inline-flex px-5 py-3 text-base font-bold">
            Back to MUSAIX Pro
          </Link>
          <Link href="/audio" className="inline-flex px-5 py-3 text-base font-bold">
            Open Audio
          </Link>
          <Link href="/studio" className="bc-primary-cta inline-flex px-5 py-3 text-base font-black tracking-widest">
            Open Studio
          </Link>
          <Link href="/canvas" className="inline-flex px-5 py-3 text-base font-black tracking-widest">
            Open Canvas
          </Link>
          <Link href="/research" className="inline-flex px-5 py-3 text-base font-black tracking-widest">
            Artist research
          </Link>
        </div>
      </section>
      </div>
      <GatewayFooter />
    </main>
  );
}
