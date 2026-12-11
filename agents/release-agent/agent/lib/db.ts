// Minimal Supabase REST helper for the release agent's tools.
//
// Uses the service role key server-side only, and every query is pinned to the one owner
// (MUSAIX_OWNER_USER_ID), so the agent can only ever see or change Sterling's own rows.
// No SDK import: plain fetch keeps the deployed bundle small.

export type Row = Record<string, unknown>;

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set in the agent's environment.`);
  return value;
}

export function ownerId(): string {
  const id = env("MUSAIX_OWNER_USER_ID");
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("MUSAIX_OWNER_USER_ID is not a UUID.");
  return id;
}

function baseUrl(): string {
  return env("SUPABASE_URL").replace(/\/+$/, "");
}

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function request<T>(path: string, init: RequestInit & { prefer?: string } = {}): Promise<T> {
  const { prefer, ...rest } = init;
  const res = await fetch(`${baseUrl()}/rest/v1/${path}`, {
    ...rest,
    headers: headers(prefer ? { Prefer: prefer } : {}),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase ${res.status} on ${path.split("?")[0]}: ${text.slice(0, 300)}`);
  }
  return (text ? JSON.parse(text) : null) as T;
}

/** GET rows. `query` is a PostgREST query string without the leading "?". */
export function select<T = Row>(table: string, query: string): Promise<T[]> {
  return request<T[]>(`${table}?${query}`);
}

export function insert<T = Row>(table: string, row: Row): Promise<T[]> {
  return request<T[]>(table, {
    method: "POST",
    body: JSON.stringify(row),
    prefer: "return=representation",
  });
}

export function update<T = Row>(table: string, filter: string, patch: Row): Promise<T[]> {
  return request<T[]>(`${table}?${filter}`, {
    method: "PATCH",
    body: JSON.stringify(patch),
    prefer: "return=representation",
  });
}

/** Encodes a value for a PostgREST filter (eq., ilike., …). */
export function q(value: string): string {
  return encodeURIComponent(value);
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

/** Finds one of the owner's tracks by id or by (part of) its title. Newest match wins. */
export async function findTrack(idOrTitle: string): Promise<Row | null> {
  const owner = ownerId();
  const cols =
    "id,title,artist,source_type,status,audio_path,duration_sec,tempo_bpm,estimated_key,metadata,created_at,updated_at";
  if (isUuid(idOrTitle)) {
    const rows = await select("musaix_tracks", `select=${cols}&user_id=eq.${owner}&id=eq.${idOrTitle}`);
    return rows[0] ?? null;
  }
  const pattern = `*${idOrTitle.replace(/[*,()]/g, " ").trim()}*`;
  const rows = await select(
    "musaix_tracks",
    `select=${cols}&user_id=eq.${owner}&title=ilike.${q(pattern)}&order=created_at.desc&limit=1`,
  );
  return rows[0] ?? null;
}
