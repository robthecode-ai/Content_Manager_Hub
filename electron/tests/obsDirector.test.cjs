const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const { WebSocketServer } = require('ws')
const { triggerObsLipSync } = require('../services/obsDirector.cjs')

function deriveAuth(password, salt, challenge) {
  const secret = crypto.createHash('sha256').update(`${password}${salt}`, 'utf8').digest('base64')
  return crypto.createHash('sha256').update(`${secret}${challenge}`, 'utf8').digest('base64')
}

function startObsMock({ password, onEvent }) {
  const salt = 'salt-value'
  const challenge = 'challenge-value'
  const server = new WebSocketServer({ port: 0 })

  server.on('connection', (socket) => {
    socket.send(
      JSON.stringify({
        op: 0,
        d: {
          obsWebSocketVersion: '5.4.0',
          rpcVersion: 1,
          authentication: { challenge, salt }
        }
      })
    )

    socket.once('message', (raw) => {
      const identify = JSON.parse(raw.toString())
      const expected = deriveAuth(password, salt, challenge)
      if (identify.op !== 1 || identify.d?.authentication !== expected) {
        socket.send(JSON.stringify({ op: 7, d: { code: 4009 } }))
        socket.close()
        return
      }

      socket.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }))

      socket.once('message', (nextRaw) => {
        const request = JSON.parse(nextRaw.toString())
        onEvent(request)
        socket.send(
          JSON.stringify({
            op: 7,
            d: {
              requestId: request?.d?.requestId || 'id',
              requestType: request?.d?.requestType || 'unknown',
              requestStatus: {
                result: true,
                code: 100
              }
            }
          })
        )
        socket.close()
      })
    })
  })

  return server
}

test('triggerObsLipSync sends start event over OBS websocket', async () => {
  let capturedAction = null
  const server = startObsMock({
    password: 'correct-pass',
    onEvent: (request) => {
      capturedAction = request?.d?.requestData?.eventData?.action || null
    }
  })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 4455

  try {
    const result = await triggerObsLipSync({
      password: 'correct-pass',
      characterName: 'Pakkie',
      speaking: true,
      options: { host: '127.0.0.1', port, timeoutMs: 2000 }
    })
    assert.equal(result.ok, true)
    assert.equal(capturedAction, 'start_lip_sync')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('triggerObsLipSync fails cleanly when password missing', async () => {
  const result = await triggerObsLipSync({
    password: '',
    characterName: 'Pakkie',
    speaking: false
  })
  assert.equal(result.ok, false)
  assert.match(result.message, /not configured/)
})
