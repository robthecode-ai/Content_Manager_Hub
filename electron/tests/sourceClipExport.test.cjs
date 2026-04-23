const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { prependPathDirs, resolveBinaryDirectory } = require('../services/sourceClipExport.cjs')

test('resolveBinaryDirectory returns empty string for PATH-resolved command names', () => {
  assert.equal(resolveBinaryDirectory('ffmpeg'), '')
  assert.equal(resolveBinaryDirectory('ffprobe'), '')
})

test('resolveBinaryDirectory returns the containing directory for explicit binary paths', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-ffmpeg-bin-'))
  const binaryPath = path.join(tempDir, 'ffmpeg.exe')
  fs.writeFileSync(binaryPath, '')

  assert.equal(resolveBinaryDirectory(binaryPath), tempDir)
})

test('prependPathDirs prefixes unique tool directories onto PATH', () => {
  const env = prependPathDirs({ PATH: 'C:\\Windows\\System32' }, ['C:\\tools\\ffmpeg', 'C:\\tools\\ffmpeg', 'C:\\tools\\ffprobe'])
  const expectedPrefix = ['C:\\tools\\ffmpeg', 'C:\\tools\\ffprobe'].join(path.delimiter)

  assert.equal(env.PATH, `${expectedPrefix}${path.delimiter}C:\\Windows\\System32`)
})
