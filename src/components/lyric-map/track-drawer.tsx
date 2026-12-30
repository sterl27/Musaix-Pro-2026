'use client';

import { useState, type ReactNode } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { LyricMetatagType } from '@/lib/lyric-map/metatags';
import { formatDuration } from '@/lib/lyric-map/export-tracks';
import type { SunoTrackMeta } from '@/lib/lyric-map/suno/types';
import { isSunoCdnUrl } from '@/lib/lyric-map/suno/urls';

const GROUPS: { type: LyricMetatagType; label: string }[] = [
  { type: 'section', label: 'Sections' },
  { type: 'performance', label: 'Performance and production' },
  { type: 'adlib', label: 'Ad-libs' },
];

export function TrackDrawer({ track, onClose }: { track: SunoTrackMeta | null; onClose: () => void }) {
  return (
    <Sheet open={track !== null} onOpenChange={(open) => { if (!open) onClose(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        {track ? <TrackDetails track={track} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function TrackDetails({ track }: { track: SunoTrackMeta }) {
  const cover = track.imageLargeUrl ?? track.imageUrl;
  const duration = formatDuration(track.durationSec);
  return (
    <>
      <SheetHeader className="pr-8 text-left">
        <SheetTitle>{track.title}</SheetTitle>
        <SheetDescription>{track.artistName ?? 'Unknown artist'}{track.artistHandle ? ` · @${track.artistHandle}` : ''}</SheetDescription>
      </SheetHeader>
      {cover && isSunoCdnUrl(cover) ? (
        // The cover stays on Suno's CDN. This page does not proxy or store it.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover} alt="" className="mt-4 aspect-square w-full rounded-xl border border-border object-cover" referrerPolicy="no-referrer" />
      ) : null}
      <dl className="mt-4 space-y-3 text-sm">
        <Field label="Song ID" value={track.id} />
        <Field label="Source" value={track.sourceUrl} />
        <Field label="Artist" value={track.artistName} />
        <Field label="Handle" value={track.artistHandle} />
        <Field label="Persona" value={track.personaName} />
        <Field label="Persona ID" value={track.personaId} />
        <Field label="Styles" value={track.styles} action={<CopyButton text={track.styles ?? ''} label="Copy styles" />} />
        <Field label="Negative tags" value={track.negativeTags} />
        <Field label="Model" value={[track.modelVersion, track.modelName].filter(Boolean).join(' · ') || null} />
        <Field label="Duration" value={duration} />
        <Field label="Plays" value={count(track.playCount)} />
        <Field label="Likes" value={count(track.likeCount)} />
        <Field label="Comments" value={count(track.commentCount)} />
        <Field label="Created" value={track.createdAt} />
        <Field label="Updated" value={track.updatedAt} />
        <Field label="Relation" value={track.relationType} />
        <Field label="Remix" value={yesNo(track.isRemix)} />
        <Field label="Can remix" value={yesNo(track.canRemix)} />
        <Field label="Parent, cover, and extend IDs" value={track.parentIds.length ? track.parentIds.join(', ') : null} />
        <Field label="Small cover" value={track.imageUrl} />
        <Field label="Large cover" value={track.imageLargeUrl} />
        <Field label="Audio URL" value={track.audioUrl} />
        <Field label="Video URL" value={track.videoUrl} />
      </dl>
      {track.concatHistory.length ? (
        <section className="mt-4" aria-label="Concat history">
          <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Concat history</h3>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {track.concatHistory.map((item, index) => <li key={`${item.id}-${index}`}>{item.id}{item.continueAt === null ? '' : ` · continue at ${item.continueAt}s`}</li>)}
          </ul>
        </section>
      ) : null}
      <section className="mt-5" aria-label="Metatags">
        <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Metatags</h3>
        {GROUPS.map((group) => {
          const tags = track.metatags.filter((tag) => tag.type === group.type);
          return (
            <div key={group.type} className="mt-3">
              <h4 className="text-sm font-semibold">{group.label}</h4>
              {tags.length ? <ul className="mt-1 space-y-1 text-sm text-muted-foreground">{tags.map((tag, index) => <li key={`${tag.lineIndex}-${index}`}>{tag.text} <span className="text-xs">line {tag.lineIndex}</span></li>)}</ul> : <p className="mt-1 text-sm text-muted-foreground">None on this page.</p>}
            </div>
          );
        })}
      </section>
      <section className="mt-5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Lyrics</h3>
          <CopyButton text={track.lyrics} label="Copy lyrics" />
        </div>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background/70 p-3 text-sm leading-relaxed">{track.lyrics}</pre>
      </section>
      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-semibold">Embedded JSON</summary>
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-xl border border-border bg-background/70 p-3 text-xs">{JSON.stringify(track.raw, null, 2)}</pre>
      </details>
    </>
  );
}

function Field({ label, value, action }: { label: string; value: string | null; action?: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">{label}</dt>
      <dd className="mt-1 flex items-start justify-between gap-2 break-all text-foreground">
        <span>{value ?? 'Not on this page'}</span>
        {action}
      </dd>
    </div>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="shrink-0 rounded-md border border-border px-2 py-1 text-xs"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        }).catch(() => setCopied(false));
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

function count(value: number | null) {
  return value === null ? null : value.toLocaleString('en-US');
}

function yesNo(value: boolean | null) {
  if (value === null) return null;
  return value ? 'Yes' : 'No';
}
