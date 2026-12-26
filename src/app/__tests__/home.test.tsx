import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Home from '../home/page';

describe('home', () => {
  it('opens on the suite thesis and the live rooms', () => {
    render(<Home />);

    expect(screen.getByRole('heading', { name: 'AI is the instrument, never the hand.' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Enter Studio' })).toHaveAttribute('href', '/studio');
    expect(screen.getByRole('link', { name: 'Open Audio' })).toHaveAttribute('href', '/audio');

    // The page has no navigation of its own; the shared site navigation lives in the root layout.
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();

    const rooms = screen.getByRole('region', { name: 'Rooms' });
    const hrefs = within(rooms).getAllByRole('link').map(link => link.getAttribute('href'));
    expect(hrefs).toEqual(['/studio', '/audio', '/canvas', '/research', '/visualizer', '/lyric-map']);
    for (const room of ['Studio', 'Audio', 'Canvas', 'Research', 'Visualizer', 'Lyric Map']) {
      expect(within(rooms).getByText(room, { exact: true })).toBeInTheDocument();
    }
  });
});
