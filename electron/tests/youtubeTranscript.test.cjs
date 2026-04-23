const test = require('node:test')
const assert = require('node:assert/strict')
const {
  detectSupportedSource,
  extractTwitchVideoId,
  extractYouTubeVideoId,
  fetchSourceTranscript,
  fetchTwitchTranscript,
  fetchYouTubeTranscript
} = require('../services/youtubeTranscript.cjs')

test('extractYouTubeVideoId supports youtube URL, short URL, and raw id', async () => {
  assert.equal(
    extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'dQw4w9WgXcQ'
  )
  assert.equal(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
  assert.equal(extractYouTubeVideoId('dQw4w9WgXcQ'), 'dQw4w9WgXcQ')
})

test('source detection supports youtube and twitch inputs', async () => {
  assert.deepEqual(detectSupportedSource('dQw4w9WgXcQ'), { platform: 'youtube', value: 'dQw4w9WgXcQ' })
  assert.equal(extractTwitchVideoId('https://www.twitch.tv/videos/123456789'), '123456789')
  assert.deepEqual(detectSupportedSource('https://www.twitch.tv/videos/123456789'), {
    platform: 'twitch',
    value: 'https://www.twitch.tv/videos/123456789'
  })
})

test('fetchYouTubeTranscript returns normalized text and segments', async () => {
  const transcript = await fetchYouTubeTranscript('dQw4w9WgXcQ', {
    transcriptFetcher: async () => [
      { text: 'hello', offset: 1000, duration: 1200 },
      { text: 'world', offset: 2500, duration: 1000 }
    ],
    localTranscriber: async () => []
  })

  assert.equal(transcript.videoId, 'dQw4w9WgXcQ')
  assert.equal(transcript.text, 'hello world')
  assert.equal(transcript.segments.length, 2)
  assert.equal(transcript.segments[0].startMs, 1000)
  assert.equal(transcript.segments[0].endMs, 2200)
  assert.equal(transcript.provider, 'youtube-transcript')
})

test('fetchYouTubeTranscript falls back to local whisper when provider fails', async () => {
  const transcript = await fetchYouTubeTranscript('dQw4w9WgXcQ', {
    transcriptFetcher: async () => {
      throw new Error('disabled')
    },
    localTranscriber: async () => [{ text: 'fallback', offset: 200, duration: 600 }]
  })

  assert.equal(transcript.videoId, 'dQw4w9WgXcQ')
  assert.equal(transcript.text, 'fallback')
  assert.equal(transcript.segments.length, 1)
  assert.equal(transcript.provider, 'local-whisper')
})

test('fetchTwitchTranscript uses local whisper and returns twitch metadata', async () => {
  const transcript = await fetchTwitchTranscript('https://www.twitch.tv/videos/123456789', {
    metadataFetcher: async () => ({
      id: '123456789',
      title: 'Night stream',
      durationSeconds: 3600,
      uploader: 'Pakkie'
    }),
    localTranscriber: async () => [{ text: 'twitch fallback', offset: 200, duration: 600 }]
  })

  assert.equal(transcript.videoId, '123456789')
  assert.equal(transcript.title, 'Night stream')
  assert.equal(transcript.creator, 'Pakkie')
  assert.equal(transcript.durationSeconds, 3600)
  assert.equal(transcript.text, 'twitch fallback')
  assert.equal(transcript.platform, 'twitch')
  assert.equal(transcript.provider, 'local-whisper')
})

test('fetchSourceTranscript routes twitch and youtube inputs correctly', async () => {
  const twitchTranscript = await fetchSourceTranscript('https://www.twitch.tv/videos/123456789', {
    metadataFetcher: async () => ({
      id: '123456789',
      title: 'Night stream',
      durationSeconds: 1800,
      uploader: 'Pakkie'
    }),
    localTranscriber: async () => [{ text: 'hello', offset: 0, duration: 500 }]
  })

  const youtubeTranscript = await fetchSourceTranscript('dQw4w9WgXcQ', {
    transcriptFetcher: async () => [{ text: 'world', offset: 0, duration: 500 }],
    localTranscriber: async () => []
  })

  assert.equal(twitchTranscript.platform, 'twitch')
  assert.equal(youtubeTranscript.platform, 'youtube')
})

test('fetchYouTubeTranscript throws user-friendly errors', async () => {
  await assert.rejects(
    () =>
      fetchYouTubeTranscript('not-a-valid-url', {
        transcriptFetcher: async () => []
      }),
    /Invalid YouTube URL or video ID/
  )

  await assert.rejects(
    () =>
      fetchYouTubeTranscript('dQw4w9WgXcQ', {
        transcriptFetcher: async () => {
          throw new Error('disabled')
        },
        localTranscriber: async () => {
          throw new Error('whisper missing')
        }
      }),
    /local Whisper fallback/
  )

  await assert.rejects(
    () =>
      fetchTwitchTranscript('https://www.twitch.tv/pakkie', {
        localTranscriber: async () => []
      }),
    /Invalid Twitch VOD URL/
  )
})
