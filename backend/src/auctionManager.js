import fs from 'node:fs'
import path from 'node:path'
import { generateRoomId, shuffleArray, normalizeRole, clampBid } from './utils.js'
import { db } from './db.js'

const RECONNECT_WINDOW_MS = 3 * 60 * 1000
const BID_TIMER_SECONDS = 10
const FOREIGNER_LIMIT = 8
const ROOM_CLEANUP_MS = 5 * 60 * 1000 // Delete ended rooms after 5 minutes
const MAX_TRACKED_ROOMS = 3
const RECOVERY_FLUSH_MS = 5000
const RECOVERY_PRUNE_MS = 60 * 1000
const HISTORY_RETENTION_MS = 2 * 24 * 60 * 60 * 1000

function playerKey(player) {
  return `${player?.name || ''}::${player?.role || ''}`
}

function getIncrementStep(currentBid) {
  if (currentBid < 3) return 0.2
  if (currentBid < 10) return 0.5
  return 1
}

function roundBid(value) {
  return Math.round(value * 100) / 100
}

function getNextBidValue(currentBid, hasBid) {
  if (!hasBid) return roundBid(currentBid)
  return roundBid(currentBid + getIncrementStep(currentBid))
}

function safeReadPlayers() {
  const candidateFiles = ['players.with-images.json', 'players.json'].map((name) =>
    path.resolve(process.cwd(), 'data', name)
  )
  const fallback = [
    {
      name: 'Virat Kohli',
      role: 'Batsman',
      base_price: 10,
      image: 'https://upload.wikimedia.org/wikipedia/commons/8/86/Virat_Kohli.jpg',
      is_foreigner: false
    },
    {
      name: 'Jasprit Bumrah',
      role: 'Bowler',
      base_price: 9,
      image: 'https://upload.wikimedia.org/wikipedia/commons/4/4e/Jasprit_Bumrah.jpg',
      is_foreigner: false
    }
  ]

  try {
    const filePath = candidateFiles.find((candidate) => fs.existsSync(candidate))
    if (!filePath) return fallback

    const raw = fs.readFileSync(filePath, 'utf8')
    const players = JSON.parse(raw)

    if (!Array.isArray(players) || !players.length) {
      return fallback
    }

    return players.map((player) => ({
      ...player,
      role: normalizeRole(player.role),
      base_price: Number(player.base_price) || 1,
      is_foreigner: Boolean(player.is_foreigner)
    }))
  } catch (error) {
    return fallback
  }
}

export class AuctionManager {
  constructor(io) {
    this.io = io
    this.rooms = new Map()
    this.socketIndex = new Map()
    this.playersPool = safeReadPlayers()
    this.cleanupInterval = setInterval(() => this.cleanupEndedRooms(), 30 * 1000) // Run cleanup every 30s
    this.recoveryFlushInterval = setInterval(() => this.flushRecoverableRooms(), RECOVERY_FLUSH_MS)
    this.lastRecoveryPruneAt = 0
  }

  flushRecoverableRooms() {
    const now = Date.now()

    for (const room of this.rooms.values()) {
      if (room.status === 'ended') {
        continue
      }

      const snapshot = this.serializeRoomForRecovery(room)
      db.saveRoomRecovery(snapshot)
    }

    if (now - this.lastRecoveryPruneAt >= RECOVERY_PRUNE_MS) {
      db.pruneRoomRecoveries(10)
      this.lastRecoveryPruneAt = now
    }
  }

