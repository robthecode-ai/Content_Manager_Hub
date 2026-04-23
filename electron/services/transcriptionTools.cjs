const fs = require('node:fs')
const path = require('node:path')
const https = require('node:https')
const http = require('node:http')

const YT_DLP_WINDOWS_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
const MAX_REDIRECTS = 5

function downloadFile(url, destinationPath, redirectCount = 0) {
  const client = url.startsWith('https:') ? https : http

  return new Promise((resolve, reject) => {
    const request = client.get(url, (response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        if (redirectCount >= MAX_REDIRECTS) {
          reject(new Error(`Download failed: too many redirects for ${url}`))
          return
        }
        downloadFile(response.headers.location, destinationPath, redirectCount + 1).then(resolve).catch(reject)
        return
      }

      if (response.statusCode !== 200) {
        reject(new Error(`Download failed (${response.statusCode}) for ${url}`))
        return
      }

      fs.mkdirSync(path.dirname(destinationPath), { recursive: true })
      const file = fs.createWriteStream(destinationPath)
      response.pipe(file)
      file.on('finish', () => {
        file.close(() => resolve(destinationPath))
      })
      file.on('error', (error) => {
        file.close(() => {
          fs.rmSync(destinationPath, { force: true })
          reject(error)
        })
      })
    })

    request.on('error', (error) => {
      reject(error)
    })
  })
}

function getManagedTranscriptionToolsDir(userDataPath) {
  return path.join(userDataPath, 'transcription-tools')
}

async function installTranscriptTools({ userDataPath, whisperDownloadUrl, force = false }) {
  if (!userDataPath) {
    throw new Error('userDataPath is required for tool installation.')
  }

  const targetDir = getManagedTranscriptionToolsDir(userDataPath)
  const ytDlpPath = path.join(targetDir, 'yt-dlp.exe')
  const whisperPath = path.join(targetDir, 'whisper.exe')
  const results = []

  const shouldInstallYt = force || !fs.existsSync(ytDlpPath)
  if (shouldInstallYt) {
    await downloadFile(YT_DLP_WINDOWS_URL, ytDlpPath)
    results.push({ tool: 'yt-dlp', path: ytDlpPath, status: 'installed' })
  } else {
    results.push({ tool: 'yt-dlp', path: ytDlpPath, status: 'already-installed' })
  }

  const effectiveWhisperUrl = whisperDownloadUrl || process.env.WHISPER_DOWNLOAD_URL || ''
  const shouldInstallWhisper = force || !fs.existsSync(whisperPath)
  if (shouldInstallWhisper) {
    if (!effectiveWhisperUrl) {
      results.push({
        tool: 'whisper',
        path: whisperPath,
        status: 'missing-url',
        message: 'Set WHISPER_DOWNLOAD_URL or pass whisperDownloadUrl to install whisper automatically.'
      })
    } else {
      await downloadFile(effectiveWhisperUrl, whisperPath)
      results.push({ tool: 'whisper', path: whisperPath, status: 'installed' })
    }
  } else {
    results.push({ tool: 'whisper', path: whisperPath, status: 'already-installed' })
  }

  return {
    ok: true,
    installDir: targetDir,
    results
  }
}

module.exports = { installTranscriptTools, getManagedTranscriptionToolsDir }
