# Pakkie Desktop

Pakkie is an Electron + React desktop app for streamer workflow automation. It helps manage AI co-streamer characters, run stream coaching and social-kit workflows, fetch/transcribe YouTube or Twitch sources, and generate local or cloud TTS responses.

## Features

- **Character Manager**: create co-streamer profiles with system prompts, LLM provider settings, voice engine settings, and local visual assets.
- **Live Session Director**: speak or type to a selected character, generate a short response, play TTS audio, and optionally trigger OBS lip-sync events.
- **Strategy Hub**: fetch transcripts, review streams, generate coaching notes, social posts, hook ideas, clip suggestions, and export selected clips.
- **Coaching Logs**: reopen saved stream reviews, social kits, and clip suggestions.
- **Local-first storage**: credentials and user data stay in Electron's app data folder, not in the repo.

## Tech Stack

- Electron main process: `electron/main.cjs`
- Electron preload bridge: `electron/preload.cjs`
- Renderer UI: `src/` with Vite + React
- Packaging: `electron-builder` Windows NSIS installer
- Local TTS: `kokoro-js` with local Kokoro assets when present
- Cloud LLM/TTS: Google Gemini and OpenRouter through user-provided keys

## Requirements

- Windows 10/11
- Node.js 20 or newer
- npm
- Optional: OBS with obs-websocket enabled
- Optional transcript fallback tools: `yt-dlp` and Whisper

## Install From Source

```powershell
git clone <repo-url>
cd ContentHubManager
npm install
```

Run the development app:

```powershell
npm run dev
```

Build the renderer:

```powershell
npm run build
```

Create the Windows installer:

```powershell
npm run dist
```

The installer is written to `release/`.

## First Run

On first launch, add your own credentials in app settings:

1. Google AI Studio API key
2. OpenRouter API key, if you want OpenRouter fallback or custom OpenRouter models
3. OBS websocket password, if you want OBS lip-sync events
4. OBS websocket port, usually `4455`

Credentials are encrypted with Electron `safeStorage` and written to the local app data folder:

```text
%APPDATA%/<app>/secure-credentials.json
```

Your characters, settings, review history, strategy cache, and TTS cache are also stored under Electron app data. Rebuilding or reinstalling the app does not delete them.

## Model Defaults

- Google LLM default: `gemini-3.1-flash-lite-preview`
- Google TTS default: `gemini-3.1-flash-tts-preview`
- Kokoro local TTS default dtype: `q8`

Useful environment overrides:

```powershell
set GEMINI_MODEL=gemini-3.1-flash-lite-preview
set KOKORO_DTYPE=q8
set PAKKIE_TTS_CACHE_MAX_FILES=100
set PAKKIE_TTS_CACHE_MAX_AGE_DAYS=7
set PAKKIE_TTS_DISABLE_CACHE=1
```

## Kokoro Local TTS Assets

This repository intentionally does **not** track the large ONNX model files. To enable fully local Kokoro TTS from source, place Kokoro ONNX files in:

```text
electron/assets/kokoro/onnx/
```

Expected filenames used by the current local setup:

```text
electron/assets/kokoro/onnx/model_quantized.onnx
electron/assets/kokoro/onnx/model_q8f16.onnx
```

The app also expects tokenizer/config files and voice packs under `electron/assets/kokoro/`. The small tokenizer/config and voice files may be kept in the repo; the heavy ONNX binaries should be downloaded or supplied separately.

During packaging, Electron Builder copies `electron/assets/kokoro` into `resources/kokoro`. At runtime, the bundled Kokoro runner loads assets from that packaged resource path. You can also override the model directory:

```powershell
set KOKORO_MODEL_DIR=C:\path\to\kokoro-assets
```

## Transcript Fallback Tools

The app first tries transcript-provider retrieval for supported sources. If that fails, it can fall back to local audio download and Whisper transcription.

Optional executable/model overrides:

```powershell
set YT_DLP_BIN=C:\path\to\yt-dlp.exe
set WHISPER_BIN=C:\path\to\whisper.exe
set WHISPER_MODEL=base
set WHISPER_LANGUAGE=en
set WHISPER_DOWNLOAD_URL=https://your-host/whisper.exe
```

Bundled binary discovery, when present:

- Packaged app: `<resources>/transcription/yt-dlp(.exe)` and `<resources>/transcription/whisper(.exe)`
- Dev fallback path: `electron/assets/transcription/`

To bundle tools into the installer, place binaries in:

```text
electron/assets/transcription/yt-dlp.exe
electron/assets/transcription/whisper.exe
```

These `.exe` files are ignored by Git by default.

## Validation

Run these before opening a pull request or sharing a build:

```powershell
npm run lint
npm test
npm run build
npm audit --omit=dev
```

## Repository Hygiene

The repo is configured to ignore local/generated data:

- `node_modules/`
- `dist/`
- `release/`
- `.codex-temp/`
- local TTS/cache output
- large Kokoro ONNX binaries
- optional transcript tool executables

Do not commit app data from `%APPDATA%`, API keys, generated installers, local audio output, or downloaded model binaries.

## Third-Party Attribution

Pakkie uses these notable third-party components:

- **Electron**, **Vite**, **React**, and other npm packages listed in `package.json`.
- **Google Gemini API** for user-configured cloud LLM/TTS calls.
- **OpenRouter** for optional user-configured model access.
- **Kokoro TTS / Kokoro-82M ONNX** for local text-to-speech assets when installed locally. The ONNX community Kokoro model is listed on Hugging Face with the `apache-2.0` license. See: `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX`
- **kokoro-js**, used to load and run Kokoro locally. See: `https://www.npmjs.com/package/kokoro-js`
- **yt-dlp** and **Whisper**, optional local transcript fallback tools supplied by the user or installer flow.

Check each upstream project for its current license and redistribution requirements before publishing packaged binaries that include third-party model or executable assets.

## Known Gaps

- Production code signing is not configured.
- The repository does not include heavy ONNX model binaries.
- Whisper fallback requires local CLI dependencies or configured download URLs.
- Some stream-review quality depends on transcript availability and source-platform behavior.
