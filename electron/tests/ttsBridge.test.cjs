const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('path')
const { synthesizeSpeech } = require('../services/ttsBridge.cjs')
const { pruneTtsCache } = require('../services/ttsCache.cjs')

const priorRunnerModule = process.env.KOKORO_ONNX_RUNNER_MODULE
const priorRunner = process.env.KOKORO_ONNX_RUNNER
const priorRunnerArgs = process.env.KOKORO_ONNX_RUNNER_ARGS
const priorDisableCache = process.env.PAKKIE_TTS_DISABLE_CACHE
const priorMaxFiles = process.env.PAKKIE_TTS_CACHE_MAX_FILES
const priorMaxAgeDays = process.env.PAKKIE_TTS_CACHE_MAX_AGE_DAYS
const priorTestCountPath = process.env.PAKKIE_TEST_TTS_COUNT_PATH
const priorTestDelayMs = process.env.PAKKIE_TEST_TTS_DELAY_MS
const priorTestMaxActivePath = process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH

function createCountingRunnerModule({ delayMs = 0 } = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-tts-runner-'))
  const countPath = path.join(tempDir, 'count.txt')
  const maxActivePath = path.join(tempDir, 'max-active.txt')
  process.env.PAKKIE_TEST_TTS_COUNT_PATH = countPath
  process.env.PAKKIE_TEST_TTS_DELAY_MS = String(delayMs)
  process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH = maxActivePath
  return {
    modulePath: path.join(process.cwd(), 'electron', 'tests', 'fixtures', 'countingKokoroModule.cjs'),
    countPath,
    maxActivePath
  }
}

function readNumber(filePath) {
  return Number(fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '0')
}

test('tts bridge throws when kokoro runner is not configured', async () => {
  delete process.env.KOKORO_ONNX_RUNNER_MODULE
  delete process.env.KOKORO_ONNX_RUNNER
  delete process.env.KOKORO_ONNX_RUNNER_ARGS

  await assert.rejects(
    () => synthesizeSpeech({ text: 'hello', tempDir: process.cwd() }),
    /No Kokoro runner configured/
  )
})

test('tts bridge prefers in-process runner module when configured', async () => {
  process.env.KOKORO_ONNX_RUNNER_MODULE = path.join(
    process.cwd(),
    'electron',
    'tests',
    'fixtures',
    'fakeKokoroModule.cjs'
  )
  delete process.env.KOKORO_ONNX_RUNNER
  delete process.env.KOKORO_ONNX_RUNNER_ARGS

  const result = await synthesizeSpeech({
    text: 'module contract test',
    tempDir: process.cwd(),
    voice: 'af_heart'
  })

  assert.equal(result.engine, 'kokoro-onnx')
  assert.equal(typeof result.audioPath, 'string')
})

test('tts bridge executes configured kokoro runner and returns audio path', async () => {
  delete process.env.KOKORO_ONNX_RUNNER_MODULE
  process.env.KOKORO_ONNX_RUNNER = process.execPath
  process.env.KOKORO_ONNX_RUNNER_ARGS = path.join(
    process.cwd(),
    'electron',
    'tests',
    'fixtures',
    'fakeKokoroRunner.cjs'
  )

  const result = await synthesizeSpeech({
    text: 'runner contract test',
    tempDir: process.cwd(),
    voice: 'af_heart'
  })

  assert.equal(result.engine, 'kokoro-onnx')
  assert.equal(typeof result.audioPath, 'string')
})

test('tts bridge reuses cached kokoro audio for identical normalized requests', async () => {
  const runner = createCountingRunnerModule()
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-tts-cache-'))
  process.env.KOKORO_ONNX_RUNNER_MODULE = runner.modulePath
  delete process.env.KOKORO_ONNX_RUNNER
  delete process.env.KOKORO_ONNX_RUNNER_ARGS
  delete process.env.PAKKIE_TTS_DISABLE_CACHE

  const first = await synthesizeSpeech({
    text: '  repeated   line ',
    tempDir: os.tmpdir(),
    userDataPath,
    voice: 'af_heart'
  })
  const second = await synthesizeSpeech({
    text: 'repeated line',
    tempDir: os.tmpdir(),
    userDataPath,
    voice: 'af_heart'
  })

  assert.equal(first.audioPath, second.audioPath)
  assert.equal(second.cached, true)
  assert.equal(readNumber(runner.countPath), 1)
})

