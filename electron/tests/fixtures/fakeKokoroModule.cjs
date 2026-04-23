const fs = require('fs')

async function synthesize({ text, outputPath }) {
  fs.writeFileSync(outputPath, `FAKE-MODULE-WAV:${text}`, 'utf8')
}

module.exports = { synthesize }
