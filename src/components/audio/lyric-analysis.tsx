'use client';
import { useDeferredValue, useId, useMemo, useState, type CSSProperties } from 'react';
import { Eraser } from 'lucide-react';
import { analyzeLyrics, MAX_LYRICS_CHARS, validBpm, type LyricAnalysis } from '@/lib/lyrics/analyze';
import { defaultTitle } from '@/lib/lyrics/reports';
import { SavedLyricReports, SaveLyricReport, type ReportAccount } from './lyric-reports';

const percent = (value: number) => `${Math.round(value * 100)}%`;
const rhymeStyle = (letter: string): CSSProperties | undefined =>
  letter === 'X' ? undefined : ({ '--rhyme-hue': String((letter.charCodeAt(0) - 65) * 47 % 360) } as CSSProperties);

function Stats({ analysis }: { analysis: LyricAnalysis }) {
  const { stats, flow } = analysis;
  const items: [string, string, string?][] = [
    ['Lines', String(stats.lines), `${stats.sections} ${stats.sections === 1 ? 'section' : 'sections'}`],
    ['Words', String(stats.words), `${stats.avgWordsPerLine} per line`],
    ['Unique words', String(stats.uniqueWords), `${percent(stats.vocabularyRichness)} of all words`],
    ['Rhyming lines', percent(stats.rhymeDensity), 'end rhymes within a section'],
    ['Syllables per line', String(stats.avgSyllablesPerLine), 'average'],
    ['Internal rhymes', String(stats.internalRhymes), 'echo the line’s end word'],
  ];
  if (flow) {
    items.push(['Syllables per beat', String(flow.avgSyllablesPerBeat), `${flow.feel} at ${flow.bpm} BPM`]);
    items.push(['Syllables per second', String(flow.avgSyllablesPerSecond), 'average delivery']);
  }
  return <dl className="lyric-stats">{items.map(([label, value, note]) => <div key={label}><dt>{label}</dt><dd>{value}</dd>{note ? <span>{note}</span> : null}</div>)}</dl>;
}

