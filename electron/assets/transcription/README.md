# Transcription Tool Bundling

Place local transcription binaries here before running `npm run dist`.

Expected filenames on Windows:
- `yt-dlp.exe`
- `whisper.exe`

Electron Builder copies this folder to:
- `resources/transcription` in packaged builds.

At runtime, transcript fallback discovery checks this bundled folder first.