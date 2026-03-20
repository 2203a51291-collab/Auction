import { useEffect, useRef } from 'react'
import LoginScreen from './components/LoginScreen'
import LobbyScreen from './components/LobbyScreen'
import WaitingRoomScreen from './components/WaitingRoomScreen'
import AuctionScreen from './components/AuctionScreen'
import ResultsScreen from './components/ResultsScreen'
import { createSocket } from './lib/socket'
import { useAuctionStore } from './store/useAuctionStore'

function App() {
  const {
    user,
    roomId,
    teamName,
    roomState,
    toast,
    setUser,
    logout,
    setRoomId,
    setTeamName,
    clearRoom,
    setRoomState,
    setToast
  } = useAuctionStore()
  const socketRef = useRef(null)
  const lastTimerRef = useRef(null)

  useEffect(() => {
    if (!user?.userId) return

    const socket = createSocket()
    socketRef.current = socket

    socket.on('connect', () => {
      if (roomId) {
        socket.emit('reconnectUser', { roomId, userId: user.userId }, (response) => {
          if (response?.ok) return

          socket.emit('joinRoom', { roomId, user, teamName }, (joinResponse) => {
            if (!joinResponse?.ok) {
              setToast(joinResponse?.error || response?.error || 'Reconnection failed')
              clearRoom()
            }
          })
        })
      }
    })

    socket.on('roomState', (state) => {
      setRoomState(state)
      if (!state?.roomId) return
      setRoomId(state.roomId)

      const myParticipant = state.users?.find((participant) => participant.userId === user.userId)
      if (myParticipant?.teamName) {
        setTeamName(myParticipant.teamName)
      }
    })

    socket.on('connect_error', () => {
      if (roomId) {
        setToast('Connection issue. Retrying room reconnection...')
      }
    })

    socket.on('userDisconnect', ({ name }) => {
      setToast(`${name} disconnected. Waiting 60 seconds for reconnect...`)
    })

    socket.on('playerSold', ({ player, soldPrice, soldToTeam }) => {
      setToast(`${player.name} sold to ${soldToTeam} for ${soldPrice}`)
      playSoldSound()
    })

    socket.on('playerUnsold', ({ player, skippedByHost }) => {
      if (skippedByHost) {
        setToast(`${player.name} skipped by host`)
      }
    })

    socket.on('auctionEnded', () => {
      setToast('Auction completed')
    })

    return () => {
      socket.disconnect()
      socketRef.current = null
    }
  }, [
    clearRoom,
    roomId,
    setRoomId,
    setRoomState,
    setTeamName,
    setToast,
    teamName,
    user,
    user?.userId
  ])

  useEffect(() => {
    const currentTimer = roomState?.auction?.timerRemaining
    const isPaused = roomState?.auction?.isPaused

    if (!Number.isFinite(currentTimer) || isPaused) {
      lastTimerRef.current = currentTimer
      return
    }

    if (
      currentTimer <= 5 &&
      currentTimer > 0 &&
      lastTimerRef.current !== null &&
      currentTimer < lastTimerRef.current
    ) {
      playCountdownAlert()
    }

    lastTimerRef.current = currentTimer
  }, [roomState?.auction?.isPaused, roomState?.auction?.timerRemaining])

  const emitWithAck = (event, payload) =>
    new Promise((resolve) => {
      const socket = socketRef.current
      if (!socket) {
        resolve({ ok: false, error: 'Socket not connected' })
        return
      }

      socket.emit(event, payload, (response) => {
        resolve(response)
      })
    })

  const handleCreateRoom = async (teamNameInput) => {
    const response = await emitWithAck('createRoom', { user, teamName: teamNameInput })
    if (!response?.ok) {
      setToast(response?.error || 'Unable to create room')
      return
    }

    setTeamName(teamNameInput)
    setRoomId(response.roomId)
  }

  const handleJoinRoom = async (joinRoomId, teamNameInput) => {
    const response = await emitWithAck('joinRoom', {
      roomId: joinRoomId,
      user,
      teamName: teamNameInput
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to join room')
      return
    }

    setTeamName(teamNameInput)
    setRoomId(joinRoomId.toUpperCase())
  }

  const handleStartAuction = async (config) => {
    if (!roomId) return

    const response = await emitWithAck('startAuction', {
      roomId,
      userId: user.userId,
      config
    })

    if (!response?.ok) {
      setToast(response?.error || 'Failed to start auction')
    }
  }

  const handleBid = async () => {
    if (!roomId) return

    const response = await emitWithAck('placeBid', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Bid failed')
    }
  }

  const handlePauseAuction = async () => {
    if (!roomId) return

    const response = await emitWithAck('pauseAuction', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to pause auction')
    }
  }

  const handleResumeAuction = async () => {
    if (!roomId) return

    const response = await emitWithAck('resumeAuction', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to resume auction')
    }
  }

  const handleToggleReauction = async (enabled) => {
    if (!roomId) return

    const response = await emitWithAck('setReauctionOption', {
      roomId,
      userId: user.userId,
      enabled
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to change re-auction option')
    }
  }

  const handleSkipPlayer = async () => {
    if (!roomId) return

    const response = await emitWithAck('skipPlayer', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to skip player')
    }
  }

  return (
    <main className="min-h-screen bg-app-gradient pb-10">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 pt-4">
        <p className="text-sm font-semibold tracking-[0.2em] text-amber-200">IPL AUCTION</p>

        {user ? (
          <button
            type="button"
            className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-white"
            onClick={() => {
              clearRoom()
              logout()
            }}
          >
            Logout
          </button>
        ) : null}
      </div>

      {toast ? (
        <div className="mx-auto mt-4 max-w-3xl rounded-xl border border-amber-200/40 bg-amber-200/20 px-4 py-2 text-sm text-amber-100">
          {toast}
        </div>
      ) : null}

      {!user && <LoginScreen onLogin={setUser} onError={setToast} />}

      {user && !roomId && (
        <LobbyScreen user={user} onCreateRoom={handleCreateRoom} onJoinRoom={handleJoinRoom} />
      )}

      {user && roomId && !roomState && (
        <section className="mx-auto max-w-3xl px-4 py-12 text-center text-white">
          Reconnecting room {roomId}...
        </section>
      )}

      {user && roomState?.status === 'lobby' && (
        <WaitingRoomScreen
          userId={user.userId}
          roomState={roomState}
          onStartAuction={handleStartAuction}
        />
      )}

      {user && roomState?.status === 'running' && (
        <AuctionScreen
          roomState={roomState}
          user={user}
          onBid={handleBid}
          onPause={handlePauseAuction}
          onResume={handleResumeAuction}
          onToggleReauction={handleToggleReauction}
          onSkipPlayer={handleSkipPlayer}
        />
      )}

      {user && roomState?.status === 'ended' && (
        <ResultsScreen
          roomState={roomState}
          onBackToLobby={() => {
            clearRoom()
            setToast('Create or join a room to start again')
          }}
        />
      )}
    </main>
  )
}

function playSoldSound() {
  const context = new (window.AudioContext || window.webkitAudioContext)()
  const oscillator = context.createOscillator()
  const gainNode = context.createGain()

  oscillator.type = 'triangle'
  oscillator.frequency.value = 880
  gainNode.gain.value = 0.05

  oscillator.connect(gainNode)
  gainNode.connect(context.destination)

  oscillator.start()
  oscillator.stop(context.currentTime + 0.08)
}

function playCountdownAlert() {
  const context = new (window.AudioContext || window.webkitAudioContext)()
  const oscillator = context.createOscillator()
  const gainNode = context.createGain()

  oscillator.type = 'square'
  oscillator.frequency.value = 1200
  gainNode.gain.value = 0.05

  oscillator.connect(gainNode)
  gainNode.connect(context.destination)

  oscillator.start()
  oscillator.stop(context.currentTime + 0.05)
}

export default App
