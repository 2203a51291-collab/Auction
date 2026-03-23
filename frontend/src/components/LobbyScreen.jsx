import { useEffect, useState } from 'react'

const backendUrl = import.meta.env.VITE_BACKEND_URL?.trim()

function toReadableTime(value) {
  if (!value) return 'Unknown time'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Unknown time'
  return date.toLocaleString()
}

export default function LobbyScreen({ user, onCreateRoom, onJoinRoom }) {
  const [teamName, setTeamName] = useState(`${user.name} XI`)
  const [joinRoomId, setJoinRoomId] = useState('')
  const [currentAuctions, setCurrentAuctions] = useState([])
  const [completedAuctions, setCompletedAuctions] = useState([])
  const [loadingOptions, setLoadingOptions] = useState(true)

  useEffect(() => {
    let active = true

    async function loadOptions() {
      setLoadingOptions(true)
      try {
        const endpoint = backendUrl ? `${backendUrl}/auction-options` : '/auction-options'
        const response = await fetch(endpoint)
        const data = await response.json()

        if (!active || !data?.ok) {
          return
        }

        setCurrentAuctions(Array.isArray(data.currentAuctions) ? data.currentAuctions : [])
        setCompletedAuctions(Array.isArray(data.completedAuctions) ? data.completedAuctions : [])
      } catch {
        if (!active) return
        setCurrentAuctions([])
        setCompletedAuctions([])
      } finally {
        if (active) {
          setLoadingOptions(false)
        }
      }
    }

    loadOptions()
    const refreshId = setInterval(loadOptions, 10000)

    return () => {
      active = false
      clearInterval(refreshId)
    }
  }, [])

  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8 flex items-center gap-4 rounded-2xl bg-slate-900/70 p-4">
        <img src={user.image} alt={user.name} className="h-14 w-14 rounded-full" />
        <div>
          <p className="text-lg font-semibold text-white">{user.name}</p>
          <p className="text-sm text-slate-300">{user.email}</p>
        </div>
      </div>

      <div className="mb-8 grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl bg-slate-900/70 p-6">
          <h2 className="text-2xl font-bold text-white">Current Auctions (Last 3)</h2>
          {loadingOptions ? <p className="mt-3 text-sm text-slate-300">Loading options...</p> : null}

          {!loadingOptions && !currentAuctions.length ? (
            <p className="mt-3 text-sm text-slate-300">No active auctions found.</p>
          ) : null}

          <div className="mt-3 space-y-3">
            {currentAuctions.map((auction) => (
              <div
                key={`current-${auction.roomId}`}
                className="rounded-xl border border-white/10 bg-slate-950/60 p-3"
              >
                <p className="text-sm font-semibold text-white">Room: {auction.roomId}</p>
                <p className="text-xs text-slate-300">Status: {auction.status}</p>
                <p className="text-xs text-slate-300">Updated: {toReadableTime(auction.updatedAt)}</p>
                <button
                  type="button"
                  className="mt-2 rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950"
                  onClick={() => {
                    setJoinRoomId(auction.roomId)
                    onJoinRoom(auction.roomId, teamName)
                  }}
                >
                  Join This Auction
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-slate-900/70 p-6">
          <h2 className="text-2xl font-bold text-white">Completed Auctions (Last 3)</h2>
          {loadingOptions ? <p className="mt-3 text-sm text-slate-300">Loading options...</p> : null}

          {!loadingOptions && !completedAuctions.length ? (
            <p className="mt-3 text-sm text-slate-300">No completed auctions found.</p>
          ) : null}

          <div className="mt-3 space-y-3">
            {completedAuctions.map((auction) => (
              <div
                key={`completed-${auction.roomId}`}
                className="rounded-xl border border-white/10 bg-slate-950/60 p-3"
              >
                <p className="text-sm font-semibold text-white">Room: {auction.roomId}</p>
                <p className="text-xs text-slate-300">Status: completed</p>
                <p className="text-xs text-slate-300">Ended: {toReadableTime(auction.endedAt || auction.updatedAt)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-3xl bg-slate-900/70 p-6">
          <h2 className="text-2xl font-bold text-white">Create Room</h2>
          <input
            className="mt-4 w-full rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-white"
            placeholder="Team name"
            value={teamName}
            onChange={(event) => setTeamName(event.target.value)}
          />
          <button
            type="button"
            className="mt-4 w-full rounded-xl bg-emerald-500 px-4 py-3 font-semibold text-slate-950"
            onClick={() => onCreateRoom(teamName)}
          >
            Create Auction Room
          </button>
        </div>

        <div className="rounded-3xl bg-slate-900/70 p-6">
          <h2 className="text-2xl font-bold text-white">Join Room</h2>
          <input
            className="mt-4 w-full rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-white"
            placeholder="Room ID"
            value={joinRoomId}
            onChange={(event) => setJoinRoomId(event.target.value.toUpperCase())}
          />
          <input
            className="mt-3 w-full rounded-xl border border-white/20 bg-slate-950 px-4 py-3 text-white"
            placeholder="Team name"
            value={teamName}
            onChange={(event) => setTeamName(event.target.value)}
          />
          <button
            type="button"
            className="mt-4 w-full rounded-xl bg-cyan-400 px-4 py-3 font-semibold text-slate-950"
            onClick={() => onJoinRoom(joinRoomId, teamName)}
          >
            Join Auction Room
          </button>
        </div>
      </div>
    </section>
  )
}