test('tts bridge cache separates different voices and text', async () => {
  const runner = createCountingRunnerModule()
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-tts-cache-separate-'))
  process.env.KOKORO_ONNX_RUNNER_MODULE = runner.modulePath
  delete process.env.KOKORO_ONNX_RUNNER
  delete process.env.KOKORO_ONNX_RUNNER_ARGS

  const first = await synthesizeSpeech({ text: 'line one', tempDir: os.tmpdir(), userDataPath, voice: 'af_heart' })
  const second = await synthesizeSpeech({ text: 'line one', tempDir: os.tmpdir(), userDataPath, voice: 'af_bella' })
  const third = await synthesizeSpeech({ text: 'line two', tempDir: os.tmpdir(), userDataPath, voice: 'af_heart' })

  assert.notEqual(first.audioPath, second.audioPath)
  assert.notEqual(first.audioPath, third.audioPath)
  assert.equal(readNumber(runner.countPath), 3)
})

test('tts bridge serializes concurrent kokoro synthesis work', async () => {
  const runner = createCountingRunnerModule({ delayMs: 25 })
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-tts-queue-'))
  process.env.KOKORO_ONNX_RUNNER_MODULE = runner.modulePath
  delete process.env.KOKORO_ONNX_RUNNER
  delete process.env.KOKORO_ONNX_RUNNER_ARGS

  await Promise.all([
    synthesizeSpeech({ text: 'queued one', tempDir: os.tmpdir(), userDataPath, voice: 'af_heart' }),
    synthesizeSpeech({ text: 'queued two', tempDir: os.tmpdir(), userDataPath, voice: 'af_heart' }),
    synthesizeSpeech({ text: 'queued three', tempDir: os.tmpdir(), userDataPath, voice: 'af_heart' })
  ])

  assert.equal(readNumber(runner.countPath), 3)
  assert.equal(readNumber(runner.maxActivePath), 1)
})

test('tts cache pruning removes excess files but keeps active result', async () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-tts-prune-'))
  const cacheDir = path.join(userDataPath, 'tts-cache')
  fs.mkdirSync(cacheDir, { recursive: true })
  const keepPath = path.join(cacheDir, 'keep.wav')
  const oldPath = path.join(cacheDir, 'old.wav')
  const extraPath = path.join(cacheDir, 'extra.wav')
  fs.writeFileSync(keepPath, 'keep')
  fs.writeFileSync(oldPath, 'old')
  fs.writeFileSync(extraPath, 'extra')
  const oldDate = new Date('2020-01-01T00:00:00.000Z')
  fs.utimesSync(oldPath, oldDate, oldDate)
  fs.utimesSync(extraPath, oldDate, oldDate)

  pruneTtsCache({ userDataPath, keepPath, options: { maxFiles: 1, maxAgeDays: 1 } })

  assert.equal(fs.existsSync(keepPath), true)
  assert.equal(fs.existsSync(oldPath), false)
  assert.equal(fs.existsSync(extraPath), false)
})

test.after(() => {
  if (priorRunnerModule === undefined) {
    delete process.env.KOKORO_ONNX_RUNNER_MODULE
  } else {
    process.env.KOKORO_ONNX_RUNNER_MODULE = priorRunnerModule
  }

  if (priorRunner === undefined) {
    delete process.env.KOKORO_ONNX_RUNNER
  } else {
    process.env.KOKORO_ONNX_RUNNER = priorRunner
  }

  if (priorRunnerArgs === undefined) {
    delete process.env.KOKORO_ONNX_RUNNER_ARGS
  } else {
    process.env.KOKORO_ONNX_RUNNER_ARGS = priorRunnerArgs
  }

  if (priorDisableCache === undefined) {
    delete process.env.PAKKIE_TTS_DISABLE_CACHE
  } else {
    process.env.PAKKIE_TTS_DISABLE_CACHE = priorDisableCache
  }

  if (priorMaxFiles === undefined) {
    delete process.env.PAKKIE_TTS_CACHE_MAX_FILES
  } else {
    process.env.PAKKIE_TTS_CACHE_MAX_FILES = priorMaxFiles
  }

  if (priorMaxAgeDays === undefined) {
    delete process.env.PAKKIE_TTS_CACHE_MAX_AGE_DAYS
  } else {
    process.env.PAKKIE_TTS_CACHE_MAX_AGE_DAYS = priorMaxAgeDays
  }

  if (priorTestCountPath === undefined) {
    delete process.env.PAKKIE_TEST_TTS_COUNT_PATH
  } else {
    process.env.PAKKIE_TEST_TTS_COUNT_PATH = priorTestCountPath
  }

  if (priorTestDelayMs === undefined) {
    delete process.env.PAKKIE_TEST_TTS_DELAY_MS
  } else {
    process.env.PAKKIE_TEST_TTS_DELAY_MS = priorTestDelayMs
  }

  if (priorTestMaxActivePath === undefined) {
    delete process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH
  } else {
    process.env.PAKKIE_TEST_TTS_MAX_ACTIVE_PATH = priorTestMaxActivePath
  }
})
