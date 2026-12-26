'use client';

import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { StatusPage } from '@/components/site/status-page';

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <StatusPage
      code="Error"
      title="Something went wrong in this room."
      actions={
        <Button size="lg" onClick={reset}>
          Try again
        </Button>
      }
    >
      <p>The rest of the app still works. Unsaved work in this room, such as a recording you haven&apos;t saved, may be lost. Try again, or head back home.</p>
      {error.digest ? <p className="mt-3 text-sm">Reference: {error.digest}</p> : null}
    </StatusPage>
  );
}
