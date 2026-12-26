import Link from 'next/link';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';

/** One layout for the not-found and error screens, so a dead end still looks like Musaix Pro. */
export function StatusPage({ code, title, children, actions }: { code: string; title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-2xl flex-col items-start justify-center gap-5 px-6 py-24">
      <p className="rounded-full border border-primary/40 px-3 py-1 text-xs font-bold tracking-[0.3em] text-primary uppercase">{code}</p>
      <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">{title}</h1>
      <div className="max-w-xl text-lg leading-relaxed text-muted-foreground">{children}</div>
      <div className="flex flex-wrap gap-3 pt-2">
        {actions}
        <Button asChild variant="outline" size="lg">
          <Link href="/home">Go to the home page</Link>
        </Button>
      </div>
    </main>
  );
}
