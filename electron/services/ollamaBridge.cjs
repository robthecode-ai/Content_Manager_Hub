async function listInstalledOllamaModels() {
  const response = await fetch('http://127.0.0.1:11434/api/tags')

  if (!response.ok) {
    throw new Error(`Ollama model list failed (${response.status}).`)
  }

  const payload = await response.json()
  const models = Array.isArray(payload?.models) ? payload.models : []

  return models
    .map((item) => item?.name)
    .filter((name) => typeof name === 'string' && name.trim())
    .sort((a, b) => a.localeCompare(b))
}

module.exports = { listInstalledOllamaModels }
