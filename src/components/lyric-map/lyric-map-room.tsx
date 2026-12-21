'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import '@/components/lyric-map/lyric-map.css';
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
    <main className="lyric-map-room text-foreground">
      <div className="lyric-map-shell mx-auto w-full max-w-[1500px] px-4 py-4 md:px-6">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="max-w-2xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-primary">Lyric Map</p>
            <h1 className="mt-1 text-3xl font-black tracking-tight md:text-4xl">One song, one rhyme map.</h1>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">Paste a verse, or import one public Suno song. The map follows the song you select, and imports stay in this tab.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant={source.kind === 'paste' ? 'default' : 'outline'} size="sm" onClick={() => { setSource({ kind: 'paste' }); setSelectedWord(null); }}>
              Pasted lyrics
            </Button>
            {selectedTrack ? <Badge variant="outline" className="border-primary/40 bg-transparent text-primary">{selectedTrack.title}</Badge> : null}
          </div>
        </header>

        <section aria-label="Lyric map stats" className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <dl className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded-xl border border-white/10 bg-white/10 lg:min-w-[28rem]">
            <Stat label="Bars" value={String(model.stats.bars)} />
            <Stat label="Unique words" value={String(model.stats.uniqueWords)} />
            <Stat label="Rhyme density" value={model.stats.rhymeDensity.toFixed(2)} />
          </dl>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
            <FamilyRow label="Top rhyme families" families={model.stats.topFamilies.map((family) => family.words)} nodes={model.nodes} />
            <p className="text-sm text-muted-foreground">
              <span className="mr-2 text-[11px] font-bold uppercase tracking-[0.16em]">Most repeated</span>
              {model.stats.topWords.length ? model.stats.topWords.map((item) => `${item.word} ${item.count}`).join('  ·  ') : '—'}
            </p>
          </div>
        </section>

        <div className="lyric-map-workspace grid min-h-0 flex-1 gap-3 lg:grid-cols-[19.5rem_minmax(0,1fr)]">
          <div className="lyric-map-rail flex min-h-0 flex-col gap-3 lg:overflow-y-auto lg:pr-1">
            <section className="rounded-2xl border border-white/10 bg-[#100e0c]/90 p-3.5" aria-label="Pasted lyrics">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-black uppercase tracking-[0.16em]">Paste</h2>
                <Button type="button" variant="secondary" size="sm" onClick={() => { setDraft(SAMPLE_LYRICS); setSource({ kind: 'paste' }); setSelectedWord(null); }}>Load sample</Button>
              </div>
              <label htmlFor="lyric-map-lyrics" className="mt-2 block text-xs font-semibold text-muted-foreground">Lyrics</label>
              <textarea
                id="lyric-map-lyrics"
                value={lyrics}
                onChange={(event) => setDraft(event.target.value)}
                rows={7}
                spellCheck={false}
                placeholder="One bar per line."
                className="lyric-map-field mt-1 min-h-32 resize-y"
              />
              <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
                <input type="checkbox" className="size-4 accent-[hsl(var(--primary))]" checked={showStopwords} onChange={(event) => setShowStopwords(event.target.checked)} />
                Show common words
              </label>
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#100e0c]/90 p-3.5" aria-label="Import from Suno">
              <h2 className="text-xs font-black uppercase tracking-[0.16em]">Import from Suno</h2>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">One public song or share link. The page is read, and nothing is written back.</p>
              <form className="mt-2 flex gap-2" onSubmit={onImport}>
                <label htmlFor="suno-link" className="sr-only">Suno link</label>
                <input
                  id="suno-link"
                  value={link}
                  onChange={(event) => { setLink(event.target.value); setImportError(null); }}
                  placeholder="https://suno.com/song/…"
                  inputMode="url"
                  autoComplete="off"
                  disabled={importing}
                  className="lyric-map-field min-w-0 flex-1"
                />
                <Button type="submit" disabled={importing} aria-busy={importing} className="shrink-0 font-bold">{importing ? 'Importing…' : 'Import'}</Button>
              </form>
              {importError ? <p role="alert" className="mt-2 text-sm text-destructive">{importError}</p> : null}
            </section>

            <section className="rounded-2xl border border-white/10 bg-[#100e0c]/90 p-3.5" aria-label="Imported tracks">
              <h2 className="text-xs font-black uppercase tracking-[0.16em]">Imported tracks</h2>
              {tracks.length ? (
                <ul className="mt-2 space-y-2">
                  {tracks.map((track) => {
                    const active = selectedTrack?.id === track.id;
                    const cover = track.imageUrl ?? track.imageLargeUrl;
                    return (
                      <li key={track.id}>
                        <div className={`flex items-center gap-2 rounded-xl border p-2 ${active ? 'border-primary bg-accent' : 'border-white/10 bg-black/20'}`}>
                          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label={track.title} aria-pressed={active} onClick={() => { setSource({ kind: 'track', id: track.id }); setSelectedWord(null); }}>
                            {cover && isSunoCdnUrl(cover) ? (
                              // Cover art stays on Suno's CDN. This page does not proxy or store it.
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={cover} alt="" width={40} height={40} referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
                            ) : <span className="h-10 w-10 shrink-0 rounded-lg bg-muted" />}
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold">{track.title}</span>
                              <span className="block truncate text-xs text-muted-foreground">{track.artistName ?? 'Unknown artist'}{formatDuration(track.durationSec) ? ` · ${formatDuration(track.durationSec)}` : ''}{track.modelVersion ? ` · ${track.modelVersion}` : ''}</span>
                            </span>
                          </button>
                          <Button type="button" variant="ghost" size="sm" aria-label={`Details for ${track.title}`} onClick={() => setDetailsId(track.id)}>Details</Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">Imported songs land here. Select one to map it.</p>}
              <div className="mt-3 border-t border-white/10 pt-3" aria-label="Style tags">
                <p className="text-xs font-black uppercase tracking-[0.16em]">Style tags</p>
                {tags.length ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {tags.map((tag) => <li key={tag.tag}><Badge variant="secondary">{tag.tag} {tag.count}</Badge></li>)}
                  </ul>
                ) : <p className="mt-1 text-xs text-muted-foreground">Style tags from imported songs show up here.</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label htmlFor="export-scope" className="text-xs text-muted-foreground">Export</label>
                  <select id="export-scope" value={exportScope} onChange={(event) => setExportScope(event.target.value === 'selected' ? 'selected' : 'all')} className="lyric-map-field w-auto py-1 text-sm">
                    <option value="all">All imported songs</option>
                    <option value="selected" disabled={!selectedTrack}>Selected song</option>
                  </select>
                  <Button type="button" size="sm" variant="outline" disabled={!exportTracks.length} onClick={() => exportFile('json')}>Export JSON</Button>
                  <Button type="button" size="sm" variant="outline" disabled={!exportTracks.length} onClick={() => exportFile('csv')}>Export CSV</Button>
                </div>
              </div>
            </section>
          </div>

          <section aria-label="Rhyme map" className="lyric-map-stage flex min-h-[26rem] flex-col overflow-hidden rounded-2xl border border-white/10 lg:min-h-0">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
              <p className="text-sm font-semibold">{activeLabel}</p>
              <p className="hidden text-xs text-muted-foreground sm:block">Drag to orbit. Choose a word to see its bars.</p>
            </div>
            <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_15.5rem]">
              <div className="relative min-h-[22rem] lg:min-h-0">
                {graph.nodes.length === 0 ? (
                  <div className="flex h-full min-h-[22rem] items-center justify-center px-6 text-center">
                    <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">Paste a verse or import a song to draw the map.</p>
                  </div>
                ) : webgl === 'on' ? (
                  <div className="absolute inset-0">
                    <LyricGraph nodes={graph.nodes} edges={graph.edges} selected={selectedWord} onSelect={setSelectedWord} onUnavailable={() => setWebglDown(true)} />
                  </div>
                ) : webgl === 'off' ? (
                  <div className="absolute inset-0">
                    <LyricGraph2D nodes={graph.nodes} edges={graph.edges} selected={selectedWord} onSelect={setSelectedWord} reason="Showing a flat map. This browser has no WebGL." />
                  </div>
                ) : <p className="p-4 text-sm text-muted-foreground">Preparing the map…</p>}
              </div>
              <div className="min-h-[14rem] border-t border-white/10 lg:min-h-0 lg:border-t-0 lg:border-l">
                {selectedWord ? <WordPanel word={selectedWord} nodes={model.nodes} bars={model.bars} onClose={() => setSelectedWord(null)} /> : (
                  <div className="flex h-full min-h-[14rem] flex-col lg:min-h-0">
                    <p className="border-b border-white/10 px-4 py-2.5 text-xs text-muted-foreground">Rhyming words share a color.</p>
                    <div role="region" aria-label="Words" className="min-h-0 flex-1 overflow-y-auto p-2">
                      {model.nodes.map((node) => (
                        <button key={node.word} type="button" aria-label={`${node.word}, ${node.count}`} className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-white/5" onClick={() => setSelectedWord(node.word)}>
                          <span className="flex items-center gap-2">
                            <span className="size-2 rounded-full" style={{ background: node.grouped ? familyColor(node.familyKey, true) : '#8d8796' }} />
                            <span className={node.grouped ? 'font-semibold' : undefined} style={node.grouped ? { color: familyColor(node.familyKey, true) } : undefined}>{node.word}</span>
                          </span>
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
      </div>
      <TrackDrawer track={details} onClose={() => setDetailsId(null)} />
    </main>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[#100e0c] px-3 py-2">
      <dt className="whitespace-nowrap text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</dt>
      <dd className="text-xl font-black tracking-tight">{value}</dd>
    </div>
  );
}

function FamilyRow({ label, families, nodes }: { label: string; families: string[][]; nodes: ReturnType<typeof analyzeLyricMap>['nodes'] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</span>
      {families.length ? families.map((words) => {
        const node = nodes.find((item) => item.word === words[0]);
        const color = familyColor(node?.familyKey ?? words[0] ?? '', node?.grouped ?? false);
        return <span key={words.join('/')} className="rounded-full border border-white/10 px-2.5 py-1 text-xs font-semibold" style={{ color }}>{words.join(' · ')}</span>;
      }) : <span className="text-sm text-muted-foreground">—</span>}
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
      return [{ ...spot, word: node.word, grouped: node.grouped, color: familyColor(node.familyKey, node.grouped) }];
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
