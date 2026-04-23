const fs = require('node:fs')
const path = require('node:path')

const LOG_DIR_NAME = 'logs'
const LOG_FILE_NAME = 'strategy-errors.log'

function getErrorLogPath(userDataPath) {
  if (!userDataPath) {
    throw new Error('userDataPath is required for error logging.')
  }
  return path.join(userDataPath, LOG_DIR_NAME, LOG_FILE_NAME)
}

function toLogString(error) {
  if (!error) {
    return 'Unknown error'
  }
  if (error instanceof Error) {
    return error.stack || error.message || String(error)
  }
  return String(error)
}

function appendErrorLog(userDataPath, { scope, error, context } = {}) {
  const logPath = getErrorLogPath(userDataPath)
  fs.mkdirSync(path.dirname(logPath), { recursive: true })

  const parts = [
    `[${new Date().toISOString()}] ${scope || 'unknown-scope'}`,
    context ? `context=${JSON.stringify(context)}` : null,
    toLogString(error),
    ''
  ].filter(Boolean)

  fs.appendFileSync(logPath, `${parts.join('\n')}\n`, 'utf8')
  return logPath
}

module.exports = { appendErrorLog, getErrorLogPath }
