# Gemini and Google Drive

Musaix Pro uses your own Google Cloud project for two things:

- **Gemini** writes Canvas prompts when `MUSAIX_PROMPT_PROVIDER=gemini`. AI Gateway stays the default, and neither one falls back to the other.
- **Google Drive** keeps your own archive: notes, lyrics, prompts and reports as text files, and audio, video and images as direct uploads, all in one "Musaix Pro" folder in your Drive.

Visitors are still served media from Cloudflare R2 or Supabase storage. Drive is for your archive.

## Google Cloud project

Use the existing Gemini project (the AI Studio "Generative Language Client" project). In the [Google Cloud console](https://console.cloud.google.com), with that project selected:

1. **APIs & Services > Library:** enable **Google Drive API**. The Gemini API (Generative Language API) is already on for AI Studio projects.
2. **Google AI Studio > API keys:** create a key in that project, or reuse one. Restrict it to the Generative Language API.
3. **Google Auth Platform > Branding / Audience:** set up the consent screen. App name Musaix Pro, user type External. While it is in Testing, add your own Google account under Test users. Testing-mode refresh tokens expire after 7 days, so publish the app to Production once it works. `drive.file` is a non-sensitive scope, so publishing needs no Google review.
4. **Google Auth Platform > Data access:** add the scope `https://www.googleapis.com/auth/drive.file`.
5. **Google Auth Platform > Clients:** create an OAuth client of type **Web application** with these authorized redirect URIs:
   - `https://sterlai.com/api/google/drive/callback`
   - `http://localhost:3000/api/google/drive/callback`
   - Add a preview URL only if you want to test Drive on a preview deployment. Google does not accept wildcards.

No service account is used. A service account has no storage in a personal Drive, so files would not land in yours.

## Environment variables

Set these in Vercel (Production and Preview) and in `.env.local`. Never commit them.

| Variable | Where it comes from |
| --- | --- |
| `GOOGLE_GENERATIVE_AI_API_KEY` | AI Studio API key from step 2 |
| `GEMINI_MODEL` | Optional. Defaults to `gemini-flash-latest` |
| `MUSAIX_PROMPT_PROVIDER` | `gemini` to switch Canvas prompts to Gemini |
| `GOOGLE_OAUTH_CLIENT_ID` | OAuth client from step 5 |
| `GOOGLE_OAUTH_CLIENT_SECRET` | OAuth client from step 5 |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Run `openssl rand -base64 32` once and keep the output |
| `GOOGLE_OAUTH_REDIRECT_URI` | Optional. Defaults to `NEXT_PUBLIC_APP_URL` + `/api/google/drive/callback` |
| `GOOGLE_DRIVE_FOLDER_NAME` | Optional. Defaults to `Musaix Pro` |

Changing `GOOGLE_TOKEN_ENCRYPTION_KEY` later disconnects everyone; they connect Drive again.

## Supabase

Apply `supabase/migrations/20261226090000_musaix_google_drive_links.sql`. It adds `public.musaix_google_drive_links` with owner-only RLS. The refresh token is encrypted by the app (AES-256-GCM) before it is written.

## Routes

All routes require a signed-in, non-guest user.

| Route | What it does |
| --- | --- |
| `GET /api/google/drive/connect` | Sends you to Google to allow access, with a one-time state cookie |
| `GET /api/google/drive/callback` | Google returns here. Saves the encrypted token, then goes to `/studio?drive=connected` (or `denied`, `error`) |
| `GET /api/google/drive` | `{ configured, connected, folderId }` |
| `DELETE /api/google/drive` | Revokes access at Google and forgets the token. Files stay in Drive |
| `GET /api/google/drive/files` | Lists files in the Musaix Pro folder |
| `POST /api/google/drive/files` | Saves a text file: `{ name, mimeType, content }`, plain text, Markdown, CSV or JSON, up to 1 MB |
| `POST /api/google/drive/uploads` | Starts a resumable upload for audio, video or an image: `{ name, mimeType, size }`, up to 2 GB. Returns `{ uploadUrl }`; the browser PUTs the file there directly, so large files never pass through a Vercel function |

## What the app can see

`drive.file` lets Musaix Pro see only files and folders it created, or that you opened with it. It cannot read the rest of your Drive.
