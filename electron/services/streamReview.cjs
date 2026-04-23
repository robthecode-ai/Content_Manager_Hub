const { createCacheKey, readStrategyCache, writeStrategyCache } = require('./analysisCache.cjs')
const { createReviewLogEntry } = require('./reviewHistory.cjs')

const REVIEW_CACHE_VERSION = 'stream-review-v2'

function normalizeString(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function assertNotAborted(signal) {
  if (signal?.aborted) {
    throw new Error('Operation cancelled.')
  }
}

function looksLikeYouTubeSource(value) {
  const input = normalizeString(value)
  if (!input) {
    return false
  }
  return /(youtube\.com|youtu\.be)/i.test(input) || /^[\w-]{11}$/.test(input)
}

function countMatches(text, pattern) {
  const matches = text.match(pattern)
  return matches ? matches.length : 0
}

function summarizeTextSnippet(text, maxWords = 10) {
  return normalizeString(text)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, maxWords)
    .join(' ')
}

function buildTranscriptMetrics({ text, segments }) {
  const normalizedText = normalizeString(text)
  const words = normalizedText ? normalizedText.split(/\s+/).filter(Boolean) : []
  const durationMs = Array.isArray(segments) && segments.length > 0 ? Number(segments[segments.length - 1]?.endMs) || 0 : 0
  const silenceGaps = []

  if (Array.isArray(segments)) {
    for (let index = 1; index < segments.length; index += 1) {
      const previousEnd = Number(segments[index - 1]?.endMs) || 0
      const currentStart = Number(segments[index]?.startMs) || 0
      const gap = currentStart - previousEnd
      if (gap > 0) {
        silenceGaps.push(gap)
      }
    }
  }

  const durationMinutes = durationMs > 0 ? durationMs / 60000 : 0
  const wordsPerMinute = durationMinutes > 0 ? Math.round(words.length / durationMinutes) : null
  const longestSilenceMs = silenceGaps.length ? Math.max(...silenceGaps) : 0

  return {
    wordCount: words.length,
    segmentCount: Array.isArray(segments) ? segments.length : 0,
    durationMs,
    durationMinutes: durationMinutes ? Number(durationMinutes.toFixed(1)) : null,
    wordsPerMinute,
    longestSilenceMs,
    questionCount: countMatches(normalizedText, /\?/g),
    exclamationCount: countMatches(normalizedText, /!/g),
    laughterMentions: countMatches(normalizedText, /\b(?:lol|lmao|haha|hehe|rofl)\b/gi),
    chatPromptMentions: countMatches(
      normalizedText,
      /\b(?:chat|vote|poll|what do you think|let me know|tell me|drop it in chat)\b/gi
    )
  }
}

