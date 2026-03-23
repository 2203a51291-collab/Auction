import { useEffect, useRef, useState } from 'react'
import LobbyScreen from './components/LobbyScreen'
import WaitingRoomScreen from './components/WaitingRoomScreen'
import AuctionScreen from './components/AuctionScreen'
import ResultsScreen from './components/ResultsScreen'
import { createSocket } from './lib/socket'
import { useAuctionStore } from './store/useAuctionStore'

let sharedAudioContext = null
let audioUnlocked = false

function getAudioContext() {
  if (typeof window === 'undefined') return null

  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) return null

  if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
    sharedAudioContext = new AudioContextClass()
  }

  return sharedAudioContext
}

function unlockAudioContext() {
  const context = getAudioContext()
  if (!context) return

  audioUnlocked = true
  if (context.state === 'suspended') {
    context.resume().catch(() => {})
  }
}

function withUnlockedAudio(run) {
  const context = getAudioContext()
  if (!context) return

  if (context.state === 'running') {
    run(context)
    return
  }

  if (!audioUnlocked) {
    return
  }

  context.resume().then(() => run(context)).catch(() => {})
}

function App() {
  const [auctionCelebration, setAuctionCelebration] = useState(null)
  const {
    user,
    roomId,
    teamName,
    roomState,
    toast,
    setRoomId,
    setTeamName,
    clearRoom,
    setRoomState,
    setToast
  } = useAuctionStore()
  const socketRef = useRef(null)
  const lastTimerRef = useRef(null)
  const celebrationTimerRef = useRef(null)

  useEffect(() => {
    const unlock = () => {
      unlockAudioContext()
    }

    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock)
    window.addEventListener('touchstart', unlock, { passive: true })

    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('touchstart', unlock)
    }
  }, [])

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
      if (!state?.roomId) return

      const myParticipant = state.users?.find((participant) => participant.userId === user.userId)
      if (!myParticipant) {
        return
      }

      setRoomState(state)
      setRoomId(state.roomId)

      if (myParticipant.teamName) {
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
      setAuctionCelebration({
        id: `${player.name}-${Date.now()}`,
        type: 'sold',
        name: player.name,
        soldPrice,
        soldToTeam
      })

      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current)
      }

      celebrationTimerRef.current = setTimeout(() => {
        setAuctionCelebration(null)
        celebrationTimerRef.current = null
      }, 2600)

      playSoldSound()
    })

    socket.on('playerUnsold', ({ player, skippedByHost }) => {
      if (!skippedByHost) {
        setToast(`${player.name} remained unsold`)
      }

      setAuctionCelebration({
        id: `${player.name}-${Date.now()}`,
        type: 'unsold',
        name: player.name,
        skippedByHost
      })

      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current)
      }

      celebrationTimerRef.current = setTimeout(() => {
        setAuctionCelebration(null)
        celebrationTimerRef.current = null
      }, 2200)

      playUnsoldSound()

      if (skippedByHost) {
        setToast(`${player.name} skipped by host`)
      }
    })

    socket.on('auctionEnded', () => {
      setToast('Auction completed')
    })

    socket.on('hostChanged', ({ hostUserId }) => {
      if (hostUserId === user.userId) {
        setToast('You are now the host')
      } else {
        setToast('Host left. A new host was assigned.')
      }
    })

    socket.on('roomClosed', ({ reason }) => {
      clearRoom()
      setToast(reason || 'Room was closed')
    })

    return () => {
      if (celebrationTimerRef.current) {
        clearTimeout(celebrationTimerRef.current)
        celebrationTimerRef.current = null
      }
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
      if (!socket || !socket.connected) {
        resolve({ ok: false, error: 'Socket not connected' })
        return
      }

      let settled = false
      const timeoutId = setTimeout(() => {
        if (settled) return
        settled = true
        resolve({ ok: false, error: 'Request timed out. Please retry.' })
      }, 5000)

      socket.emit(event, payload, (response) => {
        if (settled) return
        settled = true
        clearTimeout(timeoutId)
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

  const handleCompleteAuction = async () => {
    if (!roomId) return

    const confirmComplete = window.confirm('Complete this auction now? This will end it immediately.')
    if (!confirmComplete) return

    const response = await emitWithAck('completeAuction', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to complete auction')
    }
  }

  const handleLeaveAuction = async () => {
    if (!roomId) return

    const confirmLeave = window.confirm('Leave this auction room?')
    if (!confirmLeave) return

    const response = await emitWithAck('leaveRoom', {
      roomId,
      userId: user.userId
    })

    if (!response?.ok) {
      setToast(response?.error || 'Unable to leave room')
      return
    }

    clearRoom()
    setToast('You left the auction room')
  }

  return (
    <main className="min-h-screen bg-app-gradient pb-10">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 pt-4">
        <p className="text-sm font-semibold tracking-[0.2em] text-amber-200">IPL AUCTION</p>
      </div>

      {toast ? (
        <div className="mx-auto mt-4 max-w-3xl rounded-xl border border-amber-200/40 bg-amber-200/20 px-4 py-2 text-sm text-amber-100">
          {toast}
        </div>
      ) : null}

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
          onLeaveAuction={handleLeaveAuction}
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
          onCompleteAuction={handleCompleteAuction}
          onLeaveAuction={handleLeaveAuction}
          auctionCelebration={auctionCelebration}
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
  withUnlockedAudio((context) => {
    const startAt = context.currentTime
    const mainGain = context.createGain()
    mainGain.gain.setValueAtTime(0.0001, startAt)
    mainGain.gain.exponentialRampToValueAtTime(0.12, startAt + 0.02)
    mainGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.34)
    mainGain.connect(context.destination)

    const hitA = context.createOscillator()
    hitA.type = 'triangle'
    hitA.frequency.setValueAtTime(720, startAt)
    hitA.frequency.exponentialRampToValueAtTime(980, startAt + 0.1)
    hitA.connect(mainGain)
    hitA.start(startAt)
    hitA.stop(startAt + 0.14)

    const hitB = context.createOscillator()
    hitB.type = 'sawtooth'
    hitB.frequency.setValueAtTime(520, startAt + 0.09)
    hitB.frequency.exponentialRampToValueAtTime(700, startAt + 0.25)
    hitB.connect(mainGain)
    hitB.start(startAt + 0.09)
    hitB.stop(startAt + 0.28)
  })
}

function playUnsoldSound() {
  withUnlockedAudio((context) => {
    const startAt = context.currentTime
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, startAt)
    gain.gain.exponentialRampToValueAtTime(0.08, startAt + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.28)
    gain.connect(context.destination)

    const fallA = context.createOscillator()
    fallA.type = 'sine'
    fallA.frequency.setValueAtTime(560, startAt)
    fallA.frequency.exponentialRampToValueAtTime(290, startAt + 0.22)
    fallA.connect(gain)
    fallA.start(startAt)
    fallA.stop(startAt + 0.24)

    const fallB = context.createOscillator()
    fallB.type = 'triangle'
    fallB.frequency.setValueAtTime(300, startAt + 0.03)
    fallB.frequency.exponentialRampToValueAtTime(180, startAt + 0.26)
    fallB.connect(gain)
    fallB.start(startAt + 0.03)
    fallB.stop(startAt + 0.28)
  })
}

function playCountdownAlert() {
  withUnlockedAudio((context) => {
    const startAt = context.currentTime
    const oscillator = context.createOscillator()
    const gainNode = context.createGain()

    oscillator.type = 'square'
    oscillator.frequency.value = 1200
    gainNode.gain.setValueAtTime(0.0001, startAt)
    gainNode.gain.exponentialRampToValueAtTime(0.05, startAt + 0.01)
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.06)

    oscillator.connect(gainNode)
    gainNode.connect(context.destination)

    oscillator.start(startAt)
    oscillator.stop(startAt + 0.06)
  })
}

export default App
