const { generateGeminiText } = require('./geminiBridge.cjs')

function normalizeOpenRouterText(content) {
  if (typeof content === 'string') {
    return content.trim()
  }
  if (Array.isArray(content)) {
    return content
      .map((item) => {
        if (typeof item === 'string') {
          return item
        }
        if (item?.type === 'text' && typeof item?.text === 'string') {
          return item.text
        }
        return ''
      })
      .join('\n')
      .trim()
  }
  return ''
}

async function generateOpenRouterText({ apiKey, model, prompt, signal }) {
  if (!apiKey || typeof apiKey !== 'string') {
    throw new Error('OpenRouter API key is required for this character lane.')
  }

  const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    signal,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: model || 'openrouter/free',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.6
    })
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`OpenRouter request failed (${response.status}): ${body}`)
  }

  const data = await response.json()
  const text = normalizeOpenRouterText(data?.choices?.[0]?.message?.content)
  if (!text) {
    throw new Error('OpenRouter response did not contain text output.')
  }
  return text
}

async function generateOllamaText({ model, prompt, signal }) {
  if (!model || typeof model !== 'string') {
    throw new Error('An Ollama model is required for this character lane.')
  }

  const response = await fetch('http://127.0.0.1:11434/api/generate', {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt,
      stream: false
    })
  })

  if (!response.ok) {
    const body = await response.text()
    throw new Error(`Ollama request failed (${response.status}): ${body}`)
  }

  const data = await response.json()
  const text = typeof data?.response === 'string' ? data.response.trim() : ''
  if (!text) {
    throw new Error('Ollama response did not contain text output.')
  }
  return text
}

async function generateCharacterText({
  provider,
  model,
  prompt,
  googleApiKey,
  openRouterKey,
  signal
}) {
  if (provider === 'openrouter-free' || provider === 'openrouter-custom') {
    return generateOpenRouterText({ apiKey: openRouterKey, model, prompt, signal })
  }
  if (provider === 'ollama') {
    return generateOllamaText({ model, prompt, signal })
  }
  return generateGeminiText({ apiKey: googleApiKey, prompt, model, signal })
}

module.exports = { generateCharacterText, generateOpenRouterText, generateOllamaText }
