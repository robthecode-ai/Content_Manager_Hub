const test = require('node:test')
const assert = require('node:assert/strict')
const { buildDirectorPrompt, runDirectorTurn } = require('../services/directorBridge.cjs')

test('buildDirectorPrompt includes context, system prompt, and user text', async () => {
  const prompt = buildDirectorPrompt({
    streamContext: 'Ranked Valorant with duo partner.',
    systemPrompt: 'Be tactical and concise.',
    characterName: 'Pakkie',
    userText: 'Should we rotate now?'
  })

  assert.match(prompt, /Ranked Valorant/)
  assert.match(prompt, /Be tactical and concise/)
  assert.match(prompt, /Should we rotate now\?/)
  assert.match(prompt, /You are Pakkie/)
})

test('runDirectorTurn returns generated response and synthesized audio metadata', async () => {
  const result = await runDirectorTurn({
    googleApiKey: 'key',
    openRouterKey: '',
    streamContext: 'Apex ranked end-game.',
    systemPrompt: 'Shot-caller style.',
    characterName: 'Coach',
    userText: 'Do we take high ground?',
    llmProvider: 'google-ai-studio',
    llmModel: 'gemini-3.1-flash-lite-preview',
    voiceEngine: 'kokoro',
    voiceModel: 'af_heart',
    voiceServiceModel: '',
    tempDir: 'C:\\temp',
    generateText: async ({ provider, model }) => {
      assert.equal(provider, 'google-ai-studio')
      assert.equal(model, 'gemini-3.1-flash-lite-preview')
      return 'Take high ground and hold angles.'
    },
    synthesize: async ({ engine, voice }) => {
      assert.equal(engine, 'kokoro')
      assert.equal(voice, 'af_heart')
      return { audioPath: 'C:\\temp\\line.wav', engine: 'kokoro-onnx' }
    }
  })

  assert.equal(result.responseText, 'Take high ground and hold angles.')
  assert.equal(result.audioPath, 'C:\\temp\\line.wav')
  assert.equal(result.engine, 'kokoro-onnx')
})

test('runDirectorTurn validates required fields', async () => {
  await assert.rejects(
    () =>
      runDirectorTurn({
        googleApiKey: '',
        userText: '',
        tempDir: 'C:\\temp',
        generateText: async () => 'x',
        synthesize: async () => ({ audioPath: 'x', engine: 'x' })
      }),
    /User text is required/
  )

  await assert.rejects(
    () =>
      runDirectorTurn({
        googleApiKey: 'key',
        userText: 'hello',
        tempDir: '',
        generateText: async () => 'x',
        synthesize: async () => ({ audioPath: 'x', engine: 'x' })
      }),
    /temp directory is required/
  )
})
