const { app, BrowserWindow, ipcMain, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const {
  analyzeForClips,
  analyzeStreamPerformance,
  transcribeAudioWithGemini,
  generateGeminiText
} = require('./services/geminiBridge.cjs');
const { validateCredential } = require('./services/keyValidation.cjs');
const { synthesizeSpeech } = require('./services/ttsBridge.cjs');
const {
  listCharacters,
  getCharacterState,
  upsertCharacter,
  deleteCharacter,
  addCharacterToActiveCast,
  removeCharacterFromActiveCast
} = require('./services/characterStore.cjs');
const { saveClipBytes } = require('./services/videoExport.cjs');
const {
  fetchSourceTranscript,
  getLocalTranscriptFallbackStatus
} = require('./services/youtubeTranscript.cjs');
const {
  installTranscriptTools,
  getManagedTranscriptionToolsDir
} = require('./services/transcriptionTools.cjs');
const { runDirectorTurn } = require('./services/directorBridge.cjs');
const { triggerObsLipSync } = require('./services/obsDirector.cjs');
const { listInstalledOllamaModels } = require('./services/ollamaBridge.cjs');
const { generateCharacterText } = require('./services/llmBridge.cjs');
const { reviewStreamSource } = require('./services/streamReview.cjs');
const { appendErrorLog } = require('./services/errorLog.cjs');
const { listReviewLogEntries, readReviewLogEntry } = require('./services/reviewHistory.cjs');
const { updateReviewLogEntry } = require('./services/reviewHistory.cjs');
const { exportSourceClips } = require('./services/sourceClipExport.cjs');

const STORE_FILE = 'secure-credentials.json';
const APP_SETTINGS_FILE = 'app-settings.json';
const ALLOWED_KEYS = ['googleAiStudioKey', 'openRouterKey', 'obsWebSocketPort', 'obsWebSocketPassword'];
const SECRET_KEYS = new Set(['googleAiStudioKey', 'openRouterKey', 'obsWebSocketPassword']);
const MASKED_SECRET_VALUE = '********';
const ALLOWED_APP_SETTING_KEYS = [
  'audioInputDeviceId',
  'audioInputDeviceLabel',
  'audioOutputDeviceId',
  'audioOutputDeviceLabel'
];
const activeStrategyTasks = new Map();

function getStorePath() {
  return path.join(app.getPath('userData'), STORE_FILE);
}

function getAppSettingsPath() {
  return path.join(app.getPath('userData'), APP_SETTINGS_FILE);
}

function readEncryptedStore() {
  const storePath = getStorePath();
  if (!fs.existsSync(storePath)) {
    return {};
  }

  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    console.error('Failed to read encrypted credential store:', error);
    return {};
  }
}

function writeEncryptedStore(store) {
  const storePath = getStorePath();
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf8');
}

function readAppSettings() {
  const settingsPath = getAppSettingsPath();
  if (!fs.existsSync(settingsPath)) {
    return {};
  }

  try {
    const raw = fs.readFileSync(settingsPath, 'utf8');
    return JSON.parse(raw);
  } catch (error) {
    console.error('Failed to read app settings:', error);
    return {};
  }
}

function writeAppSettings(store) {
  const settingsPath = getAppSettingsPath();
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(store, null, 2), 'utf8');
}

function encryptValue(value) {
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('safeStorage encryption is not available on this system.');
  }
  return safeStorage.encryptString(value).toString('base64');
}

function decryptValue(base64Value) {
  if (!base64Value) {
    return null;
  }
  if (!safeStorage.isEncryptionAvailable()) {
    throw new Error('safeStorage decryption is not available on this system.');
  }
  const decryptedBuffer = safeStorage.decryptString(Buffer.from(base64Value, 'base64'));
  return decryptedBuffer;
}

function setCredentials(payload) {
  const current = readEncryptedStore();
  const next = { ...current };

  for (const key of ALLOWED_KEYS) {
    if (!(key in payload)) {
      continue;
    }

    const value = payload[key];
    if (SECRET_KEYS.has(key) && value === MASKED_SECRET_VALUE && current[key]) {
      continue;
    }
    if (typeof value !== 'string' || value.trim() === '') {
      delete next[key];
      continue;
    }

    next[key] = encryptValue(value.trim());
  }

  writeEncryptedStore(next);
  return { ok: true };
}

