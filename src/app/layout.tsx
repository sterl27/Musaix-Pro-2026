import type { Metadata } from 'next';
import { Instrument_Sans, Instrument_Serif, Inter } from 'next/font/google';
import './globals.css';
import '@/components/audio/audio.css';
import '@/components/suno/suno-player.css';
import '@/components/site/shell.css';
import { AudioProvider } from '@/components/audio/audio-provider';
import { AppFrame } from '@/components/gateway/app-frame';
import { SiteNav } from '@/components/site/site-nav';
import { SiteFooter } from '@/components/site/site-footer';
import { SunoPlayerHost } from '@/components/suno/suno-player-host';
import { SunoPlayerProvider } from '@/components/suno/suno-player-provider';

const sans = Instrument_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const serif = Instrument_Serif({ subsets: ['latin'], weight: '400', style: ['normal', 'italic'], variable: '--font-serif', display: 'swap' });

const description = 'Artist-first music production. You write the creative brief. AI stays an instrument, never the hand.';

export const metadata: Metadata = {
  metadataBase: new URL('https://sterlai.com'),
  title: { default: 'Musaix Pro', template: '%s · Musaix Pro' },
  description,
  openGraph: {
    title: 'Musaix Pro',
    description,
    siteName: 'Musaix Pro',
    type: 'website'
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Musaix Pro',
    description
  }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${sans.variable} ${serif.variable} ${inter.variable}`}>
      <body>
        <AudioProvider>
          <SunoPlayerProvider>
            <SiteNav />
            <AppFrame>
              <div id="content">{children}</div>
            </AppFrame>
            <SiteFooter />
            <SunoPlayerHost />
          </SunoPlayerProvider>
        </AudioProvider>
      </body>
    </html>
  );
}
