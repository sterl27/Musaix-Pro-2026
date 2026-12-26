import type { SupabaseClient } from '@supabase/supabase-js';

type ClientModule = typeof import('./client');

const RETRY_DELAYS_MS = [800, 2400];

let pendingModule: Promise<ClientModule> | null = null;
let pendingClient: Promise<SupabaseClient> | null = null;
/** Callers whose load failed; they try again as soon as any later load succeeds. */
const waiting = new Set<() => void>();

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export const CLIENT_LOAD_MESSAGE = 'The sign-in code could not be loaded. Check the connection and try again.';

/** Thrown when the client code itself could not be downloaded, as opposed to missing configuration. */
export class ClientLoadError extends Error {
  constructor(cause: unknown) {
    super(CLIENT_LOAD_MESSAGE);
    this.name = 'ClientLoadError';
    this.cause = cause;
  }
}

/**
 * Downloads the Supabase client code, retrying a dropped chunk a couple of times.
 * A failure is not cached, so a later call (for example after the browser is back
 * online) tries again.
 */
export function loadClientModule(): Promise<ClientModule> {
  pendingModule ??= (async () => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await import('./client');
      } catch (error) {
        if (attempt >= RETRY_DELAYS_MS.length) throw new ClientLoadError(error);
        await wait(RETRY_DELAYS_MS[attempt]);
      }
    }
  })().catch((error) => {
    pendingModule = null;
    throw error;
  });
  return pendingModule;
}

/**
 * Loads the browser Supabase client on demand, so supabase-js stays out of the
 * JavaScript every page downloads before it can respond. The shared shell (nav,
 * global player) only needs auth state after the page is interactive.
 */
export function loadBrowserClient(): Promise<SupabaseClient> {
  pendingClient ??= loadClientModule()
    .then(({ createClient }) => {
      const client = createClient();
      const retries = [...waiting];
      waiting.clear();
      queueMicrotask(() => retries.forEach((retry) => retry()));
      return client;
    })
    .catch((error) => {
      pendingClient = null;
      throw error;
    });
  return pendingClient;
}

const ONLINE_RETRY_MS = 15_000;

/**
 * Calls `run` again after a download failure: as soon as another caller loads the
 * client, when the browser reports it is back online, or (when the browser already
 * believes it is online, for example because it reconnected during the failed
 * attempt) after a short wait. Returns a cleanup.
 */
export function retryWhenClientRecovers(run: () => void): () => void {
  let done = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    done = true;
    waiting.delete(fire);
    if (timer) clearTimeout(timer);
    if (typeof window !== 'undefined') window.removeEventListener('online', fire);
  };
  function fire() {
    if (done) return;
    cleanup();
    run();
  }
  waiting.add(fire);
  if (typeof window !== 'undefined') {
    window.addEventListener('online', fire);
    if (typeof navigator === 'undefined' || navigator.onLine !== false) timer = setTimeout(fire, ONLINE_RETRY_MS);
  }
  return cleanup;
}

/**
 * Runs `attach` with the client once it loads. If only the download failed, it
 * tries again as `retryWhenClientRecovers` describes, so auth listeners are never
 * left detached while the client is in use. Returns a cleanup.
 */
export function whenBrowserClient(attach: (client: SupabaseClient) => (() => void) | void, onUnavailable?: (error: unknown) => void): () => void {
  let live = true;
  let detach: (() => void) | void;
  let cancelRetry: (() => void) | undefined;
  const run = () => {
    loadBrowserClient()
      .then((client) => {
        if (live) detach = attach(client);
      })
      .catch((error) => {
        if (!live) return;
        onUnavailable?.(error);
        if (error instanceof ClientLoadError) cancelRetry = retryWhenClientRecovers(run);
      });
  };
  run();
  return () => {
    live = false;
    cancelRetry?.();
    detach?.();
  };
}
