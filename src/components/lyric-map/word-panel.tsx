import type { ReactNode } from 'react';
import type { LyricBar, LyricNode } from '@/lib/lyric-map/analyze';
import { familyColor } from '@/lib/lyric-map/color';

export function WordPanel({
  word,
  nodes,
  bars,
  onClose,
}: {
  word: string;
  nodes: LyricNode[];
  bars: LyricBar[];
  onClose: () => void;
}) {
  const node = nodes.find((item) => item.word === word);
  const familyWords = new Set(nodes.filter((item) => node && item.familyKey === node.familyKey && item.grouped).map((item) => item.word));
  const hits = bars.filter((bar) => bar.tokens.some((token) => token.word === word));
  const color = familyColor(node?.familyKey ?? word, node?.grouped ?? false);

  return (
    <aside role="region" aria-label={`Bars for ${word}`} className="flex h-full flex-col border-border bg-card/80 lg:border-l">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-primary">Word</p>
          <h2 className="text-2xl font-black tracking-tight" style={{ color }}>{word}</h2>
          <p className="text-sm text-muted-foreground">{node?.count ?? 0} in the map{node?.grouped ? ` · family ${node.familyKey}` : ' · no rhyme partner'}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground hover:text-foreground">Close</button>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {node?.grouped ? (
          <p className="text-sm text-muted-foreground">
            Rhymes with {nodes.filter((item) => familyWords.has(item.word) && item.word !== word).map((item) => item.word).join(', ') || 'itself across bars'}.
          </p>
        ) : null}
        {hits.length ? hits.map((bar) => <BarView key={bar.index} bar={bar} word={word} familyWords={familyWords} color={color} />) : <p className="text-sm text-muted-foreground">This word is not in the current bars.</p>}
      </div>
    </aside>
  );
}

function BarView({ bar, word, familyWords, color }: { bar: LyricBar; word: string; familyWords: Set<string>; color: string }) {
  const last = bar.tokens[bar.tokens.length - 1]?.word;
  const parts: ReactNode[] = [];
  let cursor = 0;
  bar.tokens.forEach((token, index) => {
    parts.push(bar.display.slice(cursor, token.start));
    const selected = token.word === word;
    const inFamily = familyWords.has(token.word);
    const kind = selected ? 'selected' : inFamily && token.word === last ? 'end' : inFamily ? 'internal' : null;
    parts.push(kind ? <mark key={`${token.start}-${index}`} data-rhyme={kind} className="rounded px-0.5" style={{ background: kind === 'selected' ? color : 'transparent', color: kind === 'selected' ? '#07070a' : color, textDecoration: kind === 'end' ? 'underline' : undefined }}>{bar.display.slice(token.start, token.end)}</mark> : <span key={`${token.start}-${index}`}>{bar.display.slice(token.start, token.end)}</span>);
    cursor = token.end;
  });
  parts.push(bar.display.slice(cursor));
  return (
    <article className="rounded-xl border border-border bg-background/60 p-3">
      <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-primary">{bar.section ?? 'Bar'} · {bar.index}</p>
      <p className="mt-1 text-sm leading-relaxed text-foreground">{parts}</p>
    </article>
  );
}
