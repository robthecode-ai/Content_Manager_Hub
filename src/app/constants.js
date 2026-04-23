export const FIELD_CONFIG = [
  {
    key: 'googleAiStudioKey',
    label: 'Google AI Studio API Key',
    linkLabel: 'Get key',
    linkHref: 'https://aistudio.google.com/app/apikey',
    placeholder: 'AIzaSy...'
  },
  {
    key: 'openRouterKey',
    label: 'OpenRouter API Key',
    linkLabel: 'Get key',
    linkHref: 'https://openrouter.ai/keys',
    placeholder: 'sk-or-v1-...'
  },
  {
    key: 'obsWebSocketPort',
    label: 'OBS WebSocket Port',
    linkLabel: 'Default port',
    linkHref: 'https://obsproject.com/kb/remote-control-guide',
    placeholder: '4455',
    inputMode: 'numeric',
    type: 'text',
    canValidate: false,
    helpText: 'Default OBS websocket port is 4455.'
  },
  {
    key: 'obsWebSocketPassword',
    label: 'OBS WebSocket Password',
    linkLabel: 'OBS setup guide',
    linkHref: 'https://obsproject.com/kb/remote-control-guide',
    placeholder: 'Local OBS password'
  }
]

export const NAV_ITEMS = [
  { id: 'live-session', label: 'live session', eyebrow: 'session' },
  { id: 'character-manager', label: 'character manager', eyebrow: 'cast' },
  { id: 'strategy-hub', label: 'strategy hub', eyebrow: 'output' },
  { id: 'coaching-logs', label: 'coaching logs', eyebrow: 'history' },
  { id: 'account-settings', label: 'app settings', eyebrow: 'setup', divider: true }
]

export const CHARACTER_LLM_OPTIONS = [
  { value: 'google-ai-studio', label: 'Google AI Studio / Gemini 3.1 Flash Lite Preview' },
  { value: 'openrouter-free', label: 'OpenRouter / openrouter/free' },
  { value: 'openrouter-custom', label: 'OpenRouter / Custom model' },
  { value: 'ollama', label: 'Ollama / Installed local model' }
]

export const CHARACTER_VOICE_ENGINES = [
  { value: 'kokoro', label: 'Kokoro' },
  { value: 'gemini-tts', label: 'Gemini 3.1 Flash TTS' }
]

export const GOOGLE_LLM_MODEL = 'gemini-3.1-flash-lite-preview'
export const GEMINI_TTS_SERVICE_MODEL = 'gemini-3.1-flash-tts-preview'

export const GEMINI_TTS_VOICE_OPTIONS = [
  { value: 'Zephyr', label: 'Zephyr (F - Bright & Cheerful)' },
  { value: 'Puck', label: 'Puck (M - Upbeat & Energetic)' },
  { value: 'Charon', label: 'Charon (M - Informative & Clear)' },
  { value: 'Kore', label: 'Kore (F - Firm & Confident)' },
  { value: 'Fenrir', label: 'Fenrir (M - Excitable & Dynamic)' },
  { value: 'Leda', label: 'Leda (F - Youthful & Energetic)' },
  { value: 'Orus', label: 'Orus (Firm)' },
  { value: 'Aoede', label: 'Aoede (F - Breezy & Casual)' },
  { value: 'Callirrhoe', label: 'Callirrhoe (Easy-going)' },
  { value: 'Autonoe', label: 'Autonoe (Bright)' },
  { value: 'Enceladus', label: 'Enceladus (M - Breathy & Soft)' },
  { value: 'Iapetus', label: 'Iapetus (M - Clear & Articulate)' },
  { value: 'Umbriel', label: 'Umbriel (Easy-going)' },
  { value: 'Algieba', label: 'Algieba (Smooth)' },
  { value: 'Despina', label: 'Despina (F - Smooth & Flowing)' },
  { value: 'Erinome', label: 'Erinome (Clear)' },
  { value: 'Algenib', label: 'Algenib (Gravelly)' },
  { value: 'Rasalgethi', label: 'Rasalgethi (Informative)' },
  { value: 'Laomedeia', label: 'Laomedeia (Upbeat)' },
  { value: 'Achernar', label: 'Achernar (Soft)' },
  { value: 'Alnilam', label: 'Alnilam (Firm)' },
  { value: 'Schedar', label: 'Schedar (Even)' },
  { value: 'Gacrux', label: 'Gacrux (Mature)' },
  { value: 'Pulcherrima', label: 'Pulcherrima (Forward)' },
  { value: 'Achird', label: 'Achird (Friendly)' },
  { value: 'Zubenelgenubi', label: 'Zubenelgenubi (Casual)' },
  { value: 'Vindemiatrix', label: 'Vindemiatrix (Gentle)' },
  { value: 'Sadachbia', label: 'Sadachbia (Lively)' },
  { value: 'Sadaltager', label: 'Sadaltager (Knowledgeable)' },
  { value: 'Sulafat', label: 'Sulafat (Warm)' }
]

export const SETTINGS_KEYS = ['googleAiStudioKey', 'openRouterKey']
export const CONNECTION_KEYS = ['obsWebSocketPort', 'obsWebSocketPassword']
export const REQUIRED_KEYS = FIELD_CONFIG.filter((field) => field.canValidate !== false).map((field) => field.key)

