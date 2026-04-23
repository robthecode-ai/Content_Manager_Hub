const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const STORE_FILE = 'characters.json'
const GOOGLE_LLM_MODEL = 'gemini-3.1-flash-lite-preview'
const GEMINI_TTS_SERVICE_MODEL = 'gemini-3.1-flash-tts-preview'

function getStorePath(userDataPath) {
  return path.join(userDataPath, STORE_FILE)
}

function ensureStore(userDataPath) {
  const storePath = getStorePath(userDataPath)
  fs.mkdirSync(path.dirname(storePath), { recursive: true })
  if (!fs.existsSync(storePath)) {
    fs.writeFileSync(storePath, JSON.stringify({ characters: [], activeCastIds: [] }, null, 2), 'utf8')
  }
  return storePath
}

function readStore(userDataPath) {
  const storePath = ensureStore(userDataPath)
  const raw = fs.readFileSync(storePath, 'utf8')
  const parsed = JSON.parse(raw)
  const characters = Array.isArray(parsed.characters) ? parsed.characters : []
  const storedActiveIds = Array.isArray(parsed.activeCastIds) ? parsed.activeCastIds.filter((id) => typeof id === 'string' && id.trim()) : null
  const allIds = characters.map((item) => item.id).filter(Boolean)
  const activeCastIds = storedActiveIds ? storedActiveIds.filter((id) => allIds.includes(id)) : allIds
  return { characters, activeCastIds }
}

function writeStore(userDataPath, payload) {
  const storePath = ensureStore(userDataPath)
  fs.writeFileSync(storePath, JSON.stringify(payload, null, 2), 'utf8')
}

function listCharacters(userDataPath) {
  return readStore(userDataPath).characters
}

function getCharacterState(userDataPath) {
  return readStore(userDataPath)
}

function normalizeOptionalString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function normalizeCharacterModel(character) {
  const llmProvider = normalizeOptionalString(character?.llmProvider) || 'google-ai-studio'
  const openRouterMode = normalizeOptionalString(character?.openRouterMode) || 'free'
  const openRouterModelName = normalizeOptionalString(character?.openRouterModelName)
  const ollamaModel = normalizeOptionalString(character?.ollamaModel)
  const legacyModel = normalizeOptionalString(character?.model)

  let llmModel = llmProvider === 'google-ai-studio' ? GOOGLE_LLM_MODEL : normalizeOptionalString(character?.llmModel)
  if (!llmModel) {
    if (llmProvider === 'openrouter-free' || llmProvider === 'openrouter-custom') {
      llmModel = openRouterMode === 'custom' ? openRouterModelName : 'openrouter/free'
    } else if (llmProvider === 'ollama') {
      llmModel = ollamaModel
    } else {
      llmModel = legacyModel || GOOGLE_LLM_MODEL
    }
  }

  return { llmProvider, openRouterMode, openRouterModelName, ollamaModel, llmModel }
}

function normalizeCharacterVoice(character) {
  const voiceEngine = normalizeOptionalString(character?.voiceEngine) || 'kokoro'
  const voiceModel = normalizeOptionalString(character?.voiceModel) || normalizeOptionalString(character?.voiceId)
  const voiceServiceModel =
    voiceEngine === 'gemini-tts'
      ? GEMINI_TTS_SERVICE_MODEL
      : ''
  const fallbackVoiceId = normalizeOptionalString(character?.voiceId) || 'af_heart'
  const voiceId = voiceEngine === 'kokoro' ? voiceModel : fallbackVoiceId

  return { voiceEngine, voiceModel, voiceServiceModel, voiceId }
}

function upsertCharacter(userDataPath, character) {
  const name = normalizeOptionalString(character?.name)
  const prompt = normalizeOptionalString(character?.systemPrompt)
  const { llmProvider, openRouterMode, openRouterModelName, ollamaModel, llmModel } = normalizeCharacterModel(character)
  const { voiceEngine, voiceModel, voiceServiceModel, voiceId } = normalizeCharacterVoice(character)
  const avatarPath = normalizeOptionalString(character?.avatarPath)
  const obsStillPath = normalizeOptionalString(character?.obsStillPath)
  const obsTalkingPath1 = normalizeOptionalString(character?.obsTalkingPath1)
  const obsTalkingPath2 = normalizeOptionalString(character?.obsTalkingPath2)
  const id = typeof character?.id === 'string' && character.id.trim() ? character.id.trim() : crypto.randomUUID()

  if (!name) {
    throw new Error('Character name is required.')
  }
  if (!prompt) {
    throw new Error('System prompt is required.')
  }
  if (!llmModel) {
    throw new Error('A character model is required.')
  }
  if (!voiceModel) {
    throw new Error('A voice model is required.')
  }

  const store = readStore(userDataPath)
  const now = new Date().toISOString()
  const existingIndex = store.characters.findIndex((item) => item.id === id)
  const next = {
    id,
    name,
    systemPrompt: prompt,
    model: llmModel,
    llmProvider,
    llmModel,
    openRouterMode,
    openRouterModelName,
    ollamaModel,
    voiceId,
    voiceEngine,
    voiceModel,
    voiceServiceModel,
    avatarPath,
    obsStillPath,
    obsTalkingPath1,
    obsTalkingPath2,
    updatedAt: now,
    createdAt: existingIndex === -1 ? now : store.characters[existingIndex].createdAt || now
  }

  if (existingIndex === -1) {
    store.characters.push(next)
    if (!store.activeCastIds.includes(id)) {
      store.activeCastIds.push(id)
    }
  } else {
    store.characters[existingIndex] = next
  }

  writeStore(userDataPath, store)
  return next
}

function deleteCharacter(userDataPath, id) {
  if (!id || typeof id !== 'string') {
    throw new Error('Character id is required.')
  }

  const store = readStore(userDataPath)
  const nextCharacters = store.characters.filter((item) => item.id !== id)
  store.characters = nextCharacters
  store.activeCastIds = store.activeCastIds.filter((item) => item !== id)
  writeStore(userDataPath, store)
  return { ok: true }
}

function addCharacterToActiveCast(userDataPath, id) {
  if (!id || typeof id !== 'string') {
    throw new Error('Character id is required.')
  }

  const store = readStore(userDataPath)
  const exists = store.characters.some((item) => item.id === id)
  if (!exists) {
    throw new Error('Character was not found in the roster.')
  }
  if (!store.activeCastIds.includes(id)) {
    store.activeCastIds.push(id)
  }
  writeStore(userDataPath, store)
  return { ok: true }
}

function removeCharacterFromActiveCast(userDataPath, id) {
  if (!id || typeof id !== 'string') {
    throw new Error('Character id is required.')
  }

  const store = readStore(userDataPath)
  store.activeCastIds = store.activeCastIds.filter((item) => item !== id)
  writeStore(userDataPath, store)
  return { ok: true }
}

module.exports = {
  listCharacters,
  getCharacterState,
  upsertCharacter,
  deleteCharacter,
  addCharacterToActiveCast,
  removeCharacterFromActiveCast
}