function scoreSegment(segment) {
  const text = normalizeString(segment?.text)
  if (!text) {
    return 0
  }

  const wordCount = text.split(/\s+/).filter(Boolean).length
  const punctuationScore = countMatches(text, /[!?]/g) * 3
  const hypeScore = countMatches(text, /\b(?:wow|let's go|clip that|crazy|insane|no way|huge|clutch|wild)\b/gi) * 4
  const laughterScore = countMatches(text, /\b(?:lol|lmao|haha|hehe)\b/gi) * 3
  const capsScore = countMatches(text, /\b[A-Z]{4,}\b/g) * 2

  return Math.min(8, wordCount) + punctuationScore + hypeScore + laughterScore + capsScore
}

function buildCandidateClips(segments, maxClips = 5) {
  if (!Array.isArray(segments) || segments.length === 0) {
    return []
  }

  const durationMs = Number(segments[segments.length - 1]?.endMs) || 0
  const scored = segments
    .map((segment, index) => ({ segment, index, score: scoreSegment(segment) }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)

  const selected = []
  for (const item of scored) {
    if (selected.length >= maxClips) {
      break
    }

    const startMs = Math.max(0, (Number(item.segment?.startMs) || 0) - 7000)
    const endMs = durationMs
      ? Math.min(durationMs, Math.max(startMs + 8000, (Number(item.segment?.endMs) || startMs) + 12000))
      : Math.max(startMs + 8000, (Number(item.segment?.endMs) || startMs) + 12000)

    const overlapsExisting = selected.some((candidate) => {
      const overlapStart = Math.max(candidate.startMs, startMs)
      const overlapEnd = Math.min(candidate.endMs, endMs)
      return overlapEnd > overlapStart
    })

    if (overlapsExisting) {
      continue
    }

    const snippet = summarizeTextSnippet(item.segment?.text, 8) || 'Highlight moment'
    selected.push({
      startMs,
      endMs,
      title: snippet,
      reason: item.score >= 12 ? 'High-energy transcript segment' : 'Likely standout spoken moment'
    })
  }

  return selected.sort((a, b) => a.startMs - b.startMs)
}

function buildRepresentativeExcerpts(segments, fallbackText) {
  if (!Array.isArray(segments) || segments.length === 0) {
    const normalizedText = normalizeString(fallbackText)
    if (!normalizedText) {
      return []
    }
    const words = normalizedText.split(/\s+/).filter(Boolean)
    return [
      {
        label: 'source-notes',
        startMs: 0,
        endMs: 0,
        text: words.slice(0, 120).join(' ')
      }
    ]
  }

  const excerpts = []

  function collectFromIndex(label, startIndex) {
    let text = ''
    let startMs = Number(segments[startIndex]?.startMs) || 0
    let endMs = Number(segments[startIndex]?.endMs) || 0
    let count = 0

    for (let index = startIndex; index < segments.length && count < 90; index += 1) {
      const segmentText = normalizeString(segments[index]?.text)
      if (!segmentText) {
        continue
      }
      text += `${text ? ' ' : ''}${segmentText}`
      count += segmentText.split(/\s+/).filter(Boolean).length
      endMs = Number(segments[index]?.endMs) || endMs
    }

    if (text) {
      excerpts.push({ label, startMs, endMs, text })
    }
  }

  collectFromIndex('opening', 0)
  collectFromIndex('midpoint', Math.max(0, Math.floor(segments.length / 2) - 1))
  collectFromIndex('closing', Math.max(0, segments.length - 4))

  const energetic = segments
    .map((segment, index) => ({ segment, index, score: scoreSegment(segment) }))
    .filter((item) => item.score >= 8)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)

  for (const item of energetic) {
    const text = summarizeTextSnippet(item.segment?.text, 35)
    if (!text) {
      continue
    }
    excerpts.push({
      label: `moment-${excerpts.length + 1}`,
      startMs: Number(item.segment?.startMs) || 0,
      endMs: Number(item.segment?.endMs) || 0,
      text
    })
  }

  const deduped = []
  const seen = new Set()
  for (const excerpt of excerpts) {
    const key = `${excerpt.startMs}:${excerpt.text}`
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    deduped.push(excerpt)
  }

  return deduped.slice(0, 6)
}

function buildAnalysisPacket({ source, platform, transcript, transcriptProvider, videoId, title, creator, durationSeconds }) {
  const text = normalizeString(transcript?.text)
  const segments = Array.isArray(transcript?.segments) ? transcript.segments : []
  const metrics = buildTranscriptMetrics({ text, segments })
  const candidateClips = buildCandidateClips(segments)
  const representativeExcerpts = buildRepresentativeExcerpts(segments, text)

  return {
    packetVersion: 1,
    platform,
    source,
    videoId: normalizeString(videoId),
    title: normalizeString(title),
    creator: normalizeString(creator),
    durationSeconds: Number.isFinite(durationSeconds) ? durationSeconds : metrics.durationMs ? Math.ceil(metrics.durationMs / 1000) : null,
    transcriptProvider,
    metrics,
    representativeExcerpts,
    candidateClips,
    transcriptText: text,
    transcriptPreview: text.split(/\s+/).filter(Boolean).slice(0, 180).join(' ')
  }
}

function buildModelPacket(packet) {
  return {
    packetVersion: packet.packetVersion,
    platform: packet.platform,
    source: packet.source,
    videoId: packet.videoId,
    title: packet.title,
    creator: packet.creator,
    durationSeconds: packet.durationSeconds,
    transcriptProvider: packet.transcriptProvider,
    metrics: packet.metrics,
    transcriptPreview: packet.transcriptPreview,
    representativeExcerpts: packet.representativeExcerpts,
    candidateClips: packet.candidateClips
  }
}

function extractJsonObject(text) {
  const trimmed = normalizeString(text).replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
  try {
    const parsed = JSON.parse(trimmed)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed
    }
  } catch {
    // fall through
  }

  const firstBrace = trimmed.indexOf('{')
  const lastBrace = trimmed.lastIndexOf('}')
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('Model response did not include a valid JSON object.')
  }

  try {
    const parsed = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1))
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Response was not a JSON object.')
    }
    return parsed
  } catch {
    throw new Error('Model response did not include a parseable JSON object.')
  }
}

function normalizeBulletArray(value, fallback = []) {
  if (!Array.isArray(value)) {
    return fallback
  }
  return value
    .map((item) => normalizeString(item))
    .filter(Boolean)
    .slice(0, 8)
}

