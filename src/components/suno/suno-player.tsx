'use client';

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ListMusic,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { SUNO_HANDLES } from '@/lib/suno/types';
import { filterTracks, formatSunoTime } from './format';
import { useSunoPlayer } from './suno-player-provider';

type DocumentPip = {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
};

export function SunoPlayer() {
  const player = useSunoPlayer();
  const [expanded, setExpanded] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [paste, setPaste] = useState('');
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const pipSupported = typeof window !== 'undefined' && 'documentPictureInPicture' in window;
  const playing = player.status === 'playing' || player.status === 'loading';
  const visibleTracks = useMemo(() => filterTracks(player.tracks, query), [player.tracks, query]);

  useEffect(() => {
    if (!pipWindow) return;
    const onHide = () => setPipWindow(null);
    pipWindow.addEventListener('pagehide', onHide);
    return () => pipWindow.removeEventListener('pagehide', onHide);
  }, [pipWindow]);

  const popOut = async () => {
    const api = (window as Window & { documentPictureInPicture?: DocumentPip }).documentPictureInPicture;
    if (!api) return;
    const next = await api.requestWindow({ width: 380, height: 560 });
    copyStyles(next);
    next.document.body.className = 'suno-pip-root';
    setPipWindow(next);
    setExpanded(true);
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (pipWindow || window.matchMedia('(pointer: coarse)').matches) return;
    if ((event.target as HTMLElement).closest('button, input, a')) return;
    const target = event.currentTarget.closest('.suno-player');
    if (!(target instanceof HTMLElement)) return;
    const rect = target.getBoundingClientRect();
    drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (!drag.current) return;
    const width = expanded ? 360 : 280;
    const height = expanded ? 420 : 56;
    const x = clamp(event.clientX - drag.current.dx, 8, window.innerWidth - width - 8);
    const y = clamp(event.clientY - drag.current.dy, 8, window.innerHeight - height - 8);
    setPosition({ x, y });
  };

  const onPointerUp = () => {
    drag.current = null;
  };

  const widget = (
    <section
      className="suno-player"
      aria-label="Suno player"
      data-compact={expanded ? 'false' : 'true'}
      data-docked="true"
      style={position && !pipWindow ? { left: position.x, top: position.y, right: 'auto', bottom: 'auto' } : undefined}
    >
      {expanded ? (
        <div className="suno-card">
          <div className="suno-row suno-drag" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
            <div className="suno-accounts" role="group" aria-label="Suno account">
              {SUNO_HANDLES.map(handle => (
                <button
                  key={handle}
                  className="suno-chip"
                  aria-pressed={player.handle === handle}
                  onClick={() => player.setHandle(handle)}
                >
                  @{handle}
                </button>
              ))}
            </div>
            <div className="suno-row">
              <button
                className="suno-icon"
                aria-label={pipSupported ? 'Pop out Suno player' : 'Pop out is unavailable in this browser'}
                title={pipSupported ? 'Pop out over other windows' : 'Always-on-top pop out needs desktop Chrome or Edge'}
                disabled={!pipSupported || Boolean(pipWindow)}
                onClick={() => void popOut()}
              >
                <PictureInPicture2 size={16} />
              </button>
              <button className="suno-icon" aria-label="Collapse Suno player" onClick={() => setExpanded(false)}>
                <Minimize2 size={16} />
              </button>
            </div>
          </div>

          <div className="suno-row">
            {player.track?.imageUrl ? <span className="suno-art lg" style={{ backgroundImage: `url(${player.track.imageUrl})`, backgroundSize: 'cover' }} /> : <span className="suno-art lg" />}
            <div className="suno-meta">
              <strong className="suno-title">{player.track?.title ?? 'Choose a Suno clip'}</strong>
              <span className="suno-kicker">{player.track ? `@${player.track.handle}` : `@${player.handle}`}</span>
            </div>
          </div>

          {player.track?.tags.length ? (
            <div className="suno-tags">
              {player.track.tags.map(tag => <span key={tag}>{tag}</span>)}
            </div>
          ) : null}

          <div className="suno-row" style={{ justifyContent: 'center' }}>
            <button className="suno-icon" aria-label="Previous Suno track" disabled={!player.track} onClick={() => void player.previous()}>
              <SkipBack size={18} />
            </button>
            <button
              className="suno-play"
              aria-label={playing ? 'Pause Suno track' : 'Play Suno track'}
              disabled={!player.track}
              onClick={() => void player.toggle()}
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button className="suno-icon" aria-label="Next Suno track" disabled={!player.track} onClick={() => void player.next()}>
              <SkipForward size={18} />
            </button>
            <button className="suno-icon" aria-label={player.shuffle ? 'Disable Suno shuffle' : 'Enable Suno shuffle'} aria-pressed={player.shuffle} onClick={player.toggleShuffle}>
              <Shuffle size={16} />
            </button>
            <button className="suno-icon" aria-label={`Suno repeat ${player.repeat}`} onClick={player.cycleRepeat}>
              {player.repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
            </button>
          </div>

          <div className="suno-progress">
            <time>{formatSunoTime(player.currentTime)}</time>
            <input
              aria-label="Seek Suno track"
              type="range"
              min="0"
              max={player.duration || 0}
              step="0.1"
              value={Math.min(player.currentTime, player.duration || 0)}
              disabled={!player.duration}
              onChange={event => player.seek(Number(event.target.value))}
            />
            <time>{formatSunoTime(player.duration)}</time>
          </div>

          <div className="suno-row">
            <div className="suno-volume">
              <button className="suno-icon" aria-label={player.muted ? 'Unmute Suno player' : 'Mute Suno player'} onClick={() => player.setMuted(!player.muted)}>
                {player.muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>
              <input
                aria-label="Suno volume"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={player.volume}
                onChange={event => player.setVolume(Number(event.target.value))}
              />
            </div>
            <button className="suno-text-btn" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(open => !open)}>
              <ListMusic size={16} /> Tracklist
            </button>
          </div>

          <form
            className="suno-row"
            onSubmit={event => {
              event.preventDefault();
              const url = paste.trim();
              if (!url) return;
              void player.addFromUrl(url).then(() => setPaste(''));
            }}
          >
            <input
              className="suno-paste"
              aria-label="Paste a Suno track URL"
              placeholder="Paste a Suno song link"
              value={paste}
              onChange={event => setPaste(event.target.value)}
            />
            <button className="suno-chip" type="submit">Add</button>
          </form>

          {player.libraryLoading ? (
            <p className="suno-status" role="status">Loading @{player.handle} library…</p>
          ) : player.libraryError || player.error ? (
            <p className="suno-status" data-error={Boolean(player.error)} role="status">{player.error ?? player.libraryError}</p>
          ) : player.fallbackNotice ? (
            <p className="suno-status" role="status">{player.fallbackNotice}</p>
          ) : null}

          {drawerOpen ? (
            <div className="suno-drawer">
              <input
                className="suno-search"
                aria-label="Search Suno tracks"
                placeholder="Search this library"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
              {player.libraryLoading ? null : visibleTracks.length ? (
                <ol className="suno-list">
                  {visibleTracks.map(track => (
                    <li key={track.id}>
                      <button aria-current={player.track?.id === track.id} onClick={() => void player.playTrack(track)}>
                        <strong>{track.title}</strong>
                        <small>@{track.handle} · {formatSunoTime(track.duration)}</small>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : query.trim() || !player.libraryError ? (
                <p className="suno-status">{query.trim() ? 'No matching public clips.' : 'This library is empty.'}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className="suno-pill">
          <button className="suno-icon suno-drag" aria-label="Move Suno player" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
            {player.track?.imageUrl ? <span className="suno-art" style={{ backgroundImage: `url(${player.track.imageUrl})`, backgroundSize: 'cover' }} /> : <span className="suno-art" />}
          </button>
          <div className="suno-meta">
            <strong>{player.track?.title ?? 'Suno library'}</strong>
            <span>@{player.handle}</span>
          </div>
          <button
            className="suno-play"
            aria-label={playing ? 'Pause Suno track' : 'Play Suno track'}
            disabled={!player.track}
            onClick={() => void player.toggle()}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="suno-icon" aria-label="Expand Suno player" onClick={() => setExpanded(true)}>
            <Maximize2 size={16} />
          </button>
        </div>
      )}
    </section>
  );

  if (pipWindow) {
    return (
      <>
        <div className="suno-player" aria-hidden="true" data-compact="true">
          <div className="suno-pill">
            <div className="suno-meta">
              <strong>Suno player is popped out</strong>
              <span>Always on top</span>
            </div>
          </div>
        </div>
        {createPortal(widget, pipWindow.document.body)}
      </>
    );
  }

  return widget;
}

function copyStyles(target: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const css = Array.from(sheet.cssRules).map(rule => rule.cssText).join('\n');
      const style = target.document.createElement('style');
      style.textContent = css;
      target.document.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = target.document.createElement('link');
        link.rel = 'stylesheet';
        link.href = sheet.href;
        target.document.head.appendChild(link);
      }
    }
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}
