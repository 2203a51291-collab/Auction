import { useState } from 'react'

export default function LobbyScreen({ user, onCreateRoom, onJoinRoom }) {
  const [teamName, setTeamName] = useState(`${user.name} XI`)
  const [joinRoomId, setJoinRoomId] = useState('')

  return (
    <section className="mx-auto max-w-5xl px-4 py-10">
      <div className="mb-8 flex items-center gap-4 rounded-2xl bg-slate-900/70 p-4">
        <img src={user.image} alt={user.name} className="h-14 w-14 rounded-full" />
        <div>
          <p className="text-lg font-semibold text-white">{user.name}</p>
          <p className="text-sm text-slate-300">{user.email}</p>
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
