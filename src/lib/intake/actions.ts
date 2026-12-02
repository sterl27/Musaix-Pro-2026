'use server';

import { createClient } from '@/lib/supabase/server';
import { supabaseEnv } from '@/lib/supabase/env';
import {
  INTAKE_COLUMNS,
  isPasteField,
  toRowPayload,
  validateDraft,
  validateSubmit,
  type FieldErrors,
  type IntakeRow,
  type IntakeValues
} from '@/lib/intake/fields';

const TABLE = 'musaix_intake_module_one';

export type IntakeResult =
  | { ok: true; row: IntakeRow; message: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

export type ProjectResult = { ok: true; project: { id: string; name: string } } | { ok: false; error: string };

type DbError = { code?: string; message?: string } | null;

/** Signed-in, non-anonymous owner, or a reason to stop. */
type Supabase = Awaited<ReturnType<typeof createClient>>;
type Owner = { ok: true; supabase: Supabase; userId: string } | { ok: false; error: string };

async function owner(): Promise<Owner> {
  if (!supabaseEnv()) return { ok: false, error: 'Accounts are not configured on this deployment yet.' };
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return { ok: false, error: 'Your session ended. Sign in again to keep working.' };
  if (data.user.is_anonymous) return { ok: false, error: 'Module One needs a full account, not a guest session.' };
  return { ok: true, supabase, userId: data.user.id };
}

type Written = { ok: true; row: IntakeRow; supabase: Supabase } | { ok: false; error: string };

function dbMessage(error: DbError): string {
  const message = error?.message ?? '';
  if (message.includes('locked')) return 'This version is submitted and locked. Start a new version to change it.';
  if (error?.code === 'PGRST116') return 'This version is submitted and locked, or no longer yours to edit. Reload the page.';
  if (error?.code === '23514') return 'Something in the brief is outside what Module One accepts. Check the highlighted fields.';
  if (error?.code === '42501') return 'You can only save to your own brief and projects.';
  return 'Saving failed. Your text is still on this page, so try again in a moment.';
}

async function writeDraft(values: IntakeValues, intakeId: string | null): Promise<Written> {
  const session = await owner();
  if (!session.ok) return { ok: false, error: session.error };
  const { supabase } = session;
  const payload = toRowPayload(values);

  if (intakeId) {
    const { data, error } = await supabase
      .from(TABLE)
      .update(payload)
      .eq('id', intakeId)
      .eq('status', 'draft')
      .select(INTAKE_COLUMNS)
      .single();
    if (error || !data) return { ok: false, error: dbMessage(error) };
    return { ok: true, row: data as unknown as IntakeRow, supabase };
  }

  const { data, error } = await supabase.from(TABLE).insert(payload).select(INTAKE_COLUMNS).single();
  if (error || !data) return { ok: false, error: dbMessage(error) };
  return { ok: true, row: data as unknown as IntakeRow, supabase };
}

export async function saveDraft(values: IntakeValues, intakeId: string | null): Promise<IntakeResult> {
  const fieldErrors = validateDraft(values);
  if (Object.keys(fieldErrors).length) return { ok: false, error: 'Fix the highlighted fields to save.', fieldErrors };
  const saved = await writeDraft(values, intakeId);
  if (!saved.ok) return saved;
  return { ok: true, row: saved.row, message: 'Draft saved.' };
}

export async function submitIntake(values: IntakeValues, intakeId: string | null): Promise<IntakeResult> {
  const fieldErrors = validateSubmit(values);
  if (Object.keys(fieldErrors).length) return { ok: false, error: 'A few fields still need you before this can be submitted.', fieldErrors };

  // Save the latest text as a draft first, so nothing is lost if submit is refused.
  const saved = await writeDraft(values, intakeId);
  if (!saved.ok) return saved;

  const { data, error } = await saved.supabase
    .from(TABLE)
    .update({ status: 'submitted' })
    .eq('id', saved.row.id)
    .eq('status', 'draft')
    .select(INTAKE_COLUMNS)
    .single();
  if (error || !data) {
    return { ok: false, error: error?.code === '23514' ? 'The brief is missing something the table requires. Your draft is saved.' : dbMessage(error) };
  }
  return { ok: true, row: data as unknown as IntakeRow, message: 'Submitted and locked. The AI stage is open.' };
}

/** Editing after submit: a new draft row that points at the submitted one. */
export async function startNewVersion(submittedId: string): Promise<IntakeResult> {
  const session = await owner();
  if (!session.ok) return { ok: false, error: session.error };
  const { supabase } = session;

  const { data: previous, error: readError } = await supabase.from(TABLE).select(INTAKE_COLUMNS).eq('id', submittedId).single();
  if (readError || !previous) return { ok: false, error: 'That version could not be found.' };
  const prev = previous as unknown as IntakeRow;
  if (prev.status !== 'submitted') return { ok: false, error: 'Only a submitted version can start a new one.' };

  const { data: existing } = await supabase.from(TABLE).select('id').eq('previous_version_id', submittedId).limit(1);
  if (existing && existing.length) return { ok: false, error: 'A newer version already exists. Reload to open it.' };

  const copy: Record<string, unknown> = {};
  for (const key of INTAKE_COLUMNS.split(', ')) {
    if (['id', 'artist_id', 'version', 'status', 'submitted_at', 'created_at', 'updated_at', 'previous_version_id', 'lyrics_word_count'].includes(key)) continue;
    copy[key] = prev[key as keyof IntakeRow];
  }
  copy.previous_version_id = prev.id;
  copy.human_attested = false;

  const { data, error } = await supabase.from(TABLE).insert(copy).select(INTAKE_COLUMNS).single();
  if (error || !data) return { ok: false, error: dbMessage(error) };
  const row = data as unknown as IntakeRow;
  return { ok: true, row, message: `Version ${row.version} started from version ${prev.version}. The AI stage is locked until you submit it.` };
}

/** Append-only record that a paste happened. Only the field and its length are kept, never the text. */
export async function logPaste(intakeId: string, field: string, charCount: number): Promise<{ ok: boolean }> {
  if (!isPasteField(field) || !Number.isInteger(charCount) || charCount < 0 || charCount > 1_000_000) return { ok: false };
  const session = await owner();
  if (!session.ok) return { ok: false };
  const { error } = await session.supabase.from('musaix_intake_paste_events').insert({ intake_id: intakeId, field, char_count: charCount });
  return { ok: !error };
}

export async function createProject(name: string): Promise<ProjectResult> {
  const clean = name.trim();
  if (!clean) return { ok: false, error: 'Give the project a name.' };
  if (clean.length > 120) return { ok: false, error: 'Keep the project name under 120 characters.' };
  const session = await owner();
  if (!session.ok) return { ok: false, error: session.error };
  const { data, error } = await session.supabase.from('projects').insert({ name: clean }).select('id, name').single();
  if (error || !data) return { ok: false, error: 'The project could not be created.' };
  return { ok: true, project: data as { id: string; name: string } };
}
