import type { Metadata } from 'next';
import Link from 'next/link';
import { GatewayFrame } from '@/components/gateway/shell';

export const metadata: Metadata = { title: 'Privacy Policy', description: 'How MUSAIX Pro collects, uses, stores, and shares information, including Google Drive data.' };

export default function PrivacyPage() {
  return (
    <GatewayFrame>
      <article className="brief-head legal-doc">
        <p className="gw-kicker">Effective December 30, 2026</p>
        <h1>Privacy Policy</h1>
        <p>
          This policy describes what MUSAIX Pro (sterlai.com) collects, where it goes, and the choices you have. It covers the
          website and the Studio, Audio, Canvas, Research, Visualizer, and Module One rooms.
        </p>

        <h2>Account information</h2>
        <p>
          Accounts are handled by Supabase. You can create an account with an email address and password, or continue with
          GitHub, X, or Google. When you use one of those sign-in providers, Supabase receives the basic profile information
          that provider shares for sign-in, such as your email address and name. Supabase stores your account and keeps you
          signed in with session cookies. If bot protection is turned on, the sign-in, sign-up, and password reset forms use
          hCaptcha or Cloudflare Turnstile.
        </p>

        <h2>What you create in MUSAIX Pro</h2>
        <ul>
          <li>
            <strong>Module One.</strong> When you are signed in, your brief drafts, submitted versions, and projects are saved
            to your account in Supabase. When you paste into a brief field, the app records which field was pasted into and how
            many characters, not the pasted text.
          </li>
          <li>
            <strong>Canvas.</strong> References, prompts, projects, and exports you save are stored in Supabase under your
            account.
          </li>
          <li>
            <strong>Audio.</strong> A song you open without saving stays on your device. A song you choose to save goes to your
            private library: the file is stored in private Supabase storage and its details in your account. Saved tracks can be
            measured and summarized, and the reports are stored with your account. Lyric analysis runs in your browser; a lyric
            report is stored only when you choose to save it.
          </li>
          <li>
            <strong>Research.</strong> Artist research looks up public records and does not write your notes to Supabase.
          </li>
        </ul>

        <h2>Google Drive</h2>
        <p>
          If you connect Google Drive, MUSAIX Pro asks Google for one permission:{' '}
          <code>https://www.googleapis.com/auth/drive.file</code>. This lets the app see, create, and change only the files and
          folders it creates in your Drive, or that you open with it. It cannot read the rest of your Drive.
        </p>
        <ul>
          <li>
            <strong>How it is used.</strong> The app uses this access to keep a &quot;Musaix Pro&quot; folder in your Drive and to
            list, save, and upload files you choose to put there, such as notes, lyrics, prompts, reports, audio, video, and
            images.
          </li>
          <li>
            <strong>How it is stored.</strong> Google returns a refresh token. The app encrypts it (AES-256-GCM) before saving it
            in Supabase, in a row only your account can read. During connecting, a signed, short-lived cookie holds the request
            state.
          </li>
          <li>
            <strong>How it is shared.</strong> Google Drive data is sent only to Google, to carry out the actions you ask for. It
            is not sold, not used for advertising, and not sent to AI providers.
          </li>
          <li>
            <strong>How to revoke access or delete it.</strong> You can disconnect Google Drive from the <Link href="/settings/account">Account</Link> page. Disconnecting
            revokes the app&apos;s access at Google and deletes the stored token. You can also remove access at{' '}
            <a href="https://myaccount.google.com/permissions" rel="noreferrer">
              myaccount.google.com/permissions
            </a>
            . Files already in your Drive stay there until you delete them. Deleting your account from the Account page
            also disconnects Google Drive. To ask for deletion of data stored in your MUSAIX Pro account, contact [CONTACT EMAIL].
          </li>
        </ul>
        <p>
          MUSAIX Pro&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{' '}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>

        <h2>Service providers</h2>
        <ul>
          <li>Supabase stores accounts, saved work, and private audio files.</li>
          <li>Vercel hosts the site.</li>
          <li>
            When an AI feature runs, the text it needs, such as a Canvas reference or the measurements of a saved track, is sent
            to the configured provider: Vercel AI Gateway, Google Gemini, or OpenAI. Artist research does not call a model.
          </li>
          <li>Saved audio can be sent to the audio measurement service configured for this app.</li>
          <li>
            The player can play public songs from the S73RL library on Suno. The server requests those public songs from Suno;
            you do not sign in to Suno.
          </li>
          <li>Artist research sends the artist name or link you look up to MusicBrainz, English Wikipedia, and Wikidata.</li>
        </ul>

        <h2>Cookies and browser storage</h2>
        <p>
          Supabase session cookies keep you signed in, and a short-lived cookie protects the Google Drive connection. Your
          browser also keeps a few preferences on your device: the two-track pattern and tempo, the player&apos;s library and
          volume, and visualizer sensitivity. The site does not use analytics or advertising cookies.
        </p>

        <h2>Your choices</h2>
        <p>
          You can sign out at any time and reset your password from the sign-in page. To delete your account yourself, open
          the <Link href="/settings/account">Account</Link> page, choose Delete account, and type DELETE to confirm. This
          disconnects Google Drive, deletes your saved briefs, Canvas work, lyric reports, and private audio files, and then
          deletes your account. To ask what is stored about you, or to ask for it to be deleted, contact [CONTACT EMAIL].
        </p>

        <h2>Changes and contact</h2>
        <p>
          If this policy changes, the new version will be posted on this page with a new effective date. Questions can be sent to
          [CONTACT EMAIL]. See also the <Link href="/terms">Terms of Service</Link>.
        </p>
      </article>
    </GatewayFrame>
  );
}
