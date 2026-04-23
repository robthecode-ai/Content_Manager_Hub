const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const REVIEW_HISTORY_DIR_NAME = 'review-history'
const REVIEW_LOG_ID_PATTERN = /^\d{13,}-[a-f0-9]{12}$/i
const DEFAULT_MAX_REVIEW_LOGS = 100
const DEFAULT_MAX_REVIEW_LOG_AGE_DAYS = 180

function getReviewHistoryDir(userDataPath) {
  if (!userDataPath) {
    throw new Error('userDataPath is required for review history access.')
  }
  return path.join(userDataPath, REVIEW_HISTORY_DIR_NAME)
}

function createReviewLogId() {
  return `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`
}

function assertValidReviewLogId(id) {
  if (!REVIEW_LOG_ID_PATTERN.test(normalizeString(id))) {
    throw new Error('Invalid review log id.')
  }
}

function getReviewLogPath(userDataPath, id) {
  assertValidReviewLogId(id)
  const dir = path.resolve(getReviewHistoryDir(userDataPath))
  const logPath = path.resolve(dir, `${id}.json`)
  if (!logPath.startsWith(`${dir}${path.sep}`)) {
    throw new Error('Invalid review log path.')
  }
  return logPath
}

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function getReviewDisplayName(entry) {
  return (
    normalizeString(entry?.analysisPacket?.title) ||
    normalizeString(entry?.title) ||
    normalizeString(entry?.source) ||
    'Untitled review'
  )
}

function buildReviewLogSummary(entry) {
  return {
    id: normalizeString(entry?.id),
    reviewedAt: normalizeString(entry?.reviewedAt),
    source: normalizeString(entry?.source),
    platform: normalizeString(entry?.platform),
    title: normalizeString(entry?.analysisPacket?.title || entry?.title),
    creator: normalizeString(entry?.analysisPacket?.creator || entry?.creator),
    displayName: getReviewDisplayName(entry),
    cached: Boolean(entry?.cached)
  }
}

function getRetentionOptions() {
  return {
    maxEntries: Math.max(1, Number.parseInt(process.env.PAKKIE_MAX_REVIEW_LOGS || '', 10) || DEFAULT_MAX_REVIEW_LOGS),
    maxAgeDays:
      Math.max(1, Number.parseInt(process.env.PAKKIE_MAX_REVIEW_LOG_AGE_DAYS || '', 10) || DEFAULT_MAX_REVIEW_LOG_AGE_DAYS)
  }
}

function pruneReviewLogEntries(userDataPath, options = getRetentionOptions()) {
  const dir = getReviewHistoryDir(userDataPath)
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
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
        return {
          fullPath,
          reviewedAt: Date.parse(parsed?.reviewedAt || '') || 0
        }
      } catch {
        return { fullPath, reviewedAt: 0 }
      }
    })
    .sort((a, b) => b.reviewedAt - a.reviewedAt)

  let deleted = 0
  entries.forEach((entry, index) => {
    if (index < options.maxEntries && entry.reviewedAt >= cutoff) {
      return
    }
    try {
      fs.rmSync(entry.fullPath, { force: true })
      deleted += 1
    } catch {
      // best-effort retention cleanup
    }
  })

  return { deleted }
}

function createReviewLogEntry(userDataPath, payload) {
  const id = createReviewLogId()
  const reviewedAt = new Date().toISOString()
  const entry = {
    id,
    reviewedAt,
    ...payload
  }

  const logPath = getReviewLogPath(userDataPath, id)
  fs.mkdirSync(path.dirname(logPath), { recursive: true })
  fs.writeFileSync(logPath, JSON.stringify(entry, null, 2), 'utf8')
  pruneReviewLogEntries(userDataPath)
  return { id, reviewedAt, path: logPath, entry }
}

function readReviewLogEntry(userDataPath, id) {
  const logPath = getReviewLogPath(userDataPath, id)
  if (!fs.existsSync(logPath)) {
    throw new Error('Review log was not found.')
  }

  const raw = fs.readFileSync(logPath, 'utf8')
  const parsed = JSON.parse(raw)
  return parsed
}

function updateReviewLogEntry(userDataPath, id, updates) {
  const existing = readReviewLogEntry(userDataPath, id)
  const next = {
    ...existing,
    ...(updates && typeof updates === 'object' ? updates : {})
  }

  const logPath = getReviewLogPath(userDataPath, id)
  fs.mkdirSync(path.dirname(logPath), { recursive: true })
  fs.writeFileSync(logPath, JSON.stringify(next, null, 2), 'utf8')
  return next
}

function listReviewLogEntries(userDataPath) {
  const dir = getReviewHistoryDir(userDataPath)
  if (!fs.existsSync(dir)) {
    return []
  }
  pruneReviewLogEntries(userDataPath)

  return fs
    .readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => {
      const fullPath = path.join(dir, file)
      try {
        const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'))
        return buildReviewLogSummary(parsed)
      } catch {
        return null
      }
    })
    .filter(Boolean)
    .sort((a, b) => {
      const aTime = Date.parse(a.reviewedAt || '') || 0
      const bTime = Date.parse(b.reviewedAt || '') || 0
      return bTime - aTime
    })
}

module.exports = {
  buildReviewLogSummary,
  createReviewLogEntry,
  getReviewHistoryDir,
  listReviewLogEntries,
  pruneReviewLogEntries,
  readReviewLogEntry,
  updateReviewLogEntry
}
