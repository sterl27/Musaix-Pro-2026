export type LyricMetatagType = 'section' | 'performance' | 'adlib';

export type LyricMetatag = {
  type: LyricMetatagType;
  text: string;
  /** 0-based index of the raw lyric line this tag sits on. */
  lineIndex: number;
};

const SECTION = /^(?:(?:final|last|opening|big|double)\s+)?(?:intro|verse|pre[-\s]?chorus|post[-\s]?chorus|chorus|pre[-\s]?hook|hook|bridge|outro|refrain|interlude|break(?:down)?|drop|ending|build(?:[-\s]?up)?|skit|coda)(?:\s+[\w-]+)?$/i;

export function isSectionTag(text: string): boolean {
  return SECTION.test(text.trim());
}

export function classifyBracket(text: string): 'section' | 'performance' {
  return isSectionTag(text) ? 'section' : 'performance';
}

/** Bracket tags and parenthetical ad-libs, in source order. */
export function parseMetatags(raw: string): LyricMetatag[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const tags: LyricMetatag[] = [];
  lines.forEach((line, lineIndex) => {
    for (const match of line.matchAll(/\[([^\]\n]{1,80})\]/g)) {
      const text = match[1]?.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      tags.push({ type: classifyBracket(text), text, lineIndex });
    }
    for (const match of line.matchAll(/\(([^()\n]{1,80})\)/g)) {
      const text = match[1]?.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      if (isSectionTag(text)) tags.push({ type: 'section', text, lineIndex });
      else tags.push({ type: 'adlib', text, lineIndex });
    }
  });
  return tags;
}

export function stripBracketTags(line: string): string {
  return line.replace(/\[[^\]\n]*\]/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
}