function normalizeClipArray(value, fallback = []) {
  if (!Array.isArray(value)) {
    return fallback
  }

  return value
    .map((item) => {
      const startMs = Number(item?.startMs)
      const endMs = Number(item?.endMs)
      const title = normalizeString(item?.title) || 'Suggested clip'
      const reason = normalizeString(item?.reason) || 'Strong stream moment'
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return null
      }
      return {
        startMs: Math.max(0, Math.round(startMs)),
        endMs: Math.max(1, Math.round(endMs)),
        title,
        reason
      }
    })
    .filter(Boolean)
    .slice(0, 5)
}

function normalizeReviewResult(parsed, fallbackClips) {
  const coach = parsed?.coach && typeof parsed.coach === 'object' ? parsed.coach : {}
  const nextStream = parsed?.nextStream && typeof parsed.nextStream === 'object' ? parsed.nextStream : {}
  const socialKit = parsed?.socialKit && typeof parsed.socialKit === 'object' ? parsed.socialKit : {}

  return {
    coach: {
      overview: normalizeString(coach.overview),
      strengths: normalizeBulletArray(coach.strengths),
      pacing: normalizeBulletArray(coach.pacing),
      engagement: normalizeBulletArray(coach.engagement),
      actionItems: normalizeBulletArray(coach.actionItems)
    },
    nextStream: {
      diagnosis: normalizeString(nextStream.diagnosis),
      formatIdeas: normalizeBulletArray(nextStream.formatIdeas),
      experiments: normalizeBulletArray(nextStream.experiments)
    },
    socialKit: {
      xPosts: normalizeBulletArray(socialKit.xPosts),
      shortHooks: normalizeBulletArray(socialKit.shortHooks),
      clipTitles: normalizeBulletArray(socialKit.clipTitles),
      youtubeTitle: normalizeString(socialKit.youtubeTitle),
      thumbnailAngle: normalizeString(socialKit.thumbnailAngle)
    },
    suggestedClips: normalizeClipArray(parsed?.suggestedClips, fallbackClips)
  }
}

function buildReviewPrompt(packet) {
  const compactPacket = buildModelPacket(packet)
  return [
    'You are a professional livestream coach and content strategist.',
    'Use only the evidence in the packet. Do not claim to have watched the full VOD if you only have excerpts and metrics.',
    'Return JSON only. No markdown. No explanation outside JSON.',
    'Be specific, practical, and avoid generic advice.',
    'The JSON object must follow this shape exactly:',
    '{"coach":{"overview":"string","strengths":["string"],"pacing":["string"],"engagement":["string"],"actionItems":["string"]},"nextStream":{"diagnosis":"string","formatIdeas":["string"],"experiments":["string"]},"socialKit":{"xPosts":["string"],"shortHooks":["string"],"clipTitles":["string"],"youtubeTitle":"string","thumbnailAngle":"string"},"suggestedClips":[{"startMs":0,"endMs":0,"title":"string","reason":"string"}]}',
    'Rules:',
    '- coach.overview: 2-4 sentences',
    '- each bullet array: 3-5 items',
    '- xPosts: exactly 3 items',
    '- shortHooks: exactly 2 items',
    '- clipTitles: exactly 3 items',
    '- suggestedClips: 3-5 items',
    '- suggestedClips must align with candidate clip timing evidence when possible',
    '',
    'Analysis packet:',
    JSON.stringify(compactPacket, null, 2)
  ].join('\n')
}

function buildJsonRepairPrompt(rawResponse) {
  return [
    'Convert the following response into valid JSON only.',
    'Do not add commentary. Do not wrap in markdown.',
    'Return one JSON object using this exact shape:',
    '{"coach":{"overview":"string","strengths":["string"],"pacing":["string"],"engagement":["string"],"actionItems":["string"]},"nextStream":{"diagnosis":"string","formatIdeas":["string"],"experiments":["string"]},"socialKit":{"xPosts":["string"],"shortHooks":["string"],"clipTitles":["string"],"youtubeTitle":"string","thumbnailAngle":"string"},"suggestedClips":[{"startMs":0,"endMs":0,"title":"string","reason":"string"}]}',
    '',
    'Response to convert:',
    rawResponse
  ].join('\n')
}

