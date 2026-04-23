const test = require('node:test')
const assert = require('node:assert/strict')

const originalFetch = global.fetch
const originalRetryDelay = process.env.GEMINI_RETRY_DELAY_MS

function loadGeminiBridge() {
  delete require.cache[require.resolve('../services/geminiBridge.cjs')]
  return require('../services/geminiBridge.cjs')
}

test('gemini bridge validates input requirements', async () => {
  const { generateGeminiText } = loadGeminiBridge()
  await assert.rejects(() => generateGeminiText({ apiKey: '', prompt: 'x' }), /API key is required/)
  await assert.rejects(() => generateGeminiText({ apiKey: 'k', prompt: '' }), /Prompt is required/)
})

test('gemini bridge returns candidate text when request succeeds', async () => {
  const { generateGeminiText } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: 'Line one' }, { text: 'Line two' }]
          }
        }
      ]
    })
  })

  const output = await generateGeminiText({ apiKey: 'key', prompt: 'hello' })
  assert.equal(output, 'Line one\nLine two')
})

test('gemini bridge throws with response detail when request fails', async () => {
  const { generateGeminiText } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: false,
    status: 401,
    text: async () => 'Unauthorized'
  })

  await assert.rejects(
    () => generateGeminiText({ apiKey: 'bad', prompt: 'hello' }),
    /Gemini request failed \(401\): Unauthorized/
  )
})

test('gemini bridge retries transient provider overloads before succeeding', async () => {
  process.env.GEMINI_RETRY_DELAY_MS = '1'
  const { generateGeminiText } = loadGeminiBridge()
  let callCount = 0

  global.fetch = async () => {
    callCount += 1
    if (callCount < 3) {
      return {
        ok: false,
        status: 503,
        text: async () => 'High demand'
      }
    }

    return {
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [{ text: 'Recovered output' }]
            }
          }
        ]
      })
    }
  }

  const output = await generateGeminiText({ apiKey: 'key', prompt: 'hello' })
  assert.equal(output, 'Recovered output')
  assert.equal(callCount, 3)
})

test('analyzeForClips returns normalized clip ranges from strict JSON', async () => {
  const { analyzeForClips } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: JSON.stringify([
                  { startMs: 1000, endMs: 7000, title: 'Big play', reason: 'Crowd spike' },
                  { startMs: 9000, endMs: 14000, title: 'Funny fail', reason: 'Comedic moment' }
                ])
              }
            ]
          }
        }
      ]
    })
  })

  const clips = await analyzeForClips({ apiKey: 'key', transcriptText: 'sample transcript' })
  assert.equal(clips.length, 2)
  assert.equal(clips[0].startMs, 1000)
  assert.equal(clips[0].endMs, 7000)
})

test('analyzeForClips parses array when model wraps JSON in extra text', async () => {
  const { analyzeForClips } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: 'Here are moments:\\n[{\"startMs\":0,\"endMs\":5000,\"title\":\"Intro\",\"reason\":\"Opening\"}]\\nDone.'
              }
            ]
          }
        }
      ]
    })
  })

  const clips = await analyzeForClips({ apiKey: 'key', transcriptText: 'sample transcript' })
  assert.equal(clips.length, 1)
  assert.equal(clips[0].title, 'Intro')
})

test('analyzeForClips accepts object wrapper with clips array', async () => {
  const { analyzeForClips } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [
              {
                text: '```json\\n{\"clips\":[{\"startMs\":1200,\"endMs\":6400,\"title\":\"Clutch\",\"reason\":\"Peak excitement\"}]}\\n```'
              }
            ]
          }
        }
      ]
    })
  })

  const clips = await analyzeForClips({ apiKey: 'key', transcriptText: 'sample transcript' })
  assert.equal(clips.length, 1)
  assert.equal(clips[0].startMs, 1200)
  assert.equal(clips[0].endMs, 6400)
})

test('analyzeStreamPerformance returns coaching feedback text', async () => {
  const { analyzeStreamPerformance } = loadGeminiBridge()
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      candidates: [
        {
          content: {
            parts: [{ text: 'Pacing\\n- Strong hooks\\nAudience Engagement\\n- Ask more questions' }]
          }
        }
      ]
    })
  })

  const feedback = await analyzeStreamPerformance({
    apiKey: 'key',
    streamData: 'vod url and notes'
  })
  assert.match(feedback, /Pacing/)
})

test.after(() => {
  global.fetch = originalFetch
  if (originalRetryDelay === undefined) {
    delete process.env.GEMINI_RETRY_DELAY_MS
  } else {
    process.env.GEMINI_RETRY_DELAY_MS = originalRetryDelay
  }
})
