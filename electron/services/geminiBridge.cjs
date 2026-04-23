const { GoogleGenAI, createPartFromBase64 } = require('@google/genai')

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.1-flash-lite-preview'
const TRANSIENT_STATUS_CODES = new Set([429, 500, 502, 503, 504])
const MAX_TRANSIENT_RETRIES = 2
const RETRY_DELAY_MS = Math.max(0, Number.parseInt(process.env.GEMINI_RETRY_DELAY_MS || '1000', 10) || 1000)

function getGeminiEndpoint(model = GEMINI_MODEL) {
  return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup()
      resolve()
    }, ms)

    function cleanup() {
      clearTimeout(timer)
      signal?.removeEventListener?.('abort', onAbort)
    }

    function onAbort() {
      cleanup()
      reject(new Error('Operation cancelled.'))
    }

    if (signal) {
      if (signal.aborted) {
        onAbort()
        return
      }
      signal.addEventListener('abort', onAbort, { once: true })
    }
  })
}

async function callGemini({ apiKey, prompt, generationConfig, model = GEMINI_MODEL, signal }) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('Google AI Studio API key is required for Gemini generation.')
  }
  if (!prompt || typeof prompt !== 'string') {
    throw new Error('Prompt is required for Gemini generation.')
  }

  let lastError = null
  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
    const response = await fetch(`${getGeminiEndpoint(model)}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt.trim() }] }],
        ...(generationConfig ? { generationConfig } : {})
      })
    })

    if (!response.ok) {
      const errorText = await response.text()
      const error = new Error(`Gemini request failed (${response.status}): ${errorText}`)
      if (TRANSIENT_STATUS_CODES.has(response.status) && attempt < MAX_TRANSIENT_RETRIES) {
        lastError = error
        await sleep(RETRY_DELAY_MS * (attempt + 1), signal)
        continue
      }
      throw error
    }

    const data = await response.json()
    const text = data?.candidates?.[0]?.content?.parts
      ?.map((part) => part?.text || '')
      .join('\n')
      .trim()

    if (!text) {
      throw new Error('Gemini response did not contain text output.')
    }

    return text
  }

  throw lastError || new Error('Gemini request failed before any response was received.')
}

async function generateGeminiText({ apiKey, prompt, model = GEMINI_MODEL, signal }) {
  return callGemini({ apiKey, prompt, model, signal })
}

function extractJsonArray(text) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  try {
    const parsed = JSON.parse(trimmed)
    if (Array.isArray(parsed)) {
      return parsed
    }
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.clips)) {
      return parsed.clips
    }
  } catch {
    // fall through
  }

  const firstBracket = trimmed.indexOf('[')
  const lastBracket = trimmed.lastIndexOf(']')
  if (firstBracket === -1 || lastBracket === -1 || lastBracket <= firstBracket) {
    throw new Error('Gemini response did not include a valid JSON array.')
  }

  const candidate = trimmed.slice(firstBracket, lastBracket + 1)
  let parsed
  try {
    parsed = JSON.parse(candidate)
  } catch {
    throw new Error('Gemini response did not include a parseable JSON array.')
  }
  if (!Array.isArray(parsed)) {
    throw new Error('Gemini clip analysis was not an array.')
  }
  return parsed
}

async function analyzeForClips({ apiKey, transcriptText }) {
  if (!transcriptText || typeof transcriptText !== 'string' || !transcriptText.trim()) {
    throw new Error('Transcript text is required for clip analysis.')
  }

  const prompt = [
    'You are a stream content coach.',
    'Find 3 to 5 best highlight moments from transcript text.',
    'Output ONLY a JSON array. No markdown. No explanation.',
    'Each item must be: {"startMs": number, "endMs": number, "title": string, "reason": string}.',
    'Rules: startMs >= 0, endMs > startMs, keep clips between 4000 and 45000 ms when possible.',
    '',
    'Transcript:',
    transcriptText.trim()
  ].join('\n')

  const raw = await callGemini({
    apiKey,
    prompt,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.2
    }
  })
  const parsed = extractJsonArray(raw)

  const cleaned = parsed
    .map((item) => {
      const startMs = Number(item?.startMs)
      const endMs = Number(item?.endMs)
      const title = typeof item?.title === 'string' ? item.title.trim() : ''
      const reason = typeof item?.reason === 'string' ? item.reason.trim() : ''
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return null
      }
      return {
        startMs: Math.max(0, Math.round(startMs)),
        endMs: Math.max(1, Math.round(endMs)),
        title: title || 'Untitled highlight',
        reason: reason || 'High engagement moment'
      }
    })
    .filter(Boolean)

  if (cleaned.length === 0) {
    throw new Error('Gemini clip analysis returned no valid clip ranges.')
  }

  return cleaned
}

async function analyzeStreamPerformance({ apiKey, streamData }) {
  if (!streamData || typeof streamData !== 'string' || !streamData.trim()) {
    throw new Error('Stream data is required for performance analysis.')
  }

  const prompt = [
    'You are a professional live-stream content coach.',
    'Analyze the provided stream data and return concise, actionable feedback.',
    'Provide sections with headers:',
    '1) Pacing',
    '2) Lighting/Visual Quality',
    '3) Audience Engagement',
    '4) Top 5 Action Items',
    'For each section, include strengths and improvements.',
    '',
    'Stream data:',
    streamData.trim()
  ].join('\n')

  return callGemini({
    apiKey,
    prompt,
    generationConfig: {
      temperature: 0.3
    }
  })
}

async function transcribeAudioWithGemini({ apiKey, audioBase64, mimeType, model = GEMINI_MODEL }) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('Google AI Studio API key is required for microphone transcription.')
  }
  if (!audioBase64 || typeof audioBase64 !== 'string') {
    throw new Error('Audio payload is required for transcription.')
  }
  if (!mimeType || typeof mimeType !== 'string') {
    throw new Error('Audio mime type is required for transcription.')
  }

  const ai = new GoogleGenAI({ apiKey })
  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text:
              'Transcribe this microphone audio into plain text only. Do not summarize. Do not add punctuation that is not clearly spoken.'
          },
          createPartFromBase64(audioBase64, mimeType)
        ]
      }
    ],
    config: {
      temperature: 0,
      responseMimeType: 'text/plain'
    }
  })

  const transcript =
    typeof response?.text === 'string'
      ? response.text.trim()
      : response?.candidates?.[0]?.content?.parts
          ?.map((part) => part?.text || '')
          .join('\n')
          .trim()

  if (!transcript) {
    throw new Error('Gemini transcription did not return any text.')
  }

  return transcript
}

module.exports = { generateGeminiText, analyzeForClips, analyzeStreamPerformance, transcribeAudioWithGemini }
