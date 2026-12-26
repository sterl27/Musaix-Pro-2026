/** Checks for what the browser sends to the Drive routes. */

export const TEXT_MIME_TYPES = new Set(['text/plain', 'text/markdown', 'text/csv', 'application/json']);
export const MAX_TEXT_BYTES = 1_000_000;
/** Large media goes straight from the browser to Google; this caps one file. */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;

export type TextFileInput = { name: string; mimeType: string; content: string };
export type UploadInput = { name: string; mimeType: string; size: number };

export function cleanFileName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!name || name.length > 200) return null;
  return name;
}

export function parseTextFile(payload: unknown): TextFileInput | { error: string } {
  if (!payload || typeof payload !== 'object') return { error: 'Send a name, a type and the text to save.' };
  const { name, mimeType, content } = payload as Record<string, unknown>;
  const cleanName = cleanFileName(name);
  if (!cleanName) return { error: 'Give the file a name of up to 200 characters.' };
  if (typeof mimeType !== 'string' || !TEXT_MIME_TYPES.has(mimeType)) {
    return { error: 'Text files can be plain text, Markdown, CSV or JSON.' };
  }
  if (typeof content !== 'string') return { error: 'Send the text to save.' };
  if (new TextEncoder().encode(content).length > MAX_TEXT_BYTES) return { error: 'Text files are limited to 1 MB here.' };
  return { name: cleanName, mimeType, content };
}

export function parseUpload(payload: unknown): UploadInput | { error: string } {
  if (!payload || typeof payload !== 'object') return { error: 'Send the file name, type and size.' };
  const { name, mimeType, size } = payload as Record<string, unknown>;
  const cleanName = cleanFileName(name);
  if (!cleanName) return { error: 'Give the file a name of up to 200 characters.' };
  if (typeof mimeType !== 'string' || !/^(audio|video|image)\/[\w.+-]+$/.test(mimeType)) {
    return { error: 'Uploads can be audio, video or images.' };
  }
  if (typeof size !== 'number' || !Number.isInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
    return { error: 'Uploads are limited to 2 GB.' };
  }
  return { name: cleanName, mimeType, size };
}
