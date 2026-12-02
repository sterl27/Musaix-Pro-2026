import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PRESETS } from '@/lib/two-track/presets';
import { TwoTrackStudio } from '@/components/two-track/two-track-studio';

describe('TwoTrackStudio', () => {
  it('renders without an AudioContext and keeps cloud behind a configuration check', () => {
    render(<TwoTrackStudio />);
    expect(screen.getByRole('heading', { name: '2-Track Recorder' })).toBeInTheDocument();
    expect(screen.getByTestId('play')).toHaveTextContent(/play/i);
    expect(screen.getByTestId('cloud')).toBeInTheDocument();
    expect(screen.queryByTestId('save-take')).not.toBeInTheDocument();
  });
  it('toggles sequencer steps', () => {
    render(<TwoTrackStudio />);
    const cell = screen.getByTestId('cell-clap-3');
    const before = cell.getAttribute('aria-pressed');
    fireEvent.click(cell);
    expect(cell.getAttribute('aria-pressed')).not.toBe(before);
  });
  it('switches to the audio beat drop zone', () => {
    render(<TwoTrackStudio />);
    fireEvent.click(screen.getByTestId('mode-audio'));
    expect(screen.getByTestId('drop')).toHaveTextContent(/drop an mp3/i);
  });
  it('filters patches and applies the real engine groove preset', () => {
    render(<TwoTrackStudio />);
    const preset = PRESETS[1];
    fireEvent.change(screen.getByRole('textbox', { name: 'Search patches' }), { target: { value: preset.display_name } });
    const patch = screen.getByRole('button', { name: new RegExp(preset.display_name) });
    fireEvent.click(patch);
    expect(patch).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('bpm')).toHaveValue(preset.tempo);
    fireEvent.change(screen.getByRole('textbox', { name: 'Search patches' }), { target: { value: 'does-not-exist' } });
    expect(screen.getByText('No matching grooves.')).toBeInTheDocument();
  });
  it('keeps mixer gain and mute controls wired and unavailable instruments disabled', () => {
    render(<TwoTrackStudio />);
    fireEvent.change(screen.getByRole('slider', { name: 'Beat volume' }), { target: { value: '0.42' } });
    expect(screen.getByRole('slider', { name: 'Beat volume' })).toHaveValue('0.42');
    fireEvent.click(screen.getByRole('button', { name: 'Mute beat' }));
    expect(screen.getByRole('button', { name: 'Mute beat' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /SYNTH/ })).toBeDisabled();
  });

});
