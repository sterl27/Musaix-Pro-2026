import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineNotice } from '@/components/site/offline-notice';

function setOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

describe('OfflineNotice', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stays hidden while online', () => {
    setOnline(true);
    render(<OfflineNotice />);
    expect(screen.getByRole('status', { hidden: true })).not.toBeVisible();
  });

  it('appears when the connection drops and leaves when it returns', () => {
    setOnline(true);
    render(<OfflineNotice />);

    setOnline(false);
    act(() => void window.dispatchEvent(new Event('offline')));
    expect(screen.getByRole('status')).toHaveTextContent("You're offline");

    setOnline(true);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(screen.getByRole('status', { hidden: true })).not.toBeVisible();
  });
});
