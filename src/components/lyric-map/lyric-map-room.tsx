'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LyricGraph2D } from '@/components/lyric-map/lyric-graph-2d';
import { TrackDrawer } from '@/components/lyric-map/track-drawer';
import { WordPanel } from '@/components/lyric-map/word-panel';
import { analyzeLyricMap } from '@/lib/lyric-map/analyze';
import { familyColor } from '@/lib/lyric-map/color';
import { downloadText, formatDuration, styleTagCounts, tracksToCsv, tracksToJson } from '@/lib/lyric-map/export-tracks';
import { layoutGraph } from '@/lib/lyric-map/layout';
import { SAMPLE_LYRICS } from '@/lib/lyric-map/sample';
import { readStoredLyrics, writeStoredLyrics } from '@/lib/lyric-map/storage';
import type { SunoTrackMeta } from '@/lib/lyric-map/suno/types';
import { isSunoCdnUrl } from '@/lib/lyric-map/suno/urls';

const LyricGraph = dynamic(() => import('@/components/lyric-map/lyric-graph').then((mod) => mod.LyricGraph), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-muted-foreground">Loading the 3D map…</p>,
});

type Webgl = 'unknown' | 'on' | 'off';
type Source = { kind: 'paste' } | { kind: 'track'; id: string };

function emptySubscribe() {
  return () => {};
}

