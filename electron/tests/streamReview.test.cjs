const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const {
  buildAnalysisPacket,
  buildTranscriptMetrics,
  looksLikeYouTubeSource,
  reviewStreamSource
} = require('../services/streamReview.cjs')

test('source detectors recognize youtube and twitch links', () => {
  assert.equal(looksLikeYouTubeSource('https://youtu.be/dQw4w9WgXcQ'), true)
  assert.equal(looksLikeYouTubeSource('dQw4w9WgXcQ'), true)
})

test('buildTranscriptMetrics summarizes pacing-relevant values', () => {
  const metrics = buildTranscriptMetrics({
    text: 'hello chat? wow! haha let me know what you think!',
    segments: [
      { text: 'hello chat?', startMs: 0, endMs: 1500 },
      { text: 'wow!', startMs: 3500, endMs: 4300 },
      { text: 'haha let me know what you think!', startMs: 6000, endMs: 8400 }
    ]
  })

  assert.equal(metrics.wordCount, 10)
  assert.equal(metrics.segmentCount, 3)
  assert.equal(metrics.longestSilenceMs, 2000)
  assert.equal(metrics.questionCount, 1)
  assert.equal(metrics.exclamationCount, 2)
  assert.equal(metrics.laughterMentions, 1)
  assert.equal(metrics.chatPromptMentions, 2)
})

test('buildAnalysisPacket creates excerpts and candidate clips from transcript segments', () => {
  const packet = buildAnalysisPacket({
    source: 'notes',
    platform: 'notes',
    transcriptProvider: 'manual-notes',
    transcript: {
      text: 'wow chat that was huge',
      segments: [
        { text: 'wow chat that was huge!', startMs: 1000, endMs: 2200 },
        { text: 'no way we hit that clip.', startMs: 6000, endMs: 7600 },
        { text: 'let me know in chat if we run it back?', startMs: 12000, endMs: 14500 }
      ]
    }
  })

  assert.equal(packet.platform, 'notes')
  assert.ok(packet.representativeExcerpts.length >= 1)
  assert.ok(packet.candidateClips.length >= 1)
  assert.equal(packet.metrics.segmentCount, 3)
})

test('reviewStreamSource caches completed reviews and avoids duplicate model calls', async () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-review-'))
  let generateCalls = 0

  const fetchTranscript = async () => ({
    text: 'opening energy was strong. wow chat that was huge! let me know if we clip that.',
    segments: [
      { text: 'opening energy was strong.', startMs: 0, endMs: 1800 },
      { text: 'wow chat that was huge!', startMs: 5000, endMs: 7200 },
      { text: 'let me know if we clip that.', startMs: 10000, endMs: 12300 }
    ],
    provider: 'youtube-transcript'
  })

  const generateText = async () => {
    generateCalls += 1
    return JSON.stringify({
      coach: {
        overview: 'The stream opened with energy and clear audience prompts.',
        strengths: ['Strong opening line', 'Audience callouts were clear'],
        pacing: ['Mid-stream pacing still needs more peaks'],
        engagement: ['Directly ask chat for choices more often'],
        actionItems: ['Add a stronger challenge in the first 5 minutes']
      },
      nextStream: {
        diagnosis: 'The concept is close but needs clearer stakes.',
        formatIdeas: ['Add a challenge modifier', 'Use chat-voted punishments'],
        experiments: ['Try a shorter challenge block']
      },
      socialKit: {
        xPosts: ['Post 1', 'Post 2', 'Post 3'],
        shortHooks: ['Hook 1', 'Hook 2'],
        clipTitles: ['Clip 1', 'Clip 2', 'Clip 3'],
        youtubeTitle: 'YouTube Title',
        thumbnailAngle: 'Big reaction frame'
      },
      suggestedClips: [{ startMs: 0, endMs: 12000, title: 'Big opener', reason: 'Strong opening energy' }]
    })
  }

  const first = await reviewStreamSource({
    source: 'https://youtu.be/dQw4w9WgXcQ',
    userDataPath,
    fetchTranscript,
    generateText,
    provider: 'google-ai-studio',
    model: 'gemini-3.1-flash-lite-preview'
  })

  const second = await reviewStreamSource({
    source: 'https://youtu.be/dQw4w9WgXcQ',
    userDataPath,
    fetchTranscript,
    generateText,
    provider: 'google-ai-studio',
    model: 'gemini-3.1-flash-lite-preview'
  })

  assert.equal(generateCalls, 1)
  assert.equal(first.cached, false)
  assert.equal(second.cached, true)
  assert.match(first.logId, /^\d+-[a-f0-9]+$/)
  assert.match(second.logId, /^\d+-[a-f0-9]+$/)
  assert.equal(second.review.socialKit.youtubeTitle, 'YouTube Title')
})

