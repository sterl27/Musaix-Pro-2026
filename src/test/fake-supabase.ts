/**
 * In-memory stand-in for the parts of the Supabase client the release agent uses, plus a fake GPU worker.
 * Lets tests drive the whole flow (upload, queue, worker picks up, progress, results) with no network or PC.
 */

type Row = Record<string, unknown>;

export type FakeDb = Record<string, Row[]>;

type Result = { data: unknown; error: null };

class Query implements PromiseLike<Result> {
  private filters: ((r: Row) => boolean)[] = [];
  private orderBy: { col: string; asc: boolean } | null = null;
  private max: number | null = null;
  private one = false;
  private op: 'select' | 'insert' | 'update' = 'select';
  private payload: Row | null = null;

  constructor(private db: FakeDb, private table: string) {}

  select() {
    return this;
  }
  insert(row: Row) {
    this.op = 'insert';
    this.payload = row;
    return this;
  }
  update(patch: Row) {
    this.op = 'update';
    this.payload = patch;
    return this;
  }
  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }
  in(col: string, vals: unknown[]) {
    this.filters.push((r) => vals.includes(r[col]));
    return this;
  }
  textSearch(col: string, query: string) {
    const terms = query.split(/\s+or\s+/i).map((t) => t.toLowerCase());
    this.filters.push((r) => terms.some((t) => String(r.lyrics ?? '').toLowerCase().includes(t)));
    void col;
    return this;
  }
  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending !== false };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  single() {
    this.one = true;
    return this;
  }

  private run() {
    const rows = (this.db[this.table] ??= []);
    if (this.op === 'insert') {
      const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...this.payload };
      rows.push(row);
      return { data: this.one ? row : [row], error: null };
    }
    let hits = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === 'update') {
      hits.forEach((r) => Object.assign(r, this.payload));
      return { data: this.one ? hits[0] ?? null : hits, error: null };
    }
    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      hits = [...hits].sort((a, b) => (String(a[col]) < String(b[col]) ? -1 : 1) * (asc ? 1 : -1));
    }
    if (this.max != null) hits = hits.slice(0, this.max);
    return { data: this.one ? hits[0] ?? null : hits, error: null };
  }

  then<T1 = Result, T2 = never>(
    ok?: ((v: Result) => T1 | PromiseLike<T1>) | null,
    bad?: ((e: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    return Promise.resolve(this.run() as Result).then(ok, bad);
  }
}

export function fakeSupabase(userId: string | null, db: FakeDb = {}) {
  const user = userId ? { id: userId, email: 'owner@example.com', is_anonymous: false } : null;
  const uploads: string[] = [];
  const client = {
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: (table: string) => new Query(db, table),
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploads.push(path);
          return { error: null };
        },
        remove: async () => ({ error: null }),
      }),
    },
  };
  return { client, db, uploads };
}

/** Plays the PC worker: claims the oldest queued job, then reports progress and a finished analysis. */
export function fakeWorker(db: FakeDb) {
  const jobs = () => (db.musaix_analysis_jobs ??= []);
  return {
    claim() {
      const job = jobs().find((j) => j.status === 'queued');
      if (job) Object.assign(job, { status: 'processing', progress: 40, started_at: new Date().toISOString() });
      return job;
    },
    finish(features: Row = {}) {
      const job = jobs().find((j) => j.status === 'processing');
      if (!job) return;
      (db.musaix_mir_analyses ??= []).push({
        id: crypto.randomUUID(),
        track_id: job.track_id,
        analyzer: 'musaix-gpu-worker',
        analyzer_version: '1.0.0',
        created_at: new Date().toISOString(),
        limitations: ['Lyrics are a machine transcript of the vocal stem; proofread before publishing.'],
        features: {
          duration_sec: 152,
          tempo_bpm: 131,
          tempo_alternatives: [65.5],
          key: 'F minor',
          key_confidence: 0.8,
          loudness_lufs: -9.4,
          true_peak_dbtp: -0.3,
          loudness_range_lu: 5.1,
          sections: [
            { index: 1, start: 0, end: 40, energy: 0.4 },
            { index: 2, start: 40, end: 152, energy: 1 },
          ],
          loudest_section: 2,
          lyrics: { text: 'Streets too quiet when the city sleep\nCold case on the table', instrumental: false },
          similar: [{ title: 'Cold Case', score: 0.91 }],
          clap_embedding: [0.1, 0.2],
          ...features,
        },
      });
      Object.assign(job, { status: 'completed', progress: 100, completed_at: new Date().toISOString() });
      const track = (db.musaix_tracks ?? []).find((t) => t.id === job.track_id);
      if (track) Object.assign(track, { status: 'analyzed', tempo_bpm: 131, estimated_key: 'F minor' });
    },
  };
}
