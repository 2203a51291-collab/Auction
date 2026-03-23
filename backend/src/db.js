import dotenv from 'dotenv'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
dotenv.config({ path: path.resolve(__dirname, '../.env') })

function toIso(epochMs) {
  return epochMs ? new Date(epochMs).toISOString() : null
}

function serializeTeamsMap(teamsMap) {
  if (!teamsMap) return []

  return Array.from(teamsMap.entries()).map(([userId, team]) => ({
    user_id: userId,
    team_name: team.teamName,
    purse_remaining: team.purseRemaining,
    max_players: team.maxPlayers,
    foreigner_count: team.foreignerCount,
    foreigner_limit: team.foreignerLimit,
    role_count: team.roleCount,
    players: team.players
  }))
}

function isMissingRoomRecoveriesTableError(error) {
  return String(error?.message || '').includes("Could not find the table 'public.room_recoveries'")
}

class Database {
  constructor() {
    this.url = process.env.SUPABASE_URL || ''
    this.serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
    this.enabled = Boolean(this.url && this.serviceKey)
    this.provider = this.enabled ? 'supabase' : 'none'

    if (!this.enabled) {
      console.warn('Supabase DB disabled. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.')
      this.client = null
      return
    }

    this.client = createClient(this.url, this.serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false
      }
    })

    console.log('Connected to Supabase database')
  }

  safeRun(label, task) {
    if (!this.enabled) return

    task().catch((error) => {
      console.error(`Supabase ${label} failed:`, error.message)
    })
  }

  saveRoom(roomId, roomData) {
    this.safeRun('saveRoom', async () => {
      const payload = {
        room_id: roomId,
        host_user_id: roomData.hostUserId,
        status: roomData.status,
        config: roomData.config || null,
        created_at: toIso(roomData.createdAt),
        ended_at: toIso(roomData.endedAt),
        auction_round: roomData.auctionRound || 1,
        reauction_done: Boolean(roomData.reauctionDone),
        sold_players_snapshot: roomData.soldPlayers || [],
        unsold_players_snapshot: roomData.unsoldPlayers || [],
        teams_snapshot: serializeTeamsMap(roomData.teams),
        updated_at: new Date().toISOString()
      }

      const { error } = await this.client.from('auctions').upsert(payload, { onConflict: 'room_id' })
      if (error) throw error
    })
  }

  saveTeam(roomId, userId, teamData) {
    this.safeRun('saveTeam', async () => {
      const payload = {
        room_id: roomId,
        user_id: userId,
        team_name: teamData.teamName,
        purse_remaining: teamData.purseRemaining,
        max_players: teamData.maxPlayers,
        foreigner_count: teamData.foreignerCount,
        foreigner_limit: teamData.foreignerLimit,
        role_count: teamData.roleCount,
        players: teamData.players,
        updated_at: new Date().toISOString()
      }

      const { error } = await this.client.from('auction_teams').upsert(payload, {
        onConflict: 'room_id,user_id'
      })

      if (error) throw error
    })
  }

  saveSoldPlayer(roomId, playerData) {
    this.safeRun('saveSoldPlayer', async () => {
      const payload = {
        room_id: roomId,
        player_name: playerData.name,
        role: playerData.role,
        base_price: playerData.base_price,
        sold_price: playerData.soldPrice,
        sold_to_user_id: playerData.soldTo,
        sold_to_team_name: playerData.soldToTeam,
        image: playerData.image || null,
        is_foreigner: Boolean(playerData.is_foreigner)
      }

      const { error } = await this.client.from('auction_sold_players').insert(payload)
      if (error) throw error
    })
  }

  saveUnsoldPlayer(roomId, playerData) {
    this.safeRun('saveUnsoldPlayer', async () => {
      const payload = {
        room_id: roomId,
        player_name: playerData.name,
        role: playerData.role,
        base_price: playerData.base_price,
        image: playerData.image || null,
        is_foreigner: Boolean(playerData.is_foreigner)
      }

      const { error } = await this.client.from('auction_unsold_players').insert(payload)
      if (error) throw error
    })
  }

  saveRoomRecovery(roomSnapshot) {
    this.safeRun('saveRoomRecovery', async () => {
      const payload = {
        room_id: roomSnapshot.id,
        snapshot: roomSnapshot,
        updated_at: new Date().toISOString()
      }

      const { error } = await this.client.from('room_recoveries').upsert(payload, {
        onConflict: 'room_id'
      })

      if (error && isMissingRoomRecoveriesTableError(error)) return
      if (error) throw error
    })
  }

  async getRoomRecovery(roomId) {
    if (!this.enabled) return null

    const { data, error } = await this.client
      .from('room_recoveries')
      .select('snapshot')
      .eq('room_id', roomId)
      .maybeSingle()

    if (error && isMissingRoomRecoveriesTableError(error)) return null
    if (error) throw error
    return data?.snapshot || null
  }

  deleteRoomRecovery(roomId) {
    this.safeRun('deleteRoomRecovery', async () => {
      const { error } = await this.client.from('room_recoveries').delete().eq('room_id', roomId)
      if (error && isMissingRoomRecoveriesTableError(error)) return
      if (error) throw error
    })
  }

  deleteRoom(roomId) {
    this.safeRun('deleteRoom', async () => {
      const { error: recoveryError } = await this.client.from('room_recoveries').delete().eq('room_id', roomId)
      if (recoveryError) throw recoveryError

      const { error: auctionError } = await this.client.from('auctions').delete().eq('room_id', roomId)
      if (auctionError) throw auctionError
    })
  }

  trimAuctionHistoryToLimit(limit = 3) {
    this.safeRun('trimAuctionHistoryToLimit', async () => {
      const { data, error } = await this.client
        .from('auctions')
        .select('room_id,created_at,updated_at')

      if (error) throw error

      const rows = data || []
      if (rows.length <= limit) return

      const sorted = [...rows].sort((a, b) => {
        const aTime = Date.parse(a.created_at || a.updated_at || '') || 0
        const bTime = Date.parse(b.created_at || b.updated_at || '') || 0
        return aTime - bTime
      })

      const idsToDelete = sorted.slice(0, rows.length - limit).map((row) => row.room_id)
      if (!idsToDelete.length) return

      const { error: recoveryError } = await this.client
        .from('room_recoveries')
        .delete()
        .in('room_id', idsToDelete)

      if (recoveryError && !isMissingRoomRecoveriesTableError(recoveryError)) {
        throw recoveryError
      }

      const { error: auctionError } = await this.client.from('auctions').delete().in('room_id', idsToDelete)
      if (auctionError) throw auctionError
    })
  }

  pruneRoomRecoveries(limit = 3) {
    this.safeRun('pruneRoomRecoveries', async () => {
      const { data, error } = await this.client
        .from('room_recoveries')
        .select('room_id')
        .order('updated_at', { ascending: false })

      if (error && isMissingRoomRecoveriesTableError(error)) return
      if (error) throw error

      const rows = data || []
      if (rows.length <= limit) return

      const idsToDelete = rows.slice(limit).map((row) => row.room_id)
      const { error: deleteError } = await this.client
        .from('room_recoveries')
        .delete()
        .in('room_id', idsToDelete)

      if (deleteError) throw deleteError
    })
  }

  cleanupOldRooms(olderThanMs) {
    this.safeRun('cleanupOldRooms', async () => {
      const cutoffIso = new Date(Date.now() - olderThanMs).toISOString()
      const { data: oldRooms, error: fetchError } = await this.client
        .from('auctions')
        .select('room_id')
        .eq('status', 'ended')
        .lt('ended_at', cutoffIso)

      if (fetchError) throw fetchError
      if (!oldRooms?.length) return

      const roomIds = oldRooms.map((row) => row.room_id)
      const deleteTargets = ['auction_sold_players', 'auction_unsold_players', 'auction_teams', 'auctions']

      for (const table of deleteTargets) {
        const { error } = await this.client.from(table).delete().in('room_id', roomIds)
        if (error) throw error
      }
    })
  }

  async getAuctionStats() {
    if (!this.enabled) {
      return {
        completedAuctions: 0,
        totalPlayersSold: 0,
        averageSoldPrice: 0
      }
    }

    const [{ count: completedAuctions, error: roomError }, { count: totalPlayersSold, error: soldCountError }, soldRows] =
      await Promise.all([
        this.client.from('auctions').select('*', { count: 'exact', head: true }).eq('status', 'ended'),
        this.client.from('auction_sold_players').select('*', { count: 'exact', head: true }),
        this.client.from('auction_sold_players').select('sold_price')
      ])

    if (roomError) throw roomError
    if (soldCountError) throw soldCountError
    if (soldRows.error) throw soldRows.error

    const prices = soldRows.data || []
    const sum = prices.reduce((total, row) => total + (Number(row.sold_price) || 0), 0)
    const averageSoldPrice = prices.length ? Number((sum / prices.length).toFixed(2)) : 0

    return {
      completedAuctions: completedAuctions || 0,
      totalPlayersSold: totalPlayersSold || 0,
      averageSoldPrice
    }
  }

  async getAuctionOptions(limit = 3) {
    if (!this.enabled) {
      return {
        currentAuctions: [],
        completedAuctions: []
      }
    }

    const [recoveriesResult, completedResult] = await Promise.all([
      this.client
        .from('room_recoveries')
        .select('room_id,snapshot,updated_at')
        .order('updated_at', { ascending: false })
        .limit(limit),
      this.client
        .from('auctions')
        .select('room_id,status,host_user_id,created_at,ended_at,updated_at')
        .eq('status', 'ended')
        .order('ended_at', { ascending: false })
        .limit(limit)
    ])

    const recoveryMissingTable =
      recoveriesResult.error &&
      String(recoveriesResult.error.message || '').includes("Could not find the table 'public.room_recoveries'")

    if (recoveriesResult.error && !recoveryMissingTable) throw recoveriesResult.error
    if (completedResult.error) throw completedResult.error

    const currentAuctions = ((recoveriesResult.data || []) || []).map((row) => ({
      roomId: row.room_id,
      status: row.snapshot?.status || 'running',
      hostUserId: row.snapshot?.hostUserId || null,
      updatedAt: row.updated_at,
      source: 'recovery',
      joinable: true
    }))

    const completedAuctions = (completedResult.data || []).map((row) => ({
      roomId: row.room_id,
      status: row.status,
      hostUserId: row.host_user_id,
      createdAt: row.created_at,
      endedAt: row.ended_at,
      updatedAt: row.updated_at,
      source: 'completed',
      joinable: false
    }))

    return {
      currentAuctions,
      completedAuctions
    }
  }

  async close() {
    return Promise.resolve()
  }
}

export const db = new Database()
