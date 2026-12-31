'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { signOut } from '@/lib/auth/actions';
import { APP_HOME_PATH, isLandingRoute } from '@/lib/auth/paths';
import { createClient } from '@/lib/supabase/client';
import { cn } from '@/lib/utils';

/** The one navigation every page shares. Keep it in sync with the rooms on the home page. */
export const SITE_LINKS = [
  { href: '/studio', name: 'Studio' },
  { href: '/audio', name: 'Audio' },
  { href: '/canvas', name: 'Canvas' },
  { href: '/research', name: 'Research' },
  { href: '/visualizer', name: 'Visualizer' },
  { href: '/brief', name: 'Module One' }
] as const;

type Account = 'unknown' | 'signed-out' | 'signed-in';

export function isCurrent(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

const ACCOUNTS_CONFIGURED = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

function useAccount(pathname: string): Account {
  const [account, setAccount] = useState<Account>('unknown');
  useEffect(() => {
    if (!ACCOUNTS_CONFIGURED) return;
    const client = createClient();
    let live = true;
    client.auth
      .getSession()
      .then(({ data }) => {
        if (live) setAccount(data.session && !data.session.user.is_anonymous ? 'signed-in' : 'signed-out');
      })
      .catch(() => {
        if (live) setAccount('signed-out');
      });
    const { data } = client.auth.onAuthStateChange((_event, session) => {
      if (live) setAccount(session && !session.user.is_anonymous ? 'signed-in' : 'signed-out');
    });
    return () => {
      live = false;
      data.subscription.unsubscribe();
    };
    // Re-read on every route change: sign-in and sign-out run on the server.
  }, [pathname]);
  return ACCOUNTS_CONFIGURED ? account : 'signed-out';
}

function AccountLinks({ account, mobile }: { account: Account; mobile?: boolean }) {
  if (account === 'unknown') return <span className={mobile ? 'hidden' : 'w-24'} aria-hidden="true" />;
  if (account === 'signed-in') {
    return (
      <div className={cn('flex items-center gap-1', mobile && 'flex-col items-stretch gap-2')}>
      <Button asChild variant="ghost" className={cn('text-muted-foreground hover:text-foreground', mobile && 'w-full justify-start')}>
        <Link href="/settings/account">Account</Link>
      </Button>
      <form action={signOut}>
        <Button type="submit" variant="ghost" className={cn('text-muted-foreground hover:text-foreground', mobile && 'w-full justify-start')}>
          Sign out
        </Button>
      </form>
      </div>
    );
  }
  return (
    <div className={cn('flex items-center gap-1', mobile && 'flex-col items-stretch gap-2')}>
      <Button asChild variant="ghost" className={cn('text-muted-foreground hover:text-foreground', mobile && 'justify-start')}>
        <Link href="/sign-in">Sign in</Link>
      </Button>
      <Button asChild className="bc-cta font-bold">
        <Link href="/sign-up?next=/brief">Get early access</Link>
      </Button>
    </div>
  );
}

export function SiteNav() {
  const pathname = usePathname() || '/';
  const account = useAccount(pathname);
  const [open, setOpen] = useState(false);

  // The front door is a full-screen hero with one way in; the nav starts inside.
  if (isLandingRoute(pathname)) return null;

  return (
    <header className="site-nav relative z-[70] border-b border-[rgba(66,66,68,0.55)] bg-[var(--bc-bg)]">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-[80] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-8">
        <Link href={APP_HOME_PATH} className="bc-brand shrink-0" aria-current={pathname === APP_HOME_PATH ? 'page' : undefined} aria-label="MUSAIX Pro, sterlai.com">
          <svg viewBox="0 0 32 28" width="28" height="24" aria-hidden="true" focusable="false">
            <rect x="1.2" y="10" width="2.6" height="8" rx="1.3" />
            <rect x="6.4" y="6" width="2.6" height="16" rx="1.3" />
            <rect x="11.6" y="2" width="2.6" height="24" rx="1.3" />
            <rect x="16.8" y="7" width="2.6" height="14" rx="1.3" />
            <rect x="22" y="4" width="2.6" height="20" rx="1.3" />
            <rect x="27.2" y="9" width="2.6" height="10" rx="1.3" />
          </svg>
          <span>MUSAIX Pro</span>
          <span className="bc-brand-domain" aria-hidden="true">sterlai.com</span>
        </Link>
        <nav aria-label="Workspace" className="hidden items-center gap-1 xl:flex">
          {SITE_LINKS.map(link => {
            const current = isCurrent(pathname, link.href);
            return (
              <Button key={link.href} asChild variant="ghost" className={cn('text-muted-foreground hover:text-foreground', current && 'text-foreground underline decoration-primary decoration-2 underline-offset-8')}>
                <Link href={link.href} aria-current={current ? 'page' : undefined}>
                  {link.name}
                </Link>
              </Button>
            );
          })}
        </nav>
        <div className="hidden items-center xl:flex">
          <AccountLinks account={account} />
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="xl:hidden" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="bc-sheet flex h-full w-full max-w-full flex-col overflow-hidden border-border sm:max-w-sm">
            <SheetHeader className="shrink-0 pr-8 text-left">
              <SheetTitle>MUSAIX Pro</SheetTitle>
              <SheetDescription>Every room, one menu.</SheetDescription>
            </SheetHeader>
            <nav aria-label="Mobile workspace" className="mt-6 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-contain pb-6">
              <Link href={APP_HOME_PATH} onClick={() => setOpen(false)} aria-current={pathname === APP_HOME_PATH ? 'page' : undefined} className="rounded-xl border border-border px-4 py-3 text-base font-semibold hover:border-primary hover:bg-accent">
                Home
              </Link>
              {SITE_LINKS.map(link => {
                const current = isCurrent(pathname, link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    aria-current={current ? 'page' : undefined}
                    className={cn('rounded-xl border border-border px-4 py-3 text-base font-semibold hover:border-primary hover:bg-accent', current && 'border-primary text-primary')}
                  >
                    {link.name}
                  </Link>
                );
              })}
              <div className="mt-4 border-t border-border pt-4">
                <AccountLinks account={account} mobile />
              </div>
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </header>
  );
}
