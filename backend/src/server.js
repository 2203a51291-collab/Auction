import express from 'express'
import http from 'node:http'
import cors from 'cors'
import dotenv from 'dotenv'
import { Server } from 'socket.io'
import { AuctionManager } from './auctionManager.js'

dotenv.config()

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

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'ipl-auction-backend' })
})

const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    credentials: true,
    methods: ['GET', 'POST']
  }
})

const manager = new AuctionManager(io)

io.on('connection', (socket) => {
  socket.on('createRoom', ({ user, teamName }, callback = () => {}) => {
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

  socket.on('joinRoom', ({ roomId, user, teamName }, callback = () => {}) => {
    if (!user?.userId || !roomId) {
      callback({ ok: false, error: 'Missing roomId or user' })
      return
    }

    const result = manager.joinRoom({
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

  socket.on('reconnectUser', ({ roomId, userId }, callback = () => {}) => {
    const normalizedRoomId = String(roomId || '').toUpperCase()

    if (!normalizedRoomId || !userId) {
      callback({ ok: false, error: 'Missing roomId or userId' })
      return
    }

    const result = manager.reconnectUser({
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

  socket.on('startAuction', ({ roomId, userId, config }, callback = () => {}) => {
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

  socket.on('placeBid', ({ roomId, userId, amount }, callback = () => {}) => {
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

  socket.on('pauseAuction', ({ roomId, userId }, callback = () => {}) => {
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

  socket.on('resumeAuction', ({ roomId, userId }, callback = () => {}) => {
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

  socket.on('setReauctionOption', ({ roomId, userId, enabled }, callback = () => {}) => {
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
  })

  socket.on('skipPlayer', ({ roomId, userId }, callback = () => {}) => {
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

  socket.on('disconnect', () => {
    manager.disconnectSocket(socket.id)
  })
})

const port = Number(process.env.PORT) || 4000

server.listen(port, () => {
  console.log(`Backend server running on port ${port}`)
})
