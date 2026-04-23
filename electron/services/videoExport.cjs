const fs = require('fs')
const path = require('path')

function normalizeFileName(fileName) {
  const base =
    typeof fileName === 'string' && fileName.trim()
      ? fileName.trim()
      : `pakkie-clip-${Date.now()}.mp4`
  const fileBaseName = path.basename(base)
  const safe = fileBaseName.replace(/[<>:"/\\|?*]+/g, '_')
  return safe.endsWith('.mp4') ? safe : `${safe}.mp4`
}

function saveClipBytes({ downloadsPath, payload }) {
  const bytes = payload?.bytes
  if (!bytes || typeof bytes.length !== 'number' || bytes.length === 0) {
    throw new Error('Clip bytes are required and cannot be empty.')
  }

  const outputPath = path.join(downloadsPath, normalizeFileName(payload?.fileName))
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, Buffer.from(bytes))
  return { ok: true, path: outputPath }
}

module.exports = { saveClipBytes, normalizeFileName }
