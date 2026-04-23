import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'
import { decodeFirstFrameToCanvas, exportClip, exportTestClip } from './services/mediabunnyEngine'
import { GEMINI_TTS_SERVICE_MODEL, GEMINI_TTS_VOICE_OPTIONS, GOOGLE_LLM_MODEL, REQUIRED_KEYS } from './app/constants.js'
import {
  blankAppSettings,
  blankCharacter,
  blankForm,
  formatCoachReview,
  formatSocialReview,
  getCharacterLlmConfig,
  getCharacterVoiceConfig,
  getSupportedAudioMimeType,
  hasAllRequiredValues,
  normalizeErrorMessage,
  resolveStoredDeviceId,
  toPlayableFileUrl
} from './app/helpers.js'
import {
  CharacterRosterView,
  CharacterWorkshopView,
  CoachingLogDetailView,
  CoachingLogsView,
  LiveSessionView,
  MenuDrawer,
  SettingsView,
  SetupBanner,
  StrategyHubView,
  TopNav
} from './app/views.jsx'
function AppView() {
  const [currentView, setCurrentView] = useState('live-session')
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isPanicActive, setIsPanicActive] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isConfigured, setIsConfigured] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [status, setStatus] = useState({ tone: 'idle', message: 'Ready.' })
  const [visibleSecrets, setVisibleSecrets] = useState({})
  const [fieldChecks, setFieldChecks] = useState({})
  const [form, setForm] = useState(blankForm)
  const [appSettingsForm, setAppSettingsForm] = useState(blankAppSettings)
  const [characters, setCharacters] = useState([])
  const [activeCastIds, setActiveCastIds] = useState([])
  const [voices, setVoices] = useState([])
  const [ollamaModels, setOllamaModels] = useState([])
  const [characterForm, setCharacterForm] = useState(blankCharacter)
  const [isCharacterWorkshopOpen, setIsCharacterWorkshopOpen] = useState(false)
  const [characterStatus, setCharacterStatus] = useState({ tone: 'idle', message: 'Character store idle.' })
  const [strategyInput, setStrategyInput] = useState('')
  const [strategyBusy, setStrategyBusy] = useState(false)
  const [strategyResult, setStrategyResult] = useState('')
  const [streamReviewBusy, setStreamReviewBusy] = useState(false)
  const [reviewClipExportBusy, setReviewClipExportBusy] = useState(false)
  const [strategySection, setStrategySection] = useState('clips')
  const [copiedSocialIndex, setCopiedSocialIndex] = useState(null)
  const [autoClipBusy, setAutoClipBusy] = useState(false)
  const [suggestedClips, setSuggestedClips] = useState([])
  const [exportedReviewClips, setExportedReviewClips] = useState([])
  const [currentReviewSource, setCurrentReviewSource] = useState('')
  const [currentReviewTitle, setCurrentReviewTitle] = useState('')
  const [currentReviewLogId, setCurrentReviewLogId] = useState('')
  const [performanceInput, setPerformanceInput] = useState('')
  const [performanceBusy, setPerformanceBusy] = useState(false)
  const [performanceResult, setPerformanceResult] = useState('')
  const [ytSourceInput, setYtSourceInput] = useState('')
  const [ytBusy, setYtBusy] = useState(false)
  const [transcriptFallbackStatus, setTranscriptFallbackStatus] = useState(null)
  const [toolInstallBusy, setToolInstallBusy] = useState(false)
  const [reviewLogs, setReviewLogs] = useState([])
  const [reviewLogsBusy, setReviewLogsBusy] = useState(false)
  const [reviewLogStatus, setReviewLogStatus] = useState('Completed reviews will appear here.')
  const [selectedReviewLog, setSelectedReviewLog] = useState(null)
  const [reviewLogDetailBusy, setReviewLogDetailBusy] = useState(false)
  const [taskProgress, setTaskProgress] = useState({ active: false, label: '', percent: 0 })
  const [directorContext, setDirectorContext] = useState('')
  const [directorInput, setDirectorInput] = useState('')
  const [directorBusy, setDirectorBusy] = useState(false)
  const [directorStatus, setDirectorStatus] = useState('Director idle.')
  const [directorLog, setDirectorLog] = useState([])
  const [directorCharacterId, setDirectorCharacterId] = useState('')
  const [directorListening, setDirectorListening] = useState(false)
  const [directorPhase, setDirectorPhase] = useState('idle')
  const [audioInputDevices, setAudioInputDevices] = useState([])
  const [audioOutputDevices, setAudioOutputDevices] = useState([])
  const [audioDeviceStatus, setAudioDeviceStatus] = useState('Audio devices follow your Windows defaults unless you override them here.')
  const [audioDevicesBusy, setAudioDevicesBusy] = useState(false)
  const [mediaFile, setMediaFile] = useState(null)
  const [mediaBusy, setMediaBusy] = useState(false)
  const [clipBusy, setClipBusy] = useState(false)
  const [mediaStatus, setMediaStatus] = useState('Choose a local .mp4 to preview, clip, or auto-cut.')
  const [mediaLogs, setMediaLogs] = useState([])
  const mediaCanvasRef = useRef(null)
  const directorMediaRecorderRef = useRef(null)
  const directorMediaStreamRef = useRef(null)
  const directorAudioChunksRef = useRef([])
  const directorPlaybackAudioRef = useRef(null)
  const directorHoldActiveRef = useRef(false)
  const directorLogRef = useRef(null)

  const hasSecureStore = useMemo(
    () =>
      Boolean(
        window?.secureStore?.getCredentials &&
          window?.secureStore?.setCredentials &&
          window?.secureStore?.validateKey
      ),
    []
  )
  const hasAppSettingsStore = useMemo(
    () => Boolean(window?.appSettings?.get && window?.appSettings?.set),
    []
  )
  const hasCharacterStore = useMemo(
    () =>
      Boolean(
        window?.characterStore?.state &&
          window?.characterStore?.save &&
          window?.characterStore?.delete &&
          window?.characterStore?.addToActiveCast &&
          window?.characterStore?.removeFromActiveCast
      ),
    []
  )
  const hasVoiceCatalog = useMemo(() => Boolean(window?.voiceCatalog?.list), [])
  const hasOllama = useMemo(() => Boolean(window?.ollama?.listModels), [])
  const hasStreamReview = useMemo(() => Boolean(window?.strategyHub?.reviewSource), [])
  const hasReviewClipExport = useMemo(() => Boolean(window?.strategyHub?.exportReviewClips), [])
  const hasReviewLogs = useMemo(
    () => Boolean(window?.strategyHub?.listReviewLogs && window?.strategyHub?.getReviewLog),
    []
  )
  const hasStrategyHub = useMemo(() => Boolean(window?.strategyHub?.generateSocialKit), [])
  const hasClipFinder = useMemo(() => Boolean(window?.strategyHub?.findClips), [])
  const hasPerformanceReview = useMemo(() => Boolean(window?.strategyHub?.analyzePerformance), [])
  const hasTranscriptFetch = useMemo(() => Boolean(window?.strategyHub?.fetchYtTranscript), [])
  const hasTranscriptCancel = useMemo(() => Boolean(window?.strategyHub?.cancelYtTranscript), [])
  const hasTranscriptFallbackStatus = useMemo(
    () => Boolean(window?.strategyHub?.getTranscriptFallbackStatus),
    []
  )
  const hasTranscriptToolInstaller = useMemo(
    () => Boolean(window?.strategyHub?.installTranscriptTools),
    []
  )
  const hasTranscriptProgressEvents = useMemo(
    () => Boolean(window?.strategyHub?.onYtTranscriptProgress),
    []
  )
  const hasStreamReviewProgressEvents = useMemo(
    () => Boolean(window?.strategyHub?.onStreamReviewProgress),
    []
  )
  const hasClipExportProgressEvents = useMemo(
    () => Boolean(window?.strategyHub?.onClipExportProgress),
    []
  )
  const hasActiveTaskCancel = useMemo(() => Boolean(window?.strategyHub?.cancelActiveTask), [])
  const hasDirector = useMemo(
    () => Boolean(window?.director?.respond && window?.director?.transcribeAudio),
    []
  )
  const hasDirectorLipSync = useMemo(() => Boolean(window?.director?.triggerLipSync), [])
  const hasVideoExport = useMemo(() => Boolean(window?.videoExport?.saveClip), [])
  const isStrategyTaskBusy =
    ytBusy ||
    streamReviewBusy ||
    reviewClipExportBusy ||
    strategyBusy ||
    performanceBusy ||
    mediaBusy ||
    clipBusy ||
    autoClipBusy ||
    toolInstallBusy
  const selectedDirectorCharacter = useMemo(
    () => characters.find((item) => item.id === directorCharacterId) || null,
    [characters, directorCharacterId]
  )
  const socialBlocks = useMemo(() => {
    if (!strategyResult.trim()) {
      return []
    }

    return strategyResult
      .split(/\n{2,}/)
      .map((block) => block.trim())
      .filter(Boolean)
  }, [strategyResult])
  const activeCharacters = useMemo(
    () => activeCastIds.map((id) => characters.find((item) => item.id === id)).filter(Boolean),
    [activeCastIds, characters]
  )
  const availableCharacters = useMemo(
    () => characters.filter((item) => !activeCastIds.includes(item.id)),
    [activeCastIds, characters]
  )
  const setupNotice = !isLoading && !isConfigured

  const loadCharacterData = useCallback(async () => {
    if (!hasCharacterStore) {
      return
    }
    try {
      const state = await window.characterStore.state()
      setCharacters(Array.isArray(state?.characters) ? state.characters : [])
      setActiveCastIds(Array.isArray(state?.activeCastIds) ? state.activeCastIds : [])
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Character load failed: ${error.message}` })
    }
  }, [hasCharacterStore])

  const loadVoices = useCallback(async () => {
    if (!hasVoiceCatalog) {
      return
    }
    try {
      const list = await window.voiceCatalog.list()
      setVoices(Array.isArray(list) ? list : [])
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Voice catalog load failed: ${error.message}` })
    }
  }, [hasVoiceCatalog])

  const loadOllamaModels = useCallback(async () => {
    if (!hasOllama) {
      return
    }
    try {
      const list = await window.ollama.listModels()
      setOllamaModels(Array.isArray(list) ? list : [])
    } catch (error) {
      console.error(error)
      setOllamaModels([])
      setCharacterStatus({ tone: 'error', message: `Ollama models unavailable: ${error.message}` })
    }
  }, [hasOllama])

  const refreshAudioDevices = useCallback(async (options = {}) => {
    const requestAccess = Boolean(options.requestAccess)

    if (!navigator?.mediaDevices?.enumerateDevices) {
      setAudioDeviceStatus('Audio device enumeration is unavailable in this renderer.')
      return
    }

    let permissionStream = null

    try {
      setAudioDevicesBusy(true)

      if (requestAccess && navigator.mediaDevices.getUserMedia) {
        permissionStream = await navigator.mediaDevices.getUserMedia({ audio: true })
      }

      const devices = await navigator.mediaDevices.enumerateDevices()
      const nextInputs = devices.filter((device) => device.kind === 'audioinput')
      const nextOutputs = devices.filter((device) => device.kind === 'audiooutput')

      setAudioInputDevices(nextInputs)
      setAudioOutputDevices(nextOutputs)
      setAppSettingsForm((prev) => ({
        ...prev,
        audioInputDeviceId: resolveStoredDeviceId(nextInputs, prev.audioInputDeviceId, prev.audioInputDeviceLabel),
        audioOutputDeviceId: resolveStoredDeviceId(nextOutputs, prev.audioOutputDeviceId, prev.audioOutputDeviceLabel)
      }))
      setAudioDeviceStatus(
        requestAccess
          ? 'Audio devices refreshed from the OS.'
          : 'Audio devices follow your Windows defaults unless you override them here.'
      )
    } catch (error) {
      console.error(error)
      setAudioDeviceStatus(`Audio device refresh failed: ${normalizeErrorMessage(error)}`)
    } finally {
      permissionStream?.getTracks?.().forEach((track) => track.stop())
      setAudioDevicesBusy(false)
    }
  }, [])

  const evaluateSetupState = useCallback(async (credentials, options = {}) => {
    const quiet = Boolean(options.quiet)

    if (!hasSecureStore) {
      setIsConfigured(false)
      return false
    }

    if (!hasAllRequiredValues(credentials)) {
      setIsConfigured(false)
      if (!quiet) {
        setStatus({
          tone: 'idle',
          message: 'Add your keys in Settings to enable AI generation, direction, and OBS control.'
        })
      }
      return false
    }

    try {
      const results = await Promise.all(
        REQUIRED_KEYS.map((key) =>
          window.secureStore.validateKey({
            key,
            value: credentials[key],
            options: key === 'obsWebSocketPassword' ? { port: obsPortFromCredentials(credentials) } : undefined
          })
        )
      )
      const allValid = results.every((result) => result.ok)
      setIsConfigured(allValid)
      if (!quiet) {
        setStatus(
          allValid
            ? { tone: 'ok', message: 'Keys look valid. Full automation is unlocked.' }
            : {
                tone: 'error',
                message: 'Some saved keys still need attention. Update them in Settings.'
              }
        )
      }
      return allValid
    } catch (error) {
      console.error(error)
      setIsConfigured(false)
      if (!quiet) {
        setStatus({
          tone: 'error',
          message: `Setup check failed: ${normalizeErrorMessage(error)}`
        })
      }
      return false
    }
  }, [hasSecureStore])

  useEffect(() => {
    let isMounted = true

    async function hydrateSettings() {
      if (!hasSecureStore) {
        setStatus({
          tone: 'error',
          message: 'Secure storage is unavailable. Open the packaged Electron app to manage credentials.'
        })
        setIsLoading(false)
        return
      }

      try {
        const [credentials, savedAppSettings] = await Promise.all([
          window.secureStore.getCredentials(),
          hasAppSettingsStore ? window.appSettings.get() : Promise.resolve(blankAppSettings())
        ])
        if (!isMounted) {
          return
        }

        const nextForm = {
          googleAiStudioKey: credentials?.googleAiStudioKey ?? '',
          openRouterKey: credentials?.openRouterKey ?? '',
          obsWebSocketPort: credentials?.obsWebSocketPort ?? '4455',
          obsWebSocketPassword: credentials?.obsWebSocketPassword ?? ''
        }
        setForm(nextForm)
        setAppSettingsForm({
          ...blankAppSettings(),
          ...(savedAppSettings && typeof savedAppSettings === 'object' ? savedAppSettings : {})
        })
        await evaluateSetupState(nextForm, { quiet: false })
      } catch (error) {
        console.error(error)
        if (isMounted) {
          setStatus({
            tone: 'error',
            message: 'Could not read saved app settings. Check OS keychain availability.'
          })
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    hydrateSettings()

    return () => {
      isMounted = false
    }
  }, [hasSecureStore, hasAppSettingsStore, evaluateSetupState])

  useEffect(() => {
    if (isLoading) {
      return
    }
    loadCharacterData()
    loadVoices()
    loadOllamaModels()
  }, [isLoading, loadCharacterData, loadVoices, loadOllamaModels])

  useEffect(() => {
    if (!directorCharacterId && activeCharacters.length > 0) {
      setDirectorCharacterId(activeCharacters[0].id)
    }
  }, [activeCharacters, directorCharacterId])

  useEffect(() => {
    if (directorCharacterId && !activeCharacters.some((item) => item.id === directorCharacterId)) {
      setDirectorCharacterId(activeCharacters[0]?.id || '')
    }
  }, [activeCharacters, directorCharacterId])

  useEffect(() => {
    setCharacterForm((prev) => {
      if (prev.voiceEngine === 'kokoro' && !prev.voiceModel && voices.length > 0) {
        return { ...prev, voiceModel: voices[0], voiceId: voices[0], voiceServiceModel: '' }
      }
      if (prev.voiceEngine === 'gemini-tts' && !prev.voiceModel) {
        return {
          ...prev,
          voiceModel: GEMINI_TTS_VOICE_OPTIONS[0].value,
          voiceServiceModel: GEMINI_TTS_SERVICE_MODEL,
          voiceId: prev.voiceId || 'af_heart'
        }
      }
      return prev
    })
  }, [voices])

  useEffect(() => {
    refreshAudioDevices()

    const handleDeviceChange = () => {
      refreshAudioDevices()
    }

    navigator?.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange)

    return () => {
      navigator?.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange)
      if (directorMediaRecorderRef.current?.state === 'recording') {
        directorMediaRecorderRef.current.stop()
      }
      if (directorMediaStreamRef.current) {
        directorMediaStreamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (directorPlaybackAudioRef.current) {
        directorPlaybackAudioRef.current.pause?.()
        directorPlaybackAudioRef.current = null
      }
    }
  }, [refreshAudioDevices])

  useEffect(() => {
    let isMounted = true

    async function loadTranscriptStatus() {
      if (isLoading || !hasTranscriptFallbackStatus) {
        return
      }
      try {
        const transcriptStatus = await window.strategyHub.getTranscriptFallbackStatus()
        if (isMounted) {
          setTranscriptFallbackStatus(transcriptStatus)
        }
      } catch (error) {
        if (isMounted) {
          setTranscriptFallbackStatus({ ok: false, ready: false, error: error.message })
        }
      }
    }

    loadTranscriptStatus()
    return () => {
      isMounted = false
    }
  }, [isLoading, hasTranscriptFallbackStatus])

  useEffect(() => {
    if (!hasTranscriptProgressEvents) {
      return () => {}
    }

    const unsubscribe = window.strategyHub.onYtTranscriptProgress((payload) => {
      const stage = payload?.stage || ''
      const label = payload?.message || 'Processing source...'
      const stageToPercent = {
        'primary-fetch': 20,
        'fallback-start': 35,
        'fallback-check': 45,
        'fallback-download': 65,
        'fallback-transcribe': 85
      }
      const percent = stageToPercent[stage] || 50
      setTaskProgress({ active: true, label, percent })
      setMediaStatus(label)
    })

    return () => {
      unsubscribe?.()
    }
  }, [hasTranscriptProgressEvents])

  useEffect(() => {
    if (!hasStreamReviewProgressEvents) {
      return () => {}
    }

    const unsubscribe = window.strategyHub.onStreamReviewProgress((payload) => {
      const label = payload?.message || 'Reviewing stream...'
      const percent = Number.isFinite(payload?.percent) ? payload.percent : 50
      setTaskProgress({ active: true, label, percent })
      setMediaStatus(label)
    })

    return () => {
      unsubscribe?.()
    }
  }, [hasStreamReviewProgressEvents])

  useEffect(() => {
    if (!hasClipExportProgressEvents) {
      return () => {}
    }

    const unsubscribe = window.strategyHub.onClipExportProgress((payload) => {
      const label = payload?.message || 'Exporting review clips...'
      const percent = Number.isFinite(payload?.percent) ? payload.percent : 50
      setTaskProgress({ active: true, label, percent })
      setMediaStatus(label)
    })

    return () => {
      unsubscribe?.()
    }
  }, [hasClipExportProgressEvents])

  const loadReviewLogs = useCallback(
    async (options = {}) => {
      const quiet = Boolean(options.quiet)
      if (!hasReviewLogs) {
        if (!quiet) {
          setReviewLogStatus('Review history is unavailable until the desktop bridge is active.')
        }
        return
      }

      try {
        setReviewLogsBusy(true)
        if (!quiet) {
          setReviewLogStatus('Loading coaching logs...')
        }
        const result = await window.strategyHub.listReviewLogs()
        const entries = Array.isArray(result?.entries) ? result.entries : []
        setReviewLogs(entries)
        if (!entries.length && !quiet) {
          setReviewLogStatus('No coaching logs yet. Run a stream review to create one.')
        } else if (!quiet) {
          setReviewLogStatus('Select a review to reopen the full notes.')
        }
      } catch (error) {
        console.error(error)
        setReviewLogStatus(`Failed to load coaching logs: ${normalizeErrorMessage(error)}`)
      } finally {
        setReviewLogsBusy(false)
      }
    },
    [hasReviewLogs]
  )

  useEffect(() => {
    if (isLoading || !hasReviewLogs) {
      return
    }
    loadReviewLogs({ quiet: true }).catch((error) => {
      console.error(error)
    })
  }, [isLoading, hasReviewLogs, loadReviewLogs])

  useEffect(() => {
    const container = directorLogRef.current
    if (!container) {
      return
    }
    container.scrollTop = container.scrollHeight
  }, [directorLog])

  function setView(nextView) {
    setCurrentView(nextView)
    setIsMenuOpen(false)
    if (nextView !== 'coaching-logs') {
      setSelectedReviewLog(null)
    }
  }

  function handleChange(event) {
    const { name, value } = event.target
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  function handleAppSettingChange(key, value) {
    const deviceList = key === 'audioInputDeviceId' ? audioInputDevices : audioOutputDevices
    const labelKey = key === 'audioInputDeviceId' ? 'audioInputDeviceLabel' : 'audioOutputDeviceLabel'
    const matchedDevice = deviceList.find((device) => device.deviceId === value)

    setAppSettingsForm((prev) => ({
      ...prev,
      [key]: value,
      [labelKey]: matchedDevice?.label || ''
    }))
  }

  function obsPortFromCredentials(credentials) {
    const parsed = Number.parseInt(String(credentials?.obsWebSocketPort ?? '').trim(), 10)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 4455
  }

  async function handleSave(event) {
    event.preventDefault()

    if (!hasSecureStore) {
      setStatus({
        tone: 'error',
        message: 'Secure storage is unavailable. Save requires the packaged Electron app.'
      })
      return
    }

    try {
      setIsSaving(true)
      setStatus({ tone: 'idle', message: 'Saving app settings and encrypted credentials...' })
      if (hasAppSettingsStore) {
        await window.appSettings.set(appSettingsForm)
      }
      await window.secureStore.setCredentials(form)
      const valid = await evaluateSetupState(form, { quiet: false })
      setStatus({
        tone: valid ? 'ok' : 'idle',
        message: valid
          ? 'App settings saved. Full automation is ready.'
          : 'App settings saved. Finish key setup whenever you are ready.'
      })
      if (valid) {
        setCurrentView('live-session')
      }
    } catch (error) {
      console.error(error)
      setStatus({
        tone: 'error',
        message: 'Save failed. Verify safeStorage is available on this machine.'
      })
    } finally {
      setIsSaving(false)
    }
  }

  function continueWithoutSetup() {
    setCurrentView('live-session')
    setStatus({
      tone: 'idle',
      message: 'You can explore the app now. Add keys in Settings when you want live AI features.'
    })
  }

  async function validateField(fieldKey) {
    if (!hasSecureStore) {
      setFieldChecks((prev) => ({
        ...prev,
        [fieldKey]: {
          tone: 'error',
          message: 'Validation is unavailable outside the packaged app.'
        }
      }))
      return
    }

    setFieldChecks((prev) => ({
      ...prev,
      [fieldKey]: { tone: 'idle', message: 'Validating...' }
    }))

    try {
      const result = await window.secureStore.validateKey({
        key: fieldKey,
        value: form[fieldKey],
        options: fieldKey === 'obsWebSocketPassword' ? { port: obsPortFromCredentials(form) } : undefined
      })
      setFieldChecks((prev) => ({
        ...prev,
        [fieldKey]: {
          tone: result.ok ? 'ok' : 'error',
          message: normalizeErrorMessage(result.message, 'Validation failed.')
        }
      }))
    } catch (error) {
      console.error(error)
      setFieldChecks((prev) => ({
        ...prev,
        [fieldKey]: {
          tone: 'error',
          message: `Validation failed: ${normalizeErrorMessage(error)}`
        }
      }))
    }
  }

  function openCharacterWorkshop(character = null) {
    if (character) {
      const llmConfig = getCharacterLlmConfig(character)
      const voiceConfig = getCharacterVoiceConfig(character)
      setCharacterForm({
        id: character.id,
        name: character.name,
        systemPrompt: character.systemPrompt,
        llmProvider: llmConfig.llmProvider,
        llmModel: llmConfig.llmModel,
        openRouterMode: llmConfig.openRouterMode,
        openRouterModelName: llmConfig.openRouterModelName,
        ollamaModel: llmConfig.ollamaModel,
        voiceEngine: voiceConfig.voiceEngine,
        voiceModel: voiceConfig.voiceModel,
        voiceServiceModel: voiceConfig.voiceServiceModel,
        voiceId: voiceConfig.voiceId,
        model: llmConfig.llmModel || GOOGLE_LLM_MODEL,
        avatarPath: character.avatarPath || '',
        obsStillPath: character.obsStillPath || '',
        obsTalkingPath1: character.obsTalkingPath1 || '',
        obsTalkingPath2: character.obsTalkingPath2 || ''
      })
    } else {
      setCharacterForm((prev) => ({
        ...blankCharacter(),
        voiceModel: voices[0] || prev.voiceModel || '',
        voiceServiceModel: '',
        voiceId: voices[0] || prev.voiceId || ''
      }))
    }
    setCharacterStatus({ tone: 'idle', message: 'Shape the cast voice, then save to your local roster.' })
    setCurrentView('character-manager')
    setIsCharacterWorkshopOpen(true)
    setIsMenuOpen(false)
  }

  async function saveCharacter(event) {
    event.preventDefault()
    if (!hasCharacterStore) {
      setCharacterStatus({ tone: 'error', message: 'Character storage is unavailable.' })
      return
    }

    try {
      setCharacterStatus({ tone: 'idle', message: 'Saving character...' })
      await window.characterStore.save(characterForm)
      await loadCharacterData()
      setCharacterStatus({ tone: 'ok', message: 'Character saved to your roster.' })
      setIsCharacterWorkshopOpen(false)
      setCharacterForm(blankCharacter())
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Save failed: ${error.message}` })
    }
  }

  async function removeCharacter(id) {
    if (!hasCharacterStore) {
      return
    }
    try {
      await window.characterStore.delete(id)
      await loadCharacterData()
      setCharacterStatus({ tone: 'ok', message: 'Character removed from the roster.' })
      if (characterForm.id === id) {
        setCharacterForm(blankCharacter())
      }
      if (directorCharacterId === id) {
        setDirectorCharacterId('')
      }
      setIsCharacterWorkshopOpen(false)
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Delete failed: ${error.message}` })
    }
  }

  const applyPreferredAudioOutput = useCallback(
    async (audioElement) => {
      if (!audioElement || typeof audioElement.setSinkId !== 'function') {
        return
      }

      const resolvedDeviceId = resolveStoredDeviceId(
        audioOutputDevices,
        appSettingsForm.audioOutputDeviceId,
        appSettingsForm.audioOutputDeviceLabel
      )

      if (!resolvedDeviceId) {
        return
      }

      try {
        await audioElement.setSinkId(resolvedDeviceId)
      } catch (error) {
        console.error(error)
        setAudioDeviceStatus(`Audio output fallback engaged: ${normalizeErrorMessage(error)}`)
      }
    },
    [audioOutputDevices, appSettingsForm.audioOutputDeviceId, appSettingsForm.audioOutputDeviceLabel]
  )

  useEffect(() => {
    const activeAudio = directorPlaybackAudioRef.current
    if (!activeAudio) {
      return
    }

    applyPreferredAudioOutput(activeAudio).catch((error) => {
      console.error(error)
    })
  }, [applyPreferredAudioOutput])

  async function addCharacterToActiveCast(id) {
    if (!hasCharacterStore) {
      return
    }
    try {
      await window.characterStore.addToActiveCast(id)
      await loadCharacterData()
      setCharacterStatus({ tone: 'ok', message: 'Character added to the active cast.' })
      if (!directorCharacterId) {
        setDirectorCharacterId(id)
      }
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Could not add to active cast: ${error.message}` })
    }
  }

  async function removeCharacterFromActiveCast(id) {
    if (!hasCharacterStore) {
      return
    }
    try {
      await window.characterStore.removeFromActiveCast(id)
      await loadCharacterData()
      setCharacterStatus({ tone: 'ok', message: 'Character removed from the active cast.' })
    } catch (error) {
      console.error(error)
      setCharacterStatus({ tone: 'error', message: `Could not remove from active cast: ${error.message}` })
    }
  }

  async function generateSocialKit() {
    if (!hasStrategyHub) {
      setStrategyResult('Social generation is unavailable until the desktop bridge is active.')
      return
    }
    if (!strategyInput.trim()) {
      setStrategyResult('Paste notes or fetch a transcript first.')
      return
    }

    try {
      setStrategyBusy(true)
      setStrategyResult('Generating social kit...')
      const result = await window.strategyHub.generateSocialKit({ sourceText: strategyInput })
      setStrategyResult(result.output)
    } catch (error) {
      console.error(error)
      setStrategyResult(`Generation failed: ${normalizeErrorMessage(error)}`)
    } finally {
      setStrategyBusy(false)
    }
  }

  function appendMediaLog(message) {
    setMediaLogs((prev) => [...prev.slice(-11), message])
    console.log(`[Video Pipeline] ${message}`)
  }

  async function runMediaSmokeTest() {
    if (!mediaFile) {
      setMediaStatus('Pick a local .mp4 file first.')
      return
    }

    try {
      setMediaBusy(true)
      setTaskProgress({ active: true, label: 'Preparing video preview...', percent: 25 })
      setMediaStatus('Decoding first frame locally with WebCodecs...')
      setMediaLogs([])
      const result = await decodeFirstFrameToCanvas({
        file: mediaFile,
        canvas: mediaCanvasRef.current,
        log: appendMediaLog
      })
      setMediaStatus(
        `Success: ${result.codec} first frame rendered at ${result.timestamp.toFixed(3)}s (${result.width}x${result.height}).`
      )
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      setMediaStatus(`Video preview failed: ${normalizeErrorMessage(error)}`)
      setTaskProgress({ active: false, label: '', percent: 0 })
      appendMediaLog(`Failure: ${normalizeErrorMessage(error)}`)
    } finally {
      setMediaBusy(false)
    }
  }

  async function exportFiveSecondClip() {
    if (!mediaFile) {
      setMediaStatus('Pick a local .mp4 file first.')
      return
    }
    if (!hasVideoExport) {
      setMediaStatus('Video export is unavailable until the desktop bridge is active.')
      return
    }

    try {
      setClipBusy(true)
      setTaskProgress({ active: true, label: 'Exporting clip...', percent: 30 })
      appendMediaLog('Starting 5-second local clip export.')
      const result = await exportTestClip({
        file: mediaFile,
        start: 0,
        duration: 5,
        log: appendMediaLog
      })
      const saveResult = await window.videoExport.saveClip({
        bytes: new Uint8Array(result.buffer),
        fileName: `${mediaFile.name.replace(/\.[^/.]+$/, '')}-clip-5s.mp4`
      })
      setMediaStatus(`Clip export complete: ${saveResult.path}`)
      setTaskProgress({ active: false, label: '', percent: 100 })
      appendMediaLog(`Clip saved to ${saveResult.path}`)
    } catch (error) {
      console.error(error)
      setMediaStatus(`Clip export failed: ${normalizeErrorMessage(error)}`)
      setTaskProgress({ active: false, label: '', percent: 0 })
      appendMediaLog(`Failure: ${normalizeErrorMessage(error)}`)
    } finally {
      setClipBusy(false)
    }
  }

  async function runAutoClip() {
    if (!mediaFile) {
      setMediaStatus('Pick a local .mp4 file first.')
      return
    }
    if (!strategyInput.trim()) {
      setMediaStatus('Load transcript or session notes before auto-clipping.')
      return
    }
    if (!hasClipFinder || !hasVideoExport) {
      setMediaStatus('Auto-clip is unavailable until the desktop bridge is active.')
      return
    }

    try {
      setAutoClipBusy(true)
      setTaskProgress({ active: true, label: 'Analyzing transcript for clip points...', percent: 20 })
      setSuggestedClips([])
      appendMediaLog('Requesting clip timestamp suggestions...')
      const found = await window.strategyHub.findClips({ transcriptText: strategyInput })
      const clips = Array.isArray(found?.clips) ? found.clips : []
      setSuggestedClips(clips)

      if (clips.length === 0) {
        setMediaStatus('No clip ranges returned.')
        return
      }

      appendMediaLog(`Found ${clips.length} clip(s). Exporting sequentially...`)
      let savedCount = 0
      for (let i = 0; i < clips.length; i += 1) {
        const clip = clips[i]
        appendMediaLog(
          `Exporting clip ${i + 1}/${clips.length}: ${clip.startMs}ms-${clip.endMs}ms (${clip.title})`
        )
        const result = await exportClip({
          file: mediaFile,
          startTimeMs: clip.startMs,
          endTimeMs: clip.endMs,
          log: appendMediaLog
        })
        const save = await window.videoExport.saveClip({
          bytes: new Uint8Array(result.buffer),
          fileName: `${mediaFile.name.replace(/\.[^/.]+$/, '')}-auto-${i + 1}.mp4`
        })
        savedCount += 1
        setTaskProgress({
          active: true,
          label: `Exporting clip ${i + 1} of ${clips.length}...`,
          percent: Math.round(((i + 1) / clips.length) * 100)
        })
        appendMediaLog(`Saved clip ${i + 1}: ${save.path}`)
      }

      setMediaStatus(`Auto-clip complete. Saved ${savedCount} clip(s) to Downloads.`)
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      setMediaStatus(`Auto-clip failed: ${normalizeErrorMessage(error)}`)
      setTaskProgress({ active: false, label: '', percent: 0 })
      appendMediaLog(`Failure: ${normalizeErrorMessage(error)}`)
    } finally {
      setAutoClipBusy(false)
    }
  }

  async function analyzeSourceInput() {
    if (!ytSourceInput.trim()) {
      setMediaStatus('Paste a YouTube link, Twitch link, or transcript notes first.')
      return
    }

    if (!hasStreamReview) {
      setMediaStatus('Unified stream review is unavailable until the desktop bridge is active.')
      return
    }

    try {
      setStreamReviewBusy(true)
      setTaskProgress({ active: true, label: 'Preparing stream review...', percent: 5 })
      setMediaStatus('Preparing stream review...')
      setPerformanceResult('')
      setStrategyResult('')
      setSuggestedClips([])
      setExportedReviewClips([])

      const result = await window.strategyHub.reviewSource({ source: ytSourceInput })
      const transcriptText = result?.transcript?.text || ytSourceInput.trim()
      const review = result?.review || null

      setStrategyInput(transcriptText)
      setPerformanceInput(transcriptText)
      setPerformanceResult(formatCoachReview(review))
      setStrategyResult(formatSocialReview(review))
      setSuggestedClips(Array.isArray(review?.suggestedClips) ? review.suggestedClips : [])
      setExportedReviewClips(Array.isArray(result?.exportedClips) ? result.exportedClips : [])
      setCurrentReviewSource(result?.source || ytSourceInput.trim())
      setCurrentReviewTitle(result?.analysisPacket?.title || result?.source || ytSourceInput.trim())
      setCurrentReviewLogId(result?.logId || '')
      setStrategySection('coach')
      await loadReviewLogs({ quiet: true })
      setMediaStatus(
        result?.cached
          ? 'Loaded cached stream review. Transcript, coaching notes, and social kit are ready.'
          : 'Stream review complete. Coaching notes, social kit, and clip suggestions are ready.'
      )
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      setMediaStatus(`Stream review failed: ${normalizeErrorMessage(error)}`)
      setTaskProgress({ active: false, label: '', percent: 0 })
    } finally {
      setStreamReviewBusy(false)
    }
  }

  async function fetchYouTubeTranscript() {
    if (!hasTranscriptFetch) {
      setMediaStatus('Transcript fetch is unavailable until the desktop bridge is active.')
      return
    }
    if (!ytSourceInput.trim()) {
      setMediaStatus('Enter a YouTube link, Twitch VOD link, or video ID first.')
      return
    }

    try {
      setYtBusy(true)
      setTaskProgress({ active: true, label: 'Starting transcript fetch...', percent: 10 })
      setMediaStatus('Fetching transcript from source...')
      const result = await window.strategyHub.fetchYtTranscript({ source: ytSourceInput })
      setStrategyInput(result.text)
      setPerformanceInput(result.text)
      setMediaStatus(
        `Transcript fetched for ${result.platform || 'source'} ${result.videoId || ''}. Loaded ${result.segments.length} segments into the content tools.`
      )
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      if (error?.message?.toLowerCase?.().includes('cancel')) {
        setMediaStatus('Transcript fetch cancelled.')
      } else {
        setMediaStatus(`Transcript fetch failed: ${normalizeErrorMessage(error)}`)
      }
      setTaskProgress({ active: false, label: '', percent: 0 })
    } finally {
      setYtBusy(false)
    }
  }

  async function installTranscriptTools() {
    if (!hasTranscriptToolInstaller) {
      setMediaStatus('Fallback tool installation is unavailable here.')
      return
    }

    try {
      setToolInstallBusy(true)
      setTaskProgress({ active: true, label: 'Installing transcript tools...', percent: 30 })
      setMediaStatus('Installing transcript fallback tools...')
      const result = await window.strategyHub.installTranscriptTools({})
      const missing = result.results?.find((item) => item.status === 'missing-url')
      if (missing) {
        setMediaStatus(
          'yt-dlp installed. Whisper still needs a download URL if you want one-click setup.'
        )
      } else {
        setMediaStatus('Transcript fallback tools installed. Rechecking readiness...')
      }
      if (hasTranscriptFallbackStatus) {
        const transcriptStatus = await window.strategyHub.getTranscriptFallbackStatus()
        setTranscriptFallbackStatus(transcriptStatus)
      }
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      setMediaStatus(`Tool installation failed: ${normalizeErrorMessage(error)}`)
      setTaskProgress({ active: false, label: '', percent: 0 })
    } finally {
      setToolInstallBusy(false)
    }
  }

  async function cancelYouTubeTranscriptFetch() {
    if (!hasTranscriptCancel) {
      return
    }
    try {
      await window.strategyHub.cancelYtTranscript()
      setMediaStatus('Transcript fetch cancelled.')
      setTaskProgress({ active: false, label: '', percent: 0 })
    } catch (error) {
      console.error(error)
      setMediaStatus(`Cancel failed: ${normalizeErrorMessage(error)}`)
    }
  }

  async function analyzePerformance() {
    if (!hasPerformanceReview) {
      setPerformanceResult('Performance analysis is unavailable until the desktop bridge is active.')
      return
    }
    if (!performanceInput.trim()) {
      setPerformanceResult('Paste notes or fetch a transcript first.')
      return
    }

    try {
      setPerformanceBusy(true)
      setPerformanceResult('Analyzing performance...')
      const result = await window.strategyHub.analyzePerformance({ streamData: performanceInput })
      setPerformanceResult(result.feedback)
    } catch (error) {
      console.error(error)
      setPerformanceResult(`Performance analysis failed: ${normalizeErrorMessage(error)}`)
    } finally {
      setPerformanceBusy(false)
    }
  }

  function appendDirectorLog(entry) {
    setDirectorLog((prev) => [...prev.slice(-79), { id: Date.now() + Math.random(), ts: Date.now(), ...entry }])
  }

  async function runDirectorTurnFromText(sourceText) {
    const userText = typeof sourceText === 'string' ? sourceText.trim() : ''
    if (!userText) {
      setDirectorStatus('Add text or use hold-to-speak first.')
      return
    }
    if (!selectedDirectorCharacter) {
      setDirectorStatus('Add a character in Character Manager before starting a live session.')
      return
    }
    if (!hasDirector) {
      setDirectorStatus('Director controls are unavailable until the desktop bridge is active.')
      return
    }

    try {
      setDirectorBusy(true)
      setDirectorPhase('thinking')
      setDirectorStatus('Generating co-streamer response...')
      appendDirectorLog({ role: 'user', speaker: 'You', text: userText })
      setDirectorInput('')

      const llmConfig = getCharacterLlmConfig(selectedDirectorCharacter)
      const voiceConfig = getCharacterVoiceConfig(selectedDirectorCharacter)
      const result = await window.director.respond({
        streamContext: directorContext,
        systemPrompt: selectedDirectorCharacter?.systemPrompt || '',
        characterName: selectedDirectorCharacter?.name || 'Co-Streamer',
        llmProvider: llmConfig.llmProvider || 'google-ai-studio',
        llmModel: llmConfig.llmModel || GOOGLE_LLM_MODEL,
        voiceEngine: voiceConfig.voiceEngine || 'kokoro',
        voiceModel: voiceConfig.voiceModel || voiceConfig.voiceId || '',
        voiceServiceModel: voiceConfig.voiceServiceModel || '',
        userText
      })

      appendDirectorLog({
        role: 'ai',
        speaker: selectedDirectorCharacter?.name || 'Co-Streamer',
        text: result.responseText
      })
      const playable = toPlayableFileUrl(result.audioPath)
      let lipSyncStarted = false
      if (hasDirectorLipSync) {
        const startResult = await window.director.triggerLipSync({
          speaking: true,
          characterName: selectedDirectorCharacter?.name || 'Co-Streamer'
        })
        lipSyncStarted = Boolean(startResult?.ok)
      }

      try {
        setDirectorPhase('speaking')
        if (playable) {
          const audio = new Audio(playable)
          directorPlaybackAudioRef.current = audio
          await applyPreferredAudioOutput(audio)
          await new Promise((resolve, reject) => {
            audio.onended = () => {
              if (directorPlaybackAudioRef.current === audio) {
                directorPlaybackAudioRef.current = null
              }
              resolve()
            }
            audio.onerror = () => reject(new Error('Audio playback failed.'))
            audio.play().catch(reject)
          })
        }
      } finally {
        if (directorPlaybackAudioRef.current) {
          directorPlaybackAudioRef.current = null
        }
        if (lipSyncStarted && hasDirectorLipSync) {
          await window.director.triggerLipSync({
            speaking: false,
            characterName: selectedDirectorCharacter?.name || 'Co-Streamer'
          })
        }
      }
      setDirectorStatus(`Response ready via ${result.engine}.`)
    } catch (error) {
      console.error(error)
      setDirectorStatus(`Director turn failed: ${normalizeErrorMessage(error)}`)
    } finally {
      setDirectorPhase('idle')
      setDirectorBusy(false)
    }
  }

  function clearDirectorMediaCapture() {
    if (directorMediaStreamRef.current) {
      directorMediaStreamRef.current.getTracks().forEach((track) => track.stop())
      directorMediaStreamRef.current = null
    }
    directorMediaRecorderRef.current = null
    directorAudioChunksRef.current = []
  }

  async function blobToBase64(blob) {
    const buffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    const chunkSize = 0x8000
    let binary = ''

    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
    }

    return btoa(binary)
  }

  async function transcribeDirectorAudio(audioBlob) {
    if (!hasDirector) {
      throw new Error('Director controls are unavailable until the desktop bridge is active.')
    }

    const mimeType = audioBlob.type || getSupportedAudioMimeType() || 'audio/webm'
    const audioBase64 = await blobToBase64(audioBlob)
    setDirectorStatus('Transcribing microphone input...')

    const result = await window.director.transcribeAudio({
      audioBase64,
      mimeType
    })

    const transcript = String(result?.transcript || '').trim()
    if (!transcript) {
      throw new Error('The microphone capture did not produce readable speech.')
    }

    setDirectorInput(transcript)
    return transcript
  }

  async function beginDirectorHoldToSpeak() {
    if (directorBusy || directorListening) {
      return
    }
    if (!hasDirector) {
      setDirectorStatus('Microphone input is unavailable until the desktop bridge is active.')
      return
    }
    if (!navigator?.mediaDevices?.getUserMedia || typeof window.MediaRecorder === 'undefined') {
      setDirectorStatus('Microphone capture is unavailable in this renderer. Use typed input instead.')
      return
    }

    const preferredInputId = resolveStoredDeviceId(
      audioInputDevices,
      appSettingsForm.audioInputDeviceId,
      appSettingsForm.audioInputDeviceLabel
    )
    const preferredInputLabel =
      audioInputDevices.find((device) => device.deviceId === preferredInputId)?.label ||
      appSettingsForm.audioInputDeviceLabel
    const supportedMimeType = getSupportedAudioMimeType()
    const mediaRecorderOptions = supportedMimeType ? { mimeType: supportedMimeType } : undefined

    let stream = null

    try {
      setDirectorInput('')
      setDirectorStatus('Opening microphone...')
      const requestedConstraints = preferredInputId
        ? { audio: { deviceId: { exact: preferredInputId } } }
        : { audio: true }
      try {
        stream = await navigator.mediaDevices.getUserMedia(requestedConstraints)
      } catch (error) {
        if (!preferredInputId) {
          throw error
        }

        await refreshAudioDevices()
        setAudioDeviceStatus('Preferred microphone was unavailable. Falling back to the current Windows default input.')
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      }

      const recorder = new MediaRecorder(stream, mediaRecorderOptions)
      directorMediaStreamRef.current = stream
      directorMediaRecorderRef.current = recorder
      directorAudioChunksRef.current = []
      directorHoldActiveRef.current = true

      recorder.ondataavailable = (event) => {
        if (event.data?.size) {
          directorAudioChunksRef.current.push(event.data)
        }
      }

      recorder.onerror = () => {
        clearDirectorMediaCapture()
        directorHoldActiveRef.current = false
        setDirectorListening(false)
        setDirectorStatus('Microphone recording failed. Check the selected input device and try again.')
      }

      recorder.onstop = async () => {
        const wasHeld = directorHoldActiveRef.current
        const recordedChunks = [...directorAudioChunksRef.current]
        const blobType = recorder.mimeType || supportedMimeType || 'audio/webm'

        clearDirectorMediaCapture()
        setDirectorListening(false)

        if (wasHeld) {
          directorHoldActiveRef.current = false
          setDirectorStatus('Microphone capture stopped unexpectedly. Hold to speak and try again.')
          return
        }

        const audioBlob = new Blob(recordedChunks, { type: blobType })
        if (!audioBlob.size) {
          setDirectorStatus('No speech was captured from the microphone. Hold to speak and try again.')
          return
        }

        try {
          setDirectorBusy(true)
          const transcript = await transcribeDirectorAudio(audioBlob)
          await runDirectorTurnFromText(transcript)
        } catch (error) {
          console.error(error)
          setDirectorStatus(`Mic transcription failed: ${normalizeErrorMessage(error)}`)
          setDirectorBusy(false)
        }
      }

      recorder.start()
      setDirectorListening(true)
      setDirectorStatus(
        preferredInputLabel
          ? `Listening on ${preferredInputLabel}. Release to send.`
          : 'Listening on your Windows default microphone. Release to send.'
      )
    } catch (error) {
      console.error(error)
      stream?.getTracks?.().forEach((track) => track.stop())
      clearDirectorMediaCapture()
      directorHoldActiveRef.current = false
      setDirectorListening(false)
      setDirectorStatus(`Microphone start failed: ${normalizeErrorMessage(error)}`)
    }
  }

  async function openReviewLog(id) {
    if (!hasReviewLogs) {
      setReviewLogStatus('Review history is unavailable until the desktop bridge is active.')
      return
    }

    try {
      setReviewLogDetailBusy(true)
      setReviewLogStatus('Loading review details...')
      const result = await window.strategyHub.getReviewLog({ id })
      setSelectedReviewLog(result?.entry || null)
      setReviewLogStatus('Review details loaded.')
    } catch (error) {
      console.error(error)
      setReviewLogStatus(`Failed to load review details: ${normalizeErrorMessage(error)}`)
    } finally {
      setReviewLogDetailBusy(false)
    }
  }

  function closeReviewLogDetail() {
    setSelectedReviewLog(null)
    setReviewLogStatus('Select a review to reopen the full notes.')
  }

  async function cancelActiveStrategyTask() {
    if (!hasActiveTaskCancel) {
      return
    }

    try {
      const result = await window.strategyHub.cancelActiveTask()
      if (result?.cancelled) {
        setMediaStatus('Active task cancelled.')
        setTaskProgress({ active: false, label: '', percent: 0 })
      }
    } catch (error) {
      console.error(error)
      setMediaStatus(`Cancel failed: ${normalizeErrorMessage(error)}`)
    }
  }

  async function exportReviewClipsForSource({ source, clips, reviewLogId, title, onComplete }) {
    if (!hasReviewClipExport) {
      setMediaStatus('Review clip export is unavailable until the desktop bridge is active.')
      return
    }
    if (!source) {
      setMediaStatus('No source URL is attached to this review.')
      return
    }
    if (!Array.isArray(clips) || clips.length === 0) {
      setMediaStatus('No suggested clips are available to export.')
      return
    }

    try {
      setReviewClipExportBusy(true)
      setTaskProgress({ active: true, label: 'Starting review clip export...', percent: 8 })
      setMediaStatus('Starting review clip export...')
      const result = await window.strategyHub.exportReviewClips({
        source,
        clips,
        reviewLogId,
        title
      })
      const exportedClips = Array.isArray(result?.exportedClips) ? result.exportedClips : []
      setExportedReviewClips(exportedClips)
      await loadReviewLogs({ quiet: true })
      if (typeof onComplete === 'function') {
        onComplete(exportedClips)
      }
      setMediaStatus(
        exportedClips.length
          ? `Saved ${exportedClips.length} review clip(s) to Downloads.`
          : 'Clip export completed without saved clip files.'
      )
      setTaskProgress({ active: false, label: '', percent: 100 })
    } catch (error) {
      console.error(error)
      if (error?.message?.toLowerCase?.().includes('cancel')) {
        setMediaStatus('Review clip export cancelled.')
      } else {
        setMediaStatus(`Review clip export failed: ${normalizeErrorMessage(error)}`)
      }
      setTaskProgress({ active: false, label: '', percent: 0 })
    } finally {
      setReviewClipExportBusy(false)
    }
  }

  async function exportCurrentReviewClips() {
    await exportReviewClipsForSource({
      source: currentReviewSource,
      clips: suggestedClips,
      reviewLogId: currentReviewLogId,
      title: currentReviewTitle,
      onComplete: (exportedClips) => {
        setExportedReviewClips(exportedClips)
      }
    })
  }

  async function exportSelectedReviewLogClips() {
    if (!selectedReviewLog) {
      return
    }

    await exportReviewClipsForSource({
      source: selectedReviewLog.source,
      clips: selectedReviewLog.review?.suggestedClips || [],
      reviewLogId: selectedReviewLog.id,
      title: selectedReviewLog.analysisPacket?.title || selectedReviewLog.source,
      onComplete: async () => {
        const refreshed = await window.strategyHub.getReviewLog({ id: selectedReviewLog.id })
        setSelectedReviewLog(refreshed?.entry || null)
      }
    })
  }

  function handleDirectorHoldPointerDown(event) {
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    beginDirectorHoldToSpeak()
  }

  function stopDirectorHoldToSpeak(event) {
    event?.preventDefault?.()
    if (
      event?.currentTarget?.hasPointerCapture?.(event.pointerId) &&
      event.currentTarget.releasePointerCapture
    ) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (!directorHoldActiveRef.current && !directorListening) {
      return
    }

    directorHoldActiveRef.current = false
    const recorder = directorMediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop()
      return
    }

    clearDirectorMediaCapture()
    setDirectorListening(false)
    setDirectorStatus('No speech was captured from the microphone. Hold to speak and try again.')
  }

  async function copySocialBlock(block, index) {
    if (!block || !navigator?.clipboard?.writeText) {
      return
    }
    await navigator.clipboard.writeText(block)
    setCopiedSocialIndex(index)
    window.setTimeout(() => setCopiedSocialIndex(null), 1600)
  }

  function renderCurrentView() {
    if (isLoading) {
      return (
        <section className="loading-screen">
          <p className="eyebrow">pakkie</p>
          <h1>Loading your studio.</h1>
          <p className="screen-copy">Pulling secure settings, roster data, and local voice assets.</p>
        </section>
      )
    }

    switch (currentView) {
      case 'character-manager':
        return isCharacterWorkshopOpen ? (
          <CharacterWorkshopView
            characterForm={characterForm}
            setCharacterForm={setCharacterForm}
            voices={voices}
            ollamaModels={ollamaModels}
            saveCharacter={saveCharacter}
            removeCharacter={removeCharacter}
            closeWorkshop={() => setIsCharacterWorkshopOpen(false)}
            characterStatus={characterStatus}
          />
        ) : (
          <CharacterRosterView characters={characters} openCharacterWorkshop={openCharacterWorkshop} />
        )
      case 'strategy-hub':
        return (
          <StrategyHubView
            ytSourceInput={ytSourceInput}
            setYtSourceInput={setYtSourceInput}
            analyzeSourceInput={analyzeSourceInput}
            streamReviewBusy={streamReviewBusy}
            ytBusy={ytBusy}
            fetchYouTubeTranscript={fetchYouTubeTranscript}
            cancelYouTubeTranscriptFetch={cancelYouTubeTranscriptFetch}
            cancelActiveStrategyTask={cancelActiveStrategyTask}
            toolInstallBusy={toolInstallBusy}
            installTranscriptTools={installTranscriptTools}
            strategySection={strategySection}
            setStrategySection={setStrategySection}
            strategyInput={strategyInput}
            setStrategyInput={setStrategyInput}
            generateSocialKit={generateSocialKit}
            strategyBusy={strategyBusy}
            socialBlocks={socialBlocks}
            strategyResult={strategyResult}
            copySocialBlock={copySocialBlock}
            copiedSocialIndex={copiedSocialIndex}
            performanceInput={performanceInput}
            setPerformanceInput={setPerformanceInput}
            analyzePerformance={analyzePerformance}
            performanceBusy={performanceBusy}
            performanceResult={performanceResult}
            mediaFile={mediaFile}
            setMediaFile={setMediaFile}
            runMediaSmokeTest={runMediaSmokeTest}
            mediaBusy={mediaBusy}
            exportFiveSecondClip={exportFiveSecondClip}
            clipBusy={clipBusy}
            runAutoClip={runAutoClip}
            autoClipBusy={autoClipBusy}
            reviewClipExportBusy={reviewClipExportBusy}
            exportCurrentReviewClips={exportCurrentReviewClips}
            exportedReviewClips={exportedReviewClips}
            mediaStatus={mediaStatus}
            suggestedClips={suggestedClips}
            mediaCanvasRef={mediaCanvasRef}
            mediaLogs={mediaLogs}
            taskProgress={taskProgress}
            transcriptFallbackStatus={transcriptFallbackStatus}
            isStrategyTaskBusy={isStrategyTaskBusy}
          />
        )
      case 'coaching-logs':
        return selectedReviewLog ? (
          <CoachingLogDetailView
            entry={selectedReviewLog}
            closeReviewLogDetail={closeReviewLogDetail}
            exportSelectedReviewLogClips={exportSelectedReviewLogClips}
            reviewClipExportBusy={reviewClipExportBusy}
          />
        ) : (
          <CoachingLogsView
            reviewLogs={reviewLogs}
            reviewLogsBusy={reviewLogsBusy}
            reviewLogStatus={reviewLogStatus}
            openReviewLog={openReviewLog}
            refreshReviewLogs={() => loadReviewLogs({ quiet: false })}
            reviewLogDetailBusy={reviewLogDetailBusy}
          />
        )
      case 'account-settings':
        return (
          <SettingsView
            form={form}
            appSettingsForm={appSettingsForm}
            handleChange={handleChange}
            handleAppSettingChange={handleAppSettingChange}
            visibleSecrets={visibleSecrets}
            setVisibleSecrets={setVisibleSecrets}
            validateField={validateField}
            fieldChecks={fieldChecks}
            handleSave={handleSave}
            isLoading={isLoading}
            isSaving={isSaving}
            status={status}
            continueWithoutSetup={continueWithoutSetup}
            audioInputDevices={audioInputDevices}
            audioOutputDevices={audioOutputDevices}
            audioDeviceStatus={audioDeviceStatus}
            audioDevicesBusy={audioDevicesBusy}
            refreshAudioDevices={refreshAudioDevices}
          />
        )
      case 'live-session':
      default:
        return (
          <LiveSessionView
            setupNotice={setupNotice}
            openSettings={() => setView('account-settings')}
            directorLog={directorLog}
            directorLogRef={directorLogRef}
            characters={activeCharacters}
            availableCharacters={availableCharacters}
            directorCharacterId={directorCharacterId}
            setDirectorCharacterId={setDirectorCharacterId}
            directorPhase={directorPhase}
            directorBusy={directorBusy}
            directorContext={directorContext}
            setDirectorContext={setDirectorContext}
            directorListening={directorListening}
            startDirectorHoldToSpeak={handleDirectorHoldPointerDown}
            stopDirectorHoldToSpeak={stopDirectorHoldToSpeak}
            directorInput={directorInput}
            setDirectorInput={setDirectorInput}
            runDirectorTurnFromText={runDirectorTurnFromText}
            directorStatus={directorStatus}
            openCharacterWorkshop={openCharacterWorkshop}
            addCharacterToActiveCast={addCharacterToActiveCast}
            removeCharacterFromActiveCast={removeCharacterFromActiveCast}
          />
        )
    }
  }

  return (
    <div className="v0-app-shell">
      <TopNav
        currentView={currentView}
        setView={setView}
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
        isPanicActive={isPanicActive}
        setIsPanicActive={setIsPanicActive}
      />
      <MenuDrawer currentView={currentView} setView={setView} isMenuOpen={isMenuOpen} />
      <main className="view-shell">{renderCurrentView()}</main>
    </div>
  )
}

export default AppView

