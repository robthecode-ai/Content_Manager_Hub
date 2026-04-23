const { execFile } = require('child_process')
const fs = require('fs')
const path = require('path')
const { promisify } = require('util')
const { GoogleGenAI } = require('@google/genai')
const {
  createTtsCacheKey,
  ensureTtsCacheTarget,
  normalizeTtsText,
  pruneTtsCache,
  readTtsCache
} = require('./ttsCache.cjs')

const execFileAsync = promisify(execFile)
const GEMINI_TTS_MODEL = 'gemini-3.1-flash-tts-preview'
const GEMINI_TTS_SAMPLE_RATE = 24000
const KOKORO_RUNNER_TIMEOUT_MS = 120000
let kokoroQueue = Promise.resolve()

function parseRunnerArgs(rawArgs) {
  if (!rawArgs || typeof rawArgs !== 'string') {
    return []
  }
  return rawArgs
    .split(' ')
    .map((part) => part.trim())
    .filter(Boolean)
}

function buildOutputPath(tempDir) {
  const outputDir = path.join(tempDir, 'pakkie-tts')
  fs.mkdirSync(outputDir, { recursive: true })
  return path.join(outputDir, `tts-${Date.now()}.wav`)
}

function enqueueKokoroSynthesis(task) {
  const queued = kokoroQueue.then(task, task)
  kokoroQueue = queued.catch(() => {})
  return queued
}

function resolveSafeRunnerModulePath(modulePath) {
  const resolvedPath = path.resolve(modulePath)
  const allowedRoots = [
    path.resolve(__dirname),
    path.resolve(__dirname, '..', 'tests', 'fixtures')
  ]

  const isAllowed = allowedRoots.some((root) => {
    const relativePath = path.relative(root, resolvedPath)
    return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath))
  })

  if (!isAllowed) {
    throw new Error(`KOKORO_ONNX_RUNNER_MODULE must resolve inside an allowed directory: ${resolvedPath}`)
  }

  return resolvedPath
}

function buildWaveHeader(dataLength, sampleRate, channels, bitsPerSample) {
  const blockAlign = (channels * bitsPerSample) / 8
  const byteRate = sampleRate * blockAlign
  const buffer = Buffer.alloc(44)

  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataLength, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(byteRate, 28)
  buffer.writeUInt16LE(blockAlign, 32)
  buffer.writeUInt16LE(bitsPerSample, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataLength, 40)

  return buffer
}

async function writeWaveFile(outputPath, pcmBuffer, sampleRate = GEMINI_TTS_SAMPLE_RATE) {
  const header = buildWaveHeader(pcmBuffer.length, sampleRate, 1, 16)
  await fs.promises.writeFile(outputPath, Buffer.concat([header, pcmBuffer]))
}

async function runKokoroModule({ text, voice, outputPath }) {
  let modulePath = process.env.KOKORO_ONNX_RUNNER_MODULE
  if (!modulePath && process.versions.electron) {
    modulePath = path.join(__dirname, 'kokoroRunnerModule.cjs')
  }
  if (!modulePath) {
    return null
  }

  const safeModulePath = resolveSafeRunnerModulePath(modulePath)
  const runnerModule = require(safeModulePath)
  const synthesize = runnerModule && typeof runnerModule.synthesize === 'function' ? runnerModule.synthesize : null
  if (!synthesize) {
    throw new Error('KOKORO_ONNX_RUNNER_MODULE must export synthesize({ text, voice, outputPath }).')
  }

  await Promise.resolve(synthesize({ text, voice, outputPath }))
  if (!fs.existsSync(outputPath)) {
    throw new Error('Kokoro runner module completed but did not create an output audio file.')
  }

  return {
    engine: 'kokoro-onnx',
    audioPath: outputPath,
    warning: null
  }
}

async function runKokoroRunner({ text, voice, outputPath }) {
  const runnerPath = process.env.KOKORO_ONNX_RUNNER
  if (!runnerPath) {
    throw new Error(
      'No Kokoro runner configured. Prefer KOKORO_ONNX_RUNNER_MODULE (in-process). Fallback: set KOKORO_ONNX_RUNNER and optional KOKORO_ONNX_RUNNER_ARGS.'
    )
  }

  const args = [
    ...parseRunnerArgs(process.env.KOKORO_ONNX_RUNNER_ARGS),
    '--text',
    text,
    '--output',
    outputPath,
    '--voice',
    voice
  ]
  try {
    await execFileAsync(runnerPath, args, { windowsHide: true, timeout: KOKORO_RUNNER_TIMEOUT_MS })
  } catch (error) {
    if (error && typeof error === 'object' && 'killed' in error && error.killed) {
      throw new Error(`Kokoro runner timed out after ${KOKORO_RUNNER_TIMEOUT_MS}ms.`)
    }
    throw error
  }
  if (!fs.existsSync(outputPath)) {
    throw new Error('Kokoro runner completed but did not create an output audio file.')
  }

  return {
    engine: 'kokoro-onnx',
    audioPath: outputPath,
    warning: null
  }
}

async function runGeminiTts({ text, voice, apiKey, outputPath }) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('Google AI Studio API key is required for Gemini TTS.')
  }

  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model: GEMINI_TTS_MODEL,
    contents: [{ parts: [{ text }] }],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: {
            voiceName: voice || 'Kore'
          }
        }
      }
    }
  })

  const data = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data
  if (!data) {
    throw new Error('Gemini TTS response did not include audio output.')
  }

  await writeWaveFile(outputPath, Buffer.from(data, 'base64'))

  return {
    engine: 'gemini-tts',
    audioPath: outputPath,
    warning: null
  }
}

async function synthesizeKokoroWithCache({ text, tempDir, userDataPath, voice }) {
  const normalizedText = normalizeTtsText(text)
  const resolvedVoice = voice || 'af_heart'
  const cacheKey = createTtsCacheKey({
    engine: 'kokoro-onnx',
    voice: resolvedVoice,
    text: normalizedText,
    dtype: process.env.KOKORO_DTYPE || 'q8',
    speed: 1
  })
  const cachedPath = readTtsCache({ userDataPath, tempDir, cacheKey })
  if (cachedPath) {
    return {
      engine: 'kokoro-onnx',
      audioPath: cachedPath,
      warning: null,
      cached: true
    }
  }

  return enqueueKokoroSynthesis(async () => {
    const queuedCachedPath = readTtsCache({ userDataPath, tempDir, cacheKey })
    if (queuedCachedPath) {
      return {
        engine: 'kokoro-onnx',
        audioPath: queuedCachedPath,
        warning: null,
        cached: true
      }
    }

    const outputPath = ensureTtsCacheTarget({ userDataPath, tempDir, cacheKey })
    const moduleResult = await runKokoroModule({ text: normalizedText, voice: resolvedVoice, outputPath })
    const result = moduleResult || (await runKokoroRunner({ text: normalizedText, voice: resolvedVoice, outputPath }))
    pruneTtsCache({ userDataPath, tempDir, keepPath: outputPath })
    return result
  })
}

async function synthesizeSpeech({ text, tempDir, userDataPath, voice = 'af_heart', engine = 'kokoro', model, apiKey }) {
  if (!text || typeof text !== 'string') {
    throw new Error('Text is required for synthesis.')
  }

  if (engine === 'gemini-tts') {
    const outputPath = buildOutputPath(tempDir)
    return runGeminiTts({ text, voice, model, apiKey, outputPath })
  }
  return synthesizeKokoroWithCache({ text, tempDir, userDataPath, voice })
}

module.exports = { synthesizeSpeech }
