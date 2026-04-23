const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { normalizeFileName } = require('./videoExport.cjs')

const BIN_EXT = process.platform === 'win32' ? '.exe' : ''
const MAX_COMMAND_OUTPUT_BYTES = 1024 * 1024

function appendLimitedOutput(current, chunk) {
  const next = current + String(chunk)
  if (Buffer.byteLength(next, 'utf8') <= MAX_COMMAND_OUTPUT_BYTES) {
    return next
  }
  return next.slice(Math.max(0, next.length - MAX_COMMAND_OUTPUT_BYTES))
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function getBundledToolPath(toolName) {
  const binaryName = `${toolName}${BIN_EXT}`
  const explicitEnvKey =
    toolName === 'yt-dlp'
      ? 'YT_DLP_BIN'
      : toolName === 'ffmpeg'
        ? 'FFMPEG_BIN'
        : toolName === 'ffprobe'
          ? 'FFPROBE_BIN'
          : ''
  const candidates = [
    explicitEnvKey ? process.env[explicitEnvKey] : null,
    process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR
      ? path.join(process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR, binaryName)
      : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'transcription', binaryName) : null,
    path.join(__dirname, '..', 'assets', 'transcription', binaryName)
  ].filter(Boolean)

  return candidates.find((candidate) => fs.existsSync(candidate)) || toolName
}

function commandExists(command, args = ['--version']) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: 'ignore', shell: false })
    child.on('error', () => resolve(false))
    child.on('close', (code) => resolve(code === 0 || code === 1 || code === 2))
  })
}

async function assertCliAvailable(command, label, args) {
  const available = await commandExists(command, args)
  if (!available) {
    throw new Error(`${label} CLI is not available. Install it or set a valid executable path.`)
  }
}

function getExistingPathType(value) {
  const normalized = normalizeString(value)
  if (!normalized) {
    return ''
  }
  try {
    if (!fs.existsSync(normalized)) {
      return ''
    }
    const stats = fs.statSync(normalized)
    if (stats.isDirectory()) {
      return 'directory'
    }
    if (stats.isFile()) {
      return 'file'
    }
  } catch {
    return ''
  }
  return ''
}

function resolveBinaryDirectory(value) {
  const pathType = getExistingPathType(value)
  if (pathType === 'directory') {
    return value
  }
  if (pathType === 'file') {
    return path.dirname(value)
  }
  return ''
}

function prependPathDirs(env, dirs) {
  const uniqueDirs = [...new Set((Array.isArray(dirs) ? dirs : []).filter(Boolean))]
  if (!uniqueDirs.length) {
    return { ...env }
  }
  return {
    ...env,
    PATH: [uniqueDirs.join(path.delimiter), env?.PATH || process.env.PATH || ''].filter(Boolean).join(path.delimiter)
  }
}

function runCommand(command, args, options = {}) {
  const { signal, ...spawnOptions } = options
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: false,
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

function formatSectionTime(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

function buildOutputFileName({ title, clipTitle, index }) {
  const pieces = [normalizeString(title) || 'stream', normalizeString(clipTitle) || `clip-${index + 1}`]
    .filter(Boolean)
    .join(' - ')
  return normalizeFileName(pieces)
}

function findExportedClipFile(tmpDir) {
  const files = fs
    .readdirSync(tmpDir)
    .map((name) => path.join(tmpDir, name))
    .filter((candidate) => fs.statSync(candidate).isFile())
  if (!files.length) {
    throw new Error('No clip file was generated.')
  }
  return files[0]
}

async function resolveClipExportToolchain() {
  const ytDlpBin = getBundledToolPath('yt-dlp')
  const ffmpegBin = getBundledToolPath('ffmpeg')
  const ffprobeBin = getBundledToolPath('ffprobe')

  await assertCliAvailable(ytDlpBin, 'yt-dlp', ['--version'])
  await assertCliAvailable(ffmpegBin, 'ffmpeg', ['-version'])
  await assertCliAvailable(ffprobeBin, 'ffprobe', ['-version'])

  const ffmpegDir = resolveBinaryDirectory(ffmpegBin)
  const ffprobeDir = resolveBinaryDirectory(ffprobeBin)

  return {
    ytDlpBin,
    ffmpegArgs: ffmpegDir ? ['--ffmpeg-location', ffmpegDir] : [],
    env: prependPathDirs(
      {
        ...process.env,
        PYTHONIOENCODING: 'utf-8',
        PYTHONUTF8: '1'
      },
      [ffmpegDir, ffprobeDir]
    )
  }
}

async function exportSourceClips({
  source,
  clips,
  downloadsPath,
  title,
  signal,
  onStatus
}) {
  const normalizedSource = normalizeString(source)
  if (!normalizedSource) {
    throw new Error('A source URL is required for clip export.')
  }
  if (!Array.isArray(clips) || clips.length === 0) {
    throw new Error('At least one suggested clip is required for export.')
  }
  if (!downloadsPath) {
    throw new Error('downloadsPath is required for clip export.')
  }

  const { ytDlpBin, ffmpegArgs, env } = await resolveClipExportToolchain()

  const savedClips = []

  for (let index = 0; index < clips.length; index += 1) {
    const clip = clips[index]
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-source-clip-'))

    try {
      const start = formatSectionTime(Number(clip?.startMs) || 0)
      const end = formatSectionTime(Number(clip?.endMs) || 0)
      onStatus?.({
        stage: 'clip-export',
        message: `Exporting clip ${index + 1} of ${clips.length}...`,
        percent: Math.min(98, 10 + Math.round(((index + 1) / clips.length) * 88))
      })

      await runCommand(
        ytDlpBin,
        [
          '--force-overwrites',
          '--no-part',
          '--no-warnings',
          '--download-sections',
          `*${start}-${end}`,
          '--force-keyframes-at-cuts',
          ...ffmpegArgs,
          '--remux-video',
          'mp4',
          '--output',
          path.join(tmpDir, 'clip.%(ext)s'),
          normalizedSource
        ],
        {
          signal,
          env
        }
      )

      const exportedFile = findExportedClipFile(tmpDir)
      const fileName = buildOutputFileName({ title, clipTitle: clip?.title, index })
      const destinationPath = path.join(downloadsPath, fileName)
      fs.mkdirSync(path.dirname(destinationPath), { recursive: true })
      fs.copyFileSync(exportedFile, destinationPath)

      savedClips.push({
        startMs: Number(clip?.startMs) || 0,
        endMs: Number(clip?.endMs) || 0,
        title: normalizeString(clip?.title) || `Clip ${index + 1}`,
        reason: normalizeString(clip?.reason) || 'Suggested stream moment',
        path: destinationPath,
        exportedAt: new Date().toISOString()
      })
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  return savedClips
}

module.exports = {
  exportSourceClips,
  prependPathDirs,
  resolveBinaryDirectory,
  resolveClipExportToolchain
}
