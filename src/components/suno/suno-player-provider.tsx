'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { isSunoHandle } from '@/lib/suno/allowlist';
import type { SunoAccount, SunoHandle, SunoLibraryResponse, SunoTrack, SunoTrackResponse } from '@/lib/suno/types';

const HANDLE_KEY = 'musaix.suno.handle';
const VOLUME_KEY = 'musaix.suno.volume';

type RepeatMode = 'off' | 'all' | 'one';

type SunoPlayerContextValue = {
  handle: SunoHandle;
  account: SunoAccount | null;
  tracks: SunoTrack[];
  queue: SunoTrack[];
  track: SunoTrack | null;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'error';
  error: string | null;
  libraryError: string | null;
  libraryLoading: boolean;
  fallbackNotice: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  ready: boolean;
  setHandle: (handle: SunoHandle) => void;
  playTrack: (track: SunoTrack) => Promise<void>;
  play: () => Promise<void>;
  pause: () => void;
  toggle: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seek: (seconds: number) => void;
  setVolume: (value: number) => void;
  setMuted: (muted: boolean) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addFromUrl: (url: string) => Promise<void>;
  reload: () => Promise<void>;
};

const SunoPlayerContext = createContext<SunoPlayerContextValue | null>(null);

export function SunoPlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const handleTouched = useRef(false);
  const queueRef = useRef<SunoTrack[]>([]);
  const trackRef = useRef<SunoTrack | null>(null);
  const shuffleRef = useRef(false);
  const repeatRef = useRef<RepeatMode>('off');
  const nextRef = useRef<() => Promise<void>>(async () => {});
  const previousRef = useRef<() => Promise<void>>(async () => {});
  const playRef = useRef<() => Promise<void>>(async () => {});
  const pauseRef = useRef<() => void>(() => {});
  const [handle, setHandleState] = useState<SunoHandle>('musaixpro');
  const [account, setAccount] = useState<SunoAccount | null>(null);
  const [tracks, setTracks] = useState<SunoTrack[]>([]);
  const [queue, setQueue] = useState<SunoTrack[]>([]);
  const [track, setTrack] = useState<SunoTrack | null>(null);
  const [status, setStatus] = useState<SunoPlayerContextValue['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [loadedHandle, setLoadedHandle] = useState<SunoHandle | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [muted, setMutedState] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [ready, setReady] = useState(false);

  const syncMediaSession = useCallback((nextTrack: SunoTrack | null, playing: boolean) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    if (!nextTrack) {
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.playbackState = 'none';
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: nextTrack.title,
      artist: `@${nextTrack.handle}`,
      album: 'Suno library',
      artwork: nextTrack.imageUrl ? [{ src: nextTrack.imageUrl, sizes: '512x512', type: 'image/jpeg' }] : []
    });
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, []);

  const playTrack = useCallback(async (nextTrack: SunoTrack) => {
    const audio = audioRef.current;
    if (!audio) return;
    trackRef.current = nextTrack;
    setTrack(nextTrack);
    setError(null);
    setStatus('loading');
    audio.src = nextTrack.audioUrl;
    audio.load();
    try {
      await audio.play();
      setStatus('playing');
      syncMediaSession(nextTrack, true);
    } catch {
      setStatus('paused');
      setError('Press play to start this Suno clip.');
      syncMediaSession(nextTrack, false);
    }
  }, [syncMediaSession]);

  const play = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio || !trackRef.current) return;
    try {
      await audio.play();
      setStatus('playing');
      setError(null);
      syncMediaSession(trackRef.current, true);
    } catch {
      setError('Press play to start this Suno clip.');
    }
  }, [syncMediaSession]);

  const pause = useCallback(() => {
    audioRef.current?.pause();
    setStatus(trackRef.current ? 'paused' : 'idle');
    syncMediaSession(trackRef.current, false);
  }, [syncMediaSession]);

  const next = useCallback(async () => {
    const list = queueRef.current;
    const current = trackRef.current;
    if (!list.length) return;
    if (repeatRef.current === 'one' && current) {
      await playTrack(current);
      return;
    }
    const index = current ? list.findIndex(item => item.id === current.id) : -1;
    const candidate = shuffleRef.current
      ? list[Math.floor(Math.random() * list.length)]
      : list[index + 1] ?? (repeatRef.current === 'all' ? list[0] : null);
    if (candidate) await playTrack(candidate);
    else pause();
  }, [pause, playTrack]);

  const previous = useCallback(async () => {
    const audio = audioRef.current;
    const list = queueRef.current;
    const current = trackRef.current;
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    if (!list.length) return;
    const index = current ? list.findIndex(item => item.id === current.id) : 0;
    const candidate = list[index - 1] ?? (repeatRef.current === 'all' ? list[list.length - 1] : list[0]);
    if (candidate) await playTrack(candidate);
  }, [playTrack]);

  const applyLibrary = useCallback((nextHandle: SunoHandle, payload: SunoLibraryResponse) => {
    setAccount(payload.account);
    setTracks(payload.tracks ?? []);
    setQueue(payload.tracks ?? []);
    queueRef.current = payload.tracks ?? [];
    setLibraryError(payload.error);
    setLoadedHandle(nextHandle);
    if (!trackRef.current) setStatus('idle');
  }, []);

  const openFallbackLibrary = useCallback(() => {
    setFallbackNotice('No public clips on @musaixpro yet. Opened @s73rl.');
    setLoadedHandle(null);
    setHandleState('s73rl');
    try { localStorage.setItem(HANDLE_KEY, 's73rl'); } catch { /* private mode */ }
  }, []);

  const loadLibrary = useCallback(async (nextHandle: SunoHandle) => {
    try {
      const response = await fetch(`/api/suno/library?handle=${encodeURIComponent(nextHandle)}`);
      const payload = (await response.json()) as SunoLibraryResponse;
      if (nextHandle === 'musaixpro' && !handleTouched.current && isEmptyPublicLibrary(payload)) {
        openFallbackLibrary();
        return;
      }
      applyLibrary(nextHandle, payload);
    } catch {
      setTracks([]);
      setQueue([]);
      queueRef.current = [];
      setLibraryError('Could not load that Suno library.');
      setLoadedHandle(nextHandle);
      if (!trackRef.current) setStatus('error');
    }
  }, [applyLibrary, openFallbackLibrary]);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    audioRef.current = audio;
    const storedVolume = readStoredVolume();
    audio.volume = storedVolume;
    const hydrate = window.setTimeout(() => {
      const storedHandle = readStoredHandle();
      if (!handleTouched.current && storedHandle) {
        handleTouched.current = true;
        setHandleState(storedHandle);
      }
      setVolumeState(storedVolume);
      setReady(true);
    }, 0);

    const onTime = () => setCurrentTime(audio.currentTime || 0);
    const onDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    const onPlay = () => setStatus('playing');
    const onPause = () => setStatus(trackRef.current ? 'paused' : 'idle');
    const onEnded = () => { void nextRef.current(); };
    const onError = () => {
      setStatus('error');
      setError('That Suno clip could not be played.');
    };
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('durationchange', onDuration);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    if ('mediaSession' in navigator) {
      navigator.mediaSession.setActionHandler('play', () => { void playRef.current(); });
      navigator.mediaSession.setActionHandler('pause', () => pauseRef.current());
      navigator.mediaSession.setActionHandler('previoustrack', () => { void previousRef.current(); });
      navigator.mediaSession.setActionHandler('nexttrack', () => { void nextRef.current(); });
      navigator.mediaSession.setActionHandler('seekto', details => {
        if (typeof details.seekTime === 'number') {
          audio.currentTime = details.seekTime;
          setCurrentTime(details.seekTime);
        }
      });
    }

    return () => {
      window.clearTimeout(hydrate);
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('durationchange', onDuration);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void fetch(`/api/suno/library?handle=${encodeURIComponent(handle)}`)
      .then(async response => (await response.json()) as SunoLibraryResponse)
      .then(payload => {
        if (cancelled) return;
        if (handle === 'musaixpro' && !handleTouched.current && isEmptyPublicLibrary(payload)) {
          openFallbackLibrary();
          return;
        }
        applyLibrary(handle, payload);
      })
      .catch(() => {
        if (cancelled) return;
        setTracks([]);
        setQueue([]);
        queueRef.current = [];
        setLibraryError('Could not load that Suno library.');
        setLoadedHandle(handle);
        if (!trackRef.current) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [applyLibrary, handle, openFallbackLibrary, ready]);

  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { shuffleRef.current = shuffle; }, [shuffle]);
  useEffect(() => { repeatRef.current = repeat; }, [repeat]);
  useEffect(() => { nextRef.current = next; }, [next]);
  useEffect(() => { previousRef.current = previous; }, [previous]);
  useEffect(() => { playRef.current = play; }, [play]);
  useEffect(() => { pauseRef.current = pause; }, [pause]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
  }, [muted]);

  const setHandle = useCallback((nextHandle: SunoHandle) => {
    handleTouched.current = true;
    audioRef.current?.pause();
    if (audioRef.current) {
      audioRef.current.removeAttribute('src');
      audioRef.current.load();
    }
    trackRef.current = null;
    setTrack(null);
    setCurrentTime(0);
    setDuration(0);
    setStatus('idle');
    setError(null);
    setFallbackNotice(null);
    setLoadedHandle(null);
    setHandleState(nextHandle);
    try { localStorage.setItem(HANDLE_KEY, nextHandle); } catch { /* private mode */ }
  }, []);

  const libraryReady = loadedHandle === handle;
  const value = useMemo<SunoPlayerContextValue>(() => ({
    handle,
    account: libraryReady ? account : null,
    tracks: libraryReady ? tracks : [],
    queue: libraryReady ? queue : [],
    track,
    status,
    error,
    libraryError: libraryReady ? libraryError : null,
    libraryLoading: ready && !libraryReady,
    fallbackNotice: libraryReady ? fallbackNotice : null,
    currentTime,
    duration: duration || track?.duration || 0,
    volume,
    muted,
    shuffle,
    repeat,
    ready,
    setHandle,
    playTrack,
    play,
    pause,
    toggle: async () => { if (status === 'playing') pause(); else await play(); },
    next,
    previous,
    seek: seconds => {
      const audio = audioRef.current;
      if (!audio) return;
      const limit = Number.isFinite(audio.duration) ? audio.duration : seconds;
      audio.currentTime = Math.max(0, Math.min(seconds, limit));
      setCurrentTime(audio.currentTime);
    },
    setVolume: nextVolume => {
      const clamped = Math.max(0, Math.min(1, nextVolume));
      setVolumeState(clamped);
      try { localStorage.setItem(VOLUME_KEY, String(clamped)); } catch { /* private mode */ }
    },
    setMuted: setMutedState,
    toggleShuffle: () => setShuffle(value => !value),
    cycleRepeat: () => setRepeat(mode => (mode === 'off' ? 'all' : mode === 'all' ? 'one' : 'off')),
    addFromUrl: async url => {
      setError(null);
      try {
        const response = await fetch('/api/suno/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url })
        });
        const payload = (await response.json()) as SunoTrackResponse;
        if (!payload.track) {
          setError(payload.error || 'That Suno link could not be added.');
          return;
        }
        setQueue(current => current.some(item => item.id === payload.track!.id) ? current : [payload.track!, ...current]);
        setTracks(current => current.some(item => item.id === payload.track!.id) ? current : [payload.track!, ...current]);
        await playTrack(payload.track);
      } catch {
        setError('That Suno link could not be added.');
      }
    },
    reload: () => {
      setLoadedHandle(null);
      return loadLibrary(handle);
    }
  }), [account, currentTime, duration, error, fallbackNotice, handle, libraryError, libraryReady, loadLibrary, muted, next, pause, play, playTrack, previous, queue, ready, repeat, setHandle, shuffle, status, track, tracks, volume]);

  return <SunoPlayerContext.Provider value={value}>{children}</SunoPlayerContext.Provider>;
}

export function useSunoPlayer() {
  const value = useContext(SunoPlayerContext);
  if (!value) throw new Error('useSunoPlayer must be used within SunoPlayerProvider');
  return value;
}

function isEmptyPublicLibrary(payload: SunoLibraryResponse) {
  return !(payload.tracks ?? []).length && (!payload.error || payload.error.startsWith('No public clips on @'));
}

function readStoredHandle(): SunoHandle | null {
  try {
    const stored = localStorage.getItem(HANDLE_KEY);
    return isSunoHandle(stored) ? stored : null;
  } catch {
    return null;
  }
}

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw == null || raw === '') return 0.9;
    const stored = Number(raw);
    return Number.isFinite(stored) ? Math.max(0, Math.min(1, stored)) : 0.9;
  } catch {
    return 0.9;
  }
}
