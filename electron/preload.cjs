const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('secureStore', {
  setCredentials: (payload) => ipcRenderer.invoke('secure-store:set-credentials', payload),
  getCredentials: () => ipcRenderer.invoke('secure-store:get-credentials'),
  validateKey: (payload) => ipcRenderer.invoke('secure-store:validate-key', payload)
});

contextBridge.exposeInMainWorld('appSettings', {
  get: () => ipcRenderer.invoke('app-settings:get'),
  set: (payload) => ipcRenderer.invoke('app-settings:set', payload)
});

contextBridge.exposeInMainWorld('localTts', {
  smoke: (payload) => ipcRenderer.invoke('tts:smoke', payload)
});

contextBridge.exposeInMainWorld('characterStore', {
  list: () => ipcRenderer.invoke('character:list'),
  state: () => ipcRenderer.invoke('character:state'),
  save: (payload) => ipcRenderer.invoke('character:save', payload),
  delete: (id) => ipcRenderer.invoke('character:delete', id),
  addToActiveCast: (id) => ipcRenderer.invoke('character:add-to-active-cast', id),
  removeFromActiveCast: (id) => ipcRenderer.invoke('character:remove-from-active-cast', id)
});

contextBridge.exposeInMainWorld('voiceCatalog', {
  list: () => ipcRenderer.invoke('voice:list')
});

contextBridge.exposeInMainWorld('ollama', {
  listModels: () => ipcRenderer.invoke('ollama:list-models')
});

contextBridge.exposeInMainWorld('fileSystem', {
  getPathForFile: (file) => {
    if (!file) {
      return ''
    }
    try {
      return webUtils.getPathForFile(file) || ''
    } catch {
      return ''
    }
  }
});

contextBridge.exposeInMainWorld('strategyHub', {
  reviewSource: (payload) => ipcRenderer.invoke('strategy:review-source', payload),
  exportReviewClips: (payload) => ipcRenderer.invoke('strategy:export-review-clips', payload),
  listReviewLogs: () => ipcRenderer.invoke('strategy:list-review-logs'),
  getReviewLog: (payload) => ipcRenderer.invoke('strategy:get-review-log', payload),
  generateSocialKit: (payload) => ipcRenderer.invoke('strategy:generate-social-kit', payload),
  findClips: (payload) => ipcRenderer.invoke('strategy:find-clips', payload),
  analyzePerformance: (payload) => ipcRenderer.invoke('strategy:analyze-performance', payload),
  fetchYtTranscript: (payload) => ipcRenderer.invoke('strategy:fetch-yt-transcript', payload),
  cancelActiveTask: () => ipcRenderer.invoke('strategy:cancel-active-task'),
  cancelYtTranscript: () => ipcRenderer.invoke('strategy:cancel-yt-transcript'),
  getTranscriptFallbackStatus: () => ipcRenderer.invoke('strategy:transcript-fallback-status'),
  installTranscriptTools: (payload) => ipcRenderer.invoke('strategy:install-transcript-tools', payload),
  onYtTranscriptProgress: (callback) => {
    const listener = (_, payload) => {
      if (typeof callback === 'function') {
        callback(payload)
      }
    }
    ipcRenderer.on('strategy:yt-transcript-progress', listener)
    return () => ipcRenderer.removeListener('strategy:yt-transcript-progress', listener)
  },
  onStreamReviewProgress: (callback) => {
    const listener = (_, payload) => {
      if (typeof callback === 'function') {
        callback(payload)
      }
    }
    ipcRenderer.on('strategy:stream-review-progress', listener)
    return () => ipcRenderer.removeListener('strategy:stream-review-progress', listener)
  },
  onClipExportProgress: (callback) => {
    const listener = (_, payload) => {
      if (typeof callback === 'function') {
        callback(payload)
      }
    }
    ipcRenderer.on('strategy:clip-export-progress', listener)
    return () => ipcRenderer.removeListener('strategy:clip-export-progress', listener)
  }
});

contextBridge.exposeInMainWorld('videoExport', {
  saveClip: (payload) => ipcRenderer.invoke('video:save-clip', payload)
});

contextBridge.exposeInMainWorld('director', {
  respond: (payload) => ipcRenderer.invoke('director:respond', payload),
  triggerLipSync: (payload) => ipcRenderer.invoke('director:trigger-lip-sync', payload),
  transcribeAudio: (payload) => ipcRenderer.invoke('director:transcribe-audio', payload)
});
