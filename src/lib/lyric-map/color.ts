function hslToHex(hue: number, sat: number, light: number) {
  const a = sat * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = light - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Stable color for a rhyme family. Words with no rhyme partner stay slate. */
export function familyColor(key: string, grouped: boolean) {
  if (!grouped) return '#6e6878';
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return hslToHex((hash >>> 0) % 360, 0.72, 0.62);
}
