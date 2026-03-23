import { useMemo, useState } from 'react'

const defaultConfig = {
  purse: 100,
  maxPlayers: 15,
  reauctionUnsold: true,
  shuffle: true
}

export default function WaitingRoomScreen({ userId, roomState, onStartAuction, onLeaveAuction }) {
  const [config, setConfig] = useState(defaultConfig)
  const isHost = roomState.hostUserId === userId

  const onlineCount = useMemo(
    () => roomState.users.filter((participant) => participant.connected).length,
    [roomState.users]
  )

  return (
    <section className="mx-auto max-w-6xl px-4 py-8">
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="rounded-3xl bg-slate-900/70 p-6">
          <p className="text-sm text-slate-300">Room ID</p>
          <h2 className="text-3xl font-black tracking-wider text-amber-300">{roomState.roomId}</h2>
          <p className="mt-2 text-slate-200">
            Participants: {roomState.users.length} ({onlineCount} online)
          </p>

          <div className="mt-5 grid gap-3 md:grid-cols-2">
            {roomState.users.map((participant) => (
              <div
                key={participant.userId}
                className="flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/60 p-3"
              >
                <img src={participant.image} alt={participant.name} className="h-10 w-10 rounded-full" />
                <div>
                  <p className="font-semibold text-white">{participant.teamName}</p>
                  <p className="text-xs text-slate-300">
                    {participant.name} {participant.connected ? '(online)' : '(offline)'}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl bg-slate-900/70 p-6">
          <h3 className="text-lg font-bold text-white">Host Controls</h3>

          <label className="mt-3 block text-sm text-slate-200">Total Purse</label>
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-950 px-3 py-2 text-white"
            value={config.purse}
            onChange={(event) => setConfig((prev) => ({ ...prev, purse: Number(event.target.value) }))}
            disabled={!isHost}
          />

          <label className="mt-3 block text-sm text-slate-200">Players Per Team</label>
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-950 px-3 py-2 text-white"
            value={config.maxPlayers}
            onChange={(event) =>
              setConfig((prev) => ({ ...prev, maxPlayers: Number(event.target.value) || 1 }))
            }
            disabled={!isHost}
          />

          <label className="mt-3 flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={config.reauctionUnsold}
              onChange={(event) =>
                setConfig((prev) => ({ ...prev, reauctionUnsold: event.target.checked }))
              }
              disabled={!isHost}
            />
            Re-auction unsold players after round 1
          </label>

          <label className="mt-3 flex items-center gap-2 text-sm text-slate-200">
            <input
              type="checkbox"
              checked={config.shuffle}
              onChange={(event) => setConfig((prev) => ({ ...prev, shuffle: event.target.checked }))}
              disabled={!isHost}
            />
            Shuffle players
          </label>

          <button
            type="button"
            className="mt-4 w-full rounded-xl bg-amber-300 px-4 py-3 font-bold text-slate-900 disabled:opacity-50"
            onClick={() => onStartAuction(config)}
            disabled={!isHost}
          >
            {isHost ? 'Start Auction' : 'Waiting for host'}
          </button>

          <button
            type="button"
            className="mt-3 w-full rounded-xl bg-rose-400 px-4 py-3 font-bold text-slate-950"
            onClick={onLeaveAuction}
          >
            Exit Auction
          </button>
        </div>
      </div>
    </section>
  )
}