function getCredentials() {
  const encrypted = readEncryptedStore();
  const decrypted = {};

  for (const key of ALLOWED_KEYS) {
    decrypted[key] = encrypted[key] ? decryptValue(encrypted[key]) : null;
  }

  return decrypted;
}

function getCredentialDisplayState() {
  const encrypted = readEncryptedStore();
  const display = {};

  for (const key of ALLOWED_KEYS) {
    if (key === 'obsWebSocketPort') {
      display[key] = encrypted[key] ? decryptValue(encrypted[key]) : null;
      continue;
    }
    display[key] = encrypted[key] ? MASKED_SECRET_VALUE : null;
  }

  return display;
}

function setAppSettings(payload) {
  const current = readAppSettings();
  const next = { ...current };

  for (const key of ALLOWED_APP_SETTING_KEYS) {
    if (!(key in payload)) {
      continue;
    }

    const value = payload[key];
    if (typeof value !== 'string' || value.trim() === '') {
      delete next[key];
      continue;
    }

    next[key] = value.trim();
  }

  writeAppSettings(next);
  return { ok: true };
}

function getAppSettings() {
  const stored = readAppSettings();
  const resolved = {};

  for (const key of ALLOWED_APP_SETTING_KEYS) {
    resolved[key] = typeof stored[key] === 'string' ? stored[key] : '';
  }

  return resolved;
}

function recordStrategyError(scope, error, context = {}) {
  try {
    return appendErrorLog(app.getPath('userData'), { scope, error, context });
  } catch (logError) {
    console.error('Failed to append strategy error log:', logError);
    return '';
  }
}

function beginStrategyTask(taskName) {
  const existing = activeStrategyTasks.get(taskName);
  if (existing) {
    existing.abort();
  }
  const controller = new AbortController();
  activeStrategyTasks.set(taskName, controller);
  return controller;
}

function clearStrategyTask(taskName, controller) {
  if (activeStrategyTasks.get(taskName) === controller) {
    activeStrategyTasks.delete(taskName);
  }
}

function cancelStrategyTask(taskName) {
  const controller = activeStrategyTasks.get(taskName);
  if (!controller) {
    return false;
  }
  controller.abort();
  activeStrategyTasks.delete(taskName);
  return true;
}

function cancelAllStrategyTasks() {
  const tasks = [...activeStrategyTasks.keys()];
  for (const controller of activeStrategyTasks.values()) {
    controller.abort();
  }
  activeStrategyTasks.clear();
  return tasks;
}