test('reviewStreamSource repairs malformed model output with a second pass', async () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-review-'))
  let callCount = 0

  const result = await reviewStreamSource({
    source: 'notes about a stream',
    userDataPath,
    fetchTranscript: async () => ({ text: '', segments: [] }),
    generateText: async () => {
      callCount += 1
      if (callCount === 1) {
        return 'Here you go:\n{"coach":{"overview":"Good energy", "strengths":["Strong opener"]}\n'
      }
      return JSON.stringify({
        coach: {
          overview: 'Good energy overall.',
          strengths: ['Strong opener', 'Clear reactions'],
          pacing: ['Middle section slowed down'],
          engagement: ['Ask chat to choose between runs'],
          actionItems: ['Start the challenge faster']
        },
        nextStream: {
          diagnosis: 'The concept has energy but needs tighter stakes.',
          formatIdeas: ['Blindfold challenge', 'Chat-voted penalties'],
          experiments: ['Add a timed challenge block']
        },
        socialKit: {
          xPosts: ['Post 1', 'Post 2', 'Post 3'],
          shortHooks: ['Hook 1', 'Hook 2'],
          clipTitles: ['Clip 1', 'Clip 2', 'Clip 3'],
          youtubeTitle: 'YT title',
          thumbnailAngle: 'Big reaction'
        },
        suggestedClips: [{ startMs: 0, endMs: 9000, title: 'Strong opener', reason: 'Immediate energy' }]
      })
    },
    provider: 'google-ai-studio',
    model: 'gemini-3.1-flash-lite-preview'
  })

  assert.equal(callCount, 2)
  assert.equal(result.review.coach.overview, 'Good energy overall.')
  assert.equal(result.review.socialKit.youtubeTitle, 'YT title')
})

test('reviewStreamSource supports twitch transcripts through the shared review path', async () => {
  const userDataPath = fs.mkdtempSync(path.join(os.tmpdir(), 'pakkie-review-'))
  let fetchCalls = 0

  const result = await reviewStreamSource({
    source: 'https://www.twitch.tv/videos/123456789',
    userDataPath,
    fetchTranscript: async () => {
      fetchCalls += 1
      return {
        videoId: '123456789',
        title: 'Night stream',
        creator: 'Pakkie',
        durationSeconds: 3600,
        text: 'chat that was huge wow',
        segments: [{ text: 'chat that was huge wow!', startMs: 1000, endMs: 2400 }],
        provider: 'local-whisper',
        platform: 'twitch'
      }
    },
    generateText: async () =>
      JSON.stringify({
        coach: {
          overview: 'Strong reaction moments are present.',
          strengths: ['Visible hype'],
          pacing: ['Need more peaks'],
          engagement: ['Ask chat to vote more'],
          actionItems: ['Open with a challenge']
        },
        nextStream: {
          diagnosis: 'Format has energy but needs stronger stakes.',
          formatIdeas: ['Challenge run'],
          experiments: ['Chat punishments']
        },
        socialKit: {
          xPosts: ['Post 1', 'Post 2', 'Post 3'],
          shortHooks: ['Hook 1', 'Hook 2'],
          clipTitles: ['Clip 1', 'Clip 2', 'Clip 3'],
          youtubeTitle: 'YT title',
          thumbnailAngle: 'Shock face'
        },
        suggestedClips: [{ startMs: 1000, endMs: 14000, title: 'Big reaction', reason: 'Energy spike' }]
      }),
    provider: 'google-ai-studio',
    model: 'gemini-3.1-flash-lite-preview'
  })

  assert.equal(fetchCalls, 1)
  assert.equal(result.platform, 'twitch')
  assert.equal(result.analysisPacket.title, 'Night stream')
  assert.equal(result.review.socialKit.youtubeTitle, 'YT title')
})
