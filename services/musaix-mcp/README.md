# MUSAIX Pro MCP · local, read-only v0.1

Two tools, no DAW writes, no audio upload, no hosted endpoint. The service plugs into Codex as a local process using stdio. It lives under `services/musaix-mcp/` in the MUSAIX Pro source tree and does not replace or modify the audio API.

| Tool | Default local behavior | Explicit public-reference behavior |
| --- | --- | --- |
| `search_tracks` | Search a single configured JSON catalogue; distinct takes keep distinct IDs. | Send a public search to MusicBrainz. Results include recording ID, duration and version notes, when listed. |
| `get_recording_evidence` | Read selected catalogue metadata. It does not open audio, verify it, or contact a provider. | Inspect one MusicBrainz recording and up to three listed ISRCs against Deezer. |

The server treats a missing code, provider failure, or duration disagreement as unverified; it does not substitute title-only audio. `provider_reports_preview` means that Deezer returned a preview URL for an ISRC and the reported duration agrees within 3 seconds. This is **not proof the audio was heard or measured**. Nothing marks a master as approved.

## Windows PowerShell · install the sample

From the repository root, run these one line at a time. If you received the standalone ZIP instead, extract it into the repository root first. Python 3.12 and the Codex CLI need to be available. Use the sample before connecting a real file.

```powershell
cd services/musaix-mcp
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
$catalog = (Resolve-Path .\examples\catalog.example.json).Path
$python = (Resolve-Path .\.venv\Scripts\python.exe).Path
$server = (Resolve-Path .\server.py).Path
codex mcp add musaix-pro --env "MUSAIX_CATALOG_PATH=$catalog" -- $python $server
codex mcp get musaix-pro
```

The last two commands register this server in the current user's Codex configuration. If that name already exists, inspect it first rather than overwriting it. To undo this sample registration, run `codex mcp remove musaix-pro`. No global settings are changed merely by extracting the package or running the tests.

Start a fresh Codex session and ask: “Use MUSAIX Pro to find Fixture Song in the local catalogue, then show evidence for `demo-alt`.” Expect two distinct rows and the selected alternate with audio `not_checked`.

## Use your own catalogue

Point `MUSAIX_CATALOG_PATH` at one owner-selected, absolute JSON path. Keep it outside the repository. The format is `{"recordings":[{"id":"a-stable-id","title":"Name","artist":"Artist","version":"Alt","duration_ms":180000}]}`; optional `mbid` is only a metadata link in local mode. Duplicate IDs are rejected. No arbitrary path can be passed to a tool. The service returns only whitelisted metadata, not file paths, lyrics, vocals, or arbitrary notes.

**Local processing is not the same as model secrecy.** The server does not send local catalogue data to MusicBrainz or Deezer, but results appear to the Codex client and can enter its conversation context. Select a non-sensitive export for testing. Use `scope:"public_reference"` only for public track names you intend to send to MusicBrainz. No API key or tunnel is needed.

## Verification and limits

- Source baseline: `sterl27/Musaix-Pro-2026` at `4964ec6f7362d5c8bd52b985f3ed8376131fe349`. This change adds the service only; no Vercel deployment or Ableton configuration is included.
- Six automated tests cover the stdio tool contract, local metadata privacy, distinct takes, missing recording codes, provider conflicts, and unavailable providers.
- Codex app-server discovered both tools in an isolated configuration. User's Windows installation is not assumed. Live MusicBrainz requests from the test environment returned `provider_unavailable`; provider availability is not verified on the workstation.
- There is no analysis, export, session inspection, or DAW control in this version. Before adding an Ableton tool, prove one local read-only session check on a disposable Set with the chosen bridge and its exact version.
