const fs = require('node:fs')

let active = 0
let maxActive = 0

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function readNumber(filePath) {
  return Number(fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '0')
}

async function synthesize({ text, voice, outputPath }) {
  active += 1
  maxActive = Math.max(maxActive, active)

  if (process.env.PAKKIE_TEST_TTS_COUNT_PATH) {
    fs.writeFileSync(process.env.PAKKIE_TEST_TTS_COUNT_PATH, String(readNumber(process.env.PAKKIE_TEST_TTS_COUNT_PATH) + 1))
  }

  await sleep(Number.parseInt(process.env.PAKKIE_TEST_TTS_DELAY_MS || '0', 10) || 0)
  fs.writeFileSync(outputPath, Buffer.from(`audio:${voice}:${text}`))

  active -= 1
  if (process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH) {
    fs.writeFileSync(process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH, String(maxActive))
  }
}

module.exports = { synthesize }