  cleanupEndedRooms() {
    const now = Date.now()
    for (const [roomId, room] of this.rooms.entries()) {
      if (room.status === 'ended' && room.endedAt && now - room.endedAt > ROOM_CLEANUP_MS) {
        this.stopTimer(room)
        this.rooms.delete(roomId)
      }
    }
    // Also cleanup old rooms from database (keep for 2 days)
    db.cleanupOldRooms(HISTORY_RETENTION_MS)
  }

  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval)
    }
    if (this.recoveryFlushInterval) {
      clearInterval(this.recoveryFlushInterval)
    }
    // Clean up all remaining rooms
    for (const room of this.rooms.values()) {
      this.stopTimer(room)
    }
    this.rooms.clear()
    this.socketIndex.clear()
  }

  createRoom({ user, teamName }) {
    let roomId = generateRoomId()
    while (this.rooms.has(roomId)) {
      roomId = generateRoomId()
    }

    const normalizedTeam = (teamName || `${user.name} XI`).trim()
    const room = {
      id: roomId,
      hostUserId: user.userId,
      createdAt: Date.now(),
      status: 'lobby',
      config: null,
      users: new Map(),
      teams: new Map(),
      players: [],
      currentPlayerIndex: -1,
      currentPlayer: null,
      highestBid: null,
      highestBidder: null,
      timerRemaining: BID_TIMER_SECONDS,
      isPaused: false,
      auctionRound: 1,
      reauctionDone: false,
      timerInterval: null,
      unsoldPlayers: [],
      soldPlayers: []
    }

    room.users.set(user.userId, {
      ...user,
      teamName: normalizedTeam,
      connected: true,
      socketId: user.socketId,
      disconnectTimeout: null
    })

    room.teams.set(user.userId, this.makeTeamState(normalizedTeam))
    this.rooms.set(roomId, room)
    this.socketIndex.set(user.socketId, { roomId, userId: user.userId })
    this.enforceRoomLimit(roomId)
    db.trimAuctionHistoryToLimit(MAX_TRACKED_ROOMS)

    return roomId
  }

  enforceRoomLimit(preserveRoomId) {
    while (this.rooms.size > MAX_TRACKED_ROOMS) {
      const oldest = Array.from(this.rooms.values())
        .filter((room) => room.id !== preserveRoomId)
        .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0]

      if (!oldest) return
      this.deleteRoomCompletely(oldest.id)
    }
  }

  deleteRoomCompletely(roomId) {
    const room = this.rooms.get(roomId)
    if (room) {
      this.stopTimer(room)

      for (const user of room.users.values()) {
        this.clearDisconnectTimeout(user)
        if (user.socketId) {
          this.socketIndex.delete(user.socketId)
        }
      }

      this.broadcastToRoom(roomId, 'roomClosed', {
        roomId,
        reason: 'Room was removed because only the latest 3 rooms are retained.'
      })

      this.rooms.delete(roomId)
    }

    db.deleteRoomRecovery(roomId)
    db.deleteRoom(roomId)
  }

  serializeRoomForRecovery(room) {
    return {
      id: room.id,
      hostUserId: room.hostUserId,
      createdAt: room.createdAt,
      status: room.status,
      config: room.config,
      users: Array.from(room.users.values()).map((user) => ({
        userId: user.userId,
        name: user.name,
        email: user.email,
        image: user.image,
        teamName: user.teamName,
        connected: Boolean(user.connected)
      })),
      teams: Array.from(room.teams.entries()).map(([userId, team]) => ({
        userId,
        team
      })),
      players: room.players,
      currentPlayerIndex: room.currentPlayerIndex,
      currentPlayer: room.currentPlayer,
      highestBid: room.highestBid,
      highestBidder: room.highestBidder,
      timerRemaining: room.timerRemaining,
      isPaused: room.isPaused,
      auctionRound: room.auctionRound,
      reauctionDone: room.reauctionDone,
      unsoldPlayers: room.unsoldPlayers,
      soldPlayers: room.soldPlayers,
      endedAt: room.endedAt || null
    }
  }

  deserializeRecoveredRoom(snapshot) {
    const room = {
      id: snapshot.id,
      hostUserId: snapshot.hostUserId,
      createdAt: snapshot.createdAt,
      status: snapshot.status,
      config: snapshot.config,
      users: new Map(),
      teams: new Map(),
      players: snapshot.players || [],
      currentPlayerIndex: Number.isFinite(snapshot.currentPlayerIndex) ? snapshot.currentPlayerIndex : -1,
      currentPlayer: snapshot.currentPlayer || null,
      highestBid: snapshot.highestBid || null,
      highestBidder: snapshot.highestBidder || null,
      timerRemaining: Number.isFinite(snapshot.timerRemaining) ? snapshot.timerRemaining : BID_TIMER_SECONDS,
      isPaused: snapshot.status === 'running' ? true : Boolean(snapshot.isPaused),
      auctionRound: snapshot.auctionRound || 1,
      reauctionDone: Boolean(snapshot.reauctionDone),
      timerInterval: null,
      unsoldPlayers: snapshot.unsoldPlayers || [],
      soldPlayers: snapshot.soldPlayers || [],
      endedAt: snapshot.endedAt || null
    }

    for (const user of snapshot.users || []) {
      room.users.set(user.userId, {
        ...user,
        connected: false,
        socketId: null,
        disconnectTimeout: null
      })
    }

    for (const entry of snapshot.teams || []) {
      room.teams.set(entry.userId, entry.team)
    }

    return room
  }

  async restoreRoomFromRecovery(roomId) {
    try {
      const snapshot = await db.getRoomRecovery(roomId)
      if (!snapshot?.id) return null

      const room = this.deserializeRecoveredRoom(snapshot)
      this.rooms.set(roomId, room)
      db.deleteRoomRecovery(roomId)
      return room
    } catch (error) {
      console.error('Failed to restore room from recovery:', error.message)
      return null
    }
  }

  async joinRoom({ roomId, user, teamName }) {
    let room = this.rooms.get(roomId)
    if (!room) {
      room = await this.restoreRoomFromRecovery(roomId)
    }

    if (!room) {
      return { error: 'Room not found' }
    }

    const normalizedTeam = (teamName || `${user.name} XI`).trim()
    const existing = room.users.get(user.userId)

    if (existing && existing.connected) {
      return { error: 'User already connected in this room' }
    }

    if (existing && !existing.connected) {
      this.clearDisconnectTimeout(existing)
      existing.connected = true
      existing.socketId = user.socketId
      existing.teamName = existing.teamName || normalizedTeam
      this.socketIndex.set(user.socketId, { roomId, userId: user.userId })
      return { ok: true }
    }

    if (room.status !== 'lobby') {
      return { error: 'Auction already started' }
    }

    room.users.set(user.userId, {
      ...user,
      teamName: normalizedTeam,
      connected: true,
      socketId: user.socketId,
      disconnectTimeout: null
    })

    room.teams.set(user.userId, this.makeTeamState(normalizedTeam))
    this.socketIndex.set(user.socketId, { roomId, userId: user.userId })

    return { ok: true }
  }

  async reconnectUser({ roomId, userId, socketId }) {
    let room = this.rooms.get(roomId)
    if (!room) {
      room = await this.restoreRoomFromRecovery(roomId)
    }

    if (!room) return { error: 'Room not found' }

    const user = room.users.get(userId)
    if (!user) return { error: 'User not found in room' }

    this.clearDisconnectTimeout(user)
    user.connected = true
    user.socketId = socketId
    this.socketIndex.set(socketId, { roomId, userId })

    return { ok: true }
  }

  disconnectSocket(socketId) {
    const index = this.socketIndex.get(socketId)
    if (!index) return

    const { roomId, userId } = index
    const room = this.rooms.get(roomId)
    this.socketIndex.delete(socketId)

    if (!room) return

    const user = room.users.get(userId)
    if (!user) return

    user.connected = false

    if (user.disconnectTimeout) {
      clearTimeout(user.disconnectTimeout)
    }

    user.disconnectTimeout = setTimeout(() => {
      this.removeUser(roomId, userId)
      this.broadcastRoomState(roomId)
    }, RECONNECT_WINDOW_MS)

    this.broadcastToRoom(roomId, 'userDisconnect', {
      userId,
      name: user.name,
      reconnectWindowMs: RECONNECT_WINDOW_MS
    })
  }

  removeUser(roomId, userId) {
    const room = this.rooms.get(roomId)
    if (!room) return

    const user = room.users.get(userId)
    if (!user) return

    this.clearDisconnectTimeout(user)
    user.connected = false
    user.socketId = null

    if (room.highestBidder === userId) {
      room.highestBidder = null
      room.highestBid = room.currentPlayer ? room.currentPlayer.base_price : null
    }

    const anyConnected = Array.from(room.users.values()).some((participant) => participant.connected)
    if (!anyConnected) {
      this.stopTimer(room)
      if (room.status === 'running') {
        room.isPaused = true
      }

      const snapshot = this.serializeRoomForRecovery(room)
      db.saveRoomRecovery(snapshot)
      db.pruneRoomRecoveries(3)
      this.rooms.delete(roomId)
    }
  }

  leaveRoom({ roomId, userId, socketId }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }

    const user = room.users.get(userId)
    if (!user) return { error: 'User not found in room' }

    this.clearDisconnectTimeout(user)

    if (socketId) {
      this.socketIndex.delete(socketId)
    }
    if (user.socketId) {
      this.socketIndex.delete(user.socketId)
    }

    room.users.delete(userId)
    room.teams.delete(userId)

    if (room.highestBidder === userId) {
      room.highestBidder = null
      room.highestBid = room.currentPlayer ? room.currentPlayer.base_price : null
    }

    if (room.users.size === 0) {
      this.stopTimer(room)

      if (room.status === 'running') {
        room.isPaused = true
        const snapshot = this.serializeRoomForRecovery(room)
        db.saveRoomRecovery(snapshot)
        db.pruneRoomRecoveries(3)
      }

      if (room.status === 'ended' || room.status === 'running') {
        db.saveRoom(room.id, room)
      }

      if (room.status === 'lobby') {
        db.deleteRoomRecovery(roomId)
        db.deleteRoom(roomId)
      }

      this.rooms.delete(roomId)
      return { ok: true, roomClosed: true }
    }

    if (room.hostUserId === userId) {
      room.hostUserId = room.users.keys().next().value
      this.broadcastToRoom(roomId, 'hostChanged', { hostUserId: room.hostUserId })
    }

    this.broadcastToRoom(roomId, 'userLeft', {
      userId,
      name: user.name
    })

    db.saveRoom(room.id, room)
    for (const [teamUserId, team] of room.teams.entries()) {
      db.saveTeam(room.id, teamUserId, team)
    }

    return { ok: true, roomClosed: false }
  }

  startAuction({ roomId, userId, config }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }

    if (room.hostUserId !== userId) {
      return { error: 'Only host can start the auction' }
    }

    if (room.status === 'running') {
      return { error: 'Auction already running' }
    }

    const normalizedConfig = {
      purse: Number(config.purse) || 100,
      maxPlayers: Number(config.maxPlayers) || 15,
      foreignerLimit: FOREIGNER_LIMIT,
      reauctionUnsold: Boolean(config.reauctionUnsold),
      shuffle: Boolean(config.shuffle)
    }

    room.config = normalizedConfig
    room.status = 'running'
    room.players = normalizedConfig.shuffle ? shuffleArray(this.playersPool) : [...this.playersPool]
    room.currentPlayerIndex = -1
    room.currentPlayer = null
    room.soldPlayers = []
    room.unsoldPlayers = []
    room.auctionRound = 1
    room.reauctionDone = false
    room.isPaused = false

    room.teams.forEach((team) => {
      team.purseRemaining = normalizedConfig.purse
      team.maxPlayers = normalizedConfig.maxPlayers
      team.foreignerLimit = normalizedConfig.foreignerLimit
      team.foreignerCount = 0
      team.players = []
      team.roleCount = {
        Batsman: 0,
        Bowler: 0,
        'All-rounder': 0,
        Wicketkeeper: 0
      }
    })

    // Ensure parent auction row exists before team/sold/unsold child table writes.
    db.saveRoom(room.id, room)

    this.moveToNextPlayer(room)
    this.broadcastRoomState(roomId)

    return { ok: true }
  }

  placeBid({ roomId, userId, amount }) {
    const room = this.rooms.get(roomId)
    if (!room || room.status !== 'running') {
      return { error: 'Auction is not active' }
    }

    if (room.isPaused) {
      return { error: 'Auction is paused by host' }
    }

    if (!room.currentPlayer) {
      return { error: 'No active player to bid on' }
    }

    const team = room.teams.get(userId)
    if (!team) return { error: 'Team not found' }

    const hasBid = room.highestBidder != null
    const currentBid = roundBid(hasBid ? room.highestBid : room.currentPlayer.base_price)
    const expectedBid = getNextBidValue(currentBid, hasBid)
    const bidAmount = amount == null ? expectedBid : clampBid(amount)

    if (!bidAmount) return { error: 'Invalid bid amount' }

    if (amount != null && roundBid(bidAmount) !== expectedBid) {
      return { error: `Bid must follow step rule. Next allowed bid is ${expectedBid} Cr` }
    }

    const validation = this.validateBid({ room, userId, amount: bidAmount })
    if (!validation.ok) {
      return { error: validation.error }
    }

    room.highestBid = bidAmount
    room.highestBidder = userId
    room.timerRemaining = BID_TIMER_SECONDS

    this.broadcastToRoom(roomId, 'bidUpdate', {
      highestBid: room.highestBid,
      highestBidder: room.highestBidder,
      highestBidderTeam: team.teamName,
      timerRemaining: room.timerRemaining
    })

    this.broadcastRoomState(roomId)
    return { ok: true }
  }

  validateBid({ room, userId, amount }) {
    const team = room.teams.get(userId)

    if (!team) {
      return { ok: false, error: 'Team not found' }
    }

    if (room.highestBidder && room.highestBidder === userId) {
      return { ok: false, error: 'Wait for another team to bid before bidding again' }
    }

    if (team.players.length >= team.maxPlayers) {
      return { ok: false, error: `Max player limit (${team.maxPlayers}) reached` }
    }

    if (team.purseRemaining < amount) {
      return { ok: false, error: 'Insufficient purse balance' }
    }

    return { ok: true }
  }

  moveToNextPlayer(room) {
    this.stopTimer(room)

    room.currentPlayerIndex += 1
    room.highestBidder = null
    room.highestBid = null
    room.timerRemaining = BID_TIMER_SECONDS
    room.isPaused = false

    if (room.currentPlayerIndex >= room.players.length) {
      const canReauctionUnsold =
        room.auctionRound === 1 &&
        !room.reauctionDone &&
        room.config?.reauctionUnsold &&
        room.unsoldPlayers.length > 0

      if (canReauctionUnsold) {
        room.reauctionDone = true
        room.auctionRound = 2
        room.players = [...room.players, ...room.unsoldPlayers.map((player) => ({ ...player }))]
        this.broadcastToRoom(room.id, 'reauctionStarted', {
          unsoldCount: room.unsoldPlayers.length
        })
      } else {
        this.finalizeAuction(room)
        return
      }
    }

    room.currentPlayer = room.players[room.currentPlayerIndex]
    room.highestBid = null
    this.broadcastToRoom(room.id, 'nextPlayer', {
      player: room.currentPlayer,
      index: room.currentPlayerIndex,
      total: room.players.length
    })

    this.startTimer(room)
  }

  startTimer(room) {
    if (room.isPaused) return

    this.stopTimer(room)

    room.timerInterval = setInterval(() => {
      try {
        room.timerRemaining -= 1
        this.broadcastToRoom(room.id, 'timerUpdate', { timerRemaining: room.timerRemaining })
        this.broadcastRoomState(room.id)

        if (room.timerRemaining <= 0) {
          this.handlePlayerTimerEnd(room)
        }
      } catch (error) {
        console.error(`Timer loop failed for room ${room.id}:`, error.message)
        room.isPaused = true
        this.stopTimer(room)
        this.broadcastToRoom(room.id, 'roomWarning', {
          message: 'Auction paused due to a server issue. Please resume from host controls.'
        })
        this.broadcastRoomState(room.id)
      }
    }, 1000)
  }

  handlePlayerTimerEnd(room) {
    const winningUserId = room.highestBidder
    const currentPlayerKey = playerKey(room.currentPlayer)

    if (winningUserId) {
      const team = room.teams.get(winningUserId)
      const role = normalizeRole(room.currentPlayer.role)

      team.players.push({ ...room.currentPlayer, soldPrice: room.highestBid })
      team.purseRemaining -= room.highestBid
      team.roleCount[role] = (team.roleCount[role] || 0) + 1
      if (room.currentPlayer.is_foreigner) {
        team.foreignerCount += 1
      }

      room.soldPlayers.push({
        ...room.currentPlayer,
        soldPrice: room.highestBid,
        soldTo: winningUserId,
        soldToTeam: team.teamName
      })

      room.unsoldPlayers = room.unsoldPlayers.filter((player) => playerKey(player) !== currentPlayerKey)

      // Persist sold player and updated team to database
      db.saveSoldPlayer(room.id, {
        ...room.currentPlayer,
        soldPrice: room.highestBid,
        soldTo: winningUserId,
        soldToTeam: team.teamName
      })
      db.saveTeam(room.id, winningUserId, team)

      this.broadcastToRoom(room.id, 'playerSold', {
        player: room.currentPlayer,
        soldPrice: room.highestBid,
        soldTo: winningUserId,
        soldToTeam: team.teamName
      })
    } else {
      if (!room.unsoldPlayers.some((player) => playerKey(player) === currentPlayerKey)) {
        room.unsoldPlayers.push({ ...room.currentPlayer })
        // Persist unsold player to database
        db.saveUnsoldPlayer(room.id, room.currentPlayer)
      }

      this.broadcastToRoom(room.id, 'playerUnsold', {
        player: room.currentPlayer
      })
    }

    this.broadcastRoomState(room.id)
    this.moveToNextPlayer(room)
  }

  getRoomState(roomId) {
    const room = this.rooms.get(roomId)
    if (!room) return null

    return {
      roomId: room.id,
      status: room.status,
      hostUserId: room.hostUserId,
      config: room.config,
      users: Array.from(room.users.values()).map((user) => ({
        userId: user.userId,
        name: user.name,
        email: user.email,
        image: user.image,
        teamName: user.teamName,
        connected: user.connected
      })),
      teams: this.serializeTeams(room),
      auction: {
        round: room.auctionRound,
        currentPlayerIndex: room.currentPlayerIndex,
        totalPlayers: room.players.length,
        currentPlayer: room.currentPlayer,
        highestBid: room.highestBid,
        highestBidder: room.highestBidder,
        nextBid: room.currentPlayer
          ? getNextBidValue(room.highestBid || room.currentPlayer.base_price, room.highestBidder != null)
          : null,
        timerRemaining: room.timerRemaining,
        isPaused: room.isPaused,
        unsoldPlayers: room.unsoldPlayers,
        soldPlayers: room.soldPlayers
      }
    }
  }

  pauseAuction({ roomId, userId }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }
    if (room.hostUserId !== userId) return { error: 'Only host can pause auction' }
    if (room.status !== 'running') return { error: 'Auction is not running' }
    if (room.isPaused) return { error: 'Auction already paused' }

    room.isPaused = true
    this.stopTimer(room)
    this.broadcastRoomState(roomId)
    return { ok: true }
  }

  resumeAuction({ roomId, userId }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }
    if (room.hostUserId !== userId) return { error: 'Only host can resume auction' }
    if (room.status !== 'running') return { error: 'Auction is not running' }
    if (!room.isPaused) return { error: 'Auction is not paused' }

    room.isPaused = false
    this.startTimer(room)
    this.broadcastRoomState(roomId)
    return { ok: true }
  }

  setReauctionOption({ roomId, userId, enabled }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }
    if (room.hostUserId !== userId) return { error: 'Only host can change this option' }
    if (!room.config) return { error: 'Auction config not initialized' }

    room.config.reauctionUnsold = Boolean(enabled)
    this.broadcastRoomState(roomId)
    return { ok: true }
  }

  skipCurrentPlayer({ roomId, userId }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }
    if (room.hostUserId !== userId) return { error: 'Only host can skip player' }
    if (room.status !== 'running') return { error: 'Auction is not running' }
    if (!room.currentPlayer) return { error: 'No active player to skip' }

    const currentPlayerKey = playerKey(room.currentPlayer)
    if (!room.unsoldPlayers.some((player) => playerKey(player) === currentPlayerKey)) {
      room.unsoldPlayers.push({ ...room.currentPlayer })
    }

    this.broadcastToRoom(room.id, 'playerUnsold', {
      player: room.currentPlayer,
      skippedByHost: true
    })

    this.moveToNextPlayer(room)
    this.broadcastRoomState(room.id)
    return { ok: true }
  }

  completeAuction({ roomId, userId }) {
    const room = this.rooms.get(roomId)
    if (!room) return { error: 'Room not found' }
    if (room.hostUserId !== userId) return { error: 'Only host can complete auction' }
    if (room.status === 'ended') return { error: 'Auction already ended' }

    this.finalizeAuction(room)
    return { ok: true }
  }

  finalizeAuction(room) {
    this.stopTimer(room)
    room.status = 'ended'
    room.endedAt = Date.now()
    room.currentPlayer = null
    room.highestBid = null
    room.highestBidder = null
    room.isPaused = true

    // Persist final auction state to database
    db.saveRoom(room.id, room)
    for (const [userId, team] of room.teams.entries()) {
      db.saveTeam(room.id, userId, team)
    }

    this.broadcastToRoom(room.id, 'auctionEnded', { teams: this.serializeTeams(room) })
    this.broadcastRoomState(room.id)
  }

  serializeTeams(room) {
    return Array.from(room.teams.entries()).map(([userId, team]) => ({
      userId,
      teamName: team.teamName,
      purseRemaining: team.purseRemaining,
      players: team.players,
      maxPlayers: team.maxPlayers,
      roleCount: team.roleCount,
      foreignerCount: team.foreignerCount,
      foreignerLimit: team.foreignerLimit
    }))
  }

  broadcastRoomState(roomId) {
    const state = this.getRoomState(roomId)
    if (!state) return

    this.broadcastToRoom(roomId, 'roomState', state)
  }

  broadcastToRoom(roomId, event, payload) {
    this.io.to(roomId).emit(event, payload)
  }

  makeTeamState(teamName) {
    return {
      teamName,
      purseRemaining: 0,
      maxPlayers: 15,
      foreignerCount: 0,
      foreignerLimit: FOREIGNER_LIMIT,
      roleCount: {
        Batsman: 0,
        Bowler: 0,
        'All-rounder': 0,
        Wicketkeeper: 0
      },
      players: []
    }
  }

  clearDisconnectTimeout(user) {
    if (user.disconnectTimeout) {
      clearTimeout(user.disconnectTimeout)
      user.disconnectTimeout = null
    }
  }

  stopTimer(room) {
    if (room.timerInterval) {
      clearInterval(room.timerInterval)
      room.timerInterval = null
    }
  }

  async getDashboardAuctionOptions(limit = 3) {
    const liveCurrent = Array.from(this.rooms.values())
      .filter((room) => room.status !== 'ended')
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((room) => ({
        roomId: room.id,
        status: room.status,
        hostUserId: room.hostUserId,
        updatedAt: new Date().toISOString(),
        source: 'memory',
        joinable: true
      }))

    let dbOptions = { currentAuctions: [], completedAuctions: [] }
    try {
      dbOptions = await db.getAuctionOptions(limit)
    } catch (error) {
      console.error('Failed to fetch dashboard auction options:', error.message)
    }

    const currentMap = new Map()
    for (const item of liveCurrent) {
      currentMap.set(item.roomId, item)
    }
    for (const item of dbOptions.currentAuctions || []) {
      if (!currentMap.has(item.roomId)) {
        currentMap.set(item.roomId, item)
      }
    }

    const currentAuctions = Array.from(currentMap.values())
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .slice(0, limit)

    const completedAuctions = (dbOptions.completedAuctions || [])
      .sort((a, b) => String(b.endedAt || b.updatedAt || '').localeCompare(String(a.endedAt || a.updatedAt || '')))
      .slice(0, limit)

    return {
      currentAuctions,
      completedAuctions
    }
  }
}
