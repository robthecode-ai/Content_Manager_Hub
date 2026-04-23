const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const {
  createReviewLogEntry,
  listReviewLogEntries,
  pruneReviewLogEntries,
  readReviewLogEntry,
  updateReviewLogEntry
} = require('../services/reviewHistory.cjs')

test('review history persists entries and lists them newest first', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-history-'))

  const first = createReviewLogEntry(userDataPath, {
    source: 'https://youtu.be/one',
    platform: 'youtube',
    analysisPacket: { title: 'First Stream', creator: 'Pakkie' },
    review: {}
  })

  const second = createReviewLogEntry(userDataPath, {
    source: 'https://www.twitch.tv/videos/2',
    platform: 'twitch',
    analysisPacket: { title: 'Second Stream', creator: 'Pakkie' },
    review: {}
  })

  const listed = listReviewLogEntries(userDataPath)
  assert.equal(listed.length, 2)
  assert.equal(listed[0].id, second.id)
  assert.equal(listed[0].displayName, 'Second Stream')
  assert.equal(listed[1].id, first.id)

  const readBack = readReviewLogEntry(userDataPath, first.id)
  assert.equal(readBack.analysisPacket.title, 'First Stream')
  assert.equal(readBack.source, 'https://youtu.be/one')
})

test('review history updates exported clips without losing existing review data', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-history-update-'))

  const created = createReviewLogEntry(userDataPath, {
    source: 'https://www.twitch.tv/videos/9',
    platform: 'twitch',
    analysisPacket: { title: 'Export Test Stream', creator: 'Pakkie' },
    review: {
      suggestedClips: [{ startMs: 1000, endMs: 6000, title: 'Big play', reason: 'Strong reaction' }]
    }
  })

  const updated = updateReviewLogEntry(userDataPath, created.id, {
    exportedClips: [
      {
        startMs: 1000,
        endMs: 6000,
        title: 'Big play',
        reason: 'Strong reaction',
        path: 'C:\\Users\\paker\\Downloads\\Export Test Stream - Big play.mp4'
      }
    ]
  })

  assert.equal(updated.analysisPacket.title, 'Export Test Stream')
  assert.equal(updated.review.suggestedClips.length, 1)
  assert.equal(updated.exportedClips.length, 1)
  assert.match(updated.exportedClips[0].path, /Downloads\\Export Test Stream - Big play\.mp4$/)

  const readBack = readReviewLogEntry(userDataPath, created.id)
  assert.equal(readBack.review.suggestedClips[0].title, 'Big play')
  assert.equal(readBack.exportedClips[0].title, 'Big play')
})

test('review history rejects unsafe ids', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-history-unsafe-'))

  assert.throws(() => readReviewLogEntry(userDataPath, '..\\outside'), /Invalid review log id/)
  assert.throws(() => updateReviewLogEntry(userDataPath, '../outside', {}), /Invalid review log id/)
})

test('review history prunes entries beyond retention count', () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-history-prune-'))

  const first = createReviewLogEntry(userDataPath, {
    reviewedAt: '2026-01-01T00:00:00.000Z',
    source: 'one',
    platform: 'notes',
    review: {}
  })
  const second = createReviewLogEntry(userDataPath, {
    reviewedAt: '2026-01-02T00:00:00.000Z',
    source: 'two',
    platform: 'notes',
    review: {}
  })
  const third = createReviewLogEntry(userDataPath, {
    reviewedAt: '2026-01-03T00:00:00.000Z',
    source: 'three',
    platform: 'notes',
    review: {}
  })

  pruneReviewLogEntries(userDataPath, { maxEntries: 2, maxAgeDays: 365 })

  const listed = listReviewLogEntries(userDataPath)
  assert.equal(listed.length, 2)
  assert.equal(listed.some((entry) => entry.id === first.id), false)
  assert.equal(listed.some((entry) => entry.id === second.id), true)
  assert.equal(listed.some((entry) => entry.id === third.id), true)
})
