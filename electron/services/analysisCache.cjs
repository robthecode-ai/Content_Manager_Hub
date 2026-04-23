const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const CACHE_DIR_NAME = 'strategy-cache'
const CACHE_KEY_PATTERN = /^[a-f0-9]{64}$/i
const DEFAULT_MAX_CACHE_ENTRIES = 100
const DEFAULT_MAX_CACHE_AGE_DAYS = 30

function getStrategyCacheDir(userDataPath) {
  if (!userDataPath) {
    throw new Error('userDataPath is required for strategy cache access.')
  }
  return path.join(userDataPath, CACHE_DIR_NAME)
}

function createCacheKey(payload) {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex')
}

function getCachePath(userDataPath, cacheKey) {
  if (!CACHE_KEY_PATTERN.test(String(cacheKey || ''))) {
    throw new Error('Invalid strategy cache key.')
  }
  const dir = path.resolve(getStrategyCacheDir(userDataPath))
  const cachePath = path.resolve(dir, `${cacheKey}.json`)
  if (!cachePath.startsWith(`${dir}${path.sep}`)) {
    throw new Error('Invalid strategy cache path.')
  }
  return cachePath
}

function getRetentionOptions() {
  return {
    maxEntries: Math.max(1, Number.parseInt(process.env.PAKKIE_MAX_STRATEGY_CACHE_ENTRIES || '', 10) || DEFAULT_MAX_CACHE_ENTRIES),
    maxAgeDays:
      Math.max(1, Number.parseInt(process.env.PAKKIE_MAX_STRATEGY_CACHE_AGE_DAYS || '', 10) || DEFAULT_MAX_CACHE_AGE_DAYS)
  }
}

function pruneStrategyCache(userDataPath, options = getRetentionOptions()) {
  const dir = getStrategyCacheDir(userDataPath)
  if (!fs.existsSync(dir)) {
    return { deleted: 0 }
  }

  const cutoff = Date.now() - options.maxAgeDays * 24 * 60 * 60 * 1000
  const entries = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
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
    if (index < options.maxEntries && entry.mtimeMs >= cutoff) {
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

function readStrategyCache(userDataPath, cacheKey) {
  const cachePath = getCachePath(userDataPath, cacheKey)
  if (!fs.existsSync(cachePath)) {
    return null
  }

  try {
    const raw = fs.readFileSync(cachePath, 'utf8')
    return JSON.parse(raw)
  } catch {
    return null
  }
}

function writeStrategyCache(userDataPath, cacheKey, payload) {
  const cachePath = getCachePath(userDataPath, cacheKey)
  fs.mkdirSync(path.dirname(cachePath), { recursive: true })
  fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2), 'utf8')
  pruneStrategyCache(userDataPath)
  return cachePath
}

module.exports = {
  createCacheKey,
  getStrategyCacheDir,
  pruneStrategyCache,
  readStrategyCache,
  writeStrategyCache
}