async function generateStructuredReview({ packet, generateText, onStatus }) {
  const rawReview = await generateText({ prompt: buildReviewPrompt(packet) })

  try {
    return { rawReview, parsedReview: extractJsonObject(rawReview) }
  } catch (error) {
    onStatus?.({ stage: 'llm-repair', message: 'Repairing model output into structured JSON...', percent: 88 })
    const repairedReview = await generateText({ prompt: buildJsonRepairPrompt(rawReview) })
    try {
      return { rawReview: repairedReview, parsedReview: extractJsonObject(repairedReview) }
    } catch {
      const rawSnippet = normalizeString(repairedReview || rawReview).slice(0, 1200)
      throw new Error(`Model response did not include a parseable JSON object. Raw response preview: ${rawSnippet}`)
    }
  }
}

async function resolveTranscript({ source, fetchTranscript, onStatus }) {
  if (looksLikeYouTubeSource(source) || /twitch\.tv/i.test(source)) {
    onStatus?.({ stage: 'transcript-fetch', message: 'Fetching transcript from source...', percent: 18 })
    const transcript = await fetchTranscript(source)
    return {
      platform: transcript?.platform || (looksLikeYouTubeSource(source) ? 'youtube' : 'twitch'),
      transcript,
      transcriptProvider: transcript?.provider || 'youtube-transcript',
      videoId: transcript?.videoId || '',
      title: transcript?.title || '',
      creator: transcript?.creator || '',
      durationSeconds: Number.isFinite(transcript?.durationSeconds) ? transcript.durationSeconds : null
    }
  }

  return {
    platform: 'notes',
    transcript: { text: source, segments: [] },
    transcriptProvider: 'manual-notes',
    videoId: '',
    title: '',
    creator: '',
    durationSeconds: null
  }
}

async function reviewStreamSource({
  source,
  userDataPath,
  fetchTranscript,
  generateText,
  provider,
  model,
  onStatus,
  signal
}) {
  const normalizedSource = normalizeString(source)
  if (!normalizedSource) {
    throw new Error('A source link or transcript note is required.')
  }
  if (typeof fetchTranscript !== 'function') {
    throw new Error('fetchTranscript is required.')
  }
  if (typeof generateText !== 'function') {
    throw new Error('generateText is required.')
  }

  const cacheKey = createCacheKey({
    version: REVIEW_CACHE_VERSION,
    source: normalizedSource,
    provider: normalizeString(provider) || 'default',
    model: normalizeString(model) || 'default'
  })
  const cached = readStrategyCache(userDataPath, cacheKey)
  if (cached) {
    const cachedPayload = { ...cached, cached: true }
    const historyRecord = createReviewLogEntry(userDataPath, cachedPayload)
    return {
      ...cachedPayload,
      logId: historyRecord.id,
      reviewedAt: historyRecord.reviewedAt
    }
  }

  onStatus?.({ stage: 'source-prepare', message: 'Preparing stream review source...', percent: 5 })
  assertNotAborted(signal)
  const transcriptResult = await resolveTranscript({
    source: normalizedSource,
    fetchTranscript,
    onStatus
  })

  onStatus?.({ stage: 'packet-build', message: 'Building local analysis packet...', percent: 42 })
  assertNotAborted(signal)
  const packet = buildAnalysisPacket({
    source: normalizedSource,
    platform: transcriptResult.platform,
    transcript: transcriptResult.transcript,
    transcriptProvider: transcriptResult.transcriptProvider,
    videoId: transcriptResult.videoId,
    title: transcriptResult.title,
    creator: transcriptResult.creator,
    durationSeconds: transcriptResult.durationSeconds
  })

  onStatus?.({ stage: 'llm-review', message: 'Generating coach review and social kit...', percent: 76 })
  assertNotAborted(signal)
  const { rawReview, parsedReview } = await generateStructuredReview({
    packet,
    generateText,
    onStatus
  })
  assertNotAborted(signal)
  const review = normalizeReviewResult(parsedReview, packet.candidateClips)

  const payload = {
    source: normalizedSource,
    platform: transcriptResult.platform,
    provider: normalizeString(provider) || 'default',
    model: normalizeString(model) || 'default',
    transcript: transcriptResult.transcript,
    analysisPacket: packet,
    rawReview,
    review,
    cached: false
  }

  writeStrategyCache(userDataPath, cacheKey, payload)
  const historyRecord = createReviewLogEntry(userDataPath, payload)
  return {
    ...payload,
    logId: historyRecord.id,
    reviewedAt: historyRecord.reviewedAt
  }
}

module.exports = {
  REVIEW_CACHE_VERSION,
  buildAnalysisPacket,
  buildCandidateClips,
  buildRepresentativeExcerpts,
  buildTranscriptMetrics,
  looksLikeYouTubeSource,
  reviewStreamSource
}
