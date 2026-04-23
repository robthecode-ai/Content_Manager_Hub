const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const BIN_EXT = process.platform === 'win32' ? '.exe' : ''
const MAX_COMMAND_OUTPUT_BYTES = 1024 * 1024

function appendLimitedOutput(current, chunk) {
  const next = current + String(chunk)
  if (Buffer.byteLength(next, 'utf8') <= MAX_COMMAND_OUTPUT_BYTES) {
    return next
  }
  return next.slice(Math.max(0, next.length - MAX_COMMAND_OUTPUT_BYTES))
}

function extractYouTubeVideoId(input) {
  if (!input || typeof input !== 'string') {
    throw new Error('YouTube URL or video ID is required.')
  }

  const value = input.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) {
    return value
  }

  try {
    const url = new URL(value)
    if (url.hostname.includes('youtube.com')) {
      const v = url.searchParams.get('v')
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) {
        return v
      }
      const parts = url.pathname.split('/').filter(Boolean)
      const last = parts[parts.length - 1]
      if (last && /^[a-zA-Z0-9_-]{11}$/.test(last)) {
        return last
      }
    }
    if (url.hostname === 'youtu.be') {
      const candidate = url.pathname.replace('/', '')
      if (/^[a-zA-Z0-9_-]{11}$/.test(candidate)) {
        return candidate
      }
    }
  } catch {
    // treat as invalid below
  }

  throw new Error('Invalid YouTube URL or video ID.')
}

function extractTwitchVideoId(input) {
  if (!input || typeof input !== 'string') {
    throw new Error('Twitch VOD URL is required.')
  }

  try {
    const url = new URL(input.trim())
    if (!url.hostname.includes('twitch.tv')) {
      throw new Error('Invalid Twitch VOD URL.')
    }

    const parts = url.pathname.split('/').filter(Boolean)
    const videosIndex = parts.findIndex((part) => part === 'videos')
    const candidate = videosIndex !== -1 ? parts[videosIndex + 1] : ''
    if (candidate && /^\d+$/.test(candidate)) {
      return candidate
    }
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error('Invalid Twitch VOD URL.')
    }
    throw error
  }

  throw new Error('Invalid Twitch VOD URL.')
}

function detectSupportedSource(input) {
  const value = typeof input === 'string' ? input.trim() : ''
  if (!value) {
    throw new Error('A source URL or video ID is required.')
  }

  if (/(youtube\.com|youtu\.be)/i.test(value) || /^[a-zA-Z0-9_-]{11}$/.test(value)) {
    return { platform: 'youtube', value }
  }

  if (/twitch\.tv/i.test(value)) {
    return { platform: 'twitch', value }
  }

  throw new Error('Unsupported source. Use a YouTube video/link or a Twitch VOD link.')
}

async function defaultTranscriptFetcher(videoId) {
  const mod = await import('youtube-transcript')
  return mod.YoutubeTranscript.fetchTranscript(videoId)
}

function normalizeTranscriptRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('Transcript unavailable for this video.')
  }

  const segments = rows
    .map((row) => {
      const text = typeof row?.text === 'string' ? row.text.trim() : ''
      const offset = Number(row?.offset)
      const duration = Number(row?.duration)
      if (!text || !Number.isFinite(offset)) {
        return null
      }
      const startMs = Math.max(0, Math.round(offset))
      const endMs = Number.isFinite(duration) ? Math.max(startMs + 1, Math.round(offset + duration)) : startMs + 2000
      return { text, startMs, endMs }
    })
    .filter(Boolean)

  if (segments.length === 0) {
    throw new Error('Transcript did not contain usable text segments.')
  }

  return segments
}

function runCommand(command, args, options = {}) {
  const { signal, ...spawnOptions } = options
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
      env: {
        ...process.env,
        PYTHONIOENCODING: process.env.PYTHONIOENCODING || 'utf-8',
        PYTHONUTF8: process.env.PYTHONUTF8 || '1'
      },
      ...spawnOptions
    })
    let stdout = ''
    let stderr = ''
    let aborted = false

    if (signal) {
      if (signal.aborted) {
        child.kill()
      } else {
        signal.addEventListener(
          'abort',
          () => {
            aborted = true
            child.kill()
          },
          { once: true }
        )
      }
    }

    child.stdout.on('data', (chunk) => {
      stdout = appendLimitedOutput(stdout, chunk)
    })
    child.stderr.on('data', (chunk) => {
      stderr = appendLimitedOutput(stderr, chunk)
    })
    child.on('error', (error) => {
      reject(error)
    })
    child.on('close', (code) => {
      if (aborted || signal?.aborted) {
        reject(new Error('Operation cancelled.'))
        return
      }
      if (code === 0) {
        resolve({ stdout, stderr })
        return
      }
      reject(new Error((stderr || stdout || `Exit code ${code}`).trim()))
    })
  })
}