export function LyricMapRoom() {
  const storedLyrics = useSyncExternalStore(emptySubscribe, () => readStoredLyrics(window.localStorage), () => '');
  const webglSupport = useSyncExternalStore(emptySubscribe, readWebglSupport, () => 'unknown' as const);
  const [draft, setDraft] = useState<string | null>(null);
  const [showStopwords, setShowStopwords] = useState(false);
  const [source, setSource] = useState<Source>({ kind: 'paste' });
  const [tracks, setTracks] = useState<SunoTrackMeta[]>([]);
  const [link, setLink] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [webglDown, setWebglDown] = useState(false);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [exportScope, setExportScope] = useState<'selected' | 'all'>('all');
  const lyrics = draft ?? storedLyrics;
  const webgl: Webgl = webglDown ? 'off' : webglSupport;

  useEffect(() => {
    if (draft === null) return;
    writeStoredLyrics(window.localStorage, draft);
  }, [draft]);

  const selectedTrack = source.kind === 'track' ? tracks.find((track) => track.id === source.id) ?? null : null;
  const activeLyrics = selectedTrack?.lyrics ?? lyrics;
  const activeLabel = selectedTrack ? selectedTrack.title : 'Pasted lyrics';
  const model = useMemo(() => analyzeLyricMap(activeLyrics, { includeStopwords: showStopwords }), [activeLyrics, showStopwords]);
  const graph = useMemo(() => buildGraph(model.nodes, model.edges), [model.nodes, model.edges]);
  const tags = useMemo(() => styleTagCounts(tracks), [tracks]);
  const details = tracks.find((track) => track.id === detailsId) ?? null;
  const exportTracks = exportScope === 'selected' ? (selectedTrack ? [selectedTrack] : []) : tracks;

  async function onImport(event: FormEvent) {
    event.preventDefault();
    const url = link.trim();
    if (!url) {
      setImportError('Paste one Suno song link.');
      return;
    }
    setImporting(true);
    setImportError(null);
    try {
      const response = await fetch('/api/lyric-map/suno', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      });
      const payload = (await response.json()) as { track?: SunoTrackMeta; error?: string };
      if (!response.ok || !payload.track) {
        setImportError(payload.error || 'The song could not be imported.');
        return;
      }
      const track = payload.track;
      setTracks((current) => [...current.filter((item) => item.id !== track.id), track]);
      setSource({ kind: 'track', id: track.id });
      setSelectedWord(null);
      setLink('');
    } catch {
      setImportError('The song could not be imported.');
    } finally {
      setImporting(false);
    }
  }

  function exportFile(kind: 'json' | 'csv') {
    if (!exportTracks.length) return;
    const stamp = new Date().toISOString().slice(0, 10);
    if (kind === 'json') downloadText(`suno-tracks-${stamp}.json`, 'application/json', tracksToJson(exportTracks));
    else downloadText(`suno-tracks-${stamp}.csv`, 'text/csv', tracksToCsv(exportTracks));
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-4 md:px-8 md:py-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-primary">Lyric Map</p>
          <h1 className="text-3xl font-black tracking-tight md:text-4xl">One song, one rhyme map.</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Paste a verse, or import one public Suno song at a time. The map follows the song you select. Imports stay in this tab.</p>
        </div>
        <Badge variant="outline" className="border-primary/40 text-primary">{activeLabel}</Badge>
      </header>

      <section aria-label="Lyric map stats">
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Bars" value={String(model.stats.bars)} />
          <Stat label="Unique words" value={String(model.stats.uniqueWords)} />
          <Stat label="Rhyme density" value={model.stats.rhymeDensity.toFixed(2)} />
          <Stat label="Top rhyme families" value={model.stats.topFamilies.map((family) => family.words.join('/')).join(', ') || '—'} />
          <Stat label="Most repeated" value={model.stats.topWords.map((item) => `${item.word} ${item.count}`).join(', ') || '—'} />
        </dl>
      </section>

      <div className="grid items-start gap-4 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4">
          <section className="rounded-xl border border-border bg-card/80 p-4" aria-label="Pasted lyrics">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black uppercase tracking-wide">Paste</h2>
              <Button type="button" variant={source.kind === 'paste' ? 'default' : 'outline'} size="sm" onClick={() => { setSource({ kind: 'paste' }); setSelectedWord(null); }}>
                Pasted lyrics
              </Button>
            </div>
            <label htmlFor="lyric-map-lyrics" className="mt-3 block text-xs font-semibold text-muted-foreground">Lyrics</label>
            <textarea
              id="lyric-map-lyrics"
              value={lyrics}
              onChange={(event) => setDraft(event.target.value)}
              rows={8}
              spellCheck={false}
              placeholder="One bar per line."
              className="mt-1 w-full resize-y rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed"
            />
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" size="sm" onClick={() => { setDraft(SAMPLE_LYRICS); setSource({ kind: 'paste' }); setSelectedWord(null); }}>Load sample</Button>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" checked={showStopwords} onChange={(event) => setShowStopwords(event.target.checked)} />
                Show common words
              </label>
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card/80 p-4" aria-label="Import from Suno">
            <h2 className="text-sm font-black uppercase tracking-wide">Import from Suno</h2>
            <p className="mt-1 text-xs text-muted-foreground">One public suno.com/song or suno.com/s link. Nothing is written back to Suno.</p>
            <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={onImport}>
              <label htmlFor="suno-link" className="sr-only">Suno link</label>
              <input
                id="suno-link"
                value={link}
                onChange={(event) => { setLink(event.target.value); setImportError(null); }}
                placeholder="https://suno.com/song/…"
                inputMode="url"
                autoComplete="off"
                disabled={importing}
                className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <Button type="submit" disabled={importing} aria-busy={importing}>{importing ? 'Importing…' : 'Import'}</Button>
            </form>
            {importError ? <p role="alert" className="mt-2 text-sm text-destructive">{importError}</p> : null}
          </section>

          <section className="rounded-xl border border-border bg-card/80 p-4" aria-label="Imported tracks">
            <h2 className="text-sm font-black uppercase tracking-wide">Imported tracks</h2>
            {tracks.length ? (
              <ul className="mt-3 space-y-2">
                {tracks.map((track) => {
                  const active = selectedTrack?.id === track.id;
                  const cover = track.imageUrl ?? track.imageLargeUrl;
                  return (
                    <li key={track.id} className={`rounded-xl border p-2 ${active ? 'border-primary bg-accent' : 'border-border'}`}>
                      <div className="flex gap-2">
                        {cover && isSunoCdnUrl(cover) ? (
                          // Cover art stays on Suno's CDN. This page does not proxy or store it.
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cover} alt="" width={56} height={56} referrerPolicy="no-referrer" className="h-14 w-14 shrink-0 rounded-md object-cover" />
                        ) : <div className="h-14 w-14 shrink-0 rounded-md bg-muted" />}
                        <div className="min-w-0 flex-1">
                          <button type="button" className="block w-full truncate text-left text-sm font-bold" aria-pressed={active} onClick={() => { setSource({ kind: 'track', id: track.id }); setSelectedWord(null); }}>
                            {track.title}
                          </button>
                          <p className="truncate text-xs text-muted-foreground">{track.artistName ?? 'Unknown artist'}{formatDuration(track.durationSec) ? ` · ${formatDuration(track.durationSec)}` : ''}{track.modelVersion ? ` · ${track.modelVersion}` : ''}</p>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {track.styles?.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 4).map((tag) => <Badge key={tag} variant="outline" className="text-[10px]">{tag}</Badge>)}
                          </div>
                        </div>
                        <Button type="button" variant="ghost" size="sm" onClick={() => setDetailsId(track.id)}>Details for {track.title}</Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">Imported songs land here. Select one to map it.</p>}
          </section>

          <section className="rounded-xl border border-border bg-card/80 p-4" aria-label="Style tags">
            <h2 className="text-sm font-black uppercase tracking-wide">Style tags</h2>
            {tags.length ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {tags.map((tag) => <li key={tag.tag}><Badge variant="secondary">{tag.tag} {tag.count}</Badge></li>)}
              </ul>
            ) : <p className="mt-2 text-sm text-muted-foreground">Style tags from imported songs show up here.</p>}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <label htmlFor="export-scope" className="text-xs text-muted-foreground">Export</label>
              <select id="export-scope" value={exportScope} onChange={(event) => setExportScope(event.target.value === 'selected' ? 'selected' : 'all')} className="rounded-md border border-input bg-background px-2 py-1 text-sm">
                <option value="all">All imported songs</option>
                <option value="selected" disabled={!selectedTrack}>Selected song</option>
              </select>
              <Button type="button" size="sm" variant="outline" disabled={!exportTracks.length} onClick={() => exportFile('json')}>Export JSON</Button>
              <Button type="button" size="sm" variant="outline" disabled={!exportTracks.length} onClick={() => exportFile('csv')}>Export CSV</Button>
            </div>
          </section>
        </div>

        <section aria-label="Rhyme map" className="overflow-hidden rounded-xl border border-border bg-card/80">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_18rem]">
            <div className="relative h-[28rem] bg-[radial-gradient(circle_at_center,rgba(255,178,111,0.16),transparent_55%)]">
              {graph.nodes.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Paste a verse or import a song to draw the map.</p> : webgl === 'on' ? (
                <LyricGraph nodes={graph.nodes} edges={graph.edges} selected={selectedWord} onSelect={setSelectedWord} onUnavailable={() => setWebglDown(true)} />
              ) : webgl === 'off' ? (
                <LyricGraph2D nodes={graph.nodes} edges={graph.edges} selected={selectedWord} onSelect={setSelectedWord} reason="Showing a flat map. This browser has no WebGL." />
              ) : <p className="p-4 text-sm text-muted-foreground">Preparing the map…</p>}
            </div>
            <div className="h-[28rem] border-t border-border lg:border-t-0">
              {selectedWord ? <WordPanel word={selectedWord} nodes={model.nodes} bars={model.bars} onClose={() => setSelectedWord(null)} /> : (
                <div className="flex h-full flex-col">
                  <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground">Choose a word. Rhyming words share a color.</p>
                  <div role="region" aria-label="Words" className="min-h-0 flex-1 overflow-y-auto p-2">
                    {model.nodes.map((node) => (
                      <button key={node.word} type="button" aria-label={`${node.word}, ${node.count}`} className="flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-sm hover:bg-accent" onClick={() => setSelectedWord(node.word)}>
                        <span style={{ color: familyColor(node.familyKey, node.grouped) }}>{node.word}</span>
                        <span className="text-xs text-muted-foreground">{node.count}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
      <TrackDrawer track={details} onClose={() => setDetailsId(null)} />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card/80 px-3 py-2">
      <dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-sm font-semibold">{value}</dd>
    </div>
  );
}

function buildGraph(nodes: ReturnType<typeof analyzeLyricMap>['nodes'], edges: ReturnType<typeof analyzeLyricMap>['edges']) {
  const top = nodes.slice(0, 60);
  const ids = new Set(top.map((node) => node.id));
  const visibleEdges = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target));
  const laid = layoutGraph(top, visibleEdges);
  const place = new Map(laid.map((node) => [node.id, node]));
  return {
    edges: visibleEdges,
    nodes: top.flatMap((node) => {
      const spot = place.get(node.id);
      if (!spot) return [];
      return [{ ...spot, word: node.word, color: familyColor(node.familyKey, node.grouped) }];
    }),
  };
}

let webglCache: 'on' | 'off' | null = null;

function readWebglSupport() {
  if (webglCache) return webglCache;
  webglCache = canUseWebgl() ? 'on' : 'off';
  return webglCache;
}

function canUseWebgl() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
