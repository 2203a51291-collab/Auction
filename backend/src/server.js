import express from 'express'
import http from 'node:http'
import cors from 'cors'
import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Server } from 'socket.io'
import { AuctionManager } from './auctionManager.js'
import { db } from './db.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '../.env') })

const app = express()
const server = http.createServer(app)

const defaultOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173']
const envOrigins = [process.env.FRONTEND_URL || '', process.env.FRONTEND_URLS || '']
  .join(',')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)

const allowedOrigins = new Set([...defaultOrigins, ...envOrigins])

function isAllowedOrigin(origin) {
  if (!origin) return true
  if (allowedOrigins.has(origin)) return true
  if (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true
  if (/^http:\/\/192\.168\.\d+\.\d+(?::\d+)?$/i.test(origin)) return true
  if (/^https:\/\/[a-z0-9-]+\.ngrok-free\.(app|dev)$/i.test(origin)) return true
  return false
}

function corsOrigin(origin, callback) {
  if (isAllowedOrigin(origin)) {
    callback(null, true)
    return
  }

  callback(new Error('Origin not allowed by CORS'))
}

app.use(cors({ origin: corsOrigin, credentials: true }))
app.use(express.json())

app.get('/health', async (_req, res) => {
  try {
    const stats = await db.getAuctionStats()
    res.json({
      ok: true,
      service: 'ipl-auction-backend',
      database: db.provider,
      stats
    })
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message })
  }
})

app.get('/auction-options', async (_req, res) => {
  try {
    const options = await manager.getDashboardAuctionOptions(3)
    res.json({ ok: true, ...options })
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message })
  }
})

const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST']
  }
})

function guardedSocketHandler(socket, eventName, handler) {
  return async (...args) => {
    const ack = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null

    try {
      await handler(...args)
    } catch (error) {
      console.error(`Socket handler failed [${eventName}] socket=${socket.id}:`, error)
      if (ack) {
        ack({ ok: false, error: 'Temporary server issue. Please retry.' })
      }
    }
  }
}

const manager = new AuctionManager(io)

io.on('connection', (socket) => {
  socket.on(
    'createRoom',
    guardedSocketHandler(socket, 'createRoom', ({ user, teamName }, callback = () => {}) => {
    if (!user?.userId) {
      callback({ ok: false, error: 'Invalid user payload' })
      return
    }

    const roomId = manager.createRoom({
      user: { ...user, socketId: socket.id },
      teamName
    })

    socket.join(roomId)
    manager.broadcastRoomState(roomId)
    callback({ ok: true, roomId })
    })
  )

  socket.on(
    'joinRoom',
    guardedSocketHandler(socket, 'joinRoom', async ({ roomId, user, teamName }, callback = () => {}) => {
    if (!user?.userId || !roomId) {
      callback({ ok: false, error: 'Missing roomId or user' })
      return
    }

    const result = await manager.joinRoom({
      roomId: String(roomId).toUpperCase(),
      user: { ...user, socketId: socket.id },
      teamName
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    socket.join(String(roomId).toUpperCase())
    manager.broadcastRoomState(String(roomId).toUpperCase())
    callback({ ok: true })
    })
  )

  socket.on(
    'reconnectUser',
    guardedSocketHandler(socket, 'reconnectUser', async ({ roomId, userId }, callback = () => {}) => {
    const normalizedRoomId = String(roomId || '').toUpperCase()

    if (!normalizedRoomId || !userId) {
      callback({ ok: false, error: 'Missing roomId or userId' })
      return
    }

    const result = await manager.reconnectUser({
      roomId: normalizedRoomId,
      userId,
      socketId: socket.id
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    socket.join(normalizedRoomId)
    manager.broadcastRoomState(normalizedRoomId)
    callback({ ok: true })
    })
  )

  socket.on(
    'startAuction',
    guardedSocketHandler(socket, 'startAuction', ({ roomId, userId, config }, callback = () => {}) => {
    const result = manager.startAuction({
      roomId: String(roomId || '').toUpperCase(),
      userId,
      config
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'placeBid',
    guardedSocketHandler(socket, 'placeBid', ({ roomId, userId, amount }, callback = () => {}) => {
    const result = manager.placeBid({
      roomId: String(roomId || '').toUpperCase(),
      userId,
      amount
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'pauseAuction',
    guardedSocketHandler(socket, 'pauseAuction', ({ roomId, userId }, callback = () => {}) => {
    const result = manager.pauseAuction({
      roomId: String(roomId || '').toUpperCase(),
      userId
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'resumeAuction',
    guardedSocketHandler(socket, 'resumeAuction', ({ roomId, userId }, callback = () => {}) => {
    const result = manager.resumeAuction({
      roomId: String(roomId || '').toUpperCase(),
      userId
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'setReauctionOption',
    guardedSocketHandler(
      socket,
      'setReauctionOption',
      ({ roomId, userId, enabled }, callback = () => {}) => {
    const result = manager.setReauctionOption({
      roomId: String(roomId || '').toUpperCase(),
      userId,
      enabled
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
      }
    )
  )

  socket.on(
    'skipPlayer',
    guardedSocketHandler(socket, 'skipPlayer', ({ roomId, userId }, callback = () => {}) => {
    const result = manager.skipCurrentPlayer({
      roomId: String(roomId || '').toUpperCase(),
      userId
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'completeAuction',
    guardedSocketHandler(socket, 'completeAuction', ({ roomId, userId }, callback = () => {}) => {
    const result = manager.completeAuction({
      roomId: String(roomId || '').toUpperCase(),
      userId
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'leaveRoom',
    guardedSocketHandler(socket, 'leaveRoom', ({ roomId, userId }, callback = () => {}) => {
    const normalizedRoomId = String(roomId || '').toUpperCase()

    if (!normalizedRoomId || !userId) {
      callback({ ok: false, error: 'Missing roomId or userId' })
      return
    }

    const result = manager.leaveRoom({
      roomId: normalizedRoomId,
      userId,
      socketId: socket.id
    })

    if (result.error) {
      callback({ ok: false, error: result.error })
      return
    }

    socket.leave(normalizedRoomId)
    if (!result.roomClosed) {
      manager.broadcastRoomState(normalizedRoomId)
    }

    callback({ ok: true })
    })
  )

  socket.on(
    'disconnect',
    guardedSocketHandler(socket, 'disconnect', () => {
    manager.disconnectSocket(socket.id)
    })
  )
})

const port = Number(process.env.PORT) || 4000

server.listen(port, () => {
  console.log(`Backend server running on port ${port}`)
})

let shuttingDown = false

async function shutdown(signal) {
  if (shuttingDown) return
  shuttingDown = true

  console.log(`${signal} received, shutting down gracefully...`)

  // Force exit if some connection refuses to close.
  const forceExitTimer = setTimeout(() => {
    console.warn('Forced exit after shutdown timeout')
    process.exit(1)
  }, 5000)

  try {
    manager.destroy()

    await new Promise((resolve) => {
      io.close(() => resolve())
    })

    await new Promise((resolve) => {
      server.close(() => resolve())
    })

    await db.close()
    clearTimeout(forceExitTimer)
    console.log('Server and database closed')
    process.exit(0)
  } catch (error) {
    clearTimeout(forceExitTimer)
    console.error('Shutdown failed:', error)
    process.exit(1)
  }
}

process.once('SIGTERM', () => {
  shutdown('SIGTERM')
})

process.once('SIGINT', () => {
  shutdown('SIGINT')
})

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason)
})

process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error)
})
