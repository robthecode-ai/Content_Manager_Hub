const test = require('node:test')
const assert = require('node:assert/strict')
const os = require('os')
const fs = require('fs')
const path = require('path')
const { listCharacters, upsertCharacter, deleteCharacter } = require('../services/characterStore.cjs')

function createTempUserData() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-character-store-'))
}

test('character store supports create, update, list, and delete', async () => {
  const userDataPath = createTempUserData()

  const created = upsertCharacter(userDataPath, {
    name: 'NightCaster',
    systemPrompt: 'Energy high. Keep tactical callouts concise.',
    llmProvider: 'openrouter-free',
    llmModel: 'openrouter/free',
    voiceEngine: 'kokoro',
    voiceModel: 'af_heart',
    avatarPath: 'C:/art/nightcaster.png',
    obsStillPath: 'C:/obs/nightcaster-still.png',
    obsTalkingPath1: 'C:/obs/nightcaster-talk-1.png',
    obsTalkingPath2: 'C:/obs/nightcaster-talk-2.png'
  })

  assert.equal(typeof created.id, 'string')
  assert.equal(created.name, 'NightCaster')
  assert.equal(created.model, 'openrouter/free')
  assert.equal(created.voiceEngine, 'kokoro')
  assert.equal(created.voiceModel, 'af_heart')
  assert.equal(created.avatarPath, 'C:/art/nightcaster.png')
  assert.equal(created.obsStillPath, 'C:/obs/nightcaster-still.png')

  let list = listCharacters(userDataPath)
  assert.equal(list.length, 1)

  const updated = upsertCharacter(userDataPath, {
    id: created.id,
    name: 'NightCaster Prime',
    systemPrompt: 'Short callouts. Peak hype.',
    llmProvider: 'google-ai-studio',
    llmModel: 'gemini-3.1-flash-lite-preview',
    voiceEngine: 'gemini-tts',
    voiceModel: 'Kore',
    voiceServiceModel: 'gemini-3.1-flash-tts-preview',
    avatarPath: 'C:/art/nightcaster-prime.png',
    obsStillPath: 'C:/obs/nightcaster-prime-still.png',
    obsTalkingPath1: 'C:/obs/nightcaster-prime-talk-1.png',
    obsTalkingPath2: 'C:/obs/nightcaster-prime-talk-2.png'
  })

  assert.equal(updated.id, created.id)
  assert.equal(updated.name, 'NightCaster Prime')
  assert.equal(updated.model, 'gemini-3.1-flash-lite-preview')
  assert.equal(updated.voiceEngine, 'gemini-tts')
  assert.equal(updated.voiceModel, 'Kore')
  assert.equal(updated.voiceServiceModel, 'gemini-3.1-flash-tts-preview')

  list = listCharacters(userDataPath)
  assert.equal(list.length, 1)
  assert.equal(list[0].voiceId, 'af_heart')
  assert.equal(list[0].avatarPath, 'C:/art/nightcaster-prime.png')
  assert.equal(list[0].obsTalkingPath2, 'C:/obs/nightcaster-prime-talk-2.png')

  const removed = deleteCharacter(userDataPath, created.id)
  assert.equal(removed.ok, true)
  assert.equal(listCharacters(userDataPath).length, 0)
})

test('character store validates required fields', async () => {
  const userDataPath = createTempUserData()

  assert.throws(
    () => upsertCharacter(userDataPath, { name: '', systemPrompt: 'x', voiceEngine: 'kokoro', voiceModel: 'af_heart' }),
    /Character name is required/
  )
  assert.throws(
    () => upsertCharacter(userDataPath, { name: 'A', systemPrompt: '', voiceEngine: 'kokoro', voiceModel: 'af_heart' }),
    /System prompt is required/
  )
  assert.throws(
    () => upsertCharacter(userDataPath, { name: 'A', systemPrompt: 'x', llmProvider: 'google-ai-studio', llmModel: 'gemini-3.1-flash-lite-preview', voiceEngine: 'kokoro', voiceModel: '' }),
    /voice model is required/i
  )
})
