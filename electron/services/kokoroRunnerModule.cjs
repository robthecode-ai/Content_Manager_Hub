const path = require('path')
const fs = require('fs')
const { KokoroTTS } = require('kokoro-js')

let cachedTts = null
let cachedTtsPromise = null

function resolveBundledModelDir() {
  if (process.env.KOKORO_MODEL_DIR && process.env.KOKORO_MODEL_DIR.trim()) {
    return process.env.KOKORO_MODEL_DIR.trim()
  }

  if (process.versions.electron && process.resourcesPath && !process.defaultApp) {
    return path.join(process.resourcesPath, 'kokoro')
  }

  return path.join(__dirname, '..', 'assets', 'kokoro')
}

async function getTtsInstance() {
  if (cachedTts) {
    return cachedTts
  }

  if (cachedTtsPromise) {
    return cachedTtsPromise
  }

  const modelDir = resolveBundledModelDir()
  cachedTtsPromise = KokoroTTS.from_pretrained(modelDir, {
    dtype: process.env.KOKORO_DTYPE || 'q8',
    device: 'cpu',
    local_files_only: true
  })
    .then((tts) => {
      cachedTts = tts
      return tts
    })
    .finally(() => {
      cachedTtsPromise = null
    })

  return cachedTtsPromise
}

async function synthesize({ text, voice, outputPath }) {
  if (!outputPath) {
    throw new Error('outputPath is required for Kokoro synthesis.')
  }

  const tts = await getTtsInstance()
  const audio = await tts.generate(text, { voice: voice || 'af_heart' })
  await audio.save(outputPath)

  if (!fs.existsSync(outputPath)) {
    throw new Error('Kokoro synthesis completed without writing output audio.')
  }

  return { outputPath }
}

module.exports = { synthesize }
