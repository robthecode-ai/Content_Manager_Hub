import { FIELD_CONFIG, GEMINI_TTS_SERVICE_MODEL, GOOGLE_LLM_MODEL, REQUIRED_KEYS } from './constants.js'

export function blankForm() {
  return {
    googleAiStudioKey: '',
    openRouterKey: '',
    obsWebSocketPort: '4455',
    obsWebSocketPassword: ''
  }
}

export function blankCharacter() {
  return {
    id: '',
    name: '',
    systemPrompt: '',
    llmProvider: 'google-ai-studio',
    llmModel: GOOGLE_LLM_MODEL,
    openRouterMode: 'free',
    openRouterModelName: '',
    ollamaModel: '',
    voiceEngine: 'kokoro',
    voiceModel: '',
    voiceServiceModel: '',
    voiceId: '',
    model: GOOGLE_LLM_MODEL,
    avatarPath: '',
    obsStillPath: '',
    obsTalkingPath1: '',
    obsTalkingPath2: ''
  }
}

export function blankAppSettings() {
  return {
    audioInputDeviceId: '',
    audioInputDeviceLabel: '',
    audioOutputDeviceId: '',
    audioOutputDeviceLabel: ''
  }
}

export function getCharacterLlmConfig(character) {
  const legacyModel = typeof character?.model === 'string' ? character.model.trim() : ''
  const normalizedProvider = character?.llmProvider || ''
  const derivedProvider = legacyModel.startsWith('openrouter/')
    ? legacyModel === 'openrouter/free'
      ? 'openrouter-free'
      : 'openrouter-custom'
    : 'google-ai-studio'
  const llmProvider = normalizedProvider || derivedProvider
  const openRouterMode =
    character?.openRouterMode ||
    (legacyModel && legacyModel !== 'openrouter/free' && llmProvider === 'openrouter-custom' ? 'custom' : 'free')
  const openRouterModelName =
    character?.openRouterModelName || (openRouterMode === 'custom' && legacyModel ? legacyModel : '')
  const ollamaModel = character?.ollamaModel || (llmProvider === 'ollama' ? legacyModel : '')
  const llmModel =
    llmProvider === 'google-ai-studio'
      ? GOOGLE_LLM_MODEL
      : llmProvider === 'openrouter-free' || llmProvider === 'openrouter-custom'
      ? openRouterMode === 'custom'
        ? openRouterModelName
        : 'openrouter/free'
      : llmProvider === 'ollama'
        ? ollamaModel
        : character?.llmModel || legacyModel || GOOGLE_LLM_MODEL

  return {
    llmProvider,
    llmModel,
    openRouterMode,
    openRouterModelName,
    ollamaModel
  }
}

export function getCharacterVoiceConfig(character) {
  const legacyVoiceId = typeof character?.voiceId === 'string' ? character.voiceId.trim() : ''
  const voiceEngine = character?.voiceEngine || 'kokoro'
  const voiceModel = character?.voiceModel || legacyVoiceId
  const voiceServiceModel =
    voiceEngine === 'gemini-tts' ? GEMINI_TTS_SERVICE_MODEL : ''

  return {
    voiceEngine,
    voiceModel,
    voiceServiceModel,
    voiceId: voiceEngine === 'kokoro' ? voiceModel : legacyVoiceId || 'af_heart'
  }
}

export function getCharacterVoiceSummary(character) {
  const voice = getCharacterVoiceConfig(character)
  if (!voice.voiceModel) {
    return 'voice not set'
  }
  return voice.voiceEngine === 'gemini-tts'
    ? `Gemini TTS / ${voice.voiceModel}`
    : `Kokoro / ${voice.voiceModel}`
}

export function hasAllRequiredValues(credentials) {
  return REQUIRED_KEYS.every((key) => typeof credentials?.[key] === 'string' && credentials[key].trim())
}

export function appendOutputSection(lines, title, values) {
  const items = Array.isArray(values) ? values.filter(Boolean) : []
  if (!items.length) {
    return
  }
  lines.push(title)
  items.forEach((item) => {
    lines.push(`- ${item}`)
  })
  lines.push('')
}