async function assertCliAvailable(command, label) {
  const available = await commandExists(command)
  if (!available) {
    throw new Error(`${label} CLI is not available. Install it or set a valid executable path.`)
  }
}

function commandExists(command) {
  return new Promise((resolve) => {
    const child = spawn(command, ['--version'], {
      stdio: 'ignore',
      shell: false,
      env: {
        ...process.env,
        PYTHONIOENCODING: process.env.PYTHONIOENCODING || 'utf-8',
        PYTHONUTF8: process.env.PYTHONUTF8 || '1'
      }
    })
    child.on('error', () => resolve(false))
    child.on('close', (code) => resolve(code === 0 || code === 1 || code === 2))
  })
}

function getBundledToolPath(toolName) {
  const binaryName = `${toolName}${BIN_EXT}`
  const explicitEnvKey = toolName === 'yt-dlp' ? 'YT_DLP_BIN' : 'WHISPER_BIN'
  const candidates = [
    process.env[explicitEnvKey],
    process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR
      ? path.join(process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR, binaryName)
      : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'transcription', binaryName) : null,
    path.join(__dirname, '..', 'assets', 'transcription', binaryName)
  ].filter(Boolean)

  return candidates.find((candidate) => fs.existsSync(candidate)) || toolName
}

function findGeneratedAudioFile(tmpDir) {
  return fs
    .readdirSync(tmpDir)
    .map((name) => path.join(tmpDir, name))
    .find((candidate) => {
      const lower = candidate.toLowerCase()
      return fs.statSync(candidate).isFile() && !lower.endsWith('.json') && !lower.endsWith('.vtt') && !lower.endsWith('.srt')
    })
}

function readWhisperTranscriptRows(tmpDir) {
  const transcriptFile = fs
    .readdirSync(tmpDir)
    .map((name) => path.join(tmpDir, name))
    .find((candidate) => candidate.endsWith('.json') && fs.statSync(candidate).isFile())

  if (!transcriptFile || !fs.existsSync(transcriptFile)) {
    throw new Error('Whisper did not produce a transcript JSON output.')
  }

  const parsed = JSON.parse(fs.readFileSync(transcriptFile, 'utf8'))
  const whisperSegments = Array.isArray(parsed?.segments) ? parsed.segments : []
  return whisperSegments.map((segment) => ({
    text: segment?.text ?? '',
    offset: Number(segment?.start) * 1000,
    duration: (Number(segment?.end) - Number(segment?.start)) * 1000
  }))
}

async function getVideoMetadata(sourceUrl, { signal } = {}) {
  const ytDlpBin = getBundledToolPath('yt-dlp')
  await assertCliAvailable(ytDlpBin, 'yt-dlp')
  const { stdout } = await runCommand(
    ytDlpBin,
    ['--quiet', '--no-warnings', '--dump-single-json', '--skip-download', sourceUrl],
    { signal }
  )
  const parsed = JSON.parse(stdout)
  return {
    id: typeof parsed?.id === 'string' ? parsed.id : '',
    title: typeof parsed?.title === 'string' ? parsed.title : '',
    durationSeconds: Number.isFinite(parsed?.duration) ? parsed.duration : null,
    uploader: typeof parsed?.uploader === 'string' ? parsed.uploader : ''
  }
}