export function LyricAnalysisPanel({ account = null, accountsAvailable = false }: { account?: ReportAccount | null; accountsAvailable?: boolean } = {}) {
  const ids = useId();
  const [text, setText] = useState('');
  const [tempo, setTempo] = useState('');
  const [title, setTitle] = useState('');
  const [savedKey, setSavedKey] = useState<string | null>(null);
  const [reportsVersion, setReportsVersion] = useState(0);
  const deferredText = useDeferredValue(text);
  const enteredBpm = tempo.trim() ? Number(tempo) : null;
  const bpm = validBpm(enteredBpm);
  const analysis = useMemo(() => analyzeLyrics(deferredText, { bpm }), [deferredText, bpm]);
  const tempoError = tempo.trim() && !bpm ? 'Use a tempo between 40 and 240 BPM.' : '';
  const reportKey = (lyrics: string, tempoBpm: number | null, name: string) => [account?.key ?? '', lyrics.trim(), tempoBpm ?? '', name.trim() || defaultTitle(lyrics)].join('\u0000');
  const currentKey = reportKey(text, bpm, title);
  const upToDate = deferredText === text;

  return <section className="audio-section lyric-panel" aria-labelledby={`${ids}-title`}>
    <div className="audio-row"><h2 id={`${ids}-title`}>Lyric analysis</h2><span className="audio-section-note">{account ? 'Runs on this device · Saved only when you choose' : 'Runs on this device · Nothing is saved'}</span></div>
    <p className="lyric-intro">Paste your lyrics to see sections, rhyme scheme, syllables and flow. Start a section with a header like [Verse 1] or [Hook], or leave a blank line between sections.</p>
    <div className="lyric-inputs">
      <div className="lyric-field lyric-lyrics"><label htmlFor={`${ids}-lyrics`}>Lyrics</label>
        <textarea id={`${ids}-lyrics`} value={text} maxLength={MAX_LYRICS_CHARS} rows={10} spellCheck={false} placeholder={'[Verse 1]\nCold case on the streets at night\nI keep my circle tight, I keep my vision bright'} onChange={(event) => setText(event.target.value)} />
      </div>
      <div className="lyric-side">
        <div className="lyric-field"><label htmlFor={`${ids}-bpm`}>Tempo (BPM)</label>
          <input id={`${ids}-bpm`} type="number" inputMode="decimal" min={40} max={240} step="any" placeholder="Optional" value={tempo} aria-invalid={Boolean(tempoError)} aria-describedby={`${ids}-tempo`} onChange={(event) => setTempo(event.target.value)} />
        </div>
        <p id={`${ids}-tempo`} className={tempoError ? 'lyric-error' : 'audio-section-note'}>{tempoError || 'Add a tempo to estimate flow. Each line counts as one bar of 4 beats.'}</p>
        <button type="button" className="audio-secondary" disabled={!text && !tempo} onClick={() => { setText(''); setTempo(''); setTitle(''); setSavedKey(null); }}><Eraser size={14} />Clear lyrics</button>
      </div>
    </div>
    {analysis.lines.length ? <div className="lyric-results" aria-live="polite">
      <SaveLyricReport account={account} accountsAvailable={accountsAvailable} title={title} onTitle={setTitle} lyrics={text} bpm={bpm} analysis={upToDate && !tempoError ? analysis : null} saved={savedKey === currentKey} onSaved={() => { setSavedKey(currentKey); setReportsVersion((v) => v + 1); }} />
      <Stats analysis={analysis} />
      {analysis.flow?.densestLine ? <p className="lyric-callout">Busiest line: “{analysis.flow.densestLine.text}”, about {analysis.flow.densestLine.syllablesPerBeat} syllables per beat.</p> : null}
      <ol className="lyric-sections">{analysis.sections.map((section) => <li key={section.id}>
        <div className="lyric-section-head"><h3>{section.label}</h3><span>Rhyme scheme <b>{section.scheme}</b></span></div>
        <ol className="lyric-lines">{section.lines.map((line) => <li key={line.id}>
          <span className={`lyric-rhyme${line.rhyme === 'X' ? ' none' : ''}`} style={rhymeStyle(line.rhyme)} title={line.rhyme === 'X' ? 'No end rhyme in this section' : `Rhymes with other ${line.rhyme} lines`}>{line.rhyme === 'X' ? '·' : line.rhyme}</span>
          <span className="lyric-line-text">{line.text}</span>
          <span className="lyric-line-meta">{line.syllables} syl{line.syllablesPerBeat !== null ? ` · ${line.syllablesPerBeat}/beat` : ''}{line.internalRhymes ? ` · ${line.internalRhymes} internal` : ''}</span>
        </li>)}</ol>
      </li>)}</ol>
      <div className="lyric-extras">
        <div><h3>Repeated lines</h3>{analysis.repeatedLines.length ? <ul>{analysis.repeatedLines.map((line) => <li key={line.text}>“{line.text}” <span>×{line.count}</span></li>)}</ul> : <p className="audio-section-note">No line repeats yet. A hook usually does.</p>}</div>
        <div><h3>Most used words</h3>{analysis.topWords.length ? <ul className="lyric-words">{analysis.topWords.map((word) => <li key={word.word}>{word.word} <span>×{word.count}</span></li>)}</ul> : <p className="audio-section-note">No word repeats yet.</p>}</div>
      </div>
      <p className="audio-section-note lyric-footnote">Estimates come from spelling, not sound, so slant rhymes and accents can be missed.</p>
    </div> : <div className="audio-empty">{text.trim() ? 'Analyzing…' : 'Your analysis shows up here as you paste or type.'}</div>}
    {account ? <SavedLyricReports account={account} version={reportsVersion} onOpen={(report) => { setText(report.lyrics_text); setTempo(report.bpm === null ? '' : String(Number(report.bpm))); setTitle(report.title); setSavedKey(reportKey(report.lyrics_text, validBpm(report.bpm === null ? null : Number(report.bpm)), report.title)); }} /> : null}
  </section>;
}