export function formatCoachReview(review) {
  if (!review || typeof review !== 'object') {
    return ''
  }

  const lines = []
  if (review.coach?.overview) {
    lines.push('Overview')
    lines.push(review.coach.overview)
    lines.push('')
  }

  appendOutputSection(lines, 'Strengths', review.coach?.strengths)
  appendOutputSection(lines, 'Pacing', review.coach?.pacing)
  appendOutputSection(lines, 'Engagement', review.coach?.engagement)
  appendOutputSection(lines, 'Action Items', review.coach?.actionItems)

  if (review.nextStream?.diagnosis) {
    lines.push('Next Stream Diagnosis')
    lines.push(review.nextStream.diagnosis)
    lines.push('')
  }

  appendOutputSection(lines, 'Format Ideas', review.nextStream?.formatIdeas)
  appendOutputSection(lines, 'Experiments To Try', review.nextStream?.experiments)

  return lines.join('\n').trim()
}

export function formatSocialReview(review) {
  if (!review || typeof review !== 'object') {
    return ''
  }

  const lines = []
  appendOutputSection(lines, 'X Posts', review.socialKit?.xPosts)
  appendOutputSection(lines, 'Short Hooks', review.socialKit?.shortHooks)
  appendOutputSection(lines, 'Clip Titles', review.socialKit?.clipTitles)

  if (review.socialKit?.youtubeTitle) {
    lines.push('YouTube Title')
    lines.push(review.socialKit.youtubeTitle)
    lines.push('')
  }

  if (review.socialKit?.thumbnailAngle) {
    lines.push('Thumbnail Angle')
    lines.push(review.socialKit.thumbnailAngle)
    lines.push('')
  }

  return lines.join('\n').trim()
}

export function formatReviewDate(value) {
  const time = Date.parse(value || '')
  if (!Number.isFinite(time)) {
    return 'Unknown date'
  }

  return new Date(time).toLocaleString()
}

export function normalizeErrorMessage(error, fallback = 'Something went wrong.') {
  const raw = String(error?.message || error || '').trim()
  if (!raw) {
    return fallback
  }

  const jsonStart = raw.indexOf('{')
  if (jsonStart !== -1) {
    const jsonCandidate = raw.slice(jsonStart)
    try {
      const parsed = JSON.parse(jsonCandidate)
      const nested = parsed?.error || parsed
      const message = nested?.message || parsed?.message
      const code = nested?.code || parsed?.code
      if (message && code) {
        return `${message} (code ${code})`
      }
      if (message) {
        return message
      }
    } catch {
      // fall through to raw string
    }
  }

  return raw.replace(/^Error:\s*/i, '')
}

export function directorColorFromName(name) {
  const input = typeof name === 'string' && name.trim() ? name.trim() : 'co-streamer'
  let hash = 0
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % 360
  }
  return `hsl(${hash}, 75%, 56%)`
}

export function formatLocalAssetName(localPath, fallback) {
  const normalized = typeof localPath === 'string' ? localPath.trim() : ''
  if (!normalized) {
    return fallback
  }
  const pieces = normalized.split(/[/\\]/)
  return pieces[pieces.length - 1] || fallback
}

export function toPlayableFileUrl(localPath) {
  if (!localPath || typeof localPath !== 'string') {
    return ''
  }
  const normalized = localPath.replace(/\\/g, '/')
  return normalized.startsWith('file://') ? normalized : 'file:///' + normalized
}

export function resolveStoredDeviceId(devices, selectedId, selectedLabel) {
  const normalizedId = typeof selectedId === 'string' ? selectedId.trim() : ''
  if (normalizedId && devices.some((device) => device.deviceId === normalizedId)) {
    return normalizedId
  }

  const normalizedLabel = typeof selectedLabel === 'string' ? selectedLabel.trim().toLowerCase() : ''
  if (!normalizedLabel) {
    return ''
  }

  const labelMatch = devices.find((device) => device.label.trim().toLowerCase() === normalizedLabel)
  return labelMatch?.deviceId || ''
}

export function labelAudioDevice(device, index, fallbackPrefix) {
  const explicit = typeof device?.label === 'string' ? device.label.trim() : ''
  if (explicit) {
    return explicit
  }
  return `${fallbackPrefix} ${index + 1}`
}

export function getSupportedAudioMimeType() {
  if (typeof window === 'undefined' || !window.MediaRecorder) {
    return ''
  }

  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  return candidates.find((candidate) => window.MediaRecorder.isTypeSupported?.(candidate)) || ''
}

export function isSecretField(field) {
  return field.type !== 'text'
}

