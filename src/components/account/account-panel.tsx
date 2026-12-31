'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type DriveStatus = 'loading' | 'not-set-up' | 'not-connected' | 'connected' | 'error';

const DRIVE_NOTICES: Record<string, string> = {
  connected: 'Google Drive is connected.',
  denied: 'Google Drive was not connected because access was not allowed.',
  error: 'Google Drive could not be connected. Try connecting again.',
  already: 'Google Drive is already connected. Disconnect it before connecting another account.',
  unavailable: 'Google Drive is not set up for this app yet.'
};

const STATUS_TEXT: Record<DriveStatus, string> = {
  loading: 'Checking your Google Drive connection…',
  'not-set-up': 'Not set up. Google Drive is not set up for this app yet.',
  'not-connected': 'Not connected.',
  connected: 'Connected.',
  error: 'Could not read the Drive connection.'
};

export function AccountPanel({ signedIn, driveNotice }: { signedIn: boolean; driveNotice?: string }) {
  const [drive, setDrive] = useState<DriveStatus>('loading');
  const [driveMessage, setDriveMessage] = useState<string | null>(driveNotice ? DRIVE_NOTICES[driveNotice] ?? null : null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    let live = true;
    fetch('/api/google/drive', { cache: 'no-store' })
      .then(async response => {
        const body = (await response.json().catch(() => ({}))) as { configured?: boolean; connected?: boolean };
        if (!live) return;
        if (!response.ok && response.status !== 500) return setDrive('error');
        if (!body.configured) return setDrive('not-set-up');
        setDrive(body.connected ? 'connected' : 'not-connected');
      })
      .catch(() => live && setDrive('error'));
    return () => {
      live = false;
    };
  }, [signedIn]);

  async function disconnect() {
    setDisconnecting(true);
    setDriveMessage(null);
    try {
      const response = await fetch('/api/google/drive', { method: 'DELETE' });
      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setDriveMessage(body.error ?? 'Could not disconnect Google Drive. Try again in a moment.');
      } else {
        setDrive('not-connected');
        setDriveMessage('Google Drive is disconnected. Files already in your Drive stay there.');
      }
    } catch {
      setDriveMessage('Could not disconnect Google Drive. Try again in a moment.');
    } finally {
      setDisconnecting(false);
    }
  }

  async function deleteAccount() {
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await fetch('/api/account/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirm: typed })
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; redirect?: string };
      if (!response.ok) {
        setDeleteError(body.error ?? 'Could not delete your account. Try again in a moment.');
        setDeleting(false);
        return;
      }
      window.location.assign(body.redirect ?? '/?account=deleted');
    } catch {
      setDeleteError('Could not delete your account. Try again in a moment.');
      setDeleting(false);
    }
  }

  if (!signedIn) {
    return (
      <section className="rounded-xl border border-border p-6" aria-labelledby="account-signed-out">
        <h2 id="account-signed-out" className="text-xl font-semibold">Sign in to manage your account</h2>
        <p className="mt-2 text-muted-foreground">Google Drive and account deletion are available once you are signed in.</p>
        <Link href="/sign-in?next=/settings/account" className="bc-btn bc-btn-primary mt-4 inline-flex px-5 py-3 font-bold">
          Sign in
        </Link>
      </section>
    );
  }

  return (
    <div className="grid gap-6">
      <section className="rounded-xl border border-border p-6" aria-labelledby="drive-heading">
        <h2 id="drive-heading" className="text-xl font-semibold">Google Drive</h2>
        <p className="mt-2 text-muted-foreground">
          Connect Drive to keep notes, lyrics, prompts, reports, and media in a MUSAIX Pro folder. Access is limited to files the app creates or that you open with it.
        </p>
        <p className="mt-3" data-testid="drive-status">
          Status: {STATUS_TEXT[drive]}
        </p>
        {driveMessage ? (
          <p role="status" className="mt-2">{driveMessage}</p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-3">
          {drive === 'not-connected' ? (
            <a href="/api/google/drive/connect" className="bc-btn bc-btn-primary inline-flex px-5 py-3 font-bold">
              Connect Google Drive
            </a>
          ) : null}
          {drive === 'connected' ? (
            <button type="button" onClick={() => void disconnect()} disabled={disconnecting} className="bc-btn bc-btn-secondary inline-flex px-5 py-3 font-bold">
              {disconnecting ? 'Disconnecting…' : 'Disconnect Google Drive'}
            </button>
          ) : null}
        </div>
      </section>

      <section className="rounded-xl border border-border p-6" aria-labelledby="delete-heading">
        <h2 id="delete-heading" className="text-xl font-semibold">Delete account</h2>
        <p className="mt-2 text-muted-foreground">
          This permanently deletes your account, your saved briefs, Canvas work, lyric reports, and private audio library, and disconnects Google Drive. Files already in your Drive stay there. This cannot be undone.
        </p>
        {!confirming ? (
          <button type="button" onClick={() => setConfirming(true)} className="bc-btn bc-btn-secondary mt-4 inline-flex px-5 py-3 font-bold">
            Delete account
          </button>
        ) : (
          <div className="mt-4 grid gap-3">
            <label htmlFor="delete-confirm" className="font-semibold">Type DELETE to confirm</label>
            <input
              id="delete-confirm"
              value={typed}
              onChange={event => setTyped(event.target.value)}
              autoComplete="off"
              className="max-w-xs rounded-md border border-border bg-transparent px-3 py-2"
            />
            {deleteError ? <p role="alert">{deleteError}</p> : null}
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void deleteAccount()}
                disabled={typed !== 'DELETE' || deleting}
                className="bc-btn bc-btn-primary inline-flex px-5 py-3 font-bold disabled:opacity-50"
              >
                {deleting ? 'Deleting…' : 'Permanently delete my account'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTyped('');
                  setDeleteError(null);
                }}
                className="bc-btn bc-btn-secondary inline-flex px-5 py-3 font-bold"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