async function defaultLocalWhisperTranscriber(
  sourceUrl,
  { signal, onStatus, sourceLabel = 'video', metadata = null } = {}
) {
  const ytDlpBin = getBundledToolPath('yt-dlp')
  const whisperBin = getBundledToolPath('whisper')
  const whisperModel = process.env.WHISPER_MODEL || 'base'
  const whisperLanguage = process.env.WHISPER_LANGUAGE || 'en'
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-whisper-'))
  const label = typeof sourceLabel === 'string' && sourceLabel.trim() ? sourceLabel.trim() : 'video'
  const sourceName = metadata?.title || label

  onStatus?.({ stage: 'fallback-check', message: 'Checking local transcript dependencies...', percent: 20 })
  await assertCliAvailable(ytDlpBin, 'yt-dlp')
  await assertCliAvailable(whisperBin, 'whisper')

  try {
    const outputTemplate = path.join(tmpDir, 'audio.%(ext)s')
    onStatus?.({
      stage: 'fallback-download',
      message: `Downloading ${label} audio for local transcription...`,
      percent: 42
    })
    await runCommand(
      ytDlpBin,
      [
        '--quiet',
        '--no-warnings',
        '--extract-audio',
        '--audio-format',
        'mp3',
        '--output',
        outputTemplate,
        sourceUrl
      ],
      { signal }
    )

    const audioFile = findGeneratedAudioFile(tmpDir)
    if (!audioFile) {
      throw new Error(`Failed to download ${label} audio for local transcription.`)
    }

    onStatus?.({
      stage: 'fallback-transcribe',
      message: `Running local Whisper transcription for ${sourceName}...`,
      percent: 65
    })
    await runCommand(
      whisperBin,
      [
        audioFile,
        '--model',
        whisperModel,
        '--language',
        whisperLanguage,
        '--output_format',
        'json',
        '--output_dir',
        tmpDir,
        '--fp16',
        'False'
      ],
      { signal }
    )

    return readWhisperTranscriptRows(tmpDir)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

async function fetchYouTubeTranscript(
  input,
  {
    transcriptFetcher = defaultTranscriptFetcher,
    localTranscriber = defaultLocalWhisperTranscriber,
    signal,
    onStatus
  } = {}
) {
  const videoId = extractYouTubeVideoId(input)
  const sourceUrl = `https://www.youtube.com/watch?v=${videoId}`
  let primaryError = null

  try {
    onStatus?.({ stage: 'primary-fetch', message: 'Fetching YouTube transcript...', percent: 12 })
    const rows = await transcriptFetcher(videoId)
    const segments = normalizeTranscriptRows(rows)
    return {
      videoId,
      title: '',
      creator: '',
      durationSeconds: segments.length ? Math.ceil((segments[segments.length - 1].endMs || 0) / 1000) : null,
      text: segments.map((segment) => segment.text).join(' '),
      segments,
      provider: 'youtube-transcript',
      platform: 'youtube'
    }
  } catch (error) {
    primaryError = error
  }

  try {
    onStatus?.({
      stage: 'fallback-start',
      message: `Primary transcript fetch failed (${primaryError?.message || 'unknown error'}). Trying local Whisper fallback...`,
      percent: 16
    })
    const metadata = await getVideoMetadata(sourceUrl, { signal }).catch(() => null)
    const fallbackRows = await localTranscriber(sourceUrl, {
      cause: primaryError,
      signal,
      onStatus,
      sourceLabel: 'YouTube',
      metadata
    })
    const segments = normalizeTranscriptRows(fallbackRows)
    return {
      videoId,
      title: metadata?.title || '',
      creator: metadata?.uploader || '',
      durationSeconds: metadata?.durationSeconds || null,
      text: segments.map((segment) => segment.text).join(' '),
      segments,
      provider: 'local-whisper',
      platform: 'youtube'
    }
  } catch (fallbackError) {
    throw new Error(
      `Transcript fetch failed via primary provider (${primaryError?.message || 'unknown error'}) and local Whisper fallback (${fallbackError.message}).`
    )
  }
}

async function fetchTwitchTranscript(
  input,
  {
    localTranscriber = defaultLocalWhisperTranscriber,
    metadataFetcher = getVideoMetadata,
    signal,
    onStatus
  } = {}
) {
  const videoId = extractTwitchVideoId(input)
  const sourceUrl = `https://www.twitch.tv/videos/${videoId}`

  onStatus?.({ stage: 'source-resolve', message: 'Resolving Twitch VOD metadata...', percent: 10 })
  const metadata = await metadataFetcher(sourceUrl, { signal }).catch(() => ({
    id: videoId,
    title: '',
    durationSeconds: null,
    uploader: ''
  }))

  try {
    const rows = await localTranscriber(sourceUrl, {
      signal,
      onStatus,
      sourceLabel: 'Twitch',
      metadata
    })
    const segments = normalizeTranscriptRows(rows)
    return {
      videoId,
      title: metadata?.title || '',
      creator: metadata?.uploader || '',
      durationSeconds: metadata?.durationSeconds || null,
      text: segments.map((segment) => segment.text).join(' '),
      segments,
      provider: 'local-whisper',
      platform: 'twitch'
    }
  } catch (error) {
    throw new Error(`Twitch transcript fetch failed via local Whisper (${error.message}).`)
  }
}

async function fetchSourceTranscript(input, options = {}) {
  const source = detectSupportedSource(input)
  if (source.platform === 'youtube') {
    return fetchYouTubeTranscript(source.value, options)
  }
  return fetchTwitchTranscript(source.value, options)
}

async function getLocalTranscriptFallbackStatus() {
  const ytDlpBin = getBundledToolPath('yt-dlp')
  const whisperBin = getBundledToolPath('whisper')
  const ytDlpReady = await commandExists(ytDlpBin)
  const whisperReady = await commandExists(whisperBin)

  return {
    ready: ytDlpReady && whisperReady,
    binaries: {
      ytDlpBin,
      whisperBin
    },
    checks: {
      ytDlpReady,
      whisperReady
    }
  }
}

module.exports = {
  detectSupportedSource,
  extractTwitchVideoId,
  extractYouTubeVideoId,
  fetchSourceTranscript,
  fetchTwitchTranscript,
  fetchYouTubeTranscript,
  normalizeTranscriptRows,
  getLocalTranscriptFallbackStatus
}
