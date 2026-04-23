const GOOGLE_LLM_MODEL = 'gemini-3.1-flash-lite-preview'
const GEMINI_TTS_SERVICE_MODEL = 'gemini-3.1-flash-tts-preview'

function buildDirectorPrompt({ streamContext, systemPrompt, characterName, userText }) {
  const safeCharacterName = characterName && characterName.trim() ? characterName.trim() : 'Co-Streamer'
  const safeContext = streamContext && streamContext.trim() ? streamContext.trim() : 'No extra stream context provided.'
  const safeSystemPrompt =
    systemPrompt && systemPrompt.trim()
      ? systemPrompt.trim()
      : 'You are a supportive and concise live co-streamer with high signal, low fluff.'
  const safeUserText = typeof userText === 'string' ? userText.trim() : ''

  return [
    `You are ${safeCharacterName}, an AI co-streamer.`,
    safeSystemPrompt,
    '',
    'Current stream context:',
    safeContext,
    '',
    'Latest user speech:',
    safeUserText,
    '',
    'Respond as a short live co-streamer line (1-4 sentences). Keep it practical and stream-friendly.'
  ].join('\n')
}

async function runDirectorTurn({
  googleApiKey,
  openRouterKey,
  streamContext,
  systemPrompt,
  characterName,
  userText,
  llmProvider,
  llmModel,
  voiceEngine,
  voiceModel,
  voiceServiceModel,
  tempDir,
  userDataPath,
  generateText,
  synthesize
}) {
  if (!userText || typeof userText !== 'string' || !userText.trim()) {
    throw new Error('User text is required for director turn.')
  }
  if (!tempDir || typeof tempDir !== 'string') {
    throw new Error('A temp directory is required for director TTS output.')
  }
  if (typeof generateText !== 'function' || typeof synthesize !== 'function') {
    throw new Error('Director turn requires generation and synthesis functions.')
  }

  const prompt = buildDirectorPrompt({ streamContext, systemPrompt, characterName, userText })
  const responseText = await generateText({
    provider: llmProvider || 'google-ai-studio',
    model: (llmProvider || 'google-ai-studio') === 'google-ai-studio' ? GOOGLE_LLM_MODEL : llmModel || GOOGLE_LLM_MODEL,
    prompt,
    googleApiKey: typeof googleApiKey === 'string' ? googleApiKey.trim() : '',
    openRouterKey: typeof openRouterKey === 'string' ? openRouterKey.trim() : ''
  })

  const tts = await synthesize({
    text: responseText,
    tempDir,
    userDataPath,
    engine: voiceEngine || 'kokoro',
    model: (voiceEngine || 'kokoro') === 'gemini-tts' ? GEMINI_TTS_SERVICE_MODEL : voiceServiceModel || undefined,
    voice: typeof voiceModel === 'string' && voiceModel.trim() ? voiceModel.trim() : undefined,
    apiKey: typeof googleApiKey === 'string' ? googleApiKey.trim() : ''
  })

  return {
    responseText,
    audioPath: tts.audioPath,
    voiceId: typeof voiceModel === 'string' && voiceModel.trim() ? voiceModel.trim() : 'af_heart',
    engine: tts.engine
  }
}

module.exports = { buildDirectorPrompt, runDirectorTurn }
