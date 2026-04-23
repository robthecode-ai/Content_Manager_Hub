const crypto = require('crypto')
const WebSocket = require('ws')

async function validateGoogleKey(value) {
  if (!value) {
    return { ok: false, message: 'Google key is empty.' }
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(value)}`
  )

  if (!response.ok) {
    const body = await response.text()
    return { ok: false, message: `Google key invalid (${response.status}): ${body}` }
  }

  return { ok: true, message: 'Google key is valid and can access model listing.' }
}

async function validateOpenRouterKey(value) {
  if (!value) {
    return { ok: false, message: 'OpenRouter key is empty.' }
  }

  const response = await fetch('https://openrouter.ai/api/v1/key', {
    headers: { Authorization: `Bearer ${value}` }
  })

  if (!response.ok) {
    const body = await response.text()
    return { ok: false, message: `OpenRouter key invalid (${response.status}): ${body}` }
  }

  return { ok: true, message: 'OpenRouter key is valid.' }
}

function deriveObsAuthentication({ password, salt, challenge }) {
  const secret = crypto
    .createHash('sha256')
    .update(`${password}${salt}`, 'utf8')
    .digest('base64')

  return crypto
    .createHash('sha256')
    .update(`${secret}${challenge}`, 'utf8')
    .digest('base64')
}

function createMessagePuller(ws) {
  const queue = []
  const waiters = []

  function rejectWaiters(error) {
    while (waiters.length) {
      const waiter = waiters.shift()
      clearTimeout(waiter.timeout)
      waiter.reject(error)
    }
  }

  ws.on('message', (raw) => {
    const message = raw.toString()
    const waiter = waiters.shift()
    if (waiter) {
      clearTimeout(waiter.timeout)
      waiter.resolve(message)
      return
    }
    queue.push(message)
  })

  ws.on('error', (error) => rejectWaiters(error))
  ws.on('close', () => rejectWaiters(new Error('OBS websocket closed before handshake completed.')))

  return (timeoutMs) => {
    if (queue.length > 0) {
      return Promise.resolve(queue.shift())
    }

    return new Promise((resolve, reject) => {
      const waiter = { resolve, reject, timeout: null }
      waiter.timeout = setTimeout(() => {
        const index = waiters.indexOf(waiter)
        if (index !== -1) {
          waiters.splice(index, 1)
        }
        reject(new Error('Handshake timed out waiting for obs-websocket response.'))
      }, timeoutMs)
      waiters.push(waiter)
    })
  }
}

async function validateObsCredential(value, options = {}) {
  if (!value) {
    return { ok: false, message: 'OBS WebSocket password is empty.' }
  }

  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : '127.0.0.1'
  const port = Number.isInteger(options.port) ? options.port : 4455
  const timeoutMs = Number.isInteger(options.timeoutMs) ? options.timeoutMs : 1200
  const address = `ws://${host}:${port}`

  try {
    const ws = await new Promise((resolve, reject) => {
      const socket = new WebSocket(address)
      const pullMessage = createMessagePuller(socket)
      const timeout = setTimeout(() => {
        socket.terminate()
        reject(new Error('Connection timeout'))
      }, timeoutMs)

      socket.once('open', () => {
        clearTimeout(timeout)
        resolve({ socket, pullMessage })
      })
      socket.once('error', (error) => {
        clearTimeout(timeout)
        reject(error)
      })
    })

    const pullMessage = ws.pullMessage
    const socket = ws.socket

    try {
      const helloRaw = await pullMessage(timeoutMs)
      const hello = JSON.parse(helloRaw)

      if (hello.op !== 0 || !hello.d) {
        throw new Error('Unexpected hello payload from obs-websocket.')
      }

      const identify = {
        op: 1,
        d: { rpcVersion: 1 }
      }
      if (hello.d.authentication?.salt && hello.d.authentication?.challenge) {
        identify.d.authentication = deriveObsAuthentication({
          password: value,
          salt: hello.d.authentication.salt,
          challenge: hello.d.authentication.challenge
        })
      }

      socket.send(JSON.stringify(identify))
      const identifiedRaw = await pullMessage(timeoutMs)
      const identified = JSON.parse(identifiedRaw)

      if (identified.op === 2) {
        socket.close()
        return {
          ok: true,
          message: `OBS websocket auth succeeded at ${host}:${port}.`
        }
      }

      if (identified.op === 7) {
        socket.close()
        return {
          ok: false,
          message: `OBS websocket auth failed at ${host}:${port} (code ${identified.d?.code ?? 'unknown'}).`
        }
      }

      socket.close()
      return {
        ok: false,
        message: `OBS websocket returned unexpected identify response (op ${identified.op}).`
      }
    } catch (error) {
      socket.terminate()
      throw error
    }
  } catch (error) {
    return {
      ok: false,
      message: `OBS websocket handshake failed at ${host}:${port} (${error.message}).`
    }
  }
}

async function validateCredential({ key, value, options }) {
  if (key === 'googleAiStudioKey') {
    return validateGoogleKey(value)
  }
  if (key === 'openRouterKey') {
    return validateOpenRouterKey(value)
  }
  if (key === 'obsWebSocketPassword') {
    return validateObsCredential(value, options)
  }

  return { ok: false, message: 'Unknown credential key.' }
}

module.exports = { validateCredential }
