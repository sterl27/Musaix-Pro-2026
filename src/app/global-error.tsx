'use client';

/** Last resort when the root layout itself fails. It renders its own <html>, so it cannot use the app's styles. */
export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <head>
        <title>Something went wrong · Musaix Pro</title>
      </head>
      <body style={{ margin: 0, minHeight: '100vh', display: 'grid', placeItems: 'center', background: '#09090b', color: '#fafafa', fontFamily: 'system-ui, sans-serif' }}>
        <main style={{ maxWidth: 520, padding: 24 }}>
          <h1 style={{ fontSize: 32, margin: '0 0 12px' }}>Musaix Pro hit a problem.</h1>
          <p style={{ color: '#a1a1aa', lineHeight: 1.6 }}>Reload to try again. If it keeps happening, the page will be back shortly.</p>
          <button type="button" onClick={reset} style={{ marginTop: 16, padding: '10px 18px', borderRadius: 8, border: 0, background: '#fafafa', color: '#09090b', fontWeight: 600, cursor: 'pointer' }}>
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