function registerIpcHandlers() {
  ipcMain.handle('secure-store:set-credentials', (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid credentials payload.');
    }
    return setCredentials(payload);
  });

  ipcMain.handle('secure-store:get-credentials', () => getCredentialDisplayState());
  ipcMain.handle('app-settings:get', () => getAppSettings());
  ipcMain.handle('app-settings:set', (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid app settings payload.');
    }
    return setAppSettings(payload);
  });
  ipcMain.handle('secure-store:validate-key', async (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid validation payload.');
    }

    const credentials = getCredentials();
    const key = payload.key;
    const explicitValue = typeof payload.value === 'string' ? payload.value : null;
    const value = explicitValue === MASKED_SECRET_VALUE ? credentials[key] ?? '' : explicitValue ?? credentials[key] ?? '';
    return validateCredential({
      key,
      value,
      options: payload.options
    });
  });

  ipcMain.handle('tts:smoke', async (_, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const credentials = getCredentials();

    let sourceText = (typeof body.text === 'string' ? body.text.trim() : '') || '';
    if (!sourceText && typeof body.prompt === 'string' && body.prompt.trim()) {
      sourceText = await generateGeminiText({
        apiKey: credentials.googleAiStudioKey,
        prompt: body.prompt
      });
    }

    if (!sourceText) {
      sourceText = 'Pakkie local smoke test is online.';
    }

    const result = await synthesizeSpeech({
      text: sourceText,
      tempDir: app.getPath('temp'),
      userDataPath: app.getPath('userData'),
      voice: typeof body.voice === 'string' ? body.voice : undefined
    });

    return {
      ok: true,
      text: sourceText,
      audioPath: result.audioPath,
      engine: result.engine,
      warning: result.warning
    };
  });

  ipcMain.handle('character:list', () => listCharacters(app.getPath('userData')));
  ipcMain.handle('character:state', () => getCharacterState(app.getPath('userData')));
  ipcMain.handle('character:save', (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid character payload.');
    }
    return upsertCharacter(app.getPath('userData'), payload);
  });
  ipcMain.handle('character:delete', (_, id) => deleteCharacter(app.getPath('userData'), id));
  ipcMain.handle('character:add-to-active-cast', (_, id) => addCharacterToActiveCast(app.getPath('userData'), id));
  ipcMain.handle('character:remove-from-active-cast', (_, id) => removeCharacterFromActiveCast(app.getPath('userData'), id));

  ipcMain.handle('voice:list', () => {
    const voicesDir = app.isPackaged
      ? path.join(process.resourcesPath, 'kokoro', 'voices')
      : path.join(__dirname, 'assets', 'kokoro', 'voices');

    if (!fs.existsSync(voicesDir)) {
      return [];
    }

    return fs
      .readdirSync(voicesDir)
      .filter((file) => file.endsWith('.bin'))
      .map((file) => file.replace(/\.bin$/i, ''))
      .sort((a, b) => a.localeCompare(b));
  });
  ipcMain.handle('ollama:list-models', async () => listInstalledOllamaModels());

  ipcMain.handle('strategy:generate-social-kit', async (_, payload) => {
    const sourceText = typeof payload?.sourceText === 'string' ? payload.sourceText.trim() : '';
    if (!sourceText) {
      throw new Error('Source text is required.');
    }

    const credentials = getCredentials();
    const prompt = [
      'You are a stream content strategist.',
      'Given the input text, produce:',
      '1) one stream summary (max 90 words),',
      '2) three short social posts (X/Twitter style),',
      '3) three clip title ideas.',
      'Keep it concise and creator-ready.',
      '',
      'Input:',
      sourceText
    ].join('\n');

    const output = await generateGeminiText({
      apiKey: credentials.googleAiStudioKey,
      prompt
    });

    return { ok: true, output };
  });

  ipcMain.handle('strategy:review-source', async (event, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const source = typeof body.source === 'string' ? body.source : '';
    const credentials = getCredentials();
    const sender = event.sender;
    const provider = credentials.googleAiStudioKey
      ? 'google-ai-studio'
      : credentials.openRouterKey
        ? 'openrouter-free'
        : '';
    const model = provider === 'google-ai-studio' ? 'gemini-3.1-flash-lite-preview' : 'openrouter/free';

    if (!provider) {
      throw new Error('Add a Google AI Studio or OpenRouter key in Settings before running stream review.');
    }

    const abortController = beginStrategyTask('review-source');

    try {
      const result = await reviewStreamSource({
        source,
        userDataPath: app.getPath('userData'),
        provider,
        model,
        signal: abortController.signal,
        fetchTranscript: (transcriptSource) =>
          fetchSourceTranscript(transcriptSource, {
            signal: abortController.signal,
            onStatus: (status) => {
              sender.send('strategy:stream-review-progress', status);
            }
          }),
        generateText: ({ prompt }) =>
          generateCharacterText({
            provider,
            model,
            prompt,
            googleApiKey: credentials.googleAiStudioKey || '',
            openRouterKey: credentials.openRouterKey || '',
            signal: abortController.signal
          }),
        onStatus: (status) => {
          sender.send('strategy:stream-review-progress', status);
        }
      });

      return { ok: true, ...result };
    } catch (error) {
      const logPath = recordStrategyError('strategy:review-source', error, { source, provider, model });
      if (logPath) {
        console.error(`Strategy review error logged to ${logPath}`);
      }
      throw error;
    } finally {
      clearStrategyTask('review-source', abortController);
    }
  });

  ipcMain.handle('strategy:export-review-clips', async (event, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const source = typeof body.source === 'string' ? body.source : '';
    const clips = Array.isArray(body.clips) ? body.clips : [];
    const reviewLogId = typeof body.reviewLogId === 'string' ? body.reviewLogId : '';
    const title = typeof body.title === 'string' ? body.title : '';
    const sender = event.sender;
    const abortController = beginStrategyTask('export-review-clips');

    try {
      const exportedClips = await exportSourceClips({
        source,
        clips,
        title,
        downloadsPath: app.getPath('downloads'),
        signal: abortController.signal,
        onStatus: (status) => {
          sender.send('strategy:clip-export-progress', status);
        }
      });

      if (reviewLogId) {
        updateReviewLogEntry(app.getPath('userData'), reviewLogId, { exportedClips });
      }

      return { ok: true, exportedClips };
    } catch (error) {
      const logPath = recordStrategyError('strategy:export-review-clips', error, {
        source,
        reviewLogId,
        clipCount: clips.length
      });
      if (logPath) {
        console.error(`Clip export error logged to ${logPath}`);
      }
      throw error;
    } finally {
      clearStrategyTask('export-review-clips', abortController);
    }
  });

  ipcMain.handle('strategy:list-review-logs', async () => {
    return {
      ok: true,
      entries: listReviewLogEntries(app.getPath('userData'))
    };
  });

  ipcMain.handle('strategy:get-review-log', async (_, payload) => {
    const id = typeof payload?.id === 'string' ? payload.id : '';
    if (!id) {
      throw new Error('Review log id is required.')
    }

    return {
      ok: true,
      entry: readReviewLogEntry(app.getPath('userData'), id)
    };
  });

  ipcMain.handle('strategy:find-clips', async (_, payload) => {
    const transcriptText = typeof payload?.transcriptText === 'string' ? payload.transcriptText : '';
    const credentials = getCredentials();
    const clips = await analyzeForClips({
      apiKey: credentials.googleAiStudioKey,
      transcriptText
    });
    return { ok: true, clips };
  });

  ipcMain.handle('strategy:analyze-performance', async (_, payload) => {
    const streamData = typeof payload?.streamData === 'string' ? payload.streamData : '';
    const credentials = getCredentials();
    const feedback = await analyzeStreamPerformance({
      apiKey: credentials.googleAiStudioKey,
      streamData
    });
    return { ok: true, feedback };
  });

  ipcMain.handle('strategy:fetch-yt-transcript', async (event, payload) => {
    const source = typeof payload?.source === 'string' ? payload.source : '';
    const abortController = beginStrategyTask('fetch-transcript');
    const sender = event.sender;
    try {
      try {
        const transcript = await fetchSourceTranscript(source, {
          signal: abortController.signal,
          onStatus: (status) => {
            sender.send('strategy:yt-transcript-progress', status);
          }
        });
        return { ok: true, ...transcript };
      } catch (error) {
        const logPath = recordStrategyError('strategy:fetch-transcript', error, { source });
        if (logPath) {
          console.error(`Transcript error logged to ${logPath}`);
        }
        throw error;
      }
    } finally {
      clearStrategyTask('fetch-transcript', abortController);
    }
  });

  ipcMain.handle('strategy:cancel-active-task', () => {
    const tasks = cancelAllStrategyTasks();
    return { ok: true, cancelled: tasks.length > 0, task: tasks[0] || '', tasks };
  });

  ipcMain.handle('strategy:cancel-yt-transcript', () => {
    const cancelled = cancelStrategyTask('fetch-transcript');
    return { ok: true, cancelled };
  });

  ipcMain.handle('strategy:transcript-fallback-status', async () => {
    const status = await getLocalTranscriptFallbackStatus();
    return { ok: true, ...status };
  });

  ipcMain.handle('strategy:install-transcript-tools', async (_, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const result = await installTranscriptTools({
      userDataPath: app.getPath('userData'),
      whisperDownloadUrl: typeof body.whisperDownloadUrl === 'string' ? body.whisperDownloadUrl : undefined,
      force: Boolean(body.force)
    });
    process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR = getManagedTranscriptionToolsDir(app.getPath('userData'));
    return result;
  });

  ipcMain.handle('director:respond', async (_, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const credentials = getCredentials();
    const result = await runDirectorTurn({
      googleApiKey: credentials.googleAiStudioKey || '',
      openRouterKey: credentials.openRouterKey || '',
      streamContext: typeof body.streamContext === 'string' ? body.streamContext : '',
      systemPrompt: typeof body.systemPrompt === 'string' ? body.systemPrompt : '',
      characterName: typeof body.characterName === 'string' ? body.characterName : '',
      llmProvider: typeof body.llmProvider === 'string' ? body.llmProvider : 'google-ai-studio',
      llmModel: typeof body.llmModel === 'string' ? body.llmModel : 'gemini-3.1-flash-lite-preview',
      voiceEngine: typeof body.voiceEngine === 'string' ? body.voiceEngine : 'kokoro',
      voiceModel: typeof body.voiceModel === 'string' ? body.voiceModel : '',
      voiceServiceModel: typeof body.voiceServiceModel === 'string' ? body.voiceServiceModel : '',
      userText: typeof body.userText === 'string' ? body.userText : '',
      tempDir: app.getPath('temp'),
      userDataPath: app.getPath('userData'),
      generateText: generateCharacterText,
      synthesize: synthesizeSpeech
    });
    return { ok: true, ...result };
  });

  ipcMain.handle('director:transcribe-audio', async (_, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const credentials = getCredentials();
    const transcript = await transcribeAudioWithGemini({
      apiKey: credentials.googleAiStudioKey || '',
      audioBase64: typeof body.audioBase64 === 'string' ? body.audioBase64 : '',
      mimeType: typeof body.mimeType === 'string' ? body.mimeType : '',
      model: typeof body.model === 'string' ? body.model : undefined
    });
    return { ok: true, transcript };
  });

  ipcMain.handle('director:trigger-lip-sync', async (_, payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const credentials = getCredentials();
    return triggerObsLipSync({
      password: credentials.obsWebSocketPassword || '',
      characterName: typeof body.characterName === 'string' ? body.characterName : 'Co-Streamer',
      speaking: Boolean(body.speaking),
      options: {
        host: typeof body.host === 'string' ? body.host : undefined,
        port:
          Number.isInteger(body.port)
            ? body.port
            : Number.parseInt(credentials.obsWebSocketPort || '', 10) || undefined,
        timeoutMs: Number.isInteger(body.timeoutMs) ? body.timeoutMs : undefined
      }
    });
  });

  ipcMain.handle('video:save-clip', (_, payload) => {
    return saveClipBytes({
      downloadsPath: app.getPath('downloads'),
      payload
    });
  });
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#090b13',
    show: false,
    icon: path.join(__dirname, '..', 'build', 'app-icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  mainWindow.webContents.on('did-fail-load', (_, code, description, validatedURL) => {
    console.error('Renderer did-fail-load:', { code, description, validatedURL });
    mainWindow.loadURL(
      `data:text/html,${encodeURIComponent(
        `<html><body style="font-family:Segoe UI,sans-serif;padding:20px;background:#0b1020;color:#e5ecff;">
        <h2>Pakkie failed to load UI</h2>
        <p><b>Code:</b> ${code}</p>
        <p><b>Description:</b> ${description}</p>
        <p><b>URL:</b> ${validatedURL || '(none)'}</p>
        </body></html>`
      )}`
    );
  });

  mainWindow.webContents.on('render-process-gone', (_, details) => {
    console.error('Renderer process gone:', details);
  });

  mainWindow.webContents.on('console-message', (_, level, message, line, sourceId) => {
    console.log(`[renderer:${level}] ${message} (${sourceId}:${line})`);
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  if (process.env.VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.whenReady().then(() => {
  process.env.PAKKIE_TRANSCRIPTION_TOOLS_DIR = getManagedTranscriptionToolsDir(app.getPath('userData'));
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

