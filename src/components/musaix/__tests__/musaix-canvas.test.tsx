import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const db = vi.hoisted(() => ({
  session: { status: 'signed-out', userId: null } as { status: string; userId: string | null },
  deferSession: false,
  emit: undefined as undefined | ((session: { status: string; userId: string | null }) => void),
  references: [] as unknown[],
  saveReferenceCard: vi.fn(),
  createProject: vi.fn()
}));

vi.mock('@/lib/musaix/canvas-db', async () => {
  const actual = await vi.importActual<typeof import('@/lib/musaix/canvas-db')>('@/lib/musaix/canvas-db');
  return {
    CanvasError: actual.CanvasError,
    describeCanvasError: actual.describeCanvasError,
    watchCanvasSession: (callback: (session: typeof db.session) => void) => {
      if (db.deferSession) db.emit = callback;
      else callback(db.session);
      return () => {};
    },
    listReferences: async () => db.references,
    loadLatestProject: async () => null,
    createProject: db.createProject,
    saveReferenceCard: db.saveReferenceCard,
    savePromptSet: vi.fn(),
    saveMarkdownExport: vi.fn()
  };
});

import { MusaixCanvas } from '@/components/musaix/musaix-canvas';
import { CanvasError } from '@/lib/musaix/canvas-db';

beforeEach(() => {
  db.deferSession = false;
  db.emit = undefined;
  db.references = [];
  db.saveReferenceCard.mockReset();
  db.createProject.mockReset().mockResolvedValue({ id: 'project', name: 'Sterl Studio 06', createdAt: 'now' });
});

describe('Canvas save gating', () => {
  it('disables saving and asks for sign-in when signed out', async () => {
    db.session = { status: 'signed-out', userId: null };
    render(<MusaixCanvas />);
    expect(await screen.findByText(/sign in/i, { selector: 'p' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save Reference' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save Prompt' })).toBeDisabled();
    expect(screen.getByRole('link', { name: /sign in to save/i })).toHaveAttribute('href', '/sign-in?next=/canvas');
  });

  it('saves when signed in and says so', async () => {
    db.session = { status: 'signed-in', userId: 'owner' };
    db.saveReferenceCard.mockResolvedValue({ id: 'ref', title: 'Rabbit-Skin Bridge 11', sourceType: 'song', sourceText: 'x' });
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Save Reference' }));
    expect(await screen.findByText('Reference saved to Supabase.')).toBeInTheDocument();
  });

  it('reports a rejected save as not saved, never as saved locally', async () => {
    db.session = { status: 'signed-in', userId: 'owner' };
    db.saveReferenceCard.mockRejectedValue(new CanvasError('denied', 'new row violates row-level security policy'));
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Save Reference' }));
    await waitFor(() => expect(screen.getByText(/Reference not saved/)).toBeInTheDocument());
    expect(screen.queryByText(/saved locally/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/env vars/i)).not.toBeInTheDocument();
  });
});

describe('Prompt generation messages', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks a signed-out visitor to sign in, not to add an API key', async () => {
    db.session = { status: 'signed-out', userId: null };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, headers: new Headers(), json: async () => ({ error: 'Sign in required.' }) }));
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Prompt' }));
    expect(await screen.findByText('Sign in to generate prompts. Your draft is unchanged.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in to generate/i })).toHaveAttribute('href', '/sign-in?next=/canvas');
    expect(screen.queryByText(/AI_GATEWAY_API_KEY/)).not.toBeInTheDocument();
  });

  it('keeps the fallback message for other route failures', async () => {
    db.session = { status: 'signed-in', userId: 'owner' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, headers: new Headers(), json: async () => ({}) }));
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Prompt' }));
    expect(await screen.findByText(/Generation failed, so this is a local stock prompt/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign in to generate/i })).not.toBeInTheDocument();
  });

  it('says so when the route returns the stock prompt', async () => {
    db.session = { status: 'signed-in', userId: 'owner' };
    const stock = { style_prompt: 'Stock style', structure_prompt: 'Stock structure', vocal_direction: '', production_notes: '', negative_prompt: '' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers({ 'X-Musaix-Prompt-Source': 'fallback' }), json: async () => stock }));
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Prompt' }));
    expect(await screen.findByText(/this is a stock prompt, not one built from your reference/)).toBeInTheDocument();
    expect(screen.queryByText('Prompt generated. Review, edit, then save.')).not.toBeInTheDocument();
  });

  it('reports a live prompt as generated', async () => {
    db.session = { status: 'signed-in', userId: 'owner' };
    const live = { style_prompt: 'Live style', structure_prompt: 'Live structure', vocal_direction: '', production_notes: '', negative_prompt: '' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, headers: new Headers({ 'X-Musaix-Prompt-Source': 'live' }), json: async () => live }));
    render(<MusaixCanvas />);
    await userEvent.click(screen.getByRole('button', { name: 'Generate Prompt' }));
    expect(await screen.findByText('Prompt generated. Review, edit, then save.')).toBeInTheDocument();
  });
});

describe('Canvas saved work that loads late', () => {
  it('keeps edits made before a delayed sign-in finishes loading saved work', async () => {
    db.deferSession = true;
    db.references = [{ id: 'saved', title: 'Saved Title', artist: null, sourceType: 'song', sourceText: 'saved text', mood: null, constraints: null, createdAt: 'now' }];
    render(<MusaixCanvas />);
    const title = screen.getByRole('textbox', { name: 'Title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'My new idea');
    db.emit!({ status: 'signed-in', userId: 'owner' });
    await waitFor(() => expect(screen.getByText(/Your unsaved edits were kept/)).toBeInTheDocument());
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('My new idea');
  });

  it('fills the editor from saved work when nothing was edited', async () => {
    db.deferSession = true;
    db.references = [{ id: 'saved', title: 'Saved Title', artist: null, sourceType: 'song', sourceText: 'saved text', mood: null, constraints: null, createdAt: 'now' }];
    render(<MusaixCanvas />);
    db.emit!({ status: 'signed-in', userId: 'owner' });
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue('Saved Title'));
  });
});
