import {
  CHARACTER_LLM_OPTIONS,
  CHARACTER_VOICE_ENGINES,
  CONNECTION_KEYS,
  FIELD_CONFIG,
  GEMINI_TTS_SERVICE_MODEL,
  GEMINI_TTS_VOICE_OPTIONS,
  GOOGLE_LLM_MODEL,
  NAV_ITEMS,
  SETTINGS_KEYS
} from './constants.js'
import { useRef } from 'react'
import {
  blankCharacter,
  directorColorFromName,
  formatCoachReview,
  formatLocalAssetName,
  formatReviewDate,
  formatSocialReview,
  getCharacterVoiceSummary,
  isSecretField,
  labelAudioDevice,
  toPlayableFileUrl
} from './helpers.js'
import { EyeIcon, TrashIcon } from './icons.jsx'
export function TopNav({ setView, isMenuOpen, setIsMenuOpen, isPanicActive, setIsPanicActive }) {
  return (
    <header className="top-nav">
      <button
        type="button"
        className="nav-icon-button"
        aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
        onClick={() => setIsMenuOpen((prev) => !prev)}
      >
        {isMenuOpen ? (
          <span className="close-icon">X</span>
        ) : (
          <span className="hamburger-icon" aria-hidden="true"><i /><i /><i /></span>
        )}
      </button>

      <button type="button" className="brand-lockup" onClick={() => setView('live-session')}>
        <span className="brand-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="brand-name">pakkie</span>
      </button>

      <button
        type="button"
        className={`panic-button ${isPanicActive ? 'is-active' : ''}`}
        onClick={() => setIsPanicActive((prev) => !prev)}
      >
        <span className="panic-icon" aria-hidden="true">stop</span>
        <span>{isPanicActive ? 'stopping...' : 'panic stop'}</span>
      </button>
    </header>
  )
}

export function MenuDrawer({ currentView, setView, isMenuOpen }) {
  return (
    <div className={`menu-overlay ${isMenuOpen ? 'is-open' : ''}`}>
      <div className="menu-backdrop" onClick={() => setView(currentView)} />
      <aside className="menu-drawer">
        <div className="menu-drawer-header">
          <button type="button" className="nav-icon-button" onClick={() => setView(currentView)}>
            <span className="close-icon">X</span>
          </button>
        </div>
        <nav className="menu-nav">
          {NAV_ITEMS.map((item) => (
            <div key={item.id} className={`menu-nav-row ${item.divider ? 'has-divider' : ''}`}>
              <button
                type="button"
                className={`menu-link ${currentView === item.id ? 'is-active' : ''}`}
                onClick={() => setView(item.id)}
              >
                <span className="menu-link-dot" aria-hidden="true" />
                <span className="menu-link-copy">
                  <span className="menu-link-title">{item.label}</span>
                </span>
              </button>
            </div>
          ))}
        </nav>
      </aside>
    </div>
  )
}

export function SetupBanner({ openSettings }) {
  return (
    <div className="setup-banner">
      <div>
        <p className="eyebrow">setup</p>
        <p className="setup-banner-copy">
          Add your Google AI Studio, OpenRouter, and OBS credentials to unlock live responses, strategy generation, and stream control.
        </p>
      </div>
      <button type="button" className="secondary-button" onClick={openSettings}>
        Open settings
      </button>
    </div>
  )
}

