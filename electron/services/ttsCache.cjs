const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const CACHE_DIR_NAME = 'tts-cache'
const DEFAULT_MAX_FILES = 100
const DEFAULT_MAX_AGE_DAYS = 7

function normalizeTtsText(text) {
  return typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : ''
}

function isTtsCacheDisabled() {
  return process.env.PAKKIE_TTS_DISABLE_CACHE === '1'
}

function getTtsCacheDir(userDataPath, tempDir) {
  const basePath = userDataPath || tempDir
  if (!basePath) {
    throw new Error('userDataPath or tempDir is required for TTS cache access.')
  }
  return path.join(basePath, CACHE_DIR_NAME)
}

function getTtsCacheOptions() {
  return {
    maxFiles: Math.max(1, Number.parseInt(process.env.PAKKIE_TTS_CACHE_MAX_FILES || '', 10) || DEFAULT_MAX_FILES),
    maxAgeDays: Math.max(1, Number.parseInt(process.env.PAKKIE_TTS_CACHE_MAX_AGE_DAYS || '', 10) || DEFAULT_MAX_AGE_DAYS)
  }
}

function createTtsCacheKey({ engine, voice, text, dtype, speed = 1 }) {
  const payload = {
    engine,
    voice,
    text: normalizeTtsText(text),
    dtype,
    speed
  }
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

function getTtsCachePath({ userDataPath, tempDir, cacheKey }) {
  const dir = path.resolve(getTtsCacheDir(userDataPath, tempDir))
  const outputPath = path.resolve(dir, `${cacheKey}.wav`)
  if (!outputPath.startsWith(`${dir}${path.sep}`)) {
    throw new Error('Invalid TTS cache path.')
  }
  return outputPath
}

function readTtsCache({ userDataPath, tempDir, cacheKey }) {
  if (isTtsCacheDisabled()) {
    return null
  }

  const outputPath = getTtsCachePath({ userDataPath, tempDir, cacheKey })
  if (!fs.existsSync(outputPath)) {
    return null
  }

  try {
    fs.utimesSync(outputPath, new Date(), new Date())
  } catch {
    // Cache hits should not fail synthesis just because atime update failed.
  }

  return outputPath
}

function ensureTtsCacheTarget({ userDataPath, tempDir, cacheKey }) {
  const outputPath = getTtsCachePath({ userDataPath, tempDir, cacheKey })
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  return outputPath
}

function pruneTtsCache({ userDataPath, tempDir, keepPath, options = getTtsCacheOptions() }) {
  const dir = getTtsCacheDir(userDataPath, tempDir)
  if (!fs.existsSync(dir)) {
    return { deleted: 0 }
  }

  const resolvedKeepPath = keepPath ? path.resolve(keepPath) : ''
  const cutoff = Date.now() - options.maxAgeDays * 24 * 60 * 60 * 1000
  const entries = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.wav'))
    .map((file) => {
      const fullPath = path.join(dir, file)
      try {
        const stats = fs.statSync(fullPath)
        return { fullPath, mtimeMs: stats.mtimeMs || 0 }
      } catch {
        return { fullPath, mtimeMs: 0 }
      }
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs)

  let deleted = 0
  entries.forEach((entry, index) => {
    if (path.resolve(entry.fullPath) === resolvedKeepPath) {
      return
    }
    if (index < options.maxFiles && entry.mtimeMs >= cutoff) {
      return
    }
    try {
      fs.rmSync(entry.fullPath, { force: true })
      deleted += 1
    } catch {
      // best-effort cache cleanup
    }
  })

  return { deleted }
}

module.exports = {
  createTtsCacheKey,
  ensureTtsCacheTarget,
  getTtsCacheDir,
  normalizeTtsText,
  pruneTtsCache,
  readTtsCache
}
