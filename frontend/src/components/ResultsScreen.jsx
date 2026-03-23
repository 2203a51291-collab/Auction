import { formatCrAmount } from '../lib/currency'

export default function ResultsScreen({ roomState, onBackToLobby }) {
  const roles = ['Batsman', 'Bowler', 'All-rounder', 'Wicketkeeper']

  return (
    <section className="mx-auto max-w-6xl px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <h2 className="text-3xl font-black text-white">Auction Results</h2>
        <button
          type="button"
          className="rounded-xl bg-cyan-400 px-4 py-2 font-bold text-slate-950"
          onClick={onBackToLobby}
        >
          Back to Lobby
        </button>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {roomState.teams.map((team) => (
          <article key={team.userId} className="rounded-2xl bg-slate-900/80 p-5">
            <h3 className="text-xl font-bold text-amber-300">{team.teamName}</h3>
            <p className="mt-1 text-sm text-slate-300">Remaining Purse: {team.purseRemaining}</p>
            <p className="text-sm text-slate-300">Players Bought: {team.players.length}</p>

            {team.players.length ? (
              <div className="mt-3 space-y-3 text-sm text-white">
                {roles.map((role) => {
                  const rolePlayers = team.players.filter((player) => player.role === role)
                  if (!rolePlayers.length) return null

                  return (
                    <div key={role}>
                      <p className="mb-1 text-xs uppercase tracking-wide text-slate-300">{role}</p>
                      <ul className="space-y-2">
                        {rolePlayers.map((player) => (
                          <li
                            key={`${player.name}-${player.soldPrice}`}
                            className="flex items-center gap-2 rounded-lg bg-slate-950/70 p-2"
                          >
                            <img
                              src={player.image}
                              alt={player.name}
                              className="h-8 w-8 rounded bg-slate-900 object-contain"
                            />

                            <span>
                              {player.name} {player.is_foreigner ? '✈' : ''} - {formatCrAmount(player.soldPrice)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
              </div>
            ) : (
              <p className="mt-3 text-slate-400">No players bought</p>
            )}
          </article>
        ))}
      </div>
    </section>
  )
}
