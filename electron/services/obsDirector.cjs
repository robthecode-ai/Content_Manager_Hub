const crypto = require('crypto')
const WebSocket = require('ws')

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
  ws.on('close', () => rejectWaiters(new Error('OBS websocket closed unexpectedly.')))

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
        reject(new Error('Timed out waiting for OBS websocket response.'))
      }, timeoutMs)
      waiters.push(waiter)
    })
  }
}

async function triggerObsLipSync({ password, characterName, speaking, options = {} }) {
  if (!password || typeof password !== 'string' || !password.trim()) {
    return { ok: false, message: 'OBS password is not configured.' }
  }

  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : '127.0.0.1'
  const port = Number.isInteger(options.port) ? options.port : 4455
  const timeoutMs = Number.isInteger(options.timeoutMs) ? options.timeoutMs : 1500
  const address = `ws://${host}:${port}`
  const eventName = speaking ? 'start_lip_sync' : 'stop_lip_sync'
  const requestId = `pakkie-${Date.now()}-${Math.floor(Math.random() * 10000)}`

  let socket
  try {
    const connection = await new Promise((resolve, reject) => {
      const ws = new WebSocket(address)
      const pullMessage = createMessagePuller(ws)
      const timeout = setTimeout(() => {
        ws.terminate()
        reject(new Error('Connection timeout'))
      }, timeoutMs)

      ws.once('open', () => {
        clearTimeout(timeout)
        resolve({ ws, pullMessage })
      })
      ws.once('error', (error) => {
        clearTimeout(timeout)
        reject(error)
      })
    })

    socket = connection.ws
    const pullMessage = connection.pullMessage

    const hello = JSON.parse(await pullMessage(timeoutMs))
    if (hello.op !== 0 || !hello.d) {
      throw new Error('Unexpected hello payload from OBS websocket.')
    }

    const identify = {
      op: 1,
      d: { rpcVersion: 1 }
    }
    if (hello.d.authentication?.salt && hello.d.authentication?.challenge) {
      identify.d.authentication = deriveObsAuthentication({
        password: password.trim(),
        salt: hello.d.authentication.salt,
        challenge: hello.d.authentication.challenge
      })
    }

    socket.send(JSON.stringify(identify))
    const identified = JSON.parse(await pullMessage(timeoutMs))
    if (identified.op !== 2) {
      throw new Error(`OBS identify failed (op ${identified.op}).`)
    }

    socket.send(
      JSON.stringify({
        op: 6,
        d: {
          requestType: 'BroadcastCustomEvent',
          requestId,
          requestData: {
            eventData: {
              action: eventName,
              characterName: characterName && characterName.trim() ? characterName.trim() : 'Co-Streamer',
              source: 'pakkie-director'
            }
          }
        }
      })
    )

    const response = JSON.parse(await pullMessage(timeoutMs))
    const requestStatus = response?.d?.requestStatus
    if (response.op === 7 && requestStatus?.result === true) {
      socket.close()
      return { ok: true, message: `OBS event sent: ${eventName}` }
    }

    const comment = requestStatus?.comment ? ` ${requestStatus.comment}` : ''
    socket.close()
    return {
      ok: false,
      message: `OBS request rejected for ${eventName}.${comment}`.trim()
    }
  } catch (error) {
    if (socket) {
      socket.terminate()
    }
    return {
      ok: false,
      message: `OBS lip-sync trigger failed at ${host}:${port} (${error.message}).`
    }
  }
}

module.exports = { triggerObsLipSync }
