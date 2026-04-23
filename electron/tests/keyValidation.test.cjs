const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('crypto')
const { WebSocketServer } = require('ws')
const { validateCredential } = require('../services/keyValidation.cjs')

function deriveAuth(password, salt, challenge) {
  const secret = crypto.createHash('sha256').update(`${password}${salt}`, 'utf8').digest('base64')
  return crypto.createHash('sha256').update(`${secret}${challenge}`, 'utf8').digest('base64')
}

function startObsServer({ password }) {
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
      const message = JSON.parse(raw.toString())
      const expected = deriveAuth(password, salt, challenge)
      if (message.op === 1 && message.d?.authentication === expected) {
        socket.send(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } }))
      } else {
        socket.send(JSON.stringify({ op: 7, d: { code: 4009 } }))
      }
      socket.close()
    })
  })

  return server
}

test('obs validation succeeds with real websocket auth handshake', async () => {
  const server = startObsServer({ password: 'correct-pass' })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 4455

  try {
    const result = await validateCredential({
      key: 'obsWebSocketPassword',
      value: 'correct-pass',
      options: { host: '127.0.0.1', port, timeoutMs: 2000 }
    })

    assert.equal(result.ok, true)
    assert.match(result.message, /auth succeeded/)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('obs validation fails when password is wrong', async () => {
  const server = startObsServer({ password: 'correct-pass' })
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 4455

  try {
    const result = await validateCredential({
      key: 'obsWebSocketPassword',
      value: 'wrong-pass',
      options: { host: '127.0.0.1', port, timeoutMs: 2000 }
    })

    assert.equal(result.ok, false)
    assert.match(result.message, /auth failed/)
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