export function LiveSessionView({
  setupNotice,
  openSettings,
  directorLog,
  directorLogRef,
  characters,
  availableCharacters,
  directorCharacterId,
  setDirectorCharacterId,
  directorPhase,
  directorBusy,
  directorContext,
  setDirectorContext,
  directorListening,
  startDirectorHoldToSpeak,
  stopDirectorHoldToSpeak,
  directorInput,
  setDirectorInput,
  runDirectorTurnFromText,
  directorStatus,
  openCharacterWorkshop,
  addCharacterToActiveCast,
  removeCharacterFromActiveCast
}) {
  return (
    <section className="screen live-screen">
      {setupNotice && <SetupBanner openSettings={openSettings} />}
      <header className="screen-header live-screen-header">
        <h1>start your session.</h1>
        <p className="screen-copy">your ai cast is ready to engage with your audience</p>
      </header>

      <div className="live-layout">
        <div className="live-main-column">
          <section className="chat-stage" ref={directorLogRef}>
            {directorLog.length ? (
              directorLog.map((entry) => {
                const speakerCharacter = characters.find((member) => member.name === entry.speaker)
                const speakerAvatar = speakerCharacter?.avatarPath ? toPlayableFileUrl(speakerCharacter.avatarPath) : ''

                return (
                  <article key={entry.id} className={`message-bubble ${entry.role === 'user' ? 'is-user' : 'is-ai'}`}>
                    {entry.role === 'ai' && (
                      <span
                        className="message-avatar"
                        style={!speakerAvatar ? { backgroundColor: directorColorFromName(entry.speaker) } : undefined}
                      >
                        {speakerAvatar ? (
                          <img src={speakerAvatar} alt={entry.speaker} className="avatar-image" />
                        ) : (
                          entry.speaker.slice(0, 1).toUpperCase()
                        )}
                      </span>
                    )}
                    <div className="message-body">
                      {entry.role === 'ai' && <p className="message-speaker">{entry.speaker}</p>}
                      <p>{entry.text}</p>
                    </div>
                  </article>
                )
              })
            ) : (
              <div className="empty-surface large-empty">
                <p className="eyebrow">live session</p>
                <h3>Your co-host feed is waiting.</h3>
                <p>Pick an active cast member, set context, then hold to speak or send a typed turn.</p>
              </div>
            )}
          </section>

          <div className="live-dock">
            <label className="dock-input-row dock-context-row">
              <input
                type="text"
                value={directorContext}
                onChange={(event) => setDirectorContext(event.target.value)}
                placeholder="stream context / goal (e.g., we're playing elden ring and dying a lot)"
              />
            </label>

            <button
              type="button"
              className={`dock-primary-button ${directorListening ? 'is-live' : ''}`}
              onPointerDown={startDirectorHoldToSpeak}
              onPointerUp={stopDirectorHoldToSpeak}
              onPointerCancel={stopDirectorHoldToSpeak}
              disabled={directorBusy || !characters.length}
            >
              <span className="dock-mic-icon">mic</span>
              <span>{directorListening ? 'listening...' : 'hold to speak'}</span>
            </button>

            <div className="dock-row">
              <input
                type="text"
                value={directorInput}
                onChange={(event) => setDirectorInput(event.target.value)}
                placeholder="or type a message..."
                disabled={directorBusy || !characters.length}
              />
              <button
                type="button"
                className="dock-send-button"
                disabled={directorBusy || !characters.length}
                onClick={() => runDirectorTurnFromText(directorInput)}
              >
                send
              </button>
            </div>
            <p className="dock-status">{directorStatus}</p>
          </div>
        </div>

        <aside className="cast-rail">
          <div className="cast-rail-header">
            <p className="eyebrow">active cast</p>
          </div>
          {characters.length ? (
            characters.map((member) => {
              const isSelected = directorCharacterId === member.id
              const isThinking = isSelected && directorPhase === 'thinking'
              const isSpeaking = isSelected && directorPhase === 'speaking'
              return (
                <article
                  key={member.id}
                  className={`cast-pill ${isSelected ? 'is-selected' : ''} ${isThinking ? 'is-thinking' : ''} ${isSpeaking ? 'is-speaking' : ''}`}
                >
                  <button
                    type="button"
                    className="cast-pill-main"
                    onClick={() => setDirectorCharacterId(member.id)}
                    disabled={directorBusy}
                  >
                    <span className="cast-pill-avatar">
                      {member.avatarPath ? (
                        <img src={toPlayableFileUrl(member.avatarPath)} alt={member.name} className="avatar-image" />
                      ) : (
                        member.name.slice(0, 1).toUpperCase()
                      )}
                    </span>
                    <span className="cast-pill-copy">
                      <span className="cast-pill-name">{member.name}</span>
                      <span className="cast-pill-meta">{getCharacterVoiceSummary(member)}</span>
                    </span>
                    {isSelected && <span className="cast-signal" aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="cast-pill-delete"
                    aria-label={`Remove ${member.name} from active cast`}
                    title={`Remove ${member.name} from active cast`}
                    onClick={() => removeCharacterFromActiveCast(member.id)}
                    disabled={directorBusy}
                  >
                    <TrashIcon />
                  </button>
                </article>
              )
            })
          ) : (
            <div className="empty-surface compact-empty">
              <h3>Add your first cast member.</h3>
              <p>The live session needs at least one saved character.</p>
              <button type="button" className="secondary-button" onClick={() => openCharacterWorkshop()}>
                Open character manager
              </button>
            </div>
          )}

          {availableCharacters.length > 0 && (
            <div className="cast-library">
              <div className="cast-rail-header">
                <p className="eyebrow">available roster</p>
              </div>
              <div className="cast-library-list">
                {availableCharacters.map((member) => (
                  <div key={member.id} className="cast-library-item">
                    <div className="cast-library-copy">
                      <span className="cast-library-name">{member.name}</span>
                      <span className="cast-library-meta">{getCharacterVoiceSummary(member)}</span>
                    </div>
                    <button
                      type="button"
                      className="mini-action cast-library-add"
                      onClick={() => addCharacterToActiveCast(member.id)}
                      disabled={directorBusy}
                    >
                      add
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}

export function CharacterRosterView({ characters, openCharacterWorkshop }) {
  return (
    <section className="screen roster-screen">
      <header className="screen-header">
        <h1>your roster.</h1>
        <p className="screen-copy">manage your ai cast members and their personalities</p>
      </header>

      <div className="roster-grid">
        {characters.map((character) => (
          <article key={character.id} className="roster-card">
            <div className="roster-avatar">
              {character.avatarPath ? (
                <img src={toPlayableFileUrl(character.avatarPath)} alt={character.name} className="avatar-image" />
              ) : (
                character.name.slice(0, 1).toUpperCase()
              )}
            </div>
            <h3>{character.name}</h3>
            <p>{character.systemPrompt || 'No personality prompt saved yet.'}</p>
            <button type="button" className="secondary-button" onClick={() => openCharacterWorkshop(character)}>
              edit
            </button>
          </article>
        ))}

        <button type="button" className="roster-card add-card" onClick={() => openCharacterWorkshop()}>
          <span className="add-card-plus">+</span>
          <span>add character</span>
        </button>
      </div>
    </section>
  )
}

export function CharacterWorkshopView({
  characterForm,
  setCharacterForm,
  voices,
  ollamaModels,
  saveCharacter,
  removeCharacter,
  closeWorkshop,
  characterStatus
}) {
  const isEditing = Boolean(characterForm.id)
  const avatarInputRef = useRef(null)
  const stillInputRef = useRef(null)
  const talking1InputRef = useRef(null)
  const talking2InputRef = useRef(null)
  const avatarPreview = toPlayableFileUrl(characterForm.avatarPath)
  const stillPreview = toPlayableFileUrl(characterForm.obsStillPath)
  const talking1Preview = toPlayableFileUrl(characterForm.obsTalkingPath1)
  const talking2Preview = toPlayableFileUrl(characterForm.obsTalkingPath2)
  const isOpenRouterCustom = characterForm.llmProvider === 'openrouter-custom'
  const isOllama = characterForm.llmProvider === 'ollama'
  const isGeminiVoice = characterForm.voiceEngine === 'gemini-tts'
  const voiceModelOptions = isGeminiVoice
    ? GEMINI_TTS_VOICE_OPTIONS
    : voices.map((voice) => ({ value: voice, label: voice }))

  async function applyFilePath(fieldKey, event) {
    const nextFile = event.target.files?.[0]
    const nextPath = window?.fileSystem?.getPathForFile ? window.fileSystem.getPathForFile(nextFile) : ''
    if (!nextPath) {
      setCharacterForm((prev) => ({ ...prev }))
      event.target.value = ''
      return
    }
    setCharacterForm((prev) => ({ ...prev, [fieldKey]: nextPath }))
    event.target.value = ''
  }

  function updateLlmProvider(nextProvider) {
    setCharacterForm((prev) => {
      if (nextProvider === 'openrouter-free') {
        return {
          ...prev,
          llmProvider: nextProvider,
          openRouterMode: 'free',
          openRouterModelName: '',
          ollamaModel: '',
          llmModel: 'openrouter/free',
          model: 'openrouter/free'
        }
      }
      if (nextProvider === 'openrouter-custom') {
        return {
          ...prev,
          llmProvider: nextProvider,
          openRouterMode: 'custom',
          openRouterModelName: prev.openRouterModelName,
          ollamaModel: '',
          llmModel: prev.openRouterModelName,
          model: prev.openRouterModelName
        }
      }
      if (nextProvider === 'ollama') {
        const nextModel = prev.ollamaModel || ollamaModels[0] || ''
        return {
          ...prev,
          llmProvider: nextProvider,
          openRouterMode: 'free',
          openRouterModelName: '',
          ollamaModel: nextModel,
          llmModel: nextModel,
          model: nextModel
        }
      }
      return {
        ...prev,
        llmProvider: nextProvider,
        openRouterMode: 'free',
        openRouterModelName: '',
        ollamaModel: '',
        llmModel: GOOGLE_LLM_MODEL,
        model: GOOGLE_LLM_MODEL
      }
    })
  }

  function updateVoiceEngine(nextEngine) {
    setCharacterForm((prev) => {
      const nextModel = nextEngine === 'gemini-tts' ? GEMINI_TTS_VOICE_OPTIONS[0].value : voices[0] || ''
      return {
        ...prev,
        voiceEngine: nextEngine,
        voiceModel: nextModel,
        voiceServiceModel: nextEngine === 'gemini-tts' ? GEMINI_TTS_SERVICE_MODEL : '',
        voiceId: nextEngine === 'kokoro' ? nextModel : prev.voiceId || 'af_heart'
      }
    })
  }

  function updateVoiceModel(nextModel) {
    setCharacterForm((prev) => ({
      ...prev,
      voiceModel: nextModel,
      voiceId: prev.voiceEngine === 'kokoro' ? nextModel : prev.voiceId || 'af_heart'
    }))
  }

  return (
    <section className="screen workshop-screen">
      <button type="button" className="back-button" onClick={closeWorkshop}>
        back to roster
      </button>

      <header className="screen-header workshop-header">
        <h1>the workshop.</h1>
        <p className="screen-copy">craft your character's personality, model lane, voice routing, and obs assets</p>
      </header>

      <form className="workshop-form" onSubmit={saveCharacter}>
        <div className="workshop-avatar-wrap">
          <button type="button" className="avatar-upload-button" onClick={() => avatarInputRef.current?.click()}>
            <div className="workshop-avatar">
              {avatarPreview ? (
                <img src={avatarPreview} alt={characterForm.name || 'Character avatar'} className="avatar-image" />
              ) : (
                (characterForm.name || 'C').slice(0, 1).toUpperCase()
              )}
            </div>
            <span>click to upload profile image</span>
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/*"
            className="hidden-file-input"
            onChange={(event) => applyFilePath('avatarPath', event)}
          />
        </div>

        <label className="workshop-field workshop-field-inline">
          <span>character name</span>
          <input
            type="text"
            value={characterForm.name}
            onChange={(event) => setCharacterForm((prev) => ({ ...prev, name: event.target.value }))}
            placeholder="Coach"
          />
        </label>

        <label className="workshop-field">
          <span>personality prompt</span>
          <textarea
            value={characterForm.systemPrompt}
            onChange={(event) => setCharacterForm((prev) => ({ ...prev, systemPrompt: event.target.value }))}
            rows={6}
            placeholder="You are an encouraging gaming coach who helps streamers stay positive and focused..."
          />
        </label>

        <div className="workshop-split compact-split">
          <label className="workshop-field">
            <span>llm lane</span>
            <select value={characterForm.llmProvider} onChange={(event) => updateLlmProvider(event.target.value)}>
              {CHARACTER_LLM_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            {isOpenRouterCustom && (
              <input
                type="text"
                value={characterForm.openRouterModelName}
                onChange={(event) =>
                  setCharacterForm((prev) => ({
                    ...prev,
                    openRouterMode: 'custom',
                    openRouterModelName: event.target.value,
                    llmModel: event.target.value,
                    model: event.target.value
                  }))
                }
                placeholder="openrouter model name (example: anthropic/claude-sonnet-4)"
              />
            )}
            {isOllama && (
              <select
                value={characterForm.ollamaModel}
                onChange={(event) =>
                  setCharacterForm((prev) => ({
                    ...prev,
                    ollamaModel: event.target.value,
                    llmModel: event.target.value,
                    model: event.target.value
                  }))
                }
              >
                <option value="">{ollamaModels.length ? 'Select installed Ollama model' : 'No Ollama models found'}</option>
                {ollamaModels.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            )}
            <p className="inline-note">
              OpenRouter free always saves as <code>openrouter/free</code>. Custom OpenRouter and Ollama selections stay editable here.
            </p>
          </label>

          <label className="workshop-field">
            <span>voice engine</span>
            <select value={characterForm.voiceEngine} onChange={(event) => updateVoiceEngine(event.target.value)}>
              {CHARACTER_VOICE_ENGINES.map((engine) => (
                <option key={engine.value} value={engine.value}>
                  {engine.label}
                </option>
              ))}
            </select>
            <select value={characterForm.voiceModel} onChange={(event) => updateVoiceModel(event.target.value)}>
              <option value="">{isGeminiVoice ? 'Select Gemini TTS model' : 'Select Kokoro voice'}</option>
              {voiceModelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <p className="inline-note">
              {isGeminiVoice
                ? 'Gemini TTS uses the official Gemini 3.1 Flash Preview TTS voice library.'
                : 'Kokoro options come from the bundled local voice catalog.'}
            </p>
          </label>
        </div>

        <section className="obs-assets-panel">
          <div className="obs-assets-header">
            <p className="eyebrow">obs visual triggers</p>
            <h3>assign still and talking states</h3>
          </div>

          <div className="obs-assets-grid">
            <button type="button" className="asset-tile" onClick={() => stillInputRef.current?.click()}>
              <span className="asset-label">still</span>
              {stillPreview && <img src={stillPreview} alt="Still preview" className="asset-preview-image" />}
              <strong>{formatLocalAssetName(characterForm.obsStillPath, 'choose still image')}</strong>
            </button>
            <input
              ref={stillInputRef}
              type="file"
              accept="image/*"
              className="hidden-file-input"
              onChange={(event) => applyFilePath('obsStillPath', event)}
            />

            <button type="button" className="asset-tile" onClick={() => talking1InputRef.current?.click()}>
              <span className="asset-label">talking 1</span>
              {talking1Preview && <img src={talking1Preview} alt="Talking 1 preview" className="asset-preview-image" />}
              <strong>{formatLocalAssetName(characterForm.obsTalkingPath1, 'choose talking image 1')}</strong>
            </button>
            <input
              ref={talking1InputRef}
              type="file"
              accept="image/*"
              className="hidden-file-input"
              onChange={(event) => applyFilePath('obsTalkingPath1', event)}
            />

            <button type="button" className="asset-tile" onClick={() => talking2InputRef.current?.click()}>
              <span className="asset-label">talking 2</span>
              {talking2Preview && <img src={talking2Preview} alt="Talking 2 preview" className="asset-preview-image" />}
              <strong>{formatLocalAssetName(characterForm.obsTalkingPath2, 'choose talking image 2')}</strong>
            </button>
            <input
              ref={talking2InputRef}
              type="file"
              accept="image/*"
              className="hidden-file-input"
              onChange={(event) => applyFilePath('obsTalkingPath2', event)}
            />
          </div>
        </section>

        <div className="workshop-support-card">
          <p className="eyebrow">runtime</p>
          <h3>what's wired today</h3>
          <ul>
            <li>Character lane selection now supports Google AI Studio, OpenRouter free, OpenRouter custom, and Ollama.</li>
            <li>Voice setup is split into engine and model so Kokoro and Gemini TTS can be managed separately.</li>
            <li>Avatar and OBS image picks now update immediately through Electron-safe file paths.</li>
          </ul>
        </div>

        <div className="workshop-actions">
          <button type="submit" className="primary-button">
            {isEditing ? 'save changes' : 'save character'}
          </button>
          <button
            type="button"
            className="secondary-button"
            onClick={() =>
              setCharacterForm({
                ...blankCharacter(),
                voiceModel: voices[0] || '',
                voiceServiceModel: '',
                voiceId: voices[0] || ''
              })
            }
          >
            clear
          </button>
          {isEditing && (
            <button type="button" className="ghost-button danger-button" onClick={() => removeCharacter(characterForm.id)}>
              delete
            </button>
          )}
        </div>
        <p className={`status ${characterStatus.tone}`}>{characterStatus.message}</p>
      </form>
    </section>
  )
}

export function StrategyHubView({
  ytSourceInput,
  setYtSourceInput,
  analyzeSourceInput,
  streamReviewBusy,
  ytBusy,
  fetchYouTubeTranscript,
  cancelYouTubeTranscriptFetch,
  cancelActiveStrategyTask,
  toolInstallBusy,
  installTranscriptTools,
  strategySection,
  setStrategySection,
  strategyInput,
  setStrategyInput,
  generateSocialKit,
  strategyBusy,
  socialBlocks,
  strategyResult,
  copySocialBlock,
  copiedSocialIndex,
  performanceInput,
  setPerformanceInput,
  analyzePerformance,
  performanceBusy,
  performanceResult,
  setMediaFile,
  runMediaSmokeTest,
  mediaBusy,
  exportFiveSecondClip,
  clipBusy,
  runAutoClip,
  autoClipBusy,
  reviewClipExportBusy,
  exportCurrentReviewClips,
  exportedReviewClips,
  mediaStatus,
  suggestedClips,
  mediaCanvasRef,
  mediaLogs,
  taskProgress,
  transcriptFallbackStatus,
  isStrategyTaskBusy
}) {
  return (
    <section className="screen strategy-screen">
      <header className="screen-header">
        <h1>strategy hub.</h1>
        <p className="screen-copy">analyze your content and create clips, feedback, and social posts</p>
      </header>

      <div className="strategy-intake">
        <input
          type="text"
          value={ytSourceInput}
          onChange={(event) => setYtSourceInput(event.target.value)}
          placeholder="paste a youtube link, twitch link, or stream notes to begin..."
        />
        <button type="button" className="primary-button intake-button" disabled={streamReviewBusy} onClick={analyzeSourceInput}>
          {streamReviewBusy ? 'reviewing...' : 'analyze stream'}
        </button>
      </div>

      <div className="strategy-toolbar">
        <button type="button" className="secondary-button" disabled={ytBusy || isStrategyTaskBusy} onClick={fetchYouTubeTranscript}>
          {ytBusy ? 'fetching...' : 'fetch transcript'}
        </button>
        <button
          type="button"
          className="secondary-button"
          disabled={!ytBusy && !streamReviewBusy && !reviewClipExportBusy}
          onClick={streamReviewBusy || reviewClipExportBusy ? cancelActiveStrategyTask : cancelYouTubeTranscriptFetch}
        >
          cancel
        </button>
        <button type="button" className="secondary-button" disabled={toolInstallBusy || isStrategyTaskBusy} onClick={installTranscriptTools}>
          {toolInstallBusy ? 'installing...' : 'install fallback tools'}
        </button>
      </div>

      {taskProgress.active && (
        <div className="progress-card">
          <div className="progress-meta">
            <span>{taskProgress.label || 'Working...'}</span>
            <span>{taskProgress.percent}%</span>
          </div>
          <div className="progress-bar">
            <span style={{ width: `${Math.max(0, Math.min(100, taskProgress.percent))}%` }} />
          </div>
        </div>
      )}

      {transcriptFallbackStatus && !transcriptFallbackStatus.ready && (
        <p className="inline-note">Local transcript fallback is not ready yet. Install tools to support heavier YouTube recovery flows.</p>
      )}

      <div className="mobile-tabs">
        {[
          { id: 'clips', label: 'clips' },
          { id: 'coach', label: 'performance' },
          { id: 'social', label: 'social kit' }
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            className={`mobile-tab ${strategySection === item.id ? 'is-active' : ''}`}
            onClick={() => setStrategySection(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="strategy-grid">
        <article className={`pillar-card ${strategySection !== 'clips' ? 'mobile-hidden' : ''}`}>
          <div className="pillar-heading">
            <h3>clip generator</h3>
            <p>preview local media, export short cuts, or auto-cut from transcript context</p>
          </div>

          <label className="stacked-field">
            <span>local video (.mp4)</span>
            <input type="file" accept="video/mp4" onChange={(event) => setMediaFile(event.target.files?.[0] || null)} />
          </label>

          <div className="stacked-actions">
            <button type="button" className="primary-button" disabled={mediaBusy || isStrategyTaskBusy} onClick={runMediaSmokeTest}>
              {mediaBusy ? 'rendering preview...' : 'preview first frame'}
            </button>
            <button type="button" className="secondary-button" disabled={clipBusy || isStrategyTaskBusy} onClick={exportFiveSecondClip}>
              {clipBusy ? 'exporting...' : 'export 5-second clip'}
            </button>
            <button type="button" className="secondary-button" disabled={autoClipBusy || isStrategyTaskBusy} onClick={runAutoClip}>
              {autoClipBusy ? 'auto-clipping...' : 'auto-clip from transcript'}
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={reviewClipExportBusy || !suggestedClips.length || isStrategyTaskBusy}
              onClick={exportCurrentReviewClips}
            >
              {reviewClipExportBusy ? 'exporting review clips...' : 'export review clips'}
            </button>
          </div>

          <p className="inline-note">{mediaStatus}</p>

          {suggestedClips.length > 0 && (
            <div className="clip-list-surface">
              {suggestedClips.map((clip, index) => (
                <article key={`${clip.startMs}-${clip.endMs}-${index}`} className="clip-item">
                  <div>
                    <h4>{clip.title}</h4>
                    <p>{clip.reason}</p>
                  </div>
                  <span>{clip.startMs}ms - {clip.endMs}ms</span>
                </article>
              ))}
            </div>
          )}

          {exportedReviewClips.length > 0 && (
            <div className="clip-list-surface">
              {exportedReviewClips.map((clip, index) => (
                <article key={`${clip.path}-${index}`} className="clip-item">
                  <div>
                    <h4>{clip.title}</h4>
                    <p>{clip.path}</p>
                  </div>
                  <span>saved</span>
                </article>
              ))}
            </div>
          )}

          <canvas ref={mediaCanvasRef} className="media-preview-canvas" />
          <pre className="output-panel">{mediaLogs.length ? mediaLogs.join('\n') : 'Video pipeline logs will appear here.'}</pre>
        </article>

        <article className={`pillar-card ${strategySection !== 'coach' ? 'mobile-hidden' : ''}`}>
          <div className="pillar-heading">
            <h3>performance coach</h3>
            <p>review pacing, creator energy, and audience response</p>
          </div>

          <label className="stacked-field">
            <span>performance notes</span>
            <textarea
              value={performanceInput}
              onChange={(event) => setPerformanceInput(event.target.value)}
              placeholder="paste your stream notes, transcript, or VOD observations..."
            />
          </label>

          <button type="button" className="primary-button" disabled={performanceBusy || isStrategyTaskBusy} onClick={analyzePerformance}>
            {performanceBusy ? 'analyzing...' : 'analyze performance'}
          </button>

          <pre className="output-panel">{performanceResult || 'Performance feedback will appear here.'}</pre>
        </article>

        <article className={`pillar-card ${strategySection !== 'social' ? 'mobile-hidden' : ''}`}>
          <div className="pillar-heading">
            <h3>social kit</h3>
            <p>generate creator-ready positioning, hooks, and post copy</p>
          </div>

          <label className="stacked-field">
            <span>source text</span>
            <textarea
              value={strategyInput}
              onChange={(event) => setStrategyInput(event.target.value)}
              placeholder="paste transcript highlights, story beats, and creator notes..."
            />
          </label>

          <button type="button" className="primary-button" disabled={strategyBusy || isStrategyTaskBusy} onClick={generateSocialKit}>
            {strategyBusy ? 'generating...' : 'generate social kit'}
          </button>

          {socialBlocks.length ? (
            <div className="social-stack">
              {socialBlocks.map((block, index) => (
                <article key={`${index}-${block.slice(0, 20)}`} className="social-card">
                  <p>{block}</p>
                  <button type="button" className="copy-button" onClick={() => copySocialBlock(block, index)}>
                    {copiedSocialIndex === index ? 'copied' : 'copy'}
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <pre className="output-panel">{strategyResult || 'Social output will appear here.'}</pre>
          )}
        </article>
      </div>
    </section>
  )
}

export function CoachingLogsView({
  reviewLogs,
  reviewLogsBusy,
  reviewLogStatus,
  openReviewLog,
  refreshReviewLogs,
  reviewLogDetailBusy
}) {
  return (
    <section className="screen strategy-screen">
      <header className="screen-header">
        <h1>coaching logs.</h1>
        <p className="screen-copy">reopen past reviews, clip suggestions, and social kits from your stream analysis history</p>
      </header>

      <div className="strategy-toolbar">
        <button type="button" className="secondary-button" disabled={reviewLogsBusy} onClick={refreshReviewLogs}>
          {reviewLogsBusy ? 'loading...' : 'refresh logs'}
        </button>
      </div>

      <p className="inline-note review-log-status">{reviewLogStatus}</p>

      {reviewLogs.length ? (
        <div className="review-log-list">
          {reviewLogs.map((entry) => (
            <article key={entry.id} className="review-log-item">
              <div className="review-log-head">
                <div className="review-log-copy">
                  <h3>{entry.displayName || entry.title || 'Untitled review'}</h3>
                  <p>{entry.platform || 'source'} {entry.creator ? `• ${entry.creator}` : ''}</p>
                </div>
                <span className="review-log-date">{formatReviewDate(entry.reviewedAt)}</span>
              </div>
              <div className="review-log-actions">
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => openReviewLog(entry.id)}
                  disabled={reviewLogDetailBusy}
                >
                  {reviewLogDetailBusy ? 'opening...' : 'view'}
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-surface large-empty">
          <p className="eyebrow">history</p>
          <h3>No coaching logs yet.</h3>
          <p>Run a stream review from Strategy Hub and it will be saved here automatically.</p>
        </div>
      )}
    </section>
  )
}

export function CoachingLogDetailView({ entry, closeReviewLogDetail, exportSelectedReviewLogClips, reviewClipExportBusy }) {
  const review = entry?.review || null
  const packet = entry?.analysisPacket || null

  return (
    <section className="screen strategy-screen">
      <button type="button" className="back-button" onClick={closeReviewLogDetail}>
        back to coaching logs
      </button>

      <header className="screen-header">
        <h1>{entry?.analysisPacket?.title || entry?.source || 'review details'}</h1>
        <p className="screen-copy">
          Reviewed {formatReviewDate(entry?.reviewedAt)}.
          {entry?.platform ? ` Platform: ${entry.platform}.` : ''}
          {entry?.analysisPacket?.creator ? ` Creator: ${entry.analysisPacket.creator}.` : ''}
        </p>
      </header>

      <div className="strategy-toolbar">
        <button
          type="button"
          className="secondary-button"
          onClick={exportSelectedReviewLogClips}
          disabled={reviewClipExportBusy || !Array.isArray(review?.suggestedClips) || !review.suggestedClips.length}
        >
          {reviewClipExportBusy ? 'exporting...' : 'export these clips'}
        </button>
      </div>

      <div className="review-detail-grid">
        <article className="pillar-card">
          <div className="pillar-heading">
            <h3>review summary</h3>
            <p>the saved coaching and strategy notes for this stream</p>
          </div>
          <pre className="output-panel">{formatCoachReview(review) || 'No coaching notes saved.'}</pre>
        </article>

        <article className="pillar-card">
          <div className="pillar-heading">
            <h3>social kit</h3>
            <p>saved posts, hooks, and packaging ideas</p>
          </div>
          <pre className="output-panel">{formatSocialReview(review) || 'No social kit saved.'}</pre>
        </article>
      </div>

      <div className="review-detail-grid detail-secondary-grid">
        <article className="pillar-card">
          <div className="pillar-heading">
            <h3>suggested clips</h3>
            <p>timestamps captured for this review</p>
          </div>
          {Array.isArray(review?.suggestedClips) && review.suggestedClips.length ? (
            <div className="clip-list-surface">
              {review.suggestedClips.map((clip, index) => (
                <article key={`${clip.startMs}-${clip.endMs}-${index}`} className="clip-item">
                  <div>
                    <h4>{clip.title}</h4>
                    <p>{clip.reason}</p>
                  </div>
                  <span>{clip.startMs}ms - {clip.endMs}ms</span>
                </article>
              ))}
            </div>
          ) : (
            <pre className="output-panel">No clip suggestions saved.</pre>
          )}

          {Array.isArray(entry?.exportedClips) && entry.exportedClips.length > 0 && (
            <div className="clip-list-surface clip-export-results">
              {entry.exportedClips.map((clip, index) => (
                <article key={`${clip.path}-${index}`} className="clip-item">
                  <div>
                    <h4>{clip.title}</h4>
                    <p>{clip.path}</p>
                  </div>
                  <span>saved</span>
                </article>
              ))}
            </div>
          )}
        </article>

        <article className="pillar-card">
          <div className="pillar-heading">
            <h3>source info</h3>
            <p>saved metadata and transcript summary</p>
          </div>
          <div className="review-detail-meta">
            <p><strong>Source:</strong> {entry?.source || 'n/a'}</p>
            <p><strong>Platform:</strong> {entry?.platform || 'n/a'}</p>
            <p><strong>Transcript Provider:</strong> {packet?.transcriptProvider || 'n/a'}</p>
            <p><strong>Duration:</strong> {packet?.durationSeconds ? `${packet.durationSeconds}s` : 'n/a'}</p>
          </div>
          <pre className="output-panel">{packet?.transcriptPreview || 'No transcript preview saved.'}</pre>
        </article>
      </div>
    </section>
  )
}

export function SettingsView({
  form,
  appSettingsForm,
  handleChange,
  handleAppSettingChange,
  visibleSecrets,
  setVisibleSecrets,
  validateField,
  fieldChecks,
  handleSave,
  isLoading,
  isSaving,
  status,
  continueWithoutSetup,
  audioInputDevices,
  audioOutputDevices,
  audioDeviceStatus,
  audioDevicesBusy,
  refreshAudioDevices
}) {
  return (
    <section className="screen settings-screen">
      <header className="screen-header settings-header">
        <h1>app settings.</h1>
        <p className="screen-copy">configure your devices, api keys, and stream connection from one place</p>
      </header>

      <div className="settings-layout">
        <form className="settings-panel" onSubmit={handleSave}>
          <section className="settings-group">
            <div className="settings-group-header">
              <p className="eyebrow">app settings</p>
              <h3>route mic input and speaker output</h3>
            </div>

            <label className="settings-field">
              <span>mic input</span>
              <select
                value={appSettingsForm.audioInputDeviceId}
                onChange={(event) => handleAppSettingChange('audioInputDeviceId', event.target.value)}
                disabled={isSaving || audioDevicesBusy}
              >
                <option value="">Default Windows microphone</option>
                {audioInputDevices.map((device, index) => (
                  <option key={device.deviceId || `input-${index}`} value={device.deviceId}>
                    {labelAudioDevice(device, index, 'Microphone')}
                  </option>
                ))}
              </select>
            </label>

            <label className="settings-field">
              <span>audio output</span>
              <select
                value={appSettingsForm.audioOutputDeviceId}
                onChange={(event) => handleAppSettingChange('audioOutputDeviceId', event.target.value)}
                disabled={isSaving || audioDevicesBusy}
              >
                <option value="">Default Windows output</option>
                {audioOutputDevices.map((device, index) => (
                  <option key={device.deviceId || `output-${index}`} value={device.deviceId}>
                    {labelAudioDevice(device, index, 'Output')}
                  </option>
                ))}
              </select>
            </label>

            <div className="settings-actions">
              <button type="button" className="secondary-button" disabled={audioDevicesBusy} onClick={() => refreshAudioDevices({ requestAccess: true })}>
                {audioDevicesBusy ? 'refreshing...' : 'refresh audio devices'}
              </button>
            </div>

            <p className="mini-status">{audioDeviceStatus}</p>
          </section>

          <section className="settings-group">
            <div className="settings-group-header">
              <p className="eyebrow">api keys</p>
              <h3>connect your ai stack</h3>
            </div>

            {FIELD_CONFIG.filter((field) => SETTINGS_KEYS.includes(field.key)).map((field) => (
              <label className="settings-field" key={field.key}>
                <span className="settings-field-head">
                  <span>{field.label}</span>
                  <span className="field-actions">
                    {field.canValidate !== false && (
                      <button type="button" className="mini-action" onClick={() => validateField(field.key)} disabled={isLoading || isSaving}>
                        validate
                      </button>
                    )}
                    <a href={field.linkHref} target="_blank" rel="noreferrer">
                      {field.linkLabel}
                    </a>
                  </span>
                </span>
                <span className="field-input-wrap">
                  <input
                    type={field.type || (visibleSecrets[field.key] ? 'text' : 'password')}
                    name={field.key}
                    value={form[field.key]}
                    onChange={handleChange}
                    autoComplete="off"
                    placeholder={field.placeholder}
                    inputMode={field.inputMode}
                    disabled={isLoading || isSaving}
                  />
                  {isSecretField(field) && (
                    <button
                      type="button"
                      className="field-visibility-toggle"
                      aria-label={visibleSecrets[field.key] ? `Hide ${field.label}` : `Show ${field.label}`}
                      title={visibleSecrets[field.key] ? `Hide ${field.label}` : `Show ${field.label}`}
                      onClick={() => setVisibleSecrets((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                      disabled={isLoading || isSaving}
                    >
                      <EyeIcon open={visibleSecrets[field.key]} />
                    </button>
                  )}
                </span>
                <span className={`mini-status ${fieldChecks[field.key]?.tone || 'idle'}`}>
                  {fieldChecks[field.key]?.message || field.helpText || 'No validation run yet.'}
                </span>
              </label>
            ))}
          </section>

          <section className="settings-group">
            <div className="settings-group-header">
              <p className="eyebrow">stream connection</p>
              <h3>keep obs ready</h3>
            </div>

            {FIELD_CONFIG.filter((field) => CONNECTION_KEYS.includes(field.key)).map((field) => (
              <label className="settings-field" key={field.key}>
                <span className="settings-field-head">
                  <span>{field.label}</span>
                  <span className="field-actions">
                    {field.canValidate !== false && (
                      <button type="button" className="mini-action" onClick={() => validateField(field.key)} disabled={isLoading || isSaving}>
                        validate
                      </button>
                    )}
                    <a href={field.linkHref} target="_blank" rel="noreferrer">
                      {field.linkLabel}
                    </a>
                  </span>
                </span>
                <span className="field-input-wrap">
                  <input
                    type={field.type || (visibleSecrets[field.key] ? 'text' : 'password')}
                    name={field.key}
                    value={form[field.key]}
                    onChange={handleChange}
                    autoComplete="off"
                    placeholder={field.placeholder}
                    inputMode={field.inputMode}
                    disabled={isLoading || isSaving}
                  />
                  {isSecretField(field) && (
                    <button
                      type="button"
                      className="field-visibility-toggle"
                      aria-label={visibleSecrets[field.key] ? `Hide ${field.label}` : `Show ${field.label}`}
                      title={visibleSecrets[field.key] ? `Hide ${field.label}` : `Show ${field.label}`}
                      onClick={() => setVisibleSecrets((prev) => ({ ...prev, [field.key]: !prev[field.key] }))}
                      disabled={isLoading || isSaving}
                    >
                      <EyeIcon open={visibleSecrets[field.key]} />
                    </button>
                  )}
                </span>
                <span className={`mini-status ${fieldChecks[field.key]?.tone || 'idle'}`}>
                  {fieldChecks[field.key]?.message || field.helpText || 'No validation run yet.'}
                </span>
              </label>
            ))}
          </section>

          <div className="settings-actions">
            <button type="submit" className="primary-button" disabled={isLoading || isSaving}>
              {isSaving ? 'saving...' : 'save settings'}
            </button>
            <button type="button" className="secondary-button" disabled={isLoading || isSaving} onClick={continueWithoutSetup}>
              continue into app
            </button>
          </div>

          <p className={`status ${status.tone}`}>{isLoading ? 'Loading secure settings...' : status.message}</p>
        </form>

        <aside className="settings-panel support-panel">
          <section className="settings-group compact-group">
            <div className="settings-group-header">
              <p className="eyebrow">storage</p>
              <h3>what stays local</h3>
            </div>
            <ul>
              <li>Credentials live in your local app data profile.</li>
              <li>Values are encrypted through Electron safeStorage before they are written.</li>
              <li>Clearing a field removes that value from secure storage on the next save.</li>
            </ul>
          </section>
        </aside>
      </div>
    </section>
  )
}

