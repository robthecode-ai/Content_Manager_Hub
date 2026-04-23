const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { normalizeFileName, saveClipBytes } = require('../services/videoExport.cjs')

test('normalizeFileName enforces mp4 extension and strips unsafe characters', async () => {
  assert.equal(normalizeFileName('clip:name?.mp4'), 'clip_name_.mp4')
  assert.equal(normalizeFileName('clip:name?'), 'clip_name_.mp4')
})

test('saveClipBytes writes payload bytes to downloads path', async () => {
  const downloadsPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-video-export-'))
  const payload = {
    bytes: Uint8Array.from([1, 2, 3, 4]),
    fileName: 'test:clip'
  }

  const result = saveClipBytes({ downloadsPath, payload })
  assert.equal(result.ok, true)
  assert.equal(path.basename(result.path), 'test_clip.mp4')
  const data = fs.readFileSync(result.path)
  assert.equal(data.length, 4)
  assert.equal(data[0], 1)
  assert.equal(data[3], 4)
})

test('saveClipBytes rejects empty payload', async () => {
  const downloadsPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-video-export-'))
  assert.throws(() => saveClipBytes({ downloadsPath, payload: {} }), /Clip bytes are required/)
})
