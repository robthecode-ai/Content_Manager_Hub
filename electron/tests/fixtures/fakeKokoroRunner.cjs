const fs = require('fs')

function readArg(flag, args) {
  const index = args.indexOf(flag)
  if (index === -1 || index === args.length - 1) {
    return ''
  }
  return args[index + 1]
}

const args = process.argv.slice(2)
const outputPath = readArg('--output', args)
const text = readArg('--text', args)

if (!outputPath) {
  process.exit(2)
}

fs.writeFileSync(outputPath, `FAKE-WAV:${text}`, 'utf8')
