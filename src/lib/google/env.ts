import { decodeTokenKey } from './token-crypto';

/**
 * Google settings for Musaix Pro. Every value comes from the environment
 * (Vercel project settings, or .env.local on your machine). Nothing here is a
 * secret default: a missing value turns the feature off instead of guessing.
 */

/** Used when GEMINI_MODEL is unset. Google keeps this alias pointed at its current Flash model. */
export const DEFAULT_GEMINI_MODEL = 'gemini-flash-latest';

export type GeminiConfig = { apiKey: string; model: string };

export function geminiConfig(env: Record<string, string | undefined> = process.env): GeminiConfig | null {
  const apiKey = env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  return { apiKey, model };
}

export type DriveOAuthConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  /** base64 of 32 random bytes, used to encrypt the stored refresh token. */
  encryptionKey: string;
};

export function driveOAuthConfig(env: Record<string, string | undefined> = process.env): DriveOAuthConfig | null {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const encryptionKey = env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim();
  const redirectUri = driveRedirectUri(env);
  // A mistyped key would only fail after Google had issued a token, so check its length up front.
  if (!clientId || !clientSecret || !encryptionKey || !redirectUri || !decodeTokenKey(encryptionKey)) return null;
  return { clientId, clientSecret, redirectUri, encryptionKey };
}

/** GOOGLE_OAUTH_REDIRECT_URI wins; otherwise the callback route under NEXT_PUBLIC_APP_URL. */
export function driveRedirectUri(env: Record<string, string | undefined> = process.env): string | null {
  const explicit = env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (explicit) return explicit;
  const app = env.NEXT_PUBLIC_APP_URL?.trim();
  if (!app) return null;
  try {
    return new URL('/api/google/drive/callback', app).toString();
  } catch {
    return null;
  }
}

/** Name of the Drive folder that Musaix Pro creates and keeps its files in. */
export function driveFolderName(env: Record<string, string | undefined> = process.env): string {
  return env.GOOGLE_DRIVE_FOLDER_NAME?.trim() || 'Musaix Pro';
}
