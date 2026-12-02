'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { createProject, logPaste, saveDraft, startNewVersion, submitIntake, type IntakeResult } from '@/lib/intake/actions';
import {
  LIST_FIELDS,
  LIST_SPECS,
  TEXT_SPECS,
  VOCAL_RANGE_TYPES,
  aiStageOpen,
  isPasteField,
  parseList,
  valuesFromRow,
  wordCount,
  type FieldErrors,
  type IntakeRow,
  type IntakeValues,
  type ListField,
  type TextField
} from '@/lib/intake/fields';

export type VersionSummary = {
  id: string;
  version: number;
  status: 'draft' | 'submitted';
  submittedAt: string | null;
  updatedAt: string;
};

type Project = { id: string; name: string };

type Props = {
  initialRow: IntakeRow | null;
  projects: Project[];
  history: VersionSummary[];
  loadError?: string | null;
};

const NEW_PROJECT = '__new__';

const SECTIONS: { title: string; note: string; fields: (TextField | ListField)[] }[] = [
  { title: 'The words', note: 'Title, lyrics and how they move.', fields: ['song_title', 'lyrics', 'lyrics_structure', 'rhyme_patterns'] },
  { title: 'The story', note: 'What it is about and what it means to you.', fields: ['story', 'song_meaning', 'emotion'] },
  { title: 'The sound', note: 'Genre, instruments and texture.', fields: ['genre_primary', 'genre_secondary', 'instruments', 'style_description', 'sound_design'] },
  { title: 'Where it came from', note: 'Your references, named by you.', fields: ['inspirations', 'research'] }
];

function listTextFrom(values: IntakeValues): Record<ListField, string> {
  const out = {} as Record<ListField, string>;
  for (const field of LIST_FIELDS) out[field] = values[field].join(', ');
  return out;
}

function when(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return iso;
  }
}

export function ModuleOne({ initialRow, projects: initialProjects, history: initialHistory, loadError }: Props) {
  const [row, setRow] = useState<IntakeRow | null>(initialRow);
  const [values, setValues] = useState<IntakeValues>(() => valuesFromRow(initialRow));
  const [listText, setListText] = useState<Record<ListField, string>>(() => listTextFrom(valuesFromRow(initialRow)));
  const [projects, setProjects] = useState<Project[]>(initialProjects);
  const [history, setHistory] = useState<VersionSummary[]>(initialHistory);
  const [newProjectName, setNewProjectName] = useState('');
  const [choosingNewProject, setChoosingNewProject] = useState(initialProjects.length === 0 && !initialRow?.project_id);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(loadError ? { kind: 'error', text: loadError } : null);
  const [dirty, setDirty] = useState(false);
  const [pending, startTransition] = useTransition();

  const locked = row?.status === 'submitted';
  const aiOpen = aiStageOpen(row);

  // A draft is created at most once while a paste or save is in flight.
  const rowRef = useRef<IntakeRow | null>(initialRow);
  const creating = useRef<Promise<IntakeRow | null> | null>(null);
  const valuesRef = useRef(values);
  useEffect(() => {
    valuesRef.current = values;
  }, [values]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  function adopt(next: IntakeRow) {
    rowRef.current = next;
    setRow(next);
    setHistory(current => {
      const summary: VersionSummary = { id: next.id, version: next.version, status: next.status, submittedAt: next.submitted_at, updatedAt: next.updated_at };
      const rest = current.filter(item => item.id !== next.id);
      return [summary, ...rest].sort((a, b) => b.version - a.version);
    });
  }

  function handleResult(result: IntakeResult, nextValues?: boolean) {
    if (result.ok) {
      adopt(result.row);
      setFieldErrors({});
      setDirty(false);
      setNotice({ kind: 'ok', text: result.message });
      if (nextValues) {
        const fresh = valuesFromRow(result.row);
        setValues(fresh);
        setListText(listTextFrom(fresh));
      }
    } else {
      setFieldErrors(result.fieldErrors ?? {});
      setNotice({ kind: 'error', text: result.error });
    }
  }

  function setText(field: TextField, value: string) {
    setDirty(true);
    setValues(current => ({ ...current, [field]: value }));
  }

  function setList(field: ListField, raw: string) {
    setDirty(true);
    setListText(current => ({ ...current, [field]: raw }));
    setValues(current => ({ ...current, [field]: parseList(raw) }));
  }

  function setOther<K extends 'vocal_range_type' | 'tempo_bpm' | 'human_attested' | 'project_id'>(key: K, value: IntakeValues[K]) {
    setDirty(true);
    setValues(current => ({ ...current, [key]: value }));
  }

  async function ensureDraft(): Promise<IntakeRow | null> {
    if (rowRef.current) return rowRef.current;
    if (!creating.current) {
      creating.current = saveDraft(valuesRef.current, null).then(result => {
        if (result.ok) {
          adopt(result.row);
          return result.row;
        }
        creating.current = null;
        return null;
      });
    }
    return creating.current;
  }

  function onPaste(event: React.ClipboardEvent<HTMLFormElement>) {
    if (locked) return;
    const target = event.target as HTMLInputElement | HTMLTextAreaElement;
    const field = target?.name;
    if (!field || !isPasteField(field)) return;
    const length = event.clipboardData.getData('text').length;
    void ensureDraft().then(draft => {
      if (draft && draft.status === 'draft') void logPaste(draft.id, field, length);
    });
  }

  function onSave(event: React.FormEvent) {
    event.preventDefault();
    if (locked) return;
    startTransition(async () => {
      const result = await saveDraft(values, rowRef.current?.id ?? null);
      handleResult(result);
    });
  }

  function onSubmit() {
    if (locked) return;
    startTransition(async () => {
      const result = await submitIntake(values, rowRef.current?.id ?? null);
      handleResult(result);
    });
  }

  function onNewVersion() {
    if (!row || !locked) return;
    startTransition(async () => {
      const result = await startNewVersion(row.id);
      handleResult(result, true);
    });
  }

  function onCreateProject() {
    startTransition(async () => {
      const result = await createProject(newProjectName);
      if (!result.ok) {
        setFieldErrors(current => ({ ...current, project_id: result.error }));
        return;
      }
      setProjects(current => [result.project, ...current]);
      setOther('project_id', result.project.id);
      setNewProjectName('');
      setChoosingNewProject(false);
      setFieldErrors(current => ({ ...current, project_id: undefined }));
    });
  }

  function fieldError(name: keyof IntakeValues) {
    const message = fieldErrors[name];
    return message ? (
      <span className="m1-error" id={`${name}-error`}>
        {message}
      </span>
    ) : null;
  }

  function renderField(field: TextField | ListField) {
    if ((LIST_FIELDS as readonly string[]).includes(field)) {
      const listField = field as ListField;
      const spec = LIST_SPECS[listField];
      return (
        <label key={field}>
          <span className="m1-label">
            {spec.label}
            {spec.required ? <em> required</em> : null}
          </span>
          <input
            name={field}
            value={listText[listField]}
            placeholder={spec.hint}
            readOnly={locked}
            aria-invalid={Boolean(fieldErrors[listField])}
            onChange={event => setList(listField, event.target.value)}
          />
          {values[listField].length ? (
            <span className="m1-chips" aria-hidden="true">
              {values[listField].map(item => (
                <span key={item}>{item}</span>
              ))}
            </span>
          ) : null}
          {fieldError(listField)}
        </label>
      );
    }
    const textField = field as TextField;
    const spec = TEXT_SPECS[textField];
    const value = values[textField];
    const common = {
      name: field,
      value,
      placeholder: spec.hint,
      readOnly: locked,
      maxLength: spec.max,
      'aria-invalid': Boolean(fieldErrors[textField])
    };
    return (
      <label key={field}>
        <span className="m1-label">
          {spec.label}
          {spec.required ? <em> required</em> : null}
          {spec.min && spec.min > 1 ? <small> at least {spec.min} characters</small> : null}
        </span>
        {spec.rows === 1 ? (
          <input {...common} onChange={event => setText(textField, event.target.value)} />
        ) : (
          <textarea {...common} rows={spec.rows} onChange={event => setText(textField, event.target.value)} />
        )}
        {textField === 'lyrics' ? <span className="m1-count">{wordCount(value)} words</span> : null}
        {fieldError(textField)}
      </label>
    );
  }

  return (
    <section className="brief-head m1">
      <p className="gw-kicker">Module One</p>
      <h1>Write the brief yourself.</h1>
      <p>Lyrics, story, emotion, genre, instruments, inspirations, structure, voice and cadence. No model is in this room. The AI stage stays locked until you submit this brief.</p>

      <div className="m1-status" role="status" aria-live="polite">
        <span className={`m1-badge ${locked ? 'is-locked' : ''}`}>{row ? `Version ${row.version} · ${locked ? 'submitted and locked' : 'draft'}` : 'New brief · not saved yet'}</span>
        {row?.updated_at && !locked ? <span className="m1-meta">Last saved {when(row.updated_at)}</span> : null}
        {locked && row?.submitted_at ? <span className="m1-meta">Submitted {when(row.submitted_at)}</span> : null}
      </div>

      {notice ? (
        <p className={notice.kind === 'ok' ? 'auth-ok' : 'auth-alert'} role={notice.kind === 'ok' ? 'status' : 'alert'}>
          {notice.text}
        </p>
      ) : null}

      <form className="brief-form m1-form" onSubmit={onSave} onPaste={onPaste} aria-busy={pending}>
        <fieldset className="m1-section">
          <legend>Project</legend>
          <label>
            <span className="m1-label">
              Project<em> required to submit</em>
            </span>
            <select
              name="project_id"
              value={choosingNewProject ? NEW_PROJECT : values.project_id}
              disabled={locked}
              aria-invalid={Boolean(fieldErrors.project_id)}
              onChange={event => {
                if (event.target.value === NEW_PROJECT) {
                  setChoosingNewProject(true);
                  return;
                }
                setChoosingNewProject(false);
                setOther('project_id', event.target.value);
              }}
            >
              <option value="">No project yet</option>
              {projects.map(project => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
              <option value={NEW_PROJECT}>New project…</option>
            </select>
          </label>
          {choosingNewProject && !locked ? (
            <div className="m1-inline">
              <input
                aria-label="New project name"
                value={newProjectName}
                placeholder="Project name"
                maxLength={120}
                onChange={event => setNewProjectName(event.target.value)}
              />
              <button className="gw-secondary" type="button" disabled={pending || !newProjectName.trim()} onClick={onCreateProject}>
                Create project
              </button>
            </div>
          ) : null}
          {fieldError('project_id')}
        </fieldset>

        {SECTIONS.map(section => (
          <fieldset className="m1-section" key={section.title}>
            <legend>{section.title}</legend>
            <p className="m1-note">{section.note}</p>
            {section.fields.map(renderField)}
          </fieldset>
        ))}

        <fieldset className="m1-section">
          <legend>The voice</legend>
          <p className="m1-note">Who sings it and how it lands.</p>
          <label>
            <span className="m1-label">
              Voice type<em> required</em>
            </span>
            <select
              name="vocal_range_type"
              value={values.vocal_range_type}
              disabled={locked}
              aria-invalid={Boolean(fieldErrors.vocal_range_type)}
              onChange={event => setOther('vocal_range_type', event.target.value)}
            >
              <option value="">Choose one</option>
              {VOCAL_RANGE_TYPES.map(type => (
                <option key={type} value={type}>
                  {type[0].toUpperCase() + type.slice(1)}
                </option>
              ))}
            </select>
            {fieldError('vocal_range_type')}
          </label>
          <div className="m1-row">
            {renderField('vocal_range_low')}
            {renderField('vocal_range_high')}
            <label>
              <span className="m1-label">Tempo (BPM)</span>
              <input
                name="tempo_bpm"
                inputMode="numeric"
                value={values.tempo_bpm}
                placeholder="40 to 220. Optional."
                readOnly={locked}
                aria-invalid={Boolean(fieldErrors.tempo_bpm)}
                onChange={event => setOther('tempo_bpm', event.target.value.replace(/[^0-9]/g, '').slice(0, 3))}
              />
              {fieldError('tempo_bpm')}
            </label>
          </div>
          {renderField('cadence')}
        </fieldset>

        <fieldset className="m1-section">
          <legend>Yours</legend>
          <label className="m1-check">
            <input
              type="checkbox"
              name="human_attested"
              checked={values.human_attested}
              disabled={locked}
              onChange={event => setOther('human_attested', event.target.checked)}
            />
            <span>I wrote this brief myself, without AI.</span>
          </label>
          {fieldError('human_attested')}
          <p className="m1-note">Pastes into this form are noted (which field and how long, never the text) so the brief stays a record of your own writing.</p>
        </fieldset>

        {locked ? (
          <div className="m1-actions">
            <button className="gw-primary" type="button" disabled={pending} onClick={onNewVersion}>
              {pending ? 'Starting…' : 'Edit as a new version'}
            </button>
            <p className="auth-note">This version is locked. Editing starts version {row ? row.version + 1 : 2}, and the AI stage locks again until you submit it.</p>
          </div>
        ) : (
          <div className="m1-actions">
            <button className="gw-secondary" type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save draft'}
            </button>
            <button className="gw-primary" type="button" disabled={pending} onClick={onSubmit}>
              Submit and lock
            </button>
            <p className="auth-note">A draft can be saved blank. Submitting locks this version and opens the AI stage.</p>
          </div>
        )}
      </form>

      <section className={`m1-ai ${aiOpen ? 'is-open' : ''}`} aria-labelledby="m1-ai-title">
        <p className="gw-kicker">Next</p>
        <h2 id="m1-ai-title">AI stage {aiOpen ? 'open' : 'locked'}</h2>
        {aiOpen ? (
          <p>Your brief is submitted. The AI stage will build on version {row?.version} exactly as you wrote it. It is not switched on yet; nothing here calls a model.</p>
        ) : (
          <p>Locked until you submit this brief. Nothing you write here is sent to a model.</p>
        )}
      </section>

      {history.length > 1 ? (
        <section className="m1-history" aria-labelledby="m1-history-title">
          <h2 id="m1-history-title">Versions</h2>
          <ol>
            {history.map(item => (
              <li key={item.id}>
                Version {item.version} · {item.status === 'submitted' ? `submitted ${when(item.submittedAt)}` : `draft, saved ${when(item.updatedAt)}`}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </section>
  );
}
